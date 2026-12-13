// =============================================================
//  道案内：迷子にならず、入れるお店と生き物を見つけやすくする
//  ・中央広場と案内所（HUB）：お店のまん中あたりの、いちばんひらけた道の上。遠くから見える光る塔と「案内所」の看板。
//    近づくとマップを開ける。下のバーの「広場」でいつでもここへもどれる
//  ・入口のピン：入れるお店の入口だけに、地図アプリの目的地のようなしずく形のピン（赤・お店のしるし入り、足もとにジャンルの色の光。遠くほど大きく、目的地は弾む）
//  ・近くのお店：入口から 12m 以内に近づくと、名前・入れること・まだ見つけていない生き物の数を出す（main.js → hud.js）
//  ・ナビ：地図で目的地を選ぶと、海底にそって光る矢印の道（道の上を通る道順。town.js の roadRoute）。着いたら消える
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { embedAt } from './stage.js';
import { FACILITIES } from './landmarks.js';
import { fillSign, measureSign } from './signFont.js'; // 看板の文字は Illustrator の書体（ADSかざぐるま）で

export const HUB_COLOR = '#7ff6ff';

// 中央広場の場所を決める（お店の重心の近くで、まわりの建物からいちばん離れた道の上）。街を組み立てる前に呼ぶ
export function placeHub() {
  const F = FACILITIES.filter((f) => f.entry);
  const cx = F.reduce((a, f) => a + f.x, 0) / F.length;
  const cz = F.reduce((a, f) => a + f.z, 0) / F.length;
  let best = null;
  for (let x = cx - 120; x <= cx + 120; x += 3) {
    for (let z = cz - 120; z <= cz + 120; z += 3) {
      const d = TOWN.distAt(x, z);
      if (d < 8 || embedAt(x, z, 6) || TOWN.isInPlaza(x, z)) continue;
      const score = d - Math.hypot(x - cx, z - cz) * 0.08;
      if (!best || score > best.score) best = { x, z, d, score };
    }
  }
  if (!best) best = { ...TOWN.nearestOpen(cx, cz, 6), d: 8 };
  TOWN.HUB.x = best.x;
  TOWN.HUB.z = best.z;
  TOWN.HUB.r = Math.min(9, best.d - 1.5);
  TOWN.HUB.ready = true;
  return TOWN.HUB;
}

// その場所の床の高さ（シーンの中はシーンの床、広場は一段高い、ほかは海底）
export function floorY(x, z) {
  const E = embedAt(x, z, 0.2);
  if (E) return E.view.floorAt(x, z);
  if (TOWN.isInPlaza(x, z)) return 0.25;
  return TOWN.seabedY(x, z);
}

// 丸くぼかした光（地面の光だまり）
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 地図アプリの目的地のピン（しずく形・まん中に白い丸とお店のしるし）。ジャンルの色で塗る
const pinCache = new Map();
function pinTexture(color, icon) {
  const key = color + icon;
  if (pinCache.has(key)) return pinCache.get(key);
  const W = 128;
  const H = 176;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const cx = W / 2;
  const cy = 58;
  const r = 50;
  const tip = H - 6;
  const drop = () => {
    g.beginPath();
    // 下の先から左右に接して、上の丸へ
    const a = Math.asin(r / (tip - cy));
    g.moveTo(cx, tip);
    g.arc(cx, cy, r, Math.PI / 2 + a, Math.PI / 2 - a);
    g.closePath();
  };
  // 外の白いふち＋影
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 8;
  g.shadowOffsetY = 3;
  g.fillStyle = '#ffffff';
  g.save();
  g.translate(cx, cy);
  g.scale(1.06, 1.06);
  g.translate(-cx, -cy);
  drop();
  g.fill();
  g.restore();
  g.shadowColor = 'transparent';
  // 本体（上が明るいグラデーション）
  const grad = g.createLinearGradient(0, 0, 0, H);
  const base = new THREE.Color(color);
  const hi = base.clone().lerp(new THREE.Color('#ffffff'), 0.28);
  const lo = base.clone().multiplyScalar(0.72);
  grad.addColorStop(0, `#${hi.getHexString()}`);
  grad.addColorStop(1, `#${lo.getHexString()}`);
  g.fillStyle = grad;
  drop();
  g.fill();
  // まん中の白い丸と、お店のしるし
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(cx, cy, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `#${lo.getHexString()}`;
  g.font = 'bold 34px "DotGothic16", "Hiragino Sans", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fillSign(g, icon || '●', cx, cy + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  pinCache.set(key, t);
  return t;
}

// 道の上の矢印（>）。くり返して貼り、流して動かす
function chevronTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(10, 6);
  g.lineTo(34, 32);
  g.lineTo(10, 58);
  g.lineTo(24, 58);
  g.lineTo(48, 32);
  g.lineTo(24, 6);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; // ドットのまま（レトロに）
  return t;
}
function hubSignTexture() {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(4, 14, 22, 0.88)';
  g.fillRect(0, 0, 320, 128);
  g.strokeStyle = HUB_COLOR;
  g.lineWidth = 8;
  g.strokeRect(4, 4, 312, 120);
  g.fillStyle = HUB_COLOR;
  g.beginPath();
  g.arc(62, 64, 40, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#04121a';
  g.font = 'bold 60px "DotGothic16", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fillSign(g, 'i', 62, 68);
  g.fillStyle = '#ffffff';
  g.font = '50px "DotGothic16", sans-serif';
  fillSign(g, '案内所', 206, 52);
  g.fillStyle = HUB_COLOR;
  g.font = '20px "DotGothic16", sans-serif';
  fillSign(g, 'INFORMATION', 206, 98);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWayfinding(scene, { mobile = false } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const glowTex = glowTexture();
  const additive = (color, k, extra = {}) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });

  // ---------- 中央広場と案内所 ----------
  const H = TOWN.HUB;
  const hub = new THREE.Group();
  hub.position.set(H.x, 0, H.z);
  group.add(hub);
  {
    // 広場の床：同心円の光の線（海底の砂の上にうすく）
    const floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(HUB_COLOR) }, uR: { value: H.r } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uR; varying vec2 vP;
        void main(){
          float r = length(vP);
          float rings = smoothstep(0.86, 1.0, abs(sin((r - uTime * 0.6) * 1.2)));
          float edge = smoothstep(uR - 0.6, uR - 0.1, r) * (1.0 - smoothstep(uR - 0.1, uR, r));
          float a = (rings * 0.10 + edge * 0.55) * (1.0 - smoothstep(uR * 0.98, uR, r));
          gl_FragColor = vec4(uColor * a, 1.0);
        }`,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(H.r, 40), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.06;
    hub.add(floor);
    hub.userData.floorMat = floorMat;
    // 案内所：六角の小さなブース（ローポリ）＋光る窓の帯＋屋根
    const dark = new THREE.MeshLambertMaterial({ color: '#1c2a36', emissive: '#0c1820' });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.35, 6), dark);
    base.position.y = 0.17;
    const booth = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 2.7, 6), dark);
    booth.position.y = 1.7;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.7, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(HUB_COLOR).multiplyScalar(1.3) }));
    band.position.y = 2.1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.9, 6), new THREE.MeshLambertMaterial({ color: '#2b3e4e', emissive: '#10202a' }));
    roof.position.y = 3.5;
    hub.add(base, booth, band, roof);
    // 光る塔（遠くから見える目印）：細い柱と、上でゆっくり回る輪
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 22, 5), new THREE.MeshLambertMaterial({ color: '#33485a', emissive: '#15232e' }));
    mast.position.y = 3.9 + 11;
    hub.add(mast);
    const ringMat = additive(HUB_COLOR, 1.7);
    const rings = [];
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4 - k * 0.35, 0.07, 4, 18), ringMat);
      ring.position.y = 22 + k * 2.4;
      hub.add(ring);
      rings.push(ring);
    }
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: hubSignTexture(), transparent: true, depthWrite: false, toneMapped: false }));
    sign.position.y = 29.5;
    sign.scale.set(6, 2.4, 1);
    sign.center.set(0.5, 0);
    hub.add(sign);
    const lowSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: sign.material.map, transparent: true, depthWrite: true, toneMapped: false }));
    lowSign.position.y = 4.3;
    lowSign.scale.set(2.5, 1, 1);
    lowSign.center.set(0.5, 0);
    hub.add(lowSign);
    // 広場のふちに、小さな灯り（6つ）
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 5), dark);
      post.position.set(Math.cos(a) * (H.r - 0.8), 0.55, Math.sin(a) * (H.r - 0.8));
      const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(HUB_COLOR).multiplyScalar(1.5) }));
      bulb.position.set(post.position.x, 1.2, post.position.z);
      hub.add(post, bulb);
    }
    hub.userData.rings = rings;
    const light = new THREE.PointLight(HUB_COLOR, 18, 26, 1.4);
    light.position.y = 4.5;
    hub.add(light);
  }

  // ---------- 入口のピン（地図アプリの目的地のしるし） ----------
  // 入口の前の、頭より少し上にうかぶしずく形のピン（いつもこちらを向く）。足もとに同じ色の小さな光だまり
  const ringItems = [];
  const discGeo = new THREE.CircleGeometry(1, 20);
  const PIN_H = 1.2; // ピンの高さ（m）
  const PIN_RED = '#ea4335'; // 地図アプリの目的地のピンの赤（どのお店も同じ赤。足もとの光だまりはジャンルの色）
  for (const f of FACILITIES) {
    const e = f.entry;
    if (!e) continue;
    const front = e.upright ? 2.0 : 0; // 入口の少し手前（看板や戸をかくさない）
    const px = e.x + e.nx * front;
    const pz = e.z + e.nz * front;
    const y0 = floorY(px, pz);
    const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTexture(PIN_RED, f.icon), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    pin.center.set(0.5, 0); // 先っぽが下
    pin.scale.set(PIN_H * (128 / 176), PIN_H, 1);
    pin.renderOrder = 5;
    const lift = 1.6; // 先っぽの高さ
    pin.position.set(px, y0 + lift, pz);
    const disc = new THREE.Mesh(discGeo, additive(f.genre.color, 0.7, { map: glowTex }));
    disc.rotation.x = -Math.PI / 2;
    disc.scale.setScalar(0.9);
    disc.position.set(px, y0 + 0.07, pz);
    group.add(pin, disc);
    ringItems.push({ f, ring: pin, disc, y: y0 + lift, phase: (f.x + f.z) * 0.1 });
  }

  // ---------- ナビの道 ----------
  const chev = chevronTexture();
  const routeMat = new THREE.MeshBasicMaterial({ map: chev, color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const routeMesh = new THREE.Mesh(new THREE.BufferGeometry(), routeMat);
  routeMesh.frustumCulled = false;
  routeMesh.renderOrder = 4;
  routeMesh.visible = false;
  group.add(routeMesh);
  let target = null; // 目的地の施設
  let route = []; // 道順（点の列）
  let routeTimer = 0;
  let lastBuild = new THREE.Vector3(1e9, 0, 0);

  const goalOf = (f) => {
    const e = f.entry;
    if (e) return { x: e.x + e.nx * (e.upright ? 2.2 : 0.5), z: e.z + e.nz * (e.upright ? 2.2 : 0.5), end: { x: e.x, z: e.z } };
    return { x: f.x, z: f.z, end: null };
  };
  const plan = (p) => {
    const g = goalOf(target);
    route = [{ x: p.x, z: p.z }, ...TOWN.roadRoute(p, g)];
    if (g.end) route.push(g.end);
  };
  // 点の列を、0.8m ごとの細長い帯（地面から少し浮かせる）にする
  const build = (p) => {
    // いちばん近い点から先だけ
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < route.length; i++) {
      const d = Math.hypot(route[i].x - p.x, route[i].z - p.z);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const pts = [{ x: p.x, z: p.z }, ...route.slice(bi + 1)];
    const dense = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.ceil(L / 0.8));
      for (let k = 0; k < n; k++) dense.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    dense.push(pts[pts.length - 1]);
    const W = 0.32;
    const pos = [];
    const uv = [];
    const idx = [];
    let along = 0;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[Math.max(0, i - 1)];
      const b = dense[Math.min(dense.length - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      if (i > 0) along += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z);
      const y = floorY(dense[i].x, dense[i].z) + 0.1;
      pos.push(dense[i].x - tz * W, y, dense[i].z + tx * W, dense[i].x + tz * W, y, dense[i].z - tx * W);
      uv.push(along / 1.1, 0, along / 1.1, 1);
      if (i > 0) {
        const o = (i - 1) * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    routeMesh.geometry.dispose();
    routeMesh.geometry = geo;
    lastBuild.set(p.x, 0, p.z);
  };

  const api = {
    group,
    hub: H,
    get target() {
      return target;
    },
    get route() {
      return target ? route : null;
    },
    setTarget(f, p) {
      target = f || null;
      routeMesh.visible = !!target;
      if (!target) return;
      routeMat.color.set(target.genre.color).multiplyScalar(2.2);
      plan(p);
      build(p);
      routeTimer = 0;
    },
    // 毎フレーム。戻り値：近くにあるお店（入口から 12m 以内）と、着いた施設
    update(dt, t, p, outdoor) {
      group.visible = outdoor;
      let near = null;
      let arrived = null;
      if (!outdoor) return { near, arrived };
      for (const r of ringItems) {
        const tgt = target === r.f;
        // ピンはふわふわ上下。目的地のピンは大きく、ぴょんぴょん弾む
        const d0 = Math.hypot(p.x - r.f.entry.x, p.z - r.f.entry.z);
        const far = THREE.MathUtils.clamp((d0 - 10) / 60, 0, 1); // 遠いほど大きく（遠くからも見えるように）
        const k = (1 + far * 1.6) * (tgt ? 1.35 : 1);
        r.ring.scale.set(PIN_H * k * (128 / 176), PIN_H * k, 1);
        const hop = tgt ? Math.abs(Math.sin(t * 3.2)) * 0.6 : Math.sin(t * 1.8 + r.phase) * 0.12;
        r.ring.position.y = r.y + hop + far * 2;
        r.disc.material.opacity = 0.45 + Math.sin(t * 2.4 + r.phase) * 0.15 + (tgt ? 0.3 : 0);
        const d = Math.hypot(p.x - r.f.entry.x, p.z - r.f.entry.z);
        r.ring.visible = r.disc.visible = d < 140;
        if (d < 12 && p.y < 10 && (!near || d < near.d)) near = { f: r.f, d };
      }
      const hr = hub.userData.rings;
      hr.forEach((ring, k) => {
        ring.rotation.y = t * (0.6 + k * 0.3);
        ring.rotation.x = Math.sin(t * 0.7 + k) * 0.3;
      });
      hub.userData.floorMat.uniforms.uTime.value = t;
      if (target) {
        chev.offset.x -= dt * 1.4; // 矢印が目的地へ流れる
        routeTimer -= dt;
        if (routeTimer <= 0) {
          routeTimer = 0.4;
          // 道からはずれたら引き直す。少し進んだら、通りすぎた所を消す
          let bd = Infinity;
          for (const q of route) bd = Math.min(bd, Math.hypot(q.x - p.x, q.z - p.z));
          if (bd > 9) plan(p);
          if (bd > 9 || Math.hypot(p.x - lastBuild.x, p.z - lastBuild.z) > 1.5) build(p);
        }
        const g = goalOf(target);
        const end = g.end || g;
        if (Math.hypot(p.x - end.x, p.z - end.z) < (target.entry?.upright ? 3.2 : 4.5)) {
          arrived = target;
          api.setTarget(null);
        }
      }
      return { near, arrived };
    },
  };
  return api;
}
