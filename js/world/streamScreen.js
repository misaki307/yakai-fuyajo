// =============================================================
//  ラッコの配信部屋のモニター：ゲーム実況の画面（動く）
//  ・正面のモニター：ゲームの画面＋LIVE の札・視聴者数・コメント欄・顔のワイプ
//  ・右のモニター：流れるコメント（大きめ）
//  シーン（streamer.glb）の画面の板（材質の名前で探す）の少し手前に、canvas の板を重ねる。
//  ゲームはこのサイトだけのオリジナル（夜の海の街を、小さな潜水艇で進む横スクロール）。
//  部屋にいるときだけ、1秒に 15 回描き直す。
// =============================================================
import * as THREE from 'three';

const FPS = 15;
const PIX = 2; // ゲーム画面のドットの大きさ（canvas の px）

// 視聴者のコメント（生き物はしゃべらない：これは画面の中の、見ている人たちの文字）
const CHAT = [
  ['しおだま', 'こんばんは〜'],
  ['深夜組', 'きたー！'],
  ['nanami', 'そこジャンプ！'],
  ['うみうし推し', 'うますぎ'],
  ['ねむい', '888888'],
  ['tako_8', '初見です'],
  ['くらげ', 'いまの神回避'],
  ['夜更かし', 'BGMすき'],
  ['mizu', 'ボスくる？'],
  ['すいみん不足', 'がんばれー'],
  ['ぺんぎん', 'おしい！'],
  ['あわ', 'コイン取り忘れてるｗ'],
  ['shell', 'その道 近道だよ'],
  ['海底在住', 'かわいい'],
  ['ほたるいか', 'ナイス！'],
  ['ねこざめ', '今日なんステージまで？'],
  ['夜海', 'ｗｗｗ'],
  ['つきみ', '手元見せて'],
];
const GIFTS = [
  ['深海の常連', '¥500', 'いつも見てます！'],
  ['夜勤明け', '¥1,000', 'エサ代にしてください'],
  ['こんぶ', '¥300', 'ナイスラン！'],
];
const NAME_COLORS = ['#7fe8ff', '#ffb86b', '#ff7fb8', '#b8ff7f', '#c9a0ff', '#ffe37f'];

// ---------- オリジナルのゲーム（横スクロール） ----------
class Game {
  constructor(w, h) {
    this.w = w; // ドット単位
    this.h = h;
    this.reset();
  }
  reset() {
    this.t = 0;
    this.x = 0; // スクロール
    this.sub = { y: this.h * 0.5, vy: 0, hurt: 0 };
    this.coins = [];
    this.foes = [];
    this.bubbles = [];
    this.score = 0;
    this.life = 3;
    this.stage = 1 + Math.floor(Math.random() * 6);
    this.next = 0;
  }
  ground(x) {
    // 海底の街のビルの高さ（ドット）
    const k = Math.floor(x / 14);
    const r = Math.sin(k * 12.9898) * 43758.5453;
    return Math.floor(8 + (r - Math.floor(r)) * 22);
  }
  step(dt) {
    this.t += dt;
    this.x += dt * 26;
    const s = this.sub;
    // 自動で遊ぶ：前の敵・コインを見て上下する
    let goal = this.h * 0.45 + Math.sin(this.t * 0.9) * 10;
    const near = (a) => a.filter((o) => o.x - this.x > 18 && o.x - this.x < 70);
    const c = near(this.coins)[0];
    if (c) goal = c.y;
    for (const f of near(this.foes)) if (Math.abs(f.y - goal) < 9) goal = f.y > goal ? f.y - 14 : f.y + 14;
    goal = Math.max(10, Math.min(this.h - this.ground(this.x + 20) - 8, goal));
    s.vy += (goal - s.y) * dt * 5 - s.vy * dt * 3;
    s.y += s.vy * dt * 6;
    s.hurt = Math.max(0, s.hurt - dt);
    // 出てくるもの
    if (this.x > this.next) {
      this.next = this.x + 18 + Math.random() * 26;
      const y = 10 + Math.random() * (this.h - 46);
      if (Math.random() < 0.55) for (let i = 0; i < 3; i++) this.coins.push({ x: this.x + this.w + 6 + i * 8, y });
      else this.foes.push({ x: this.x + this.w + 6, y, ph: Math.random() * 6, kind: Math.random() < 0.5 ? 'puff' : 'jelly' });
    }
    const px = this.x + 24;
    this.coins = this.coins.filter((o) => {
      if (Math.abs(o.x - px) < 5 && Math.abs(o.y - s.y) < 6) {
        this.score += 100;
        return false;
      }
      return o.x > this.x - 8;
    });
    this.foes = this.foes.filter((o) => {
      o.y += Math.sin(this.t * 2 + o.ph) * dt * 8;
      if (!s.hurt && Math.abs(o.x - px) < 6 && Math.abs(o.y - s.y) < 6) {
        s.hurt = 1.5;
        this.life--;
        if (this.life <= 0) this.reset();
        return false;
      }
      return o.x > this.x - 10;
    });
    if (Math.random() < dt * 6) this.bubbles.push({ x: px - 6, y: s.y, t: 0 });
    this.bubbles = this.bubbles.filter((b) => (b.t += dt) < 1.4);
    this.score += dt * 10; // 進んだぶんの点
  }
  draw(g, ox, oy, P) {
    const W = this.w;
    const H = this.h;
    const R = (x, y, w, h, col) => {
      g.fillStyle = col;
      g.fillRect(ox + Math.round(x) * P, oy + Math.round(y) * P, w * P, h * P);
    };
    // 空（夜の海）
    const sky = g.createLinearGradient(0, oy, 0, oy + H * P);
    sky.addColorStop(0, '#0b1240');
    sky.addColorStop(1, '#1d3b6e');
    g.fillStyle = sky;
    g.fillRect(ox, oy, W * P, H * P);
    // 遠くのビル（ゆっくり）
    for (let i = -1; i < W / 10 + 2; i++) {
      const wx = i * 10 - ((this.x * 0.3) % 10);
      const k = Math.floor((this.x * 0.3) / 10) + i;
      const r = Math.abs(Math.sin(k * 7.13)) * 30;
      R(wx, H - 20 - r, 9, 20 + r, '#16234f');
      if (k % 3 === 0) R(wx + 3, H - 14 - r, 2, 2, '#ffd36b');
    }
    // 光の筋・泡
    for (let i = 0; i < 12; i++) {
      const bx = (i * 37 - this.t * 4 * (1 + (i % 3))) % W;
      R((bx + W) % W, (H - ((this.t * 9 + i * 23) % H)) | 0, 1, 1, '#5fd1ff');
    }
    // 手前の街（ネオンのビル）
    for (let i = -1; i < W / 14 + 2; i++) {
      const gx = i * 14 - (this.x % 14);
      const gh = this.ground(this.x - (this.x % 14) + i * 14);
      R(gx, H - gh, 13, gh, '#26205a');
      R(gx, H - gh, 13, 1, i % 2 ? '#ff4fd8' : '#4ff3ff');
      for (let wy = H - gh + 3; wy < H - 2; wy += 4) for (let wx2 = 2; wx2 < 12; wx2 += 4) if ((wx2 + wy + i) % 3) R(gx + wx2, wy, 2, 2, '#ffcf5a');
    }
    // コイン（貝がら）
    for (const o of this.coins) {
      const sx = o.x - this.x;
      const sp = Math.abs(Math.sin(this.t * 6 + o.x));
      R(sx - 2 * sp, o.y - 2, Math.max(1, Math.round(4 * sp)), 4, '#ffd84a');
    }
    // 敵：ふぐ／くらげ
    for (const o of this.foes) {
      const sx = o.x - this.x;
      if (o.kind === 'puff') {
        R(sx - 3, o.y - 3, 7, 6, '#f2a23a');
        R(sx - 4, o.y - 1, 1, 2, '#f2a23a');
        R(sx - 2, o.y - 2, 1, 1, '#1a1a2a');
        R(sx + 1, o.y - 4, 1, 1, '#ffe0a0');
        R(sx + 4, o.y - 1, 1, 1, '#ffe0a0');
      } else {
        R(sx - 3, o.y - 3, 7, 4, '#ff7fe6');
        for (let k = 0; k < 4; k++) R(sx - 3 + k * 2, o.y + 1 + ((this.t * 4 + k) % 2 | 0), 1, 3, '#ffb3f2');
      }
    }
    // 自機：小さな潜水艇
    const s = this.sub;
    if (!(s.hurt && Math.floor(this.t * 12) % 2)) {
      const sx = 24;
      R(sx - 6, s.y - 3, 11, 6, '#ffe14d');
      R(sx - 4, s.y - 5, 5, 2, '#ffe14d');
      R(sx + 1, s.y - 2, 3, 3, '#8ff0ff');
      R(sx - 8, s.y - 1, 2, 2, '#ff6a4a');
      R(sx - 8 - ((this.t * 10) % 2 | 0), s.y - 2, 1, 4, '#ffffff');
    }
    for (const b of this.bubbles) R(b.x - this.x - b.t * 10, b.y - b.t * 8, 1, 1, '#bff6ff');
    // ゲームの文字（スコア・残り）
    g.font = `bold ${5 * P}px monospace`;
    g.textBaseline = 'top';
    g.fillStyle = '#ffffff';
    g.fillText(`SCORE ${String(Math.floor(this.score)).padStart(6, '0')}`, ox + 4 * P, oy + 3 * P);
    g.fillStyle = '#7fe8ff';
    g.fillText(`STAGE ${this.stage}-${1 + (Math.floor(this.x / 600) % 4)}`, ox + (W / 2 - 14) * P, oy + 3 * P);
    for (let i = 0; i < this.life; i++) R(W - 8 - i * 7, 4, 5, 4, '#ff5a7a');
  }
}

// ---------- 顔のワイプ（ラッコ。ドット絵） ----------
function drawFace(g, x, y, w, h, t, talking) {
  g.fillStyle = '#20314f';
  g.fillRect(x, y, w, h);
  const P = Math.floor(Math.min(w, h) / 22);
  const cx = x + w / 2;
  const cy = y + h * 0.58;
  const R = (dx, dy, ww, hh, col) => {
    g.fillStyle = col;
    g.fillRect(Math.round(cx + dx * P), Math.round(cy + dy * P), ww * P, hh * P);
  };
  const bob = Math.round(Math.sin(t * 2.2) * 0.6);
  // ヘッドホン
  R(-9, -9 + bob, 18, 2, '#1d1d2b');
  R(-10, -5 + bob, 3, 6, '#ff4a6a');
  R(7, -5 + bob, 3, 6, '#ff4a6a');
  // 顔
  R(-7, -8 + bob, 14, 13, '#8a5a3c');
  R(-5, -3 + bob, 10, 8, '#e9d6bf');
  // 目（ときどきまばたき）
  const blink = t % 4 < 0.15;
  R(-4, -4 + bob, 2, blink ? 1 : 2, '#121218');
  R(2, -4 + bob, 2, blink ? 1 : 2, '#121218');
  // 鼻と口
  R(-1, -1 + bob, 2, 1, '#2a1a14');
  const open = talking ? Math.abs(Math.sin(t * 11)) > 0.4 : false;
  R(-1, 1 + bob, 2, open ? 2 : 1, open ? '#7a2a3a' : '#5a3a2a');
  // 体
  R(-8, 5 + bob, 16, 6, '#8a5a3c');
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.fillRect(x, y, w, h * 0.12);
}

// ---------- 画面 ----------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.userData.live = true; // 遊んでいる間ずっと描きかえる（lowmem.js で手放さない）
  return { c, g: c.getContext('2d'), tex };
}

// 材質の名前の板（4頂点）を探して、その手前に canvas の板を置く
function overlay(root, matName, w, h, { bounds = null, lift = 0.012 } = {}) {
  let hit = null;
  root.traverse((o) => {
    if (hit || !o.isMesh) return;
    if ([].concat(o.material).some((m) => m.name === matName)) hit = o;
  });
  if (!hit) return null;
  hit.geometry.computeBoundingBox();
  const b = bounds || hit.geometry.boundingBox;
  const cv = makeCanvas(w, h);
  const mat = new THREE.MeshBasicMaterial({ map: cv.tex, color: new THREE.Color(0.85, 0.85, 0.85), fog: true });
  const pw = b.max.x - b.min.x;
  const ph = b.max.y - b.min.y;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat);
  plane.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z + lift); // 画面は +z（部屋の手前）を向いている
  plane.renderOrder = 2;
  plane.userData.streamScreen = true;
  hit.parent.add(plane);
  return { ...cv, plane, box: b };
}

// シーンにもとからある画面の上の文字・札（Interface text・Muted text・Live red など。全部の画面で1つの形）から、
// 重ねた画面の上にあるものだけを消す（画面の板そのものと、重ねた canvas の板は残す）
const KEEP = new Set(['Interface background', 'Pixel game capture', 'Right game capture', 'Upper studio dashboard']);
function cutText(root, boxes) {
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && !o.userData.streamScreen && ![].concat(o.material).some((m) => KEEP.has(m.name))) meshes.push(o);
  });
  for (const o of meshes) {
    const geo = o.geometry;
    const pos = geo.attributes.position;
    const idx = geo.index ? geo.index.array : [...Array(pos.count).keys()];
    const inside = (i) => boxes.some((b) => {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      return x > b.min.x - 0.02 && x < b.max.x + 0.02 && y > b.min.y - 0.02 && y < b.max.y + 0.02 && z > b.max.z - 0.005 && z < b.max.z + 0.08;
    });
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) if (!(inside(idx[t]) && inside(idx[t + 1]) && inside(idx[t + 2]))) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    if (keep.length !== idx.length) geo.setIndex(keep);
  }
}

export function buildStreamScreens(STAGE) {
  const L = STAGE.locs.streamer;
  if (!L) return { update() {} };
  const root = L.group;

  // 正面のモニター：画面の枠ぜんぶ（Interface background の板、16:9）に重ねる
  let bg = null;
  root.traverse((o) => {
    if (!bg && o.isMesh && [].concat(o.material).some((m) => m.name === 'Interface background')) bg = o;
  });
  bg?.geometry.computeBoundingBox();
  const main = bg ? overlay(root, 'Interface background', 640, 360, { bounds: bg.geometry.boundingBox, lift: 0.01 }) : null;
  const side = overlay(root, 'Right game capture', 384, 220, { lift: 0.012 });
  cutText(root, [main && bg.geometry.boundingBox, side && side.box].filter(Boolean));

  const GW = 216; // ゲーム画面（ドット）
  const GH = 126;
  const game = new Game(GW, GH);
  const chat = [];
  let chatT = 0;
  let giftT = 8;
  let viewers = 1200 + Math.floor(Math.random() * 300);
  let acc = 0;
  let time = 0;

  const pushChat = () => {
    const [n, m] = CHAT[Math.floor(Math.random() * CHAT.length)];
    chat.push({ n, m, col: NAME_COLORS[Math.floor(Math.random() * NAME_COLORS.length)], t: time });
    if (chat.length > 30) chat.shift();
  };
  for (let i = 0; i < 10; i++) pushChat();

  function drawMain() {
    const { g, c } = main;
    const W = c.width;
    const H = c.height;
    g.fillStyle = '#0a0d18';
    g.fillRect(0, 0, W, H);
    // 上の帯
    g.fillStyle = '#141a2e';
    g.fillRect(0, 0, W, 26);
    const on = Math.floor(time * 1.5) % 2;
    g.fillStyle = '#ff2d55';
    g.fillRect(8, 6, 46, 15);
    g.fillStyle = '#fff';
    g.font = 'bold 11px sans-serif';
    g.textBaseline = 'middle';
    g.fillText(on ? '● LIVE' : '○ LIVE', 12, 14);
    g.font = 'bold 12px sans-serif';
    g.fillText('【深夜ゲーム実況】潜水艇で夜の街を抜ける！', 62, 14);
    g.fillStyle = '#9fb3d9';
    g.font = '11px sans-serif';
    const mm = Math.floor(time / 60) + 83;
    g.fillText(`視聴 ${viewers.toLocaleString()}   ${Math.floor(mm / 60)}:${String(mm % 60).padStart(2, '0')}:${String(Math.floor(time) % 60).padStart(2, '0')}`, W - 150, 14);
    // ゲーム画面
    const gx = 8;
    const gy = 32;
    game.draw(g, gx, gy, PIX);
    g.strokeStyle = '#2a3a66';
    g.lineWidth = 2;
    g.strokeRect(gx - 1, gy - 1, GW * PIX + 2, GH * PIX + 2);
    // 顔のワイプ（ゲーム画面の右下）
    const fw = 92;
    const fh = 70;
    const fx = gx + GW * PIX - fw - 6;
    const fy = gy + GH * PIX - fh - 6;
    drawFace(g, fx, fy, fw, fh, time, Math.sin(time * 0.7) > -0.2);
    g.strokeStyle = '#ff4a6a';
    g.strokeRect(fx, fy, fw, fh);
    // コメント欄（右）
    const cx = gx + GW * PIX + 8;
    const cw = W - cx - 6;
    g.fillStyle = '#10162a';
    g.fillRect(cx, 32, cw, H - 38);
    drawChat(g, cx + 6, 56, cw - 12, H - 66, 12);
    g.fillStyle = '#10162a';
    g.fillRect(cx, 32, cw, 26);
    g.fillStyle = '#7fe8ff';
    g.font = 'bold 11px sans-serif';
    g.textBaseline = 'middle';
    g.fillText('チャット', cx + 8, 45);
    // 下の帯：ゲームの情報
    g.fillStyle = '#9fb3d9';
    g.font = '10px sans-serif';
    g.fillText('🎮 プレイ中：シェルランナー DEEP CITY（夜海不夜城オリジナル）', gx, H - 8);
  }

  function drawChat(g, x, y, w, h, size) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    const line = size + 8;
    let yy = y + h - line;
    for (let i = chat.length - 1; i >= 0 && yy > y - line * 2; i--, yy -= line) {
      const m = chat[i];
      if (m.gift) {
        // 投げ銭：2行の金色の札（上：名前と金額／下：ひとこと）
        yy -= line;
        g.fillStyle = '#e8a815';
        g.fillRect(x, yy - 2, w, line * 2 - 2);
        g.textBaseline = 'top';
        g.fillStyle = '#1a1206';
        g.font = `bold ${size}px sans-serif`;
        g.fillText(`${m.n}  ${m.gift}`, x + 4, yy + 1);
        g.font = `${size}px sans-serif`;
        g.fillText(m.m, x + 4, yy + line);
        continue;
      }
      g.textBaseline = 'top';
      g.font = `bold ${size}px sans-serif`;
      g.fillStyle = m.col;
      g.fillText(m.n, x, yy + 2);
      const nw = g.measureText(m.n).width + 6;
      g.font = `${size}px sans-serif`;
      g.fillStyle = '#e8eefc';
      g.fillText(m.m, x + nw, yy + 2);
    }
    g.restore();
  }

  function drawSide() {
    const { g, c } = side;
    g.fillStyle = '#0c1122';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#ff2d55';
    g.fillRect(0, 0, c.width, 24);
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.textBaseline = 'middle';
    g.fillText(`コメント   ♥ ${Math.floor(4200 + time * 3).toLocaleString()}`, 10, 12);
    drawChat(g, 10, 30, c.width - 20, c.height - 36, 15);
  }

  return {
    update(dt) {
      if (STAGE.active !== 'streamer') return;
      acc += dt;
      if (acc < 1 / FPS) return;
      const step = Math.min(acc, 0.2);
      acc = 0;
      time += step;
      game.step(step);
      chatT -= step;
      if (chatT <= 0) {
        chatT = 0.6 + Math.random() * 1.6;
        pushChat();
      }
      giftT -= step;
      if (giftT <= 0) {
        giftT = 14 + Math.random() * 16;
        const [n, a, m] = GIFTS[Math.floor(Math.random() * GIFTS.length)];
        chat.push({ n, m, gift: a, t: time });
      }
      if (Math.random() < step * 0.5) viewers += Math.floor(Math.random() * 7) - 2;
      if (main) {
        drawMain();
        main.tex.needsUpdate = true;
      }
      if (side) {
        drawSide();
        side.tex.needsUpdate = true;
      }
    },
  };
}
