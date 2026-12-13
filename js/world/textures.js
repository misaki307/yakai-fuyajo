// =============================================================
//  canvas で描く小さなテクスチャ（看板・窓・地面）
//  わざと低解像度にして、ドットっぽさを出す
// =============================================================
import * as THREE from 'three';
import { fillSign, fillSignColumn, measureSign } from './signFont.js'; // 看板の文字は Illustrator の書体（ADSかざぐるま）で

export function rng(seed) {
  // 決まった種から毎回同じ乱数を出す（街並みが毎回同じになる）
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finish(canvas, { repeat = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter; // 近くでもドット（ブロック）に見えないよう、なめらかに拡大
  tex.anisotropy = 8; // 斜めに見る壁・道もつぶれないように
  tex.minFilter = THREE.LinearMipmapLinearFilter; // 遠くはなめらかに縮める（高い解像度でちらつかないように）
  tex.generateMipmaps = true;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const FONT = '"DotGothic16", "Hiragino Kaku Gothic ProN", sans-serif';

// 看板。文字は白で描き、色はマテリアル側で付ける（ネオンの明るさを変えやすい）
export function signTexture(text, { vertical = false, style = 0 } = {}) {
  const chars = [...text];
  const cw = vertical ? 32 : Math.max(64, chars.length * 22 + 20);
  const ch = vertical ? Math.max(64, chars.length * 28 + 16) : 40;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0b14';
  g.fillRect(0, 0, cw, ch);
  // ネオン管の枠
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.strokeRect(3, 3, cw - 6, ch - 6);
  if (style === 1) g.strokeRect(7, 7, cw - 14, ch - 14);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (vertical) {
    g.font = `22px ${FONT}`;
    fillSignColumn(g, chars, cw / 2, chars.map((_, i) => 22 + i * 28));
  } else {
    g.font = `22px ${FONT}`;
    fillSign(g, text, cw / 2, ch / 2 + 1);
  }
  const tex = finish(c);
  tex.userData = { aspect: cw / ch };
  return tex;
}

// ビルの壁と窓。lit の窓だけ明るい（emissiveMap にも使う）
// style：office（ふつうの窓）/ shack（木造の飲み屋）/ glass（ガラスの高層）/ gold（金と赤の高層）/
//        warehouse（倉庫のトタン）/ shop（白いタイルの商店）
export function facadeTexture(seed, tint, style = 'office') {
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  const tintC = new THREE.Color(tint);
  const hex = (col) => `#${col.getHexString()}`;
  const px = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  };
  const noise = (n, base, spread, blue = 10) => {
    for (let i = 0; i < n; i++) {
      const v = base + Math.floor((r() - 0.5) * spread);
      px(Math.floor(r() * 32), Math.floor(r() * 64), 1, 1, `rgb(${v},${v},${v + blue})`);
    }
  };
  const litCol = () => (r() < 0.5 ? '#ffd9a0' : hex(tintC.clone().lerp(new THREE.Color('#ffffff'), 0.35)));

  if (style === 'shack') {
    // 木の板張り。小さな窓がばらばらに、1階は暖かい光（のれん）
    px(0, 0, 32, 64, `rgb(${48 + r() * 20},${30 + r() * 10},${24})`);
    for (let x = 0; x < 32; x += 4) px(x, 0, 1, 64, 'rgba(0,0,0,0.35)');
    noise(80, 50, 20, -10);
    for (let y = 6; y < 44; y += 12) {
      const x = 3 + Math.floor(r() * 18);
      px(x, y, 8, 6, r() < 0.55 ? '#ffc070' : '#0a0606');
      px(x, y + 2, 8, 1, 'rgba(0,0,0,0.5)'); // すだれ
    }
    px(0, 50, 32, 14, '#1a0c0a');
    px(4, 52, 24, 8, '#ffb060'); // 1階の明かり
    px(4, 52, 24, 3, hex(tintC)); // のれん
    for (let x = 7; x < 28; x += 5) px(x, 52, 1, 3, '#1a0c0a');
  } else if (style === 'glass') {
    // 青黒いガラスの壁。細い枠線と、ところどころ明るい階
    px(0, 0, 32, 64, '#0c1426');
    for (let y = 0; y < 64; y += 8) {
      const band = r() < 0.4;
      px(0, y, 32, 7, band ? hex(tintC.clone().multiplyScalar(0.55)) : '#101a30');
      if (band) for (let x = 0; x < 32; x += 3) if (r() < 0.5) px(x, y + 1, 2, 5, '#ffe6f4');
    }
    for (let x = 0; x < 32; x += 8) px(x, 0, 1, 64, '#2a3550');
    for (let y = 7; y < 64; y += 8) px(0, y, 32, 1, '#2a3550');
  } else if (style === 'gold') {
    // 黒い壁に金の縦ライン、赤い窓
    px(0, 0, 32, 64, '#140a0e');
    noise(60, 24, 12, 0);
    for (let x = 1; x < 32; x += 8) px(x, 0, 1, 64, '#c89a3a');
    for (let y = 4; y < 62; y += 8) {
      for (let x = 3; x < 30; x += 8) px(x, y, 4, 5, r() < 0.4 ? (r() < 0.5 ? '#ff4a5a' : '#ffd070') : '#07040a');
    }
  } else if (style === 'warehouse') {
    // トタンの波板。窓はほとんど無く、上に細い明かり
    const b = 26 + Math.floor(r() * 10);
    px(0, 0, 32, 64, `rgb(${b},${b + 2},${b + 8})`);
    for (let x = 0; x < 32; x += 2) px(x, 0, 1, 64, `rgb(${b - 10},${b - 9},${b - 4})`);
    noise(50, b, 16);
    if (r() < 0.6) px(0, 6, 32, 2, hex(tintC.clone().multiplyScalar(0.8)));
    if (r() < 0.3) px(10, 20, 12, 3, '#ffd9a0');
  } else if (style === 'shop') {
    // 白っぽいタイル。窓は少なめ、1階は明るい店先
    const b = 92 + Math.floor(r() * 30);
    px(0, 0, 32, 64, `rgb(${b},${b + 2},${b + 8})`);
    for (let y = 0; y < 64; y += 4) px(0, y, 32, 1, `rgba(0,0,0,0.12)`);
    noise(60, b, 20);
    for (let y = 8; y < 40; y += 12) for (let x = 4; x < 28; x += 12) px(x, y, 8, 6, r() < 0.4 ? '#e8f4ff' : '#20283a');
    px(0, 48, 32, 16, '#eaf6ff');
    px(0, 46, 32, 3, hex(tintC));
  } else {
    // office：ふつうのビル。格子の窓
    const base = 18 + Math.floor(r() * 18);
    px(0, 0, 32, 64, `rgb(${base},${base + 2},${base + 12})`);
    noise(90, base, 14);
    for (let y = 4; y < 62; y += 7) {
      for (let x = 3; x < 30; x += 7) px(x, y, 4, 4, r() < 0.35 ? litCol() : '#05060c');
    }
  }
  return finish(c, { repeat: true });
}

export function asphaltTexture() {
  const r = rng(7);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#1a1d2a';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 600; i++) {
    const v = 20 + Math.floor(r() * 26);
    g.fillStyle = `rgb(${v},${v + 3},${v + 14})`;
    g.fillRect(Math.floor(r() * 64), Math.floor(r() * 64), 1, 1);
  }
  return finish(c, { repeat: true });
}

// 頭の上に出る感情アイコン（ドット絵）
const EMOTE_ART = {
  heart: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  bang: ['..X..', '..X..', '..X..', '..X..', '.....', '..X..'],
  question: ['.XXX.', 'X...X', '...X.', '..X..', '.....', '..X..'],
  anger: ['X.X.X', '.X.X.', 'XX.XX', '.X.X.', 'X.X.X'],
  zzz: ['XXXX....', '..X.....', '.X..XXX.', 'XXXX..X.', '.....X..', '....XXX.'],
  note: ['..XXX', '..X.X', '..X.X', '..X..', 'XXX..', 'XXX..'],
  dots: ['.......', '.......', 'X..X..X', '.......'],
  star: ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '.X...X.'],
  // お腹が空いた：魚の骨
  hungry: ['X.X.X.X..', 'XXXXXXXXX', 'X.X.X.X.X', '.........'],
  // 眠い：とじた目と、あくびの口
  yawn: ['XX...XX', '.......', '..XXX..', '.X...X.', '..XXX..'],
};
const EMOTE_COLOR = {
  heart: '#ff4f9a',
  bang: '#ffe14f',
  question: '#8fd3ff',
  anger: '#ff3a3a',
  zzz: '#b9c6ff',
  note: '#ff6bf0',
  dots: '#ffffff',
  star: '#fff27a',
  hungry: '#ffb04a',
  yawn: '#b9c6ff',
};
const emoteCache = {};
export function emoteTexture(kind) {
  if (emoteCache[kind]) return emoteCache[kind];
  const art = EMOTE_ART[kind] || EMOTE_ART.dots;
  const w = Math.max(...art.map((l) => l.length));
  const h = art.length;
  const c = document.createElement('canvas');
  c.width = w + 2;
  c.height = h + 2;
  const g = c.getContext('2d');
  // 黒いフチ
  g.fillStyle = '#000';
  art.forEach((line, y) =>
    [...line].forEach((ch, x) => {
      if (ch === 'X') g.fillRect(x, y, 3, 3);
    }),
  );
  g.fillStyle = EMOTE_COLOR[kind] || '#fff';
  art.forEach((line, y) =>
    [...line].forEach((ch, x) => {
      if (ch === 'X') g.fillRect(x + 1, y + 1, 1, 1);
    }),
  );
  emoteCache[kind] = finish(c);
  return emoteCache[kind];
}

// ホストの顔写真の大看板（シルエット風のドット絵。人物はぼかして、雰囲気だけ）
const HOST_NAMES = ['No.1 イカ', '永久指名', 'KAITO', 'RYO', '海月', 'SHO', '王子'];
export function portraitTexture(seed) {
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 64;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 64);
  bg.addColorStop(0, r() < 0.5 ? '#3a0a2a' : '#1a0a3a');
  bg.addColorStop(1, '#0a0410');
  g.fillStyle = bg;
  g.fillRect(0, 0, 48, 64);
  // 肩と頭
  g.fillStyle = '#05030a';
  g.beginPath();
  g.ellipse(24, 60, 20, 12, 0, Math.PI, 0);
  g.fill();
  g.beginPath();
  g.ellipse(24, 30, 10, 12, 0, 0, Math.PI * 2);
  g.fill();
  // 前髪（盛った髪）
  g.fillStyle = r() < 0.5 ? '#e8d6a8' : '#c84a8a';
  g.beginPath();
  g.moveTo(12, 28);
  g.quadraticCurveTo(14 + r() * 4, 10, 30, 14);
  g.quadraticCurveTo(40, 16, 36, 30);
  g.quadraticCurveTo(30, 18, 22, 22);
  g.quadraticCurveTo(16, 24, 12, 28);
  g.fill();
  // 輪郭の光
  g.strokeStyle = '#ffd070';
  g.lineWidth = 1;
  g.beginPath();
  g.ellipse(24, 30, 10, 12, 0, -0.4, 1.2);
  g.stroke();
  // 金の枠と名前
  g.strokeStyle = '#ffd070';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 46, 62);
  g.fillStyle = '#ffffff';
  g.font = `9px ${FONT}`;
  g.textAlign = 'center';
  fillSign(g, HOST_NAMES[Math.floor(r() * HOST_NAMES.length)], 24, 9);
  return finish(c);
}

// 動くLED画面（DJステージ）用の、横じまのテクスチャ
export function stripeTexture(colors) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 32;
  const g = c.getContext('2d');
  colors.forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(0, (i * 32) / colors.length, 4, 32 / colors.length);
  });
  return finish(c, { repeat: true });
}
