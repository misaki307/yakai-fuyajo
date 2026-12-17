// =============================================================
//  街の地図（右上のミニマップと、エリアマップの大きな地図）
//  上が北（奥 = -z）。自分は矢印、見つけた生き物は光る点で出る。
//  ・外：夜海不夜城の地図（路地・大通りのシーンを埋めこんだ形）。店のドアは色つきの四角
//    ミニマップは自分のまわり（横 MINI_SPAN m）、大きな地図は夜海不夜城ぜんぶ（エリアと店の名前つき）
//  ・店の中：店の見取り図
// =============================================================
import { GRID, HEIGHT, DIST, DISTRICTS, PLAZAS, districtAt } from '../world/town.js';
import { STAGE, locAt, areaAt } from '../world/stage.js';
import { FACILITIES, GENRE_LIST, genreOfArea } from '../world/landmarks.js';
import { areaById, zoneOf, ZONES } from '../data/areas.js';

export const MAP_ASPECT = GRID.w / GRID.h;
const MINI_SPAN = 260; // ミニマップに入る横の幅（m）
const MINI_SPAN_IN = 13; // 店の中

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

// 街の地図の絵（1m = 1ピクセル）。シーンを埋めこんだあとに一度だけ作る：道は暗い紺、建物はエリアの色
let CITY = null;
function cityBase() {
  if (CITY) return CITY;
  const c = document.createElement('canvas');
  c.width = GRID.w;
  c.height = GRID.h;
  const g = c.getContext('2d');
  const img = g.createImageData(GRID.w, GRID.h);
  const road = hex('#1a1f44');
  const cols = DISTRICTS.map((d) => hex(genreOfArea(d.area.id).color)); // 地図の色はジャンルごと（歓楽街・音楽街・路地裏・生活エリア・大通り）
  for (let j = 0; j < GRID.h; j++) {
    for (let i = 0; i < GRID.w; i++) {
      const k = j * GRID.w + i;
      const d = districtAt(GRID.x0 + i + 0.5, GRID.z0 + j + 0.5);
      const col = cols[d.index];
      let px;
      if (HEIGHT[k]) {
        // 建物：エリアの色を暗めに。高い建物ほど明るい
        const t = 0.28 + Math.min(0.3, HEIGHT[k] / 150);
        px = road.map((v, n) => v + (col[n] - v) * t);
      } else {
        // 道：建物のそばは少し明るい（歩道）
        const t = DIST[k] < 2.6 ? 0.12 : 0.05;
        px = road.map((v, n) => v + (col[n] - v) * t);
      }
      img.data[k * 4] = px[0];
      img.data[k * 4 + 1] = px[1];
      img.data[k * 4 + 2] = px[2];
      img.data[k * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // 広場は明るい四角
  for (const P of PLAZAS) {
    g.fillStyle = P.area.colors[0];
    g.globalAlpha = 0.75;
    g.fillRect(P.x - P.size / 2 - GRID.x0, P.z - P.size / 2 - GRID.z0, P.size, P.size);
    g.globalAlpha = 1;
  }
  CITY = c;
  return c;
}

// レーダーとマップの絵（白と水色）：建物はうすい白、歩道はかすかに。道は透明
let RADAR = null;
function radarBase() {
  if (RADAR) return RADAR;
  const c = document.createElement('canvas');
  c.width = GRID.w;
  c.height = GRID.h;
  const g = c.getContext('2d');
  const img = g.createImageData(GRID.w, GRID.h);
  for (let k = 0; k < GRID.w * GRID.h; k++) {
    let a = 0;
    if (HEIGHT[k]) a = 70 + Math.min(80, HEIGHT[k] * 1.5);
    else if (DIST[k] < 1.6) a = 34;
    img.data[k * 4] = 214;
    img.data[k * 4 + 1] = 248;
    img.data[k * 4 + 2] = 246;
    img.data[k * 4 + 3] = a;
  }
  g.putImageData(img, 0, 0);
  RADAR = c;
  return c;
}

// 店の中の見取り図（25cm = 1ピクセル）：歩ける所は店の色、机・壁は暗く
const rooms = new Map();
function roomBase(L) {
  if (rooms.has(L.id)) return rooms.get(L.id);
  const n = L.view.nav;
  const c = document.createElement('canvas');
  c.width = n.W;
  c.height = n.H;
  const g = c.getContext('2d');
  const img = g.createImageData(n.W, n.H);
  const bg = hex('#0c0f24');
  const col = hex(areaById(L.area).colors[0]);
  for (let k = 0; k < n.W * n.H; k++) {
    let px = bg;
    if (n.walk[k]) px = bg.map((v, m) => v + (col[m] - v) * (n.sd[k] < 0.4 ? 0.42 : 0.24));
    else if (n.sd[k] > -0.6 && n.floor[k]) px = [38, 40, 62];
    img.data.set([px[0], px[1], px[2], 255], k * 4);
  }
  g.putImageData(img, 0, 0);
  rooms.set(L.id, c);
  return c;
}

export class TownMap {
  constructor(canvas, { labels = false, radar = false } = {}) {
    this.radar = radar; // 円いレーダー（右上）
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.labels = labels;
    this.follow = !labels; // ミニマップは自分のまわりだけ
    this.w = 0;
    this.h = 0;
    // いま地図に出している範囲（m）
    this.view = { x0: GRID.x0, z0: GRID.z0, sx: GRID.w, sz: GRID.h };
    this.doorHits = [];
  }

  // 表示の横幅（CSSピクセル）に合わせて作り直す
  resize(cssW) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssH = this.radar ? cssW : Math.round(cssW / MAP_ASPECT);
    if (this.w === Math.round(cssW * dpr) && this.cssW === cssW) return;
    this.cssW = cssW;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.w = this.canvas.width = Math.round(cssW * dpr);
    this.h = this.canvas.height = Math.round(cssH * dpr);
    this.dpr = dpr;
  }

  toPx(x, z) {
    const v = this.view;
    return [((x - v.x0) / v.sx) * this.w, ((z - v.z0) / v.sz) * this.h];
  }

  toWorld(px, py) {
    const v = this.view;
    return { x: v.x0 + (px / this.w) * v.sx, z: v.z0 + (py / this.h) * v.sz };
  }

  // クリックした場所：店の名前の近くならその店、それ以外はその場所のエリア（CSSピクセル座標）
  districtAtPx(cssX, cssY) {
    const px = cssX * this.dpr;
    const py = cssY * this.dpr;
    for (const d of this.doorHits) if (Math.abs(px - d.x) < d.w / 2 + 6 * this.dpr && Math.abs(py - d.y) < 10 * this.dpr) return { area: d.area, facility: d.id };
    const p = this.toWorld(px, py);
    return { area: areaAt(p.x, p.z) };
  }

  // player: {x,z}, yaw / dots: [{x,z,color,unknown}] / here: いまいるエリアの id
  draw(state) {
    if (this.radar) return this.drawRadar(state);
    return this.drawMap(state);
  }

  // ---------- 右上の円いレーダー（海洋観測機ふう：細い白線の同心円・十字・回る走査線） ----------
  drawRadar({ player, yaw, dots = [], t = 0, route = null, routeColor = '#7ff6ff', hub = null, target = null, rares = [] }) {
    if (!this.w || !STAGE.ready || !player) return;
    const g = this.ctx;
    const s = this.dpr;
    const W = this.w;
    const R = W / 2 - 1.5 * s;
    const cx = W / 2;
    const cy = W / 2;
    const L = locAt(player.x, player.z);
    const span = L.indoor ? MINI_SPAN_IN : 150; // 半径 75m（店の中は 6.5m）
    this.view = { x0: player.x - span / 2, z0: player.z - span / 2, sx: span, sz: span };
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(4, 38, 50, 0.42)';
    g.fillRect(0, 0, W, W);
    g.imageSmoothingEnabled = true;
    const v = this.view;
    if (L.indoor) {
      const n = L.view.nav;
      g.globalAlpha = 0.55;
      g.drawImage(roomBase(L), (v.x0 - L.view.x - n.x0) / n.cell, (v.z0 - L.view.z - n.z0) / n.cell, v.sx / n.cell, v.sz / n.cell, 0, 0, W, W);
      g.globalAlpha = 1;
    } else {
      g.drawImage(radarBase(), v.x0 - GRID.x0, v.z0 - GRID.z0, v.sx, v.sz, 0, 0, W, W);
    }
    // 走査線（ゆっくり回る。魚群探知機のように、線が通ったところの反応が光って、だんだん薄れる）
    const TAU = Math.PI * 2;
    const ang = (t * 1.6) % TAU;
    const TRAIL = 0.16; // 走査線のうしろの光の尾（1周の割合）
    const grd = g.createConicGradient ? g.createConicGradient(ang - TRAIL * TAU, cx, cy) : null;
    if (grd) {
      grd.addColorStop(0, 'rgba(160, 255, 240, 0)');
      grd.addColorStop(TRAIL * 0.995, 'rgba(160, 255, 240, 0.26)');
      grd.addColorStop(TRAIL, 'rgba(160, 255, 240, 0)');
      grd.addColorStop(1, 'rgba(160, 255, 240, 0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, W);
    }
    g.strokeStyle = 'rgba(190, 255, 245, 0.7)';
    g.lineWidth = 1 * s;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
    g.stroke();
    // 走査線が通ってからの時間（0 = いま通った）
    const swept = (x, y) => ((ang - Math.atan2(y - cy, x - cx)) % TAU + TAU) % TAU;
    if (!L.indoor) {
      // 案内中の道（水色の点線）
      if (route && route.length > 1) {
        g.strokeStyle = routeColor === '#7ff6ff' ? routeColor : '#9ff6ee';
        g.lineWidth = 1.6 * s;
        g.setLineDash([3 * s, 3 * s]);
        g.lineDashOffset = -t * 12 * s;
        g.beginPath();
        route.forEach((q, i) => {
          const [x, y] = this.toPx(q.x, q.z);
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        });
        g.stroke();
        g.setLineDash([]);
      }
      // お店：小さな丸（ジャンルの色に白いふち）。目的地は大きな輪
      for (const f of FACILITIES) {
        const [x, y] = this.toPx(f.entry ? f.entry.x : f.x, f.entry ? f.entry.z : f.z);
        if (Math.hypot(x - cx, y - cy) > R + 4) continue;
        const isT = target === f;
        g.fillStyle = f.genre.color;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1 * s;
        g.beginPath();
        g.arc(x, y, (isT ? 3.4 : 2.6) * s, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (isT) {
          g.beginPath();
          g.arc(x, y, (6 + Math.sin(t * 4) * 1.5) * s, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // 案内所：白い小さなひし形
      if (hub && hub.ready) {
        const [x, y] = this.toPx(hub.x, hub.z);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(x, y - 4 * s);
        g.lineTo(x + 4 * s, y);
        g.lineTo(x, y + 4 * s);
        g.lineTo(x - 4 * s, y);
        g.closePath();
        g.fill();
      }
    }
    // まだ会っていないレア：ぼんやりした輪（このあたりにいる）
    if (!L.indoor) {
      for (const q of rares) {
        const [x, y] = this.toPx(q.x, q.z);
        if (Math.hypot(x - cx, y - cy) > R) continue;
        g.strokeStyle = q.legend ? 'rgba(200, 255, 246, 0.9)' : 'rgba(255, 224, 138, 0.9)';
        g.lineWidth = 1 * s;
        g.setLineDash([2 * s, 2 * s]);
        g.beginPath();
        g.arc(x, y, (7 + Math.sin(t * 2.5) * 1.5) * s, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }
    }
    // 探知した反応（魚群探知機ふう）
    //  魚群：黄緑の小さな点のかたまり ／ まだ見つけていない生き物：赤橙の大きな反応（走査線が通ると波紋）／ 見つけた生き物：白い点に水色の輪
    const mPerPx = v.sx / W;
    for (const d of dots) {
      if (locAt(d.x, d.z) !== L) continue;
      const [x, y] = this.toPx(d.x, d.z);
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - cx, y - cy) > R - 2 * s) continue;
      const age = swept(x, y);
      const glow = 0.32 + 0.68 * Math.exp(-age * 0.9);
      if (d.kind === 'school') {
        const k = Math.min(9, 3 + Math.round(d.n / 18));
        const rr = Math.max(2.2 * s, Math.min(9 * s, (d.spread * 1.4) / mPerPx));
        g.fillStyle = d.color;
        g.globalAlpha = glow * 0.9;
        for (let i = 0; i < k; i++) {
          const a = i * 2.39996 + d.seed;
          const q = Math.sqrt((i + 0.5) / k) * rr;
          g.beginPath();
          g.arc(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8, 1.3 * s, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;
        continue;
      }
      if (d.unknown) {
        const rr = (d.big ? 4.2 : 3.2) * s;
        const rg = g.createRadialGradient(x, y, 0, x, y, rr);
        rg.addColorStop(0, `rgba(255, 236, 150, ${glow})`);
        rg.addColorStop(0.45, `rgba(255, 110, 60, ${glow * 0.9})`);
        rg.addColorStop(1, 'rgba(255, 60, 40, 0)');
        g.fillStyle = rg;
        g.beginPath();
        g.arc(x, y, rr, 0, TAU);
        g.fill();
        if (age < 1.2) {
          // 走査線が通った直後：波紋が広がる
          g.strokeStyle = `rgba(255, 150, 100, ${0.8 * (1 - age / 1.2)})`;
          g.lineWidth = 1 * s;
          g.beginPath();
          g.arc(x, y, rr + age * 6 * s, 0, TAU);
          g.stroke();
        }
      } else {
        g.globalAlpha = 0.45 + 0.55 * glow;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x, y, 1.7 * s, 0, TAU);
        g.fill();
        g.strokeStyle = '#8ff6ee';
        g.lineWidth = 0.8 * s;
        g.beginPath();
        g.arc(x, y, 3 * s, 0, TAU);
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    g.restore();
    // 目盛り：同心円・十字・北
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 1 * s;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    for (const k of [1 / 3, 2 / 3]) {
      g.beginPath();
      g.arc(cx, cy, R * k, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cx - R, cy);
    g.lineTo(cx + R, cy);
    g.moveTo(cx, cy - R);
    g.lineTo(cx, cy + R);
    g.stroke();
    g.strokeStyle = '#ffffff';
    g.beginPath();
    g.moveTo(cx, cy - R);
    g.lineTo(cx, cy - R + 6 * s);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `${Math.round(8 * s)}px "Hiragino Sans", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillText('N', cx, cy - R + 8 * s);
    // 目的地がレーダーの外なら、ふちに向きの印
    if (target && !L.indoor) {
      const tx = target.entry ? target.entry.x : target.x;
      const tz = target.entry ? target.entry.z : target.z;
      const [x, y] = this.toPx(tx, tz);
      const dd = Math.hypot(x - cx, y - cy);
      if (dd > R - 4 * s) {
        const a = Math.atan2(y - cy, x - cx);
        const ex = cx + Math.cos(a) * (R - 5 * s);
        const ey = cy + Math.sin(a) * (R - 5 * s);
        g.fillStyle = '#9ff6ee';
        g.beginPath();
        g.moveTo(ex + Math.cos(a) * 5 * s, ey + Math.sin(a) * 5 * s);
        g.lineTo(ex + Math.cos(a + 2.4) * 4 * s, ey + Math.sin(a + 2.4) * 4 * s);
        g.lineTo(ex + Math.cos(a - 2.4) * 4 * s, ey + Math.sin(a - 2.4) * 4 * s);
        g.closePath();
        g.fill();
      }
    }
    // 自分：まん中の白い三角（向き）
    const fx = -Math.sin(yaw);
    const fy = -Math.cos(yaw);
    const r = 5 * s;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(cx + fx * r * 1.4, cy + fy * r * 1.4);
    g.lineTo(cx - fx * r * 0.8 - fy * r * 0.75, cy - fy * r * 0.8 + fx * r * 0.75);
    g.lineTo(cx - fx * r * 0.35, cy - fy * r * 0.35);
    g.lineTo(cx - fx * r * 0.8 + fy * r * 0.75, cy - fy * r * 0.8 - fx * r * 0.75);
    g.closePath();
    g.fill();
  }

  // ---------- マップ（大きな地図） ----------
  drawMap({ player, yaw, dots = [], here = null, t = 0, route = null, routeColor = '#7ff6ff', hub = null }) {
    if (!this.w || !STAGE.ready) return;
    const g = this.ctx;
    const s = this.dpr;
    const L = player ? locAt(player.x, player.z) : STAGE.locs.outdoor;
    g.fillStyle = '#0c0f24';
    g.fillRect(0, 0, this.w, this.h);
    g.imageSmoothingEnabled = false;
    if (L.indoor) {
      // 店の中：見取り図
      const n = L.view.nav;
      const ox = L.view.x;
      const oz = L.view.z;
      if (this.follow && player) {
        const sx = MINI_SPAN_IN;
        this.view = { x0: player.x - sx / 2, z0: player.z - (sx * this.h) / this.w / 2, sx, sz: (sx * this.h) / this.w };
      } else {
        const W = n.W * n.cell;
        const H = n.H * n.cell;
        const k = Math.max(W / this.w, H / this.h) * 1.15;
        this.view = { x0: ox + n.x0 + W / 2 - (this.w * k) / 2, z0: oz + n.z0 + H / 2 - (this.h * k) / 2, sx: this.w * k, sz: this.h * k };
      }
      const v = this.view;
      g.drawImage(roomBase(L), (v.x0 - ox - n.x0) / n.cell, (v.z0 - oz - n.z0) / n.cell, v.sx / n.cell, v.sz / n.cell, 0, 0, this.w, this.h);
      if (this.labels) {
        const a = areaById(L.area);
        g.textAlign = 'center';
        g.font = `${Math.round(14 * s)}px "DotGothic16", sans-serif`;
        g.fillStyle = a.colors[0];
        g.fillText(a.name, this.w / 2, 18 * s);
        g.font = `${Math.round(11 * s)}px "DotGothic16", sans-serif`;
        g.fillStyle = '#c8d0ff';
        g.fillText('入口へもどると外に出る', this.w / 2, this.h - 10 * s);
      }
    } else {
      if (this.follow && player) {
        const sx = MINI_SPAN;
        const sz = MINI_SPAN / MAP_ASPECT;
        this.view = { x0: player.x - sx / 2, z0: player.z - sz / 2, sx, sz };
      } else {
        this.view = { x0: GRID.x0, z0: GRID.z0, sx: GRID.w, sz: GRID.h };
      }
      const v = this.view;
      g.imageSmoothingEnabled = !this.follow;
      // 地図の絵から、いまの範囲を切り出して描く
      g.fillStyle = '#062a36';
      g.fillRect(0, 0, this.w, this.h);
      g.drawImage(radarBase(), v.x0 - GRID.x0, v.z0 - GRID.z0, v.sx, v.sz, 0, 0, this.w, this.h); // 白と水色の地図
      if (this.labels) {
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        // 生活圏の名前（大きく、うすく）：その生活圏のエリアのまん中の平均の場所に
        g.font = `${Math.round(18 * s)}px "DotGothic16", sans-serif`;
        for (const z of GENRE_LIST) {
          const ds = DISTRICTS.filter((d) => genreOfArea(d.area.id).id === z.id);
          if (!ds.length) continue;
          const [x, y] = this.toPx(ds.reduce((a, d) => a + d.cx, 0) / ds.length, ds.reduce((a, d) => a + d.cz, 0) / ds.length);
          g.globalAlpha = 0.85;
          g.lineWidth = 4 * s;
          g.strokeStyle = '#000';
          g.strokeText(z.name, x, y - 14 * s);
          g.fillStyle = z.color;
          g.fillText(z.name, x, y - 14 * s);
          g.globalAlpha = 1;
        }
      }
      // 道案内の道（光る点線）
      if (route && route.length > 1) {
        g.save();
        g.strokeStyle = routeColor;
        g.shadowColor = routeColor;
        g.shadowBlur = 6 * s;
        g.lineWidth = (this.labels ? 3 : 2.5) * s;
        g.setLineDash([5 * s, 4 * s]);
        g.lineDashOffset = -t * 18 * s;
        g.beginPath();
        route.forEach((q, i) => {
          const [x, y] = this.toPx(q.x, q.z);
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        });
        g.stroke();
        g.restore();
        // 目的地の旗
        const end = route[route.length - 1];
        const [ex, ey] = this.toPx(end.x, end.z);
        g.strokeStyle = routeColor;
        g.lineWidth = 2 * s;
        g.beginPath();
        g.arc(ex, ey, (7 + Math.sin(t * 5) * 2) * s, 0, Math.PI * 2);
        g.stroke();
      }
      // 中央広場（案内所）：水色の丸に i
      if (hub && hub.ready) {
        const [hx, hy] = this.toPx(hub.x, hub.z);
        const r = (this.labels ? 8 : 6) * s;
        g.fillStyle = '#04121a';
        g.beginPath();
        g.arc(hx, hy, r + 1.5 * s, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#7ff6ff';
        g.beginPath();
        g.arc(hx, hy, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#04121a';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `${Math.round(r * 1.5)}px "DotGothic16", sans-serif`;
        g.fillText('i', hx, hy + 0.5 * s);
        if (this.labels) {
          g.font = `${Math.round(11 * s)}px "DotGothic16", sans-serif`;
          g.lineWidth = 3 * s;
          g.strokeStyle = '#000';
          g.strokeText('中央広場・案内所', hx, hy + r + 9 * s);
          g.fillStyle = '#7ff6ff';
          g.fillText('中央広場・案内所', hx, hy + r + 9 * s);
        }
      }
      // 施設：ジャンルの色の四角にマーク。エリアマップでは名前も（押すとその施設へ道案内）
      this.doorHits = [];
      const placed = [];
      for (const f of FACILITIES) {
        const [x, y] = this.toPx(f.x, f.z);
        if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;
        const col = f.genre.color;
        const r = (this.labels ? 6 : 5) * s;
        g.fillStyle = '#060a18';
        g.fillRect(x - r - s, y - r - s, 2 * r + 2 * s, 2 * r + 2 * s);
        g.fillStyle = col;
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.fillStyle = '#060a18';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `${Math.round((f.icon.length > 1 ? 6 : 9) * s)}px "DotGothic16", sans-serif`;
        g.fillText(f.icon, x, y + 0.5 * s);
        // 名前：エリアマップではいつも、ミニマップでは近く（画面のまん中あたり）だけ
        const showName = this.labels || Math.hypot(x - this.w / 2, y - this.h / 2) < this.w * 0.28;
        if (!showName) continue;
        g.font = `${Math.round((this.labels ? 10 : 9) * s)}px "DotGothic16", sans-serif`;
        g.textAlign = 'left';
        const tw = g.measureText(f.label).width;
        // 地図の右端で切れるときは左側に。ほかの名前と重なるときは下へずらす
        let tx = x + r + 3 * s + tw > this.w - 4 * s ? x - r - 3 * s - tw : x + r + 3 * s;
        let ty = y;
        for (let k = 0; k < 4 && placed.some((p) => Math.abs(p.x - (tx + tw / 2)) < (p.w + tw) / 2 && Math.abs(p.y - ty) < 11 * s); k++) ty += 11 * s;
        placed.push({ x: tx + tw / 2, y: ty, w: tw });
        g.lineWidth = 3 * s;
        g.strokeStyle = '#000';
        g.strokeText(f.label, tx, ty);
        g.fillStyle = col;
        g.fillText(f.label, tx, ty);
        if (this.labels) this.doorHits.push({ id: f.id, area: f.area, x: tx + tw / 2, y: ty, w: tw });
      }
      if (this.labels) {
        // ジャンルの色の見本（左下）
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.font = `${Math.round(10 * s)}px "DotGothic16", sans-serif`;
        GENRE_LIST.forEach((gn, i) => {
          const y = this.h - (GENRE_LIST.length - i) * 13 * s - 4 * s;
          g.fillStyle = '#060a18';
          g.fillRect(4 * s, y - 6 * s, 86 * s, 12 * s);
          g.fillStyle = gn.color;
          g.fillRect(7 * s, y - 4 * s, 8 * s, 8 * s);
          g.fillText(gn.name, 19 * s, y);
        });
      }
      if (here) {
        // いまいるエリア：生き物が歩く範囲を丸で
        const D = DISTRICTS.find((d) => d.area.id === here);
        if (D) {
          const [x, y] = this.toPx(D.cx, D.cz);
          const [x2] = this.toPx(D.cx + D.roam, D.cz);
          g.strokeStyle = '#ffe14f';
          g.lineWidth = 2 * s;
          g.beginPath();
          g.arc(x, y, Math.abs(x2 - x), 0, Math.PI * 2);
          g.stroke();
        }
      }
    }
    for (const d of dots) {
      if (locAt(d.x, d.z) !== L) continue; // ほかの舞台（店の中など）にいる子は出さない
      let [x, y] = this.toPx(d.x, d.z);
      // 地図の外の子は、ふちに寄せて出す（方向が分かるように）
      const m = 5 * s;
      const out = x < m || y < m || x > this.w - m || y > this.h - m;
      x = Math.max(m, Math.min(this.w - m, x));
      y = Math.max(m, Math.min(this.h - m, y));
      if (out) g.globalAlpha = 0.5;
      if (d.unknown) {
        // まだ見つけていない子：点滅する「？」
        g.globalAlpha *= 0.55 + 0.45 * Math.sin(t * 4);
        g.font = `${Math.round(11 * s)}px "DotGothic16", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 3 * s;
        g.strokeStyle = '#000';
        g.strokeText('?', x, y);
        g.fillStyle = '#8fd3ff';
        g.fillText('?', x, y);
        g.globalAlpha = 1;
        continue;
      }
      g.fillStyle = d.color;
      g.shadowColor = d.color;
      g.shadowBlur = 6 * s;
      g.fillRect(x - 2 * s, y - 2 * s, 4 * s, 4 * s);
      g.shadowBlur = 0;
      g.globalAlpha = 1;
    }
    if (player) {
      // 自分（向きの分かる矢印）
      const [x, y] = this.toPx(player.x, player.z);
      const fx = -Math.sin(yaw);
      const fy = -Math.cos(yaw); // 画面の上 = 北（-z）
      const r = 6 * s;
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#000';
      g.lineWidth = 2 * s;
      g.beginPath();
      g.moveTo(x + fx * r * 1.4, y + fy * r * 1.4);
      g.lineTo(x - fx * r * 0.8 - fy * r * 0.8, y - fy * r * 0.8 + fx * r * 0.8);
      g.lineTo(x - fx * r * 0.3, y - fy * r * 0.3);
      g.lineTo(x - fx * r * 0.8 + fy * r * 0.8, y - fy * r * 0.8 - fx * r * 0.8);
      g.closePath();
      g.stroke();
      g.fill();
    }
  }
}
