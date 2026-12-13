// =============================================================
//  ゲームコントローラー（USB・Bluetooth のゲームパッド）
//  ブラウザの Gamepad API で毎フレーム読む。つないだあと、どれかボタンを押すと使えるようになる（ブラウザの決まり）
//  ボタンの名前は Switch の並び（右=A・下=B・左=Y・上=X）。HORIPAD など、ブラウザが標準の並びに直さないパッドは、下の RAW で読みかえる
//  どのボタンで何をするかは main.js の gamepadFrame()
// =============================================================

const DEAD = 0.18; // スティックのまんなかの遊び（少しの傾きでは動かない）

// ブラウザが "standard" に直したときの番号（Switch の文字で呼ぶ：右の A は 1、下の B は 0）
const STD = { b: 0, a: 1, y: 2, x: 3, l: 4, r: 5, zl: 6, zr: 7, minus: 8, plus: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15, home: 16, capture: 17 };
// 標準に直らないとき（HORIPAD for Nintendo Switch などの、そのままの並び）
const RAW = { y: 0, b: 1, a: 2, x: 3, l: 4, r: 5, zl: 6, zr: 7, minus: 8, plus: 9, ls: 10, rs: 11, home: 12, capture: 13 };
const NAMES = Object.keys(STD);

function dead(v) {
  const a = Math.abs(v);
  return a < DEAD ? 0 : (Math.sign(v) * (a - DEAD)) / (1 - DEAD);
}

// 十字キーが「ハット」1本の軸で来るパッド：上=-1 から右回りに 1/7 ずつ、まんなか(押していない)は 1 より大きい
function hat(v) {
  if (v == null || v > 1.05 || v < -1.05) return {};
  const i = Math.round((v + 1) * 3.5) % 8; // 0=上 1=右上 2=右 3=右下 4=下 5=左下 6=左 7=左上
  return { up: i === 7 || i <= 1, right: i >= 1 && i <= 3, down: i >= 3 && i <= 5, left: i >= 5 && i <= 7 };
}

export class Gamepad {
  constructor() {
    this.index = -1;
    this.id = '';
    this.now = {};
    this.prev = {};
    this.lx = this.ly = this.rx = this.ry = 0;
    this.repeat = {}; // 十字キーを押しっぱなしのときの、くり返し
    window.addEventListener('gamepadconnected', (e) => {
      if (this.index < 0) this.index = e.gamepad.index;
      this.justConnected = e.gamepad.id;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this.index) this.index = -1;
    });
  }

  get connected() {
    return this.index >= 0;
  }

  // 毎フレーム1回。つながっていなければ false
  poll(dt) {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    let g = pads.find((p) => p.index === this.index);
    if (!g) {
      g = pads[0];
      this.index = g ? g.index : -1;
    }
    this._dt = dt;
    this.prev = this.now;
    this.now = {};
    if (!g) {
      this.lx = this.ly = this.rx = this.ry = 0;
      return false;
    }
    this.id = g.id;
    const std = g.mapping === 'standard';
    const map = std ? STD : RAW;
    const btn = (i) => i != null && !!g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5);
    for (const n of NAMES) this.now[n] = btn(map[n]);
    const ax = g.axes;
    this.lx = dead(ax[0] || 0);
    this.ly = dead(ax[1] || 0);
    if (std) {
      this.rx = dead(ax[2] || 0);
      this.ry = dead(ax[3] || 0);
    } else {
      // そのままの並び：右スティックは 2 と 5（または 2 と 3）、十字キーは 9 番の軸（ハット）か、14番より後ろのボタン
      this.rx = dead(ax[2] || 0);
      this.ry = dead((ax.length > 5 ? ax[5] : ax[3]) || 0);
      const h = hat(ax[9]);
      for (const n of ['up', 'down', 'left', 'right']) this.now[n] = !!h[n];
    }
    // 左スティックも、メニューの中では十字キーの代わり（大きく倒したときだけ）
    this.now.sup = this.ly < -0.55;
    this.now.sdown = this.ly > 0.55;
    this.now.sleft = this.lx < -0.55;
    this.now.sright = this.lx > 0.55;
    // 押しっぱなしの十字キー（と L・R）は、0.4秒後から 0.12秒ごとにくり返す（メニューの中を動くとき）
    for (const n of ['up', 'down', 'left', 'right', 'sup', 'sdown', 'sleft', 'sright', 'l', 'r', 'zl', 'zr']) {
      if (!this.now[n]) this.repeat[n] = 0;
      else this.repeat[n] = (this.repeat[n] || 0) + dt;
    }
    return true;
  }

  // 押した瞬間
  pressed(n) {
    return !!this.now[n] && !this.prev[n];
  }
  held(n) {
    return !!this.now[n];
  }
  // 押した瞬間＋押しっぱなしのくり返し
  tick(n) {
    if (this.pressed(n)) return true;
    const t = this.repeat[n] || 0;
    if (t < 0.4) return false;
    const k = Math.floor((t - 0.4) / 0.12);
    const was = Math.floor((t - 0.4 - (this._dt || 0)) / 0.12);
    return k !== was;
  }
  get active() {
    return NAMES.some((n) => this.now[n]) || Math.abs(this.lx) + Math.abs(this.ly) + Math.abs(this.rx) + Math.abs(this.ry) > 0;
  }
}

// ---------- 画面のボタンを十字キーで選ぶ（図鑑・マップ・エサ・住人のパネル） ----------
//  いま開いている画面の中のボタンから、押した向きにいちばん近いものへ光る枠を移す。A で押す
export class PadFocus {
  constructor() {
    this.el = null;
  }

  candidates(scope) {
    return [...scope.querySelectorAll('button, [role="button"], a[href], input, select')].filter((b) => {
      if (b.disabled || b.closest('[hidden]') || b.closest('.hidden')) return false;
      const r = b.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return false;
      return getComputedStyle(b).visibility !== 'hidden';
    });
  }

  set(el) {
    if (this.el === el) return;
    this.el?.classList.remove('gp-focus');
    this.el = el;
    if (!el) return;
    this.lastKey = keyOf(el);
    el.classList.add('gp-focus');
    el.focus?.({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  clear() {
    this.set(null);
  }

  // dir: [dx, dy]（画面の右・下が＋）
  move(scope, dir) {
    const list = this.candidates(scope);
    if (!list.length) return this.clear();
    if (!this.el || !list.includes(this.el)) return this.set(list[0]);
    const c = center(this.el);
    let best = null;
    let bestScore = Infinity;
    for (const b of list) {
      if (b === this.el) continue;
      const p = center(b);
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const along = dx * dir[0] + dy * dir[1];
      if (along <= 4) continue; // その向きにないもの
      const side = Math.abs(dx * dir[1] - dy * dir[0]);
      const score = along + side * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (best) this.set(best);
  }

  press(scope) {
    const list = this.candidates(scope);
    if (!list.length) return;
    if (!this.el || !list.includes(this.el)) return this.set(this.first(scope, list));
    const key = keyOf(this.el);
    this.el.click();
    // 押すと画面を描き直すUI（図鑑・行き先）は、同じボタンを探して枠を戻す
    if (key && !this.el.isConnected) {
      const again = scope.querySelector(key);
      this.el = null;
      if (again) this.set(again);
    }
  }

  // 画面を開いたとき、最初に枠を置くボタン（カード・ワープ・エサ → なければ先頭）
  first(scope, list = this.candidates(scope)) {
    for (const sel of ['.ynu-card[aria-pressed="true"]', '.ynu-card', '[data-warp]', '.yk-food-grid [aria-pressed="true"]', '.yk-food-grid button']) {
      const el = list.find((b) => b.matches(sel));
      if (el) return el;
    }
    return list[0] || null;
  }

  // 枠が消えたとき（描き直し・閉じた）は付けなおす
  keep(scope) {
    if (this.el && this.el.isConnected && scope.contains(this.el)) return;
    if (this.el && !this.el.isConnected) {
      const k = this.lastKey;
      this.el = null;
      const again = k && scope.querySelector(k);
      if (again) return this.set(again);
    }
    this.set(this.first(scope));
  }
}

// ボタンを見分ける印（描き直したあとに同じボタンを探す）
function keyOf(el) {
  for (const a of ['data-item', 'data-warp', 'data-filter', 'data-view', 'data-id', 'data-close']) {
    if (el.hasAttribute(a)) {
      const v = el.getAttribute(a);
      return v ? `[${a}="${CSS.escape(v)}"]` : `[${a}]`;
    }
  }
  return el.id ? `#${CSS.escape(el.id)}` : '';
}

function center(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
