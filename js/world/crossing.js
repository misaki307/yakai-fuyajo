// =============================================================
//  歓楽街の入口：ネオン交差点（Yakai_Neon_Crossing-3.blend の建物・小物を、実際の地図の通りに組みこむ）
//  部品は tools/crossing_to_glb.py → models/assets/crossing.glb（C01〜C14）。置くのは streetscape.js（ほかのビルと同じ描き方）
//
//  歩く順に（2026-12-15 に決めた割りふり）：
//  ① 大通り（南の幅 44m の通り）から北へ入る交差点
//     ・北西の角：角のビル C09（21.6m）。正面はメイン通り、もう一つの店先は大通りに向ける。大通り側は 4m 引っこめて店先の前をあける
//       角の歩道に、点字ブロックの舗装 C10＋珊瑚の植え込み C12、少しはなして街灯 C11
//     ・目印の全面LEDビル C01（45m）は、交差点から 35m 北の西の角（区画の南東の角）に 2m 引っこめて建てる。
//       大通りを歩いているうちは、手前の区画（C09 と通りのビル）にかくれて上のほうだけが見え、交差点に出るとメイン通りの先に全体が見える
//     ・北東はとがった区画の先：街灯と舗装だけ（植え込みは置かない＝角ごとに組み合わせを変える）
//  ② メイン通り（幅 23m。入口は 16m としぼってから広がる）
//     ・東側：ゲーセン C03（10m・3.5m 引っこめた店先に、景品機 C06・音ゲー C04・対戦台 C05 を、画面を歩道に向けて入口の左右に）
//       → 通りのビル1棟 → 背の高い雑居ビル C13（39m・通りの線にそろえる）→ 脇道の角
//     ・西側：LEDビル → 通りのビル。中ほどに街灯 1本（等間隔に並べない）
//     ・通りの先（脇道をこえた東側）に段々のオフィス C02（42m・4m 引っこめる）。歩くにつれて正面に見えてくる
//  ③ 脇道（メイン通りから東へ。幅 7.5m を、向かい合う店で 5.5m にしぼる）
//     ・入ってすぐ左（北側）に階段 C08（奥へ上がる。壁に 0.8m 寄せる）、その先にバー（B13_Bar）、
//       右（南側）は雑居ビルの横の壁に珊瑚 C14、奥に居酒屋 C07（のれん側を脇道に向けて 1m 張りだす）と、入口の脇に植え込み
//     ・脇道のつきあたり（向かいの通りの向こう）に、低い居酒屋とちょうちんの飲み屋（N02・B20）。暖かい灯りが奥に見える
//  色・素材は街のほかのビルと同じ描き方（streetscape.js の toRetro）。違いは通りの幅・建物の高さ・灯り・見通しで出す
// =============================================================
import * as THREE from 'three';

// 通りの壁の線：p 壁の上の1点、t 壁にそった向き、n 通りのほうを向く向き（どれも実際の地図の壁 FRONTAGES から測った）
const MAIN_E = { p: [121.1, 208.1], t: [0.3585, -0.9335], n: [-0.9335, -0.3585] }; // メイン通りの東の壁（とがった区画の西の面）。s は北へ
const MAIN_W = { p: [117.6, 152.2], t: [0.3585, -0.9335], n: [0.9335, 0.3585] }; // メイン通りの西の壁（大きな区画の東の面）
const NW_BLK = { p: [104.6, 204.5], t: [0.3585, -0.9335], n: [0.9335, 0.3585] }; // 交差点の北西の区画の東の面
const SIDE_S = { p: [142.2, 153.1], t: [0.9683, 0.2496], n: [0.2496, -0.9683] }; // 脇道の南の壁（s は東へ。s=0 がメイン通りとの角）
const SIDE_N = { p: [158.0, 148.2], t: [0.9477, 0.3192], n: [-0.3192, 0.9477] }; // 脇道の北の壁
const END_W = { p: [175.9, 156.5], t: [0.361, -0.9326], n: [-0.9326, -0.361] }; // 脇道のつきあたり（向かいの通りの向こうの壁）

// 壁の線の上 s の所から、区画の中へ b m（b がマイナスなら通りへ出る）
const at = (L, s, b) => [L.p[0] + L.t[0] * s - L.n[0] * b, L.p[1] + L.t[1] * s - L.n[1] * b];
const yawOf = (v) => Math.atan2(v[0], v[1]); // モデルの +z（正面）を v に向ける
// v を、通りの向き t のほうへ deg 度まわした向き（機械の画面を、歩いてくる人のほうへ少し向ける）
const turn = (v, t, deg) => {
  const a = (deg * Math.PI) / 180;
  const x = v[0] * Math.cos(a) + t[0] * Math.sin(a);
  const z = v[1] * Math.cos(a) + t[1] * Math.sin(a);
  const l = Math.hypot(x, z);
  return [x / l, z / l];
};

// 部品の大きさ（models/assets/crossing.json と、使う街の部品）
const SIZE = {
  C01_LED_Tower: [8.7, 7.8, 45.05],
  C02_Stepped_Office: [10.0, 8.0, 42.46],
  C03_Arcade: [8.15, 10.04, 10.0],
  C04_Rhythm_Cabinet: [1.3, 1.28, 2.3],
  C05_Fighter_Cabinet: [1.4, 1.41, 1.65],
  C06_Claw_Cabinet: [1.72, 1.63, 2.05],
  C07_Izakaya: [5.69, 5.22, 7.2],
  C08_Stairs: [3.42, 5.44, 3.2],
  C09_Corner_Building: [14.69, 14.55, 21.6],
  C10_Paving_Ring: [2.47, 2.4, 0.24],
  C11_Street_Lamp: [1.6, 3.2, 4.5],
  C12_Coral_Planter: [1.03, 1.6, 1.6],
  C13_Neon_Tenant: [17.63, 16.95, 39.0],
  C14_Wall_Coral: [1.9, 3.02, 2.7],
  B13_Bar: [4.7, 6.065, 3.78],
  B20_Izakaya_Lanterns: [4.42, 5.88, 3.6],
  N02_Seabed_Izakaya: [4.73, 5.43, 6.3],
};

// ---------- 置くもの ----------
// kind：'bld' 建物（ほかのビルを重ねない・当たり判定） / 'prop' 小物（当たり判定は低い箱） / 'deco' 飾り（当たり判定なし）
// 建物は「壁の線 L の s の所に、正面を通りに向けて、front m 引っこめて」置く（front がマイナスなら張りだす）
const PIECES = [];
const building = (name, L, s, front, extra = {}) => {
  const [w, d, h] = SIZE[name];
  const [x, z] = at(L, s, front + d / 2);
  PIECES.push({ name, x, z, yaw: yawOf(L.n), w, d, h, kind: 'bld', ...extra });
};
const prop = (name, x, z, yaw, kind = 'prop', extra = {}) => {
  const [w, d, h] = SIZE[name];
  PIECES.push({ name, x, z, yaw, w, d, h, kind, ...extra });
};

// ① 交差点
building('C09_Corner_Building', NW_BLK, -6.95 + 14.69 / 2, 0); // 北西の角。南のはしを区画の角（s=-6.95）に
building('C01_LED_Tower', MAIN_W, -27.34 + 1.5 + 8.7 / 2, 2.0, { tall: true }); // 区画の南東の角（s=-27.34）から 1.5m、通りから 2m 引っこめる
{
  const [x, z] = at(NW_BLK, -10.2, -1.9);
  prop('C10_Paving_Ring', x, z, yawOf(NW_BLK.n), 'deco');
  prop('C12_Coral_Planter', x, z, yawOf(NW_BLK.n) + 0.35); // 舗装の輪の中に植え込み
}
{
  const [x, z] = at(NW_BLK, -7.6, -3.4);
  prop('C11_Street_Lamp', x, z, yawOf(NW_BLK.t)); // 腕は通りにそって
}
{
  const TIP = [121.4, 214.4]; // とがった区画の先
  prop('C11_Street_Lamp', TIP[0] + MAIN_E.n[0] * 1.6 + MAIN_E.t[0] * 1.2, TIP[1] + MAIN_E.n[1] * 1.6 + MAIN_E.t[1] * 1.2, yawOf(MAIN_E.t) + 0.45); // 向きを北西の角と変えて
  prop('C10_Paving_Ring', TIP[0] + 1.5, TIP[1] + 2.6, yawOf(MAIN_E.n) + 0.2, 'deco'); // 大通り側。街灯とは少しずらして
}
// ② メイン通り：ゲーセンと店先の機械（入口は s=24.45〜27.75。機械は入口の左右に、背中を店の壁に）
building('C03_Arcade', MAIN_E, 26.1, 3.5, { forecourt: [21.3, 31.9] });
{
  const front = 3.5 - 0.22; // 店の壁から 0.22m 前
  const put = (name, s, deg) => {
    const [, d] = SIZE[name];
    const [x, z] = at(MAIN_E, s, front - d / 2);
    prop(name, x, z, yawOf(turn(MAIN_E.n, [-MAIN_E.t[0], -MAIN_E.t[1]], deg)));
  };
  put('C06_Claw_Cabinet', 23.15, 12); // 景品機：交差点から歩いてくる人のほうへ少し
  put('C04_Rhythm_Cabinet', 28.65, 6);
  put('C05_Fighter_Cabinet', 30.85, -18); // 対戦台は北から来る人のほうへ
  const [px, pz] = at(MAIN_E, 21.75, 3.5 - 0.9);
  prop('C12_Coral_Planter', px, pz, yawOf(MAIN_E.t) + 0.12); // 店先の南のはし（入口の脇）
}
building('C13_Neon_Tenant', MAIN_E, 58.9 - 0.3 - 17.63 / 2, 0, { tall: true, clearNorth: true });
building('C02_Stepped_Office', MAIN_E, 88, 4.0, { tall: true, forecourt: [82.5, 93.5] });
{
  const [x, z] = at(MAIN_W, 4.5, -1.3);
  prop('C11_Street_Lamp', x, z, yawOf(MAIN_W.t) + Math.PI); // 西側の中ほどに1本だけ
}
// ③ 脇道
{
  // 階段：北の壁ぞい。低いほう（正面）をメイン通り側（西）に向け、奥（東）へ上がる。壁に 0.8m 寄せる
  const [w, d] = SIZE.C08_Stairs;
  const [x, z] = at(SIDE_N, -6.3, 0.8 - w / 2);
  PIECES.push({ name: 'C08_Stairs', x, z, yaw: yawOf([-SIDE_N.t[0], -SIDE_N.t[1]]), w, d, h: SIZE.C08_Stairs[2], kind: 'prop' });
}
building('B13_Bar', SIDE_N, 1.6, -1.0, { warm: true }); // 階段の上がった先にバー。1m 張りだす
building('C07_Izakaya', SIDE_S, 17.5 + 5.69 / 2, -0.4, { warm: true }); // 居酒屋：のれん側を脇道へ張りだす
{
  // のれんを、脇道の入口（西）から来る人のほうへ 18° 向ける（真横に向けると、入口からは横の壁しか見えない）
  const p = PIECES[PIECES.length - 1];
  p.yaw = yawOf(turn(SIDE_S.n, [-SIDE_S.t[0], -SIDE_S.t[1]], 18));
}
{
  const [x, z] = at(SIDE_S, 24.0, -1.65);
  prop('C12_Coral_Planter', x, z, yawOf(SIDE_S.n) - 0.2); // 居酒屋の入口の東の脇（区画の角）
  const [x2, z2] = at(MAIN_E, 60.1, -1.2);
  prop('C12_Coral_Planter', x2, z2, yawOf(MAIN_E.n) + 0.7); // 脇道の入口の角
}
building('N02_Seabed_Izakaya', END_W, -2.3, 0, { warm: true }); // つきあたり：居酒屋と、ちょうちんの飲み屋を並べて（低い暖かい灯りが奥に）
building('B20_Izakaya_Lanterns', END_W, 2.35, 0.4, { warm: true });

// 壁に付く珊瑚：モデルの -x を壁の外へ向ける（壁の中に少しうめる）
const wallCoral = (cx, cz, out, y) => PIECES.push({ name: 'C14_Wall_Coral', x: cx, z: cz, y, yaw: Math.atan2(out[1], -out[0]), w: 1.9, d: 3.02, h: 2.7, kind: 'deco' });
{
  // 雑居ビル C13 の、脇道に面した横の壁
  const C = PIECES.find((p) => p.name === 'C13_Neon_Tenant');
  const out = MAIN_E.t;
  wallCoral(C.x + out[0] * (C.w / 2 + 0.5) + MAIN_E.n[0] * 4.4, C.z + out[1] * (C.w / 2 + 0.5) + MAIN_E.n[1] * 4.4, out, 3.2); // 正面から 4m の所
  // 角のビル C09 の、大通りに面した壁の高い所
  const K = PIECES.find((p) => p.name === 'C09_Corner_Building');
  const o2 = [-NW_BLK.t[0], -NW_BLK.t[1]];
  wallCoral(K.x + o2[0] * (K.w / 2 + 0.5) - NW_BLK.n[0] * 3, K.z + o2[1] * (K.w / 2 + 0.5) - NW_BLK.n[1] * 3, o2, 8.5);
}

// ---------- 空けておく場所（引っこめた店先・ビルの横の通路）：元の建物の当たり判定を消し、ほかの小物も置かない ----------
// { L, s0, s1, b0, b1 }：壁の線 L の s0〜s1、区画の中へ b0〜b1 m
const CLEARS = [
  { L: NW_BLK, s0: -13, s1: -6.95, b0: -0.5, b1: 14.8 }, // 角のビルの大通り側（店先の前）
  { L: MAIN_W, s0: -27.9, s1: -16.6, b0: -0.5, b1: 2.0 }, // LEDビルの前
  { L: MAIN_W, s0: -27.9, s1: -25.8, b0: -0.5, b1: 10.2 }, // LEDビルの南（横の通りからロビーが見えるように）
  { L: MAIN_E, s0: 21.3, s1: 31.9, b0: -0.5, b1: 3.5 }, // ゲーセンの店先
  { L: MAIN_E, s0: 58.6, s1: 62.0, b0: -0.5, b1: 17.5 }, // 雑居ビルと脇道のあいだ（元の区画のふちのすき間）
  { L: MAIN_E, s0: 82.5, s1: 93.5, b0: -0.5, b1: 4.0 }, // 段々のオフィスの前
];

// 長方形（中心・横向き u・幅 w・奥行き d）
const rectOf = (x, z, yaw, w, d) => ({ x, z, ux: Math.cos(yaw), uz: -Math.sin(yaw), w, d }); // モデルの +x の向き
const clearRect = (C) => {
  const [x, z] = at(C.L, (C.s0 + C.s1) / 2, (C.b0 + C.b1) / 2);
  return { x, z, ux: C.L.t[0], uz: C.L.t[1], w: C.s1 - C.s0, d: C.b1 - C.b0 };
};
const inRect = (R, x, z, m = 0) => {
  const dx = x - R.x;
  const dz = z - R.z;
  const a = dx * R.ux + dz * R.uz;
  const b = -dx * R.uz + dz * R.ux;
  return Math.abs(a) <= R.w / 2 + m && Math.abs(b) <= R.d / 2 + m;
};
const RECTS = PIECES.map((p) => rectOf(p.x, p.z, p.yaw, p.w, p.d));
const CLEAR_RECTS = CLEARS.map(clearRect);

// 店先の前（forecourt）も、ほかのビルを建てない場所
for (const p of PIECES) {
  if (!p.forecourt) continue;
  const [s0, s1] = p.forecourt;
  CLEAR_RECTS.push(clearRect({ L: p.name === 'C03_Arcade' || p.name === 'C02_Stepped_Office' ? MAIN_E : MAIN_W, s0, s1, b0: -0.5, b1: 4.0 }));
}

export const CROSSING = { PIECES, CLEAR_RECTS, RECTS };

// (x, z) に交差点の物・空けておく場所が無いか（街の小物・電柱・看板を重ねないため）
export function crossingFree(x, z, m = 0.6) {
  for (let i = 0; i < PIECES.length; i++) if (inRect(RECTS[i], x, z, m)) return false;
  for (const R of CLEAR_RECTS) if (inRect(R, x, z, m * 0.5)) return false;
  return true;
}
// 交差点の背の高い建物の近くか（ほかのタワーを近くに建てない・ビルを縦にのばさない＝目印をうもれさせない）
export function crossingNear(x, z, R) {
  return PIECES.some((p) => p.tall && Math.hypot(p.x - x, p.z - z) < R);
}
// 交差点の近くの通りか（ここの通りだけ、ビル選びの乱数を別にする＝街のほかの通りの並びを変えない）
export function crossingArea(x, z, R = 30) {
  return PIECES.some((p) => p.kind === 'bld' && Math.hypot(p.x - x, p.z - z) < R + Math.max(p.w, p.d) / 2);
}

// ---------- 地図を書きかえる（ビルを並べる前に1回） ----------
// ・建物と小物の足もとは、その高さの「建物」に（当たり判定・道順）。壁に付く飾り・舗装はさわらない
// ・空けておく場所は、元の建物を消して地面に
export function applyCrossingGround(TOWN) {
  const { x0, z0, w: GW, h: GH } = TOWN.GRID;
  const H = TOWN.HEIGHT;
  const each = (R, m, fn) => {
    const rad = Math.hypot(R.w, R.d) / 2 + 1;
    for (let j = Math.floor(R.z - rad - z0); j <= Math.ceil(R.z + rad - z0); j++) {
      for (let i = Math.floor(R.x - rad - x0); i <= Math.ceil(R.x + rad - x0); i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        if (inRect(R, x0 + i + 0.5, z0 + j + 0.5, m)) fn(j * GW + i);
      }
    }
  };
  let cleared = 0;
  let stamped = 0;
  for (const R of CLEAR_RECTS) each(R, 0, (k) => {
    if (H[k]) cleared++;
    H[k] = 0;
  });
  PIECES.forEach((p, i) => {
    if (p.kind === 'deco') return;
    // 小物は足もと（中心のマス）だけ。街灯は柱だけ
    const R = p.kind === 'bld' ? RECTS[i] : { ...RECTS[i], w: p.name === 'C11_Street_Lamp' ? 0.4 : p.w * 0.7, d: p.name === 'C11_Street_Lamp' ? 0.4 : p.d * 0.7 };
    const top = Math.min(255, Math.max(1, Math.ceil(p.h)));
    each(R, p.kind === 'bld' ? -0.3 : 0, (k) => {
      H[k] = Math.max(p.kind === 'bld' ? 0 : H[k], top);
      stamped++;
    });
  });
  TOWN.refreshMaps();
  console.info(`[crossing] 交差点の建物・小物 ${PIECES.length} 個（地図：空けた ${cleared} マス、建物にした ${stamped} マス）`);
}

// ---------- 光：ネオンの光の地図（neonfield.js）に足す ----------
export function crossingLights() {
  const L = [];
  const add = (x, z, hex, k, r) => L.push({ x, z, color: new THREE.Color(hex), k, r });
  const P = (name) => PIECES.find((p) => p.name === name);
  const led = P('C01_LED_Tower');
  ['#0a94b8', '#e30a40', '#ff9428', '#2050c0'].forEach((c, i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    add(led.x + Math.cos(a) * 7.5, led.z + Math.sin(a) * 7.5, c, 1.5, 12);
  });
  const off = (p, b) => [p.x + Math.sin(p.yaw) * (p.d / 2 + b), p.z + Math.cos(p.yaw) * (p.d / 2 + b)]; // 正面の前
  const ar = P('C03_Arcade');
  const [ax, az] = off(ar, 2);
  add(ax + MAIN_E.t[0] * 2, az + MAIN_E.t[1] * 2, '#3ae0ff', 1.0, 7);
  add(ax - MAIN_E.t[0] * 2, az - MAIN_E.t[1] * 2, '#ff4fb0', 1.0, 7);
  add(...off(P('C02_Stepped_Office'), 3), '#0a94b8', 0.8, 9);
  add(...off(P('C09_Corner_Building'), 2), '#ffb070', 0.6, 7);
  add(...off(P('C13_Neon_Tenant'), 2), '#ff6a5a', 0.6, 7);
  add(...off(P('C07_Izakaya'), 1.5), '#ffa040', 1.4, 6);
  add(...off(P('B13_Bar'), 1.5), '#ff8a3a', 1.2, 6);
  add(...off(P('N02_Seabed_Izakaya'), 2), '#ffb050', 1.2, 7);
  add(...off(P('B20_Izakaya_Lanterns'), 2), '#ff9a3a', 1.2, 6);
  return L;
}

// ---------- 全面LED：Blender の「全面のLED・文字なし波形」と同じ波の模様を、ゆっくり流す ----------
// 模様 f = sin(v·19 + sin(u·6π)·1.55)·0.48 + 0.49 → 色の帯（紺・青・水色・赤・橙）。LED の粒は u 160 × v 120（すき間 21%）
// calm：段々のオフィス（交差点の目印より、暗く・ゆっくり・青だけ）
export function ledMaterial(time, { calm = false } = {}) {
  const m = ledMaterialRaw(calm);
  m.uniforms.uTime = time; // 時間は街の共有の { value }（streetscape.js の ecoTime）をそのまま使う
  return m;
}
function ledMaterialRaw(calm) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: LED_VS,
    fragmentShader: ledFS(calm),
  });
}
const LED_VS = `
  varying vec2 vUv;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    vec4 mvPosition = modelViewMatrix * p;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const ledFS = (calm) => `
  uniform float uTime;
  varying vec2 vUv;
  #include <common>
  #include <fog_pars_fragment>
  vec3 ramp(float f) {
    vec3 c0 = vec3(0.01, 0.03, 0.10), c1 = vec3(0.04, 0.12, 0.36), c2 = vec3(0.04, 0.58, 0.72), c3 = vec3(0.89, 0.04, 0.25), c4 = vec3(1.0, 0.58, 0.16);
    if (f < 0.27) return mix(c0, c1, f / 0.27);
    if (f < 0.51) return mix(c1, c2, (f - 0.27) / 0.24);
    if (f < 0.72) return mix(c2, c3, (f - 0.51) / 0.21);
    if (f < 0.93) return mix(c3, c4, (f - 0.72) / 0.21);
    return c4;
  }
  void main() {
    float u = vUv.x;
    float v = 1.0 - vUv.y;
    float t = uTime * ${calm ? '0.35' : '0.9'};
    float f = sin(v * 19.0 - t + sin(u * 18.8496 + t * 0.4) * 1.55) * 0.48 + 0.49;
    ${calm ? 'f = f * 0.55;' : ''}
    vec3 col = ramp(f);
    vec2 g = vec2(u * 160.0, v * 120.0);
    vec2 fw = max(fwidth(g), vec2(1e-4));
    vec2 c = fract(g);
    vec2 m = 1.0 - smoothstep(vec2(0.79) - fw * 0.5, vec2(0.79) + fw * 0.5, c);
    float mask = mix(m.x * m.y, 0.62, clamp(max(fw.x, fw.y) * 1.5 - 0.5, 0.0, 1.0));
    vec3 outc = col * (0.16 + mask * ${calm ? '0.95' : '1.75'});
    gl_FragColor = vec4(outc, 1.0);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

// ---------- 店の灯り：テクスチャの中の明るくあざやかな所（窓の灯り・ちょうちん・ネオン）だけ、少し光らせる ----------
export function addHotGlow(mat, k = 0.9) {
  if (!mat.map || mat.userData.hot) return mat;
  mat.userData.hot = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, rr) => {
    if (prev) prev(sh, rr);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 tc = texture2D(map, vMapUv).rgb;
        float L = max(tc.r, max(tc.g, tc.b));
        float sat = (L - min(tc.r, min(tc.g, tc.b))) / max(L, 1e-3);
        totalEmissiveRadiance += tc * smoothstep(0.35, 0.8, L) * smoothstep(0.3, 0.65, sat) * ${k.toFixed(2)};
      }`,
    );
  };
  const pk = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => pk() + '|hot';
  return mat;
}
