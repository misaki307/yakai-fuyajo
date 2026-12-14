// =============================================================
//  看板街：本物の歌舞伎町のように、ビルの壁を光る看板で埋めつくす
//  ・看板の絵は、地の色が光る「電飾看板」（白地に赤、赤地に白、黄色地…）と、黒地のネオン管。
//    生活圏ごとに色の組み合わせと文字を変える（歓楽街は赤・ピンク・黄、音楽街は青・紫…）
//  ・ビル（streetscape.js が建てた f.slots）ごとに：
//      1階の上の「店の看板（横長）」 → 道へ突き出した「縦看板」を何枚も縦に積んだ列 → 壁の横看板
//  ・店の看板の前の地面には、店の光がこぼれる（足もとが明るい）
//  ・全部の看板の絵を1枚の大きな絵（アトラス）にまとめ、全部の看板を1つの形にして1回で描く（軽い）
//  ・いくつかの看板は、ときどきジジッと消えかかる（シェーダーで）
//  ・描きこみのある看板の絵（models/street_signs/ の sign_vertical_*・sign_*）は、ユーザーの指示で 2026-12-02 に使うのをやめた
//    （USE_PICS = false。絵のファイルと下の PICS の一覧は残してある。ステッカーは stickers.js でそのまま使う）
// =============================================================
import * as THREE from 'three';
import { FRONTAGES, isInPlaza } from './town.js';
import { zoneOf } from '../data/areas.js';
import { sceneCovers } from './stage.js';
import { FACILITIES } from './landmarks.js';
import { rng } from './textures.js';
import { fillSign, fillSignColumn, measureSign } from './signFont.js'; // 看板の文字は Illustrator の書体（ADSかざぐるま）で

// 文字は Illustrator の書体（ADSかざぐるま、signFont.js）で描く。かざぐるまに無い漢字はかなに（焼肉→やきにく・寿司→すし など。2026-12-13）
const FONT = '"DotGothic16", "Hiragino Kaku Gothic ProN", sans-serif';

// 地の色・文字の色・ふちの色。neon = 黒地にネオン管の文字（文字だけ強く光る）
const SCHEMES = {
  whiteRed: { bg: '#f6f4ee', fg: '#e01830', edge: '#e01830' },
  red: { bg: '#e8182e', fg: '#ffffff', edge: '#ffd21a' },
  yellow: { bg: '#ffd21a', fg: '#d0101e', edge: '#c01010' },
  yellowBlack: { bg: '#ffd21a', fg: '#141414', edge: '#141414' },
  blue: { bg: '#1f4fe8', fg: '#ffffff', edge: '#9fd0ff' },
  green: { bg: '#12a65a', fg: '#ffffff', edge: '#e8fff0' },
  orange: { bg: '#ff7a12', fg: '#ffffff', edge: '#fff2c0' },
  pink: { bg: '#ff4fa0', fg: '#ffffff', edge: '#ffd0ea' },
  purple: { bg: '#7a3cff', fg: '#ffffff', edge: '#e0d0ff' },
  white: { bg: '#f8f8f6', fg: '#1a1a1a', edge: '#9a9a9a' },
  whiteBlue: { bg: '#f2f6ff', fg: '#1f4fe8', edge: '#1f4fe8' },
  neonPink: { bg: '#120812', fg: '#ff5ab0', edge: '#ff5ab0', neon: true },
  neonCyan: { bg: '#061016', fg: '#5ff0ff', edge: '#5ff0ff', neon: true },
  neonYellow: { bg: '#100e06', fg: '#ffe04a', edge: '#ffe04a', neon: true },
};

// 生活圏ごとの、色の出やすさ（同じ名前を何度も書くと出やすい）と文字
const ZONE_STYLE = {
  kanraku: {
    schemes: ['whiteRed', 'red', 'red', 'yellow', 'yellow', 'neonYellow', 'neonCyan', 'whiteRed', 'orange', 'pink'], // ネオンは赤・黄・水色が中心
    words: ['キャバクラ', 'ホスト', 'BAR', 'スナック', '居酒屋', 'やきにく', 'やきとり', 'ラーメン', 'カラオケ', '無料案内所', '初回60分', '指名', 'シャンパン', 'CLUB', 'Lounge', 'ひめ', '酒場', 'ホルモン', 'もつなべ', 'すし', 'パチスロ', 'マージャン', '占い', '24時間', '飲み放題', 'おこのみやき', 'ギョーザ', 'くしカツ', 'ゲーム', '深海酒場', 'サンゴ', '人魚'],
    density: { columns: [3, 5], stack: [5, 9], flat: [3, 5], fascia: 1, spill: 1 },
    glow: 1.7, // 地面に映る光の強さ（歓楽街はネオンが通りを染める）
  },
  ongaku: {
    schemes: ['neonCyan', 'neonCyan', 'whiteBlue', 'blue', 'neonYellow', 'red', 'yellowBlack', 'white'],
    words: ['カラオケ', 'LIVE', 'CLUB', 'DJ', 'B1F', 'ライブハウス', 'スタジオ', '楽器', 'レコード', 'BAR', 'ゲーム', 'ダーツ', 'ビリヤード', 'ボウリング', '深夜営業', 'BASS', 'SOUND'],
    density: { columns: [2, 3], stack: [3, 6], flat: [1, 3], fascia: 1, spill: 1 },
  },
  shogyo: {
    schemes: ['white', 'whiteBlue', 'whiteRed', 'yellow', 'neonCyan', 'red', 'orange'],
    words: ['24H', '薬', 'ドラッグ', 'コンビニ', 'まんがきっさ', 'ネットカフェ', '牛丼', 'ラーメン', 'カフェ', 'メイド', 'ATM', '100円', 'OPEN', 'すし', '中華', 'ギョーザ', 'たこやき', 'クレープ', '深海マート'],
    density: { columns: [1, 2], stack: [2, 4], flat: [1, 3], fascia: 1, spill: 1 },
  },
  jutaku: {
    schemes: ['white', 'whiteBlue', 'yellowBlack', 'neonCyan', 'yellow'],
    words: ['アパート', '月極', 'クリーニング', 'コインランドリー', 'デンタル', '整体', 'たばこ', '米', '酒', 'パン'],
    density: { columns: [0, 1], stack: [1, 2], flat: [0, 1], fascia: 0.5, spill: 0.6 },
  },
  odori: {
    schemes: ['yellow', 'red', 'whiteRed', 'neonCyan', 'white', 'orange'],
    words: ['TAXI', 'HOTEL', '駐車場', '百貨店', '銀行', '地下鉄', '出口', 'ホテル', 'ゲーム', 'カラオケ', 'やきにく', '居酒屋', 'パチスロ', 'ラーメン'],
    density: { columns: [1, 2], stack: [2, 4], flat: [1, 2], fascia: 0.85, spill: 0.9 },
  },
};
const FLOORS = ['2F', '3F', '4F', '5F', 'B1F'];

// ---------- 看板の絵（1枚ずつ描いて、あとで大きな絵にまとめる）----------
function drawSign(kind, text, sc, floor) {
  const chars = [...text];
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (kind === 'v') {
    c.width = 40;
    c.height = chars.length * 30 + 18 + (floor ? 26 : 0);
  } else if (kind === 'h') {
    c.width = Math.max(72, chars.length * 26 + 30);
    c.height = 48;
  } else {
    c.width = Math.max(160, chars.length * 30 + 70);
    c.height = 40;
  }
  const W = c.width;
  const H = c.height;
  g.fillStyle = sc.bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = sc.edge;
  g.lineWidth = sc.neon ? 2 : 4;
  g.strokeRect(2, 2, W - 4, H - 4);
  g.fillStyle = sc.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (kind === 'v') {
    g.font = `26px ${FONT}`;
    fillSignColumn(g, chars, W / 2, chars.map((_, i) => 22 + i * 30));
    if (floor) {
      // 下の段に、何階の店か（色を反転）
      g.fillStyle = sc.fg;
      g.fillRect(4, H - 28, W - 8, 24);
      g.fillStyle = sc.bg;
      g.font = `18px ${FONT}`;
      fillSign(g, floor, W / 2, H - 15);
    }
  } else if (kind === 'h') {
    g.font = `26px ${FONT}`;
    fillSign(g, text, W / 2, H / 2 + 1);
  } else {
    // 店の看板：両はしに色の帯
    g.fillStyle = sc.edge;
    g.fillRect(4, 4, 18, H - 8);
    g.fillRect(W - 22, 4, 18, H - 8);
    g.fillStyle = sc.fg;
    g.font = `26px ${FONT}`;
    fillSign(g, text, W / 2, H / 2 + 1);
  }
  return c;
}

// たくさんの看板の絵を、1枚の大きな絵に棚づめする
function buildAtlas(r, pics = []) {
  const designs = []; // { zone, kind, canvas, sc }
  const solids = {}; // ふちの色（縦看板の側面）
  // 絵の看板：縮めて描き、ふちの色を測って側面の色にする
  const picDesigns = [];
  for (const p of pics) {
    const c = document.createElement('canvas');
    [c.width, c.height] = p.kind === 'v' ? [120, 400] : [262, 192];
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(p.img, 0, 0, c.width, c.height);
    const px = g.getImageData(6, Math.floor(c.height / 2), 1, 1).data;
    const col = `rgb(${px[0]},${px[1]},${px[2]})`;
    const e = document.createElement('canvas');
    e.width = e.height = 8;
    const eg = e.getContext('2d');
    eg.fillStyle = col;
    eg.fillRect(0, 0, 8, 8);
    solids[p.id] = e;
    picDesigns.push({ id: p.id, zones: p.zones, kind: p.kind, image: true, bright: p.emissive ? 1.0 : 0.85, sc: { bg: col, fg: col, edge: col, neon: false }, canvas: c });
  }
  for (const [zone, st] of Object.entries(ZONE_STYLE)) {
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    const counts = { v: 34, h: 18, f: 12 };
    for (const kind of ['v', 'h', 'f']) {
      for (let i = 0; i < counts[kind]; i++) {
        const sc = SCHEMES[pick(st.schemes)];
        let text = pick(st.words);
        if (kind === 'v') text = [...text].slice(0, 6).join('');
        const floor = kind === 'v' && r() < 0.45 ? pick(FLOORS) : null;
        designs.push({ zone, kind, sc, canvas: drawSign(kind, text, sc, floor) });
      }
    }
  }
  for (const [name, sc] of Object.entries(SCHEMES)) {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    g.fillStyle = sc.edge;
    g.fillRect(0, 0, 8, 8);
    solids[name] = c;
  }
  // 棚づめ：背の高い順に、左から並べて、はみ出したら次の段へ
  const W = 2048;
  const items = [...designs, ...picDesigns].map((d) => ({ d, c: d.canvas })).concat(Object.entries(solids).map(([n, c]) => ({ solid: n, c })));
  items.sort((a, b) => b.c.height - a.c.height);
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const it of items) {
    if (x + it.c.width + 2 > W) {
      x = 0;
      y += rowH + 2;
      rowH = 0;
    }
    it.x = x;
    it.y = y;
    x += it.c.width + 2;
    rowH = Math.max(rowH, it.c.height);
  }
  const H = THREE.MathUtils.ceilPowerOfTwo(y + rowH + 2);
  const atlas = document.createElement('canvas');
  atlas.width = W;
  atlas.height = H;
  const g = atlas.getContext('2d');
  const solidUV = {};
  for (const it of items) {
    g.drawImage(it.c, it.x, it.y);
    // 絵のふちを半ピクセル内側に（となりの絵がにじまないように）
    const uv = [(it.x + 0.5) / W, 1 - (it.y + it.c.height - 0.5) / H, (it.x + it.c.width - 0.5) / W, 1 - (it.y + 0.5) / H];
    if (it.solid) solidUV[it.solid] = uv;
    else {
      it.d.uv = uv;
      it.d.aspect = it.c.width / it.c.height;
    }
  }
  for (const d of designs) d.edgeUV = solidUV[Object.keys(SCHEMES).find((k) => SCHEMES[k] === d.sc)];
  for (const d of picDesigns) d.edgeUV = solidUV[d.id];
  const tex = new THREE.CanvasTexture(atlas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter; // 近くでもドット（ブロック）に見えないよう、なめらかに拡大
  tex.anisotropy = 8; // 斜めに見る壁・道もつぶれないように
  tex.minFilter = THREE.LinearMipmapLinearFilter; // 遠くの看板がちらつかないように、縮小だけはなめらかに

  const byZone = {};
  for (const d of designs) {
    byZone[d.zone] ||= { v: [], h: [], f: [] };
    byZone[d.zone][d.kind].push(d);
  }
  const picsByZone = {};
  for (const d of picDesigns) {
    for (const z of d.zones) {
      picsByZone[z] ||= { v: [], h: [] };
      picsByZone[z][d.kind].push(d);
    }
  }
  return { tex, byZone, picsByZone };
}

// 描きこみのある看板の絵（models/street_signs/）。zones = 置く生活圏
// いまは使わない（false）。戻すときは true に
const USE_PICS = false;
const PICS = [
  ['sign_vertical_00', 'v', ['kanraku', 'shogyo', 'odori']], // 潮ラーメン
  ['sign_vertical_01', 'v', ['kanraku', 'odori']], // 深海酒場
  ['sign_vertical_02', 'v', ['ongaku', 'kanraku']], // カラオケ
  ['sign_vertical_03', 'v', ['kanraku', 'shogyo']], // 夜光喫茶
  ['sign_vertical_04', 'v', ['shogyo', 'jutaku', 'odori']], // 珊瑚食堂
  ['sign_vertical_05', 'v', ['shogyo', 'jutaku']], // 海底薬局
  ['sign_vertical_06', 'v', ['ongaku']], // 音波堂
  ['sign_vertical_07', 'v', ['kanraku', 'odori']], // 夜凪ホテル
  ['sign_00', 'h', ['kanraku', 'shogyo', 'odori']], // 潮ラーメン
  ['sign_01', 'h', ['kanraku', 'odori']], // 深海酒場
  ['sign_02', 'h', ['ongaku', 'kanraku']], // カラオケ
  ['sign_03', 'h', ['shogyo', 'jutaku']], // 海底薬局
  ['sign_04', 'h', ['kanraku']], // CLUB 珊瑚
  ['sign_05', 'h', ['kanraku', 'shogyo']], // 夜光喫茶
  ['sign_06', 'h', ['ongaku']], // 音波堂
  ['sign_07', 'h', ['kanraku', 'shogyo', 'odori']], // 焼き魚
  ['sign_08', 'h', ['kanraku', 'odori']], // 夜凪ホテル
  ['sign_09', 'h', ['shogyo', 'jutaku', 'odori']], // 珊瑚食堂
  ['sign_10', 'h', ['kanraku']], // 小料理 磯
  ['sign_11', 'h', ['ongaku', 'shogyo']], // BUBBLE GAME
  ['sign_12', 'h', ['jutaku', 'ongaku']], // 夜間制作室
  ['sign_13', 'h', ['ongaku']], // TIDE RECORDS
  ['sign_14', 'h', ['shogyo', 'odori']], // 泡市場
  ['sign_15', 'h', ['odori', 'kanraku']], // 深夜案内
];
const loadImage = (url) =>
  new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null); // 読めない絵は使わない
    im.src = url;
  });

export async function buildSignboards(scene, { mobile = false } = {}) {
  const r = rng(52025);
  const rand = (a, b) => a + r() * (b - a);
  const irand = ([a, b]) => a + Math.floor(r() * (b - a + 1));
  let emissive = {};
  try {
    const man = await fetch('models/street_signs/manifest.json').then((x) => x.json());
    for (const m of man) emissive[m.id] = !!m.emissive;
  } catch {
    emissive = {};
  }
  const imgs = USE_PICS ? await Promise.all(PICS.map(([id]) => loadImage(`models/street_signs/${id}.png`))) : [];
  const pics = (USE_PICS ? PICS : []).map(([id, kind, zones], i) => ({ id, kind, zones, img: imgs[i], emissive: emissive[id] ?? true })).filter((p) => p.img);
  const { tex, byZone, picsByZone } = buildAtlas(r, pics);

  // ---------- 看板の形を、1つの大きな形に足していく ----------
  const pos = [];
  const uv = [];
  const col = [];
  const flick = [];
  const idx = [];
  const tmp = new THREE.Vector3();
  // 四角を1枚：中心 c、右向き R、幅 w、高さ h（上は y）。正面は R × 上 の向き
  function quad(c, R, w, h, u, bright, ph) {
    const base = pos.length / 3;
    const corners = [
      [-0.5, -0.5, u[0], u[1]],
      [0.5, -0.5, u[2], u[1]],
      [0.5, 0.5, u[2], u[3]],
      [-0.5, 0.5, u[0], u[3]],
    ];
    for (const [a, b, uu, vv] of corners) {
      tmp.copy(c).addScaledVector(R, a * w);
      pos.push(tmp.x, tmp.y + b * h, tmp.z);
      uv.push(uu, vv);
      col.push(bright, bright, bright);
      flick.push(ph);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const brightOf = (d) => (d.image ? d.bright : d.sc.neon ? 1.3 : 1.0); // 光りすぎないように（ネオンだけ少しにじむ）
  const flickOf = () => (r() < 0.12 ? 1 + r() * 100 : 0);

  // 店の光がこぼれる地面（別の形：重ねて足す光）
  const sPos = [];
  const sCol = [];
  const sUv = [];
  const sIdx = [];
  function spill(cx, cz, R, n, w, depth, color, k) {
    const base = sPos.length / 3;
    const y = 0.04;
    const pts = [
      [-w / 2, 0, 0],
      [w / 2, 0, 0],
      [w / 2, depth, 1],
      [-w / 2, depth, 1],
    ];
    for (const [a, b, v] of pts) {
      sPos.push(cx + R.x * a + n.x * b, y, cz + R.z * a + n.z * b);
      sCol.push(color.r * k, color.g * k, color.b * k);
      sUv.push(0.5, 1 - v);
    }
    sIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const n3 = new THREE.Vector3();
  const R3 = new THREE.Vector3();
  const T3 = new THREE.Vector3();
  const c3 = new THREE.Vector3();
  const spillCol = new THREE.Color();
  const scale = mobile ? 0.5 : 1;
  let count = 0;
  const lights = [];
  for (const f of FRONTAGES) {
    if (!f.slots || sceneCovers(f.x, f.z)) continue;
    const zone = zoneOf(f.area).id;
    const st = ZONE_STYLE[zone];
    const set = byZone[zone];
    if (!st || !set) continue;
    const D = st.density;
    // エリアのまん中から遠い壁は、看板を少なめに
    const far = f.district && f.centerDist > (f.district.roam || 60) * 1.4;
    // 入れるお店の近く（35m）だけ看板をしっかり。ほかの背景の建物は少なく・暗めにして、お店が目立つように
    const nearShop = FACILITIES.some((F) => F.entry && Math.hypot(F.entry.x - f.x, F.entry.z - f.z) < 35);
    const busyZone = zone === 'kanraku'; // 歓楽街は、お店から遠いビルも看板だらけ
    const keep = (far && !busyZone ? 0.7 : 1) * scale * (nearShop || busyZone ? 1 : 0.7);
    const dim = nearShop || busyZone ? 1.05 : 0.88;
    const gk = st.glow || 1; // 街の華やかさは残す（お店の近くは少し明るく）
    n3.set(f.nx, 0, f.nz);
    R3.set(f.nz, 0, -f.nx); // 外から壁を見たときの右
    T3.set(-f.nz, 0, f.nx); // 壁にそった向き（streetscape.js と同じ）
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    // 描きこみのある絵の看板を、ときどき混ぜる（縦は3割、壁の横看板は3割5分）
    const P = picsByZone[zone];
    const pickV = () => (P?.v.length && r() < 0.3 ? pick(P.v) : pick(set.v));
    const pickH = () => (P?.h.length && r() < 0.35 ? pick(P.h) : pick(set.h));
    for (const sl of f.slots) {
      if (r() > keep) continue;
      if (sl.name?.[0] !== 'B') continue; // ネオン街の店（N）・高さちがいのビル（V）・海の建築は自分の看板・ネオンがあるので、重ねない
      if (sl.nearMark) continue; // 海の建築（目印）のとなりは、目印が看板にかくれないように出さない
      const w = sl.w + (sl.grow || 0);
      const top = Math.min((sl.roofH || sl.h) - 0.6, 24); // 屋上より上には出さない
      if (top < 3.6) continue;
      const along0 = sl.s;
      // 看板は本当の壁に付ける：ひさし・飾りのぶん引っこんだ壁（streetscape.js が測った sl.inset）から外へ out
      let wallOut = -(sl.inset || 0);
      // その場所・高さの本当の壁の面（でこぼこ・空中なら null）。看板ごとに壁に合わせる
      const face = (a0, a1, y0, y1, cover = 0.85, spread = 0.25) => {
        if (!sl.wall) return -(sl.inset || 0);
        const W = sl.wall(a0, a1, y0, y1);
        return W.cover < cover || W.spread > spread ? null : -W.inset;
      };
      const at = (along, out, y) => c3.set(f.x + T3.x * along + n3.x * (out + wallOut), y, f.z + T3.z * along + n3.z * (out + wallOut));
      // 1) 1階の上の、店の看板（横長）＋足もとの光
      // 1階にひさし・店の看板が付いているビル（壁が 0.4m 以上引っこんでいる）は、店の看板を重ねない
      // 模型にもともと付いている看板・ひさし、歓楽街の電光掲示板・ネオンの柱（kanraku.js の sl.kan）と重なるか
      const busy = (a0, a1, y0, y1) => !!sl.busy?.(a0, a1, y0, y1) || !!sl.kan?.some((k) => Math.max(a0, a1) > k.a0 && Math.min(a0, a1) < k.a1 && y1 > k.y0 && y0 < k.y1);
      if (w > 2 && (sl.inset || 0) < 0.4 && r() < D.fascia) {
        const d = pick(set.f);
        const fw = Math.min(w - 0.5, d.aspect * 0.75);
        const fa = along0 + w / 2 + (r() - 0.5) * Math.max(0, w - 0.5 - fw);
        const fo = face(fa - fw / 2, fa + fw / 2, 2.9, 3.6, 0.8, 0.3);
        if (fo != null && !busy(fa - fw / 2, fa + fw / 2, 3.25 - 0.375, 3.25 + 0.375)) {
        wallOut = fo;
        quad(at(fa, 0.32, 3.25), R3, fw, 0.75, d.uv, brightOf(d) * dim, flickOf());
        lights.push({ x: c3.x + n3.x * 1.2, z: c3.z + n3.z * 1.2, color: new THREE.Color(d.sc.neon ? d.sc.fg : d.sc.bg), k: 0.55 * dim * gk, r: 5 * Math.sqrt(gk) }); // ネオンの光の地図（neonfield.js）
        count++;
        if (r() < D.spill && !isInPlaza(c3.x, c3.z)) {
          spillCol.set(d.sc.neon ? d.sc.fg : d.sc.bg).lerp(new THREE.Color('#fff2d8'), 0.45);
          at(fa, 0.2, 0);
          spill(c3.x, c3.z, R3, n3, fw + 1.6, 4.5, spillCol, 0.5);
        }
        }
      }
      // 2) 道へ突き出した縦看板の列（ビルのはしに）
      // 縦看板の列は、ビル1つに1列（広いビルだけ2列）。どのビルも、外から見て右のはしにそろえる（となりの列と重ならない）
      const nc = Math.min(irand(D.columns) > 0 ? (w >= 9 && D.columns[1] >= 2 ? 2 : 1) : 0, Math.floor(w / 2.5));
      for (let k = 0; k < nc; k++) {
        const along = k === 0 ? along0 + 0.5 : along0 + w - 0.5;
        const depth = 1.0; // 壁から突き出す長さ（＝看板の幅）。どの看板も同じ幅にそろえる
        let y = 3.95 + r() * 0.3;
        const ns = irand(D.stack);
        for (let s = 0; s < ns; s++) {
          const d = pickV();
          const h = THREE.MathUtils.clamp(depth / d.aspect, 1.1, 5.5);
          if (y + h > top) break;
          if (busy(along - 0.15, along + 0.15, y, y + h)) break; // 模型の看板・ベランダにぶつかる所から上は出さない
          const vo = face(along - 0.3, along + 0.3, y, y + h, 0.75, 0.45); // 付ける壁がそこにあるか（壁の切れ目・空中には出さない）
          if (vo == null) break;
          wallOut = vo;
          const cy = y + h / 2;
          const b = brightOf(d) * dim;
          const ph = flickOf();
          // 文字の面（壁にそった両側）
          at(along, 0.05 + depth / 2, cy);
          const cx = c3.x;
          const cz = c3.z;
          if (s === 0) lights.push({ x: cx + n3.x * 1.0, z: cz + n3.z * 1.0, color: new THREE.Color(d.sc.neon ? d.sc.fg : d.sc.bg), k: 0.45 * dim * gk, r: 6 * Math.sqrt(gk) }); // ネオンの光の地図
          for (const sgn of [1, -1]) {
            c3.set(cx + T3.x * 0.11 * sgn, cy, cz + T3.z * 0.11 * sgn);
            R3.set(n3.x * sgn, 0, n3.z * sgn);
            quad(c3, R3, depth, h, d.uv, b, ph);
          }
          // 道側の側面（ふちの色）
          c3.set(cx + n3.x * (depth / 2), cy, cz + n3.z * (depth / 2)); // （cx, cz は at() で壁に合わせてある）
          R3.set(f.nz, 0, -f.nx);
          quad(c3, R3, 0.22, h, d.edgeUV, d.sc.neon ? 1.4 : 1.0, ph);
          y += h + 0.12;
          count++;
        }
      }
      R3.set(f.nz, 0, -f.nx);
      // 3) 壁に貼った横看板（2階より上）
      // 下から順に、重ならないように段をあけて貼る
      const nf = irand(D.flat);
      let fy = 4.8;
      const wa = w - (nc === 2 ? 3.2 : nc ? 2.2 : 1.0); // 縦看板の列（はし）をよけた壁の幅
      for (let k = 0; k < nf; k++) {
        const d = pickH();
        let fh = d.image ? 1.3 : 1.1;
        if (d.image) fh = Math.min(fh, wa / d.aspect); // 絵の看板は縦横の比を変えない（狭い壁では小さく）
        const fw = Math.min(wa, d.aspect * fh);
        if (fw < 1.2 || fh < 0.7 || fy + fh > top) break;
        // 残りの壁のまん中に、上下に同じ間をあけてそろえて貼る。模型の看板・窓の飾りと重なる段は、上の段へ
        const ca = along0 + (nc ? 1.6 : 0.5) + wa / 2;
        const so = face(ca - fw / 2, ca + fw / 2, fy, fy + fh, 0.9, 0.2);
        if (so != null) wallOut = so;
        if (so == null || busy(ca - fw / 2, ca + fw / 2, fy, fy + fh)) {
          fy += 0.8;
          k--;
          if (fy > top) break;
          continue;
        }
        quad(at(ca, 0.26, fy + fh / 2), R3, fw, fh, d.uv, brightOf(d) * dim, flickOf());
        fy += fh + 1.4;
        count++;
      }
    }
  }

  const group = new THREE.Group();
  scene.add(group);
  const time = { value: 0 };
  {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aFlick', new THREE.Float32BufferAttribute(flick, 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, toneMapped: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = 'attribute float aFlick;\nuniform float uTime;\nvarying float vFlick;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFlick = 1.0;
         if (aFlick > 0.0) {
           float sp = 0.5 + fract(aFlick * 0.137) * 2.0;
           float n = sin(uTime * sp * 7.0 + aFlick) + sin(uTime * sp * 13.7 + aFlick * 2.0);
           vFlick = n > 1.6 ? 0.25 : 1.0;
         }`,
      );
      sh.fragmentShader = 'varying float vFlick;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= vFlick;
  // 光る看板：色のあざやかな所ほど強く光らせる（ブルームでネオンのにじみが出る。白い地は少しだけ）
  { float mx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)); float mn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
    float sat = (mx - mn) / max(mx, 1e-3);
    diffuseColor.rgb *= 1.15 + 0.85 * sat * smoothstep(0.15, 0.5, mx); }`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  if (sPos.length) {
    const g = document.createElement('canvas');
    g.width = 4;
    g.height = 64;
    const gg = g.getContext('2d');
    const grad = gg.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = grad;
    gg.fillRect(0, 0, 4, 64);
    const gt = new THREE.CanvasTexture(g);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    geo.setIndex(sIdx);
    const mat = new THREE.MeshBasicMaterial({ map: gt, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    group.add(mesh);
  }
  console.info(`[signboards] 看板 ${count} 枚、三角形 ${idx.length / 3 + sIdx.length / 3}`);
  return {
    group,
    count,
    lights, // ネオンの光の地図に使う、看板の光（位置と色）
    update(t) {
      time.value = t;
    },
  };
}
