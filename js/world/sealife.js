// =============================================================
//  街に住みついた海の生き物（観察はできない、背景の生き物。models/assets/sea.glb ＝ 海の生き物の .blend（Ambient_Sea）を tools/sea_to_glb.py で書き出したもの）
//  ・大きな生き物：ジンベエザメ（約12m）・ホホジロザメ・シュモクザメ（群れ）・イタチザメ・リュウグウノツカイ・マンタ。
//    本物の大きさで、ビルの上や建物の間をゆっくり回る。高いビルに近づくと上へよける。
//    いくつかは自分の近くを回る（街が広くても、ときどき出会える）
//  ・小さな生き物：サンゴの群生地（streetscape.js の reefSpots）のまわりに、カラフルな小魚の群れと、海底を歩くエビ。
//    エサを投げると、近くの子が気づいて寄ってきて、エサのまわりを回りながらつつく。食べ終わると元の輪へもどる（シェーダーの uFood）
//    街の通りのあちこちにも、小魚の群れ（エリアに合った種類。道の上の、建物から離れたところを回る）
//    オウムガイとシャコも少し。どれも主役（観察できる生き物）より小さく、光らせない
//  ・体のくねり・ひれの羽ばたきはシェーダーで（シェイプキーは使わない。たくさんでも軽い）
//  どれも外だけ（店の中では出ない）
// =============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as TOWN from './town.js';
import { rng } from './textures.js';
import { BUDDY, BUDDY_TIME, BUDDY_CALL, newSeat, seatPos, catchUp, notify, lostBuddy, resetChase } from '../game/buddy.js';

const time = { value: 0 };
const SURFACE_LIMIT = 100; // これより上には行かない（海面は 118m）

// ---------- エサ（main.js が投げたエサ）：小魚・エビがエサに気づいて集まる ----------
// 最大 FOOD_MAX 個。uFood = 位置 xyz・集まり具合 w（0〜1。食べ終わると 0 へもどる）、uFoodI = 投げてからの秒数・エサの下の床の高さ
export const FOOD_MAX = 4;
export const FOOD_R = { fish: 18, crawl: 10, other: 8 }; // 気づく距離（m）：エサの誘引対象の種類は遠くから、ほかの種類はすぐ近く（other）の子だけ
// 種類の番号（エサの attracts と、小さな生き物の種類を合わせる）。エビは4色まとめて shrimp
export const KIND_ID = { clownfish: 1, gold_surgeon: 2, neon_wrasse: 3, blue_tang: 4, yellow_boxfish: 5, shrimp: 6, nautilus: 7, mantis_shrimp: 8 };
const kindOf = (key) => KIND_ID[key] || (key.startsWith('shrimp') ? KIND_ID.shrimp : 0);
export const FOOD_SPEED = { fish: 2.4, crawl: 0.7 }; // 寄ってくる速さ（m/秒）
const FOOD_U = {
  pos: { value: Array.from({ length: FOOD_MAX }, () => new THREE.Vector4(0, -999, 0, 0)) },
  inf: { value: Array.from({ length: FOOD_MAX }, () => new THREE.Vector4()) },
};
// 気づいてから着くまで（シェーダーと同じ式。h = 個体ごとの 0〜1）：遠い子ほど遅れて気づき、遅れて着く
export function foodPull(d, age, crawl, h = 0.5) {
  const delay = d * 0.12 + h * 1.2;
  const travel = d / (crawl ? FOOD_SPEED.crawl : FOOD_SPEED.fish) + 0.5;
  const x = Math.min(1, Math.max(0, (age - delay) / travel));
  return x * x * (3 - 2 * x);
}

// 体をくねらせる（頭は +x。しっぽほど大きく左右に振れる）。ORBIT：小魚・エビ（その場で輪を描いて泳ぐ）
function swimMaterial(src, { len, amp, wig, orbit = false, crawl = false, kind = 0, inst = false, self = 0.28 }) {
  const m = new THREE.MeshLambertMaterial({
    map: src.map || null,
    color: src.color ? src.color.clone() : new THREE.Color('#ffffff'),
    emissive: src.color ? src.color.clone().multiplyScalar(self) : new THREE.Color('#202830'),
    emissiveMap: src.map || null,
    emissiveIntensity: 1,
    vertexColors: false,
  });
  if (src.map) {
    src.map.magFilter = THREE.LinearFilter;
    m.emissive.setScalar(self);
  }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.uniforms.uLen = { value: len };
    sh.uniforms.uAmp = { value: amp };
    sh.uniforms.uWig = { value: wig };
    if (orbit) {
      sh.uniforms.uFood = FOOD_U.pos;
      sh.uniforms.uFoodI = FOOD_U.inf;
      sh.uniforms.uCrawl = { value: crawl ? 1 : 0 };
      sh.uniforms.uKind = { value: kind };
    }
    sh.vertexShader =
      `uniform float uTime; uniform float uLen; uniform float uAmp; uniform float uWig;\n${orbit ? `attribute vec4 aOrbit;\nuniform vec4 uFood[${FOOD_MAX}];\nuniform vec4 uFoodI[${FOOD_MAX}];\nuniform float uCrawl;\nuniform float uKind;\n` : ''}` +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tail = clamp((uLen * 0.5 - position.x) / uLen, 0.0, 1.0);
        ${orbit ? 'float ph = uTime * uWig + aOrbit.z * 3.0;' : inst ? 'vec3 ip0 = instanceMatrix[3].xyz; float ph = uTime * uWig + ip0.x * 1.7 + ip0.z * 1.3;' : 'vec3 ip0 = vec3(modelMatrix[3]); float ph = uTime * uWig + ip0.x * 0.3 + ip0.z * 0.2;'}
        transformed.z += sin(ph - tail * 3.2) * uAmp * uLen * tail * tail;
        ${
          orbit
            ? `
        // その場で輪を描いて泳ぐ（aOrbit = 半径・回る速さ・位相・上下のゆれ）。体を進む向きへ
        float ang = uTime * aOrbit.y + aOrbit.z;
        vec2 vel = vec2(-sin(ang), cos(ang)) * sign(aOrbit.y);
        vec3 off = vec3(cos(ang) * aOrbit.x, sin(uTime * 0.7 + aOrbit.z) * aOrbit.w, sin(ang) * aOrbit.x);
        // エサ：近くに投げられたら気づいて寄っていき、エサのまわりを小さく回りながら、ときどきつつく。食べ終わると元の輪へ
        vec3 C = instanceMatrix[3].xyz;
        float ks = length(instanceMatrix[0].xyz);
        float hsh = fract(aOrbit.z * 7.13);
        float best = 0.0; vec3 foff = off; vec2 fvel = vel; vec2 toF = vec2(0.0);
        for (int i = 0; i < ${FOOD_MAX}; i++) {
          vec4 F = uFood[i]; vec4 I = uFoodI[i];
          if (F.w <= 0.0) continue;
          vec3 tg = F.xyz;
          if (uCrawl > 0.5) tg.y = I.y + 0.03; // エビは床を歩いて、エサの下（床の上）へ
          float d = length(tg - C);
          float reach = abs(I.z - uKind) < 0.5 ? (uCrawl > 0.5 ? ${FOOD_R.crawl.toFixed(1)} : ${FOOD_R.fish.toFixed(1)}) : ${FOOD_R.other.toFixed(1)}; // 誘引対象の種類は遠くから
          if (d > reach) continue;
          float delay = d * 0.12 + hsh * 1.2;
          float travel = d / (uCrawl > 0.5 ? ${FOOD_SPEED.crawl.toFixed(2)} : ${FOOD_SPEED.fish.toFixed(2)}) + 0.5;
          float pull = smoothstep(delay, delay + travel, I.x) * F.w;
          if (pull <= best) continue;
          best = pull;
          float fr = (uCrawl > 0.5 ? 0.18 + hsh * 0.3 : 0.32 + hsh * 0.6) + sin(uTime * 2.6 + aOrbit.z * 5.0) * (uCrawl > 0.5 ? 0.06 : 0.16);
          float fa = uTime * (uCrawl > 0.5 ? 0.5 : 1.5) * sign(aOrbit.y) + aOrbit.z * 2.0;
          float fy = uCrawl > 0.5 ? 0.0 : (hsh - 0.5) * 0.6 + sin(uTime * 1.7 + aOrbit.z) * 0.12;
          foff = (tg + vec3(cos(fa) * fr, fy, sin(fa) * fr) - C) / ks;
          fvel = vec2(-sin(fa), cos(fa)) * sign(aOrbit.y);
          toF = normalize((tg - C).xz + 1e-4);
        }
        off = mix(off, foff, best);
        vel = normalize(mix(vel, fvel, best) + toF * best * (1.0 - best) * 4.0 + 1e-4); // 向かうあいだはエサのほうを向く
        float th = atan(-vel.y, vel.x);
        float cs = cos(th); float sn = sin(th);
        transformed = vec3(transformed.x * cs + transformed.z * sn, transformed.y, -transformed.x * sn + transformed.z * cs);
        transformed += off;`
            : ''
        }`,
      );
  };
  m.customProgramCacheKey = () => `swim${orbit ? 'o' : inst ? 'i' : ''}`; // エビ（crawl）は uCrawl のちがいだけ（同じプログラム）
  return m;
}

// マンタ：ひし形の大きな胸びれ（左右 = z）と細いしっぽ。上は濃い色、おなかは白。頭は +x
function mantaGeometry() {
  const outline = [
    [1.05, 0], [1.2, 0.32], [0.95, 0.45], [0.55, 1.2], [0.15, 2.4], [-0.25, 1.6], [-0.65, 0.55], [-0.85, 0.2],
    [-0.85, -0.2], [-0.65, -0.55], [-0.25, -1.6], [0.15, -2.4], [0.55, -1.2], [0.95, -0.45], [1.2, -0.32],
  ];
  const pos = [];
  const col = [];
  const top = new THREE.Color('#1d2733');
  const bot = new THREE.Color('#c8d2d8');
  const push = (p, c) => {
    pos.push(...p);
    col.push(c.r, c.g, c.b);
  };
  const T = [0.15, 0.28, 0];
  const Bm = [0.15, -0.14, 0];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    push(T, top);
    push([b[0], 0, b[1]], top);
    push([a[0], 0, a[1]], top);
    push(Bm, bot);
    push([a[0], 0, a[1]], bot);
    push([b[0], 0, b[1]], bot);
  }
  // しっぽ
  push([-0.85, 0.02, 0.06], top);
  push([-3.2, 0, 0], top);
  push([-0.85, 0.02, -0.06], top);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function mantaMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true, emissive: '#0e141a' });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 ip0 = vec3(modelMatrix[3]);
      float w = abs(position.z) / 2.4;
      transformed.y += sin(uTime * 1.25 + ip0.x * 0.05 - w * 1.2) * 0.55 * pow(w, 1.5);
      transformed.y += sin(uTime * 2.0 + position.x) * 0.05 * step(position.x, -0.9);`,
    );
  };
  m.customProgramCacheKey = () => 'manta';
  return m;
}

export async function buildSeaLife(scene, { mobile = false, reefSpots = [] } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const r = rng(90210);
  const rand = (a, b) => a + r() * (b - a);
  const [gltf, info] = await Promise.all([new GLTFLoader().loadAsync('models/assets/sea.glb'), fetch('models/assets/sea.json').then((x) => x.json())]);
  // 生き物ごとの形と材質（1つにまとめる）
  const parts = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name.replace(/_\d+$/, '');
    const key = Object.keys(info).find((k) => name === k || o.parent?.name === k || name.startsWith(k));
    if (!key) return;
    (parts[key] ||= []).push(o);
  });
  const shapeOf = (key, opts) =>
    (parts[key] || []).map((o) => {
      const geo = o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      return { geo, mats: mats.map((m) => swimMaterial(m, { len: info[key].L, ...opts })) };
    });

  // ---------- 大きな生き物 ----------
  // base：泳ぐ高さ / loop：回る輪の半径 / speed：m/秒 / near：自分の近くを回るか / pod：群れの数
  const D = (n) => (mobile ? Math.ceil(n / 2) : n);
  const defs = [
    { key: 'whale_shark', n: D(3), k: [1.1, 1.25], base: [34, 55], loop: [70, 140], speed: 2.2, amp: 0.06, wig: 1.2, near: 0.67 },
    { key: 'great_white', n: D(3), k: [1.15, 1.3], base: [16, 30], loop: [45, 90], speed: 3.6, amp: 0.09, wig: 2.2, near: 0.5 },
    { key: 'hammerhead', n: D(2), k: [1, 1.1], base: [20, 32], loop: [55, 95], speed: 3.2, amp: 0.09, wig: 2.0, near: 0.5, pod: 4 },
    { key: 'tiger_shark', n: D(2), k: [1, 1.15], base: [14, 24], loop: [40, 80], speed: 3.0, amp: 0.09, wig: 1.9, near: 0.5 },
    { key: 'oarfish', n: D(2), k: [1.2, 1.4], base: [10, 22], loop: [30, 60], speed: 1.2, amp: 0.12, wig: 2.6, near: 0.5 },
    { key: 'manta', n: D(5), k: [1.6, 2.0], base: [24, 46], loop: [50, 110], speed: 2.4, near: 0.6 },
  ];
  const mantaGeo = mantaGeometry();
  const mantaMat = mantaMaterial();
  const B = TOWN.BOUNDS;
  const swimmers = [];
  for (const d of defs) {
    for (let i = 0; i < d.n; i++) {
      const pod = d.pod || 1;
      const c = new THREE.Vector3(rand(B.xMin + 60, B.xMax - 60), 0, rand(B.zMin + 60, B.zMax - 60));
      const rx = rand(d.loop[0], d.loop[1]);
      const base = rand(d.base[0], d.base[1]);
      const dir = r() < 0.5 ? 1 : -1;
      const a0 = r() * Math.PI * 2;
      for (let p = 0; p < pod; p++) {
        const obj = new THREE.Group();
        if (d.key === 'manta') obj.add(new THREE.Mesh(mantaGeo, mantaMat));
        else for (const s of shapeOf(d.key, { amp: d.amp, wig: d.wig })) obj.add(new THREE.Mesh(s.geo, s.mats.length > 1 ? s.mats : s.mats[0]));
        const k = rand(d.k[0], d.k[1]) * (pod > 1 ? rand(0.85, 1.05) : 1);
        obj.scale.setScalar(k);
        obj.traverse((o) => (o.frustumCulled = false));
        group.add(obj);
        swimmers.push({
          obj,
          d,
          c: c.clone(),
          rx,
          rz: rx * rand(0.6, 1),
          base,
          y: base,
          dir,
          a: a0 - p * 0.03 * dir,
          off: new THREE.Vector3(rand(-4, 4), rand(-2, 2), rand(-4, 4)).multiplyScalar(pod > 1 ? 1 : 0),
          near: r() < d.near,
          speed: d.speed * rand(0.85, 1.15),
          prev: new THREE.Vector3(),
          roll: 0,
        });
      }
    }
  }

  // ---------- 小さな生き物：群生地のまわりの小魚・海底のエビ ----------
  // 小さな生き物は 60m の区画ごとに分けて、近くの区画だけ描く（街じゅうにいても軽く）
  const CELL = 60;
  const SMALL_VIEW = mobile ? 62 : 85;
  const cells = new Map(); // "i,j" → { x, z, meshes: [] }
  const centers = []; // 小さな生き物の輪のまん中（エサに気づく子を数える）：x, y, z, エビか(1/0), 個体ごとの 0〜1
  const orbitMesh = (key, all, opts) => {
    if (!all.length || !parts[key]) return;
    const kid = kindOf(key);
    for (const f of all) centers.push(f.x, f.y, f.z, opts.crawl ? 1 : 0, (((f.ph * 7.13) % 1) + 1) % 1, kid);
    const shapes = shapeOf(key, { ...opts, orbit: true, kind: kindOf(key) });
    const byCell = new Map();
    for (const f of all) {
      const ck = `${Math.floor(f.x / CELL)},${Math.floor(f.z / CELL)}`;
      if (!byCell.has(ck)) byCell.set(ck, []);
      byCell.get(ck).push(f);
    }
    for (const [ck, list] of byCell) {
      if (!cells.has(ck)) {
        const [ci, cj] = ck.split(',').map(Number);
        cells.set(ck, { x: (ci + 0.5) * CELL, z: (cj + 0.5) * CELL, meshes: [] });
      }
      const cell = cells.get(ck);
      for (const s of shapes) {
        const im = new THREE.InstancedMesh(s.geo, s.mats.length > 1 ? s.mats : s.mats[0], list.length);
        const orb = new Float32Array(list.length * 4);
        const m4 = new THREE.Matrix4();
        list.forEach((f, i) => {
          m4.makeScale(f.k, f.k, f.k).setPosition(f.x, f.y, f.z);
          im.setMatrixAt(i, m4);
          orb.set([f.rad / f.k, f.w, f.ph, f.bob / f.k], i * 4);
        });
        // 区画ごとに aOrbit がちがうので、形（BufferGeometry）は区画ごとに持つ。
        // 頂点（位置・法線・UV など）は同じ配列を共有する（2026-12-19：以前は区画ごとにまるごと複製していて、メモリを多く使っていた）
        const g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(s.geo.attributes)) g.setAttribute(k, a);
        g.setIndex(s.geo.index);
        for (const gr of s.geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
        g.morphAttributes = s.geo.morphAttributes;
        g.morphTargetsRelative = s.geo.morphTargetsRelative;
        g.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orb, 4));
        im.geometry = g;
        im.frustumCulled = false;
        im.visible = false;
        group.add(im);
        cell.meshes.push(im);
      }
    }
  };
  // 群生地ごとに、1〜2種類の小魚が群れる（エリアで種類を少し変える）
  const FISH_BY = {
    kanraku: ['clownfish', 'gold_surgeon', 'neon_wrasse'],
    ongaku: ['blue_tang', 'neon_wrasse'],
    roji: ['yellow_boxfish', 'clownfish'],
    life: ['gold_surgeon', 'yellow_boxfish', 'blue_tang'],
    odori: ['blue_tang', 'gold_surgeon'],
  };
  const SHRIMP = ['shrimp_red', 'shrimp_blue', 'shrimp_yellow', 'shrimp_panda'];
  const fishLists = {};
  const crawlLists = {};
  const fishMax = mobile ? 110 : 560; // 2026-12-18「小魚やエビをもっと」→ 約1.7倍 // 群生地の小魚（通りの群れは別）
  const shrimpMax = mobile ? 100 : 520; // スマホはメモリが少ないので少なめ（2026-12-19）
  let nf = 0;
  let ns = 0;
  const spots = [...reefSpots].sort(() => r() - 0.5);
  for (const sp of spots) {
    const kinds = FISH_BY[sp.genre] || FISH_BY.odori;
    const kind = kinds[Math.floor(r() * kinds.length)];
    const n = 4 + Math.floor(r() * 7);
    for (let i = 0; i < n && nf < fishMax; i++, nf++) {
      (fishLists[kind] ||= []).push({ x: sp.x + rand(-1, 1), y: sp.y + rand(0.6, 2.4), z: sp.z + rand(-1, 1), k: rand(0.3, 0.42) / (info[kind]?.L || 0.2), rad: rand(0.5, sp.r), w: (r() < 0.5 ? -1 : 1) * rand(0.35, 0.8), ph: r() * 6.28, bob: rand(0.05, 0.3) });
    }
    const m = 1 + Math.floor(r() * 5);
    for (let i = 0; i < m && ns < shrimpMax; i++, ns++) {
      const key = SHRIMP[Math.floor(r() * SHRIMP.length)];
      const x = sp.x + rand(-sp.r, sp.r);
      const z = sp.z + rand(-sp.r, sp.r);
      (crawlLists[key] ||= []).push({ x, y: TOWN.seabedY(x, z) + 0.03, z, k: rand(2.2, 2.8), rad: rand(0.2, 0.9), w: (r() < 0.5 ? -1 : 1) * rand(0.08, 0.2), ph: r() * 6.28, bob: 0 });
    }
  }
  // 街の通りの小魚の群れ：エリアごとに、道の上（建物から離れたところ）のあちこちを群れで回る
  // （群生地は街のはしに多いので、それだけだと街の中では小魚がほとんど見えなかった）
  // 1つの群れの子は、同じ向き・同じくらいの速さで、少しずつずれて回る（群れに見えるように）
  const ALL_FISH = ['clownfish', 'gold_surgeon', 'neon_wrasse', 'blue_tang', 'yellow_boxfish'];
  const GENRE_OF = { roji: 'roji', kyaba: 'kanraku', host: 'kanraku', snack: 'kanraku', dj: 'ongaku', konbini: 'life', jutaku: 'life', taxi: 'odori', highway: 'odori' };
  const schools = mobile ? 65 : 340;
  let nStreet = 0;
  for (let q = 0; q < schools; q++) {
    // 6割はエリアの中の道、4割は街じゅうのどこか（エリアの中心から外れた通り・スタート地点のまわりにも）
    let p = null;
    if (q % 5 < 3) p = TOWN.randomRoadPoint(TOWN.DISTRICTS[q % TOWN.DISTRICTS.length], r);
    else {
      for (let t = 0; t < 40 && !p; t++) {
        const x = q % 5 === 3 && t < 20 ? TOWN.START.x + rand(-70, 70) : rand(B.xMin + 20, B.xMax - 20);
        const z = q % 5 === 3 && t < 20 ? TOWN.START.z + rand(-70, 70) : rand(B.zMin + 20, B.zMax - 20);
        const dd0 = TOWN.distAt(x, z);
        if (dd0 >= 3 && dd0 < 22) p = { x, z }; // 建物のそば（＝街の中）の、ひらけたところ
      }
    }
    if (!p || TOWN.inEmbed(p.x, p.z, 2)) continue;
    const dd = TOWN.districtAt(p.x, p.z);
    const room = TOWN.distAt(p.x, p.z); // 建物までの距離
    if (room < 2.2) continue;
    const kinds = r() < 0.75 ? FISH_BY[GENRE_OF[dd.area.id]] || ALL_FISH : ALL_FISH;
    const kind = kinds[Math.floor(r() * kinds.length)];
    const L = info[kind]?.L || 0.2;
    const len = rand(0.45, 0.72); // 体長（m。sea.json の L は形より少し長めなので、見た目は 4 割ほど小さくなる）：主役より小さいが、ちゃんと見える大きさ
    const n = (mobile ? 6 : 8) + Math.floor(r() * (mobile ? 7 : 13));
    const R = Math.min(room - 1, rand(1.4, 3.8)); // 群れが回る輪の大きさ（建物にめりこまない）
    const W = (r() < 0.5 ? -1 : 1) * rand(0.45, 0.8) * (2.2 / Math.max(R, 1.2)); // 回る速さ（ラジアン/秒）
    const ph0 = r() * 6.28;
    const y0 = TOWN.seabedY(p.x, p.z) + rand(1.3, 4.8);
    for (let i = 0; i < n; i++, nStreet++) {
      const k = (len * rand(0.85, 1.15)) / L;
      (fishLists[kind] ||= []).push({ x: p.x + rand(-0.3, 0.3), y: y0 + rand(-0.5, 0.5), z: p.z + rand(-0.3, 0.3), k, rad: Math.max(0.4, R + rand(-0.5, 0.5)), w: W * rand(0.93, 1.07), ph: ph0 + rand(-0.6, 0.6), bob: rand(0.08, 0.3) });
    }
  }
  nf += nStreet;
  // 通り・広々した空き地の海底を歩くエビ（群生地は街のはしに多く、街の中ではエビがほとんど見えなかった。2026-12-16「エビとかが全然いない」）
  // 道ばた（建物の近くの、ひらけたところ）に小さな群れ、広い空き地には多めに。少し大きめ（体長 35〜45cm）にして、見つけやすく
  let nsStreet = 0;
  const shrimpAt = (x, z, n, spread) => {
    for (let i = 0; i < n; i++, nsStreet++) {
      const key = SHRIMP[Math.floor(r() * SHRIMP.length)];
      const sx = x + rand(-spread, spread);
      const sz = z + rand(-spread, spread);
      if (TOWN.distAt(sx, sz) < 1.6) continue;
      (crawlLists[key] ||= []).push({ x: sx, y: (TOWN.isInPlaza(sx, sz) ? 0.25 : TOWN.seabedY(sx, sz)) + 0.03, z: sz, k: rand(3.2, 4.1), rad: rand(0.2, 1.1), w: (r() < 0.5 ? -1 : 1) * rand(0.08, 0.22), ph: r() * 6.28, bob: 0 });
    }
  };
  const streetShrimp = mobile ? 40 : 240;
  for (let q = 0, t = 0; q < streetShrimp && t < streetShrimp * 20; t++) {
    const x = rand(B.xMin + 20, B.xMax - 20);
    const z = rand(B.zMin + 20, B.zMax - 20);
    const dd0 = TOWN.distAt(x, z);
    if (dd0 < 2.2 || dd0 > 14 || TOWN.heightAt(x, z) || TOWN.inEmbed(x, z, 2) || TOWN.isInPlaza(x, z)) continue;
    shrimpAt(x, z, 2 + Math.floor(r() * 4), 0.8);
    q++;
  }
  // 2026-12-17「広場や、いろんなエリアに」→ 各エリアの広場と中央広場（案内所）にも、エビの小さな群れ（広場の床は一段高い 0.25m）
  for (const C of [...TOWN.PLAZAS.map((P) => ({ x: P.x, z: P.z, r: P.size / 2 - 2 })), ...(TOWN.HUB.ready ? [{ x: TOWN.HUB.x, z: TOWN.HUB.z, r: TOWN.HUB.r + 4 }] : [])]) {
    for (let g = 0; g < (mobile ? 3 : 7); g++) {
      const an = r() * 6.28, s = rand(3.5, Math.max(4, C.r));
      const x = C.x + Math.cos(an) * s, z = C.z + Math.sin(an) * s;
      if (TOWN.heightAt(x, z) || TOWN.distAt(x, z) < 2 || TOWN.inEmbed(x, z, 2)) continue;
      shrimpAt(x, z, 3 + Math.floor(r() * 4), 1);
    }
  }
  const grounds = TOWN.openGrounds(8, 22);
  for (const w of mobile ? grounds.filter((_, i) => i % 3 === 0) : grounds) {
    for (let g = 0; g < (mobile ? 1 : 2); g++) shrimpAt(w.x + rand(-6, 6), w.z + rand(-6, 6), 3 + Math.floor(r() * 4), 1.2);
    const mx = w.x + rand(-4, 4);
    const mz = w.z + rand(-4, 4);
    if (r() < 0.6) (crawlLists.mantis_shrimp ||= []).push({ x: mx, y: TOWN.seabedY(mx, mz) + 0.05, z: mz, k: rand(2.2, 2.8), rad: rand(0.2, 0.6), w: rand(0.05, 0.12), ph: r() * 6.28, bob: 0 });
  }
  ns += nsStreet;
  // オウムガイ（群生地の上をゆっくり）とシャコ（岩のそば）を少し
  for (const sp of spots.slice(0, mobile ? 6 : 14)) {
    (fishLists.nautilus ||= []).push({ x: sp.x, y: sp.y + rand(1.5, 3.5), z: sp.z, k: rand(2.4, 3.0), rad: rand(1, 3), w: rand(0.08, 0.15), ph: r() * 6.28, bob: 0.3 });
    (crawlLists.mantis_shrimp ||= []).push({ x: sp.x + 1, y: sp.y + 0.05, z: sp.z, k: rand(2.0, 2.6), rad: rand(0.2, 0.6), w: rand(0.05, 0.12), ph: r() * 6.28, bob: 0 });
  }
  for (const [key, list] of Object.entries(fishLists)) orbitMesh(key, list, { amp: 0.12, wig: 8 });
  for (const [key, list] of Object.entries(crawlLists)) orbitMesh(key, list, { amp: 0.04, wig: 5, crawl: true });
  console.info(`[sealife] 大きな生き物 ${swimmers.length}、小魚 ${nf}（うち通り ${nStreet}）、エビ ${ns}`);

  // ---------- エサに寄ってくる群れ（visitors） ----------
  // エサを投げるたびに、まわり（10〜16m 先）から小魚の群れが泳いでくる。エサのまわりを回りながらつついて食べる。
  // 食べ終わっても 1〜1分半はそのあたりをのんびり泳ぎ（ダイバーが近くにいると、ついてくる）、次のエサにもまた集まる。
  // 時間がたつか、遠く（70m）へ離れると、ゆっくり泳ぎ去る。エサが床に落ちたら、エビも歩いてくる。どこに投げても（店の中でも）必ず来る
  const VIS_MAX = 60; // 種類ごとの最大数（食べたあとも残るので、多めに）
  const vgroup = new THREE.Group(); // 外・店の中どちらでも見える
  scene.add(vgroup);
  const VKINDS = ['clownfish', 'gold_surgeon', 'neon_wrasse', 'blue_tang', 'yellow_boxfish', ...SHRIMP];
  const vmesh = {};
  for (const key of VKINDS) {
    if (!parts[key]) continue;
    const crawl = key.startsWith('shrimp');
    const shapes = shapeOf(key, { amp: crawl ? 0.04 : 0.14, wig: crawl ? 6 : 11, inst: true });
    vmesh[key] = shapes.map((sh) => {
      const im = new THREE.InstancedMesh(sh.geo, sh.mats.length > 1 ? sh.mats : sh.mats[0], VIS_MAX);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      vgroup.add(im);
      return im;
    });
  }
  const visitors = [];
  const vm4 = new THREE.Matrix4();
  const vq = new THREE.Quaternion();
  const ve = new THREE.Euler(0, 0, 0, 'YZX');
  const vv = new THREE.Vector3();
  const vs = new THREE.Vector3();
  // food：{ mesh(位置), amount, eaten, floorY }。kind：とくに集まる種類（attracts）。free(x, y, z)：泳げる場所か
  // at：出てくる場所の基準（投げたエサが飛んでいく先）
  function callVisitors(food, attracts, n, free, at = null) {
    const p = at || food.mesh.position;
    const shrimpFood = attracts === 'shrimp';
    const fishKinds = ALL_FISH.filter((k) => vmesh[k]);
    // さっきのエサのあとも近くに残っていた子は、また集まってくる（その分、新しく呼ぶ数は減らす）
    let fishBack = 0;
    let shrimpBack = 0;
    for (const v of visitors) {
      if (v.state !== 'linger' && v.state !== 'buddy') continue; // 一緒に泳いでいる子も、また食べにくる
      if (Math.hypot(v.pos.x - p.x, v.pos.z - p.z) > (v.crawl ? 12 : 30)) continue;
      if (v.crawl && !shrimpFood && shrimpBack >= 3) continue;
      v.food = food;
      v.state = 'come';
      if (v.crawl) shrimpBack++;
      else fishBack++;
    }
    n = Math.max(shrimpFood ? 0 : 3, n - fishBack);
    for (let i = 0; i < n; i++) {
      // 6 割は誘引対象の種類、残りはいろいろ（エビのエサなら、小魚はいろいろ・エビは別に）
      const key = !shrimpFood && vmesh[attracts] && r() < 0.6 ? attracts : fishKinds[Math.floor(r() * fishKinds.length)];
      spawnVisitor(food, key, false, free, p);
    }
    const ns = Math.max(0, (shrimpFood ? 8 + Math.floor(r() * 5) : 2 + Math.floor(r() * 3)) - shrimpBack);
    for (let i = 0; i < ns; i++) spawnVisitor(food, SHRIMP[Math.floor(r() * SHRIMP.length)], true, free, p);
  }
  function spawnVisitor(food, key, crawl, free, p) {
    if (!vmesh[key] || visitors.filter((v) => v.key === key).length >= VIS_MAX) return;
    let x = p.x;
    let y = p.y;
    let z = p.z;
    for (let t = 0; t < 8; t++) {
      const a = r() * Math.PI * 2;
      const d = crawl ? rand(3, 6) : rand(9, 15);
      x = p.x + Math.cos(a) * d;
      z = p.z + Math.sin(a) * d;
      y = crawl ? (food.floorY ?? p.y) : p.y + rand(-1, 2.5);
      if (!free || free(x, y, z)) break;
    }
    const L = info[key]?.L || 0.2;
    visitors.push({
      key, crawl, food,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      k: crawl ? rand(2.2, 2.8) : rand(0.42, 0.66) / L, // エビは街のエビと同じ大きさ、小魚は体長 42〜66cm（通りの群れと同じくらい）
      ph: r() * 6.28,
      rad: crawl ? rand(0.18, 0.4) : rand(0.35, 0.85),
      dir: r() < 0.5 ? -1 : 1,
      hy: rand(-0.35, 0.45),
      delay: r() * (crawl ? 2.5 : 1.2), // ばらばらに出てくる
      state: 'come',
      fade: 0, // 0 → 1：出てくる、消えるときは 1 → 0
      eating: false,
    });
  }
  function updateVisitors(t, dt, cam, follow) {
    const counts = {};
    for (let i = visitors.length - 1; i >= 0; i--) {
      const v = visitors[i];
      const f = v.food;
      if (v.delay > 0) {
        v.delay -= dt;
        continue;
      }
      const gone = f.eaten || f.removed;
      if (gone && v.state === 'eat' && !v.crawl && BUDDY.active && v.pos.distanceTo(BUDDY.pos) < BUDDY_CALL) {
        // 食べた小魚は、なついてダイバーのとなりを泳ぐ（buddy.js）。しばらくすると、そのあたりでのんびりしてから帰る
        v.state = 'buddy';
        v.buddyT = rand(BUDDY_TIME[0], BUDDY_TIME[1]);
        v.seat = newSeat(r);
        resetChase(v);
        v.eating = false;
        if (f.buddyNoted !== true) {
          f.buddyNoted = true;
          notify('fish');
        }
      } else if (gone && (v.state === 'come' || v.state === 'eat')) {
        // 食べ終わった：すぐにはいなくならず、そのあたりをのんびり泳ぐ（近くにいると、ついてくる）
        v.state = 'linger';
        v.lingerT = rand(55, 95);
        v.home = f.mesh.position.clone();
        if (v.crawl) v.home.y = f.floorY ?? v.home.y;
        v.lr = v.crawl ? rand(0.6, 1.8) : rand(1.4, 3.6);
        v.eating = false;
      }
      if (v.state === 'linger') {
        v.lingerT -= dt;
        const far = cam ? Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z) : 0;
        if (v.lingerT <= 0 || far > 70) {
          v.state = 'leave';
          v.leaveT = 0;
          vv.copy(v.pos).sub(v.home).setY(0);
          if (vv.lengthSq() < 1e-4) vv.set(1, 0, 0);
          v.away = vv.normalize().clone();
        }
      }
      const fp = f.mesh.position;
      let tx;
      let ty;
      let tz;
      let spd;
      if (v.state === 'buddy') {
        v.buddyT -= dt;
        if (v.buddyT <= 0 || !BUDDY.active || lostBuddy(v, v.pos.distanceTo(BUDDY.pos), dt)) {
          v.state = 'linger';
          v.lingerT = rand(12, 25);
          v.home = v.pos.clone();
          v.lr = rand(1.4, 3.6);
        }
      }
      if (v.state === 'buddy') {
        v.fade = Math.min(1, v.fade + dt / 0.8);
        seatPos(vs, v.seat, t);
        if (TOWN.heightAt(vs.x, vs.z) > vs.y - 0.5) vs.lerp(BUDDY.pos, 0.8); // 席が建物の中なら、ダイバーのそばへ
        tx = vs.x;
        ty = vs.y;
        tz = vs.z;
        spd = catchUp(v.pos.distanceTo(vs), v.caught ? 10 : 13);
      } else if (v.state === 'leave') {
        v.leaveT += dt;
        tx = v.pos.x + v.away.x * 6;
        tz = v.pos.z + v.away.z * 6;
        ty = v.pos.y + (v.crawl ? 0 : 0.6);
        spd = v.crawl ? 0.6 : 3;
        v.fade = Math.max(0, v.fade - dt / 3);
        if (v.leaveT > 3.2) {
          visitors.splice(i, 1);
          continue;
        }
      } else if (v.state === 'linger') {
        v.fade = Math.min(1, v.fade + dt / 0.8);
        // そのあたりをのんびり回る。ダイバーが近く（14m）にいると、まん中が少しずつダイバーのほうへ（ついてくる）
        if (follow && !v.crawl) {
          const cam = follow;
          const dc = Math.hypot(cam.x - v.home.x, cam.z - v.home.z);
          if (dc < 16 && dc > 4.5) { // 近づきすぎない（ダイバーから 4.5m くらいのところで回る：カメラの前をふさがないように）
            const k = Math.min(1, dt * 0.35);
            v.home.x += (cam.x - v.home.x) * k * 0.6;
            v.home.z += (cam.z - v.home.z) * k * 0.6;
            v.home.y += (Math.max(cam.y - 0.6, v.home.y - 3) - v.home.y) * k * 0.4;
          }
        }
        const a = t * (v.crawl ? 0.25 : 0.55) * v.dir + v.ph;
        tx = v.home.x + Math.cos(a) * v.lr;
        tz = v.home.z + Math.sin(a) * v.lr;
        ty = v.crawl ? v.home.y + 0.02 : v.home.y + v.hy * 1.6 + Math.sin(t * 0.8 + v.ph) * 0.3;
        spd = v.crawl ? 0.35 : 1.1;
      } else {
        v.fade = Math.min(1, v.fade + dt / 0.8);
        // エサのまわりを小さく回りながら、ときどきつつく（輪が小さくなる）
        const a = t * (v.crawl ? 0.6 : 1.7) * v.dir + v.ph;
        const rr = v.rad * (0.75 + 0.35 * Math.sin(t * 2.7 + v.ph * 3));
        const by = v.crawl ? f.floorY ?? fp.y : fp.y;
        tx = fp.x + Math.cos(a) * rr;
        tz = fp.z + Math.sin(a) * rr;
        ty = v.crawl ? by + 0.02 : by + v.hy + Math.sin(t * 1.9 + v.ph) * 0.1;
        const d = Math.hypot(tx - v.pos.x, ty - v.pos.y, tz - v.pos.z);
        spd = v.state === 'come' ? (v.crawl ? 0.8 : 3.2) : v.crawl ? 0.5 : 1.6;
        if (v.state === 'come' && d < 0.6) v.state = 'eat';
        v.eating = v.state === 'eat' && (!v.crawl || f.landed);
      }
      vv.set(tx - v.pos.x, ty - v.pos.y, tz - v.pos.z);
      const dl = vv.length();
      if (dl > 1e-4) vv.multiplyScalar(Math.min(spd, dl / Math.max(dt, 1e-3)) / dl);
      v.vel.lerp(vv, 1 - Math.exp(-dt * (v.state === 'eat' ? 6 : 3)));
      v.pos.addScaledVector(v.vel, dt);
      // 向き：進む向きへ（頭は +x）
      const vh = Math.hypot(v.vel.x, v.vel.z);
      if (vh > 0.02) v.yaw = Math.atan2(-v.vel.z, v.vel.x);
      ve.set(0, v.yaw || 0, THREE.MathUtils.clamp(Math.atan2(v.vel.y, vh + 1e-3), -0.5, 0.5));
      vq.setFromEuler(ve);
      const k = v.k * Math.max(0.001, v.fade);
      vm4.compose(v.pos, vq, vs.setScalar(k));
      const c = (counts[v.key] = (counts[v.key] || 0));
      for (const im of vmesh[v.key]) im.setMatrixAt(c, vm4);
      counts[v.key] = c + 1;
    }
    for (const key in vmesh) {
      const n = counts[key] || 0;
      for (const im of vmesh[key]) {
        im.count = n;
        if (n) im.instanceMatrix.needsUpdate = true;
      }
    }
  }

  // ---------- 毎フレーム ----------
  const ahead = new THREE.Vector3();
  const topNear = (x, z) => {
    let h = 0;
    for (const [dx, dz] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) h = Math.max(h, TOWN.heightAt(x + dx, z + dz));
    return h;
  };
  return {
    group,
    swimmers,
    // エサの近くの小さな生き物（気づく距離の中）：[{ d 距離, crawl エビか, h 個体ごとの 0〜1 }]
    eatersNear(p, attracts) {
      const tk = kindOf(attracts || '');
      const out = [];
      for (let i = 0; i < centers.length; i += 6) {
        const crawl = centers[i + 3] > 0.5;
        const dx = centers[i] - p.x;
        const dz = centers[i + 2] - p.z;
        const dy = crawl ? 0 : centers[i + 1] - p.y;
        const d = Math.hypot(dx, dy, dz);
        const reach = centers[i + 5] === tk ? (crawl ? FOOD_R.crawl : FOOD_R.fish) : FOOD_R.other;
        if (d < reach) out.push({ d, crawl, h: centers[i + 4] });
      }
      return out;
    },
    // いまあるエサ（新しい順に FOOD_MAX 個まで）：[{ pos, presence 0〜1, age 秒, floorY, attracts 誘引対象 }]
    setFoods(list) {
      for (let i = 0; i < FOOD_MAX; i++) {
        const f = list[i];
        if (f) {
          FOOD_U.pos.value[i].set(f.pos.x, f.pos.y, f.pos.z, f.presence);
          FOOD_U.inf.value[i].set(f.age, f.floorY, kindOf(f.attracts || ''), 0);
        } else FOOD_U.pos.value[i].w = 0;
      }
    },
    // エサに群れを呼ぶ（main.js の dropFood から）
    callVisitors,
    // 道中のできごと（encounters.js）：大きな生き物を1ぴき、from → to へまっすぐ泳がせる（頭の上をかすめる）。
    // 通り道の高いビルはよける（高さを上げる）。泳ぎ終わったら、そこからいつもの輪にもどる。使った子を返す（いなければ null）
    flyover(key, from, to, speed, near = null) {
      const cands = swimmers.filter((s) => s.d.key === key && !s.ev && !(s.d.pod > 1));
      if (!cands.length) return null;
      const s = cands.reduce((a, b) => (a.obj.position.distanceToSquared(from) < b.obj.position.distanceToSquared(from) ? a : b));
      let top = 0;
      // 通り道の真下の建物だけを見る（道ぞいのビルまで見ると、高く上がりすぎて小さくしか見えない）
      for (let k = 0; k <= 40; k++) {
        const x = from.x + (to.x - from.x) * (k / 40);
        const z = from.z + (to.z - from.z) * (k / 40);
        if (near && Math.hypot(x - near.x, z - near.z) > 22) continue; // 見せ場（自分の近く）だけ低く通す
        top = Math.max(top, TOWN.heightAt(x, z));
      }
      const lift = Math.max(0, top + 2 + s.obj.scale.x - Math.min(from.y, to.y));
      s.ev = { p0: from.clone().setY(from.y + lift), p1: to.clone().setY(to.y + lift), t: 0, dur: from.distanceTo(to) / speed };
      s.prev.set(NaN, 0, 0);
      return s;
    },
    // エサを食べている群れの数
    visitorsEating(food) {
      let n = 0;
      for (const v of visitors) if (v.food === food && v.eating) n++;
      return n;
    },
    update(t, dt, cam, visible, follow = null) {
      group.visible = visible;
      time.value = t;
      updateVisitors(t, Math.min(dt, 0.05), cam, follow || cam);
      if (!visible) return;
      dt = Math.min(dt, 0.05);
      for (const c of cells.values()) {
        const on = Math.hypot(c.x - cam.x, c.z - cam.z) < SMALL_VIEW + CELL * 0.71;
        if (c.meshes[0].visible !== on) for (const m of c.meshes) m.visible = on;
      }
      for (const s of swimmers) {
        // 自分の近くを回る子：遠く（霧の向こう）へ離れたら、自分のまわりへ輪を移す（見えないところで）
        const far = Math.hypot(s.obj.position.x - cam.x, s.obj.position.z - cam.z);
        if (s.near && far > 150 && !s.ev) {
          s.c.set(cam.x + rand(-60, 60), 0, cam.z + rand(-60, 60));
          s.a = Math.atan2(cam.z - s.c.z, cam.x - s.c.x) + Math.PI + rand(-0.6, 0.6);
          s.prev.set(NaN, 0, 0);
        }
        let x;
        let z;
        let y;
        if (s.ev) {
          // 道中のできごと：まっすぐ泳ぐ（少し上下にうねる）
          const E = s.ev;
          E.t += dt;
          const u = Math.min(1, E.t / E.dur);
          x = E.p0.x + (E.p1.x - E.p0.x) * u;
          z = E.p0.z + (E.p1.z - E.p0.z) * u;
          y = E.p0.y + (E.p1.y - E.p0.y) * u + Math.sin(u * Math.PI * 2) * 0.6;
          if (u >= 1) {
            // ここから、いつもの輪へ：いまの場所が輪の上で、向きも同じになるように輪を置き直す
            const vx = E.p1.x - E.p0.x;
            const vz = E.p1.z - E.p0.z;
            const vl = Math.hypot(vx, vz) || 1;
            s.dir = 1;
            s.a = Math.atan2(-vx / vl, vz / vl);
            s.c.set(x - Math.cos(s.a) * s.rx - s.off.x, 0, z - Math.sin(s.a) * s.rz - s.off.z);
            s.y = y - s.off.y;
            s.ev = null;
          }
        } else {
          s.a += (s.dir * s.speed * dt) / ((s.rx + s.rz) / 2);
          x = s.c.x + Math.cos(s.a) * s.rx + s.off.x;
          z = s.c.z + Math.sin(s.a) * s.rz + s.off.z;
          // 高いビルの上はよけて泳ぐ（少し先の高さも見る）
          ahead.set(x + (x - s.prev.x || 0) * 8, 0, z + (z - s.prev.z || 0) * 8);
          const want = Math.min(SURFACE_LIMIT, Math.max(s.base + Math.sin(s.a * 2 + s.rx) * 3, Math.max(topNear(x, z), topNear(ahead.x, ahead.z)) + 6 + s.obj.scale.x));
          s.y += (want - s.y) * Math.min(1, dt * 0.6);
          y = s.y + s.off.y;
        }
        if (Number.isFinite(s.prev.x)) {
          const vx = x - s.prev.x;
          const vz = z - s.prev.z;
          const vy = y - s.prev.y;
          const vh = Math.hypot(vx, vz);
          if (vh > 1e-5) {
            s.obj.rotation.order = 'YZX';
            s.obj.rotation.y = Math.atan2(-vz, vx);
            s.obj.rotation.z = THREE.MathUtils.clamp(Math.atan2(vy, vh), -0.35, 0.35);
            s.roll += ((-s.dir * 0.25) - s.roll) * Math.min(1, dt);
            s.obj.rotation.x = s.d.key === 'manta' ? s.roll : s.roll * 0.4;
          }
        }
        s.obj.position.set(x, y, z);
        s.prev.set(x, y, z);
      }
    },
  };
}
