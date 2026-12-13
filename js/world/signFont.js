// =============================================================
//  看板の文字：Illustrator の書体（ADSかざぐるま・ロゴと同じ）で描く
//  ・ADSかざぐるまは Adobe Fonts の書体なので、字の形のデータ（assets/fonts/sign_glyphs.json）は公開しない。
//    公開するのは「看板に出てくることば」ごとに焼いた絵（assets/fonts/sign_words.json と sign_words_*.png）だけ（2026-12-13）
//  ・ふだん（公開ページも）：焼いたことばの絵を、fillStyle の色にそめて描く。焼いていないことばは、ふつうの書体で描く
//  ・焼くとき（このPCだけ）：?bakeSigns を付けて開く → 字の形のデータで描きながら、出てきたことばをおぼえる →
//    読みこみが終わったら、開発者ツールで  await (await import('./js/world/signFont.js')).bakeSigns()
//    （serve.py が sign_words.* を書き出す。前に焼いたことばも残る）。ことばを足したら焼き直す
//  ・字の形のデータの書き出しは tools/sign_glyphs.jsx（Illustrator の「ファイル ＞ スクリプト ＞ その他のスクリプト…」）
//  ・canvas の fillText / measureText の代わりに fillSign / measureSign、縦書きは fillSignColumn を使う。
//    大きさは g.font の「〇〇px」、そろえ方は g.textAlign・g.textBaseline、色・光は fillStyle・shadow・globalAlpha をそのまま使う
// =============================================================

const LIVE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('bakeSigns');

// ---------- 焼いたことばの絵 ----------
let BAKED = null;
let PAGES = [];
if (!LIVE) {
  try {
    BAKED = await fetch('assets/fonts/sign_words.json').then((r) => (r.ok ? r.json() : null));
    if (BAKED) {
      PAGES = await Promise.all(
        BAKED.pages.map(async (name) => {
          const im = new Image();
          im.src = `assets/fonts/${name}`;
          await im.decode();
          return im;
        }),
      );
    }
  } catch (e) {
    BAKED = null;
    console.warn('[signFont] 看板のことばの絵を読めなかったので、ふつうの書体で描きます', e);
  }
}

// ---------- 字の形（焼くときだけ） ----------
let GLYPHS = null;
if (LIVE) {
  try {
    GLYPHS = (await fetch('assets/fonts/sign_glyphs.json').then((r) => r.json())).glyphs;
  } catch (e) {
    console.warn('[signFont] 字の形のデータを読めなかった', e);
  }
}
const paths = new Map();
const missing = new Set(); // かざぐるまに無い字（焼くとき）・焼いていないことば（ふだん）
function noteMissing(s) {
  if (missing.has(s)) return;
  missing.add(s);
  clearTimeout(noteMissing.t);
  noteMissing.t = setTimeout(() => console.info(`[signFont] ${LIVE ? 'かざぐるまに無い字' : '焼いていないことば'}（ふつうの書体で描いた）：${[...missing].join(' / ')}`), 1500);
}
function glyph(ch) {
  if (!GLYPHS) return null;
  if (paths.has(ch)) return paths.get(ch);
  const g = GLYPHS[ch.codePointAt(0)];
  const out = g && g.d ? { a: g.a / 100, p: new Path2D(g.d) } : null;
  if (!out && ch.trim()) noteMissing(ch);
  paths.set(ch, out);
  return out;
}

const sizeOf = (g) => {
  const m = /([\d.]+)px/.exec(g.font);
  return m ? +m[1] : 16;
};
// 書体の高さ：字形の上のはし ≒ -0.86em、下のはし ≒ +0.12em（基準線から）
const BASE = { alphabetic: 0, ideographic: -0.12, bottom: -0.12, top: 0.86, hanging: 0.86, middle: 0.37 };
const ROTATE_V = new Set(['ー', '〜', '～', '－', '—', '-', '…']); // 縦書きのときは縦にする字

// ---------- 字の形で描く（焼くとき） ----------
function advances(g, text, size) {
  return [...text].map((ch) => {
    const gl = glyph(ch);
    if (gl) return { ch, gl, w: gl.a * size };
    if (ch === ' ') return { ch, w: size * 0.3 };
    if (ch === '　') return { ch, w: size };
    return { ch, w: g.measureText(ch).width };
  });
}
const liveMeasure = (g, text, size) => advances(g, text, size).reduce((s, a) => s + a.w, 0);
// 左はし・基準線 (x, by) から1行
function liveDraw(g, text, x, by, size, bold) {
  let cx = x;
  for (const a of advances(g, text, size)) {
    if (a.gl) {
      g.save();
      g.translate(cx, by);
      g.scale(size / 100, size / 100);
      g.fill(a.gl.p);
      if (bold > 0) {
        g.strokeStyle = g.fillStyle;
        g.lineWidth = bold * 100;
        g.lineJoin = 'round';
        g.stroke(a.gl.p);
      }
      g.restore();
    } else if (a.ch.trim()) {
      g.save();
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.fillText(a.ch, cx, by);
      g.restore();
    }
    cx += a.w;
  }
}
// 縦書き：字のまん中 (x, y0 + dy[i]*size) に1字ずつ
function liveColumn(g, chars, x, y0, dy, size, bold) {
  chars.forEach((ch, i) => {
    const y = y0 + dy[i] * size;
    const w = liveMeasure(g, ch, size);
    g.save();
    g.translate(x, y);
    if (ROTATE_V.has(ch)) g.rotate(Math.PI / 2);
    liveDraw(g, ch, -w / 2, BASE.middle * size, size, bold);
    g.restore();
  });
}

// ---------- 出てきたことばをおぼえる（焼くとき） ----------
const seen = new Map(); // 鍵 → { kind, text, bold, dy, size }
const seenAdv = new Set();
const r2 = (v) => Math.round(v * 100) / 100;
const keyH = (text, bold) => `${r2(bold)}|${text}`;
const keyV = (chars, dy, bold) => `V${r2(bold)}|${chars.join('')}|${dy.map(r2).join(',')}`;
function remember(key, o) {
  const s = seen.get(key);
  if (!s) seen.set(key, o);
  else s.size = Math.max(s.size, o.size);
}

// ---------- 焼いた絵で描く ----------
let tint = null;
function drawBaked(g, m, x, y, size) {
  // m：[ページ, 絵の x, y, w, h, 原点からの左上 ox, oy, 焼いた大きさ]
  const [pg, sx, sy, sw, sh, ox, oy, s] = m;
  const k = size / s;
  const dw = Math.max(1, Math.round(sw * k));
  const dh = Math.max(1, Math.round(sh * k));
  if (!tint) tint = document.createElement('canvas').getContext('2d');
  const c = tint.canvas;
  if (c.width < dw || c.height < dh) {
    c.width = Math.max(c.width, dw);
    c.height = Math.max(c.height, dh);
  }
  tint.globalCompositeOperation = 'copy';
  tint.drawImage(PAGES[pg], sx, sy, sw, sh, 0, 0, dw, dh);
  tint.globalCompositeOperation = 'source-in';
  tint.fillStyle = g.fillStyle;
  tint.fillRect(0, 0, dw, dh);
  g.drawImage(c, 0, 0, dw, dh, x + ox * k, y + oy * k, dw, dh);
}

// ---------- 使う関数 ----------
export function measureSign(g, text) {
  text = String(text);
  const size = sizeOf(g);
  if (LIVE) {
    seenAdv.add(text);
    return liveMeasure(g, text, size);
  }
  const a = BAKED?.adv[text];
  if (a != null) return a * size;
  return g.measureText(text).width;
}
export function fillSign(g, text, x, y, bold = 0) {
  // bold：線を足して太らせる（字の大きさに対する割合。0 = 書体のまま）
  text = String(text);
  if (!text.trim()) return;
  const size = sizeOf(g);
  const al = g.textAlign;
  const by = y + (BASE[g.textBaseline] ?? 0) * size;
  const key = keyH(text, bold);
  if (LIVE) {
    seenAdv.add(text);
    remember(key, { kind: 'h', text, bold, size });
    const total = liveMeasure(g, text, size);
    liveDraw(g, text, al === 'center' ? x - total / 2 : al === 'right' || al === 'end' ? x - total : x, by, size, bold);
    return;
  }
  const m = BAKED?.m[key];
  if (!m) {
    if (BAKED) noteMissing(text);
    return g.fillText(text, x, y);
  }
  const total = BAKED.adv[text] * size;
  drawBaked(g, m, al === 'center' ? x - total / 2 : al === 'right' || al === 'end' ? x - total : x, by, size);
}
// 縦書き：chars を、字のまん中の高さ ys[i]（px）に、x をまん中にして描く
export function fillSignColumn(g, chars, x, ys, bold = 0) {
  chars = [...chars];
  if (!chars.length) return;
  const size = sizeOf(g);
  const dy = ys.map((y) => (y - ys[0]) / size);
  const key = keyV(chars, dy, bold);
  if (LIVE) {
    remember(key, { kind: 'v', chars, dy, bold, size });
    return liveColumn(g, chars, x, ys[0], dy, size, bold);
  }
  const m = BAKED?.m[key];
  if (m) return drawBaked(g, m, x, ys[0], size);
  if (BAKED) noteMissing(chars.join(''));
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, x, ys[i]));
  g.restore();
}
// 描けなかった字・ことば（確かめ用）
export const missingGlyphs = () => [...missing];

// ---------- 焼く（このPCで ?bakeSigns のときだけ） ----------
//  出てきたことばを、出てきたいちばん大きな大きさ（48〜192px）で白い絵にして、2048px 四方のページに詰める
export async function bakeSigns(keepOld = true) {
  // keepOld：前に焼いたことばも残す（スマホの大きさでも開いて足すとき）。false なら、いま出てきたことばだけで焼き直す
  if (!LIVE || !GLYPHS) throw new Error('?bakeSigns を付けて開いたときだけ焼けます');
  // 前に焼いたことばも残す
  let old = null;
  try {
    old = await fetch('assets/fonts/sign_words.json').then((r) => (r.ok ? r.json() : null));
  } catch (e) {
    old = null;
  }
  const items = new Map(seen);
  if (keepOld && old?.src) for (const [k, o] of Object.entries(old.src)) if (!items.has(k)) items.set(k, o);
  const advText = new Set([...seenAdv, ...(keepOld ? Object.keys(old?.adv || {}) : []), ...[...items.values()].filter((o) => o.kind === 'h').map((o) => o.text)]);
  const scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const masks = [];
  for (const [key, o] of items) {
    const s = Math.min(192, Math.max(48, Math.ceil(o.size)));
    const pad = Math.ceil(s * (0.1 + (o.bold || 0)));
    const W = o.kind === 'h' ? Math.ceil(liveMeasure(scratch, o.text, s)) + pad * 2 : Math.ceil(s * 1.6) + pad * 2;
    const H = o.kind === 'h' ? Math.ceil(s * 1.3) + pad * 2 : Math.ceil(s * (o.dy[o.dy.length - 1] + 1.4)) + pad * 2;
    const ax = o.kind === 'h' ? pad : Math.round(W / 2); // 原点（よこ：左はし・基準線／たて：最初の字のまん中）
    const ay = o.kind === 'h' ? pad + Math.ceil(s * 1.0) : pad + Math.ceil(s * 0.7);
    scratch.canvas.width = W;
    scratch.canvas.height = H;
    scratch.clearRect(0, 0, W, H);
    scratch.fillStyle = '#ffffff';
    scratch.font = `${s}px sans-serif`;
    if (o.kind === 'h') liveDraw(scratch, o.text, ax, ay, s, o.bold || 0);
    else liveColumn(scratch, o.chars, ax, ay, o.dy, s, o.bold || 0);
    // 字のあるところだけ切り出す
    const d = scratch.getImageData(0, 0, W, H).data;
    let x0 = W;
    let y0 = H;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (d[(y * W + x) * 4 + 3] > 0) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 < 0) continue;
    x0 = Math.max(0, x0 - 1);
    y0 = Math.max(0, y0 - 1);
    x1 = Math.min(W - 1, x1 + 1);
    y1 = Math.min(H - 1, y1 + 1);
    const c = document.createElement('canvas');
    c.width = x1 - x0 + 1;
    c.height = y1 - y0 + 1;
    c.getContext('2d').drawImage(scratch.canvas, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    masks.push({ key, o, s, c, ox: x0 - ax, oy: y0 - ay });
  }
  // ページに詰める（高い順に棚に並べる）
  const PW = 2048;
  masks.sort((a, b) => b.c.height - a.c.height);
  const pages = [];
  let pg = null;
  let cx = 0;
  let cy = 0;
  let row = 0;
  const m = {};
  for (const k of masks) {
    const w = k.c.width + 2;
    const h = k.c.height + 2;
    if (pg && cx + w > PW) {
      cx = 0;
      cy += row;
      row = 0;
    }
    if (!pg || cy + h > PW) {
      pg = document.createElement('canvas').getContext('2d');
      pg.canvas.width = PW;
      pg.canvas.height = PW;
      pages.push(pg);
      cx = 0;
      cy = 0;
      row = 0;
    }
    pg.drawImage(k.c, cx + 1, cy + 1);
    m[k.key] = [pages.length - 1, cx + 1, cy + 1, k.c.width, k.c.height, k.ox, k.oy, k.s];
    cx += w;
    row = Math.max(row, h);
  }
  // 最後のページは使ったところまで切りつめる
  const last = pages[pages.length - 1];
  if (last) {
    const t = document.createElement('canvas').getContext('2d');
    t.canvas.width = PW;
    t.canvas.height = Math.max(1, cy + row);
    t.drawImage(last.canvas, 0, 0);
    pages[pages.length - 1] = t;
  }
  const adv = {};
  for (const t of advText) adv[t] = Math.round(liveMeasure(scratch, t, 1000)) / 1000;
  const src = {};
  for (const [k, o] of items) src[k] = o.kind === 'h' ? { kind: 'h', text: o.text, bold: o.bold, size: o.size } : { kind: 'v', chars: o.chars, dy: o.dy, bold: o.bold, size: o.size };
  const names = pages.map((_, i) => `sign_words_${i}.png`);
  const manifest = { v: 1, note: '看板のことばを ADSかざぐるま で焼いた絵（js/world/signFont.js の bakeSigns）', pages: names, adv, m, src };
  const body = JSON.stringify({ manifest, pages: pages.map((p) => p.canvas.toDataURL('image/png')) });
  const res = await fetch('/__bake_signs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  if (!res.ok) throw new Error(`書き出せなかった：${res.status}`);
  return { words: masks.length, pages: pages.length, missing: [...missing] };
}
