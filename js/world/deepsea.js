// =============================================================
//  街のまわりの海の生き物（観察はできない、ながめるだけの生き物）
//  ・大きな魚影：クジラ・マンタ・サメの大きな影が、街のはるか上をゆっくり回る。地面にも影が流れる
//  ・クラゲ：前は手作りの光るクラゲを出していたが、いまは出さない（クラゲは jellyfish.js）
//  ・カニ：海底（道の上）の小さなカニが横歩き。近づくと逃げて、もっと近づくと砂にもぐる
//  どれも外だけ（店の中では出ない）。たくさん出すものは1回で描く（InstancedMesh）
// =============================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TOWN from './town.js';
import { embedAt } from './stage.js';
import { rng } from './textures.js';

const time = { value: 0 };
const r = rng(4242);

// =============================================================
//  大きな魚影
// =============================================================
// 体の形（前が +z、長さ 1）。tri：三角形のひれを足す
function ellipsoid(rx, ry, rz, z = 0) {
  const g = new THREE.SphereGeometry(1, 14, 8);
  g.scale(rx, ry, rz);
  g.translate(0, 0, z);
  return g.toNonIndexed();
}
function fin(points) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(points.length * 3).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
function strip(g) {
  // mergeGeometries のために、位置と法線だけにそろえる
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return g;
}
const SHAPES = {
  // クジラ：長い体、大きな尾びれ、長い胸びれ
  whale: () =>
    mergeGeometries(
      [
        ellipsoid(0.11, 0.1, 0.5, 0.02),
        fin([[0, 0, -0.45], [-0.17, 0, -0.62], [0, 0, -0.52], [0, 0, -0.45], [0, 0, -0.52], [0.17, 0, -0.62]]),
        fin([[-0.08, -0.03, 0.15], [-0.3, -0.08, -0.05], [-0.08, -0.03, 0.05], [0.08, -0.03, 0.15], [0.08, -0.03, 0.05], [0.3, -0.08, -0.05]]),
      ].map(strip),
    ),
  // マンタ：ひし形の大きな翼と、細いしっぽ
  manta: () =>
    mergeGeometries(
      [
        ellipsoid(0.12, 0.05, 0.28, 0.05),
        fin([[0, 0, 0.3], [-0.55, 0, -0.05], [0, 0, -0.2], [0, 0, 0.3], [0, 0, -0.2], [0.55, 0, -0.05]]),
        fin([[0, 0, -0.2], [-0.01, 0, -0.7], [0.01, 0, -0.7]]),
      ].map(strip),
    ),
  // サメ：細長い体、背びれ、三日月の尾びれ
  shark: () =>
    mergeGeometries(
      [
        ellipsoid(0.08, 0.09, 0.48),
        fin([[0, 0.06, 0.05], [0, 0.2, -0.08], [0, 0.06, -0.12]]),
        fin([[0, 0, -0.42], [0, 0.17, -0.6], [0, 0, -0.5], [0, 0, -0.42], [0, 0, -0.5], [0, -0.12, -0.58]]),
        fin([[-0.06, -0.04, 0.12], [-0.22, -0.1, -0.02], [-0.06, -0.04, 0.0], [0.06, -0.04, 0.12], [0.06, -0.04, 0.0], [0.22, -0.1, -0.02]]),
      ].map(strip),
    ),
};

// 影の色：まわりの水より暗い体に、上からの光でふちだけ青く光る。遠いほど水に溶ける
function shadowMaterial(kind) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: time, uKind: { value: kind === 'manta' ? 1 : 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uKind;
      varying float vRim; varying float vDist; varying float vUp;
      void main(){
        vec3 p = position;
        if (uKind > 0.5) {
          // マンタ：翼をゆっくり羽ばたく
          p.y += sin(uTime * 1.1) * abs(p.x) * abs(p.x) * 0.9;
        } else {
          // クジラ・サメ：体を上下（サメは左右）にくねらせる
          float w = sin(uTime * 0.9 - p.z * 6.0) * 0.04 * smoothstep(0.1, -0.6, p.z);
          p.y += w;
        }
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vec3 v = normalize(cameraPosition - wp.xyz);
        vRim = 1.0 - abs(dot(n, v));
        vUp = n.y;
        vDist = distance(cameraPosition, wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vRim; varying float vDist; varying float vUp;
      void main(){
        vec3 dark = vec3(0.01, 0.02, 0.05);
        vec3 rim = vec3(0.25, 0.55, 0.85);
        vec3 c = dark + rim * pow(vRim, 3.0) * (0.5 + 0.5 * max(vUp, 0.0));
        float a = (1.0 - smoothstep(90.0, 230.0, vDist)) * 0.9 * uFade;
        gl_FragColor = vec4(c, a);
      }
    `,
  });
}

// 地面に落ちる影（ぼかした楕円）
function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

function buildGiants(group) {
  const blob = blobTexture();
  // kind：形、len：長さ（m）、loop：回る輪（まん中・半径）、y：高さ、speed：m/秒
  const defs = [
    { kind: 'whale', len: 34, loop: { x: 0, z: 0, rx: 230, rz: 190 }, y: 52, speed: 5.5, phase: 0 },
    { kind: 'manta', len: 22, loop: { x: 60, z: -40, rx: 150, rz: 120 }, y: 38, speed: 6.5, phase: 2.1 },
    { kind: 'shark', len: 16, loop: { x: -80, z: 60, rx: 120, rz: 160 }, y: 30, speed: 8, phase: 4.2 },
    { kind: 'whale', len: 26, loop: { x: 0, z: 0, rx: 70, rz: 55 }, y: 36, speed: 4, phase: 1, follow: true }, // 自分の近くを回る
  ];
  return defs.map((d) => {
    const mesh = new THREE.Mesh(SHAPES[d.kind](), shadowMaterial(d.kind));
    mesh.scale.setScalar(d.len);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    group.add(mesh);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.55, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(d.kind === 'manta' ? d.len * 1.1 : d.len * 0.35, d.len * (d.kind === 'manta' ? 0.8 : 1.0), 1);
    group.add(shadow);
    return { ...d, mesh, shadow, a: d.phase, center: new THREE.Vector3(d.loop.x, 0, d.loop.z) };
  });
}

// =============================================================
//  クラゲ
// =============================================================
function jellyGeometry() {
  const bell = new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  const parts = [bell];
  // 触手：細い帯を8本、かさのふちから下へ
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const t = new THREE.PlaneGeometry(0.04, 1.6, 1, 6).toNonIndexed();
    t.translate(0, -0.8, 0);
    t.rotateY(a);
    t.translate(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35);
    parts.push(t);
  }
  // 口のまわりの太い腕を4本
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    const t = new THREE.PlaneGeometry(0.12, 0.9, 1, 4).toNonIndexed();
    t.translate(0, -0.45, 0);
    t.rotateY(a);
    t.translate(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
    parts.push(t);
  }
  return mergeGeometries(parts.map(strip));
}

function buildJellies(group, n) {
  const geo = jellyGeometry();
  const phase = new Float32Array(n);
  for (let i = 0; i < n; i++) phase[i] = r() * 10;
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      varying float vRim; varying float vDist; varying float vY; varying vec3 vCol;
      void main(){
        vec3 p = position;
        // かさがふくらんだり縮んだりして進む
        float pulse = sin(uTime * 1.6 + aPhase * 6.0);
        if (p.y >= 0.0) { p.xz *= 1.0 + pulse * 0.12 * (1.0 - p.y * 1.5); p.y *= 1.0 - pulse * 0.1; }
        else { p.x += sin(uTime * 1.3 + aPhase * 3.0 + p.y * 2.5) * 0.08 * -p.y; p.z += cos(uTime * 1.1 + aPhase * 5.0 + p.y * 2.0) * 0.08 * -p.y; p.y *= 1.0 + pulse * 0.06; }
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vec3 v = normalize(cameraPosition - wp.xyz);
        vRim = 1.0 - abs(dot(n, v));
        vY = position.y;
        vDist = distance(cameraPosition, wp.xyz);
        vCol = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vRim; varying float vDist; varying float vY; varying vec3 vCol;
      void main(){
        float fade = 1.0 - smoothstep(25.0, 70.0, vDist);
        float a = vY >= 0.0 ? (0.08 + pow(vRim, 2.0) * 0.55) : 0.18 * (1.0 + vY * 0.5);
        gl_FragColor = vec4(vCol * a * fade, 1.0);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const cols = ['#ff7ad8', '#7ad8ff', '#b08aff', '#9dffe0', '#ffd27a'].map((c) => new THREE.Color(c));
  const list = [];
  for (let i = 0; i < n; i++) {
    mesh.setColorAt(i, cols[i % cols.length]);
    list.push({
      x: (r() - 0.5) * 120,
      y: 4 + r() * 26,
      z: (r() - 0.5) * 120,
      s: 0.6 + r() * r() * 2.6, // たまに大きいのがいる
      ph: phase[i],
      dx: (r() - 0.5) * 0.25,
      dz: (r() - 0.5) * 0.25,
      tilt: (r() - 0.5) * 0.4,
    });
  }
  group.add(mesh);
  return { mesh, list };
}

// =============================================================
//  カニ
// =============================================================
function crabGeometry() {
  const body = new THREE.SphereGeometry(0.5, 8, 4);
  body.scale(0.32, 0.12, 0.22);
  body.translate(0, 0.08, 0);
  const parts = [body.toNonIndexed()];
  // ハサミ（前の左右）と、目
  for (const s of [-1, 1]) {
    const claw = new THREE.BoxGeometry(0.07, 0.05, 0.08);
    claw.translate(s * 0.1, 0.08, 0.15);
    parts.push(claw.toNonIndexed());
    const eye = new THREE.BoxGeometry(0.02, 0.06, 0.02);
    eye.translate(s * 0.04, 0.16, 0.08);
    parts.push(eye.toNonIndexed());
    // 足：左右に3本ずつ
    for (let k = 0; k < 3; k++) {
      const leg = new THREE.BoxGeometry(0.12, 0.015, 0.015);
      leg.rotateZ(s * -0.5);
      leg.translate(s * 0.2, 0.04, -0.05 + k * 0.06);
      parts.push(leg.toNonIndexed());
    }
  }
  return mergeGeometries(parts.map(strip));
}

// 外の、カニが歩ける地面か。歩けるなら床の高さ、だめなら null
function groundAt(x, z) {
  const E = embedAt(x, z, 0.5);
  if (E) return E.view.sdAt(x, z) > 0.15 ? E.view.floorAt(x, z) : null;
  if (TOWN.heightAt(x, z) > 0 || TOWN.distAt(x, z) < 0.9) return null;
  return TOWN.isInPlaza(x, z) ? 0.25 : TOWN.seabedY(x, z);
}

function buildCrabs(group, n) {
  const mesh = new THREE.InstancedMesh(crabGeometry(), new THREE.MeshLambertMaterial({ flatShading: true, emissive: '#3a1008' }), n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const cols = ['#e2483a', '#ff8a3a', '#c83a6a', '#ffb070', '#8a4ad8'].map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i++) mesh.setColorAt(i, cols[i % cols.length]);
  group.add(mesh);
  const list = [];
  for (let i = 0; i < n; i++) list.push({ x: 0, y: -99, z: 0, yaw: 0, dir: 1, speed: 0, walkT: 0, s: 0.7 + r() * 0.9, hide: 0, alive: false });
  return { mesh, list };
}

// =============================================================
export function buildDeepSea(scene, { mobile = false } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  // 大きな魚影は、本物の大きさの生き物（sealife.js のジンベエザメ・サメ・マンタ）に置きかえたので出さない
  const giants = [];
  void buildGiants;
  // 前からいた小さな光るクラゲは出さない（2026-12。クラゲは jellyfish.js の Blender の6種類だけ）
  const jellies = { list: [], mesh: null };
  void buildJellies;
  const crabs = buildCrabs(group, mobile ? 50 : 110); // 小さな生き物は sealife.js のエビ・小魚と分けあう（多すぎないように）
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const BOX = 120; // クラゲを置き直す四角の一辺（自分のまわり）
  const wrap = (o, c) => c + ((((o - c) % BOX) + BOX * 1.5) % BOX) - BOX / 2;

  // カニを、自分のまわりの歩ける地面に置く
  function spawnCrab(c, cam, near) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = (near ? 6 : 12) + Math.random() * 24;
      const x = cam.x + Math.cos(a) * d;
      const z = cam.z + Math.sin(a) * d;
      const y = groundAt(x, z);
      if (y == null) continue;
      Object.assign(c, { x, y, z, yaw: Math.random() * Math.PI * 2, dir: Math.random() < 0.5 ? -1 : 1, speed: 0, walkT: Math.random() * 3, hide: 0, alive: true });
      return;
    }
    c.alive = false;
  }

  return {
    group,
    update(t, dt, cam) {
      time.value = t;
      if (!group.visible) return;
      dt = Math.min(dt, 0.05);

      // ---------- 大きな魚影：大きな輪を回る ----------
      for (const g of giants) {
        if (g.follow) {
          // 自分のまわりを回る：輪のまん中が、自分のほうへゆっくり寄ってくる（遠く離れたら、すぐ近くへ）
          if (Math.hypot(g.center.x - cam.x, g.center.z - cam.z) > 140) g.center.set(cam.x, 0, cam.z);
          g.center.lerp(v.set(cam.x, 0, cam.z), 1 - Math.exp(-dt * 0.08));
        }
        const { rx, rz } = g.loop;
        g.a += (dt * g.speed) / ((rx + rz) / 2);
        const x = g.center.x + Math.cos(g.a) * rx;
        const z = g.center.z + Math.sin(g.a) * rz;
        const y = g.y + Math.sin(g.a * 3) * 4;
        // 進む向き（接線）
        const tx = -Math.sin(g.a) * rx;
        const tz = Math.cos(g.a) * rz;
        g.mesh.position.set(x, y, z);
        g.mesh.rotation.set(Math.cos(g.a * 3) * 0.08, Math.atan2(tx, tz), g.kind === 'manta' ? Math.sin(t * 0.3) * 0.15 : 0);
        g.shadow.position.set(x, 0.12, z);
        g.shadow.rotation.z = -Math.atan2(tx, tz);
        const dist = Math.hypot(x - cam.x, z - cam.z);
        g.shadow.material.opacity = 0.5 * (1 - THREE.MathUtils.smoothstep(dist, 40, 110));
      }

      // ---------- クラゲ：ふわふわ上って、ゆっくり流れる ----------
      const J = jellies;
      for (let i = 0; i < J.list.length; i++) {
        const j = J.list[i];
        const pulse = Math.max(0, Math.sin(t * 1.6 + j.ph * 6));
        j.y += (0.12 + pulse * 0.35) * dt - 0.08 * dt;
        j.x += j.dx * dt;
        j.z += j.dz * dt;
        if (j.y > 34) j.y = 3;
        const x = wrap(j.x, cam.x);
        const z = wrap(j.z, cam.z);
        e.set(j.tilt + Math.sin(t * 0.3 + j.ph) * 0.15, j.ph, Math.cos(t * 0.27 + j.ph) * 0.15);
        q.setFromEuler(e);
        m4.compose(v.set(x, j.y, z), q, sc.setScalar(j.s));
        J.mesh.setMatrixAt(i, m4);
      }
      if (J.mesh) J.mesh.instanceMatrix.needsUpdate = true;

      // ---------- カニ：横歩き・ひと休み・逃げる・もぐる ----------
      const C = crabs;
      for (let i = 0; i < C.list.length; i++) {
        const c = C.list[i];
        const dCam = c.alive ? Math.hypot(c.x - cam.x, c.z - cam.z) : 999;
        if (!c.alive || dCam > 40) {
          if (Math.random() < 0.05) spawnCrab(c, cam, !c.alive && t < 2);
        } else {
          const close = cam.y - c.y < 3.5;
          if (c.hide > 0) {
            // 砂にもぐっている。しばらくしたら、ほかの場所に出てくる
            c.hide -= dt;
            if (c.hide <= 0) spawnCrab(c, cam, false);
          } else if (close && dCam < 1.4) {
            c.hide = 4 + Math.random() * 4; // もぐる
          } else {
            let want = 0;
            if (close && dCam < 4) {
              // 逃げる：自分から離れる向きに、横歩きで走る
              const ax = Math.cos(c.yaw);
              const az = -Math.sin(c.yaw);
              c.dir = (c.x - cam.x) * ax + (c.z - cam.z) * az > 0 ? 1 : -1;
              want = 1.6;
            } else {
              c.walkT -= dt;
              if (c.walkT <= 0) {
                c.walkT = 1 + Math.random() * 3;
                c.moving = Math.random() < 0.6;
                if (Math.random() < 0.4) c.dir *= -1;
                if (Math.random() < 0.3) c.yaw += (Math.random() - 0.5) * 1.2;
              }
              want = c.moving ? 0.35 * c.s : 0;
            }
            c.speed += (want - c.speed) * (1 - Math.exp(-dt * 6));
            // 横向き（体の x の向き）に進む
            const nx = c.x + Math.cos(c.yaw) * c.dir * c.speed * dt;
            const nz = c.z - Math.sin(c.yaw) * c.dir * c.speed * dt;
            const gy = groundAt(nx, nz);
            if (gy == null) c.dir *= -1;
            else {
              c.x = nx;
              c.z = nz;
              c.y += (gy - c.y) * (1 - Math.exp(-dt * 10));
            }
          }
        }
        const hidden = !c.alive || c.hide > 0;
        const s = hidden ? 0.0001 : c.s * (1 + Math.abs(Math.sin(t * 18 + i)) * 0.04 * Math.min(1, c.speed * 3));
        e.set(0, c.yaw, Math.sin(t * 20 + i) * 0.08 * Math.min(1, c.speed * 2));
        q.setFromEuler(e);
        m4.compose(v.set(c.x, c.y + (hidden ? -1 : 0), c.z), q, sc.setScalar(s));
        C.mesh.setMatrixAt(i, m4);
      }
      C.mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
