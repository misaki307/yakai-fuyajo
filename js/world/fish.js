// =============================================================
//  魚の群れ
//  小さな魚の群れが、街の通りの上を流れるように泳ぐ。
//  ・群れには見えない「先頭」がいて、道を通って街をめぐる。魚はそのまわりにまとまって、向きをそろえて泳ぐ
//  ・自分（カメラ）が近づくと、そこだけサーッと割れて逃げる
//  ・ゆっくり近づいて、しばらく群れのそばにいると、群れが自分のまわりをぐるぐる回りはじめる
//  ・路地と大通りのシーンにも、小さな群れが1つずつ
//  魚は1つの群れを1回で描く（InstancedMesh）。しっぽのくねりは描くときに計算する
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { STAGE } from './stage.js';

// 群れの種類：色・魚の大きさ・数・泳ぐ高さ・速さ
const KINDS = [
  { name: 'いわし', color: '#c8dcff', glow: 0.6, size: 0.55, n: 120, y: [2.5, 9], speed: 3.2, spread: 3.4 },
  { name: 'あおうお', color: '#3ab8ff', glow: 0.75, size: 0.6, n: 90, y: [2, 7], speed: 2.8, spread: 3.0 },
  { name: 'きいろ', color: '#ffd23a', glow: 0.7, size: 0.5, n: 80, y: [1.6, 6], speed: 2.4, spread: 2.6 },
  { name: 'ももいろ', color: '#ff6ab8', glow: 0.8, size: 0.45, n: 80, y: [2, 8], speed: 2.6, spread: 2.4 },
  { name: 'ぎんいろ', color: '#eef4ff', glow: 0.55, size: 0.75, n: 60, y: [4, 12], speed: 3.6, spread: 3.8 },
  { name: 'あかうお', color: '#ff5638', glow: 0.45, size: 1.05, n: 110, y: [4, 16], speed: 2.4, spread: 5.0 }, // 大きな赤い魚の群れ（2026-12-12）
  { name: 'しろうお', color: '#f6f2e6', glow: 0.5, size: 0.6, n: 90, y: [2, 8], speed: 2.2, spread: 2.2 },
];

// 1ぴきの形（前が +z、長さ1m）。しっぽは縦のひれ
function fishGeometry() {
  const P = {
    nose: [0, 0, 0.5],
    top: [0, 0.13, 0.06],
    bot: [0, -0.1, 0.06],
    left: [-0.06, 0, 0.06],
    right: [0.06, 0, 0.06],
    base: [0, 0, -0.28],
    tt: [0, 0.15, -0.5],
    tb: [0, -0.15, -0.5],
  };
  const tris = [
    ['nose', 'top', 'left'],
    ['nose', 'left', 'bot'],
    ['nose', 'bot', 'right'],
    ['nose', 'right', 'top'],
    ['top', 'base', 'left'],
    ['left', 'base', 'bot'],
    ['bot', 'base', 'right'],
    ['right', 'base', 'top'],
    ['base', 'tt', 'tb'],
  ];
  const pos = [];
  for (const t of tris) for (const k of t) pos.push(...P[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const time = { value: 0 };
function fishMaterial(kind) {
  const m = new THREE.MeshLambertMaterial({
    color: kind.color,
    emissive: new THREE.Color(kind.color).multiplyScalar(kind.glow), // 夜でも見えるよう、うっすら光る
    side: THREE.DoubleSide,
    flatShading: true,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // しっぽに向かうほど大きく、左右にくねる
        float tail = smoothstep(0.35, -0.5, position.z);
        transformed.x += sin(uTime * (7.0 + fract(aPhase) * 4.0) + aPhase * 6.283 - position.z * 5.0) * 0.09 * tail;`,
      );
  };
  return m;
}

// どこで泳ぐか：街ぜんぶ（道の上）か、埋めこんだシーンの中か
function makeArea(where) {
  if (where === 'city') {
    return {
      inside: () => true,
      randomPoint: () => TOWN.randomTownPoint(),
      route: (a, b) => TOWN.roadRoute(a, b),
      // 建物からの距離（m）と、離れる向き
      away(x, z, out) {
        const d = TOWN.distAt(x, z);
        const e = 0.8;
        out.x = TOWN.distAt(x + e, z) - TOWN.distAt(x - e, z);
        out.z = TOWN.distAt(x, z + e) - TOWN.distAt(x, z - e);
        return d - 0.5;
      },
      roofAt: (x, z) => TOWN.heightAt(x, z),
    };
  }
  const E = STAGE.embeds[where];
  const v = E.view;
  return {
    inside: (x, z) => v.contains(x, z, 0.5),
    randomPoint: () => v.randomPoint(E.region, 0.9),
    route: (a, b) => v.route(a, b, 0.9),
    away(x, z, out) {
      const d = v.sdAt(x, z);
      const e = 0.3;
      out.x = v.sdAt(x + e, z) - v.sdAt(x - e, z);
      out.z = v.sdAt(x, z + e) - v.sdAt(x, z - e);
      return d;
    },
    roofAt: () => 0,
  };
}

class School {
  constructor(scene, kind, where, { count, yRange, spread, start }) {
    this.kind = kind;
    this.area = makeArea(where);
    this.where = where;
    this.n = count;
    this.yRange = yRange;
    this.spread = spread;
    this.speed = kind.speed * (where === 'city' ? 1 : 0.6);
    const sizeK = where === 'city' ? 1 : 0.55; // シーンの中は実寸なので小さめ
    const geo = fishGeometry();
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) phase[i] = Math.random() * 10;
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    this.mesh = new THREE.InstancedMesh(geo, fishMaterial(kind), count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    // 先頭（見えない）。道順の点をたどる
    const p = start || this.area.randomPoint();
    this.lead = new THREE.Vector3(p.x, this.pickY(), p.z);
    this.leadVel = new THREE.Vector3();
    this.route = [];
    this.mode = 'roam'; // roam（めぐる）/ circle（自分のまわりを回る）
    this.modeT = 0;
    this.near = 0; // 自分が群れのそばに、ゆっくりいた時間
    this.orbit = Math.random() * Math.PI * 2;

    // 魚1ぴきずつ：位置・速さ・群れの中の持ち場（先頭からのずれ）
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.off = new Float32Array(count * 3);
    this.scale = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // 平たい楕円の中に散らばる（横に広く、縦は薄く）
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      this.off.set([Math.cos(a) * r * spread, (Math.random() - 0.5) * spread * 0.55, Math.sin(a) * r * spread * 1.3], i * 3);
      this.pos.set([this.lead.x + this.off[i * 3], this.lead.y + this.off[i * 3 + 1], this.lead.z + this.off[i * 3 + 2]], i * 3);
      this.scale[i] = kind.size * sizeK * (0.75 + Math.random() * 0.5);
    }
    this.mat = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v3 = new THREE.Vector3();
    this.s3 = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, 1);
    this.tmp = new THREE.Vector3();
    this.g = { x: 0, z: 0 };
    this.frame = 0;
  }

  pickY() {
    return this.yRange[0] + Math.random() * (this.yRange[1] - this.yRange[0]);
  }

  // 先頭：道をたどって街をめぐる。自分のまわりを回るときは、自分を中心に輪を描く
  _lead(dt, cam, camSpeed) {
    const L = this.lead;
    let target;
    if (this.mode === 'circle') {
      this.orbit += dt * 0.55;
      const r = 4.2;
      target = this.tmp.set(cam.x + Math.cos(this.orbit) * r, cam.y + Math.sin(this.orbit * 0.7) * 0.8, cam.z + Math.sin(this.orbit) * r);
      this.modeT -= dt;
      // 速く泳いで突っ切ると、輪がほどけてまためぐりはじめる
      if (this.modeT <= 0 || camSpeed > 3.5 || L.distanceTo(cam) > 16) {
        this.mode = 'roam';
        this.route = [];
      }
    } else {
      if (!this.route.length) {
        const goal = this.area.randomPoint();
        this.route = this.area.route(L, goal).map((q) => new THREE.Vector3(q.x, this.pickY(), q.z));
        if (!this.route.length) this.route = [new THREE.Vector3(goal.x, this.pickY(), goal.z)];
      }
      target = this.route[0];
      if (Math.hypot(target.x - L.x, target.z - L.z) < 2.5) this.route.shift();
    }
    const want = this.v3.copy(target).sub(L);
    const d = want.length();
    if (d > 0.01) want.multiplyScalar(Math.min(this.speed, d * 1.5) / d);
    this.leadVel.lerp(want, 1 - Math.exp(-dt * 0.9));
    L.addScaledVector(this.leadVel, dt);
    // 屋根の下（街の道）からはみ出さない高さ
    const gy = TOWN.seabedY(L.x, L.z); // 海底の丘の上も泳ぐ
    L.y = THREE.MathUtils.clamp(L.y, gy + 1.2, Math.max(this.yRange[1] + 2, gy + 4));
  }

  update(dt, t, cam, camVel) {
    const camSpeed = Math.hypot(camVel.x, camVel.z);
    const distCam = this.lead.distanceTo(cam);
    this._lead(dt, cam, camSpeed);
    // 遠くの群れは描かない（霧の向こう）。魚は先頭の持ち場にそのまま置いておく
    const far = distCam > 85;
    this.mesh.visible = !far;
    if (far) {
      this.near = 0;
      return;
    }
    // ゆっくり近づいて、しばらくそばにいると、自分のまわりを回りはじめる
    if (this.mode === 'roam') {
      if (distCam < 9 && camSpeed < 1.6) this.near += dt;
      else this.near = Math.max(0, this.near - dt * 0.5);
      if (this.near > 2.5) {
        this.mode = 'circle';
        this.modeT = 20 + Math.random() * 10;
        this.orbit = Math.atan2(this.lead.z - cam.z, this.lead.x - cam.x);
        this.near = 0;
      }
    }
    this.frame++;
    const { pos, vel, off, n } = this;
    const L = this.lead;
    const lv = this.leadVel;
    const fleeR = 2.6 + Math.min(3, camSpeed * 0.8); // 速く泳ぐほど、遠くから逃げる
    const wallEvery = this.frame % 3; // 建物よけは3回に1回（軽くするため）
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let px = pos[k];
      let py = pos[k + 1];
      let pz = pos[k + 2];
      // 持ち場（先頭＋ずれ）へ引っぱられる。ずれは少しずつゆらぐ
      const ox = off[k] + Math.sin(t * 0.7 + i) * 0.4;
      const oy = off[k + 1] + Math.sin(t * 0.9 + i * 1.7) * 0.25;
      const oz = off[k + 2] + Math.cos(t * 0.6 + i * 0.5) * 0.4;
      let ax = (L.x + ox - px) * 1.2 + (lv.x - vel[k]) * 0.8;
      let ay = (L.y + oy - py) * 1.2 + (lv.y - vel[k + 1]) * 0.8;
      let az = (L.z + oz - pz) * 1.2 + (lv.z - vel[k + 2]) * 0.8;
      // となりの魚とぶつからない
      const j = ((i + 1 + (this.frame % 5)) % n) * 3;
      const sx = px - pos[j];
      const sy = py - pos[j + 1];
      const sz = pz - pos[j + 2];
      const sd = sx * sx + sy * sy + sz * sz;
      if (sd < 0.25 && sd > 1e-6) {
        const f = (0.25 - sd) * 12;
        ax += sx * f;
        ay += sy * f;
        az += sz * f;
      }
      // 自分が近づくと、サーッと逃げる
      const cx = px - cam.x;
      const cy = py - cam.y;
      const cz = pz - cam.z;
      const cd = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (cd < fleeR && cd > 1e-3) {
        const f = ((fleeR - cd) / fleeR) * 16;
        ax += (cx / cd) * f;
        ay += (cy / cd) * f * 0.6;
        az += (cz / cd) * f;
      }
      // 建物の壁をよける（3回に1回だけ測る）
      if (i % 3 === wallEvery && py < this.area.roofAt(px, pz) + 1) {
        const d = this.area.away(px, pz, this.g);
        if (d < 1.2) {
          const gl = Math.hypot(this.g.x, this.g.z) || 1;
          const f = (1.2 - d) * 20;
          ax += (this.g.x / gl) * f;
          az += (this.g.z / gl) * f;
        }
      }
      vel[k] += ax * dt;
      vel[k + 1] += ay * dt;
      vel[k + 2] += az * dt;
      // 速すぎないように
      const vmax = this.speed * 2.6;
      const vl = Math.hypot(vel[k], vel[k + 1], vel[k + 2]);
      if (vl > vmax) {
        vel[k] *= vmax / vl;
        vel[k + 1] *= vmax / vl;
        vel[k + 2] *= vmax / vl;
      }
      px += vel[k] * dt;
      py = Math.max(0.4, py + vel[k + 1] * dt);
      pz += vel[k + 2] * dt;
      pos[k] = px;
      pos[k + 1] = py;
      pos[k + 2] = pz;
      // 進む向きを向く（上下は少しだけ）
      this.v3.set(vel[k], vel[k + 1] * 0.5, vel[k + 2]);
      if (this.v3.lengthSq() > 1e-4) this.q.setFromUnitVectors(this.fwd, this.v3.normalize());
      const s = this.scale[i];
      this.mat.compose(this.tmp.set(px, py, pz), this.q, this.s3.set(s, s, s));
      this.mesh.setMatrixAt(i, this.mat);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// 群れを並べる。mobile のときは数を減らす
export function buildFish(scene, { mobile = false } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const k = mobile ? 0.5 : 1;
  const schools = [];
  // 街の通り：いろいろな群れを、街のあちこちから
  const cityKinds = mobile ? [0, 1, 2, 3, 4, 5, 5, 6, 1, 5] : [0, 1, 2, 3, 4, 5, 6, 0, 1, 5, 3, 5, 6, 1, 2, 5, 4, 5, 6, 1]; // どの通りにも群れがいるくらい
  cityKinds.forEach((ki) => {
    const kind = KINDS[ki];
    schools.push(new School(group, kind, 'city', { count: Math.round(kind.n * k), yRange: kind.y, spread: kind.spread }));
  });
  // 路地：細いので、小さな群れを低めに
  if (STAGE.embeds.alley) schools.push(new School(group, KINDS[3], 'alley', { count: Math.round(40 * k), yRange: [1.3, 3.2], spread: 1.1 }));
  // 大通り：駅前の広い通りに、青い群れ
  if (STAGE.embeds.taxi) schools.push(new School(group, KINDS[1], 'taxi', { count: Math.round(70 * k), yRange: [1.5, 5], spread: 2.2 }));

  return {
    group,
    schools,
    update(dt, t, cam, camVel) {
      time.value = t;
      if (!group.visible) return;
      for (const s of schools) s.update(Math.min(dt, 0.05), t, cam, camVel);
    },
  };
}
