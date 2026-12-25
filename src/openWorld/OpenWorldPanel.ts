import { nextSteerPace, readSteerPace } from '../game/steerPace';
import { Vector3 } from 'three';
import { message, onLanguage, phrase } from '../i18n';
import type { BirdsInHkGame } from '../game/BirdsInHkGame';
import type { WorldPlayer } from '../multiplayer/protocol';
import { WORLD_PLAYER_LIMIT } from '../multiplayer/protocol';
import { openWorldConfig, skyRelayUrl } from './config';
import { playLayingChime } from './chime';
import { Danmaku } from './Danmaku';
import { ANONYMOUS_NAME, checkChat, checkMessage, insideMemorialGround, MEMORIAL_PLAZA, MESSAGE_MAX, rejectReasonText } from './contentRules';
import { ownVoice } from './visitor';
import { FlowerRefused, fetchFlowers, fetchQuiet, placeFlower, sendChat, type MemorialFlower } from './flowerApi';
import type { ChatLine, LiveStatus, SkyLink } from './skyLink';
import { FLOWER_LABELS, type Visitor } from './visitor';
import { WorldLabels, type WorldLabel } from './WorldLabels';
import { findSpeaker, SpeechBubbles, SpeechInput } from './speech';
import { RadarMap } from './RadarMap';

const FLOWER_REFRESH_MS = 30_000;
/** Flowers waiting to reach the shared service are offered again this often. */
const FLOWER_RETRY_MS = 45_000;
/** Flowers laid in this browser while the shared service is not available yet. */
const LOCAL_FLOWERS_KEY = 'birds-in-hk:my-flowers';
const LOCAL_FLOWER_CAP = 300;
/** Last flower total seen, so the count is there at once on the next visit. */
const FLOWER_TOTAL_KEY = 'birds-in-hk:flower-total';
/** Flowers can be clicked to read their words from this close (m, across the ground)... */
const FLOWER_PICK_RADIUS = 60;
/** ...and the words close again once the bird is this far away. */
const FLOWER_LABEL_KEEP = 80;
/** A click this close to a flower on screen (px) picks it. */
const FLOWER_PICK_PIXELS = 42;
/** The hint to click a flower shows when the bird is this close to one (m). */
const FLOWER_HINT_RADIUS = 14;
/** Words this visitor left with their own flowers, kept so they can read them before approval. */
const OWN_WORDS_KEY = 'birds-in-hk:my-words';
const OWN_WORDS_CAP = 60;
/** Names over other birds show within this distance (m). */
const NAME_LABEL_RADIUS = 160;

/**
 * The open-world memorial layer in the game: the visitor's flower, everyone's
 * flowers, other birds with their names, and the shared chat.
 */
const TOUCH_ONLY = globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false;

export class OpenWorldPanel {
  public readonly element = document.createElement('section');
  public readonly labels = new WorldLabels();
  /** Words left at the memorial, drifting across the view. */
  public readonly danmaku = new Danmaku();
  private heldNoticeShown = false;
  private danmakuTimer = 0;
  private readonly prompt = document.createElement('div');
  private readonly placeButton = document.createElement('button');
  /** Card to write (or edit) the words left with the flower before laying it. */
  private readonly card = document.createElement('form');
  private readonly cardMessage = document.createElement('textarea');
  private readonly cardError = document.createElement('p');
  private readonly cardTitle = document.createElement('h2');
  private readonly cardNote = document.createElement('p');
  private readonly status = document.createElement('p');
  /** Enter opens a line in the middle of the view; what is said shows over the bird. */
  private readonly speech: SpeechInput;
  private readonly speakButton = document.createElement('button');
  /** After laying a flower: pass the place on to someone else (the phone's own share sheet, or the link copied). */
  private readonly shareButton = document.createElement('button');
  /** By the still water: sit down for a while. No task, no count, no clock. */
  private readonly sitButton = document.createElement('button');
  private readonly sitLine = document.createElement('p');
  private sitLineTimer = 0;
  private sharedKind = '';
  private readonly bubbles = new SpeechBubbles();
  /** Round map in the corner that turns with the bird. */
  private readonly radar = new RadarMap();
  /** The flower whose words are open (clicked), if any. */
  private selectedFlower: string | null = null;
  private readonly screenPoint = new Vector3();
  private viewWidth = 1;
  private viewHeight = 1;
  private visitor: Visitor | null = null;
  private placing = false;
  private flowerTimer = 0;
  private retryTimer = 0;
  private syncingLocal = false;
  private notice = '';
  private noticeUntil = 0;
  private active = false;

  public constructor(private readonly game: BirdsInHkGame) {
    this.element.className = 'open-world-panel';
    this.element.hidden = true;

    this.prompt.className = 'flower-prompt';
    this.prompt.setAttribute('role', 'status');
    this.prompt.hidden = true;
    this.placeButton.type = 'button';
    this.placeButton.className = 'primary-button flower-place-button';
    this.placeButton.hidden = true;
    this.placeButton.addEventListener('click', () => this.openCard());
    this.buildCard();

    this.status.className = 'open-world-status';
    this.status.setAttribute('role', 'status');
    this.element.append(this.status);
    this.speech = new SpeechInput(text => void this.say(text), () => {
      game.clearControls();
      if (document.pointerLockElement) document.exitPointerLock();
    });
    this.speakButton.type = 'button';
    this.speakButton.className = 'speak-button';
    this.speakButton.addEventListener('click', () => this.openSpeech());
    this.shareButton.type = 'button';
    this.shareButton.className = 'speak-button share-button';
    this.shareButton.hidden = true;
    this.shareButton.addEventListener('click', () => void this.share());
    this.sitButton.type = 'button';
    this.sitButton.className = 'sit-button';
    this.sitButton.hidden = true;
    this.sitButton.addEventListener('click', () => this.trySit());
    this.sitLine.className = 'sit-line';
    this.sitLine.setAttribute('role', 'status');
    game.onSitting = sitting => this.showSitting(sitting);

    onLanguage(() => {
      this.element.setAttribute('aria-label', phrase('panel.label'));
      this.speakButton.textContent = phrase('talk.button');
      this.speakButton.setAttribute('aria-label', phrase('talk.buttonLabel'));
      this.shareButton.textContent = phrase('share.button');
      this.sitButton.textContent = phrase(TOUCH_ONLY ? 'sit.buttonTouch' : 'sit.button');
      if (!openWorldConfig()) this.status.textContent = phrase('panel.alone');
    });
  }

  /** Called once when the visitor starts flying. */
  public begin(visitor: Visitor): void {
    this.visitor = visitor;
    this.active = true;
    // Without the shared service the flower is kept in this browser only.
    for (const flower of readLocalFlowers()) this.game.flowers.add(flower);
    this.game.holdFlower(visitor.placed ? null : visitor.kind);
    void this.refreshFlowers().then(() => this.syncLocalFlowers());
    void this.joinLiveWorld(visitor);
  }

  /**
   * Flowers laid while the shared service was unreachable stay where they were laid
   * (and are kept in this browser). Whenever the service answers, they are sent on.
   */
  private async syncLocalFlowers(): Promise<void> {
    if (!openWorldConfig() || this.syncingLocal || this.placing) return;
    const pending = readLocalFlowers();
    if (pending.length === 0) return;
    this.syncingLocal = true;
    try {
      for (const flower of pending) {
        try {
          const placed = await placeFlower({ name: flower.name, message: flower.message, kind: flower.kind, x: flower.x, y: flower.y, z: flower.z });
          this.game.flowers.replace(flower.id, { ...placed.flower, y: flower.y });
          moveOwnWords(flower.id, placed.flower.id);
          forgetLocalFlower(flower.id);
        } catch (error) {
          // "Too many just now" is not a refusal of this flower: it waits its turn.
          if (error instanceof FlowerRefused && error.status !== 429) forgetLocalFlower(flower.id);
          else return; // still unreachable: try again later
        }
      }
      void this.refreshFlowers();
    } finally {
      this.syncingLocal = false;
    }
  }

  /** The realtime client is loaded only when someone actually joins the shared world. */
  private async joinLiveWorld(visitor: Visitor): Promise<void> {
    const config = openWorldConfig();
    if (!config || this.liveWorld) return;
    this.status.textContent = phrase('status.connecting');
    try {
      const self = { id: visitor.id, name: visitor.name, plumage: this.game.birdProfileId };
      const events = { onStatus: (status: LiveStatus) => this.showStatus(status), onChat: (line: ChatLine) => this.appendChat(line) };
      const relay = skyRelayUrl();
      let live: SkyLink;
      if (relay) {
        const { SkyRelay } = await import('./SkyRelay');
        live = new SkyRelay(relay, self, events);
      } else {
        const { LiveWorld } = await import('./LiveWorld');
        live = new LiveWorld(config, self, events);
      }
      if (this.liveWorld) return;
      this.liveWorld = live;
      live.connect();
    } catch {
      this.status.textContent = phrase('status.unreachable');
    }
  }

  private liveWorld: SkyLink | null = null;
  private readonly musicButton = document.createElement('button');
  private readonly steerButton = document.createElement('button');
  private steerPace = readSteerPace();
  /** The moderator's quiet switch: no lines over the birds, no shared words, for now. */
  private quiet = false;
  private shown = false;

  public setVisible(visible: boolean): void {
    this.element.hidden = !visible;
    this.labels.element.hidden = !visible;
    this.danmaku.setVisible(visible);
    this.musicButton.hidden = !visible;
    this.steerButton.hidden = !visible;
    this.shown = visible;
    this.speakButton.hidden = !visible || this.quiet;
    this.radar.setVisible(visible);
    if (!visible) {
      this.speech.close();
      this.prompt.hidden = true;
      this.placeButton.hidden = true;
      this.sitButton.hidden = true;
      this.game.standUp();
      this.card.hidden = true;
    }
  }

  /** Per-frame: prompts, network pose, labels. */
  public frame(deltaSeconds: number, width: number, height: number): void {
    if (!this.active) return;
    this.flowerTimer += deltaSeconds * 1_000;
    if (this.flowerTimer > FLOWER_REFRESH_MS) {
      this.flowerTimer = 0;
      void this.refreshFlowers();
    }
    this.retryTimer += deltaSeconds * 1_000;
    if (this.retryTimer > FLOWER_RETRY_MS) {
      this.retryTimer = 0;
      void this.syncLocalFlowers();
    }
    const pose = this.game.getNetworkPose();
    if (this.liveWorld) {
      this.liveWorld.sendPose(pose.position, pose.quaternion, pose.perched);
      this.liveWorld.prune();
      this.showPeers(this.liveWorld.snapshot());
    }
    this.danmakuTimer += deltaSeconds;
    if (this.danmakuTimer > 5) {
      this.danmakuTimer = 0;
      const own = readOwnWords();
      const pool = this.game.flowers.all
        .map(flower => ({ id: flower.id, name: shownName(flower.name), body: flower.message || own[flower.id] || '' }))
        .filter(line => line.body);
      this.danmaku.setPool(pool);
    }
    this.danmaku.update(deltaSeconds);
    this.game.flowers.showGuide(Boolean(this.visitor && !this.visitor.placed));
    this.viewWidth = width;
    this.viewHeight = height;
    this.radar.setStreets(this.game.streetData);
    const position = this.game.birdPosition;
    this.radar.draw({
      x: position.x,
      z: position.z,
      yaw: this.game.birdYaw,
      grounded: Boolean(this.game.birdGroundPoint),
      peers: this.game.remoteBirdLabels.map(remote => ({ x: remote.position.x, z: remote.position.z })),
      court: MEMORIAL_PLAZA,
      carrying: Boolean(this.visitor && !this.visitor.placed),
    });
    this.updatePrompt();
    this.labels.render(this.collectLabels(), this.game.viewCamera, width, height);
    // On a phone the choices wait at the bottom, within reach of a thumb.
    if (this.speech.open) this.speech.place(width < 720 ? null : this.labels.project(this.ownHead(), this.game.viewCamera, width, height));
  }

  /** Flowers at the memorial: what is loaded now, or the last total seen while loading. */
  public get flowerTotal(): number {
    return Math.max(this.game.flowers.count, readFlowerTotal());
  }

  /**
   * A click in the world: open the words of the flower under (or nearest to) the click.
   * Returns true when the click was used (a flower opened, or the open words closed).
   */
  public pickFlowerAt(clientX: number, clientY: number): boolean {
    if (!this.active) return false;
    const camera = this.game.viewCamera;
    const bird = this.game.birdPosition;
    let best: string | null = null;
    let bestPixels = FLOWER_PICK_PIXELS;
    for (const { flower } of this.game.flowers.nearest(bird, FLOWER_PICK_RADIUS, 400, FLOWER_PICK_RADIUS)) {
      this.screenPoint.set(flower.x, this.game.flowers.displayY(flower) + 0.2, flower.z).project(camera);
      if (this.screenPoint.z > 1) continue;
      const x = (this.screenPoint.x * 0.5 + 0.5) * this.viewWidth;
      const y = (-this.screenPoint.y * 0.5 + 0.5) * this.viewHeight;
      const pixels = Math.hypot(x - clientX, y - clientY);
      if (pixels < bestPixels) {
        best = flower.id;
        bestPixels = pixels;
      }
    }
    if (best) {
      this.selectedFlower = best === this.selectedFlower ? null : best;
      return true;
    }
    if (this.selectedFlower) {
      this.selectedFlower = null;
      return true;
    }
    return false;
  }

  /** C key, or the button by the water. */
  public trySit(): void {
    if (!this.active || !this.card.hidden || this.speech.open) return;
    this.game.sit();
  }

  private showSitting(sitting: boolean): void {
    window.clearTimeout(this.sitLineTimer);
    this.selectedFlower = null;
    document.body.classList.toggle('sitting', sitting);
    this.sitLine.classList.toggle('is-showing', sitting);
    this.sitLine.textContent = sitting ? phrase(TOUCH_ONLY ? 'sit.lineTouch' : 'sit.line') : '';
    if (!sitting) return;
    // Keys go to the view again, not to the button just pressed.
    this.sitButton.blur();
    this.sitLineTimer = window.setTimeout(() => this.sitLine.classList.remove('is-showing'), 9_000);
  }

  /** F key. */
  public tryLayFlower(): void {
    this.game.standUp();
    this.openCard();
  }

  /** Enter key (or the 說話 button): open the line to say something. */
  public openSpeech(): void {
    if (!this.active || !this.card.hidden) return;
    this.game.standUp();
    if (this.quiet) {
      this.showNotice(phrase('talk.quiet'), 4_000);
      return;
    }
    this.speech.show();
  }

  public get speaking(): boolean {
    return this.speech.open;
  }

  /** Say a line: it shows over our own bird at once and reaches everyone nearby through the filter. */
  private async say(text: string): Promise<void> {
    const checked = checkChat(text);
    if (!checked.ok) {
      this.showNotice(message(rejectReasonText(checked.reason)), 4_000);
      return;
    }
    this.bubbles.say('self', checked.text, performance.now());
    if (!openWorldConfig()) return;
    const bird = this.game.birdPosition;
    try {
      const held = await sendChat({
        name: this.visitor?.name ?? '', body: checked.text, x: bird.x, z: bird.z, speaker: this.visitor?.id ?? '', voice: ownVoice(),
        zone: this.liveWorld?.homeZone || undefined, room: this.liveWorld?.currentRoom,
      });
      if (held && !this.heldNoticeShown) {
        this.heldNoticeShown = true;
        this.showNotice(phrase('talk.held'), 6_000);
      }
    } catch (error) {
      this.bubbles.forget('self');
      this.showNotice(error instanceof Error ? message(error.message) : phrase('talk.failed'), 5_000);
    }
  }

  public dispose(): void {
    this.liveWorld?.dispose();
    this.labels.clear();
    this.danmaku.element.remove();
    this.danmaku.toggleButton.remove();
    this.musicButton.remove();
    this.steerButton.remove();
    this.element.remove();
    this.speech.element.remove();
    this.speakButton.remove();
    this.radar.element.remove();
    this.prompt.remove();
    this.placeButton.remove();
  }

  private setUpMusicButton(): void {
    const sync = (): void => {
      this.musicButton.textContent = phrase(this.game.music.on ? 'music.on' : 'music.off');
      this.musicButton.setAttribute('aria-pressed', String(this.game.music.on));
    };
    const showPace = (): void => {
      this.steerButton.textContent = message(this.steerPace.label);
      this.steerButton.title = phrase('steer.title');
      this.game.setSteerPace(this.steerPace.pace);
    };
    this.steerButton.type = 'button';
    this.steerButton.className = 'danmaku-toggle steer-toggle';
    this.steerButton.hidden = true;
    this.steerButton.addEventListener('click', () => {
      this.steerPace = nextSteerPace(this.steerPace);
      showPace();
      this.steerButton.blur();
    });
    onLanguage(showPace);
    this.musicButton.type = 'button';
    this.musicButton.className = 'danmaku-toggle music-toggle';
    this.musicButton.hidden = true;
    this.musicButton.addEventListener('click', () => {
      this.game.music.setOn(!this.game.music.on);
      sync();
    });
    onLanguage(sync);
  }

  /** Attach the floating prompt and button to the game container. */
  public mount(container: HTMLElement): void {
    this.setUpMusicButton();
    container.append(this.labels.element, this.danmaku.element, this.danmaku.toggleButton, this.musicButton, this.steerButton, this.prompt, this.placeButton, this.sitButton, this.sitLine, this.card, this.element, this.speakButton, this.shareButton, this.speech.element, this.radar.element);
  }

  private buildCard(): void {
    this.card.className = 'flower-card';
    this.card.hidden = true;
    this.card.setAttribute('aria-labelledby', 'flower-card-title');
    this.cardTitle.id = 'flower-card-title';
    // Only the box for words: no ready-made lines, no explanations.
    this.cardMessage.maxLength = MESSAGE_MAX;
    this.cardMessage.rows = 4;
    const note = this.cardNote;
    note.className = 'flower-card-note';
    this.cardError.className = 'flower-card-error';
    this.cardError.setAttribute('role', 'alert');
    this.cardError.hidden = true;
    const actions = document.createElement('div');
    actions.className = 'flower-card-actions';
    const confirm = document.createElement('button');
    confirm.type = 'submit';
    confirm.className = 'primary-button';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'secondary-button';
    onLanguage(() => {
      this.cardMessage.placeholder = phrase('card.placeholder');
      this.cardMessage.setAttribute('aria-label', phrase('card.wordsLabel'));
      confirm.textContent = phrase('card.lay');
      cancel.textContent = phrase('card.cancel');
    });
    cancel.addEventListener('click', () => this.closeCard());
    actions.append(confirm, cancel);
    this.card.append(this.cardTitle, this.cardMessage, note, this.cardError, actions);
    this.card.addEventListener('submit', event => {
      event.preventDefault();
      const checked = checkMessage(this.cardMessage.value);
      if (!checked.ok) {
        this.cardError.textContent = message(rejectReasonText(checked.reason));
        this.cardError.hidden = false;
        return;
      }
      if (this.visitor) this.visitor.message = checked.text;
      this.closeCard();
      void this.layFlower();
    });
    this.card.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.closeCard();
    });
    this.card.addEventListener('focusin', () => {
      this.game.clearControls();
      if (document.pointerLockElement) document.exitPointerLock();
    });
  }

  /** Opens the flower card when the bird stands on the memorial ground. */
  private openCard(): void {
    if (this.speech.open) return;
    const visitor = this.visitor;
    const ground = this.game.birdGroundPoint;
    if (!visitor || visitor.placed || this.placing || !ground || !insideMemorialGround(ground.x, ground.z)) return;
    this.cardTitle.textContent = phrase('card.title', { flower: message(FLOWER_LABELS[visitor.kind]) });
    this.cardMessage.value = visitor.message;
    // Said only when the flower cannot be shared at the moment.
    this.cardNote.hidden = Boolean(openWorldConfig());
    this.cardNote.textContent = this.cardNote.hidden ? '' : phrase('card.localOnly');
    this.cardError.hidden = true;
    this.card.hidden = false;
    this.game.clearControls();
    if (document.pointerLockElement) document.exitPointerLock();
    this.cardMessage.focus();
  }

  private closeCard(): void {
    this.card.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  private async refreshFlowers(): Promise<void> {
    if (!openWorldConfig()) return;
    try {
      const [flowers, quiet] = await Promise.all([fetchFlowers(), fetchQuiet().catch(() => this.quiet)]);
      this.setQuiet(quiet);
      this.game.flowers.setFlowers(flowers);
      rememberFlowerTotal(this.game.flowers.count);
      this.noticeSharedWords(flowers);
    } catch {
      // Flowers are shown again on the next refresh; flying is never blocked.
    }
  }

  private setQuiet(quiet: boolean): void {
    if (quiet === this.quiet) return;
    this.quiet = quiet;
    if (quiet) this.speech.close();
    this.speakButton.hidden = !this.shown || quiet;
  }

  /** Words this visitor left earlier that everyone can now read: say so once, then stop keeping them here. */
  private noticeSharedWords(flowers: readonly MemorialFlower[]): void {
    const own = readOwnWords();
    const shared = flowers.filter(flower => flower.message && own[flower.id]);
    if (shared.length === 0) return;
    forgetOwnWords(shared.map(flower => flower.id));
    this.showNotice(shared.length === 1
      ? phrase('flower.sharedOne', { flower: message(FLOWER_LABELS[shared[0].kind]) })
      : phrase('flower.sharedMany', { count: shared.length }), 9_000);
  }

  private updatePrompt(): void {
    const now = performance.now();
    let text = '';
    let canPlace = false;
    if (now < this.noticeUntil) {
      text = this.notice;
    } else if (this.visitor && !this.visitor.placed) {
      const flower = message(FLOWER_LABELS[this.visitor.kind]);
      const ground = this.game.birdGroundPoint;
      const bird = this.game.birdPosition;
      const away = Math.round(Math.hypot(bird.x - MEMORIAL_PLAZA.x, bird.z - MEMORIAL_PLAZA.z));
      if (this.placing) text = phrase('flower.laying', { flower });
      else if (!ground && insideMemorialGround(bird.x, bird.z)) text = phrase('flower.arrived', { flower });
      else if (!ground) text = phrase('flower.towards', { flower, away });
      else if (insideMemorialGround(ground.x, ground.z)) {
        text = '';
        canPlace = true;
      } else {
        text = phrase('flower.away', { flower, away });
      }
      // A phone has no F key to press.
      const label = phrase('flower.button', { flower });
      this.placeButton.textContent = TOUCH_ONLY ? label.replace(/\s*[（(]F[)）]$/, '') : label;
    }
    if (!text && !canPlace && !this.selectedFlower && this.game.flowers.nearest(this.game.birdPosition, FLOWER_HINT_RADIUS, 1, 8).length > 0) {
      text = phrase('flower.read');
    }
    if (!this.card.hidden && !canPlace) this.card.hidden = true;
    this.prompt.textContent = text;
    this.prompt.hidden = !text || !this.card.hidden;
    this.placeButton.hidden = !canPlace || !this.card.hidden;
    this.sitButton.hidden = !this.game.canSit || !this.card.hidden || this.speech.open || this.placing;
    this.sitButton.classList.toggle('above-flower', !this.placeButton.hidden);
  }

  private async layFlower(): Promise<void> {
    const visitor = this.visitor;
    const ground = this.game.birdGroundPoint;
    if (!visitor || visitor.placed || this.placing || !ground || !insideMemorialGround(ground.x, ground.z)) return;
    this.placing = true;
    const localId = `local-${Date.now()}`;
    const flower = { id: localId, createdAt: new Date().toISOString(), name: visitor.name, message: '', kind: visitor.kind, x: ground.x, y: ground.y, z: ground.z };
    // Lay it at once with its small ceremony; the server confirms (or refuses) in the background.
    this.game.flowers.ceremony(flower);
    this.game.holdFlower(null);
    playLayingChime();
    const label = message(FLOWER_LABELS[visitor.kind]);
    if (visitor.message) rememberOwnWords(localId, visitor.message);
    if (!openWorldConfig()) {
      saveLocalFlower({ ...flower, message: visitor.message });
      rememberFlowerTotal(this.game.flowers.count);
      visitor.placed = true;
      this.placing = false;
      this.showNotice(phrase('flower.laidLocal', { flower: label }), 10_000);
      return;
    }
    try {
      const placed = await placeFlower({ name: visitor.name, message: visitor.message, kind: visitor.kind, x: ground.x, y: ground.y, z: ground.z });
      this.game.flowers.replace(localId, { ...placed.flower, y: ground.y });
      if (visitor.message && placed.messageStatus === 'pending') rememberOwnWords(placed.flower.id, visitor.message);
      visitor.placed = true;
      this.offerShare(label);
      this.showNotice(placed.messageStatus === 'pending'
        ? phrase('flower.laidPending', { flower: label })
        : placed.messageStatus === 'approved'
          ? phrase('flower.laidWithWords', { flower: label })
          : phrase('flower.laid', { flower: label }), 10_000);
    } catch (error) {
      if (error instanceof FlowerRefused) {
        // Not allowed (too many at once, outside the grounds): take it back and keep carrying it.
        this.game.flowers.remove(localId);
        this.game.holdFlower(visitor.kind);
        this.showNotice(message(error.message), 6_000);
      } else {
        // The service is unreachable: the flower stays where it was laid, and is sent on later.
        saveLocalFlower({ ...flower, message: visitor.message });
        if (visitor.message) rememberOwnWords(localId, visitor.message);
        rememberFlowerTotal(this.game.flowers.count);
        visitor.placed = true;
        this.showNotice(phrase('flower.laidOffline', { flower: label }), 10_000);
      }
    } finally {
      this.placing = false;
    }
  }

  private offerShare(label: string): void {
    this.sharedKind = label;
    this.shareButton.hidden = false;
  }

  private async share(): Promise<void> {
    const url = 'https://birds-in-hk.org/';
    const text = phrase('share.text', { flower: this.sharedKind || phrase('share.anyFlower') });
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Birds in HK', text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      this.showNotice(phrase('share.copied'), 4_000);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') this.showNotice(phrase('share.link', { url }), 8_000);
    }
  }

  private showNotice(text: string, milliseconds: number): void {
    this.notice = text;
    this.noticeUntil = performance.now() + milliseconds;
  }

  private collectLabels(): WorldLabel[] {
    const labels: WorldLabel[] = [];
    const now = performance.now();
    const bird = this.game.birdPosition;
    const own = readOwnWords();
    const selected = this.selectedFlower ? this.game.flowers.get(this.selectedFlower) : null;
    if (selected && Math.hypot(selected.x - bird.x, selected.z - bird.z) > FLOWER_LABEL_KEEP) this.selectedFlower = null;
    else if (selected) {
      const flower = selected;
      const title = flower.name
        ? `${shownName(flower.name)} · ${message(FLOWER_LABELS[flower.kind])}`
        : phrase('flower.one', { flower: message(FLOWER_LABELS[flower.kind]) });
      const mine = !flower.message && own[flower.id];
      labels.push({
        id: `flower-${flower.id}`,
        title,
        body: flower.message || (mine ? `${mine}\n${phrase('flower.sharedLater')}` : phrase('flower.noWords')),
        position: new Vector3(flower.x, this.game.flowers.displayY(flower) + 0.45, flower.z),
        tone: 'flower',
      });
    }
    const said = this.speech.open ? null : this.bubbles.textFor('self', now);
    if (said) {
      labels.push({ id: 'speech-self', title: this.visitor?.name || phrase('talk.you'), body: said, position: this.ownHead(), tone: 'speech' });
    }
    for (const remote of this.game.remoteBirdLabels) {
      if (remote.position.distanceTo(bird) > NAME_LABEL_RADIUS) continue;
      const lift = remote.size * 2.2;
      const words = this.bubbles.textFor(remote.id, now);
      labels.push({
        id: `player-${remote.id}`,
        title: shownName(remote.name || ANONYMOUS_NAME),
        body: words ?? undefined,
        position: remote.position.clone().setY(remote.position.y + lift),
        tone: words ? 'speech' : 'player',
      });
    }
    return labels;
  }

  /** Just above our own bird's head (life size on the ground, larger in the air). */
  private ownHead(): Vector3 {
    const ground = this.game.birdGroundPoint;
    const bird = this.game.birdPosition;
    return ground ? new Vector3(ground.x, ground.y + 0.75, ground.z) : bird.clone().setY(bird.y + 2.6);
  }

  /** Esc anywhere while typing. */
  public closeSpeech(): void {
    this.speech.close();
  }

  private showStatus(status: LiveStatus): void {
    this.status.textContent = status === 'online'
      ? this.nearbyText()
      : phrase(status === 'connecting' ? 'status.connecting' : 'status.retrying');
  }

  private showPeers(peers: readonly WorldPlayer[]): void {
    const bird = this.game.birdPosition;
    // Draw the nearest birds when more are online than the renderer holds.
    const nearest = [...peers]
      .sort((a, b) => distance(a.position, bird) - distance(b.position, bird))
      .slice(0, WORLD_PLAYER_LIMIT);
    this.game.syncPlayers(nearest, true);
    const text = this.nearbyText();
    if (text !== this.status.textContent) this.status.textContent = text;
  }

  private nearbyText(): string {
    const live = this.liveWorld;
    if (!live || !live.homeZone) return phrase('status.connecting');
    const zone = message(live.homeLabel);
    return live.nearbyCount > 1
      ? phrase('status.together', { zone, count: live.nearbyCount })
      : phrase('status.onlyYou', { zone });
  }

  /** A line said somewhere in the world: shown over the bird that said it, if that bird is in sight. */
  private appendChat(line: ChatLine): void {
    if (this.visitor && line.speaker === this.visitor.id) return; // already showing over our own bird
    const birds = this.game.remoteBirdLabels.map(remote => ({ id: remote.id, name: remote.name, position: remote.position }));
    const speaker = findSpeaker(line, birds);
    if (line.speaker?.startsWith('shared-')) {
      // Words a moderator has just shared: the bird that said them has flown on, so they drift past.
      this.danmaku.push({ id: `said-${line.speaker}`, name: shownName(line.name), body: line.body });
      return;
    }
    if (speaker) this.bubbles.say(speaker, line.body, performance.now());
  }
}

/** Names are shown as written; only the stand-in for "no name given" follows the language. */
function shownName(name: string): string {
  return name === ANONYMOUS_NAME ? message(ANONYMOUS_NAME) : name;
}

function readLocalFlowers(): MemorialFlower[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(LOCAL_FLOWERS_KEY) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored.filter((item): item is MemorialFlower => typeof item === 'object' && item !== null
      && typeof (item as MemorialFlower).id === 'string' && (item as MemorialFlower).id.startsWith('local-')
      && [item.x, item.y, item.z].every(value => typeof value === 'number' && Number.isFinite(value))).slice(-LOCAL_FLOWER_CAP);
  } catch {
    return [];
  }
}

function readFlowerTotal(): number {
  try {
    const value = Number(localStorage.getItem(FLOWER_TOTAL_KEY));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

function rememberFlowerTotal(total: number): void {
  try { localStorage.setItem(FLOWER_TOTAL_KEY, String(total)); } catch { /* per-browser convenience */ }
}

function readOwnWords(): Record<string, string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(OWN_WORDS_KEY) ?? '{}');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(([, value]) => typeof value === 'string')) as Record<string, string>;
  } catch {
    return {};
  }
}

function rememberOwnWords(flowerId: string, words: string): void {
  try {
    const entries = Object.entries({ ...readOwnWords(), [flowerId]: words }).slice(-OWN_WORDS_CAP);
    localStorage.setItem(OWN_WORDS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* per-browser convenience */ }
}

function forgetOwnWords(ids: readonly string[]): void {
  try {
    const own = readOwnWords();
    for (const id of ids) delete own[id];
    localStorage.setItem(OWN_WORDS_KEY, JSON.stringify(own));
  } catch { /* per-browser convenience */ }
}

function moveOwnWords(from: string, to: string): void {
  const words = readOwnWords()[from];
  if (words) rememberOwnWords(to, words);
}

function forgetLocalFlower(id: string): void {
  try {
    localStorage.setItem(LOCAL_FLOWERS_KEY, JSON.stringify(readLocalFlowers().filter(flower => flower.id !== id)));
  } catch { /* per-browser convenience */ }
}

function saveLocalFlower(flower: MemorialFlower): void {
  try {
    localStorage.setItem(LOCAL_FLOWERS_KEY, JSON.stringify([...readLocalFlowers(), flower].slice(-LOCAL_FLOWER_CAP)));
  } catch {
    // private window: the flower stays for this visit only
  }
}

function distance(position: readonly number[], point: { x: number; y: number; z: number }): number {
  return Math.hypot(position[0] - point.x, position[1] - point.y, position[2] - point.z);
}
