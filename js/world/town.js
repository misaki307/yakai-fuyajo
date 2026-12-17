// =============================================================
//  街の設計図（実在の歌舞伎町）
//  models/kabukicho/ の地図データ（tools/kabukicho_build.py で STL から作る）を読む。
//  見た目（city.js）・当たり判定（controls.js）・生き物の道順（creature.js）・
//  ミニマップ（minimap.js）が、みんなこの設計図を見て動く。
//
//  ・座標は実寸（1 = 1m）。x = 東、z = 南（北が奥 = -z）、原点は地図のまん中あたり
//  ・エリアは areas.js の center（まん中）と plaza（広場の位置）で置く。
//    街のどこにいても、いちばん近いエリアの見た目・色になる
//  ・当たり判定：1mごとの「建物の高さの地図」。屋上より上なら泳いで越えられる
//  ・道順：建物から少し離れた場所だけを通る経路探索（2mのマス目）
//  ・Blender のシーン（路地・大通り）を埋めこむときは carve() で、その場所の建物を消して地図を書きかえる
// =============================================================
import { AREAS } from '../data/areas.js';

const BASE = new URL('../../models/kabukicho/', import.meta.url);
const [META, HEIGHT_BUF, MESH_BUF] = await Promise.all([
  fetch(new URL('town.json', BASE)).then((r) => r.json()),
  fetch(new URL('height.bin', BASE)).then((r) => r.arrayBuffer()),
  fetch(new URL('mesh.bin', BASE)).then((r) => r.arrayBuffer()),
]);

// ---------- 地図の大きさ ----------
export const GRID = META.grid; // { x0, z0, w, h, cell: 1 }
const GW = GRID.w;
const GH = GRID.h;
export const HEIGHT = new Uint8Array(HEIGHT_BUF); // 1mごとの建物の高さ（0 = 建物なし）
export const MESH = new Float32Array(MESH_BUF); // 建物の三角形（9個ずつ）

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 歩ける範囲（建物のある範囲の少し外まで）
export const BOUNDS = {
  xMin: META.bounds.xMin - 8,
  xMax: META.bounds.xMax + 8,
  zMin: META.bounds.zMin - 8,
  zMax: META.bounds.zMax + 8,
};

export function heightAt(x, z) {
  const i = Math.floor(x - GRID.x0);
  const j = Math.floor(z - GRID.z0);
  if (i < 0 || j < 0 || i >= GW || j >= GH) return 0;
  return HEIGHT[j * GW + i];
}

// ---------- いちばん近い建物までの距離（m） ----------
// 2回なめる近似（斜めは√2）。当たり判定の押し戻しと、道順の「建物から離れた場所」に使う
export const DIST = new Float32Array(GW * GH);
function computeDist() {
  const D = DIST;
  const INF = 1e6;
  for (let k = 0; k < D.length; k++) D[k] = HEIGHT[k] ? 0 : INF;
  const S2 = Math.SQRT2;
  for (let j = 0; j < GH; j++) {
    for (let i = 0; i < GW; i++) {
      const k = j * GW + i;
      let v = D[k];
      if (!v) continue;
      if (i > 0) v = Math.min(v, D[k - 1] + 1);
      if (j > 0) {
        v = Math.min(v, D[k - GW] + 1);
        if (i > 0) v = Math.min(v, D[k - GW - 1] + S2);
        if (i < GW - 1) v = Math.min(v, D[k - GW + 1] + S2);
      }
      D[k] = v;
    }
  }
  for (let j = GH - 1; j >= 0; j--) {
    for (let i = GW - 1; i >= 0; i--) {
      const k = j * GW + i;
      let v = D[k];
      if (!v) continue;
      if (i < GW - 1) v = Math.min(v, D[k + 1] + 1);
      if (j < GH - 1) {
        v = Math.min(v, D[k + GW] + 1);
        if (i < GW - 1) v = Math.min(v, D[k + GW + 1] + S2);
        if (i > 0) v = Math.min(v, D[k + GW - 1] + S2);
      }
      D[k] = v;
    }
  }
}
computeDist();

// 地図の外は「十分ひらけている」扱い
function distCell(i, j) {
  if (i < 0 || j < 0 || i >= GW || j >= GH) return 40;
  return Math.min(40, DIST[j * GW + i]);
}
// なめらかな距離（となりのマスと混ぜる）
// 海底の起伏：道のひらけたところに、ゆるい砂の盛り上がり（壁ぎわ・広場は平らのまま。高さ 0〜0.5m くらい）。
// 地図の外は、街から離れるほどゆるやかに上がる丘（街は海底の谷にある）
// 中央広場と案内所の場所（wayfind.js の placeHub が決める。街の小物を置かない・海底を平らにする）
export const HUB = { x: 0, z: 0, r: 0, ready: false };

// 平らにしておく所（埋めこんだシーン＝店・路地・公園の床の下）。stage.js の読みこみのあとに main.js が決める
let flatMask = null;
export function setSeabedFlat(fn) {
  flatMask = fn;
}
export function seabedY(x, z) {
  const f = flatMask ? flatMask(x, z) : 0; // 1 = 平ら
  if (f >= 1) return 0;
  return seabedY0(x, z) * (1 - f);
}
function seabedY0(x, z) {
  const ox = Math.max(BOUNDS.xMin - x, 0, x - BOUNDS.xMax);
  const oz = Math.max(BOUNDS.zMin - z, 0, z - BOUNDS.zMax);
  const out = Math.hypot(ox, oz);
  const dune = (Math.sin(x * 0.045 + Math.sin(z * 0.031) * 1.7) * 0.5 + 0.5) * (Math.sin(z * 0.052 + x * 0.021) * 0.5 + 0.5);
  const ripple = Math.sin(x * 0.62 + z * 0.31 + Math.sin(z * 0.2) * 1.5) * 0.5 + 0.5;
  if (out > 0) {
    const t = Math.min(1, out / 170);
    return t * t * (3 - 2 * t) * 34 + (dune * 2.6 + ripple * 0.1) * Math.min(1, out / 20);
  }
  const d = distAt(x, z);
  if (isInPlaza(x, z)) return 0;
  // 道路（建物から 10m まで）は平ら：道路の上の砂は、砂の部品（streetscape.js の砂地）で表す。建物の入口・歩道と高さがそろう
  // 広い空き地は、ゆるい砂山 → さらに広い所はサンゴ礁の丘
  const open = Math.min(1, Math.max(0, (d - 10) / 16));
  if (open <= 0) return 0;
  const mound = Math.pow(Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2.1) * 0.5 + 0.5, 2) * (Math.sin(z * 0.13 + x * 0.05) * 0.5 + 0.5);
  // 建物から遠い広い空き地は、なだらかなサンゴ礁の丘に（だだっ広い平らな砂地にしない）
  let hill = Math.min(1, Math.max(0, (d - 18) / 18));
  hill = hill * hill * (3 - 2 * hill);
  const hn = (Math.sin(x * 0.034 + Math.sin(z * 0.027) * 1.6) * 0.5 + 0.5) * (Math.sin(z * 0.03 - x * 0.012 + 0.7) * 0.5 + 0.5);
  return open * open * (dune * 1.0 + mound * 0.9 + ripple * 0.05) + hill * (3 + hn * 9 + mound * 1.5);
}

export function distAt(x, z) {
  const fx = x - GRID.x0 - 0.5;
  const fz = z - GRID.z0 - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const v = fz - j;
  return (
    distCell(i, j) * (1 - u) * (1 - v) + distCell(i + 1, j) * u * (1 - v) + distCell(i, j + 1) * (1 - u) * v + distCell(i + 1, j + 1) * u * v
  );
}

// ---------- エリア ----------
// look を書いていないエリア用の見た目
export const DEFAULT_LOOK = { facade: 'office', signs: [1, 3], ground: '#ffffff', overhead: null, landmark: null, plaza: null };
export const lookOf = (area) => ({ ...DEFAULT_LOOK, ...(area.look || {}) });

const ROAM = 75; // 生き物が歩きまわる範囲（エリアのまん中からの半径）
export const DISTRICTS = AREAS.filter((a) => a.center).map((area, index) => {
  const [cx, cz] = area.center || [0, 0];
  return {
    area,
    index,
    cx,
    cz,
    roam: area.roam || ROAM,
    // 生き物がはみ出さない四角
    x0: cx - (area.roam || ROAM),
    x1: cx + (area.roam || ROAM),
    zFar: cz - (area.roam || ROAM),
    zNear: cz + (area.roam || ROAM),
  };
});

// いちばん近いエリア（街のどこでも、どこかのエリアになる）
export function districtAt(x, z) {
  let best = DISTRICTS[0];
  let bd = Infinity;
  for (const d of DISTRICTS) {
    const dd = (d.cx - x) ** 2 + (d.cz - z) ** 2;
    if (dd < bd) {
      bd = dd;
      best = d;
    }
  }
  return best;
}
export const areaAt = (x, z) => districtAt(x, z).area;
export const districtOf = (areaId) => DISTRICTS.find((d) => d.area.id === areaId) || DISTRICTS[0];

// ---------- 建物・看板を付ける壁・広場 ----------
// BUILDINGS: { x, z, w, d, h, area, t0, tn }（t0/tn = MESH の中の三角形の範囲）
export const BUILDINGS = META.buildings.map((b) => {
  const x = (b.x0 + b.x1) / 2;
  const z = (b.z0 + b.z1) / 2;
  return { x, z, w: b.x1 - b.x0, d: b.z1 - b.z0, h: b.h, t0: b.t0, tn: b.tn, area: areaAt(x, z) };
});
// FRONTAGES: 道に面した壁 { x, z, nx, nz, len, h, across（向かいの建物までの距離）, area }
export const FRONTAGES = META.frontages.map((f) => ({ ...f, area: areaAt(f.x, f.z), building: BUILDINGS[f.b] }));

// 広場：areas.js の plaza の位置に、まわりの建物に当たらない大きさで
export const PLAZAS = [];
for (const d of DISTRICTS) {
  const look = lookOf(d.area);
  if (!look.plaza || !look.landmark) continue;
  const [x, z] = look.plaza;
  PLAZAS.push({ x, z, size: 22, area: d.area, district: d, look });
}
export const isInPlaza = (x, z) => PLAZAS.find((P) => Math.abs(x - P.x) < P.size / 2 && Math.abs(z - P.z) < P.size / 2) || null;

// ---------- 当たり判定：建物にめりこんだら押し戻す ----------
// pos: {x, y, z}（書きかえる）。y が屋上より上なら当たらない（泳いで越えられる）
function topNear(x, z, r) {
  let top = 0;
  const i0 = Math.floor(x - r - GRID.x0);
  const i1 = Math.floor(x + r - GRID.x0);
  const j0 = Math.floor(z - r - GRID.z0);
  const j1 = Math.floor(z + r - GRID.z0);
  for (let j = Math.max(0, j0); j <= Math.min(GH - 1, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(GW - 1, i1); i++) top = Math.max(top, HEIGHT[j * GW + i]);
  }
  return top;
}
// 屋上より上の高さ（低いビルの屋上の上など）：その高さで「固い」マス（もっと高いビル）だけを壁として押し戻す
// （ビルのかたまりの中に高さのちがうビルが並んでいても、高いほうへ横から泳いで入れないように）
function collideAtHeight(pos, radius) {
  const lvl = pos.y - 0.4;
  const solid = (i, j) => i >= 0 && j >= 0 && i < GW && j < GH && HEIGHT[j * GW + i] > lvl;
  let hit = false;
  for (let it = 0; it < 3; it++) {
    const ci = Math.floor(pos.x - GRID.x0);
    const cj = Math.floor(pos.z - GRID.z0);
    if (solid(ci, cj)) {
      // マスの中に入ってしまった：いちばん近い、この高さで空いているマスへ
      let best = null;
      for (let s = 1; s <= 10 && !best; s++) {
        for (let j = cj - s; j <= cj + s; j++) {
          for (let i = ci - s; i <= ci + s; i++) {
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== s || solid(i, j)) continue;
            const qx = GRID.x0 + i + 0.5;
            const qz = GRID.z0 + j + 0.5;
            const d = Math.hypot(qx - pos.x, qz - pos.z);
            if (!best || d < best.d) best = { x: qx, z: qz, d };
          }
        }
      }
      if (!best) return null; // 見つからない（大きなビルの奥）→ ふつうの押し戻しにまかせる
      pos.x = best.x;
      pos.z = best.z;
      hit = true;
      continue;
    }
    let moved = false;
    const n = Math.ceil(radius) + 1;
    for (let j = cj - n; j <= cj + n; j++) {
      for (let i = ci - n; i <= ci + n; i++) {
        if (!solid(i, j)) continue;
        const x0 = GRID.x0 + i;
        const z0 = GRID.z0 + j;
        const dx = pos.x - clamp(pos.x, x0, x0 + 1);
        const dz = pos.z - clamp(pos.z, z0, z0 + 1);
        const d = Math.hypot(dx, dz);
        if (d >= radius || d < 1e-5) continue;
        const push = radius - d + 0.01;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
        moved = hit = true;
      }
    }
    if (!moved) break;
  }
  return hit;
}

// ---------- 中に入れる部品のビル（正面が開いた1階。D05 ライブハウスなど） ----------
// streetscape.js が置き場所を決め、main.js が openRooms で開ける（2026-12-16 ユーザー指示「入れるようにして」）
// R：{ x, z, ux, uz（ビルの横の向き）, x0, x1, z0, z1（開けるところ。ビルの中の座標。+z が正面）, face（上の階の壁）, front（ひさしの先）, ceil（1階の天井）, canopy（ひさしの上）, top（屋根） }
export const ROOMS = [];
const roomLocal = (R, x, z) => {
  const dx = x - R.x;
  const dz = z - R.z;
  return { lx: dx * R.ux + dz * R.uz, lz: -dx * R.uz + dz * R.ux };
};
export function openRooms(list) {
  if (!list?.length) return;
  for (const R of list) {
    ROOMS.push(R);
    const rad = Math.hypot(Math.max(-R.x0, R.x1), Math.max(-R.z0, R.z1)) + 1;
    for (let j = Math.floor(R.z - rad - GRID.z0); j <= Math.floor(R.z + rad - GRID.z0); j++) {
      for (let i = Math.floor(R.x - rad - GRID.x0); i <= Math.floor(R.x + rad - GRID.x0); i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        const { lx, lz } = roomLocal(R, GRID.x0 + i + 0.5, GRID.z0 + j + 0.5);
        if (lx > R.x0 && lx < R.x1 && lz > R.z0 && lz < R.z1) HEIGHT[j * GW + i] = 0;
      }
    }
  }
  computeDist();
}
// (x, z) が中に入れるビルの、屋根の下か（{ R, lx, lz }。ちがえば null）
export function roomAt(x, z) {
  for (const R of ROOMS) {
    if (Math.abs(x - R.x) > 12 || Math.abs(z - R.z) > 12) continue;
    const { lx, lz } = roomLocal(R, x, z);
    if (lx > R.x0 - 0.6 && lx < R.x1 + 0.6 && lz > R.z0 - 0.6 && lz < R.front) return { R, lx, lz };
  }
  return null;
}
// 中に入れるビルの、1階の天井より上・屋根より下（上の階の壁の中）へは、横から入れない：正面へ押し出す
function collideRooms(pos, radius) {
  const H = roomAt(pos.x, pos.z);
  if (!H) return false;
  const { R, lx, lz } = H;
  if (pos.y <= R.ceil + 0.2 || pos.y >= R.top + 0.4 || lz >= R.face + radius) return false;
  const nz = R.face + radius;
  pos.x = R.x + lx * R.ux - nz * R.uz;
  pos.z = R.z + lx * R.uz + nz * R.ux;
  return true;
}
// 中に入れるビルの中で、浮かべる高さの範囲（ちがえば null）。y：今の高さ
export function roomRange(x, z, y, lo) {
  const H = roomAt(x, z);
  if (!H) return null;
  const { R, lz } = H;
  if (y == null || y < R.ceil) return [lo, Math.max(lo + 0.2, R.ceil - 0.6)]; // 1階の中：天井まで
  return [lz < R.face ? R.top + 0.6 : R.canopy + 0.6, null]; // 屋根・ひさしの上：沈まない
}

export function collide(pos, radius = 0.6) {
  let hit = false;
  const R = radius + 0.5; // 距離はマスの中心から測っているので、壁の位置ぶん足す
  const top = topNear(pos.x, pos.z, R + 1);
  const above = pos.y - 0.4 >= 1 && pos.y <= top + 0.4 ? collideAtHeight(pos, radius) : null;
  if (above !== null) hit = above;
  else if (pos.y <= top + 0.4) {
    for (let it = 0; it < 4; it++) {
      const d = distAt(pos.x, pos.z);
      if (d >= R) break;
      hit = true;
      // 距離が増える向き（建物から離れる向き）へ押し出す
      const e = 0.6;
      let gx = distAt(pos.x + e, pos.z) - distAt(pos.x - e, pos.z);
      let gz = distAt(pos.x, pos.z + e) - distAt(pos.x, pos.z - e);
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-4) {
        // 建物の奥深く：いちばん近いひらけた場所へ
        const p = nearestOpen(pos.x, pos.z, R);
        pos.x = p.x;
        pos.z = p.z;
        break;
      }
      gx /= gl;
      gz /= gl;
      const push = R - d + 0.02;
      pos.x += gx * push;
      pos.z += gz * push;
    }
  }
  if (ROOMS.length && collideRooms(pos, radius)) hit = true;
  pos.x = clamp(pos.x, BOUNDS.xMin, BOUNDS.xMax);
  pos.z = clamp(pos.z, BOUNDS.zMin, BOUNDS.zMax);
  return hit;
}

// (x, z) からいちばん近い、建物から r 以上離れた場所
export function nearestOpen(x, z, r = 2) {
  if (distAt(x, z) >= r) return { x, z };
  for (let s = 1; s < 60; s++) {
    const n = Math.max(8, s * 6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const qx = x + Math.cos(a) * s;
      const qz = z + Math.sin(a) * s;
      if (distAt(qx, qz) >= r) return { x: qx, z: qz };
    }
  }
  return { x, z };
}

// ---------- 道順：2mのマス目で、建物から離れた場所だけを通る ----------
const NC = 2; // マスの大きさ（m）
const NW = Math.ceil(GW / NC);
const NH = Math.ceil(GH / NC);
const CLEAR = 2.2; // 建物からこれ以上離れたマスだけ通る
const WALK = new Uint8Array(NW * NH);
const toNode = (x, z) => [clamp(Math.floor((x - GRID.x0) / NC), 0, NW - 1), clamp(Math.floor((z - GRID.z0) / NC), 0, NH - 1)];
function computeWalk() {
for (let j = 0; j < NH; j++) {
  for (let i = 0; i < NW; i++) {
    const x = GRID.x0 + (i + 0.5) * NC;
    const z = GRID.z0 + (j + 0.5) * NC;
    const inside = x > BOUNDS.xMin + 4 && x < BOUNDS.xMax - 4 && z > BOUNDS.zMin + 4 && z < BOUNDS.zMax - 4;
    WALK[j * NW + i] = inside && distAt(x, z) >= CLEAR ? 1 : 0;
  }
}
// 建物に囲まれて外へ出られないすき間は、道として使わない（大通りとつながったマスだけ残す）
{
  const [si, sj] = toNode(-150, 162); // 西武新宿駅前の靖国通り（いちばん広い通り）
  const seen = new Uint8Array(NW * NH);
  const queue = [sj * NW + si];
  seen[queue[0]] = 1;
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q];
    const i = n % NW;
    const j = (n - i) / NW;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= NW || nj >= NH) continue;
      const m = nj * NW + ni;
      if (!seen[m] && WALK[m]) {
        seen[m] = 1;
        queue.push(m);
      }
    }
  }
  for (let k = 0; k < WALK.length; k++) if (!seen[k]) WALK[k] = 0;
}
}
computeWalk();
const nodeX = (i) => GRID.x0 + (i + 0.5) * NC;
const nodeZ = (j) => GRID.z0 + (j + 0.5) * NC;
const walkable = (i, j) => i >= 0 && j >= 0 && i < NW && j < NH && WALK[j * NW + i] === 1;

// いちばん近い通れるマス
function snapNode(i, j) {
  if (walkable(i, j)) return [i, j];
  for (let s = 1; s < 40; s++) {
    for (let dj = -s; dj <= s; dj++) {
      for (let di = -s; di <= s; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== s) continue;
        if (walkable(i + di, j + dj)) return [i + di, j + dj];
      }
    }
  }
  return [i, j];
}

// 2点の間がまっすぐ通れるか（マスをなぞって確かめる）
function lineClear(i0, j0, i1, j1) {
  const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0));
  for (let s = 1; s < n; s++) {
    const i = Math.round(i0 + ((i1 - i0) * s) / n);
    const j = Math.round(j0 + ((j1 - j0) * s) / n);
    if (!walkable(i, j)) return false;
  }
  return true;
}

// A*（8方向）。見つからなければ null
const G = new Float32Array(NW * NH);
const FROM = new Int32Array(NW * NH);
const STAMP = new Uint32Array(NW * NH);
let stamp = 0;
function astar(a, b, maxNodes = 60000) {
  stamp++;
  const [ai, aj] = a;
  const [bi, bj] = b;
  const start = aj * NW + ai;
  const goal = bj * NW + bi;
  const heap = []; // [f, node]
  const push = (f, n) => {
    heap.push([f, n]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const h = (n) => {
    const dx = Math.abs((n % NW) - bi);
    const dz = Math.abs(Math.floor(n / NW) - bj);
    return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
  };
  STAMP[start] = stamp;
  G[start] = 0;
  FROM[start] = -1;
  push(h(start), start);
  let seen = 0;
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  while (heap.length) {
    const [f, n] = pop();
    if (n === goal) {
      const path = [];
      for (let k = n; k !== -1; k = FROM[k]) path.push(k);
      return path.reverse();
    }
    if (f - h(n) > G[n] + 1e-3) continue; // 古い候補
    if (++seen > maxNodes) return null;
    const i = n % NW;
    const j = Math.floor(n / NW);
    for (const [di, dj, c] of DIRS) {
      const ni = i + di;
      const nj = j + dj;
      if (!walkable(ni, nj)) continue;
      if (di && dj && (!walkable(i + di, j) || !walkable(i, j + dj))) continue; // 角を斜めに抜けない
      const m = nj * NW + ni;
      // 道のまん中を好む：建物に近いマスは少し遠回り扱い
      const cost = c * (1 + 1.5 / Math.max(1, distAt(nodeX(ni), nodeZ(nj)) - 1.5));
      const g = G[n] + cost;
      if (STAMP[m] === stamp && g >= G[m]) continue;
      STAMP[m] = stamp;
      G[m] = g;
      FROM[m] = n;
      push(g + h(m), m);
    }
  }
  return null;
}

// P から T まで、建物を避けて道を通る道順（点の列）。最後の点は T そのもの
export function roadRoute(P, T) {
  const a = snapNode(...toNode(P.x, P.z));
  const b = snapNode(...toNode(T.x, T.z));
  const path = astar(a, b);
  if (!path) return [{ x: T.x, z: T.z }];
  // まっすぐ通れるところは間の点を省く
  const pts = [];
  let ai = a[0];
  let aj = a[1];
  let k = 0;
  while (k < path.length - 1) {
    let far = k + 1;
    while (far + 1 < path.length && lineClear(ai, aj, path[far + 1] % NW, Math.floor(path[far + 1] / NW))) far++;
    ai = path[far] % NW;
    aj = Math.floor(path[far] / NW);
    pts.push({ x: nodeX(ai), z: nodeZ(aj) });
    k = far;
  }
  if (pts.length) pts.pop(); // 最後のマスの中心のかわりに T へ
  pts.push({ x: T.x, z: T.z });
  return pts;
}

// エリアの中の、道の上のランダムな点（建物から少し離れた場所）
export function randomRoadPoint(d, rand = Math.random) {
  for (let k = 0; k < 80; k++) {
    const a = rand() * Math.PI * 2;
    const s = Math.sqrt(rand()) * d.roam;
    const x = d.cx + Math.cos(a) * s;
    const z = d.cz + Math.sin(a) * s;
    const [i, j] = toNode(x, z);
    if (walkable(i, j) && distAt(x, z) >= 3) return { x, z };
  }
  return nearestOpen(d.cx, d.cz, 3);
}

// 街全体の、道の上のランダムな点（自動観察の行き先など）
export function randomTownPoint(rand = Math.random) {
  const d = DISTRICTS[Math.floor(rand() * DISTRICTS.length)];
  return randomRoadPoint(d, rand);
}

// 広々した空き地（建物から min m 以上離れた、ひらけた海底）の点を、gap m おきに。生き物のすみか（wildlife.js）・エビ（sealife.js）を置く
// 2026-12-16「広々した場所が何箇所かあるから生き物何匹かいるように」
let wideCache = null;
export function openGrounds(min = 8, gap = 22, max = 26) {
  const key = `${min},${gap},${max}`;
  if (wideCache?.key === key) return wideCache.list;
  const cand = [];
  for (let z = BOUNDS.zMin + 4; z < BOUNDS.zMax - 4; z += 4) {
    for (let x = BOUNDS.xMin + 4; x < BOUNDS.xMax - 4; x += 4) {
      if (heightAt(x, z) !== 0 || isInPlaza(x, z) || inEmbed(x, z, 4)) continue;
      const d = distAt(x, z);
      if (d >= min && d <= max) cand.push({ x, z, d }); // 街の外（建物から遠すぎる丘）は入れない
    }
  }
  cand.sort((a, b) => b.d - a.d); // ひらけた所から
  const list = [];
  for (const c of cand) if (!list.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < gap)) list.push(c);
  wideCache = { key, list };
  return list;
}

// 入口（歌舞伎海底一番街のアーチ）とスタート地点：靖国通りから北へ入る通り
export const ENTRANCE = { x: -62, z: 128 };
export const START = { x: -64, y: 3.4, z: 150 };

// =============================================================
//  Blender のシーンを街に埋めこむ（stage.js から呼ぶ）
//  embeds: [{ aabb: [x0, z0, x1, z1], sample(x, z) }]
//    sample は 1mのマスのまん中で 'walk'（歩ける）/ { solid: 高さ }（壁・建物）/ 'open'（何もない）/ null（シーンの外）を返す
//  ・シーンの歩ける所に3マス以上かかる建物は消す（はみ出した部分は FILLER に入れて、ただの箱で埋め直す）
//  ・シーンの中の高さの地図は、シーンの形で書きかえる → 当たり判定・道順・ミニマップがシーンに合う
// =============================================================
export const EMBEDS = [];
export const FILLER = []; // { x, z, h }：消した建物のうち、シーンの外にはみ出していた 1m のマス
export const inEmbed = (x, z, m = 0) => EMBEDS.some((e) => x > e.aabb[0] - m && x < e.aabb[2] + m && z > e.aabb[1] - m && z < e.aabb[3] + m);
export function carve(embeds, keep = []) {
  // keep：道の整理（tidyStreets）で埋めない場所 [{ x, z, r }]（ドアの前など）
  EMBEDS.push(...embeds);
  const removed = new Set();
  const cellsOf = (x0, z0, x1, z1, fn) => {
    for (let j = Math.max(0, Math.floor(z0 - GRID.z0)); j <= Math.min(GH - 1, Math.floor(z1 - GRID.z0)); j++) {
      for (let i = Math.max(0, Math.floor(x0 - GRID.x0)); i <= Math.min(GW - 1, Math.floor(x1 - GRID.x0)); i++) fn(i, j, GRID.x0 + i + 0.5, GRID.z0 + j + 0.5);
    }
  };
  const sampleAt = (x, z) => {
    for (const e of embeds) {
      const v = e.sample(x, z);
      if (v != null) return v;
    }
    return null;
  };
  // 消す建物
  for (const e of embeds) {
    const [ax0, az0, ax1, az1] = e.aabb;
    for (const b of BUILDINGS) {
      const bx0 = b.x - b.w / 2;
      const bx1 = b.x + b.w / 2;
      const bz0 = b.z - b.d / 2;
      const bz1 = b.z + b.d / 2;
      if (bx1 < ax0 || bx0 > ax1 || bz1 < az0 || bz0 > az1) continue;
      let n = 0;
      cellsOf(Math.max(bx0, ax0), Math.max(bz0, az0), Math.min(bx1, ax1), Math.min(bz1, az1), (i, j, x, z) => {
        if (HEIGHT[j * GW + i] && e.sample(x, z) === 'walk') n++;
      });
      if (n >= 3) removed.add(b);
    }
  }
  // 消した建物のはみ出した部分は箱で埋め直す（高さの地図はそのまま）
  const filled = new Set();
  for (const b of removed) {
    cellsOf(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, (i, j, x, z) => {
      const k = j * GW + i;
      const v = sampleAt(x, z);
      if (!HEIGHT[k] || filled.has(k) || v === 'walk' || (v && v.solid != null)) return;
      if (v === 'open') {
        // シーンの範囲の中に残った部分は、箱で埋めずに空き地に（店先をふさがないように）
        HEIGHT[k] = 0;
        return;
      }
      filled.add(k);
      FILLER.push({ x: x - 0.5, z: z - 0.5, h: HEIGHT[k] });
    });
  }
  // シーンの中の高さの地図をシーンの形に
  for (const e of embeds) {
    const [ax0, az0, ax1, az1] = e.aabb;
    cellsOf(ax0, az0, ax1, az1, (i, j, x, z) => {
      const v = e.sample(x, z);
      if (v === 'walk') HEIGHT[j * GW + i] = 0;
      else if (v && v.solid != null) HEIGHT[j * GW + i] = Math.min(255, Math.max(1, Math.ceil(v.solid)));
    });
  }
  for (let k = BUILDINGS.length - 1; k >= 0; k--) if (removed.has(BUILDINGS[k])) BUILDINGS.splice(k, 1);
  for (let k = FRONTAGES.length - 1; k >= 0; k--) {
    const f = FRONTAGES[k];
    if (removed.has(f.building) || inEmbed(f.x, f.z, 1)) FRONTAGES.splice(k, 1);
  }
  TIDY.result = tidyStreets(keep);
  computeDist();
  computeWalk();
  return removed.size;
}

// 高さの地図（HEIGHT）を外から書きかえたあとに、建物からの距離・道順の地図を作りなおす（歓楽街の交差点 crossing.js が使う）
export function refreshMaps() {
  computeDist();
  computeWalk();
}

// =============================================================
//  道の整理（2026-12-13）：実在の地図のままだと、ビルとビルのすき間・中庭・行き止まりの細い道が多く、
//  泳いでいると「入れない所」「行き止まり」だらけになる → 街を組み立てる前に、地図のほうを整える
//  ・幅 TIDY.minWidth より細いすき間（ビルのあいだの割れ目・通り抜けられない細道）は建物で埋める
//  ・大通りからつながっていない空き地（中庭・囲まれたすき間）も埋める
//  ・行き止まりの道（分かれ道から TIDY.deadEnd m より先へのびて、幅 TIDY.deadWidth m 以下）も埋める
//  ・埋めたマスの高さは、となりの建物の高さ。シーン（店・路地・公園）・広場・入口のまわり・keep の場所はさわらない
//  ・道に面していた壁が埋まったら、その壁（FRONTAGES）は across = 0（ビル・看板を付けない）。向かいまでの距離も測りなおす
// =============================================================
export const TIDY = { minWidth: 4, deadEnd: 5, deadWidth: 9, result: null };
function tidyStreets(keepPts = []) {
  const N = GW * GH;
  const open = new Uint8Array(N);
  for (let k = 0; k < N; k++) open[k] = HEIGHT[k] ? 0 : 1;
  // さわらない所
  const guard = new Uint8Array(N);
  const box = (ax0, az0, ax1, az1) => {
    for (let j = Math.max(0, Math.floor(az0 - GRID.z0)); j <= Math.min(GH - 1, Math.floor(az1 - GRID.z0)); j++)
      for (let i = Math.max(0, Math.floor(ax0 - GRID.x0)); i <= Math.min(GW - 1, Math.floor(ax1 - GRID.x0)); i++) guard[j * GW + i] = 1;
  };
  for (const e of EMBEDS) box(e.aabb[0] - 6, e.aabb[1] - 6, e.aabb[2] + 6, e.aabb[3] + 6);
  for (const P of PLAZAS) box(P.x - P.size / 2 - 2, P.z - P.size / 2 - 2, P.x + P.size / 2 + 2, P.z + P.size / 2 + 2);
  for (const p of [ENTRANCE, START, ...keepPts]) box(p.x - (p.r || 12), p.z - (p.r || 12), p.x + (p.r || 12), p.z + (p.r || 12));
  const nearEdge = (k) => {
    const i = k % GW;
    const j = (k - i) / GW;
    return i < 14 || j < 14 || i >= GW - 14 || j >= GH - 14;
  };
  // 距離（2回なめる近似）
  const distOf = (m) => {
    const D = new Float32Array(N);
    const S2 = Math.SQRT2;
    for (let k = 0; k < N; k++) D[k] = m[k] ? 1e6 : 0;
    for (let j = 0; j < GH; j++)
      for (let i = 0; i < GW; i++) {
        const k = j * GW + i;
        let v = D[k];
        if (!v) continue;
        if (i > 0) v = Math.min(v, D[k - 1] + 1);
        if (j > 0) {
          v = Math.min(v, D[k - GW] + 1);
          if (i > 0) v = Math.min(v, D[k - GW - 1] + S2);
          if (i < GW - 1) v = Math.min(v, D[k - GW + 1] + S2);
        }
        D[k] = v;
      }
    for (let j = GH - 1; j >= 0; j--)
      for (let i = GW - 1; i >= 0; i--) {
        const k = j * GW + i;
        let v = D[k];
        if (!v) continue;
        if (i < GW - 1) v = Math.min(v, D[k + 1] + 1);
        if (j < GH - 1) {
          v = Math.min(v, D[k + GW] + 1);
          if (i < GW - 1) v = Math.min(v, D[k + GW + 1] + S2);
          if (i > 0) v = Math.min(v, D[k + GW - 1] + S2);
        }
        D[k] = v;
      }
    return D;
  };
  const N4 = [1, -1, GW, -GW];
  const nbr4 = (k, fn) => {
    const i = k % GW;
    if (i > 0) fn(k - 1);
    if (i < GW - 1) fn(k + 1);
    if (k >= GW) fn(k - GW);
    if (k < N - GW) fn(k + GW);
  };
  // 1) 細いすき間：壁から R 以上離れた所（＝幅 2R 以上の道のしん）だけを残し、いちばん大きなつながり（街の道）から R ぶん広げ戻す
  const R = TIDY.minWidth / 2;
  const D0 = distOf(open);
  const core = new Uint8Array(N);
  for (let k = 0; k < N; k++) core[k] = open[k] && (D0[k] >= R || guard[k]) ? 1 : 0;
  const comp = new Int32Array(N).fill(-1);
  let best = -1;
  let bestN = 0;
  for (let k0 = 0, id = 0; k0 < N; k0++) {
    if (!core[k0] || comp[k0] >= 0) continue;
    let n = 0;
    const st = [k0];
    comp[k0] = id;
    while (st.length) {
      const k = st.pop();
      n++;
      nbr4(k, (kk) => {
        if (core[kk] && comp[kk] < 0) {
          comp[kk] = id;
          st.push(kk);
        }
      });
    }
    if (n > bestN) {
      bestN = n;
      best = id;
    }
    id++;
  }
  const notMain = new Uint8Array(N);
  for (let k = 0; k < N; k++) notMain[k] = comp[k] === best ? 0 : 1;
  const Dm = distOf(notMain);
  const kept = new Uint8Array(N);
  let narrow = 0;
  for (let k = 0; k < N; k++) {
    kept[k] = open[k] && (Dm[k] <= R + 0.75 || (guard[k] && Dm[k] <= R + 6)) ? 1 : 0;
    if (open[k] && !kept[k]) narrow++;
  }
  // 2) 行き止まり：道のしん（細線）の端から分かれ道までをたどり、分かれ道の幅より TIDY.deadEnd m 以上先へのびる細い道を埋める
  const Dk = distOf(kept);
  const S = kept.slice();
  {
    let act = [];
    for (let k = 0; k < N; k++) if (S[k]) act.push(k);
    const P = new Uint8Array(8);
    const ring = (k) => {
      const i = k % GW;
      const j = (k - i) / GW;
      const g = (di, dj) => {
        const ii = i + di;
        const jj = j + dj;
        return ii < 0 || jj < 0 || ii >= GW || jj >= GH ? 0 : S[jj * GW + ii];
      };
      P[0] = g(0, -1); P[1] = g(1, -1); P[2] = g(1, 0); P[3] = g(1, 1); P[4] = g(0, 1); P[5] = g(-1, 1); P[6] = g(-1, 0); P[7] = g(-1, -1);
    };
    // Zhang-Suen の細線化
    for (let it = 0, changed = true; changed && it < 120; it++) {
      changed = false;
      for (const step of [0, 1]) {
        const del = [];
        for (const k of act) {
          if (!S[k]) continue;
          ring(k);
          const B = P[0] + P[1] + P[2] + P[3] + P[4] + P[5] + P[6] + P[7];
          if (B < 2 || B > 6) continue;
          let A = 0;
          for (let q = 0; q < 8; q++) if (!P[q] && P[(q + 1) & 7]) A++;
          if (A !== 1) continue;
          if (step === 0 ? P[0] * P[2] * P[4] || P[2] * P[4] * P[6] : P[0] * P[2] * P[6] || P[0] * P[4] * P[6]) continue;
          del.push(k);
        }
        for (const k of del) S[k] = 0;
        if (del.length) changed = true;
      }
      act = act.filter((k) => S[k]);
    }
    const OFF = [-GW, -GW + 1, 1, GW + 1, GW, GW - 1, -1, -GW - 1];
    const skNbr = (k) => {
      const i = k % GW;
      const out = [];
      for (const o of OFF) {
        const kk = k + o;
        if (kk < 0 || kk >= N) continue;
        const ii = kk % GW;
        if (Math.abs(ii - i) > 1) continue;
        if (S[kk]) out.push(kk);
      }
      return out;
    };
    // 細線の各点に、いちばん近い道のマスを割りあてる（あとで、行き止まりの枝のぶんの道を埋める）
    const owner = new Int32Array(N).fill(-1);
    {
      let q = [];
      for (const k of act) {
        owner[k] = k;
        q.push(k);
      }
      while (q.length) {
        const nx = [];
        for (const k of q) nbr4(k, (kk) => {
          if (kept[kk] && owner[kk] < 0) {
            owner[kk] = owner[k];
            nx.push(kk);
          }
        });
        q = nx;
      }
    }
    const dead = new Uint8Array(N); // 埋める枝の細線
    let spurs = 0;
    for (const e of act) {
      if (skNbr(e).length !== 1 || nearEdge(e) || guard[e]) continue;
      const path = [e];
      const onPath = new Set(path);
      let k = e;
      while (path.length < 260) {
        const nx = skNbr(k).filter((kk) => !onPath.has(kk));
        if (nx.length !== 1) break;
        k = nx[0];
        path.push(k);
        onPath.add(k);
      }
      const jn = path[path.length - 1];
      const ext = path.length - Dk[jn];
      const wid = 2 * Dk[path[Math.floor(path.length / 2)]];
      if (ext < TIDY.deadEnd || wid > TIDY.deadWidth || path.some((kk) => guard[kk])) continue;
      // 分かれ道の近く（その道の幅ぶん）は残す
      const cut = Math.ceil(Dk[jn] + 1.5);
      for (let i = 0; i < path.length - cut; i++) dead[path[i]] = 1;
      spurs++;
    }
    for (let k = 0; k < N; k++) if (kept[k] && owner[k] >= 0 && dead[owner[k]] && !guard[k]) kept[k] = 0;
    TIDY.spurs = spurs;
  }
  // 3) 埋める：となりの建物の高さを、埋めるマスへ広げる
  let filled = 0;
  {
    let q = [];
    const fillMe = new Uint8Array(N);
    for (let k = 0; k < N; k++)
      if (open[k] && !kept[k]) {
        fillMe[k] = 1;
        filled++;
      }
    for (let k = 0; k < N; k++) if (HEIGHT[k]) nbr4(k, (kk) => {
      if (fillMe[kk] === 1) {
        fillMe[kk] = 2;
        HEIGHT[kk] = Math.max(4, HEIGHT[k]);
        q.push(kk);
      }
    });
    while (q.length) {
      const nx = [];
      for (const k of q) nbr4(k, (kk) => {
        if (fillMe[kk] === 1) {
          fillMe[kk] = 2;
          HEIGHT[kk] = HEIGHT[k];
          nx.push(kk);
        }
      });
      q = nx;
    }
    for (let k = 0; k < N; k++) if (fillMe[k] === 1) HEIGHT[k] = 6; // 建物にふれていない（地図のふち）
  }
  // 4) 道に面した壁：前が埋まったら使わない。向かいまでの距離を測りなおす
  let dropped = 0;
  for (const f of FRONTAGES) {
    let blocked = 0;
    for (const a of [-0.3, 0, 0.3]) {
      const x = f.x - f.nz * a * f.len + f.nx * 0.9;
      const z = f.z + f.nx * a * f.len + f.nz * 0.9;
      if (heightAt(x, z) > 0) blocked++;
    }
    if (blocked >= 2) {
      if (f.across > 0) dropped++;
      f.across = 0;
      continue;
    }
    let d = 0.9;
    while (d < Math.min(60, f.across + 1) && heightAt(f.x + f.nx * d, f.z + f.nz * d) <= 0) d += 0.5;
    f.across = Math.min(f.across, d);
  }
  return { narrow, filled, spurs: TIDY.spurs, dropped };
}
