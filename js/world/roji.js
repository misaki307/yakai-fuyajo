// =============================================================
//  路地裏：作り直した建物を、実際の地図の通りに組みこむ（2026-12-17 ユーザー指示）
//  部品：models/assets/towers.glb（Yakai_Alley_Towers.blend：R01〜R08 高層ビル、R09・R10 通りの飾り）
//        models/assets/dining.glb（Yakai_Dining_Blocks.blend：D09〜D14 飲食店）。置くのは streetscape.js（ほかのビルと同じ描き方）
//  崖沿いの夜市・修理屋横丁は、中を泳げる「埋めこみのシーン」（stage.js の EMBEDS：ichiba / shuri）
//
//  泳ぐ順に：
//  ① 入口の角：歓楽街（西の大通り）から東西の通りへ入る北東の角に、外階段の雑居ビル R01（33m）。
//     大通りを渡るとき、西の壁と南の壁、外階段の段が見える
//  ② 分かれ道：東西の通りのすぐ先で、
//     ・北へ「電線が頭上で交差する通り」（R09。両側に R01〜R05 の高層ビル、配置例のとおりの間隔）→ 抜けると広場の南
//     ・南へ「サンゴと渡り廊下の通り」（R10。両側に R06〜R08）→ 抜けると南の広い通り（夜市のほうへ）
//     2本の口は 9m ずらしてあるので、角に立つと左右に両方見える
//  ③ 広場（神社の広場 235,-13）の正面＝北の面に、空中廊下の小料理棟 D14・細長い寿司ビル D12・全階が飲食店の角ビル D09（角は北の道との角）
//     赤ちょうちんの炭火酒場 D13 は広場の東の道の向こうに西向き（電線の通りから広場へ出ると正面）、
//     黄色いひさしの三角ラーメン屋 D11 は北の道（ホスト街から来る道）ぞいに東向き、藍ののれんの寿司は南の道から正面
//     広場の西の面に階段テラスの屋上食堂 D10
//  ④ 南東の大きな区画（平らな裏のかたまりだけだった所）を掘って、崖沿いの夜市（ichiba、stage.js）。修理屋横丁（shuri）はその東の脇道の先
//  ※ 廃駅は置かない（ユーザー指示）
// =============================================================
import * as THREE from 'three';

// 3D の Y 軸まわりの回転（three.js と同じ向き）
const rot = (a, x, z) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];

// ---------- 配置例（Yakai_Alley_Towers.blend の「配置例」）：サイトの座標（x = Blender X、z = -Blender Y、yaw = Blender の Z 回転） ----------
const PAIR_A = [
  // 電線の通り（R09 が通り）。西側 R01・R03・R05、東側 R02・R04
  ['R01_Stair_Tenant_O', -6.8, -1.0, Math.PI / 2],
  ['R02_Tile_Tower_O', 7.2, -5.5, -Math.PI / 2],
  ['R03_Pipe_Works_O', -7.1, -12.8, Math.PI / 2],
  ['R04_Stepped_Inn_O', 7.25, -17.4, -Math.PI / 2],
  ['R05_Fin_Slim_O', -7.1, -24.6, Math.PI / 2], // 配置例より 0.6m 南へ（北どなりの立ち飲み屋の路地の壁から離す）
  ['R09_Wire_Lane_O', 0, 0, 0],
];
const PAIR_B = [
  // サンゴの通り（R10 が通り）。西側 R06・R08、東側 R07（配置例では A の 26m 東）
  ['R06_Cooling_Tower_O', 19.1, -2.2, Math.PI / 2],
  ['R07_Market_Tower_O', 33.4, -5.0, -Math.PI / 2],
  ['R08_Coral_Apartment_O', 18.7, -13.2, Math.PI / 2],
  ['R10_Coral_Lane_O', 26.0, 0, 0],
];

const PIECES = [];
const group = (list, ox, oz, gyaw) => {
  for (const [name, x, z, yaw] of list) {
    const [rx, rz] = rot(gyaw, x, z);
    PIECES.push({ name, x: ox + rx, z: oz + rz, yaw: gyaw + yaw, kind: name.startsWith('R09') || name.startsWith('R10') ? 'lane' : 'tower' });
  }
};
// ① ② 電線の通り：R01 の南の壁を東西の通りの北の線（z 22.5）に、通りを x 211 に（西の大通りから R01 の西の壁まで 4m）
group(PAIR_A, 211, 19, 0);
// ② サンゴの通り：180° 回して、口（R06 の北の壁）を東西の通りの南の線から 2m 通りへ出して（z 32）、通りを x 220（元の細いすき間）に
group(PAIR_B, 246.3, 34.5, Math.PI);

// ③ 広場のまわりの飲食店：壁の線 L の s の所に、正面を通りに向けて front m 引っこめて
//   （壁の線：p 線の上の1点、t 線にそった向き、n 通り（広場）のほうを向く向き）
const PLAZA_N = { p: [224, -24], t: [1, 0], n: [0, 1] }; // 広場の北の面（s は東へ）
const PLAZA_W = { p: [224, -2], t: [0, -1], n: [1, 0] }; // 広場の西の面（s は北へ）
const ROAD_E = { p: [254.4, -4], t: [0, -1], n: [-1, 0] }; // 広場の東の道の、向こう側の壁（s は北へ）
const ROAD_NW = { p: [246.2, -31.2], t: [0, -1], n: [1, 0] }; // 北の道の西の壁（広場の北の角から北へ）
const dining = (name, L, s, front, size, extra = {}) => {
  const [w, d] = size;
  const x = L.p[0] + L.t[0] * s - L.n[0] * (front + d / 2);
  const z = L.p[1] + L.t[1] * s - L.n[1] * (front + d / 2);
  PIECES.push({ name, x, z, yaw: Math.atan2(L.n[0], L.n[1]), kind: 'bld', ...extra });
};
// 北の面：西から 小料理棟（9.24）・寿司（5.02）・角ビル（8.08）＝ 22.3m（広場の幅 22m＋北の道との角へ少し）
dining('D14_Bridge_Kappo_O', PLAZA_N, 0.1 + 9.24 / 2, 0, [9.24, 5.52]);
dining('D12_Sushi_Slim_O', PLAZA_N, 9.5 + 5.02 / 2, 0.3, [5.02, 5.42]);
dining('D09_Dining_Corner_O', PLAZA_N, 14.7 + 8.08 / 2, 0, [8.08, 6.26]);
// 西の面：階段テラスの屋上食堂（立ち飲み屋の路地 x 207 より東）
dining('D10_Terrace_Diner_O', PLAZA_W, 8.5 + 8.18 / 2, 0, [8.18, 6.19]); // 電線の通りから広場への道（z -9.6〜-3.7）より北
// 東の道の向こう：炭火酒場（赤ちょうちんが広場の西から正面に）。自転車修理屋の路地（z -20 より北）にはかからない
dining('D13_Charcoal_Tavern_O', ROAD_E, 4.8 + 8.22 / 2, 0, [8.22, 5.49]);
// 北の道ぞい：三角ラーメン屋（黄色いひさしを、ホスト街から南へ来る道に向ける）
dining('D11_Ramen_Wedge_O', ROAD_NW, 1.0 + 7.16 / 2, 0.2, [7.16, 5.67]);

// ⑤ 飲み屋の路地（stage.js の alley、スナック花月のある路地。路地は x 267〜273、z -13.5〜26）
//   2026-12-18「スナックの街も変えて」→ 路地の両側の古い単色の壁（しっくい・窓・ひさし・看板）を隠し（stage.js の hide）、
//   送ってもらった飲食店・バーのビルを、正面を路地に向けて並べる。スナック花月のドア（x 267.34, z 10.9）は西側の小料理棟の正面に
const SNACK_W = 267.2; // 西側の正面の線（ドアのすぐうしろ）
const SNACK_E = 272.8; // 東側の正面の線
const SNACK_DEPTH = 7; // 奥行きはここまで（うしろの低いかたまりの上にかかってよい）
const snackRow = (side, list, z0) => {
  let z = z0;
  for (const [name, w, d] of list) {
    const sz = Math.min(1, SNACK_DEPTH / d);
    const dd = d * sz;
    const x = side < 0 ? SNACK_W - dd / 2 : SNACK_E + dd / 2;
    PIECES.push({ name, x, z: z + w / 2, yaw: side < 0 ? Math.PI / 2 : -Math.PI / 2, kind: 'bld', sz, snack: true });
    z += w + 0.3;
  }
};
snackRow(-1, [['D09_Dining_Corner_O', 8.08, 6.26], ['D13_Charcoal_Tavern_O', 8.22, 5.49], ['D14_Bridge_Kappo_O', 9.24, 5.52], ['D12_Sushi_Slim_O', 5.02, 5.42]], -12.2);
snackRow(1, [['D16_Shell_Theater_O', 10.07, 6.5], ['D17_LED_Dance_Club_O', 9.36, 8.09], ['D10_Terrace_Diner_O', 8.18, 6.19], ['D11_Ramen_Wedge_O', 7.16, 5.67]], -12.2);

// ---------- 空けておく場所：元の建物の当たり判定を消し、ほかのビル・小物を置かない（世界の座標の四角 [x0, z0, x1, z1]） ----------
const CLEARS = [
  [199.5, -9.5, 222.8, 22.6], // 電線の通りと両側の高層ビル（ビルの足もとは下でつけ直す）
  [209.5, -9.6, 224.4, -3.7], // 電線の通りの北の口から広場の西の角へ（R04 の北、R05 の東）
  [208.2, 32.0, 232.6, 52.4], // サンゴの通りと両側の高層ビル
  [223.6, -31.0, 247.2, -24.0], // 広場の北の面（3軒）
  [217.6, -19.0, 224.0, -10.3], // 広場の西の面（屋上食堂）
  [254.3, -18.4, 261.4, -4.6], // 東の道の向こう（炭火酒場）
  [238.6, -40.0, 246.6, -31.0], // 北の道の西（ラーメン屋）
  // ④ 崖沿いの夜市（stage.js の ichiba、x 278〜312, z 78〜133）のまわり：西の道から水路のふちまでの岸（集積所の路地 z 99〜107 はよける）と、北の岸の通り
  [273.8, 78.0, 278.4, 98.6],
  [273.8, 107.4, 278.4, 133.6],
  [276.0, 74.4, 337.6, 78.4], // 北の岸の通り（夜市の北のふち → 東の脇道へ）
  // 修理屋横丁（shuri、x 324〜342, z 92〜107）へ入る脇道：北の岸の通りから南へ曲がると、正面に作業場の庭（作業灯と巻き上げ機）
  [328.6, 78.0, 337.4, 91.8],
  // ⑤ 飲み屋の路地の両側（古い壁の当たり判定を消して、新しいビルの足もとをつけ直す）
  [259.5, -16.5, 267.0, 20.0],
  [273.0, -16.5, 281.0, 24.5],
];

const inRect = (R, x, z, m = 0) => x > R[0] - m && x < R[2] + m && z > R[1] - m && z < R[3] + m;
export const ROJI = { PIECES, CLEARS, stamped: [], ready: false };

// 部品の足もと（モデルの中の 0.5m の格子）を、世界の座標の 1m のマスに。fn(k, 高さ m)
function eachFootCell(TOWN, p, fp, fn) {
  const { x0, z0, w: GW, h: GH } = TOWN.GRID;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const best = new Map();
  for (let j = 0; j < fp.h; j++) {
    for (let i = 0; i < fp.w; i++) {
      const t = fp.top[j * fp.w + i];
      if (t < 3) continue; // 0.3m より低いもの（床の板・縁）は通れる
      // 0.5m のマスの中の 4 点（回したとき、かかる 1m のマスをもらさないように）
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const mx = fp.x0 + (i + a) * fp.cell;
        const mz = fp.z0 + (j + b) * fp.cell;
        const wx = p.x + mx * c + mz * s;
        const wz = p.z - mx * s + mz * c;
        const ii = Math.floor(wx - x0);
        const jj = Math.floor(wz - z0);
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const k = jj * GW + ii;
        best.set(k, Math.max(best.get(k) || 0, t / 10));
      }
    }
  }
  for (const [k, h] of best) fn(k, h);
}

// (x, z) に路地裏の建物・空けておく場所が無いか（街の小物・電柱・看板を重ねないため）
export function rojiFree(x, z, m = 0.6) {
  for (const R of CLEARS) if (inRect(R, x, z, m * 0.5)) return false;
  for (const p of PIECES) if (p.rect && p.kind !== 'lane' && inBox(p.rect, x, z, m)) return false;
  return true;
}
const inBox = (R, x, z, m) => {
  const dx = x - R.x;
  const dz = z - R.z;
  const a = dx * R.ux + dz * R.uz;
  const b = -dx * R.uz + dz * R.ux;
  return Math.abs(a) <= R.w / 2 + m && Math.abs(b) <= R.d / 2 + m;
};
// 路地裏の背の高い建物の近くか（ほかのタワーを近くに建てない）
export function rojiNear(x, z, R) {
  return PIECES.some((p) => p.kind === 'tower' && Math.hypot(p.x - x, p.z - z) < R);
}

// ---------- 地図を書きかえる（ビルを並べる前に1回）：空けておく場所を地面にし、部品の足もとをその高さの建物に ----------
// info：部品の大きさ（models/assets/*.json。fp＝足もとの形、cx/cz＝原点から見た外枠のまん中）
export function applyRojiGround(TOWN, info) {
  const { x0, z0, w: GW, h: GH } = TOWN.GRID;
  const H = TOWN.HEIGHT;
  let cleared = 0;
  for (const R of CLEARS) {
    for (let j = Math.max(0, Math.floor(R[1] - z0)); j <= Math.min(GH - 1, Math.floor(R[3] - z0)); j++) {
      for (let i = Math.max(0, Math.floor(R[0] - x0)); i <= Math.min(GW - 1, Math.floor(R[2] - x0)); i++) {
        const k = j * GW + i;
        if (inRect(R, x0 + i + 0.5, z0 + j + 0.5) && H[k]) {
          H[k] = 0;
          cleared++;
        }
      }
    }
  }
  const stamped = [];
  for (const p of PIECES) {
    const a = info[p.name];
    if (!a) continue;
    p.w = a.w;
    p.d = a.d;
    p.h = a.h;
    // 外枠（向きのある長方形）：原点がまん中でない部品（R）は、外枠のまん中へずらす
    const [ox, oz] = rot(p.yaw, a.cx || 0, a.cz || 0);
    p.rect = { x: p.x + ox, z: p.z + oz, ux: Math.cos(p.yaw), uz: -Math.sin(p.yaw), w: a.w, d: a.d };
    if (p.sz) {
      // 奥行きを縮めて置く建物（飲み屋の路地）：外枠の長方形をそのまま建物に
      p.d = a.d * p.sz;
      p.rect.d = p.d;
      const top = Math.min(255, Math.ceil(a.h));
      for (let j = Math.floor(p.rect.z - 6 - z0); j <= Math.floor(p.rect.z + 6 - z0); j++) {
        for (let i = Math.floor(p.rect.x - 6 - x0); i <= Math.floor(p.rect.x + 6 - x0); i++) {
          if (i < 0 || j < 0 || i >= GW || j >= GH || !inBox(p.rect, x0 + i + 0.5, z0 + j + 0.5, -0.3)) continue;
          const k = j * GW + i;
          if (H[k] < top) H[k] = top;
          stamped.push([k, top]);
        }
      }
      continue;
    }
    if (!a.fp) continue;
    eachFootCell(TOWN, p, a.fp, (k, h) => {
      const top = Math.min(255, Math.max(1, Math.ceil(h)));
      if (H[k] < top) H[k] = top;
      stamped.push([k, top]);
    });
  }
  ROJI.stamped = stamped;
  ROJI.ready = true;
  TOWN.refreshMaps();
  console.info(`[roji] 路地裏の建物 ${PIECES.length} 個（地図：空けた ${cleared} マス、建物にした ${stamped.length} マス）`);
}

// ---------- 光：ネオンの光の地図（neonfield.js）に足す。店先の暖かい灯り・通りの色 ----------
export function rojiLights() {
  const L = [];
  const add = (x, z, hex, k, r) => L.push({ x, z, color: new THREE.Color(hex), k, r });
  const front = (p, b) => [p.x + Math.sin(p.yaw) * ((p.d || 5) / 2 + b), p.z + Math.cos(p.yaw) * ((p.d || 5) / 2 + b)];
  for (const p of PIECES) {
    if (p.kind === 'bld') {
      const col = { D13: '#ff5a3a', D11: '#ffc040', D12: '#5a7aff', D09: '#ffb070', D14: '#ffa060', D10: '#ffb860' }[p.name.slice(0, 3)] || '#ffb060';
      add(...front(p, 1.6), col, 1.1, 7);
    }
  }
  // 通りの色：電線の通りは青白い作業灯、サンゴの通りは青緑
  const lane = (n) => PIECES.find((p) => p.name.startsWith(n));
  const A = lane('R09');
  const B = lane('R10');
  for (const t of [-4, -12, -18]) {
    const [x, z] = rot(A.yaw, 0.3, t);
    add(A.x + x, A.z + z, '#8ad8ff', 0.7, 6);
  }
  for (const t of [-3, -9, -14]) {
    const [x, z] = rot(B.yaw, 0.3, t);
    add(B.x + x, B.z + z, '#30e0c0', 0.8, 6);
  }
  return L;
}
