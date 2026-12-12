// =============================================================
//  街の住人の「個体」：16種類それぞれに 20 ぴき（巨大なクジラだけは2頭）。1ぴきずつ名前・年齢・体つき・色と模様・性格・好物・レア度がある
//  ・同じ子は、いつ遊んでも同じ（種類の id と番号から作る乱数で決める）
//  ・レア度：ふつう 78% / めずらしい色 17% / レア 4%（アルビノ・メラニズム・ゴールド・ネオン）/ ひかる個体 1%
//  ・見た目（look）は creature.js の個体差と同じしくみ（色相・あざやかさ・明るさ・模様）を、住人1ぴきずつに
// =============================================================
import { SPECIES_LIST, FOODS } from './creatures.js';
import { AREAS } from './areas.js';

export const RESIDENTS_PER_SPECIES = 20;
export const GIANT_RESIDENTS = 2; // 巨大な子（クジラ）は2頭だけ（多いと空がクジラだらけになる）
export const residentsOf = (sp) => (sp.giant ? GIANT_RESIDENTS : RESIDENTS_PER_SPECIES);

const NAMES = ['ミナ', 'ソラ', 'ルイ', 'ナギ', 'コハク', 'シオ', 'ウミ', 'ヒカ', 'トト', 'モモ', 'レン', 'カイ', 'ノア', 'ユズ', 'リリ', 'タマ', 'ポポ', 'サザ', 'ミル', 'ネネ', 'ハル', 'アオ', 'クロ', 'ルル', 'ココ', 'ジン', 'マリ', 'セナ', 'ヨル', 'アカリ', 'ツキ', 'ナミ', 'スズ', 'ホタル', 'イサ', 'キラ'];
const SUFFIX = ['', '', '', 'ちゃん', 'くん', 'さん', '丸', 'っち', 'りん'];
export const AGES = [
  { id: 'kid', label: 'こども', scale: [0.42, 0.58], w: 0.2 },
  { id: 'young', label: 'わかもの', scale: [0.62, 0.82], w: 0.35 },
  { id: 'adult', label: 'おとな', scale: [0.84, 1.04], w: 0.35 },
  { id: 'elder', label: '長老', scale: [1.06, 1.32], w: 0.1 },
];
export const BUILDS = [
  { id: 'slim', label: 'ほっそり', sx: 0.84, sy: 1.08 },
  { id: 'normal', label: 'ふつう', sx: 1, sy: 1 },
  { id: 'round', label: 'ふっくら', sx: 1.16, sy: 0.93 },
  { id: 'stout', label: 'ずんぐり', sx: 1.28, sy: 0.86 },
];
// 性格：動き方（速さ・立ち止まる長さ・自分に寄ってくる／逃げる）と、話すこと
export const TRAITS = [
  { id: 'calm', label: 'のんびり', speed: 0.7, wait: 1.8, lines: ['ゆっくりでいいじゃない……夜は長いんだし。', 'この街の潮は、ゆるくて好き。'] },
  { id: 'hasty', label: 'せっかち', speed: 1.45, wait: 0.4, lines: ['急いでるんだ、またね！', 'あっちのネオン、もうすぐ消えちゃう！'] },
  { id: 'friendly', label: '人なつこい', speed: 1, wait: 1, approach: true, lines: ['こんばんは！　今夜もいい潮だね。', 'ねえねえ、どこから来たの？'] },
  { id: 'shy', label: 'こわがり', speed: 1.05, wait: 1.2, flee: true, lines: ['……（じっとこっちを見ている）', 'び、びっくりした……。'] },
  { id: 'curious', label: '好奇心旺盛', speed: 1.15, wait: 0.8, approach: true, lines: ['それ、なに？　見せて見せて！', 'その泡、どうやって出してるの？'] },
  { id: 'sleepy', label: 'ねぼすけ', speed: 0.6, wait: 2.6, lines: ['ふぁ……まだ夜？', 'あと5分だけ……。'] },
  { id: 'show', label: '目立ちたがり', speed: 1, wait: 1, lines: ['見て見て、この模様！', 'ネオンの下がいちばん映えるんだ。'] },
  { id: 'gourmet', label: 'くいしんぼう', speed: 0.9, wait: 1.4, lines: ['おなかすいた……なにか持ってない？', 'あの屋台、今夜もやってるかな。'] },
];
export const RARITY = {
  common: { id: 'common', label: 'ふつう', mark: '', w: 0.78 },
  uncommon: { id: 'uncommon', label: 'めずらしい色', mark: '◇', w: 0.17 },
  rare: { id: 'rare', label: 'レア', mark: '◆', w: 0.04 },
  legend: { id: 'legend', label: 'ひかる個体', mark: '✦', w: 0.01 },
};
// レアの見た目（色の変わり方の種類）
const RARE_KINDS = [
  { id: 'albino', label: 'アルビノ', look: { sat: 0.12, light: 1.45, pattern: 'none' } },
  { id: 'melanism', label: 'メラニズム', look: { sat: 0.5, light: 0.42, pattern: 'stripes', patternColor: '#7ff6ff', patternAmount: 0.45 } },
  { id: 'gold', label: 'ゴールド', look: { hue: 0, sat: 0.35, light: 1.2, pattern: 'patch', patternColor: '#ffd84a', patternAmount: 0.85 } },
  { id: 'neon', label: 'ネオン', look: { sat: 2.1, light: 1.25, pattern: 'dots', patternColor: '#ffffff', patternAmount: 0.5 } },
];
const PATTERNS = { none: '無地', dots: '水玉もよう', stripes: 'しまもよう', patch: 'まだらもよう' };

// 文字列から乱数の種を作る
function seedOf(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rngOf(seed) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickW = (r, list) => {
  let x = r() * list.reduce((a, o) => a + o.w, 0);
  for (const o of list) if ((x -= o.w) <= 0) return o;
  return list[list.length - 1];
};

// 色を YIQ で回す（creature.js のシェーダーと同じ計算）→ 見た目の色の名前に使う
function lookHex(hex, look) {
  const c = parseInt(hex.slice(1), 16);
  let r = ((c >> 16) & 255) / 255;
  let g = ((c >> 8) & 255) / 255;
  let b = (c & 255) / 255;
  let y = 0.299 * r + 0.587 * g + 0.114 * b;
  let i = 0.596 * r - 0.274 * g - 0.322 * b;
  let q = 0.211 * r - 0.523 * g + 0.312 * b;
  const cs = Math.cos(look.hue || 0);
  const sn = Math.sin(look.hue || 0);
  const s = look.sat ?? 1;
  [i, q] = [(i * cs - q * sn) * s, (i * sn + q * cs) * s];
  y *= look.light ?? 1;
  r = y + 0.956 * i + 0.621 * q;
  g = y - 0.272 * i - 0.647 * q;
  b = y - 1.106 * i + 1.703 * q;
  const to = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `#${((1 << 24) | (to(r) << 16) | (to(g) << 8) | to(b)).toString(16).slice(1)}`;
}
function colorName(hex) {
  const c = parseInt(hex.slice(1), 16);
  const r = ((c >> 16) & 255) / 255;
  const g = ((c >> 8) & 255) / 255;
  const b = (c & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const s = mx - mn;
  if (s < 0.12) return l > 0.75 ? '白' : l < 0.25 ? '黒' : '灰色';
  let h = 0;
  if (mx === r) h = ((g - b) / s) % 6;
  else if (mx === g) h = (b - r) / s + 2;
  else h = (r - g) / s + 4;
  h = (h * 60 + 360) % 360;
  const names = [[15, '赤'], [40, 'だいだい'], [65, '黄'], [160, '緑'], [195, '水色'], [250, '青'], [290, '紫'], [335, '桃'], [361, '赤']];
  const n = names.find(([d]) => h < d)[1];
  return (l > 0.72 ? '淡い' : l < 0.3 ? '濃い' : '') + n;
}

// 1ぴきぶん
export function makeResident(sp, j) {
  const r = rngOf(seedOf(`${sp.id}#${j}`));
  const rarity = pickW(r, Object.values(RARITY));
  const age = pickW(r, AGES);
  const build = BUILDS[Math.floor(r() * BUILDS.length)];
  const trait = TRAITS[Math.floor(r() * TRAITS.length)];
  const name = NAMES[Math.floor(r() * NAMES.length)] + SUFFIX[Math.floor(r() * SUFFIX.length)];
  const sex = r() < 0.5 ? 'オス' : 'メス';
  const subs = [sp.colors?.sub, sp.colors?.accent, '#ffffff', '#101018'].filter(Boolean);
  let look;
  let rareKind = null;
  if (rarity.id === 'rare') {
    rareKind = RARE_KINDS[Math.floor(r() * RARE_KINDS.length)];
    look = { hue: 0, sat: 1, light: 1, pattern: 'none', patternAmount: 0, ...rareKind.look };
  } else if (rarity.id === 'legend') {
    look = { hue: (r() - 0.5) * 6.28, sat: 1.3, light: 1.3, pattern: 'stripes', patternColor: '#c8fff6', patternAmount: 0.55, glow: 1 };
  } else {
    const wild = rarity.id === 'uncommon';
    const pats = ['none', 'none', 'none', 'dots', 'stripes', 'patch'];
    look = {
      hue: wild ? (r() - 0.5) * 6.28 : (r() - 0.5) * 0.7,
      sat: wild ? 1.1 + r() * 0.45 : 0.85 + r() * 0.35,
      light: 0.88 + r() * 0.24,
      pattern: wild ? pats[3 + Math.floor(r() * 3)] : pats[Math.floor(r() * pats.length)],
      patternColor: subs[Math.floor(r() * subs.length)],
      patternAmount: 0.25 + r() * 0.3,
    };
  }
  const scale = age.scale[0] + r() * (age.scale[1] - age.scale[0]);
  const food = r() < 0.5 && sp.likes?.length ? FOODS.find((f) => f.id === sp.likes[0]) || FOODS[0] : FOODS[Math.floor(r() * FOODS.length)];
  const main = lookHex(sp.colors?.main || '#9fd0ff', look);
  const homeArea = AREAS.find((a) => a.id === sp.area);
  return {
    id: `${sp.id}#${j}`,
    species: sp,
    j,
    name: (rarity.id === 'legend' ? '✦' : '') + name,
    sex,
    age,
    build,
    trait,
    rarity,
    rareKind,
    look,
    scale,
    food,
    color: main,
    colorLabel: rareKind ? rareKind.label : `${colorName(main)}${look.pattern && look.pattern !== 'none' ? `・${PATTERNS[look.pattern]}` : ''}`,
    homeLabel: homeArea ? homeArea.name : '',
    lines: [...trait.lines, ...(sp.lines?.greet || []).slice(0, 1)],
  };
}

// 種類ごとの住人（20 ぴき）
export const RESIDENTS = Object.fromEntries(SPECIES_LIST.map((sp) => [sp.id, Array.from({ length: residentsOf(sp) }, (_, j) => makeResident(sp, j))]));
export const RESIDENT_TOTAL = SPECIES_LIST.reduce((a, sp) => a + residentsOf(sp), 0);

// 出会った数の節目でもらえる称号
export const TITLES = [
  { n: 1, label: 'はじめての出会い' },
  { n: 10, label: '顔なじみ' },
  { n: 30, label: '夜の常連' },
  { n: 60, label: '街の聞き役' },
  { n: 120, label: '海中の名士' },
  { n: 220, label: '夜海の生き字引' },
  { n: RESIDENT_TOTAL, label: '不夜城のすべてを知る者' },
];
