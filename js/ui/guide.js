// =============================================================
//  操作説明（2026-12-14）
//  まん中にコントローラーの絵、左右に「ボタン → すること」の札を並べて、札からボタンへ線を引く。
//  コントローラー／キーボード・マウス／タッチ の3つを下のタブで切りかえる。
//  コントローラーは「泳ぐとき」「観察するとき」「メニュー」で、ボタンのすることが変わるので、上の切りかえで見せる。
//  ボタンのすることは main.js の gamepadFrame()・キーの key() と合わせてある（変えたら、ここも直す）
//  開く：画面下の「操作」ボタン・H キー・コントローラーの左スティック押しこみ・タイトルの「操作説明」
// =============================================================

const NS = 'http://www.w3.org/2000/svg';
// 2026-12-17 ユーザーのデザイン（卒制ゲームコントローラー説明パネル.pdf）に合わせた：
//   青緑の面・まん中に紺のコントローラー・左右に「紺の印｜黒い札」・同じ所を指す札は かっこ でまとめて1本の線
const W = 1308;
const H = 704;
const OX = 354; // コントローラーの絵を置く位置（絵の中の座標 + これ）
const OY = 122;
const CW = 315; // 札の幅・高さ
const CH = 54;

// コントローラーの絵の中の、ボタンの位置（600×380 の絵の中）
const AT = {
  zl: [206, 56], l: [196, 88], minus: [258, 128], lstick: [195, 160], ls: [195, 160],
  up: [250, 206], left: [228, 228], right: [272, 228], down: [250, 250], dpad: [250, 228],
  zr: [394, 56], r: [404, 88], plus: [342, 128], x: [405, 128], y: [373, 160], a: [437, 160], b: [405, 192],
  rstick: [350, 228], rs: [350, 228],
};
// 札：どのボタンを指すか（to）・札の印（badge）・左右どちらの列か
const PARTS = {
  lzl: { side: 'L', to: ['zl', 'l'], badge: 'L・ZL' },
  minus: { side: 'L', to: ['minus'], badge: '−' },
  lstick: { side: 'L', to: ['lstick'], badge: 'stickL' },
  ls: { side: 'L', to: ['ls'], badge: 'pressL' },
  dpad: { side: 'L', to: ['dpad'], badge: 'dpad' },
  up: { side: 'L', to: ['up'], badge: 'up' },
  left: { side: 'L', to: ['left'], badge: 'left' },
  right: { side: 'L', to: ['right'], badge: 'right' },
  down: { side: 'L', to: ['down'], badge: 'down' },
  rzr: { side: 'R', to: ['zr', 'r'], badge: 'R・ZR' },
  plus: { side: 'R', to: ['plus'], badge: '＋' },
  x: { side: 'R', to: ['x'], badge: 'X' },
  y: { side: 'R', to: ['y'], badge: 'Y' },
  a: { side: 'R', to: ['a'], badge: 'A' },
  b: { side: 'R', to: ['b'], badge: 'B' },
  rstick: { side: 'R', to: ['rstick'], badge: 'stickR' },
  rs: { side: 'R', to: ['rs'], badge: 'pressR' },
};
// 場面ごとの、ボタンのすること [日本語, 英語]
const MODES = {
  swim: {
    name: '泳ぐとき',
    map: {
      lzl: ['下へ泳ぐ', 'DOWN'],
      minus: ['餌をあげる', 'FEED AGAIN'],
      lstick: ['泳ぐ', 'SWIM'],
      ls: ['操作説明', 'PRESS · GUIDE'],
      up: ['ミッション', 'MISSION'],
      left: ['エリア', 'AREA'],
      right: ['マップ', 'MAP'],
      down: ['広場へ戻る', 'RETURN'],
      rzr: ['上へ泳ぐ', 'UP'],
      plus: ['マップ', 'MAP'],
      x: ['エサを選ぶ', 'FEED'],
      y: ['図鑑', 'LOG'],
      a: ['観察する', 'OBSERVE / ENTER'],
      b: ['やめる', 'CANCEL'],
      rstick: ['見回す', 'LOOK'],
      rs: ['ミッションへ案内', 'PRESS · ROUTE'],
    },
  },
  observe: {
    name: '観察するとき',
    map: {
      lzl: ['はなれて見る', 'ZOOM OUT'],
      minus: ['撮影', 'PHOTO'],
      lstick: ['まわりを回る', 'ORBIT'],
      ls: ['操作説明', 'PRESS · GUIDE'],
      rzr: ['近よって見る', 'ZOOM IN'],
      plus: ['マップ', 'MAP'],
      x: ['餌をあげる', 'FEED'],
      y: ['図鑑', 'LOG'],
      a: ['発見する・なでる', 'DISCOVER / HOLD TO PET'],
      b: ['もどる', 'BACK'],
      rstick: ['まわりを回る', 'ORBIT'],
    },
  },
  menu: {
    name: 'メニュー',
    map: {
      lzl: ['左のボタンへ', 'LEFT'],
      lstick: ['選ぶ', 'SELECT'],
      dpad: ['選ぶ', 'SELECT'],
      rzr: ['右のボタンへ', 'RIGHT'],
      a: ['決める', 'OK'],
      b: ['閉じる', 'CLOSE'],
      rstick: ['スクロール', 'SCROLL'],
    },
  },
};
// キーボード・マウス（main.js の key()・controls.js）
const KEYS = [
  ['泳ぐ', [
    [['W A S D', '↑←↓→'], '泳ぐ'],
    [['Space', 'E'], '上へ泳ぐ'],
    [['Shift', 'Q'], '下へ泳ぐ'],
    [['ドラッグ'], '見回す'],
    [['ホイール'], 'カメラを寄せる・引く'],
  ]],
  ['生き物', [
    [['クリック'], '生き物を観察する'],
    [['E'], '観察する・入る・発見する'],
    [['X'], '餌をあげる（観察中）'],
    [['C'], '撮影（観察中）'],
    [['G'], 'さっきのエサを投げる'],
  ]],
  ['画面', [
    [['M'], 'マップ'],
    [['J'], '図鑑'],
    [['F'], '全画面'],
    [['H'], '操作説明'],
    [['Esc'], 'もどる・閉じる'],
  ]],
];
const TOUCH = [
  ['泳ぐ', [
    [['左下のスティック'], '泳ぐ'],
    [['上へ', '下へ'], '上下に泳ぐ（押しているあいだ）'],
    [['スワイプ'], '見回す'],
    [['ピンチ'], 'カメラを寄せる・引く'],
  ]],
  ['生き物', [
    [['タップ'], '生き物を観察する'],
    [['エサ'], 'エサを選んで、投げる場所をタップ'],
    [['発見する'], '見つけた生き物を図鑑に登録'],
  ]],
  ['画面', [
    [['エリア', 'マップ'], '行き先を選ぶ'],
    [['図鑑'], '見つけた生き物'],
    [['広場へ'], '中央広場へもどる'],
  ]],
];

const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
};

// ---------- コントローラーの絵（線画） ----------
function drawPad(g) {
  const mir = (d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${600 - +x} ${y}`);
  const ZL = 'M150 80 C165 48 222 38 260 48 L262 66 C222 58 172 64 156 86 Z';
  const LB = 'M136 104 C150 76 215 66 264 74 L264 88 C215 82 166 88 152 106 Z';
  for (const [d, k] of [[ZL, 'zl'], [mir(ZL), 'zr'], [LB, 'l'], [mir(LB), 'r']]) el('path', { d, class: 'gp-trig', 'data-part': k }, g);
  el('path', {
    class: 'gp-body',
    d: 'M150 96 C200 82 260 80 300 82 C340 80 400 82 450 96 C505 112 535 210 555 300 C566 348 515 362 490 332 C466 304 448 280 418 276 L182 276 C152 280 134 304 110 332 C85 362 34 348 45 300 C65 210 95 112 150 96 Z',
  }, g);
  // スティック
  for (const [k, kk, [x, y]] of [['lstick', 'ls', AT.lstick], ['rstick', 'rs', AT.rstick]]) {
    const s = el('g', { 'data-part': k, class: 'gp-btn' }, g);
    el('circle', { cx: x, cy: y, r: 31, class: 'gp-well' }, s);
    el('circle', { cx: x, cy: y, r: 20, class: 'gp-cap', 'data-part': kk }, s);
  }
  // 十字キー
  {
    const [x, y] = AT.dpad;
    const d = el('g', { 'data-part': 'dpad', class: 'gp-btn' }, g);
    el('path', { class: 'gp-cap', d: `M${x - 9} ${y - 31} h18 v22 h22 v18 h-22 v22 h-18 v-22 h-22 v-18 h22 z` }, d);
    for (const [k, px, py] of [['up', x, y - 20], ['down', x, y + 20], ['left', x - 20, y], ['right', x + 20, y]]) el('circle', { cx: px, cy: py, r: 3, class: 'gp-dot', 'data-part': k }, d);
  }
  // ABXY
  for (const k of ['x', 'a', 'b', 'y']) {
    const [x, y] = AT[k];
    const b = el('g', { 'data-part': k, class: 'gp-btn' }, g);
    el('circle', { cx: x, cy: y, r: 14, class: 'gp-cap' }, b);
    el('text', { x, y: y + 5, class: 'gp-letter' }, b).textContent = k.toUpperCase();
  }
  // − ＋ と、まん中の小さなボタン
  {
    const [mx, my] = AT.minus;
    const m = el('g', { 'data-part': 'minus', class: 'gp-btn' }, g);
    el('circle', { cx: mx, cy: my, r: 9, class: 'gp-cap' }, m);
    el('path', { d: `M${mx - 4} ${my} h8`, class: 'gp-mark' }, m);
    const [px, py] = AT.plus;
    const p = el('g', { 'data-part': 'plus', class: 'gp-btn' }, g);
    el('circle', { cx: px, cy: py, r: 9, class: 'gp-cap' }, p);
    el('path', { d: `M${px - 4} ${py} h8 M${px} ${py - 4} v8`, class: 'gp-mark' }, p);
    el('rect', { x: 266, y: 154, width: 12, height: 12, rx: 2, class: 'gp-small' }, g);
    el('circle', { cx: 328, cy: 160, r: 7, class: 'gp-small' }, g);
  }
}

// 札の印（ボタンの形）
function badge(g, kind, x, y) {
  const b = el('g', { class: 'gb', transform: `translate(${x} ${y})` }, g);
  const txt = (s, size = 15) => {
    const t = el('text', { x: 0, y: size * 0.36, class: 'gb-t', 'font-size': size }, b);
    t.textContent = s;
  };
  if (['A', 'B', 'X', 'Y'].includes(kind)) {
    el('circle', { r: 15, class: 'gb-c' }, b);
    txt(kind, 15);
  } else if (kind === '−' || kind === '＋') {
    el('circle', { r: 12, class: 'gb-c' }, b);
    el('path', { d: kind === '−' ? 'M-5 0h10' : 'M-5 0h10M0 -5v10', class: 'gb-m' }, b);
  } else if (kind.includes('・')) {
    el('rect', { x: -27, y: -13, width: 54, height: 26, rx: 9, class: 'gb-c' }, b);
    txt(kind, 12);
  } else if (kind.startsWith('stick') || kind.startsWith('press')) {
    el('circle', { r: 15, class: 'gb-c' }, b);
    el('circle', { r: 8, class: 'gb-m' }, b);
    if (kind.startsWith('stick')) el('path', { d: 'M0 -21l-3 4h6zM0 21l-3 -4h6zM-21 0l4 -3v6zM21 0l-4 -3v6z', class: 'gb-f' }, b);
    else el('path', { d: 'M0 -24v8M-4 -20l4 4 4 -4', class: 'gb-m' }, b);
    const t = el('text', { x: 24, y: 14, class: 'gb-t', 'font-size': 10 }, b);
    t.textContent = kind.endsWith('L') ? 'L' : 'R';
  } else {
    // 十字キー（押す所を光らせる）
    el('path', { d: 'M-5 -16h10v11h11v10h-11v11h-10v-11h-11v-10h11z', class: 'gb-c' }, b);
    const hot = { up: 'M-5 -16h10v9h-10z', down: 'M-5 7h10v9h-10z', left: 'M-16 -5h9v10h-9z', right: 'M7 -5h9v10h-9z' }[kind];
    if (hot) el('path', { d: hot, class: 'gb-f' }, b);
  }
  return b;
}

// 同じ所を指す札は、ひとまとめにして線を1本にする（デザインの かっこ）
const GROUP = { lstick: 'lstick', ls: 'lstick', dpad: 'dpad', up: 'dpad', left: 'dpad', right: 'dpad', down: 'dpad', x: 'abxy', y: 'abxy', a: 'abxy', b: 'abxy', rstick: 'rstick', rs: 'rstick' };
const GROUP_AT = { lstick: 'lstick', dpad: 'dpad', abxy: 'b', rstick: 'rstick' }; // まとめた線の行き先

export function padSvg(mode) { // 操作説明の絵だけを書き出すとき（PDF など）にも使う
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'guide-svg', role: 'img', 'aria-label': `コントローラーの操作（${MODES[mode].name}）` });
  const lines = el('g', { class: 'gl' }, svg);
  const pad = el('g', { class: 'gp', transform: `translate(${OX} ${OY})` }, svg);
  drawPad(pad);
  const labels = el('g', {}, svg);
  const map = MODES[mode].map;
  const GAP_IN = 18; // まとまりの中の札のすきま
  const hot = (to) => {
    svg.querySelectorAll('[data-part],[data-for]').forEach((n) => n.classList.toggle('hot', to.some((t) => (n.dataset.part || n.dataset.for || '').split(' ').includes(t))));
  };
  for (const side of ['L', 'R']) {
    const L = side === 'L';
    // 指すボタンの高さの順に並べる（線が交わらないように）
    const list = Object.keys(map)
      .filter((k) => PARTS[k].side === side)
      .sort((p, q) => AT[PARTS[p].to[0]][1] - AT[PARTS[q].to[0]][1] || AT[PARTS[p].to[0]][0] - AT[PARTS[q].to[0]][0]);
    const groups = [];
    for (const k of list) {
      const gk = GROUP[k] || k;
      const last = groups[groups.length - 1];
      if (last && last.key === gk) last.items.push(k);
      else groups.push({ key: gk, items: [k] });
    }
    const n = list.length;
    const inner = list.length - groups.length;
    const gapOut = groups.length > 1 ? Math.min(60, (H - 74 - n * CH - inner * GAP_IN) / (groups.length - 1)) : 0;
    let y = (H - (n * CH + inner * GAP_IN + (groups.length - 1) * gapOut)) / 2 + CH / 2;
    const x0 = L ? 40 : W - 40 - CW;
    const end = L ? x0 + CW : x0; // 線が出る側のはし
    const dir = L ? 1 : -1;
    for (const G of groups) {
      const ys = [];
      for (const k of G.items) {
        const P = PARTS[k];
        const [ja, en] = map[k];
        const g = el('g', { class: 'gcard', 'data-for': P.to.join(' ') }, labels);
        // 左：紺（印）｜右：黒（文字）、さかいは斜め。右のはしは丸く（デザインどおり左右の列とも同じ向き）
        const r = CH / 2;
        el('path', { d: `M${x0} ${y - r} H${x0 + CW - r} A${r} ${r} 0 0 1 ${x0 + CW - r} ${y + r} H${x0} Z`, class: 'gcard-bg' }, g);
        el('path', { d: `M${x0} ${y - r} H${x0 + 160} L${x0 + 105} ${y + r} H${x0} Z`, class: 'gcard-key' }, g);
        badge(g, P.badge, x0 + 58, y);
        const t = el('text', { x: x0 + 105 + (CW - 105) / 2 + 10, y: y + 6, class: 'gcard-ja', 'text-anchor': 'middle' }, g);
        t.textContent = ja;
        const ti = el('title', {}, g);
        ti.textContent = `${ja}（${en}）`;
        g.addEventListener('pointerenter', () => hot(P.to));
        g.addEventListener('pointerleave', () => svg.querySelectorAll('.hot').forEach((x) => x.classList.remove('hot')));
        ys.push(y);
        y += CH + GAP_IN;
      }
      y += gapOut - GAP_IN;
      // 線：札のはし →（まとめるときは かっこ）→ 少し横へ → ボタン
      const forAll = G.items.flatMap((k) => PARTS[k].to);
      const tos = G.items.length > 1 ? [GROUP_AT[G.key] || PARTS[G.items[0]].to[0]] : PARTS[G.items[0]].to.slice(0, 1);
      let sx = end;
      let sy = ys[0];
      if (G.items.length > 1) {
        const bx = end + dir * 25;
        for (const yy of ys) el('polyline', { points: `${end},${yy} ${bx},${yy}`, class: 'gline', 'data-for': forAll.join(' ') }, lines);
        el('polyline', { points: `${bx},${ys[0]} ${bx},${ys[ys.length - 1]}`, class: 'gline', 'data-for': forAll.join(' ') }, lines);
        sx = bx;
        sy = (ys[0] + ys[ys.length - 1]) / 2;
      }
      const kx = end + dir * 95;
      for (const to of tos) {
        const [px, py] = AT[to];
        el('polyline', { points: `${sx},${sy} ${kx},${sy} ${px + OX},${py + OY}`, class: 'gline', 'data-for': forAll.join(' ') }, lines);
      }
    }
  }
  return svg;
}

function keyList(groups, touch) {
  const wrap = document.createElement('div');
  wrap.className = 'guide-keys' + (touch ? ' touch' : '');
  for (const [title, rows] of groups) {
    const col = document.createElement('section');
    col.className = 'guide-col';
    const h = document.createElement('h3');
    h.textContent = title;
    col.append(h);
    for (const [keys, what] of rows) {
      const r = document.createElement('div');
      r.className = 'guide-row';
      const ks = document.createElement('span');
      ks.className = 'guide-kbds';
      keys.forEach((k, i) => {
        if (i) ks.append(Object.assign(document.createElement('span'), { className: 'or', textContent: '／' }));
        // 'W A S D' のように空白で区切ったキーは、ひと組として並べる
        for (const kk of k.split(' ')) ks.append(Object.assign(document.createElement('kbd'), { textContent: kk, className: kk.length > 2 && !/^[↑←↓→]+$/.test(kk) ? 'wide' : '' }));
      });
      r.append(ks, Object.assign(document.createElement('span'), { className: 'what', textContent: what }));
      col.append(r);
    }
    wrap.append(col);
  }
  return wrap;
}

const TAB_ICONS = {
  pad: '<path d="M7 8h10c3 0 4.5 3 5 7 .4 3-2 4-3.5 2.4L16 15H8l-2.5 2.4C4 19 1.6 18 2 15c.5-4 2-7 5-7z"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".8" fill="currentColor"/><circle cx="18" cy="13" r=".8" fill="currentColor"/>',
  keys: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h1M10 10h1M14 10h1M18 10h0M6 14h12"/>',
  touch: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 19h4"/>',
};

export class ControlsGuide {
  constructor({ touch = false } = {}) {
    this.device = touch ? 'touch' : 'keys';
    this.mode = 'swim';
    const m = document.createElement('div');
    m.id = 'guide-modal';
    m.className = 'modal hidden';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-label', '操作説明');
    m.innerHTML = `<div class="modal-box guide-box">
      <div class="guide-head">
        <h2><img src="assets/logo.svg" alt="夜海不夜城"><span>ー操作方法ー</span></h2>
        <div class="guide-tabs" role="tablist" aria-label="操作するもの"></div>
        <button type="button" class="btn btn-icon close guide-close" data-close aria-label="閉じる">×</button>
      </div>
      <div class="guide-body">
        <div class="guide-modes" role="tablist" aria-label="場面"></div>
        <div class="guide-stage"></div>
      </div>
      <div class="guide-bottom">
        <p class="guide-tag">夜の街を自由に泳いで、生き物を見つけよう</p>
        <p class="guide-foot"><span class="gp-only">B</span><span class="kb-only">Esc</span> で閉じる</p>
      </div>
    </div>`;
    document.body.append(m);
    this.root = m;
    this.stage = m.querySelector('.guide-stage');
    this.modesEl = m.querySelector('.guide-modes');
    this.tabsEl = m.querySelector('.guide-tabs');
    m.addEventListener('click', (e) => {
      if (e.target === m) this.close();
    });
    m.querySelector('.guide-close').addEventListener('click', () => this.close());
    for (const [id, name] of [['pad', 'コントローラー'], ['keys', 'キーボード・マウス'], ['touch', 'タッチ']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'guide-tab';
      b.dataset.tab = id;
      b.setAttribute('role', 'tab');
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${TAB_ICONS[id]}</svg><span>${name}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.show(id);
      });
      this.tabsEl.append(b);
    }
    for (const [id, M] of Object.entries(MODES)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'guide-mode';
      b.dataset.mode = id;
      b.setAttribute('role', 'tab');
      b.textContent = M.name;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.mode = id;
        this.show('pad');
      });
      this.modesEl.append(b);
    }
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  // device：'pad' | 'keys' | 'touch'。mode：'swim' | 'observe' | 'menu'
  open(device, mode) {
    if (mode) this.mode = mode;
    document.querySelectorAll('.modal').forEach((x) => x !== this.root && x.classList.add('hidden'));
    this.root.classList.remove('hidden');
    this.show(device || this.device);
  }

  close() {
    this.root.classList.add('hidden');
  }

  toggle(device, mode) {
    if (this.isOpen) this.close();
    else this.open(device, mode);
  }

  show(device) {
    this.device = device;
    this.stage.replaceChildren(device === 'pad' ? padSvg(this.mode) : keyList(device === 'touch' ? TOUCH : KEYS, device === 'touch'));
    this.modesEl.hidden = device !== 'pad';
    for (const b of this.tabsEl.children) b.setAttribute('aria-selected', String(b.dataset.tab === device));
    for (const b of this.modesEl.children) b.setAttribute('aria-selected', String(b.dataset.mode === this.mode));
  }
}
