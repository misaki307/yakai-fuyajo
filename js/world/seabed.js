// =============================================================
//  海の底らしさ：街のすき間を、海の植物と泡でうめる（「ビルしかない」に見えないように）
//  ・昆布の林：背の高い昆布（5〜18m）が、ひらけた通り・空き地に林になって生え、海の流れでいっせいにゆれる。
//    ビルの壁ぎわにも、壁にそって細い昆布がのびる
//  ・海草の原：足もとの砂に、短い海草がところどころ草原のように生える（見ている人のまわりの四角でくり返す）
//  ・泡の柱：海底の割れ目から、細い泡がたえず立ちのぼる（同じく、まわりの四角でくり返す）
//  どれも外だけ。昆布は 64m のマスごとに1回で描き（InstancedMesh）、遠いマスは描かない
//  生えていい場所：建物・街の部品・埋めこんだシーン（店・路地・公園）・中央広場・入口のまわりはよける
//  調整：KELP（昆布の数・高さ・色）、GRASS（海草の数・色）、VENT（泡の柱）、CURRENT（流れの向き）
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { embedAt, exteriorTop } from './stage.js';
import { FACILITIES } from './landmarks.js';
import { rng } from './textures.js';
import { zoneOf } from '../data/areas.js';

const KELP = {
  groves: [900, 380], // 林の数 [PC, スマホ]
  perGrove: [5, 13], // 1つの林の本数
  wall: [1100, 420], // 壁ぎわの細い昆布の数
  height: [5, 18], // 高さ（m）：ひらけた所ほど高い
  colors: ['#9a6c1e', '#86701c', '#b0802a', '#7a5e18', '#a8742a', '#6e6a1c'],
};
const GRASS = { n: [5200, 1800], box: 64, base: '#2f6a34', tip: '#9ac25a' };
// 生活圏ごとの海底（2026-12-13）：昆布の林の多さ・色、海草の多さ。林は道のまん中には生やさない（ひらけた空き地・広い所だけ）
//  grove：林の出やすさ　open：林を生やす所の、壁からの距離（m。道のまん中をふさがない）　grass：海草の多さ
const ZONE_SEA = {
  kanraku: { grove: 0.35, open: 11, grass: 0.55, colors: ['#8a3a5a', '#a0486a', '#7a3a6a', '#b0587a', '#6a2a4a'] }, // 歓楽街：赤むらさきの海藻
  ongaku: { grove: 0.6, open: 11, grass: 0.7, colors: ['#2a6a7a', '#336a8a', '#2a5a6a', '#3a7a8a', '#24505e'] }, // 音楽街：青みどりの海藻
  shogyo: { grove: 0.3, open: 12, grass: 0.35, colors: ['#c0902a', '#b0882a', '#c8a040', '#a87a20'] }, // 商業街：明るい金色。道はすっきり
  jutaku: { grove: 1.8, open: 5, grass: 1.35, colors: KELP.colors }, // 住宅街：昆布の森
  odori: { grove: 1.0, open: 14, grass: 0.8, colors: ['#7a5e18', '#6e5a20', '#86601c', '#5e5018'] }, // 大通り：茶色の昆布
};
const seaOf = (x, z) => ZONE_SEA[zoneOf(TOWN.areaAt(x, z)).id] || ZONE_SEA.odori;
const VENT = { n: [44, 18], per: 22, box: 96, rise: 16 };
const CURRENT = new THREE.Vector2(0.85, 0.4); // 海の流れ（昆布・海草がなびく向き）
const CELL = 64;

export function buildSeabed(scene, { mobile = false, streetscape = null } = {}) {
  const r = rng(8086);
  const rand = (a, b) => a + r() * (b - a);
  const M = mobile ? 1 : 0;
  const group = new THREE.Group();
  group.name = 'seabed';
  scene.add(group);
  const time = { value: 0 };
  const camU = { value: new THREE.Vector3() };
  const curU = { value: CURRENT.clone() };
  const grassU = { base: { value: new THREE.Color(GRASS.base) }, tip: { value: new THREE.Color(GRASS.tip) } }; // 生活圏ごとの雰囲気（moods.js）で変わる

  // ---------- 生えていい場所 ----------
  const groundY = (x, z) => (TOWN.isInPlaza(x, z) ? 0.25 : TOWN.seabedY(x, z));
  const entries = FACILITIES.map((f) => f.entry).filter(Boolean);
  const ss = streetscape?.debug;
  const partHit = (x, z, rad) => {
    if (!ss) return false;
    const b = ss.boxOf(x, z, 1, 0, rad * 2, rad * 2);
    const i0 = Math.floor((x - rad - 12) / 16), i1 = Math.floor((x + rad + 12) / 16);
    const j0 = Math.floor((z - rad - 12) / 16), j1 = Math.floor((z + rad + 12) / 16);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const o of ss.occ.get(i + ',' + j) || []) if (ss.overlaps(b, o, 0.02)) return true;
    return false;
  };
  const hubOk = (x, z, m) => !TOWN.HUB.ready || Math.hypot(x - TOWN.HUB.x, z - TOWN.HUB.z) > TOWN.HUB.r + m;
  const entryOk = (x, z, m) => entries.every((e) => Math.hypot(x - e.x, z - e.z) > m);
  // 埋めこんだシーン（Blender の通り・路地・店の前）の中：屋根の無い、歩ける床の上だけ（まわり m も同じなら）。床の高さを返す
  const embedFloor = (E, x, z, m) => {
    for (const [a, b] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) {
      if (E.sample(x + a, z + b) !== 'walk' || Number.isFinite(E.view.ceilAt(x + a, z + b))) return null;
    }
    return E.view.floorAt(x, z);
  };
  // 生えてよければ、根もとの高さを返す（だめなら null）
  // wall：建物からの距離（m）。soft：部品・入口までは見ない（海草の地図用に速く）
  const spotY = (x, z, wall, rad = 0.6, soft = false) => {
    if (TOWN.isInPlaza(x, z) || !hubOk(x, z, 2)) return null;
    if (!soft && (exteriorTop(x, z, 1.5) != null || !entryOk(x, z, 4))) return null;
    const E = embedAt(x, z, 0);
    if (E) return embedFloor(E, x, z, Math.max(1.2, Math.min(wall, 3)));
    if (TOWN.heightAt(x, z) > 0 || TOWN.distAt(x, z) < wall) return null;
    if (embedAt(x, z, 2)) return null; // シーンのふち（建物の外観がはみ出している）
    if (!soft && partHit(x, z, rad)) return null;
    return groundY(x, z);
  };

  // =============================================================
  //  昆布の林
  // =============================================================
  // 1本の形（高さ 1。インスタンスの縦の大きさ＝高さ m）。茎は細いリボン、葉は左右に互いちがいに出る
  // aB：葉の先ほど 1（葉のひらひら）
  function kelpGeometry() {
    const pos = [], nor = [], ab = [], idx = [];
    const add = (p, n, b) => { pos.push(...p); nor.push(...n); ab.push(b); return pos.length / 3 - 1; };
    // 茎（十字の2枚のリボン）
    for (const [ax, az] of [[1, 0], [0, 1]]) {
      const SEG = 6;
      let prev = null;
      for (let s = 0; s <= SEG; s++) {
        const y = s / SEG;
        const w = 0.05 * (1 - y * 0.5);
        const a = add([-ax * w, y, -az * w], [az, 0, ax], 0);
        const b = add([ax * w, y, az * w], [az, 0, ax], 0);
        if (prev) idx.push(prev[0], prev[1], b, prev[0], b, a);
        prev = [a, b];
      }
    }
    // 葉：根もとは茎、先は外へ、少し上向き。細長く、先がとがる
    const LEAVES = 11;
    for (let k = 0; k < LEAVES; k++) {
      const y0 = 0.1 + (k / LEAVES) * 0.86;
      const ang = k * 2.4 + Math.sin(k * 7.1) * 0.6;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const len = 0.42 + Math.sin(k * 3.7) * 0.1 + (1 - y0) * 0.15; // 下の葉ほど長い
      const wid = 0.2 + Math.sin(k * 5.3) * 0.04;
      const SEG = 3;
      let prev = null;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        const d = t * len;
        const y = y0 + Math.pow(t, 1.4) * 0.16; // 根もとは横、先は上へ（浮いてなびく）
        const w = wid * Math.sin(Math.min(1, t * 1.25 + 0.15) * Math.PI) * 0.5 + 0.01;
        const cx = dx * d, cz = dz * d;
        const rf = Math.sin(t * 11 + k) * 0.006 * t; // 葉のふちのフリル
        const a = add([cx - dz * w, y + rf, cz + dx * w], [0, 1, 0], t);
        const b = add([cx + dz * w, y - rf, cz - dx * w], [0, 1, 0], t);
        if (prev) idx.push(prev[0], prev[1], b, prev[0], b, a);
        prev = [a, b];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(ab, 1));
    g.setIndex(idx);
    return g;
  }

  const kelpMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  kelpMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time;
    sh.uniforms.uCur = curU;
    sh.vertexShader =
      'attribute float aB;\nattribute float aPh;\nuniform float uT;\nuniform vec2 uCur;\nvarying float vKH;\nvarying float vKD;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        /* glsl */ `
        vec4 kw = vec4(transformed, 1.0);
        float kH = 10.0;
        vec3 kB = vec3(0.0);
        #ifdef USE_INSTANCING
          kw = instanceMatrix * kw;
          kH = length(instanceMatrix[1].xyz);
          kB = instanceMatrix[3].xyz;
        #endif
        float ky = clamp(position.y, 0.0, 1.0);
        float ks = pow(ky, 1.5);
        // 流れでなびく（林ごとに少しずれる）＋ゆっくり回るゆれ
        float gust = 0.65 + 0.35 * sin(uT * 0.33 + kB.x * 0.035 + kB.z * 0.025);
        vec2 sw = uCur * gust * ks * kH * 0.11
                + vec2(sin(uT * 0.8 + aPh * 6.28 + ky * 2.6), cos(uT * 0.63 + aPh * 4.1 + ky * 2.1)) * ks * kH * 0.045;
        kw.xz += sw;
        kw.y -= dot(sw, sw) / (2.2 * max(kH, 1.0));
        // 葉の先のひらひら
        // 葉は流れの下手へそろってなびき、先がひらひら
        kw.xz += aB * aB * uCur * (0.9 + 0.4 * sin(uT * 1.1 + aPh * 6.0 + ky * 4.0)) * 0.9;
        kw.xyz += aB * vec3(sin(uT * 2.1 + aPh * 9.0 + ky * 7.0), 0.5 * sin(uT * 1.7 + aPh * 5.0 + ky * 5.0), cos(uT * 1.9 + aPh * 7.0 + ky * 6.0)) * 0.2;
        vec4 mvPosition = viewMatrix * modelMatrix * kw;
        gl_Position = projectionMatrix * mvPosition;
        vKH = ky;
        vKD = length((modelMatrix * kw).xyz - cameraPosition);
        `,
      );
    sh.fragmentShader =
      'varying float vKH;\nvarying float vKD;\n' +
      sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vKD < 0.8) discard;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.45 + 0.8 * vKH;')
        .replace(
          '#include <emissivemap_fragment>',
          // 夜でも形がわかるように、上のほう（月明かりの届く所）がうっすら明るい
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (0.08 + 0.24 * vKH * vKH);',
        );
  };
  kelpMat.customProgramCacheKey = () => 'yk-kelp';

  const kelpGeo = kelpGeometry();
  const stalks = []; // { x, y, z, h, w, rot, col }
  const col = new THREE.Color();
  const addStalk = (x, y, z, h, w, c) => stalks.push({ x, y: y - 0.15, z, h, w, rot: r() * Math.PI * 2, c, ph: r() });
  const groves = []; // 林ごと { x, z, rad, y（根もと）, top（上のほうの葉先の高さ）, n, inScene }：ラッコが林の上で浮かぶ（wildlife.js）
  // 林：ひらけた所ほど選ばれやすく、高い
  {
    const E = TOWN.BOUNDS;
    const want = KELP.groves[M];
    let made = 0;
    for (let tries = 0; tries < want * 40 && made < want; tries++) {
      const x = rand(E.xMin - 15, E.xMax + 15);
      const z = rand(E.zMin - 15, E.zMax + 15);
      const d = TOWN.distAt(x, z);
      const Z = seaOf(x, z);
      const inScene = !!embedAt(x, z, 0);
      // 道のまん中には生やさない：壁から Z.open m 以上ひらけた所（空き地・広場のまわり・街の外）だけ
      if (!inScene && d < Z.open) continue;
      if (r() > Math.min(1, Z.grove * (0.35 + 0.65 * Math.min(1, Math.max(0, (d - 4) / 14))))) continue;
      if (spotY(x, z, 3.5, 1.2) == null) continue;
      made++;
      const n = Math.round(rand(KELP.perGrove[0], KELP.perGrove[1]) * (mobile ? 0.7 : 1));
      const rad = Math.min(rand(2.5, 6.5), Math.max(2, d - 3)); // 林が道へはみ出さないように
      const c0 = Z.colors[Math.floor(r() * Z.colors.length)];
      const first = stalks.length;
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2;
        const q = Math.sqrt(r()) * rad;
        const px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
        const py = spotY(px, pz, 1.8, 0.4);
        if (py == null) continue;
        const dd = inScene ? 3 : TOWN.distAt(px, pz);
        const h = Math.min(inScene ? 9 : KELP.height[1], rand(KELP.height[0], 9) + Math.min(dd, 22) * rand(0.2, 0.42));
        col.set(r() < 0.75 ? c0 : Z.colors[Math.floor(r() * Z.colors.length)]).offsetHSL(rand(-0.02, 0.02), 0, rand(-0.06, 0.06));
        addStalk(px, py, pz, h, rand(0.8, 1.35), col.clone());
      }
      const mine = stalks.slice(first);
      if (mine.length >= 3) {
        const tops = mine.map((s) => s.y + s.h).sort((a, b) => a - b);
        const tips = mine.slice().sort((a, b) => b.y + b.h - (a.y + a.h)).slice(0, 3); // いちばん高い 3 本（ラッコがその先に浮かぶ）
        groves.push({ x, z, rad, y: mine.reduce((a, s) => a + s.y, 0) / mine.length, top: tops[Math.floor(tops.length * 0.75)], tips, n: mine.length, inScene });
      }
    }
  }
  // 壁ぎわ：壁にそって細い昆布（ビルの高さより低く）
  {
    const fr = TOWN.FRONTAGES;
    const want = KELP.wall[M];
    let made = 0;
    for (let tries = 0; tries < want * 8 && made < want; tries++) {
      const f = fr[Math.floor(r() * fr.length)];
      const along = (r() - 0.5) * (f.len || 4);
      const off = rand(0.6, 1.3); // 壁にそって（道のまん中へ出さない）
      const x = f.x - f.nz * along + f.nx * off;
      const z = f.z + f.nx * along + f.nz * off;
      if (spotY(x, z, 0.5, 0.35) == null) continue;
      const n = 1 + Math.floor(r() * 3);
      const ZC = seaOf(x, z).colors;
      const c0 = ZC[Math.floor(r() * ZC.length)];
      for (let k = 0; k < n; k++) {
        const px = x - f.nz * (k * 0.7) + f.nx * rand(-0.2, 0.2);
        const pz = z + f.nx * (k * 0.7) + f.nz * rand(-0.2, 0.2);
        const py = spotY(px, pz, 0.5, 0.35);
        if (py == null) continue;
        col.set(c0).offsetHSL(0, 0, rand(-0.06, 0.04));
        addStalk(px, py, pz, Math.min((f.h || 10) * 0.8, rand(3, 8.5)), rand(0.6, 0.9), col.clone());
        made++;
      }
    }
  }
  // 64m のマスごとにまとめる
  const cells = new Map();
  for (const s of stalks) {
    const key = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL);
    (cells.get(key) || cells.set(key, []).get(key)).push(s);
  }
  const kelpMeshes = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  for (const list of cells.values()) {
    const geo = kelpGeo.clone();
    const ph = new Float32Array(list.length);
    list.forEach((s, i) => (ph[i] = s.ph));
    geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
    const mesh = new THREE.InstancedMesh(geo, kelpMat, list.length);
    let cx = 0, cz = 0;
    list.forEach((s, i) => {
      q.setFromAxisAngle(yAxis, s.rot);
      m4.compose(p.set(s.x, s.y, s.z), q, sc.set(s.w * (0.8 + s.h / 12), s.h, s.w * (0.8 + s.h / 12)));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, s.c);
      cx += s.x / list.length;
      cz += s.z / list.length;
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 6; // ゆれる分
    mesh.name = 'kelp';
    mesh.userData.c = new THREE.Vector2(cx, cz);
    group.add(mesh);
    kelpMeshes.push(mesh);
  }

  // =============================================================
  //  海草の原・泡の柱で使う「海底の地図」（1m ごと。R：海草の濃さ / G：海底の高さ / B：泡が出てよいか）
  // =============================================================
  const GW = TOWN.GRID.w, GH = TOWN.GRID.h, X0 = TOWN.GRID.x0, Z0 = TOWN.GRID.z0;
  const mapData = new Float32Array(GW * GH * 4);
  const noise = (x, z) =>
    (Math.sin(x * 0.071 + Math.sin(z * 0.053) * 2.3) * 0.5 + 0.5) * 0.6 + (Math.sin(z * 0.089 - x * 0.031 + Math.sin(x * 0.12) * 1.4) * 0.5 + 0.5) * 0.4;
  for (let j = 0; j < GH; j++) {
    for (let i = 0; i < GW; i++) {
      const x = X0 + i + 0.5, z = Z0 + j + 0.5;
      const o = (j * GW + i) * 4;
      mapData[o + 1] = groundY(x, z);
      const E = embedAt(x, z, 0);
      if (!E && (TOWN.heightAt(x, z) > 0 || TOWN.distAt(x, z) < 0.6)) continue;
      const y = spotY(x, z, 0.6, 0, true);
      if (y == null) continue;
      mapData[o + 1] = y;
      const d = E ? 4 : TOWN.distAt(x, z);
      const n = noise(x, z);
      // 草原：ところどころ（まだらに）。壁ぎわの帯にも少し
      let g = Math.max(0, Math.min(1, (n - 0.5) / 0.18)) * (0.45 + 0.55 * Math.min(1, d / 10));
      if (d < 2.4) g = Math.max(g, 0.55 * Math.max(0, Math.min(1, (n - 0.3) / 0.2)));
      // 道：車道（壁から 2.8〜10m）は、アスファルトの割れ目に少しだけ（道の形が見えるように）。広い空き地はそのまま
      if (!E && d >= 2.8 && d < 10) g *= 0.12 + 0.88 * Math.max(0, (d - 8) / 2);
      mapData[o] = Math.min(1, g * (E ? 1 : seaOf(x, z).grass));
      mapData[o + 2] = d > 3 ? 1 : 0;
    }
  }
  // 入口・外観の建物のまわりは、地図からも消す
  const clearDisk = (cx, cz, rad) => {
    for (let j = Math.floor(cz - rad - Z0); j <= Math.ceil(cz + rad - Z0); j++)
      for (let i = Math.floor(cx - rad - X0); i <= Math.ceil(cx + rad - X0); i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        if (Math.hypot(X0 + i + 0.5 - cx, Z0 + j + 0.5 - cz) > rad) continue;
        mapData[(j * GW + i) * 4] = 0;
        mapData[(j * GW + i) * 4 + 2] = 0;
      }
  };
  for (const e of entries) clearDisk(e.x, e.z, 3);
  const mapTex = new THREE.DataTexture(mapData, GW, GH, THREE.RGBAFormat, THREE.FloatType);
  mapTex.minFilter = mapTex.magFilter = THREE.NearestFilter;
  mapTex.needsUpdate = true;
  const MAP_GLSL = /* glsl */ `
    uniform sampler2D uMap;
    uniform vec4 uGrid; // x0, z0, w, h
    vec4 seaMap(vec2 xz) {
      vec2 g = xz - uGrid.xy - 0.5;
      ivec2 i = ivec2(floor(g));
      vec2 f = fract(g);
      ivec2 mx = ivec2(uGrid.zw) - 1;
      vec4 a = texelFetch(uMap, clamp(i, ivec2(0), mx), 0);
      vec4 b = texelFetch(uMap, clamp(i + ivec2(1, 0), ivec2(0), mx), 0);
      vec4 c = texelFetch(uMap, clamp(i + ivec2(0, 1), ivec2(0), mx), 0);
      vec4 d = texelFetch(uMap, clamp(i + ivec2(1, 1), ivec2(0), mx), 0);
      vec4 v = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      vec4 n = texelFetch(uMap, clamp(ivec2(floor(g + 0.5)), ivec2(0), mx), 0); // 濃さ・泡はとなりと混ぜない
      bool out_ = g.x < 0.0 || g.y < 0.0 || g.x > uGrid.z - 1.0 || g.y > uGrid.w - 1.0;
      return out_ ? vec4(0.0, v.y, 0.0, 0.0) : vec4(n.x, v.y, n.z, 0.0);
    }
    vec2 wrapBox(vec2 o, vec2 cam, float box) { return cam + mod(o - cam + box * 0.5, box) - box * 0.5; }
  `;
  const mapU = { uMap: { value: mapTex }, uGrid: { value: new THREE.Vector4(X0, Z0, GW, GH) } };

  // =============================================================
  //  海草の原
  // =============================================================
  let grass = null;
  {
    // 1株＝7枚の細い葉（高さ 1、根もとが原点）
    const pos = [], nor = [], idx = [];
    for (let k = 0; k < 7; k++) {
      const a = k * 2.3 + 0.4;
      const ox = Math.cos(a) * 0.12 * (k % 3), oz = Math.sin(a) * 0.12 * (k % 3);
      const h = 0.55 + ((k * 37) % 10) / 20;
      const lean = 0.12 + (k % 4) * 0.05;
      const dx = Math.cos(a * 1.7), dz = Math.sin(a * 1.7);
      const SEG = 4;
      let prev = null;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        const w = 0.035 * (1 - t * 0.85);
        const x = ox + Math.cos(a) * lean * t * t, z = oz + Math.sin(a) * lean * t * t, y = t * h;
        pos.push(x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w);
        nor.push(0, 1, 0, 0, 1, 0);
        const i = pos.length / 3 - 2;
        if (prev != null) idx.push(prev, prev + 1, i + 1, prev, i + 1, i);
        prev = i;
      }
    }
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    base.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    base.setIndex(idx);
    const geo = new THREE.InstancedBufferGeometry().copy(base);
    const N = GRASS.n[M];
    const off = new Float32Array(N * 4); // ox, oz, 大きさ, 向き
    const ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      off.set([r() * GRASS.box, r() * GRASS.box, rand(0.55, 1.3), r() * Math.PI * 2], i * 4);
      ph[i] = r();
    }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
    geo.instanceCount = N;
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, mapU, { uT: time, uCam: camU, uCur: curU, uBox: { value: GRASS.box }, uBase: grassU.base, uTip: grassU.tip });
      sh.vertexShader =
        'attribute vec4 aOff;\nattribute float aPh;\nuniform float uT;\nuniform vec3 uCam;\nuniform vec2 uCur;\nuniform float uBox;\nvarying float vGY;\nvarying float vGV;\n' +
        MAP_GLSL +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          /* glsl */ `
          vec2 wxz = wrapBox(aOff.xy, uCam.xz, uBox);
          vec4 sm = seaMap(wxz);
          // 四角のふちと、生えない所では小さく（パッと出たり消えたりしないように）
          vec2 e = abs(wxz - uCam.xz) / uBox;
          float edge = 1.0 - smoothstep(0.36, 0.5, max(e.x, e.y));
          float dens = smoothstep(aPh * 0.9, aPh * 0.9 + 0.1, sm.x);
          float s = aOff.z * dens * edge;
          float c = cos(aOff.w), sn = sin(aOff.w);
          vec3 transformed = vec3(c * position.x - sn * position.z, position.y, sn * position.x + c * position.z) * vec3(s, s * (0.7 + sm.x * 0.6), s);
          float ty = position.y;
          vec2 sw = uCur * (0.5 + 0.5 * sin(uT * 0.9 + wxz.x * 0.15 + wxz.y * 0.1)) * 0.35 + vec2(sin(uT * 1.6 + aPh * 20.0), cos(uT * 1.3 + aPh * 17.0)) * 0.12;
          transformed.xz += sw * ty * ty * s;
          transformed += vec3(wxz.x, sm.y - 0.04, wxz.y);
          vGY = ty;
          vGV = aPh;
          `,
        );
      sh.fragmentShader =
        'uniform vec3 uBase;\nuniform vec3 uTip;\nvarying float vGY;\nvarying float vGV;\n' +
        sh.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(uBase, uTip, clamp(vGY * 1.2, 0.0, 1.0)) * (0.8 + 0.4 * vGV);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.16;');
    };
    mat.customProgramCacheKey = () => 'yk-grass';
    grass = new THREE.Mesh(geo, mat);
    grass.frustumCulled = false;
    grass.name = 'seagrass';
    group.add(grass);
  }

  // =============================================================
  //  泡の柱
  // =============================================================
  {
    const K = VENT.n[M], P = VENT.per;
    const pos = new Float32Array(K * P * 3);
    const a1 = new Float32Array(K * P * 4); // 柱の ox, oz, 柱の種, 泡の順番(0〜1)
    for (let k = 0; k < K; k++) {
      const ox = r() * VENT.box, oz = r() * VENT.box, sd = r();
      for (let i = 0; i < P; i++) a1.set([ox, oz, sd, (i + r() * 0.6) / P], (k * P + i) * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aV', new THREE.BufferAttribute(a1, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...mapU, uT: time, uCam: camU, uBox: { value: VENT.box }, uRise: { value: VENT.rise }, uVH: { value: 600 } },
      vertexShader:
        MAP_GLSL +
        /* glsl */ `
        attribute vec4 aV;
        uniform float uT; uniform vec3 uCam; uniform float uBox; uniform float uRise; uniform float uVH;
        varying float vA;
        void main(){
          vec2 b = wrapBox(aV.xy, uCam.xz, uBox);
          vec4 sm = seaMap(b);
          // 泡の柱は、ときどき止まる（いつも同じ所から出つづけない）
          float on = smoothstep(-0.2, 0.3, sin(uT * 0.11 + aV.z * 40.0));
          float t = fract(aV.w + uT * (0.07 + aV.z * 0.03));
          float y = sm.y + t * uRise * (0.7 + aV.z * 0.6);
          vec3 p = vec3(b.x, y, b.y);
          p.x += sin(t * 9.0 + aV.w * 30.0 + uT * 2.0) * 0.12 * t + t * t * 1.2;
          p.z += cos(t * 8.0 + aV.w * 25.0 + uT * 1.7) * 0.12 * t + t * t * 0.5;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vec2 e = abs(b - uCam.xz) / uBox;
          float vis = sm.z * on * (1.0 - smoothstep(0.38, 0.5, max(e.x, e.y))) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.8, 1.0, t));
          float size = (0.06 + 0.1 * fract(aV.w * 13.7)) * (1.0 + t * 0.8);
          gl_PointSize = vis > 0.01 ? size * uVH * projectionMatrix[1][1] * 0.5 / max(-mv.z, 0.5) : 0.0;
          vA = vis;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          if (r > 1.0) discard;
          float ring = smoothstep(0.65, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));
          float hi = smoothstep(0.35, 0.0, length(d - vec2(-0.16, -0.16)));
          gl_FragColor = vec4(vec3(0.62, 0.88, 1.0) * (ring * 0.55 + hi * 0.7 + 0.06) * vA, 1.0);
        }
      `,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.name = 'vent-streams';
    group.add(pts);
    group.userData.ventMat = mat;
  }

  console.info(`[seabed] 昆布 ${stalks.length} 本（${kelpMeshes.length} マス）、海草 ${GRASS.n[M]} 株、泡の柱 ${VENT.n[M]} 本`);

  const VIEW = 150;
  return {
    group,
    kelpCount: stalks.length,
    moodU: grassU,
    groves,
    // 昆布 1 本（groves[].tips の 1 つ）の先が、いまどこにあるか（昆布のシェーダーと同じ式）
    kelpTip(out, s, t) {
      const h = s.h;
      const gust = 0.65 + 0.35 * Math.sin(t * 0.33 + s.x * 0.035 + s.z * 0.025);
      const sx = CURRENT.x * gust * h * 0.11 + Math.sin(t * 0.8 + s.ph * 6.28 + 2.6) * h * 0.045;
      const sz = CURRENT.y * gust * h * 0.11 + Math.cos(t * 0.63 + s.ph * 4.1 + 2.1) * h * 0.045;
      return out.set(s.x + sx, s.y + h - (sx * sx + sz * sz) / (2.2 * Math.max(h, 1)), s.z + sz);
    },
    CURRENT,
    setViewport(h) {
      group.userData.ventMat.uniforms.uVH.value = h;
    },
    update(t, camPos) {
      time.value = t;
      camU.value.copy(camPos);
      for (const m of kelpMeshes) m.visible = Math.hypot(m.userData.c.x - camPos.x, m.userData.c.y - camPos.z) < VIEW;
    },
  };
}
