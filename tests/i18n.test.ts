import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyLang, ENGLISH, ENGLISH_MESSAGES, message, onLanguage, phrase, PHRASES, type Lang } from '../src/i18n';
import { BIRD_ORDER } from '../src/game/birdProfiles';
import { placeHeading } from '../src/game/PlaceNames';
import { STEER_PACES } from '../src/game/steerPace';
import { ANONYMOUS_NAME } from '../src/openWorld/contentRules';
import { FLOWER_LABELS } from '../src/openWorld/visitor';
import { COURT_ZONE, zoneLabel } from '../src/openWorld/zones';

const HAN = /\p{Script=Han}/u;
const slots = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

/** applyLang on an empty page: only the language itself and the listeners matter here. */
function choose(lang: Lang): void {
  vi.stubGlobal('document', { documentElement: { lang: '' }, querySelectorAll: () => [] });
  applyLang(lang);
}
afterEach(() => {
  choose('zh');
  vi.unstubAllGlobals();
});

describe('the page in English', () => {
  const html = readFileSync('index.html', 'utf8');
  it('has an English line for every marked element and every bird', () => {
    const keys = [...html.matchAll(/data-i18n(?:-placeholder|-aria|-rich)?="([^"]+)"/g)].map(match => match[1]);
    expect(keys.length).toBeGreaterThan(20);
    expect(keys).toContain('hint.controls');
    for (const key of keys) expect(ENGLISH[key], key).toBeTruthy();
    for (const id of BIRD_ORDER) {
      expect(ENGLISH[`bird.${id}.label`]).toBeTruthy();
      expect(ENGLISH[`bird.${id}.note`]).toBeTruthy();
    }
  });
});

describe('text during the flight', () => {
  it('has every phrase in both languages, with the same values filled in', () => {
    for (const [key, { zh, en }] of Object.entries(PHRASES)) {
      expect(zh, key).toMatch(HAN);
      expect(en.trim(), key).not.toBe('');
      expect(en, key).not.toMatch(HAN);
      // The English button leaves out which flower, to stay short.
      if (key !== 'flower.button') expect(slots(en), key).toEqual(slots(zh));
    }
  });

  it('has English for every label and answer that arrives as Chinese', () => {
    const source = (path: string): string => readFileSync(path, 'utf8');
    const places = source('src/game/PlaceNames.ts');
    const categories = [
      ...[...places.matchAll(/category: '([^']+)'/g)].map(match => match[1]),
      ...[.../SUBCLASS_CATEGORY[^{]*\{([^}]*)\}/.exec(places)![1].matchAll(/: '([^']+)'/g)].map(match => match[1]),
    ];
    const answers = ['api/chat.ts', 'api/flowers.ts', 'api/report.ts', 'src/openWorld/flowerApi.ts', 'src/openWorld/contentRules.ts', 'src/monitor.ts']
      .flatMap(path => [...source(path).matchAll(/(?:ApiError\(\d+, |return |Error\(|: )'([^'\n]+。)'/g)].map(match => match[1]))
      .filter(text => HAN.test(text));
    expect(categories.length).toBeGreaterThan(30);
    expect(answers.length).toBeGreaterThan(15);
    const all = [...categories, ...answers, ...Object.values(FLOWER_LABELS), ...STEER_PACES.map(pace => pace.label), zoneLabel(COURT_ZONE), zoneLabel('c0_0'), ANONYMOUS_NAME];
    for (const text of all) expect(ENGLISH_MESSAGES[text], text).toBeTruthy();
  });

  it('keeps a calm, plain voice', () => {
    const english = [...Object.values(ENGLISH), ...Object.values(ENGLISH_MESSAGES), ...Object.values(PHRASES).map(item => item.en)];
    for (const text of english) expect(text).not.toMatch(/[!！]|\bgames?\b|\bplayers?\b|moderat|\breview/i);
  });

  it('switches phrases with values, labels and answers', () => {
    const laid = (): string => phrase('flower.laid', { flower: message(FLOWER_LABELS.lily) });
    choose('zh');
    expect(laid()).toBe('你在宏福苑放下了白百合，所有人都看得到。');
    expect(phrase('status.together', { zone: message('大埔上空'), count: 3 })).toBe('大埔上空此刻有 3 位同在。');
    expect(message('轉向：慢')).toBe('轉向：慢');
    choose('en');
    expect(laid()).toBe('You laid a white lily at Wang Fuk Court, where everyone can see it.');
    expect(phrase('status.together', { zone: message('大埔上空'), count: 3 })).toBe('Over Tai Po: 3 here together now.');
    expect(message('轉向：慢')).toBe('Turning: slow');
    expect(message('名字：內容太長了。')).toBe('Name: That is too long.');
  });

  it('rewrites labels made in code when the language changes', () => {
    let label = '';
    onLanguage(() => { label = phrase('music.on'); });
    expect(label).toBe('音樂：開');
    choose('en');
    expect(label).toBe('Music: on');
    choose('zh');
    expect(label).toBe('音樂：開');
  });

  it('puts the English name of a place first in English', () => {
    const court = { title: '宏福苑', subtitle: 'Wang Fuk Court' };
    expect(placeHeading(court, 'zh')).toEqual(court);
    expect(placeHeading(court, 'en')).toEqual({ title: 'Wang Fuk Court', subtitle: '宏福苑' });
    expect(placeHeading({ title: '宏仁閣', subtitle: '宏福苑 A 座' }, 'en')).toEqual({ title: 'Block A, Wang Fuk Court', subtitle: '宏仁閣' });
    expect(placeHeading({ title: '鳳園', subtitle: '' }, 'en')).toEqual({ title: '鳳園', subtitle: '' });
  });
});
