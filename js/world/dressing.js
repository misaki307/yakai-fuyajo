// =============================================================
//  エリアごとの「らしさ」を出す飾り
//  - addOverhead：道の上の飾り（赤ちょうちん・電球飾り・レーザー・信号機）。電柱と電線は streetscape.js
//  - addLandmark：広場の目印（神社・ネオンのハート・シャンパンタワー・野外ステージ・駐車場・タクシー乗り場と高架）
//  どれも city.js から呼ばれる。ctx に共通の道具が入っている。
// =============================================================
import * as THREE from 'three';
import { BOUNDS, BUILDINGS, FRONTAGES, heightAt } from './town.js';
import { portraitTexture, stripeTexture } from './textures.js';

// 垂れ下がった線（電線・ちょうちんの紐）の点列
function sagLine(a, b, sag, n = 8) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector3(
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag,
      a.z + (b.z - a.z) * t,
    ));
  }
  return pts;
}

// 線分をまとめて1つの LineSegments にする
function linesMesh(polylines, color) {
  const pos = [];
  for (const pl of polylines) {
    for (let i = 0; i < pl.length - 1; i++) pos.push(pl[i].x, pl[i].y, pl[i].z, pl[i + 1].x, pl[i + 1].y, pl[i + 1].z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color }));
}


// ---------- 本当の壁に留める（2026-12-13） ----------
// 道に面した壁 f の along の所に建っているビル（streetscape.js の f.slots）の、本当の壁の上の点。
// ビルが無い・ビルが y より低い（屋上より上で、留める壁が無い）ときは null（紐を空中から出さない）
function slotAt(f, along) {
  for (const sl of f.slots || []) if (along >= sl.s + 0.2 && along <= sl.s + sl.w - 0.2) return sl;
  return null;
}
function anchorOn(f, along, y) {
  const sl = slotAt(f, along);
  if (!sl || (sl.roofH || sl.h || 0) < y + 0.4) return null;
  // その高さの本当の壁の面に留める（壁の無い所＝空中には張らない）
  const W = sl.wall?.(along - 0.25, along + 0.25, y - 0.3, y + 0.3);
  if (W && W.cover < 0.6) return null;
  const out = 0.05 - (W ? W.inset : sl.inset || 0);
  return new THREE.Vector3(f.x - f.nz * along + f.nx * out, y, f.z + f.nx * along + f.nz * out);
}
// 点 (x, z) の近くの、向きが (nx, nz) の壁を探して、そこに留める点
let FGRID = null;
function anchorNear(x, z, nx, nz, y) {
  if (!FGRID) {
    FGRID = new Map();
    for (const f of FRONTAGES) {
      if (!f.slots?.length) continue;
      const k = Math.floor(f.x / 16) + ',' + Math.floor(f.z / 16);
      (FGRID.get(k) || FGRID.set(k, []).get(k)).push(f);
    }
  }
  let best = null;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (const f of FGRID.get(Math.floor(x / 16) + a + ',' + (Math.floor(z / 16) + b)) || []) {
        if (f.nx * nx + f.nz * nz < 0.85) continue;
        const dx = x - f.x;
        const dz = z - f.z;
        const off = dx * f.nx + dz * f.nz; // 壁の線からの距離（道のほうが +）
        const along = -dx * f.nz + dz * f.nx;
        if (Math.abs(off) > 1.6 || Math.abs(along) > f.len / 2 - 0.2) continue;
        if (!best || Math.abs(off) < best.off) best = { f, along, off: Math.abs(off) };
      }
  return best ? anchorOn(best.f, best.along, y) : null;
}

// 同じ形をたくさん置く（InstancedMesh）
function instances(geo, mat, list) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  list.forEach((p, i) => {
    e.set(p.rx || 0, p.ry || 0, p.rz || 0);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.sx || 1, p.sy || 1, p.sz || 1));
    im.setMatrixAt(i, m);
  });
  im.count = list.length;
  return im;
}

// 車（タクシーは屋根に行灯）
export function makeCar(ctx, color, { taxi = false } = {}) {
  const { lambert, neon } = ctx;
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 4.2), lambert(color));
  body.position.y = 0.6;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65, 2.3), lambert('#1a1d2c', { emissive: '#3a4a7a', emissiveIntensity: 0.4 }));
  cabin.position.set(0, 1.25, -0.2);
  g.add(body, cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 8);
  const wheelMat = lambert('#0a0a0e');
  for (const [x, z] of [[-1, 1.3], [1, 1.3], [-1, -1.3], [1, -1.3]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.38, z);
    g.add(w);
  }
  const head = new THREE.MeshBasicMaterial({ color: neon('#fff6d8', 2.2) });
  const tail = new THREE.MeshBasicMaterial({ color: neon('#ff2a2a', 1.8) });
  for (const x of [-0.65, 0.65]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.05), head);
    h.position.set(x, 0.7, 2.11);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.05), tail);
    t.position.set(x, 0.7, -2.11);
    g.add(h, t);
  }
  if (taxi) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.35), new THREE.MeshBasicMaterial({ color: neon('#ffd23a', 2.4) }));
    lamp.position.set(0, 1.72, 0);
    g.add(lamp);
  }
  return g;
}

// ============================================================
//  道の上の飾り（実在の通りに合わせる）
//  fronts = このエリアの、道に面した壁。across = 向かいの建物までの距離（＝道の幅）
// ============================================================
export function addOverhead(ctx, d, look, fronts) {
  const { city, r, neon, lambert, anims } = ctx;
  const kind = look.overhead;
  const pickN = (list, n) => {
    const a = [...list];
    const out = [];
    while (a.length && out.length < n) out.push(a.splice(Math.floor(r() * a.length), 1)[0]);
    return out;
  };
  // 壁の上の点（along = 壁に沿ったずれ、out = 壁から道へ出る距離）
  const onWall = (f, along, out, y) => new THREE.Vector3(f.x - f.nz * along + f.nx * out, y, f.z + f.nx * along + f.nz * out);

  // 電柱と電線は streetscape.js（部品の電柱 T01 を歩道のふちに1列に並べ、電線でつなぐ）。ここでは置かない

  // 赤ちょうちん：細い道の上に紐を渡して、ちょうちんを吊るす
  if (kind === 'lanterns') {
    const strings = [];
    const lamps = [];
    for (const f of pickN(fronts.filter((f) => f.across >= 3.5 && f.across <= 16 && f.slots?.length), 220)) {
      if (strings.length >= 160) break;
      const y = 4.6 + r() * 1.2;
      const along = (r() - 0.5) * (f.len - 1);
      // 両はしとも、本当の壁（ビルの屋上より下）に留められるときだけ
      const a = anchorOn(f, along, y);
      if (!a) continue;
      const far = onWall(f, along + (r() - 0.5) * 2, f.across, y);
      const b = anchorNear(far.x, far.z, -f.nx, -f.nz, y + (r() - 0.5) * 0.4);
      if (!b) continue;
      const pl = sagLine(a, b, 0.9);
      strings.push(pl);
      for (let k = 1; k < 8; k += 2) lamps.push({ x: pl[k].x, y: pl[k].y - 0.35, z: pl[k].z });
    }
    city.add(linesMesh(strings, '#1a0a0a'));
    city.add(instances(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 8), new THREE.MeshBasicMaterial({ color: neon('#ff3a22', 2.0) }), lamps));
  }

  // 電球飾り：道の上に斜めに渡した電球の列（ピンク／金）
  if (kind === 'bulbs') {
    const bulbs = [];
    const strings = [];
    for (const f of pickN(fronts.filter((f) => f.across >= 5 && f.across <= 24 && f.slots?.length), 220)) {
      if (strings.length >= 150) break;
      const along = (r() - 0.5) * (f.len - 1);
      const y = 6.5;
      const a = anchorOn(f, along, y);
      if (!a) continue;
      const far = onWall(f, along + (r() < 0.5 ? -3 : 3), f.across, y);
      const b = anchorNear(far.x, far.z, -f.nx, -f.nz, y);
      if (!b) continue;
      const pl = sagLine(a, b, 0.7, 10);
      strings.push(pl);
      pl.slice(1, -1).forEach((q) => bulbs.push({ x: q.x, y: q.y - 0.12, z: q.z }));
    }
    city.add(linesMesh(strings, '#140a10'));
    // 電球は紐から下がった小さな丸い玉（四角い点にしない）
    const mat = new THREE.MeshBasicMaterial({ color: neon(look.bulbColor || '#ffd04a', 2.2) });
    city.add(instances(new THREE.SphereGeometry(0.075, 6, 4), mat, bulbs));
    // ゆっくり明滅
    const base = mat.color.clone();
    anims.push((t) => mat.color.copy(base).multiplyScalar(0.75 + 0.25 * Math.sin(t * 2.2 + d.index)));
  }

  // レーザー：屋上から夜空へ、色つきの光線がゆっくり首を振る
  if (kind === 'lasers') {
    const cols = d.area.colors;
    const geo = new THREE.CylinderGeometry(0.05, 0.05, 70, 4, 1, true);
    geo.translate(0, 35, 0);
    const roofs = BUILDINGS.filter((b) => Math.hypot(b.x - d.cx, b.z - d.cz) < d.roam && b.h > 8 && heightAt(b.x, b.z) > 0);
    for (const b of pickN(roofs, 14)) {
      const mat = new THREE.MeshBasicMaterial({
        color: neon(cols[Math.floor(r() * cols.length)], 2.4),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const beam = new THREE.Mesh(geo, mat);
      const pivot = new THREE.Group();
      pivot.position.set(b.x, heightAt(b.x, b.z) + 0.5, b.z);
      pivot.add(beam);
      city.add(pivot);
      const ph = r() * 10;
      const sp = 0.3 + r() * 0.5;
      anims.push((t) => {
        pivot.rotation.z = Math.sin(t * sp + ph) * 0.9;
        pivot.rotation.x = Math.cos(t * sp * 0.8 + ph) * 0.6;
        mat.opacity = Math.sin(t * 3 + ph) > -0.6 ? 0.85 : 0; // ときどき消える
      });
    }
  }

  // 信号機：広い道の歩道から、道の上へ腕をのばす。青→黄→赤と切り替わる
  if (kind === 'signals') {
    const poleMat = lambert('#5a5e6a');
    const boxMat = lambert('#20232c');
    const lampGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10);
    const colors = { g: '#2aff9a', y: '#ffc23a', r: '#ff3a3a' };
    const sets = [];
    for (const f of pickN(fronts.filter((f) => f.across >= 10), 18)) {
      const p = onWall(f, (r() - 0.5) * (f.len - 1), 1.1, 0);
      const g = new THREE.Group();
      g.position.copy(p);
      g.rotation.y = Math.atan2(f.nx, f.nz); // ローカルの +z が道のほう
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), poleMat);
      pole.position.y = 3;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3.4), poleMat);
      arm.position.set(0, 5.8, 1.7);
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.4), boxMat);
      box.position.set(0, 5.8, 3.3);
      g.add(pole, arm, box);
      const lamps = {};
      ['g', 'y', 'r'].forEach((c, i) => {
        const m = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: '#111' }));
        m.rotation.x = Math.PI / 2;
        m.position.set(-0.45 + i * 0.45, 5.8, 3.3 - 0.22);
        g.add(m);
        lamps[c] = m.material;
      });
      city.add(g);
      sets.push({ lamps, phase: r() < 0.5 ? 0 : 0.5 });
    }
    anims.push((t) => {
      for (const s of sets) {
        const p = (t / 14 + s.phase) % 1; // 14秒で一巡
        const on = p < 0.45 ? 'g' : p < 0.55 ? 'y' : 'r';
        for (const c of ['g', 'y', 'r']) s.lamps[c].color.set(c === on ? colors[c] : '#111').multiplyScalar(c === on ? 2.2 : 1);
      }
    });
  }
}

// ============================================================
//  広場の目印
// ============================================================
export function addLandmark(ctx, P) {
  const { city, r, neon, lambert, anims, signTex, addWeed } = ctx;
  const kind = P.look.landmark;
  const area = P.area;
  const S = P.size - 3; // 広場の中で使える広さ
  const g = new THREE.Group();
  g.position.set(P.x, 0.25, P.z);
  city.add(g);
  const light = (col, k, dist, x, y, z) => {
    const l = new THREE.PointLight(col, k, dist, 1.3);
    l.position.set(x, y, z);
    g.add(l);
    return l;
  };

  if (kind === 'shrine') {
    // 参道の石畳・鳥居の列・小さな社・石灯籠・赤ちょうちん
    const path = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, S), lambert('#6a6a74'));
    path.position.y = 0.03;
    g.add(path);
    const red = lambert('#c8261e', { emissive: '#ff2a1a', emissiveIntensity: 0.35 });
    const black = lambert('#141014');
    for (let k = 0; k < 6; k++) {
      const z = S / 2 - 1.5 - k * 2.3;
      for (const x of [-1.6, 1.6]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 4.4, 8), red);
        p.position.set(x, 2.2, z);
        g.add(p);
      }
      const kasagi = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.32, 0.45), black);
      kasagi.position.set(0, 4.55, z);
      const nuki = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 0.3), red);
      nuki.position.set(0, 3.8, z);
      g.add(kasagi, nuki);
    }
    // 社
    const hall = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), lambert('#5a3a2a'));
    hall.position.set(0, 1.8, -S / 2 + 2.6);
    const base = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 5), lambert('#4a4a52'));
    base.position.set(0, 0.3, -S / 2 + 2.6);
    g.add(base, hall);
    for (const s of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 5.4), lambert('#22262e'));
      roof.position.set(s * 1.5, 3.9, -S / 2 + 2.6);
      roof.rotation.z = -s * 0.5;
      g.add(roof);
    }
    const bell = new THREE.Mesh(new THREE.BoxGeometry(2, 0.6, 0.3), new THREE.MeshBasicMaterial({ color: neon('#ffd070', 1.6) }));
    bell.position.set(0, 3.1, -S / 2 + 4.65);
    g.add(bell);
    // 石灯籠
    for (const x of [-3.4, 3.4]) {
      for (const z of [S / 2 - 3, 0]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.7), lambert('#7a7a84'));
        st.position.set(x, 0.8, z);
        const fire = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 0.45), new THREE.MeshBasicMaterial({ color: neon('#ffb040', 2.2) }));
        fire.position.set(x, 1.8, z);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.5, 4), lambert('#6a6a74'));
        cap.position.set(x, 2.25, z);
        cap.rotation.y = Math.PI / 4;
        g.add(st, fire, cap);
      }
    }
    // 赤ちょうちんの列（参道の両側）
    const lamps = [];
    for (let k = 0; k < 8; k++) for (const x of [-2.6, 2.6]) lamps.push({ x, y: 3.2, z: S / 2 - 1 - k * 1.8 });
    g.add(instances(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 8), new THREE.MeshBasicMaterial({ color: neon('#ff3a22', 2.0) }), lamps));
    light('#ff5a3a', 25, 18, 0, 4, 0);
    for (let k = 0; k < 24; k++) addWeed(P.x + (r() - 0.5) * S, P.z + (r() - 0.5) * S, 0.25);
  }

  if (kind === 'heart') {
    // 台座＋噴水の水盤＋くるくる回る巨大なネオンのハート
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.4, 0.8, 24), lambert('#e8c8d8'));
    basin.position.y = 0.4;
    const water = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.1, 24), new THREE.MeshBasicMaterial({ color: neon('#ff7ac8', 0.6) }));
    water.position.y = 0.8;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.3, 3, 10), lambert('#f0d8e4'));
    ped.position.y = 2;
    g.add(basin, water, ped);
    const pts = [];
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push(new THREE.Vector3(x * 0.22, y * 0.22, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const heart = new THREE.Group();
    heart.position.y = 7.5;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.28, 6, true), new THREE.MeshBasicMaterial({ color: neon(area.colors[0], 3.0) }));
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.y)));
    const fill = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: neon('#ff3a8a', 0.5), side: THREE.DoubleSide, transparent: true, opacity: 0.6 }));
    heart.add(tube, fill);
    g.add(heart);
    anims.push((t) => {
      heart.rotation.y = t * 0.5;
      heart.scale.setScalar(1 + Math.max(0, Math.sin(t * 2.4)) ** 6 * 0.08); // どきっ
    });
    // 足元の電球の輪
    const ring = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ring.push({ x: Math.cos(a) * 8.5, y: 0.25, z: Math.sin(a) * 8.5 });
    }
    g.add(instances(new THREE.SphereGeometry(0.22, 6, 4), new THREE.MeshBasicMaterial({ color: neon('#ffd0ec', 2.4) }), ring));
    light(area.colors[0], 40, 22, 0, 6, 0);
  }

  if (kind === 'champagne') {
    // 丸い台＋金色に光るグラスのピラミッド＋ボトル＋ホストの顔写真の大看板
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.4, 0.8, 24), lambert('#4a0a16'));
    stage.position.y = 0.4;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.12, 4, 32), new THREE.MeshBasicMaterial({ color: neon('#ffd070', 2.2) }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.82;
    g.add(stage, rim);
    const glasses = [];
    const tiers = 6;
    for (let t = 0; t < tiers; t++) {
      const n = tiers - t;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) glasses.push({ x: (i - (n - 1) / 2) * 0.8, y: 1.2 + t * 0.75, z: (j - (n - 1) / 2) * 0.8 });
    }
    const glassGeo = new THREE.ConeGeometry(0.38, 0.6, 8, 1, true);
    glassGeo.rotateX(Math.PI);
    g.add(instances(glassGeo, new THREE.MeshBasicMaterial({ color: neon('#ffd96a', 1.9), side: THREE.DoubleSide }), glasses));
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 8), lambert('#0a3a1a'));
    bottle.position.y = 1.2 + tiers * 0.75 + 0.4;
    bottle.rotation.z = 0.6;
    g.add(bottle);
    // シャンパンの泡（上へ上る光の粒）
    const n = 60;
    const bp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) bp.set([(r() - 0.5) * 3, r() * 6, (r() - 0.5) * 3], i * 3);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    const bubbles = new THREE.Points(bg, new THREE.PointsMaterial({ color: neon('#fff2b0', 2.0), size: 0.18 }));
    bubbles.position.y = 1;
    g.add(bubbles);
    anims.push((t, dt) => {
      const a = bg.attributes.position;
      for (let i = 0; i < n; i++) {
        let y = a.getY(i) + dt * (0.6 + (i % 5) * 0.15);
        if (y > 7) y = 0;
        a.setY(i, y);
      }
      a.needsUpdate = true;
    });
    // 顔写真の大看板（広場の3辺）
    for (const [x, z, ry] of [[0, -S / 2, 0], [-S / 2, 0, Math.PI / 2], [S / 2, 0, -Math.PI / 2]]) {
      const board = new THREE.Group();
      board.position.set(x, 0, z);
      board.rotation.y = ry;
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 6), new THREE.MeshBasicMaterial({ map: portraitTexture(Math.floor(r() * 1e6)), color: new THREE.Color(1.5, 1.5, 1.5) }));
      pic.position.y = 7;
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, 0.3), lambert('#2a2a30'));
      legs.position.y = 2;
      board.add(pic, legs);
      g.add(board);
    }
    light('#ffcc55', 40, 22, 0, 6, 0);
  }

  if (kind === 'stage') {
    // 野外ステージ：台・トラス・LED画面・スピーカー・DJ卓・首を振るスポットライト
    const floor = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 8), lambert('#0c0c12'));
    floor.position.set(0, 0.6, -S / 2 + 4.5);
    g.add(floor);
    const truss = lambert('#8a8a96');
    for (const x of [-7, 7]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 0.4), truss);
      p.position.set(x, 4.5, -S / 2 + 1);
      g.add(p);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.4, 0.4), truss);
    top.position.set(0, 9, -S / 2 + 1);
    g.add(top);
    const led = stripeTexture(area.colors.concat(['#05050a']));
    led.repeat.set(1, 3);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshBasicMaterial({ map: led, color: new THREE.Color(1.8, 1.8, 1.8) }));
    screen.position.set(0, 5, -S / 2 + 1.1);
    g.add(screen);
    anims.push((t) => (led.offset.y = (t * 0.6) % 1));
    for (const x of [-5.5, 5.5]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 1.6), lambert('#101016'));
      sp.position.set(x, 3.2, -S / 2 + 5.5);
      g.add(sp);
      for (const y of [2.2, 3.8]) {
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.1, 10), new THREE.MeshBasicMaterial({ color: neon(area.colors[2], 1.4) }));
        cone.rotation.x = Math.PI / 2;
        cone.position.set(x, y, -S / 2 + 6.35);
        g.add(cone);
        anims.push((t) => cone.scale.setScalar(1 + Math.max(0, Math.sin(t * 8.4)) * 0.15));
      }
    }
    const booth = new THREE.Mesh(new THREE.BoxGeometry(4, 1.1, 1.4), lambert('#18181e', { emissive: area.colors[1], emissiveIntensity: 0.3 }));
    booth.position.set(0, 1.75, -S / 2 + 5.5);
    g.add(booth);
    // スポットライトの光の円錐
    for (let k = 0; k < 4; k++) {
      const coneGeo = new THREE.ConeGeometry(2.2, 9, 12, 1, true);
      coneGeo.translate(0, -4.5, 0);
      const mat = new THREE.MeshBasicMaterial({ color: neon(area.colors[k % 3], 0.6), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const pivot = new THREE.Group();
      pivot.position.set(-5.4 + k * 3.6, 8.8, -S / 2 + 1.2);
      pivot.add(new THREE.Mesh(coneGeo, mat));
      g.add(pivot);
      const ph = k * 1.7;
      anims.push((t) => {
        pivot.rotation.x = 0.5 + Math.sin(t * 0.9 + ph) * 0.35;
        pivot.rotation.z = Math.sin(t * 0.7 + ph) * 0.5;
      });
    }
    light(area.colors[2], 40, 24, 0, 5, -S / 2 + 6);
  }

  if (kind === 'parking') {
    // 駐車場：白線・止まっている車・車止め・「24h」の大看板
    const lot = new THREE.Mesh(new THREE.BoxGeometry(S + 2, 0.04, S + 2), lambert('#22252e'));
    lot.position.y = 0.02;
    g.add(lot);
    const lines = [];
    for (let k = 0; k < 6; k++) {
      lines.push({ x: -S / 2 + 2 + k * 3.2, y: 0.05, z: -S / 2 + 3, sx: 0.12, sy: 1, sz: 5 });
      lines.push({ x: -S / 2 + 2 + k * 3.2, y: 0.05, z: S / 2 - 3, sx: 0.12, sy: 1, sz: 5 });
    }
    g.add(instances(new THREE.BoxGeometry(1, 0.02, 1), lambert('#d8dce8'), lines));
    const carCols = ['#c8ccd8', '#2a3a6a', '#7a1a1a', '#e8e8e8', '#1a1a1a'];
    for (let k = 0; k < 5; k++) {
      if (r() < 0.25) continue;
      const car = makeCar(ctx, carCols[k]);
      car.position.set(-S / 2 + 3.6 + k * 3.2, 0, (k % 2 ? 1 : -1) * (S / 2 - 3));
      car.rotation.y = k % 2 ? Math.PI : 0;
      g.add(car);
    }
    // 大看板（ポールの上で光る）
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 12, 8), lambert('#8a8e9a'));
    pole.position.set(S / 2 - 1, 6, 0);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5, 3.4), [
      new THREE.MeshBasicMaterial({ map: signTex('24h', true, 1), color: neon('#ffffff', 2.4) }),
      new THREE.MeshBasicMaterial({ map: signTex('24h', true, 1), color: neon('#ffffff', 2.4) }),
      new THREE.MeshBasicMaterial({ color: neon('#2fd07a', 1.6) }),
      new THREE.MeshBasicMaterial({ color: neon('#2fd07a', 1.6) }),
      new THREE.MeshBasicMaterial({ map: signTex('深海マート', true, 0), color: neon('#7fe0ff', 2.2) }),
      new THREE.MeshBasicMaterial({ map: signTex('深海マート', true, 0), color: neon('#7fe0ff', 2.2) }),
    ]);
    sign.position.set(S / 2 - 1, 12.5, 0);
    g.add(pole, sign);
    light('#e8f6ff', 35, 24, 0, 7, 0);
  }

  if (kind === 'station') {
    // タクシー乗り場：島・並んだタクシー・乗り場の看板・バス停の屋根
    const island = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, S - 2), lambert('#8a8470'));
    island.position.set(0, 0.15, 0);
    g.add(island);
    for (let k = 0; k < 4; k++) {
      const car = makeCar(ctx, k % 2 ? '#ffd23a' : '#ff9a2a', { taxi: true });
      car.position.set(-3.6, 0, S / 2 - 3 - k * 5);
      g.add(car);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.25, 9), lambert('#3a3e4a'));
    roof.position.set(0, 3.4, -2);
    g.add(roof);
    for (const z of [-6, 2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.2, 0.2), lambert('#8a8e9a'));
      p.position.set(1.8, 1.8, z);
      g.add(p);
    }
    const ad = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.6), new THREE.MeshBasicMaterial({ map: signTex('乗り場', false, 1), color: neon(area.colors[0], 2.4), side: THREE.DoubleSide }));
    ad.position.set(0, 4.3, 2.4);
    g.add(ad);
    light(area.colors[0], 30, 20, 0, 5, 0);
    addViaduct(ctx);
  }
}

// 高架の線路：街の西を南北にまっすぐ抜ける線路沿い（x = RAIL_X）に、街の端から端まで。
// ときどき明かりのついた電車が走る
const RAIL_X = -221;
export function addViaduct(ctx) {
  const { city, lambert, neon, anims } = ctx;
  const x = RAIL_X;
  const z0 = BOUNDS.zMin - 60;
  const z1 = BOUNDS.zMax + 60;
  const len = z1 - z0;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.1, len), lambert('#3a3c48'));
  deck.position.set(x, 9.5, (z0 + z1) / 2);
  city.add(deck);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, len), lambert('#5a5e6a'));
  for (const s of [-1, 1]) {
    const w = rail.clone();
    w.position.set(x + s * 3.2, 10.3, (z0 + z1) / 2);
    city.add(w);
  }
  // 柱（34mおき）
  const pillarGeo = new THREE.BoxGeometry(1.6, 9, 1.2);
  const pillarMat = lambert('#4a4c58');
  for (let z = z0 + 10; z < z1; z += 34) {
    const p = new THREE.Mesh(pillarGeo, pillarMat);
    p.position.set(x, 4.5, z);
    city.add(p);
  }
  // 電車（窓が光る箱を6両）
  const train = new THREE.Group();
  const winC = document.createElement('canvas');
  winC.width = 32;
  winC.height = 8;
  const wg = winC.getContext('2d');
  wg.fillStyle = '#c8ccd8';
  wg.fillRect(0, 0, 32, 8);
  wg.fillStyle = '#fff2c8';
  for (let k = 2; k < 32; k += 5) wg.fillRect(k, 2, 3, 3);
  wg.fillStyle = '#2fd07a';
  wg.fillRect(0, 6, 32, 1);
  const winTex = new THREE.CanvasTexture(winC);
  winTex.magFilter = THREE.LinearFilter;
  winTex.colorSpace = THREE.SRGBColorSpace;
  const carMat = new THREE.MeshLambertMaterial({ map: winTex, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0.9 });
  for (let k = 0; k < 6; k++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(14, 2.8, 2.8), carMat);
    c.position.set(-k * 14.4, 0, 0);
    train.add(c);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 2), new THREE.MeshBasicMaterial({ color: neon('#fff6d8', 2.6) }));
  head.position.set(7.05, -0.6, 0);
  train.add(head);
  train.rotation.y = -Math.PI / 2; // 先頭（+x）を南（+z）へ
  train.position.set(x, 11.5, z0);
  city.add(train);
  const trainLen = 6 * 14.4;
  anims.push((t) => {
    // 70秒に1回、30秒かけて通り過ぎる
    const p = (t % 70) / 30;
    train.visible = p < 1;
    if (p < 1) train.position.z = z0 + p * (len + trainLen);
  });
}
