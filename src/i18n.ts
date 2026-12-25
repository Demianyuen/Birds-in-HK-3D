/**
 * Everything a visitor reads, in Traditional Chinese or English. The choice is remembered in
 * this browser. Visitors' own words and names are never translated.
 *
 * - Text in the page: Chinese is written in index.html and English replaces it. An element marked
 *   data-i18n="key" (text), data-i18n-rich (text with [key names] in spans), data-i18n-placeholder
 *   or data-i18n-aria takes EN[key] in English and its original Chinese back in Chinese.
 * - Text made in code: phrase('key', values), both languages side by side in PHRASES.
 * - Short labels and answers that exist as Chinese elsewhere (flower and place kinds, errors from
 *   the service): message(chinese).
 */
export type Lang = 'zh' | 'en';

const KEY = 'birds-in-hk:lang';

const EN: Readonly<Record<string, string>> = {
  'canvas': 'Birds in HK view',
  'boot.place': 'Tai Po · Wang Fuk Court',
  'boot.tagline': 'Become a dove, carry a flower over Tai Po, and lay it gently at Wang Fuk Court.',
  'boot.name': 'Your name',
  'boot.namePlaceholder': 'e.g. Mrs Chan, a Tai Po neighbour',
  'boot.flower': 'Bring a flower',
  'flower.white-chrysanthemum': 'White chrysanthemum',
  'flower.lily': 'White lily',
  'flower.white-rose': 'White rose',
  'flower.white-carnation': 'White carnation',
  'flower.ginger-lily': 'Ginger lily',
  'flower.white-lotus': 'White lotus',
  'flower.white-orchid': 'White moth orchid',
  'flower.yellow-chrysanthemum': 'Yellow chrysanthemum',
  'flower.lantern': 'Paper lantern',
  'boot.continue': 'Set off with the flower',
  'boot.privacy': 'Others can see your name and flower straight away. When you land at Wang Fuk Court to lay it, you can also write a few words.',
  'boot.credit': '3D: Lands Department CSDI · Ground: OpenStreetMap · Elevation: AWS Terrarium',
  'boot.about': 'About this place',
  'menu.title': 'Your bird',
  'menu.birds': 'Choose a bird',
  'menu.region': 'Flight area',
  'menu.regionName': 'Tai Po · Wang Fuk Court',
  'menu.regionNote': 'Official CSDI buildings and infrastructure · LandsD street map',
  'menu.start': 'Start flying',
  'menu.meta': 'Flight area 01 · Tai Po',
  'bird.spotted.label': 'Spotted dove',
  'bird.spotted.note': 'Common round the estates, gentle',
  'bird.pigeon.label': 'Feral pigeon',
  'bird.pigeon.note': 'The street pigeon, flaps and glides in turn',
  'bird.dove.label': 'White dove',
  'bird.dove.note': 'The dove of peace, light and steady',
  'bird.sparrow.label': 'Tree sparrow',
  'bird.sparrow.note': 'Small and nimble, often in flocks',
  'bird.magpie.label': 'Oriental magpie',
  'bird.magpie.note': 'Black and white, long-tailed, a bird of good news',
  'bird.eagle.label': 'Black kite',
  'bird.eagle.note': 'Long wings, circles and glides high up',
  'hud.label': 'Flight dials',
  'hint.controls': '[Cursor] turn · [Click the view] lock the mouse (Esc to release) · [WASD] direction · [Shift] faster · [Space] beat wings / leave a wall · on the ground [W / S] walk · when still, [move the mouse] to look around · on a wall [W / S] climb · [F] lay flower · [Enter] talk',
  'place.new': 'New to you',
  'loading.stage': 'Starting the 3D view',
  'loading.title': 'Building the world',
  'loading.detail': 'Connecting to the official 3D map data.',
  'error.title': 'The official map could not load',
  'error.message': 'The official 3D map could not load just now.',
  'error.retry': 'Reload',
  'error.back': 'Back to the area choice',
  'feedback.open': 'Feedback or a problem? Tell us',
  'feedback.button': 'Feedback',
  'feedback.title': 'A note to us',
  'feedback.note': 'Only the people who look after this place see this; it does not appear on the map. If something went wrong, saying which phone or computer you use helps a lot.',
  'feedback.placeholder': 'e.g. the view froze, could not find the square, it would be good to add…',
  'feedback.cancel': 'Cancel',
  'feedback.send': 'Send',
};

/** Text made in code while flying. {names} are filled in by phrase(). */
export const PHRASES = {
  'panel.label': { zh: '一起在大埔上空', en: 'Together over Tai Po' },
  'panel.alone': { zh: '單人模式：尚未設定共享服務。', en: 'On your own: the shared service is not set up yet.' },
  'status.connecting': { zh: '正在連線…', en: 'Connecting…' },
  'status.unreachable': { zh: '暫時未能連上共享天空，你仍然可以飛行和放花。', en: 'The shared sky cannot be reached just now. You can still fly and lay a flower.' },
  'status.retrying': { zh: '連線中斷，正在重試。', en: 'Connection lost. Trying again.' },
  'status.together': { zh: '{zone}此刻有 {count} 位同在。', en: '{zone}: {count} here together now.' },
  'status.onlyYou': { zh: '{zone}此刻只有你。其他人來到時，你會看見他們。', en: '{zone}: only you for now. You will see others as they arrive.' },
  'talk.button': { zh: '說話', en: 'Talk' },
  'talk.buttonLabel': { zh: '說話（Enter）', en: 'Talk (Enter)' },
  'talk.label': { zh: '說一句話', en: 'Say something' },
  'talk.placeholder': { zh: '說一句話… Enter 說出 · Esc 取消', en: 'A few words… Enter to say · Esc to cancel' },
  'talk.inputLabel': { zh: '說一句話，按 Enter 說出，Esc 取消', en: 'Say something. Enter to say it, Esc to cancel' },
  'talk.quiet': { zh: '這段時間，大家安靜地留下花朵。', en: 'For now, everyone is quietly leaving flowers.' },
  'talk.held': { zh: '這句話現在只有你看到；管理員看過後，才會讓其他人看到。', en: 'Only you can see these words for now. Others may see them later, once they have been read.' },
  'talk.failed': { zh: '訊息未能送出。', en: 'Your words could not be sent.' },
  'talk.you': { zh: '你', en: 'You' },
  'music.on': { zh: '音樂：開', en: 'Music: on' },
  'music.off': { zh: '音樂：關', en: 'Music: off' },
  'words.on': { zh: '留言飄過：開', en: 'Words: on' },
  'words.off': { zh: '留言飄過：關', en: 'Words: off' },
  'steer.title': { zh: '轉向快慢', en: 'How quickly the bird turns' },
  'touch.label': { zh: '觸控飛行', en: 'Touch flying' },
  'touch.hint': { zh: '拖曳畫面轉向 · 點一下拍翼', en: 'Drag to turn · Tap to beat wings' },
  'touch.flap': { zh: '拍翼', en: 'Flap' },
  'touch.flapLabel': { zh: '拍翼（按住連續拍）', en: 'Flap (hold to keep flapping)' },
  'map.label': { zh: '附近地圖：中央是你，光點是其他小鳥，花是宏福苑', en: 'Map of the area: you are in the middle, the lights are other birds, the flower is Wang Fuk Court' },
  'map.north': { zh: '北', en: 'N' },
  'card.placeholder': { zh: '寫給宏福苑的一句話', en: 'A few words for Wang Fuk Court' },
  'card.wordsLabel': { zh: '想留下的話', en: 'Words to leave' },
  'card.lay': { zh: '放下', en: 'Lay it' },
  'card.cancel': { zh: '取消', en: 'Cancel' },
  'card.title': { zh: '在這裡放下{flower}', en: 'Lay the {flower} here' },
  'card.localOnly': { zh: '共享服務尚未開放：這朵花和留言暫時只保留在你的畫面上。', en: 'The shared service is not open yet: this flower and your words stay on your screen for now.' },
  'flower.laying': { zh: '正在放下{flower}…', en: 'Laying the {flower}…' },
  'flower.arrived': { zh: '已到宏福苑。降落在屋苑地面，就可以放下{flower}。', en: 'You are at Wang Fuk Court. Land on the ground of the estate to lay the {flower}.' },
  'flower.towards': { zh: '帶著{flower}飛向遠處那道光柱——宏福苑在約 {away} 米外。', en: 'Carry the {flower} towards the column of light. Wang Fuk Court is about {away} m away.' },
  'flower.away': { zh: '宏福苑在約 {away} 米外。飛過去，降落在屋苑地面就可以放下{flower}。', en: 'Wang Fuk Court is about {away} m away. Fly there and land on the ground of the estate to lay the {flower}.' },
  'flower.button': { zh: '放下{flower}（F）', en: 'Lay your flower (F)' },
  'flower.read': { zh: '點一下花朵，可以讀到留下的話。', en: 'Tap a flower to read the words left with it.' },
  'flower.sharedOne': { zh: '你之前留下的話，現在大家走近{flower}都讀得到了。', en: 'The words you left earlier can now be read by everyone who comes near the {flower}.' },
  'flower.sharedMany': { zh: '你之前留下的 {count} 句話，現在大家走近花旁都讀得到了。', en: 'The {count} messages you left earlier can now be read by everyone who comes near the flowers.' },
  'flower.laidLocal': { zh: '你在宏福苑放下了{flower}。共享服務開放後，其他人才會看到；現在只保留在你的畫面。', en: 'You laid a {flower} at Wang Fuk Court. It stays on your screen for now; others will see it once the shared service opens.' },
  'flower.laidPending': { zh: '你在宏福苑放下了{flower}，所有人都看得到。你的話會在稍後和大家分享，過些時候回來看看。', en: 'You laid a {flower} at Wang Fuk Court, where everyone can see it. Your words will be read first, then shared. Come back later to see them.' },
  'flower.laidWithWords': { zh: '你在宏福苑放下了{flower}，你的話和花一起留在這裡，所有人走近都看得到。', en: 'You laid a {flower} at Wang Fuk Court. Your words stay here with it, for everyone who comes near.' },
  'flower.laid': { zh: '你在宏福苑放下了{flower}，所有人都看得到。', en: 'You laid a {flower} at Wang Fuk Court, where everyone can see it.' },
  'flower.laidOffline': { zh: '你在宏福苑放下了{flower}。共享服務暫時未能連上，花會留在這裡，連上後其他人就會看到。', en: 'You laid a {flower} at Wang Fuk Court. The shared service cannot be reached just now; the flower stays here, and others will see it once connected.' },
  'flower.one': { zh: '一朵{flower}', en: 'A {flower}' },
  'flower.sharedLater': { zh: '（稍後和大家分享）', en: '(not shared yet)' },
  'flower.noWords': { zh: '（沒有留下文字）', en: '(no words were left)' },
  'sit.button': { zh: '在水邊坐一會（C）', en: 'Sit by the water (C)' },
  'sit.buttonTouch': { zh: '在水邊坐一會', en: 'Sit by the water' },
  'sit.line': { zh: '坐多久都可以。想起來時，點一下畫面。', en: 'Stay as long as you like. Click the view to get up.' },
  'sit.lineTouch': { zh: '坐多久都可以。想起來時，輕點畫面。', en: 'Stay as long as you like. Tap the view to get up.' },
  'share.button': { zh: '分享給朋友', en: 'Share with a friend' },
  'share.text': { zh: '我在宏福苑放下了{flower}。你也可以化身一隻小鳥，帶一朵花去。', en: 'I laid a {flower} at Wang Fuk Court. You can become a bird and bring a flower too.' },
  'share.anyFlower': { zh: '一朵花', en: 'flower' },
  'share.copied': { zh: '連結已複製，可以貼給朋友。', en: 'Link copied. You can paste it to a friend.' },
  'share.link': { zh: '可以把這個連結傳給朋友：{url}', en: 'You can send this link to a friend: {url}' },
  'place.flowers': { zh: '這裏已有 {count} 朵花 · ', en: 'Flowers here: {count} · ' },
  'place.land': { zh: '降落地面，按 F 放下一朵花', en: 'Land and press F to lay a flower' },
  'feedback.empty': { zh: '請先寫下你的意見。', en: 'Please write something first.' },
  'feedback.sending': { zh: '送出中…', en: 'Sending…' },
  'feedback.thanks': { zh: '謝謝你，已經收到。', en: 'Thank you. We have received it.' },
  'view.unsupported': { zh: '這個瀏覽器暫時未能顯示立體畫面。請完全關閉瀏覽器後重新開啟，或改用另一個瀏覽器或裝置。', en: 'This browser cannot show the 3D view just now. Please close the browser completely and open it again, or use another browser or device.' },
  'view.reloading': { zh: '畫面中斷了，正在以較輕的畫質重新載入……', en: 'The view was interrupted. Loading again with lighter graphics…' },
  'view.tooHeavy': { zh: '這部裝置的顯示卡暫時負荷不了這個地方。可以關掉其他分頁或程式後重新整理，或改用另一部裝置。', en: 'The graphics on this device cannot manage this place just now. You can close other tabs or programs and reload, or use another device.' },
} as const satisfies Readonly<Record<string, { zh: string; en: string }>>;
export type PhraseKey = keyof typeof PHRASES;

/** Labels and answers that reach the page as Chinese, by their Chinese text. */
const EN_MESSAGES: Readonly<Record<string, string>> = {
  '請選擇一種花。': 'Please choose a flower.',
  '請先輸入內容。': 'Please write something first.',
  '內容太長了。': 'That is too long.',
  '內容包含不適合在紀念場所出現的字詞。': 'It contains words that do not belong in a place of remembrance.',
  '這裡是悼念的地方，請不要寫口號或政治訴求。': 'This is a place of mourning. Please leave out slogans and political demands.',
  '為保障大家，留言不可以包含網址。': 'For everyone\'s safety, links are not allowed.',
  '為保障私隱，留言不可以包含電話號碼。': 'For privacy, phone numbers are not allowed.',
  '未能接受這段內容。': 'This could not be accepted.',
  // Answers from the service.
  '這段時間，大家安靜地留下花朵。': 'For now, everyone is quietly leaving flowers.',
  '請慢慢說，稍等一會再發送。': 'Please take your time, and wait a moment before sending again.',
  '你已經說了很多，請休息一下再發送。': 'You have said a lot. Please rest a little before sending again.',
  '花只可以放在宏福苑一帶的地面。': 'Flowers can only be laid on the ground around Wang Fuk Court.',
  '未能確定放花的位置。': 'The place for the flower could not be found.',
  '你剛剛已經放了幾朵花，請稍後再放。': 'You have just laid a few flowers. Please wait a little before laying another.',
  '這一刻有很多人在放花，請稍後再試。': 'Many people are laying flowers at this moment. Please try again a little later.',
  '共享紀念服務暫未開放，請稍後再試。': 'The shared memorial is not open just now. Please try again later.',
  '未能放下花，請稍後再試。': 'The flower could not be laid. Please try again later.',
  '訊息未能送出。': 'Your words could not be sent.',
  '暫時未能送出，請稍後再試。': 'This could not be sent just now. Please try again later.',
  '請先寫下你的意見。': 'Please write something first.',
  '意見最多 480 字。': 'Please keep it within 480 characters.',
  '謝謝你，意見已經收到了。稍後再傳也可以。': 'Thank you, we have your notes. You can send more later.',
  // Flowers, inside a sentence.
  '白菊': 'white chrysanthemum',
  '白玫瑰': 'white rose',
  '白康乃馨': 'white carnation',
  '姜花': 'ginger lily',
  '白蓮': 'white lotus',
  '白蝴蝶蘭': 'white moth orchid',
  '黃菊': 'yellow chrysanthemum',
  '白百合': 'white lily',
  '紙燈': 'paper lantern',
  // How quickly the bird turns.
  '轉向：慢': 'Turning: slow',
  '轉向：中': 'Turning: medium',
  '轉向：快': 'Turning: quick',
  // Parts of the sky, and a visitor who gave no name.
  '宏福苑一帶': 'Around Wang Fuk Court',
  '大埔上空': 'Over Tai Po',
  '訪客': 'Visitor',
  // Kinds of place.
  '紀念之地': 'Place of remembrance',
  '地區': 'District',
  '社區': 'Neighbourhood',
  '村落': 'Village',
  '山嶺': 'Hill',
  '公園': 'Park',
  '花園': 'Garden',
  '車站': 'Station',
  '港鐵站': 'MTR station',
  '巴士總站': 'Bus terminus',
  '碼頭': 'Pier',
  '博物館': 'Museum',
  '景點': 'Place of interest',
  '古蹟': 'Monument',
  '廟宇・教堂': 'Place of worship',
  '圖書館': 'Library',
  '社區會堂': 'Community hall',
  '學校': 'School',
  '院校': 'College',
  '醫院': 'Hospital',
  '運動場': 'Sports ground',
  '泳池': 'Swimming pool',
  '戲院': 'Cinema',
  '劇院': 'Theatre',
  '消防局': 'Fire station',
  '警署': 'Police station',
  '郵政局': 'Post office',
  '酒店': 'Hotel',
  '商場': 'Shopping centre',
  '街市': 'Market',
  '觀景台': 'Viewpoint',
  '遊樂場': 'Playground',
};
const EN_PREFIXES: ReadonlyArray<[string, string]> = [['名字：', 'Name: '], ['留言：', 'Words: ']];

const originals = new WeakMap<Element, { text?: string; nodes?: Node[]; placeholder?: string; aria?: string }>();
const listeners: Array<() => void> = [];
let lang: Lang = 'zh';

export function currentLang(): Lang {
  return lang;
}

/** Text made in code, in the chosen language. */
export function phrase(key: PhraseKey, values: Readonly<Record<string, string | number>> = {}): string {
  return PHRASES[key][lang].replace(/\{(\w+)\}/g, (slot, name: string) => String(values[name] ?? slot));
}

/** Sets text now, and again whenever the language changes (for elements made once in code). */
export function onLanguage(write: () => void): void {
  listeners.push(write);
  write();
}

/** English for data-i18n-rich: the words in [brackets] go in spans, as in the Chinese. */
function richNodes(text: string): Node[] {
  return text.split(/\[([^\]]+)\]/).map((part, index) => {
    if (index % 2 === 0) return document.createTextNode(part);
    const span = document.createElement('span');
    span.textContent = part;
    return span;
  });
}

/** A message from the page's own code, in the chosen language when there is a translation. */
export function message(chinese: string): string {
  if (lang !== 'en') return chinese;
  for (const [zh, en] of EN_PREFIXES) {
    if (chinese.startsWith(zh)) return en + message(chinese.slice(zh.length));
  }
  return EN_MESSAGES[chinese] ?? chinese;
}

function initialLang(): Lang {
  // A link can choose the language (?lang=en), as the search results' English address does.
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'zh') return asked;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // storage blocked
  }
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return languages.some(item => /^zh|^yue/i.test(item ?? '')) ? 'zh' : 'en';
}

export function applyLang(next: Lang, root: ParentNode = document): void {
  lang = next;
  document.documentElement.lang = next === 'en' ? 'en' : 'zh-Hant';
  for (const element of root.querySelectorAll('[data-i18n], [data-i18n-rich], [data-i18n-placeholder], [data-i18n-aria]')) {
    let original = originals.get(element);
    if (!original) {
      original = {
        text: element.getAttribute('data-i18n') ? element.textContent ?? '' : undefined,
        nodes: element.getAttribute('data-i18n-rich') ? [...element.childNodes] : undefined,
        placeholder: element.getAttribute('placeholder') ?? undefined,
        aria: element.getAttribute('aria-label') ?? undefined,
      };
      originals.set(element, original);
    }
    const textKey = element.getAttribute('data-i18n');
    if (textKey && original.text !== undefined) element.textContent = next === 'en' ? EN[textKey] ?? original.text : original.text;
    const richKey = element.getAttribute('data-i18n-rich');
    if (richKey && original.nodes) element.replaceChildren(...(next === 'en' && EN[richKey] ? richNodes(EN[richKey]) : original.nodes));
    const placeholderKey = element.getAttribute('data-i18n-placeholder');
    if (placeholderKey && original.placeholder !== undefined) element.setAttribute('placeholder', next === 'en' ? EN[placeholderKey] ?? original.placeholder : original.placeholder);
    const ariaKey = element.getAttribute('data-i18n-aria');
    if (ariaKey && original.aria !== undefined) element.setAttribute('aria-label', next === 'en' ? EN[ariaKey] ?? original.aria : original.aria);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.lang-toggle')) {
    button.textContent = next === 'en' ? '繁' : 'EN';
    button.setAttribute('aria-label', next === 'en' ? '切換至繁體中文' : 'Switch to English');
    button.lang = next === 'en' ? 'zh-Hant' : 'en';
  }
  for (const write of listeners) write();
}

/** Call once the page (including the bird list) is built. */
export function initLanguage(onChange?: (lang: Lang) => void): void {
  applyLang(initialLang());
  for (const button of document.querySelectorAll<HTMLButtonElement>('.lang-toggle')) {
    button.addEventListener('click', () => {
      const next: Lang = lang === 'en' ? 'zh' : 'en';
      try { localStorage.setItem(KEY, next); } catch { /* per-browser convenience */ }
      applyLang(next);
      onChange?.(next);
    });
  }
}

/** For tests. */
export const ENGLISH = EN;
export const ENGLISH_MESSAGES = EN_MESSAGES;
