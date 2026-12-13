// =============================================================
//  ステッカー：電柱・街灯・標識のうら・自販機の横・ビルの1階の壁に、小さく貼る
//  絵は models/street_signs/ の sticker_*（16種）・stickerbomb_*（重ね貼り8種）・graffiti_*（大きなタグ4種）
//  ・電柱と街灯の柱には、柱の丸みに沿って曲げて貼る（3枚に折った四角）
//  ・標識は板のうら、自販機は左右の横、ビルは1階の壁（人の目の高さ）
//  ・重ね貼り（stickerbomb）は電柱とビルの壁にときどき。大きなタグ（graffiti）は壁に、音楽街に多め
//  ・全部の絵を1枚にまとめ、全部のステッカーを1つの形にして1回で描く（軽い）。光らない（街の光で見える）
// =============================================================
import * as THREE from 'three';
import { FRONTAGES, isInPlaza } from './town.js';
import { zoneOf } from '../data/areas.js';
import { sceneCovers } from './stage.js';
import { rng } from './textures.js';

const STICKERS = Array.from({ length: 16 }, (_, i) => `sticker_${String(i).padStart(2, '0')}`);
const BOMBS = Array.from({ length: 8 }, (_, i) => `stickerbomb_${String(i).padStart(2, '0')}`);
const GRAFFITI = Array.from({ length: 4 }, (_, i) => `graffiti_${String(i).padStart(2, '0')}`);

// 貼る場所（部品の中の座標。streetscape.js の部品の形を測った値）
//  round：柱（中心 x,z・半径 r）。face：板や箱の面（中心・法線・幅）
const TARGETS = {
  T01_Utility_Pole: { round: { x: 0, z: 0, r: 0.15 }, y: [0.9, 2.6], n: [1, 5], bomb: 0.22 },
  T02_Street_Lamp: { round: { x: 0, z: -0.515, r: 0.14 }, y: [0.9, 2.3], n: [0, 3], bomb: 0.08 },
  T05_Road_Sign_1: { face: [{ x: 0, z: -0.06, nx: 0, nz: -1, w: 0.7 }], y: [1.7, 2.3], n: [0, 2] },
  T06_Road_Sign_2: { face: [{ x: 0, z: -0.05, nx: 0, nz: -1, w: 0.55 }], y: [1.7, 2.3], n: [0, 2] },
  T07_Road_Sign_3: { face: [{ x: 0, z: -0.06, nx: 0, nz: -1, w: 0.7 }], y: [1.7, 2.3], n: [0, 2] },
  T08_Road_Sign_4: { face: [{ x: 0, z: -0.06, nx: 0, nz: -1, w: 0.7 }], y: [1.7, 2.3], n: [0, 2] },
  T09_Road_Sign_5: { face: [{ x: 0, z: -0.06, nx: 0, nz: -1, w: 0.7 }], y: [1.7, 2.3], n: [0, 2] },
  T10_Road_Sign_6: { face: [{ x: 0, z: -0.06, nx: 0, nz: -1, w: 0.7 }], y: [1.7, 2.3], n: [0, 2] },
};
for (const v of ['L10_Vending_DRINK', 'L11_Vending_OCEAN', 'L12_Vending_24H', 'L13_Vending_COFFEE']) {
  TARGETS[v] = {
    face: [
      { x: 0.48, z: 0, nx: 1, nz: 0, w: 0.7 },
      { x: -0.48, z: 0, nx: -1, nz: 0, w: 0.7 },
    ],
    y: [0.5, 1.6],
    n: [1, 4],
  };
}
// ビルの1階の壁：生活圏ごとの、貼られている確率と、大きなタグの確率
const WALL = {
  kanraku: { p: 0.5, bomb: 0.12, graffiti: 0.06 },
  ongaku: { p: 0.65, bomb: 0.18, graffiti: 0.16 },
  shogyo: { p: 0.35, bomb: 0.06, graffiti: 0.04 },
  odori: { p: 0.3, bomb: 0.08, graffiti: 0.06 },
  jutaku: { p: 0.18, bomb: 0.03, graffiti: 0.05 },
};

const loadImage = (url) =>
  new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = url;
  });

async function buildAtlas() {
  const names = [...STICKERS, ...BOMBS, ...GRAFFITI];
  const imgs = await Promise.all(names.map((n) => loadImage(`models/street_signs/${n}.png`)));
  const items = [];
  names.forEach((n, i) => {
    const im = imgs[i];
    if (!im) return;
    const max = n.startsWith('stickerbomb') ? 360 : n.startsWith('graffiti') ? 300 : 220;
    const k = max / Math.max(im.width, im.height);
    items.push({ n, im, w: Math.round(im.width * k), h: Math.round(im.height * k) });
  });
  items.sort((a, b) => b.h - a.h);
  const W = 2048;
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const it of items) {
    if (x + it.w + 4 > W) {
      x = 0;
      y += rowH + 4;
      rowH = 0;
    }
    it.x = x + 2;
    it.y = y + 2;
    x += it.w + 4;
    rowH = Math.max(rowH, it.h);
  }
  const H = THREE.MathUtils.ceilPowerOfTwo(y + rowH + 4);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const out = { sticker: [], bomb: [], graffiti: [] };
  for (const it of items) {
    g.drawImage(it.im, it.x, it.y, it.w, it.h);
    const d = { uv: [it.x / W, 1 - (it.y + it.h) / H, (it.x + it.w) / W, 1 - it.y / H], aspect: it.w / it.h };
    out[it.n.startsWith('stickerbomb') ? 'bomb' : it.n.startsWith('graffiti') ? 'graffiti' : 'sticker'].push(d);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, ...out };
}

// 部品のビル（B・N・V・O で始まる部品）の壁を探す道具
//  wall(x, y, z, nx, nz, w, h)：地図の壁の点 (x,z) の前 1.6m から、壁の向き (nx,nz) の逆へ光線を当てる
//  ・まん中と左右のはし（と上下）に当てて、どれも同じ平らな面（向きがそろい、深さの差が 6cm 以内）に当たったときだけ、その面の点と向きを返す
//  ・ビルは 8m ごとのます目に分けておき、近くのビルにだけ光線を当てる（軽く）
function wallFinder(streetscape) {
  const pl = streetscape?.placements;
  const group = streetscape?.group;
  if (!pl || !group) return null;
  group.updateMatrixWorld(true);
  const CELL = 8;
  const grid = new Map();
  const box = new THREE.Box3();
  const items = [];
  for (const im of group.children) {
    if (!im.isInstancedMesh || !/^[BNVO]/.test(im.name)) continue;
    const list = pl.get(im.name);
    if (!list) continue;
    if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
    for (const M of list) {
      const mw = new THREE.Matrix4().multiplyMatrices(im.matrixWorld, M);
      box.copy(im.geometry.boundingBox).applyMatrix4(mw);
      const it = { geo: im.geometry, mat: im.material, mw, box: box.clone() };
      items.push(it);
      for (let gx = Math.floor(box.min.x / CELL); gx <= Math.floor(box.max.x / CELL); gx++)
        for (let gz = Math.floor(box.min.z / CELL); gz <= Math.floor(box.max.z / CELL); gz++) {
          const k = gx + ',' + gz;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(it);
        }
    }
  }
  const ray = new THREE.Raycaster();
  ray.far = 4;
  const tmp = new THREE.Mesh();
  const hits = [];
  const o = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const fn = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  // 1本の光線：いちばん手前で、こちらを向いた面
  function cast(x, y, z, nx, nz) {
    o.set(x + nx * 1.6, y, z + nz * 1.6);
    dir.set(-nx, 0, -nz);
    ray.set(o, dir);
    const seen = new Set();
    let best = null;
    for (const gx of [Math.floor((x - 2) / CELL), Math.floor((x + 2) / CELL)])
      for (const gz of [Math.floor((z - 2) / CELL), Math.floor((z + 2) / CELL)]) {
        for (const it of grid.get(gx + ',' + gz) || []) {
          if (seen.has(it)) continue;
          seen.add(it);
          if (!ray.ray.intersectsBox(it.box)) continue;
          tmp.geometry = it.geo;
          tmp.material = it.mat;
          tmp.matrixWorld.copy(it.mw);
          hits.length = 0;
          tmp.raycast(ray, hits);
          for (const h of hits) {
            if (!h.face || (best && h.distance >= best.distance)) continue;
            fn.copy(h.face.normal).applyMatrix3(nm.getNormalMatrix(it.mw)).normalize();
            if (Math.abs(fn.y) > 0.3 || fn.x * nx + fn.z * nz < 0.75) continue; // 壁の向きの面だけ
            best = { distance: h.distance, x: h.point.x, z: h.point.z, nx: fn.x, nz: fn.z };
          }
        }
      }
    if (best) {
      const l = Math.hypot(best.nx, best.nz);
      best.nx /= l;
      best.nz /= l;
    }
    return best;
  }
  return (x, y, z, nx, nz, w, h) => {
    const c = cast(x, y, z, nx, nz);
    if (!c) return null;
    // 左右のはし・上下のはしも、同じ面にあるか（すき間やでっぱりにまたがって浮かないように）
    const tx = -c.nz;
    const tz = c.nx;
    const hw = w * 0.42;
    const hh = h * 0.42;
    const pts = [
      [c.x + tx * hw, y, c.z + tz * hw],
      [c.x - tx * hw, y, c.z - tz * hw],
    ];
    if (h > 0.5) pts.push([c.x, y + hh, c.z], [c.x, y - hh, c.z]);
    for (const [px, py, pz] of pts) {
      const e = cast(px, py, pz, c.nx, c.nz);
      if (!e || Math.abs(e.distance - 1.6) > 0.06) return null; // はしの光線は壁の上の点の 1.6m 前から当てるので、同じ面なら 1.6m
    }
    return c;
  };
}

export async function buildStickers(scene, streetscape, { mobile = false } = {}) {
  const A = await buildAtlas();
  const group = new THREE.Group();
  scene.add(group);
  if (!A.sticker.length) return { group, count: 0 };
  const r = rng(30303);
  const rand = (a, b) => a + r() * (b - a);
  const irand = ([a, b]) => a + Math.floor(r() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const keep = mobile ? 0.5 : 1;

  const pos = [];
  const nrm = [];
  const uv = [];
  const idx = [];
  const v = new THREE.Vector3();
  const nv = new THREE.Vector3();
  const nmat = new THREE.Matrix3();
  let count = 0;
  // 頂点を足す（部品の中の座標 → 置いた場所の行列 M で街の座標へ）
  const vert = (M, x, y, z, nx, nz, u, w) => {
    v.set(x, y, z).applyMatrix4(M);
    nv.set(nx, 0, nz).applyMatrix3(nmat.getNormalMatrix(M)).normalize();
    pos.push(v.x, v.y, v.z);
    nrm.push(nv.x, nv.y, nv.z);
    uv.push(u, w);
  };
  // 平らな面に1枚：中心 (cx, cy, cz)、外向き (nx, nz)、幅 w・高さ h、少し回す（rot）
  function flat(M, cx, cy, cz, nx, nz, w, h, d, rot = 0) {
    const base = pos.length / 3;
    const rx = nz; // 外から見て右
    const rz = -nx;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const corners = [
      [-0.5, -0.5, d.uv[0], d.uv[1]],
      [0.5, -0.5, d.uv[2], d.uv[1]],
      [0.5, 0.5, d.uv[2], d.uv[3]],
      [-0.5, 0.5, d.uv[0], d.uv[3]],
    ];
    for (const [a, b, u, vv] of corners) {
      const px = a * w * cs - b * h * sn;
      const py = a * w * sn + b * h * cs;
      vert(M, cx + rx * px + nx * 0.012, cy + py, cz + rz * px + nz * 0.012, nx, nz, u, vv);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    count++;
  }
  // 柱に巻くように1枚：柱の中心 (ox, oz)・半径 rad、向き ang、幅 w・高さ h（3枚に折る）
  function wrap(M, ox, oz, rad, ang, cy, w, h, d) {
    const base = pos.length / 3;
    const span = Math.min(w / rad, Math.PI * 0.9);
    const SEG = 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const a = ang + (t - 0.5) * span;
      const nx = Math.sin(a);
      const nz = Math.cos(a);
      const u = d.uv[0] + (d.uv[2] - d.uv[0]) * t;
      // 角度が増える向き ＝ 外から見て右（絵の左はしから右はしへ）
      const rr = rad + 0.01;
      vert(M, ox + nx * rr, cy - h / 2, oz + nz * rr, nx, nz, u, d.uv[1]);
      vert(M, ox + nx * rr, cy + h / 2, oz + nz * rr, nx, nz, u, d.uv[3]);
    }
    for (let i = 0; i < SEG; i++) {
      const a0 = base + i * 2;
      idx.push(a0, a0 + 2, a0 + 3, a0, a0 + 3, a0 + 1);
    }
    count++;
  }

  // ---------- 電柱・街灯・標識・自販機 ----------
  const pl = streetscape?.placements;
  if (pl) {
    for (const [name, T] of Object.entries(TARGETS)) {
      for (const M of pl.get(name) || []) {
        if (r() > keep) continue;
        const n = irand(T.n);
        // 同じ柱の中で、高さを下から順にずらして貼る（重なりすぎない）
        let y = rand(T.y[0], T.y[0] + 0.4);
        for (let k = 0; k < n && y < T.y[1]; k++) {
          const bomb = T.bomb && r() < T.bomb;
          const d = bomb ? pick(A.bomb) : pick(A.sticker);
          const h = bomb ? rand(0.4, 0.6) : rand(0.13, 0.24);
          const w = h * d.aspect;
          if (T.round) {
            const R = T.round;
            wrap(M, R.x, R.z, R.r, rand(0, Math.PI * 2), y + h / 2, Math.min(w, R.r * 2.6), h, d);
          } else {
            const F = pick(T.face);
            const ww = Math.min(w, F.w);
            const hh = ww / d.aspect;
            const off = (r() - 0.5) * Math.max(0, F.w - ww);
            flat(M, F.x + F.nz * off, y + hh / 2, F.z - F.nx * off, F.nx, F.nz, ww, hh, d, (r() - 0.5) * 0.5);
          }
          y += h * rand(0.6, 1.1);
        }
      }
    }
  }

  // ---------- ビルの1階の壁 ----------
  //  地図の上の「壁の線」と、実際に建てた部品のビルの壁は少しずれる（へこみ・すき間・建てなかった所）。
  //  そこで、貼る前に部品のビルへ光線を当てて、ほんとうの壁の面を探し、その面にぴったり貼る。壁が見つからない所には貼らない
  const I = new THREE.Matrix4();
  const wall = wallFinder(streetscape);
  for (const f of FRONTAGES) {
    if (!f.slots || sceneCovers(f.x, f.z)) continue;
    const Z = WALL[zoneOf(f.area).id];
    if (!Z) continue;
    const tx = -f.nz;
    const tz = f.nx;
    for (const sl of f.slots) {
      if (r() > Z.p * keep) continue;
      const w = sl.w + (sl.grow || 0);
      const at = (along) => ({ x: f.x + tx * (sl.s + along), z: f.z + tz * (sl.s + along) });
      if (isInPlaza(at(w / 2).x, at(w / 2).z)) continue;
      // 壁に1枚：ほんとうの壁の面を探して、その面に貼る（lift＝重ねる順の、ほんの少しの浮き）
      const put = (p, cy, pw, ph, d, rot, lift) => {
        const hit = wall ? wall(p.x, cy, p.z, f.nx, f.nz, pw, ph) : null;
        if (!hit) return;
        flat(I, hit.x + hit.nx * lift, cy, hit.z + hit.nz * lift, hit.nx, hit.nz, pw, ph, d, rot);
      };
      // 大きなタグ（壁の下のほう）
      if (r() < Z.graffiti && w > 2.4) {
        const d = pick(A.graffiti);
        const gw = Math.min(w - 0.6, rand(1.4, 2.4));
        const gh = gw / d.aspect;
        const p = at(rand(gw / 2 + 0.3, w - gw / 2 - 0.3));
        put(p, 0.25 + gh / 2, gw, gh, d, (r() - 0.5) * 0.1, 0);
      }
      // 重ね貼り
      if (r() < Z.bomb && w > 1.4) {
        const d = pick(A.bomb);
        const bh = rand(0.8, 1.3);
        const bw = bh * d.aspect;
        const p = at(rand(bw / 2 + 0.2, Math.max(bw / 2 + 0.21, w - bw / 2 - 0.2)));
        put(p, rand(0.6, 1.0) + bh / 2, bw, bh, d, 0, 0.004);
      }
      // ばらばらのステッカー
      const n = 1 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const d = pick(A.sticker);
        const h = rand(0.2, 0.42);
        const sw = h * d.aspect;
        const p = at(rand(0.3, Math.max(0.31, w - 0.3)));
        put(p, rand(0.8, 2.3), sw, h, d, (r() - 0.5) * 0.6, 0.008 + k * 0.002);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({
    map: A.tex,
    alphaTest: 0.5,
    emissive: '#ffffff',
    emissiveMap: A.tex,
    emissiveIntensity: 0.32, // 夜でも絵柄が分かるくらい（看板のように光らせはしない）
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  group.add(mesh);
  console.info(`[stickers] ステッカー ${count} 枚、三角形 ${idx.length / 3}`);
  return { group, count };
}
