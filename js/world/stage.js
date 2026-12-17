// =============================================================
//  Blender のシーン（路地・大通り・店の中）を夜海不夜城の街に置いて、歩ける範囲・ドア・明かりをまとめる
//
//  シーンは models/stage/ の .glb と .json と .grid.bin（tools/stage_to_glb.py で書き出す）
//    街に埋めこむシーン（EMBEDS）：alley（路地＝路地裏エリア）/ taxi（大通り＝タクシー乗り場エリア）
//      → その場所の建物を消して置く（town.js の carve）。まわりは今までどおりの夜海不夜城
//    店の中（LOCATIONS の indoor）：snack / cabaret / host
//      → 街から離れた場所に置き、ドアに近づいたときだけ見せる
//  店のドア（DOORS）：スナックは路地の中のドア、キャバクラ・ホストクラブは街の広場に面した壁
//  生き物のたまり場（SPOTS）：シーンの中の座標で書く。DJ組・コンビニ組は今までどおり街の広場
//
//  座標は m。x = 東、y = 上、z = 南（北が奥 = -z）。
//  歩ける範囲は 25cm ごとの地図。壁や机からの距離を出して、ぶつかり判定（collide）と道順（route）に使う。
// =============================================================
import * as THREE from 'three';
import { MOON_DIR } from './moonlight.js';
import { smoothTexture } from './smoothTex.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AREAS, areaById } from '../data/areas.js';
import { signTexture } from './textures.js';
import * as TOWN from './town.js';
import { repaintSigns } from './signRepaint.js';

const loader = new GLTFLoader();

// ---------- 店の中 ----------
// offset：街から離れた置き場所。spawn：入ったときに立つ位置と向き（店の中の座標）。yaw 0 = 北（-z）を見る
// sky：空の明かり（上の色, 下の色, 強さ）。maxY：浮かべる高さの上限
export const LOCATIONS = [
  { id: 'outdoor', indoor: false, maxY: 100, fog: 0.0078, sky: ['#a4ecf4', '#4f93a2', 3.5] }, // 外：透明感のある青と水色。霧は薄く、150m 先の建物までうっすら見える
  { id: 'snack', file: 'snack', area: 'snack', indoor: true, offset: [3000, 0, 0], maxY: 2.5, fog: 0.04, sky: ['#7a5a48', '#120a08', 0.55], spawn: { x: 0, z: 2.0, yaw: 0 } },
  // ラッコの配信部屋：住宅街のマンションのドアから入る（窓の無い部屋なので、ドアは手前の壁に）
  { id: 'streamer', file: 'streamer', area: 'jutaku', indoor: true, offset: [5000, 0, 0], maxY: 3.4, fog: 0.03, sky: ['#3a5a8a', '#080a14', 0.5], spawn: { x: 1.5, z: 1.8, yaw: 0 } },
];

// ---------- 街に埋めこむシーン ----------
// x, z：シーンの原点を置く場所（街の座標）。rot：Y軸まわりの回転（ラジアン）。
// region：生き物が歩きまわる範囲（シーンの中の座標 [x0, z0, x1, z1]）
// view：エリアマップから飛んだときに立つ位置と向き（シーンの中の座標）
// label・icon：地図と、街の上に浮かぶ大きな看板に出す施設の名前とマーク（無いものは出さない）
// pit：地下（ライブハウスのホール）の範囲。街の地面をそこだけ抜く（シーンの中の座標 [x0, z0, x1, z1]）
// cut：シーンの中の、消す範囲（[x0, z0, x1, z1]、シーンの中の座標）。模型に残っていた書き割りの板などを、形もぶつかりも消す
export const EMBEDS = [
  // 路地：ゴールデン街の区画に、南の広い通りへ口を開けて差しこむ（口は街の z = 26.5、奥は z = -15.5）
  { id: 'alley', file: 'alley', area: 'roji', x: 270, z: 15.5, rot: 0, region: [-3.3, -29, 3.3, 10.5], view: { x: 0, z: 16, yaw: 0 }, label: '飲み屋の路地', icon: '酒',
    // 2026-12-18「スナックの街も変えて」：両側の古い単色の壁・窓・ひさし・壁の看板を隠す（地面・路地の小物・入口の看板「夜海横丁」・営業中の札・自販機は残す）
    hide: /^(Stained plaster|Smoked green glass|Old enamel|Deep crevice|Oxidised metal|Grimy tile|Corrugated steel|Red painted steel|Amber fluorescent|Cold fluorescent)|^Printed sign (?!夜海横丁|営業中|飲料)/ },
  // 大通り：西武新宿駅前の広場に、北側に店が並ぶように置く
  { id: 'taxi', file: 'taxi', area: 'taxi', x: -140, z: 155, rot: 0, region: [-21, -1.5, 21, 14.5], view: { x: 0, z: 13, yaw: 0 }, label: 'タクシー乗り場', icon: '車' },
  // 建物ごとのシーン（外観＋店の中）。ガラスのドアから歩いて入れる。roofed：天井があるので、中では天井より上に浮かない
  // seeds：店の中の、歩ける場所の目印（ここからつながっている所だけを歩ける場所にする）
  // ホストクラブ NOIR：シャンパンタワーの広場の南側に、入口を広場（北）へ向けて
  { id: 'hostclub', file: 'hostclub', area: 'host', x: 185, z: -102.5, rot: Math.PI, roofed: true, region: [-4.6, -5.8, 4.6, 4.2], seeds: [{ x: 0, z: 0 }], view: { x: 0, z: 10, yaw: 0 }, label: 'HOST CLUB NOIR', icon: '♛' },
  // コンビニ NIGHT MART：駐車場の北側に、店先を駐車場（南）へ向けて
  { id: 'konbini', file: 'konbini', area: 'konbini', x: 99, z: -144.3, rot: 0, roofed: true, region: [-2.3, -3.8, 2.3, 3.7], seeds: [{ x: 0, z: 0 }], view: { x: 0, z: 9, yaw: 0 }, cut: [-8, 10.2, 8, 13], label: 'NIGHT MART', icon: '24' },
  // ===== 音楽街（DJの野外ステージの広場を囲む） =====
  // カラオケ 深夜歌館：広場の南の建物に、入口を広場（北）へ向けて。個室は受付の奥（案内板の前から移る）
  { id: 'karaoke', file: 'karaoke', area: 'dj', x: -113, z: -33.3, rot: Math.PI, roofed: true, region: [-4.3, -17.9, 4.3, -0.3], seeds: [{ x: 0, z: -3 }, { x: 0, z: -14 }], view: { x: 0, z: 6, yaw: 0 }, label: 'カラオケ 深夜歌館', icon: '♪' },
  // クラブ ABYSS：広場の北の建物に、入口を広場（南）へ向けて。入口の奥がダンスフロアとDJブース
  { id: 'abyss', file: 'abyss', area: 'dj', x: -101, z: -59.5, rot: 0, roofed: true, region: [-4.8, -14, 4.8, 2], seeds: [{ x: 0, z: -1 }, { x: 0, z: -9 }], view: { x: 0, z: 7, yaw: 0 }, label: 'CLUB ABYSS', icon: '◆' },
  // ライブハウス UNDERTOW：広場の西の建物に、入口を広場（東）へ向けて。ホールは半地下（街の地面を抜く）
  { id: 'undertow', file: 'undertow', area: 'dj', x: -119.5, z: -80, rot: Math.PI / 2, roofed: true, region: [-4.8, -13.5, 4.8, 3], seeds: [{ x: 0, z: 1.5 }, { x: 0, z: -8 }], view: { x: 0, z: 8, yaw: 0 }, pit: [-4.6, -13.3, 4.6, 0.2], label: 'LIVE HALL UNDERTOW', icon: '★' },
  // ===== 歓楽街 =====
  // CLUB ROUGE：ハートの噴水の広場の東側に、入口を広場（西）へ向けて。通りの店構えから中まで歩いて入れる
  { id: 'rouge', file: 'rouge', area: 'kyaba', x: 132.5, z: 1.2, rot: -Math.PI / 2, roofed: true, region: [-4.2, -6.2, 4.2, 6.5], seeds: [{ x: 0, z: 5.5 }, { x: 0, z: 0 }], view: { x: 0, z: 12, yaw: 0 }, label: 'CLUB ROUGE', icon: '♥' },
  // 夜海公園：シャンパンタワーの広場の東の区画に、入口を広場（西）へ向けて
  { id: 'kpark', file: 'kpark', area: 'host', x: 238, z: -107, rot: -Math.PI / 2, region: [-10.5, -13.5, 10.5, 2.5], seeds: [{ x: 0, z: 0 }, { x: 0, z: -7 }], view: { x: 0, z: 7, yaw: 0 }, label: '夜海公園', icon: '木' },
  // ===== 大通り =====
  // （深海水族館のブースは、ユーザーの指示で 2026-12-02 に外した。models/stage/aquarium.* は残してある）
  // コンカフェ Lily Drop：商業街、コンビニの駐車場の南の建物に、入口を駐車場（北）へ向けて。メイドカエルたちのお店
  //   地図・入口のリング・案内では歓楽街のお店（genre: 'kanraku'、2026-12-16 ユーザー指示）
  // バー Nocturne：路地の入口と同じ、路地裏の東西の通りに、入口を通り（南）へ向けて
  { id: 'nocturne', file: 'nocturne', area: 'roji', x: 230.55, z: 18.52, rot: -0.0345, roofed: true, region: [-4, -3.5, 4, 4], seeds: [{ x: 0, z: 2 }], view: { x: 0, z: 9, yaw: 0 }, label: 'BAR Nocturne', icon: '酒' },
  // 住宅街と公園：北西の空き地に。南を東西に横切る道（z 5〜12）が街につながる。北へ住宅街の道、南に公園
  { id: 'park', file: 'park', area: 'jutaku', x: -292, z: -248, rot: 0, region: [-12, -34, 12, 30], seeds: [{ x: 0, z: 0 }, { x: 0, z: 20 }], view: { x: 0, z: 8.5, yaw: 0 }, label: '住宅街の公園', icon: '木' },
  // 美大生の部屋：公園の前の道の東どなり。アパートの1階
  { id: 'studentroom', file: 'studentroom', area: 'jutaku', x: -264, z: -246.4, rot: 0, roofed: true, region: [-3.2, -2.9, 3.2, 2.9], seeds: [{ x: 0, z: 1.5 }], view: { x: -2.22, z: 7, yaw: 0 }, label: '美大生の部屋', icon: '筆' }, // 入口のドアは左寄り（x = -2.2）
  // 高速道路（デコトラの道）：西の線路の少し西を、南北に150m
  { id: 'decotora', file: 'decotora', area: 'highway', x: -240, z: 0, rot: 0, region: [-5, -74, 5, 74], seeds: [{ x: 0, z: 0 }], view: { x: 0, z: 60, yaw: 0 }, label: '高速道路', icon: '道',
    // 街灯：模型には z -30〜30 の 6 本だけ（12m おきに左右交互）。同じ街灯を写して、道路の端から端まで同じ間隔で（2026-12-17 ユーザー指示「高速道路に街灯等間隔で置いて」）
    lamps: { box: [-6.6, -0.1, 29.8, -4.6, 6, 30.2], ox: -6.45, oz: 30, pool: [1.6, 3.6], at: [[6.45, 42, Math.PI], [-6.45, 54, 0], [6.45, 66, Math.PI], [-6.45, -42, 0], [6.45, -54, Math.PI], [-6.45, -66, 0]] } },
  { id: 'concafe', file: 'concafe', area: 'konbini', genre: 'kanraku', x: 91.3, z: -113.6, rot: Math.PI, roofed: true, region: [-3, -7.3, 1.6, -0.6], seeds: [{ x: -0.5, z: -3 }], view: { x: 0, z: 6, yaw: 0 }, label: 'Lily Drop', icon: '♡' },
  // ===== 路地裏に足した小さなシーン（2026-12-16。tools/backalley_prep.py → stage_to_glb.py）=====
  // どれも原点＝路地の口のまん中。口が通りに向くように、区画の建物に差しこむ（rot π：口が北、-π/2：口が西）
  // Yakai_Back_Alleys.blend の3本の路地
  { id: 'ura1', file: 'ura1', area: 'roji', x: 200, z: 34, rot: Math.PI, region: [-2.4, -16, 2.4, -0.5], seeds: [{ x: 0, z: -2 }], view: { x: 0, z: 4, yaw: 0 } }, // 自販機の屋根付き路地
  { id: 'ura2', file: 'ura2', area: 'roji', x: 295, z: 56, rot: Math.PI, region: [-2.2, -8, 2.2, -0.5], seeds: [{ x: 0, z: -2 }], view: { x: 0, z: 4, yaw: 0 } }, // 提灯の階段横丁
  { id: 'ura3', file: 'ura3', area: 'roji', x: 252, z: 51, rot: Math.PI, region: [-2.6, -21, 2.6, -0.5], seeds: [{ x: 0, z: -2 }], view: { x: 0, z: 4, yaw: 0 } }, // 配管路地と非常階段
  // Yakai_Alley_Shops.blend の2軒と、Yakai_Alley_Service.blend の2か所
  { id: 'laundry', file: 'laundry', area: 'roji', x: 309, z: 1, rot: Math.PI, region: [-2.2, -4.5, 2.2, -0.5], seeds: [{ x: 0, z: -1.5 }], view: { x: 0, z: 4, yaw: 0 } }, // 深夜のコインランドリー
  { id: 'tachinomi', file: 'tachinomi', area: 'roji', x: 201, z: -13, rot: -Math.PI / 2, region: [-2, -3.5, 2, -0.5], seeds: [{ x: 0, z: -1.5 }], view: { x: 0, z: 4, yaw: 0 } }, // ビルの隙間の立ち飲み屋
  { id: 'shuseki', file: 'shuseki', area: 'roji', x: 271, z: 103, rot: -Math.PI / 2, region: [-2.4, -4.5, 2.4, -0.5], seeds: [{ x: 0, z: -1.5 }], view: { x: 0, z: 4, yaw: 0 } }, // 外階段下の共同集積所
  { id: 'bikeshop', file: 'bikeshop', area: 'roji', x: 258, z: -24, rot: -Math.PI / 2, region: [-2.4, -4.5, 2.4, -0.5], seeds: [{ x: 0, z: -1.5 }], view: { x: 0, z: 4, yaw: 0 } }, // 突き当たりの自転車修理屋
  // ===== 路地裏の奥（2026-12-17 ユーザー指示。Yakai_Cliff_Market.blend / Yakai_Repair_Court.blend → stage_to_glb.py）=====
  // 崖沿いの夜市：南東の低い裏のかたまりだった区画（x 278〜312, z 78〜133）を水路ごと 10.6m 掘る。まん中の島の崖に屋台、まわりは水路。
  //   水路の表（模型の +X）を西の南北の道へ向けて（rot π）。島の裏（東）と両端の連絡橋の下まで泳いで回れる。
  //   terrain：地形の高さ（水路の底〜崖の上）で当たる。liner：掘った穴の壁と底（街の地面の下）
  //   STAGE_TERRAIN=1 STAGE_FLOOR_BASE=-10.6 Blender -b --disable-autoexec Yakai_Cliff_Market.blend --python tools/stage_to_glb.py -- models/stage ichiba
  { id: 'ichiba', file: 'ichiba', area: 'roji', x: 295, z: 93, rot: Math.PI, terrain: true, pit: [-17, -40, 17, 15], liner: 10.8, areaLights: 0.06,
    glowLights: [[-1.2, 4.3, 1.2, '#ffb060', 9], [0.8, 6.6, -7.4, '#ffb060', 9], [-1.0, 8.9, -16, '#ffb060', 9], [1.0, 10.8, -24, '#ffb060', 9], [-12, 4.0, 1.0, '#ffa850', 8], [-12.6, 8.3, -16.2, '#ffa850', 8], [-11.6, 6.0, -7.3, '#40e0d0', 7], [-10.8, 10.0, -24.5, '#40e0d0', 7]], // 表の屋台4軒・裏の屋台2軒の琥珀灯、裏の縁の青灯
    region: [4, -36, 16, 11.5], seeds: [{ x: 10, z: 0 }, { x: -15, z: -10 }], view: { x: 12, z: 13.5, yaw: 0 }, entry: { x: 19, z: 13, nx: 1, nz: 0 }, label: '崖沿いの夜市', icon: '灯' }, // 入口のしるしは北西の岸（西の道から見える）
  // 修理屋横丁：夜市の東、北の空き地から南へ入る脇道の突き当たり。作業場の庭（巻き上げ機・作業灯）を脇道（北）へ向けて
  //   STAGE_SKIP="暗い海底の砂" Blender -b --disable-autoexec Yakai_Repair_Court.blend --python tools/stage_to_glb.py -- models/stage shuri
  { id: 'shuri', file: 'shuri', area: 'roji', x: 333, z: 99, rot: Math.PI, areaLights: 0.06, glowLights: [[-4.5, 2.4, -0.6, '#ffe2a8', 7], [0.5, 2.4, -0.6, '#ffe2a8', 7], [4.5, 2.4, -0.6, '#ffe2a8', 7], [-1, 3.0, -3.0, '#50e8c8', 6]], region: [-6, 0.5, 6, 6.5], seeds: [{ x: 0, z: 3 }], view: { x: 0, z: 11, yaw: 0 }, label: '修理屋横丁', icon: '工' },
];

// シーンの中でつながっていない部屋どうしを、暗転で行き来する（カラオケの受付 ⇔ 個室）
// from：ここに近づくと to へ。back：to 側でここより z が大きく（手前に）なると backTo へ（シーンの中の座標）
export const LINKS = [
  { embed: 'karaoke', label: '個室（パーティールーム）へ', from: { x: 3.2, z: -7.3 }, to: { x: 0, z: -10.5, yaw: 0 }, backZ: -9.85, backX: [-4.6, 4.6], backTo: { x: 2.6, z: -6.6, yaw: Math.PI } },
];
const EMBED_Y = 0.03; // 街の地面とちらつかないよう、ほんの少し上に置く

// ---------- 街に建てる1棟の建物（Blender の外観）----------
// x, z：建物のまん中（街の座標）/ rot：向き（正面＝モデルの +z が向く向き）/ box：当たり判定（モデルの中の座標 [x0, z0, x1, z1]）と高さ h
//  otter_live：ラッコの配信部屋の外観（LIVE ROOM）。正面は西（公園のほう）。ENTRANCE は正面の左寄り（DOORS の streamer）
export const EXTERIORS = [
  { id: 'otter_live', file: 'models/stage/otter_exterior.glb', x: -267, z: -262, rot: -Math.PI / 2, box: [-2.95, -2.66, 2.95, 2.62], h: 9.4, label: 'ラッコの配信部屋' },
];
// 建物の当たり判定：p をモデルの中の座標にして、箱の中なら外へ押し出す（屋根より上は通れる）
function collideExteriors(p, r) {
  for (const X of EXTERIORS) {
    if (p.y > X.h + 0.3) continue;
    const c = Math.cos(X.rot);
    const s = Math.sin(X.rot);
    const dx = p.x - X.x;
    const dz = p.z - X.z;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const [x0, z0, x1, z1] = X.box;
    if (lx < x0 - r || lx > x1 + r || lz < z0 - r || lz > z1 + r) continue;
    const pen = [lx - (x0 - r), x1 + r - lx, lz - (z0 - r), z1 + r - lz];
    const m = Math.min(...pen);
    let nx = lx;
    let nz = lz;
    if (m === pen[0]) nx = x0 - r;
    else if (m === pen[1]) nx = x1 + r;
    else if (m === pen[2]) nz = z0 - r;
    else nz = z1 + r;
    p.x = X.x + nx * c + nz * s;
    p.z = X.z - nx * s + nz * c;
  }
}
// (x, z) が建物の上か（屋根の高さ。上でなければ null）
export function exteriorTop(x, z, margin = 0) {
  for (const X of EXTERIORS) {
    const c = Math.cos(X.rot);
    const s = Math.sin(X.rot);
    const lx = (x - X.x) * c - (z - X.z) * s;
    const lz = (x - X.x) * s + (z - X.z) * c;
    const [x0, z0, x1, z1] = X.box;
    if (lx > x0 - margin && lx < x1 + margin && lz > z0 - margin && lz < z1 + margin) return X.h;
  }
  return null;
}

// ---------- 店のドア ----------
// embed のドア：シーンの中の座標。gis のドア：街の建物の壁の位置（town.json の frontages から選んだ）
// n = ドアの外側の向き。inside = 店の中の入口（店の中の座標）
export const DOORS = [
  { area: 'snack', loc: 'snack', icon: '酒', label: 'スナック花月', sign: 'スナック花月', color: '#ffb060', embed: 'alley', at: { x: -2.66, z: -4.62, nx: 1, nz: 0 }, inside: { x: 0, z: 3.18 } },
  // ラッコの配信部屋：公園の東の空き地に建てた外観（EXTERIORS の otter_live。Yakai_Otter_Exterior.blend）の ENTRANCE から入る。看板・ドアは建物についているので、ネオンの枠は付けない（plain）
  { area: 'jutaku', loc: 'streamer', icon: '▶', label: 'ラッコの配信部屋', sign: '配信中', color: '#ff4a6a', plain: true, wall: true, at: { x: -270.2, z: -262.76, nx: -1, nz: 0 }, inside: { x: 1.5, z: 2.3 } }, // wall：部屋の手前に壁とドアがある（ドアに向かって泳げば外へ）
];

// ---------- 生き物のたまり場 ----------
// where：どこか（シーン・店の id、'plaza' は街の広場）。座標はその中の座標。y は足元（泳ぐ子は浮かぶ高さ）
//  points：行ったり来たりする点 / ellipse：ぐるっと回る楕円 / end・far：歩いて行く先
// 'plaza' のものは、広場のまん中 P と広さ S（= 19m）から位置を出す（前の街のときと同じ置き方）
export const SPOTS = {
  // --- 街の広場（DJクラブの野外ステージ・コンビニの駐車場） ---
  // クラブ ABYSS のDJ卓の上（ミキサーの上に乗ってフロアを向く）。
  // 2026-12-17 ユーザー「カニが全然見つからない」→ 卓のうしろ（z -13, y 1.05）だと、28cm の体が高さ 1.65m の卓に完全に隠れていた。卓の天板（z -11.5〜-10.6、高さ 約1.8m）に乗せた
  dj: { where: 'abyss', x: 0, y: 1.84, z: -11.1, yaw: 0 },
  guard: { where: 'abyss', x: 2.75, z: 1.1, yaw: 0 }, // クラブ ABYSS の入口、ロープの横（通りを向く）
  rehearse: { where: 'undertow', x: 0.6, y: -0.75, z: -11.4, yaw: 0 }, // ライブハウス UNDERTOW のステージの上（客席を向く）
  guitar: { where: 'plaza', area: 'dj', at: (P, S) => ({ x: P.x - 3.4, y: 1.45, z: P.z - S / 2 + 6.8, yaw: 0 }) }, // ステージの上、DJブースの左
  sweep: { where: 'konbini', points: [{ x: 0, z: 2.6 }, { x: 0, z: -2.6 }] }, // NIGHT MART の通路を掃除
  loiter: { where: 'plaza', area: 'konbini', at: (P) => ({ y: 2.1, yaw: 0, points: [{ x: P.x - 3, z: P.z + 6.5 }, { x: P.x + 3.5, z: P.z + 6.5 }] }) }, // 止まっている車の上
  stream: { where: 'streamer', x: 0, y: 0.75, z: 0.2, yaw: Math.PI }, // 配信部屋のゲーミングチェア（モニターの前）
  // --- 路地（alley） ---
  drunk: { where: 'alley', x: 0.6, z: 7, yaw: 0, end: { x: -1.3, z: -1.25 } }, // 路地の入口 → 自販機の前で寝る
  // 美大生の部屋の床、散らばったスケッチの上で課題をする（横を向いて座る）。
  // 2026-12-17「見つからない」→ 椅子の上（x 0.15, y 0.62, z 0.1）だと、入口から見て椅子の背もたれ（高さ1.39m）に体が全部隠れていた
  study: { where: 'studentroom', x: -0.6, y: 0.04, z: 0.8, yaw: Math.PI / 2 },
  drunk_b: { where: 'alley', x: -0.4, z: 9.5, yaw: 0, end: { x: 1.55, z: 0.3 } }, // ちびタコ：ゴミ箱と段ボールの横で丸くなる
  // --- 大通り（taxi） ---
  taxi: { where: 'taxi', x: -8.5, y: 0.3, z: 3.3, yaw: -Math.PI / 2, far: { x: -20.5, z: 3.3 } }, // 乗り場の先頭（西向き）
  rock: { where: 'taxi', x: -0.7, z: 0.55, yaw: 0 }, // 「TAXIのりば」の柱の横で待つ
  rock_b: { where: 'taxi', x: 0.75, z: 0.75, yaw: -0.3 }, // パパ：柱をはさんでママの隣
  taxi_b: { where: 'taxi', x: -4.3, y: 0.3, z: 3.3, yaw: -Math.PI / 2, far: { x: -20.5, z: 3.3 } }, // 乗り場の2番目
  cruise: { where: 'decotora', ellipse: { x: 0, z: 0, rx: 2.6, rz: 68 }, y: 0.25, speed: 7 }, // 高速道路を、上り車線と下り車線で往復
  // --- スナック花月 ---
  smoke: { where: 'snack', x: -2.45, y: 1.3, z: -0.6, yaw: Math.PI / 2 }, // カウンターの中（ママの定位置）
  barseat: { where: 'nocturne', x: 0.6, y: 0.95, z: 0.9, yaw: Math.PI }, // バー Nocturne のカウンター席
  bartend: {
    where: 'nocturne',
    lift: 0.7,
    lean: -0.45,
    points: [
      { x: -1.5, z: -1.9, yaw: Math.PI },
      { x: 1.4, z: -1.9, yaw: Math.PI },
    ],
  }, // バー Nocturne のカウンターの中（アシカのマスター。左右を行き来して、止まると客席を向く）
  sing: { where: 'karaoke', x: 0, y: 0.5, z: -16.6, yaw: 0 }, // カラオケの個室の奥、画面の前
  // --- CLUB ROUGE（歩いて入れる店） ---
  sway: { where: 'rouge', x: -0.75, z: 0.95, yaw: 0.2 }, // 手前の左の席の横で客を待つ
  sway_b: { where: 'rouge', x: 0.75, z: -0.8, yaw: -0.4 }, // 右の奥の席の横（新人）
  hop_b: {
    where: 'concafe',
    points: [
      { x: 0.6, z: -6.9, yaw: Math.PI },
      { x: -0.9, z: -4.9, yaw: -Math.PI / 2 },
      { x: -0.9, z: -1.6, yaw: -Math.PI / 2 },
      { x: 0.9, z: -3.3, yaw: Math.PI / 2 },
    ],
  }, // 後輩：反対まわり
  // --- コンカフェ Lily Drop ---
  hop: {
    where: 'concafe',
    points: [
      { x: -1.0, z: -1.6, yaw: -Math.PI / 2 },
      { x: -1.0, z: -4.9, yaw: -Math.PI / 2 },
      { x: 0.5, z: -6.9, yaw: Math.PI },
      { x: 0.8, z: -3.3, yaw: Math.PI / 2 },
    ],
  }, // テーブル席（左）とカウンター（右）を順に回ってパフェを運ぶ
  // --- HOST CLUB NOIR ---
  orbit: { where: 'hostclub', ellipse: { x: 0.25, z: -4.95, rx: 1.7, rz: 1.05 }, y: 1.75 }, // シャンパンタワーのまわり
  orbit_b: { where: 'hostclub', ellipse: { x: 0.25, z: -4.95, rx: 1.15, rz: 0.75 }, y: 2.6 }, // ナンバーワン：タワーの上を小さく
  serve: {
    where: 'hostclub',
    points: [
      { x: 0.25, z: -3.35, yaw: 0 },
      { x: -1.3, z: -3.35, yaw: -Math.PI / 2 },
      { x: -1.3, z: 0.3, yaw: -Math.PI / 2 },
      { x: 1.6, z: 0.0, yaw: Math.PI / 2 },
      { x: 1.6, z: -3.5, yaw: Math.PI / 2 },
    ],
  }, // ステージの前とテーブルを回って給仕
};

const LIGHT_POOL = 10; // シーンのライトを同時に灯す数（いつも同じ数にして、描き直しを起こさない）
const LIGHT_K = 0.07; // Blender のワット → サイトの明るさ

// =============================================================
//  歩ける範囲の地図
// =============================================================
class Nav {
  constructor(meta, bytes, offset) {
    const g = meta.grid;
    this.W = g.w;
    this.H = g.h;
    this.cell = g.cell;
    this.x0 = g.x0 + offset[0];
    this.z0 = g.z0 + offset[2];
    const n = g.w * g.h;
    this.walk = bytes.slice(0, n);
    this.floor = bytes.subarray(n, 2 * n);
    this.ceil = bytes.subarray(2 * n, 3 * n);
    this.top = bytes.length >= 4 * n ? bytes.subarray(3 * n, 4 * n) : new Uint8Array(n); // 物のいちばん上（10cm単位）
    this.openEdge = false;
    this.floorBase = g.floorBase ?? -0.5; // 床の高さの基準（地下のある舞台は低い）
    this.floorStep = g.floorStep ?? 0.01; // 床の高さのきざみ（階段で上がる舞台は 2cm）
    this.terrain = !!g.terrain; // 地形のある舞台（崖沿いの夜市）：床の高さ＝地形のてっぺん。それより低い所は岩の中
  }

  // ---------- 地形のある舞台：高さ y（シーンの中の高さ）で、地形の中のマスから r 以上はなれるように押し出す ----------
  // マスの地形が y より高ければ壁。シーンの外（掘った穴の外）は街の地面（高さ 0）より下が壁
  terrainSolid(i, j, y) {
    if (i < 0 || j < 0 || i >= this.W || j >= this.H) return y < 0.05;
    const f = this.floor[j * this.W + i];
    return (f ? f * this.floorStep + this.floorBase : this.floorBase) > y;
  }
  collideTerrain(p, y, r) {
    const cs = this.cell;
    const yb = y - 0.25; // 体の下のほう
    for (let it = 0; it < 3; it++) {
      let moved = false;
      let deep = false;
      const i0 = Math.floor((p.x - r - this.x0) / cs);
      const i1 = Math.floor((p.x + r - this.x0) / cs);
      const j0 = Math.floor((p.z - r - this.z0) / cs);
      const j1 = Math.floor((p.z + r - this.z0) / cs);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          if (!this.terrainSolid(i, j, yb)) continue;
          const qx = Math.min(Math.max(p.x, this.x0 + i * cs), this.x0 + (i + 1) * cs);
          const qz = Math.min(Math.max(p.z, this.z0 + j * cs), this.z0 + (j + 1) * cs);
          const dx = p.x - qx;
          const dz = p.z - qz;
          const d = Math.hypot(dx, dz);
          if (d >= r) continue;
          if (d < 1e-4) {
            deep = true;
            continue;
          }
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
          moved = true;
        }
      }
      if (deep) {
        // 地形の中へ入りこんだ：いちばん近い、地形より上のマスへ
        const ci = Math.floor((p.x - this.x0) / cs);
        const cj = Math.floor((p.z - this.z0) / cs);
        for (let rr = 1; rr < 24; rr++) {
          let best = null;
          let bd = Infinity;
          for (let dj = -rr; dj <= rr; dj++) {
            for (let di = -rr; di <= rr; di++) {
              if (Math.max(Math.abs(di), Math.abs(dj)) !== rr || this.terrainSolid(ci + di, cj + dj, yb)) continue;
              const d = di * di + dj * dj;
              if (d < bd) {
                bd = d;
                best = [ci + di, cj + dj];
              }
            }
          }
          if (best) {
            p.x = this.x0 + (best[0] + 0.5) * cs;
            p.z = this.z0 + (best[1] + 0.5) * cs;
            break;
          }
        }
      }
      if (!moved && !deep) break;
    }
  }

  // 範囲 [x0, z0, x1, z1]（シーンの中の座標）のマスを、何も無いことにする（cut で消した物のぶつかり）
  cut([x0, z0, x1, z1]) {
    for (let j = 0; j < this.H; j++)
      for (let i = 0; i < this.W; i++) {
        const x = this.x0 + (i + 0.5) * this.cell;
        const z = this.z0 + (j + 0.5) * this.cell;
        if (x < x0 || x > x1 || z < z0 || z > z1) continue;
        const c = j * this.W + i;
        this.walk[c] = 0;
        this.floor[c] = 0;
        this.ceil[c] = 0;
        this.top[c] = 0;
      }
  }

  // 街に埋めこんだシーン：シーンの物が何もないマスは、街の地図で歩けるなら歩ける（シーンの外まわりが街の道につながる）
  openOutside(isOpen) {
    this.openEdge = true;
    for (let c = 0; c < this.W * this.H; c++) {
      if (this.walk[c] || this.floor[c]) continue;
      if (this.top[c] && !(this.ceil[c] >= 20)) continue; // 頭の上（2m より上）だけに物があるマスは開けてよい
      const q = this.center(c);
      if (isOpen(q.x, q.z)) this.walk[c] = 1;
    }
  }

  // まわり r（m）の中の、物のいちばん上の高さ（m）
  topNear(x, z, r) {
    let t = 0;
    const i0 = Math.floor((x - r - this.x0) / this.cell);
    const i1 = Math.floor((x + r - this.x0) / this.cell);
    const j0 = Math.floor((z - r - this.z0) / this.cell);
    const j1 = Math.floor((z + r - this.z0) / this.cell);
    for (let j = Math.max(0, j0); j <= Math.min(this.H - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.W - 1, i1); i++) t = Math.max(t, this.top[j * this.W + i]);
    return t / 10;
  }

  // 街に埋めこむ前に：目印の点からつながっている、シーンの床だけ（reach0）
  prefill(seeds) {
    const { W, H } = this;
    this.reach0 = new Uint8Array(W * H);
    const q = [];
    for (const s of seeds) {
      const c = this.nearestCell(s.x, s.z, 0, this.walk);
      if (c >= 0 && !this.reach0[c]) {
        this.reach0[c] = 1;
        q.push(c);
      }
    }
    while (q.length) {
      const c = q.pop();
      const i = c % W;
      for (const d of [i > 0 ? c - 1 : -1, i < W - 1 ? c + 1 : -1, c >= W ? c - W : -1, c < W * (H - 1) ? c + W : -1]) {
        if (d >= 0 && this.walk[d] && !this.reach0[d]) {
          this.reach0[d] = 1;
          q.push(d);
        }
      }
    }
    // つながっていない床（箱の中）は歩けない扱いに
    for (let c = 0; c < W * H; c++) if (!this.reach0[c]) this.walk[c] = 0;
  }

  // 入口からつながっている所だけを歩ける場所にして、距離の地図を作る
  finish(seeds, blocks = []) {
    const { W, H } = this;
    for (const b of blocks) this._blockRect(b);
    const reach = new Uint8Array(W * H);
    const q = [];
    for (const s of seeds) {
      const c = this.nearestCell(s.x, s.z, 0, this.walk);
      if (c >= 0 && !reach[c]) {
        reach[c] = 1;
        q.push(c);
      }
    }
    while (q.length) {
      const c = q.pop();
      const i = c % W;
      const j = (c - i) / W;
      const nb = [i > 0 ? c - 1 : -1, i < W - 1 ? c + 1 : -1, j > 0 ? c - W : -1, j < H - 1 ? c + W : -1];
      for (const d of nb) {
        if (d >= 0 && this.walk[d] && !reach[d]) {
          reach[d] = 1;
          q.push(d);
        }
      }
    }
    this.walk = reach;
    // 符号つきの距離（m）：歩ける所は壁までの距離、壁の中はマイナス
    const dOut = chamfer(reach, W, H, 1, this.openEdge);
    const dIn = chamfer(reach, W, H, 0, this.openEdge);
    this.sd = new Float32Array(W * H);
    for (let k = 0; k < W * H; k++) this.sd[k] = reach[k] ? (dOut[k] - 0.5) * this.cell : -(dIn[k] - 0.5) * this.cell;
  }

  _blockRect([x0, z0, x1, z1]) {
    for (let j = 0; j < this.H; j++) {
      const z = this.z0 + (j + 0.5) * this.cell;
      if (z < z0 || z > z1) continue;
      for (let i = 0; i < this.W; i++) {
        const x = this.x0 + (i + 0.5) * this.cell;
        if (x >= x0 && x <= x1) this.walk[j * this.W + i] = 0;
      }
    }
  }

  cellOf(x, z) {
    const i = Math.floor((x - this.x0) / this.cell);
    const j = Math.floor((z - this.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.W || j >= this.H) return -1;
    return j * this.W + i;
  }

  center(c) {
    const i = c % this.W;
    return { x: this.x0 + (i + 0.5) * this.cell, z: this.z0 + ((c - i) / this.W + 0.5) * this.cell };
  }

  // なめらかな距離（4つのマスから補間）
  sdAt(x, z) {
    const fx = (x - this.x0) / this.cell - 0.5;
    const fz = (z - this.z0) / this.cell - 0.5;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const s = (a, b) => (a < 0 || b < 0 || a >= this.W || b >= this.H ? (this.openEdge ? 2 : -1) : this.sd[b * this.W + a]);
    return (s(i, j) * (1 - tx) + s(i + 1, j) * tx) * (1 - tz) + (s(i, j + 1) * (1 - tx) + s(i + 1, j + 1) * tx) * tz;
  }

  floorAt(x, z) {
    const c = this.cellOf(x, z);
    if (c < 0) return 0;
    const f = this.floor[c] * this.floorStep + this.floorBase;
    return this.floorBase < -0.5 ? f : Math.max(0, f); // 地下のある舞台だけ、地面より下の床を使う
  }

  ceilAt(x, z) {
    const c = this.cellOf(x, z);
    return c < 0 || !this.ceil[c] ? Infinity : this.ceil[c] / 10;
  }

  // 壁・机から r 以上はなれるように押し出す
  collide(p, r) {
    for (let it = 0; it < 4; it++) {
      const s = this.sdAt(p.x, p.z);
      if (s >= r) return;
      const e = this.cell * 0.5;
      let gx = this.sdAt(p.x + e, p.z) - this.sdAt(p.x - e, p.z);
      let gz = this.sdAt(p.x, p.z + e) - this.sdAt(p.x, p.z - e);
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-5 || s < -1.5) {
        // 壁の奥深く：いちばん近い歩ける所へ
        const c = this.nearestCell(p.x, p.z, r);
        if (c >= 0) {
          const q = this.center(c);
          p.x = q.x;
          p.z = q.z;
        }
        return;
      }
      gx /= gl;
      gz /= gl;
      p.x += gx * (r - s);
      p.z += gz * (r - s);
    }
  }

  // (x,z) にいちばん近い、壁から clear 以上はなれたマス
  nearestCell(x, z, clear = 0, mask = null) {
    const ok = (c) => (mask ? mask[c] : this.walk[c] && this.sd[c] >= clear);
    let c0 = this.cellOf(x, z);
    if (c0 < 0) {
      const i = Math.min(this.W - 1, Math.max(0, Math.floor((x - this.x0) / this.cell)));
      const j = Math.min(this.H - 1, Math.max(0, Math.floor((z - this.z0) / this.cell)));
      c0 = j * this.W + i;
    }
    if (ok(c0)) return c0;
    const ci = c0 % this.W;
    const cj = (c0 - ci) / this.W;
    for (let r = 1; r < 200; r++) {
      let best = -1;
      let bd = Infinity;
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const i = ci + di;
          const j = cj + dj;
          if (i < 0 || j < 0 || i >= this.W || j >= this.H) continue;
          const c = j * this.W + i;
          const d = di * di + dj * dj;
          if (d < bd && ok(c)) {
            bd = d;
            best = c;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  nearestOpen(x, z, clear = 0.3) {
    const c = this.nearestCell(x, z, clear);
    return c < 0 ? { x, z } : this.center(c);
  }

  // 範囲 region [x0,z0,x1,z1]（世界の座標）の中の、歩ける所をランダムに
  randomPoint(region, clear = 0.4) {
    for (let t = 0; t < 400; t++) {
      const x = region ? region[0] + Math.random() * (region[2] - region[0]) : this.x0 + Math.random() * this.W * this.cell;
      const z = region ? region[1] + Math.random() * (region[3] - region[1]) : this.z0 + Math.random() * this.H * this.cell;
      const c = this.cellOf(x, z);
      if (c >= 0 && this.walk[c] && this.sd[c] >= clear) return { x, z };
    }
    const c = this.nearestCell(region ? (region[0] + region[2]) / 2 : this.x0, region ? (region[1] + region[3]) / 2 : this.z0, clear);
    return this.center(c);
  }

  // 2点のあいだが壁にぶつからずに通れるか
  clearLine(a, b, clear) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(d / (this.cell * 0.5));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (this.sdAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) < clear) return false;
    }
    return true;
  }

  // 道順（A*）。曲がり角の点の列を返す（最後は行き先）
  route(a, b, clear = 0.35) {
    if (this.clearLine(a, b, clear)) return [{ x: b.x, z: b.z }];
    const { W, H } = this;
    const okc = (c) => this.walk[c] && this.sd[c] >= clear;
    const s = this.nearestCell(a.x, a.z, clear);
    const g = this.nearestCell(b.x, b.z, clear);
    if (s < 0 || g < 0) return [{ x: b.x, z: b.z }];
    const cost = new Float32Array(W * H).fill(Infinity);
    const from = new Int32Array(W * H).fill(-1);
    const heap = new MinHeap();
    const gi = g % W;
    const gj = (g - gi) / W;
    const hfun = (c) => {
      const i = c % W;
      const dx = Math.abs(i - gi);
      const dz = Math.abs((c - i) / W - gj);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    cost[s] = 0;
    heap.push(s, hfun(s));
    let found = false;
    let steps = 0;
    while (heap.size && steps++ < 120000) {
      const c = heap.pop();
      if (c === g) {
        found = true;
        break;
      }
      const i = c % W;
      const j = (c - i) / W;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
          const nc = nj * W + ni;
          if (!okc(nc)) continue;
          if (di && dj && (!okc(j * W + ni) || !okc(nj * W + i))) continue;
          const nv = cost[c] + (di && dj ? 1.414 : 1);
          if (nv < cost[nc]) {
            cost[nc] = nv;
            from[nc] = c;
            heap.push(nc, nv + hfun(nc));
          }
        }
      }
    }
    if (!found) return []; // つながっていない（呼んだ側でほかの行き先を選ぶ）
    const cells = [];
    for (let c = g; c >= 0; c = from[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => this.center(c));
    const end = this.cellOf(b.x, b.z) >= 0 && this.sdAt(b.x, b.z) >= clear * 0.5 ? { x: b.x, z: b.z } : pts[pts.length - 1];
    pts.push(end);
    // 見通せる所は飛ばして、曲がり角だけ残す
    const out = [];
    let cur = { x: a.x, z: a.z };
    let k = 0;
    while (k < pts.length - 1) {
      let far = k + 1;
      for (let m = pts.length - 1; m > k + 1; m--) {
        if (this.clearLine(cur, pts[m], clear)) {
          far = m;
          break;
        }
      }
      out.push(pts[far]);
      cur = pts[far];
      k = far;
    }
    return out.length ? out : [end];
  }
}

// 2回なめる距離の計算（3-4 チャンファー）。target のマス（mask === which でないマス）からの距離（マス）
// openEdge：地図の外を「歩ける」とみなす（街に埋めこんだシーンの外は街の道なので）
function chamfer(mask, W, H, which, openEdge = false) {
  const d = new Float32Array(W * H);
  for (let k = 0; k < W * H; k++) d[k] = mask[k] === which ? 1e6 : 0;
  const D = 1.414;
  const outside = (which === 1) !== openEdge ? 0 : 1e6;
  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? outside : d[j * W + i]);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!d[k]) continue;
      d[k] = Math.min(d[k], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + D, at(i + 1, j - 1) + D);
    }
  }
  for (let j = H - 1; j >= 0; j--) {
    for (let i = W - 1; i >= 0; i--) {
      const k = j * W + i;
      if (!d[k]) continue;
      d[k] = Math.min(d[k], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + D, at(i - 1, j + 1) + D);
    }
  }
  return d;
}

class MinHeap {
  constructor() {
    this.k = [];
    this.v = [];
  }
  get size() {
    return this.k.length;
  }
  push(key, val) {
    const { k, v } = this;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (v[p] <= v[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop() {
    const { k, v } = this;
    const top = k[0];
    const lk = k.pop();
    const lv = v.pop();
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && v[l] < v[m]) m = l;
        if (r < k.length && v[r] < v[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

// =============================================================
//  見た目
// =============================================================
// GLB の材質（PBR）を、生き物と同じレトロな陰影（Lambert）に。テクスチャはなめらかに拡大（ブロック模様の素材は smoothTex.js で作り直す）
const matCache = new Map();
function toRetro(m) {
  if (matCache.has(m)) return matCache.get(m);
  for (const tex of [m.map, m.emissiveMap]) {
    if (!tex) continue;
    tex.magFilter = THREE.LinearFilter; // 近くでもドット（ブロック）に見えないよう、なめらかに拡大
    tex.anisotropy = 8; // 斜めに見る壁・道もつぶれないように
    tex.minFilter = THREE.LinearMipmapLinearFilter; // 遠くはなめらかに縮める（高い解像度でちらつかないように）
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
  }
  // 壁・床の素材（64×64 のブロック模様）は、なめらかに作り直す（smoothTex.js）
  const map = m.map ? smoothTexture(m.map) : null;
  const emap = m.emissiveMap ? smoothTexture(m.emissiveMap) : null;
  const glow = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b > 0.01 || m.emissiveMap);
  const out = new THREE.MeshLambertMaterial({
    name: m.name,
    map,
    color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1),
    emissive: glow ? m.emissive.clone() : new THREE.Color(0, 0, 0),
    emissiveMap: glow ? emap : null,
    emissiveIntensity: glow ? 0.85 : 0, // 光る材質はひかえめに（強いとブルームで真っ白になる）
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    side: m.side,
    vertexColors: m.vertexColors,
    depthWrite: m.depthWrite,
  });
  matCache.set(m, out);
  return out;
}

// =============================================================
//  座標を変えて地図を見る（シーンの中の座標 ⇔ 世界の座標）
//  生き物・カメラは、どこにいても同じ呼び方で使える（街の広場の子は GisNav）
// =============================================================
class NavView {
  constructor(nav, { x = 0, y = 0, z = 0, rot = 0 } = {}) {
    this.nav = nav;
    this.x = x;
    this.y = y;
    this.z = z;
    this.rot = rot;
    this.c = Math.cos(rot);
    this.s = Math.sin(rot);
    this.speedScale = 0.8;
    this.arrive = 0.3;
  }
  local(x, z) {
    const dx = x - this.x;
    const dz = z - this.z;
    return { x: dx * this.c - dz * this.s, z: dx * this.s + dz * this.c };
  }
  world(lx, lz) {
    return { x: this.x + lx * this.c + lz * this.s, z: this.z - lx * this.s + lz * this.c };
  }
  yawWorld(yaw) {
    return yaw + this.rot;
  }
  radiusFor(size) {
    return Math.min(0.34, size * 0.28);
  }
  contains(x, z, margin = 0) {
    const l = this.local(x, z);
    const n = this.nav;
    return l.x > n.x0 + margin && l.x < n.x0 + n.W * n.cell - margin && l.z > n.z0 + margin && l.z < n.z0 + n.H * n.cell - margin;
  }
  collide(p, r) {
    const l = this.local(p.x, p.z);
    // 地形のある舞台（崖沿いの夜市）：高さごとの地形で当たる
    if (this.nav.terrain && p.y != null) {
      this.nav.collideTerrain(l, p.y - this.y, r);
      const w = this.world(l.x, l.z);
      p.x = w.x;
      p.z = w.z;
      return;
    }
    // 屋根・壁の上より高いところを泳いでいるときは当たらない
    if (p.y != null && this.nav.top && p.y > this.y + this.nav.topNear(l.x, l.z, r + 0.3) + 0.4) return;
    this.nav.collide(l, r);
    const w = this.world(l.x, l.z);
    p.x = w.x;
    p.z = w.z;
  }
  route(a, b, clear) {
    return this.nav.route(this.local(a.x, a.z), this.local(b.x, b.z), clear).map((q) => this.world(q.x, q.z));
  }
  randomPoint(region, clear) {
    const q = this.nav.randomPoint(region, clear);
    return this.world(q.x, q.z);
  }
  nearestOpen(x, z, clear) {
    const l = this.local(x, z);
    const q = this.nav.nearestOpen(l.x, l.z, clear);
    return this.world(q.x, q.z);
  }
  sdAt(x, z) {
    const l = this.local(x, z);
    return this.nav.sdAt(l.x, l.z);
  }
  floorAt(x, z) {
    const l = this.local(x, z);
    return this.y + this.nav.floorAt(l.x, l.z);
  }
  ceilAt(x, z) {
    const l = this.local(x, z);
    return this.y + this.nav.ceilAt(l.x, l.z);
  }
  swimRange(h, loc) {
    const top = loc.indoor ? loc.maxY - 0.5 - h : 3.2 - h;
    return [0.6, Math.max(0.7, top)];
  }
}

// 街（GIS）の地図を、生き物から同じ呼び方で使うための入れもの。広場の子（DJ組・コンビニ組）用
class GisNav {
  constructor(areaId) {
    this.district = TOWN.districtOf(areaId);
    this.speedScale = 1;
    this.arrive = 0.9;
    this.timeout = 160; // 街は広いので、1区間に時間がかかってもあきらめない
  }
  yawWorld(yaw) {
    return yaw;
  }
  radiusFor(size) {
    return size * 0.35;
  }
  collide(p, r) {
    TOWN.collide(p, r);
  }
  route(a, b) {
    return TOWN.roadRoute(a, b);
  }
  randomPoint() {
    return TOWN.randomRoadPoint(this.district);
  }
  nearestOpen(x, z, clear) {
    return TOWN.nearestOpen(x, z, clear + 0.5);
  }
  sdAt(x, z) {
    return TOWN.distAt(x, z) - 0.5;
  }
  floorAt(x, z) {
    return TOWN.isInPlaza(x, z) ? 0.25 : TOWN.seabedY(x, z); // 海底の起伏にそって歩く
  }
  ceilAt() {
    return Infinity;
  }
  swimRange() {
    return [1.6, 6.6];
  }
}

const fetchBin = (url) => fetch(url).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b));
const fetchJson = (url) => fetch(url).then((r) => r.json());
// シーンの模型から、範囲 [x0, z0, x1, z1]（シーンの中の座標）にまん中がある三角を消す
function cutModel(model, [x0, z0, x1, z1]) {
  model.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let n = 0;
  model.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry;
    const pos = g.attributes.position;
    const idx = g.index;
    const nT = (idx ? idx.count : pos.count) / 3;
    const keep = [];
    for (let t = 0; t < nT; t++) {
      let cx = 0, cz = 0;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + k) : t * 3 + k).applyMatrix4(m.matrixWorld);
        cx += v.x / 3;
        cz += v.z / 3;
      }
      if (cx >= x0 && cx <= x1 && cz >= z0 && cz <= z1) { n++; continue; }
      for (let k = 0; k < 3; k++) keep.push(idx ? idx.getX(t * 3 + k) : t * 3 + k);
    }
    if (keep.length === nT * 3) return;
    g.setIndex(keep);
    g.computeBoundingBox();
    g.computeBoundingSphere();
  });
  return n;
}

// 模型の一部（[x0, y0, z0, x1, y1, z1] の中に、三角形のまん中があるもの）を写しとって、新しい形にする（材質はそのまま使う）
// ox・oz：写しとった形の原点にする所（模型の中の座標）
function copyModelPart(model, [x0, y0, z0, x1, y1, z1], ox, oz) {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const out = new THREE.Group();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  model.traverse((m) => {
    if (!m.isMesh || Array.isArray(m.material)) return;
    rel.multiplyMatrices(inv, m.matrixWorld);
    const pos = m.geometry.attributes.position;
    const idx = m.geometry.index;
    const nT = (idx ? idx.count : pos.count) / 3;
    const P = [];
    for (let t = 0; t < nT; t++) {
      const at = (k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
      a.fromBufferAttribute(pos, at(0)).applyMatrix4(rel);
      b.fromBufferAttribute(pos, at(1)).applyMatrix4(rel);
      c.fromBufferAttribute(pos, at(2)).applyMatrix4(rel);
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
      if (cx < x0 || cx > x1 || cy < y0 || cy > y1 || cz < z0 || cz > z1) continue;
      for (const v of [a, b, c]) P.push(v.x - ox, v.y, v.z - oz);
    }
    if (!P.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.computeVertexNormals();
    out.add(new THREE.Mesh(g, m.material));
  });
  return out;
}
// 道路の街灯の下の、光のたまり（本物のライトは増やさない：うすく光る円を道路に置く）
let poolTex = null;
function lightPool(color, r) {
  if (!poolTex) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    poolTex = new THREE.CanvasTexture(cv);
  }
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}
// 模型の街灯を写して、等間隔に並べる（def.lamps：{ box, ox, oz, at: [[x, z, 向き(ラジアン)], ...], pool: [光のたまりの x のずれ, 半径] }）
function addLamps(model, L) {
  const src = copyModelPart(model, L.box, L.ox, L.oz);
  if (!src.children.length) return 0;
  for (const [x, z, rot] of L.at) {
    const lamp = src.clone();
    lamp.position.set(x, 0, z);
    lamp.rotation.y = rot;
    if (L.pool) {
      const p = lightPool('#a8ccff', L.pool[1]);
      p.position.set(L.pool[0], 0.07, 0);
      lamp.add(p);
    }
    model.add(lamp);
  }
  return L.at.length;
}

async function loadScene(file) {
  const base = `models/stage/${file}`;
  const [meta, bytes, gltf] = await Promise.all([fetchJson(`${base}.json`), fetchBin(`${base}.grid.bin`), loader.loadAsync(`${base}.glb`)]);
  repaintSigns(gltf.scene, file); // 模型の看板の文字を Illustrator の書体で描き直す
  gltf.scene.traverse((o) => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(toRetro) : toRetro(o.material);
  });
  return { meta, bytes, model: gltf.scene };
}
function hingesOf(model, meta, view) {
  return meta.hinges
    .map((h) => {
      const obj = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(h.name));
      const w = view.world(h.pos[0], h.pos[2]);
      return obj && { obj, open: h.open, x: w.x, z: w.z, t: 0 };
    })
    .filter(Boolean);
}
// areaK：面ライト（AREA。撮影用の大きな明かり）も、この割合の明るさの点の明かりとして灯す（崖沿いの夜市・修理屋横丁）
function lightsOf(meta, view, areaK = 0) {
  return meta.lights
    .filter((l) => l.type === 'POINT' || l.type === 'SPOT' || (areaK > 0 && l.type === 'AREA'))
    .map((l) => {
      const w = view.world(l.pos[0], l.pos[2]);
      return { pos: new THREE.Vector3(w.x, l.pos[1] + view.y, w.z), color: new THREE.Color(...l.color), power: l.energy * LIGHT_K * (l.type === 'AREA' ? areaK : 1) };
    });
}

// 掘った穴（崖沿いの夜市）の壁と底：街の地面の下が見えないように、内側だけ描く箱（上の面は無し）
function pitLiner([x0, z0, x1, z1], depth) {
  const geo = new THREE.BoxGeometry(x1 - x0, depth, z1 - z0);
  geo.translate((x0 + x1) / 2, -depth / 2, (z0 + z1) / 2);
  const wall = new THREE.MeshLambertMaterial({ color: '#1d3238', side: THREE.BackSide });
  const none = new THREE.MeshBasicMaterial({ visible: false });
  const m = new THREE.Mesh(geo, [wall, wall, none, wall, wall, wall]); // +x, -x, +y（上：無し）, -y（底）, +z, -z
  m.name = 'pit-liner';
  return m;
}

// 舞台の状態（読み込んだあとに中身が入る）
export const STAGE = { locs: {}, embeds: {}, active: 'outdoor', ready: false };

export const locById = (id) => STAGE.locs[id];
// (x,z) がどの舞台か（店の中は街から離れた場所にある）
export function locAt(x, z) {
  for (const L of Object.values(STAGE.locs)) {
    if (!L.indoor) continue;
    const [bx0, bz0, bx1, bz1] = L.bounds;
    if (x > bx0 - 40 && x < bx1 + 40 && z > bz0 - 40 && z < bz1 + 40) return L;
  }
  return STAGE.locs.outdoor;
}
// 埋めこんだシーンの一覧（読みこみのあいだ何万回も調べるので、配列にしておく。シーンを足したら embedsChanged()）
//  2026-12-18 展示版の読みこみが遅い（約25秒のうち10秒がここ）→ まず外枠 E.aabb（シーンの四角と同じ）で、外ならすぐ「ちがう」
let EMBED_LIST = null;
function embedList() {
  if (!EMBED_LIST) EMBED_LIST = Object.values(STAGE.embeds);
  return EMBED_LIST;
}
export function embedsChanged() {
  EMBED_LIST = null;
}
// (x,z) を含む、街に埋めこんだシーン（無ければ null）
export function embedAt(x, z, margin = 0.8) {
  const m = margin < 0 ? -margin : 0; // margin が負なら外へ広がる
  for (const E of embedList()) {
    const b = E.aabb;
    if (b && (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m)) continue;
    if (E.view.contains(x, z, margin)) return E;
  }
  return null;
}
// (x,z) に、埋めこんだシーンの床や物があるか（街の小物を重ねないため）
export function sceneCovers(x, z) {
  for (const E of embedList()) {
    const b = E.aabb;
    if (b && (x < b[0] || x > b[2] || z < b[1] || z > b[3])) continue; // 外枠の外は sample も null
    const v = E.sample(x, z);
    if (v && v !== 'open') return true;
  }
  return false;
}
export function areaAt(x, z) {
  const L = locAt(x, z);
  if (L.indoor) return areaById(L.area);
  return TOWN.areaAt(x, z);
}
// 生き物のたまり場（SPOTS のキー）から、その子が暮らす場所（loc：表示の切り替え用 / nav：地図）
// たまり場が無い子は home（'alley' / 'taxi' / 店の id）、それも無ければエリアの街の道
export function homeOf(act, areaId, home = null) {
  const S = SPOTS[act];
  const where = S ? S.where : home;
  if (where && STAGE.embeds[where]) return { loc: STAGE.locs.outdoor, nav: STAGE.embeds[where].view, region: STAGE.embeds[where].region };
  if (where && STAGE.locs[where]?.indoor) return { loc: STAGE.locs[where], nav: STAGE.locs[where].view, region: null };
  // 街の広場の子・たまり場の無い子：エリアの道を歩く
  const L = Object.values(STAGE.locs).find((l) => l.indoor && l.area === areaId);
  if (!S && L) return { loc: L, nav: L.view, region: null };
  return { loc: STAGE.locs.outdoor, nav: new GisNav(S && where === 'plaza' ? S.area : areaId), region: null };
}
// 巨大な子（クジラ）：外の、エリアの道の地図（ただし道は歩かず、ビルより高いところを回る：creature.js の giant）
export function outdoorHome(areaId) {
  return { loc: STAGE.locs.outdoor, nav: new GisNav(areaId), region: null };
}
// たまり場（SPOTS）を世界の座標で
export function spotOf(act) {
  const S = SPOTS[act];
  if (!S) return null;
  if (S.where === 'plaza') {
    const P = TOWN.PLAZAS.find((p) => p.area.id === S.area);
    if (!P) return null;
    return S.at(P, P.size - 3);
  }
  const view = STAGE.embeds[S.where]?.view || STAGE.locs[S.where]?.view;
  const mv = (p) => p && { ...p, ...view.world(p.x, p.z), ...(p.yaw != null ? { yaw: view.yawWorld(p.yaw) } : {}) };
  const out = { ...S };
  if (S.x != null) Object.assign(out, view.world(S.x, S.z));
  if (S.yaw != null) out.yaw = view.yawWorld(S.yaw);
  out.end = mv(S.end);
  out.far = mv(S.far);
  out.points = S.points?.map(mv);
  if (S.ellipse) out.ellipse = { ...S.ellipse, ...view.world(S.ellipse.x, S.ellipse.z) }; // 楕円は回さない（rot 0 のシーンだけで使う）
  if (S.y != null && view.y) out.y = S.y + view.y;
  return out;
}

// ---------- ぶつかり判定・高さ（カメラ用。どこにいても同じ呼び方） ----------
export function collideWorld(p, r = 0.9) {
  const L = locAt(p.x, p.z);
  if (L.indoor) return L.view.collide(p, Math.min(r, 0.3));
  const E = embedAt(p.x, p.z, 1.0);
  if (E) return E.view.collide(p, Math.min(r, 0.3));
  // 2026-12-18「ビルの間が通れない」：街の建物の地図は 1m のマスなので、体の半径は小さめ（0.45m）にして、見えているすき間は通れるように
  TOWN.collide(p, Math.min(r, 0.45));
  collideExteriors(p, Math.min(r, 0.4));
}
// 外で浮かべる高さの上限（いちばん高いタワー 95m の上まで）
const OUT_TOP = 100;
// 浮かべる高さの範囲 [下, 上]
export function heightRange(x, z, y = null) {
  const L = locAt(x, z);
  if (L.indoor) return [L.view.floorAt(x, z) + 0.7, Math.max(1.0, Math.min(L.maxY, L.view.ceilAt(x, z) - 0.35))];
  const E = embedAt(x, z, 1.0);
  if (E) {
    const lo = E.view.floorAt(x, z) + 0.7;
    if (!E.roofed) return [lo, OUT_TOP];
    // 天井のある建物：天井の下にいるときは天井まで、屋根の上にいるときは屋根より下へ沈まない
    const c = E.view.ceilAt(x, z);
    if (!Number.isFinite(c)) return [lo, OUT_TOP];
    if (y == null || y < c) return [lo, Math.max(lo + 0.2, c - 0.35)];
    return [Math.max(lo, E.view.y + E.nav.topNear(E.view.local(x, z).x, E.view.local(x, z).z, 0.3) + 0.4), OUT_TOP];
  }
  const lo0 = Math.max(1.0, TOWN.seabedY(x, z) + 0.8);
  const room = TOWN.ROOMS.length ? TOWN.roomRange(x, z, y, lo0) : null; // 中に入れる部品のビル（D05 ライブハウス）：1階の天井まで・屋根の上
  if (room) return [room[0], room[1] ?? OUT_TOP];
  const top = exteriorTop(x, z, 0.3); // 建物の屋根の上にいるときは、屋根より下へ沈まない
  if (top != null && y != null && y > top) return [top + 0.6, OUT_TOP];
  return [Math.max(1.0, TOWN.seabedY(x, z) + 0.8), OUT_TOP];
}
// 歩く速さ：店の中とシーンの中（地面の近く）はゆっくり、街の上は速く
export function moveSpeed(p) {
  const L = locAt(p.x, p.z);
  if (L.indoor) return 1.8;
  if (embedAt(p.x, p.z, 0) && p.y < 5) return 2.8;
  return p.y < 4 ? 4.5 : 7.5;
}

// =============================================================
//  読み込みと組み立て（街の設計図 town.js を書きかえるので、buildCity より先に呼ぶ）
// =============================================================
export async function loadStage(scene, { mobile = false } = {}) {
  const root = new THREE.Group();
  scene.add(root);

  // 水の明かり（舞台ごとに色を変える）と、水面から差しこむ光（外だけ）
  const hemi = new THREE.HemisphereLight('#6cc8d0', '#24505a', 2.1);
  scene.add(hemi);
  // 月明かり：頭上の水面の月（moonlight.js の MOON_DIR）と同じ向きから、青白い光。屋上と、月に向いた壁が明るくなる
  const moon = new THREE.DirectionalLight('#c4dcff', 1.35);
  moon.position.copy(MOON_DIR).multiplyScalar(50);
  scene.add(moon);

  // ライトの入れもの（いつも同じ数）
  const pool = [];
  for (let i = 0; i < LIGHT_POOL; i++) {
    const L = new THREE.PointLight('#ffffff', 0, 9, 1.7); // 減り方を少しゆるく（電球のすぐそばで真っ白にならないように）
    L.userData.src = null;
    scene.add(L);
    pool.push(L);
  }

  const outdoor = { ...LOCATIONS[0], group: root, lights: [], hinges: [], extras: [], bounds: [0, 0, 0, 0] };
  STAGE.locs.outdoor = outdoor;

  const [embeds, rooms] = await Promise.all([
    Promise.all(EMBEDS.map(async (def) => ({ def, ...(await loadScene(def.file)) }))),
    Promise.all(LOCATIONS.filter((l) => l.indoor).map(async (def) => ({ def, ...(await loadScene(def.file)) }))),
  ]);

  // ---------- 街に埋めこむシーン ----------
  for (const { def, meta, bytes, model } of embeds) {
    const group = new THREE.Group();
    group.position.set(def.x, EMBED_Y, def.z);
    group.rotation.y = def.rot;
    group.add(model);
    root.add(group);
    if (def.cut) cutModel(model, def.cut);
    // hide：材質の名前で、模型の一部を見えなくする（飲み屋の路地の古い壁。かわりに roji.js が新しいビルを並べる）。ドア（hinge）はそのまま
    if (def.hide) model.traverse((o) => { if (o.isMesh && !o.userData.hinge && def.hide.test(o.material?.name || '')) o.visible = false; });
    if (def.lamps) addLamps(model, def.lamps);
    if (def.liner) group.add(pitLiner(def.pit, def.liner));
    const nav = new Nav(meta, bytes, [0, 0, 0]);
    if (def.cut) nav.cut(def.cut);
    const view = new NavView(nav, { x: def.x, y: EMBED_Y, z: def.z, rot: def.rot });
    const E = { ...def, def, group, nav, view, meta };
    // 外枠（街の座標の四角）
    const cs = [
      [nav.x0, nav.z0],
      [nav.x0 + nav.W * nav.cell, nav.z0],
      [nav.x0, nav.z0 + nav.H * nav.cell],
      [nav.x0 + nav.W * nav.cell, nav.z0 + nav.H * nav.cell],
    ].map(([lx, lz]) => view.world(lx, lz));
    E.aabb = [Math.min(...cs.map((c) => c.x)), Math.min(...cs.map((c) => c.z)), Math.max(...cs.map((c) => c.x)), Math.max(...cs.map((c) => c.z))];
    // 1m のマスのまん中で、シーンの形を town.js に教える
    E.sample = (x, z) => {
      const l = view.local(x, z);
      const c = nav.cellOf(l.x, l.z);
      if (c < 0) return null;
      if (nav.reach0[c]) return 'walk';
      // 床が無く、2m より上にだけ物がある（ひさし・看板・電線の下）は、通れる
      if (!nav.floor[c] && nav.ceil[c] >= 20) return 'open';
      if (nav.top[c] || nav.floor[c]) return { solid: Math.max(1, nav.top[c] / 10) };
      return 'open';
    };
    nav.prefill(def.seeds || [def.view]); // 建物の中のつながっている所（隣のビルの箱の中などは数えない）
    outdoor.lights.push(...lightsOf(meta, view, def.areaLights || 0));
    // 模型の灯り（屋台の琥珀灯・作業灯）の前に置く、小さな点の明かり（シーンの中の座標 [x, y, z, 色, 明るさ]）
    for (const [lx, ly, lz, col, pw] of def.glowLights || []) {
      const w = view.world(lx, lz);
      outdoor.lights.push({ pos: new THREE.Vector3(w.x, ly + view.y, w.z), color: new THREE.Color(col), power: pw });
    }
    outdoor.hinges.push(...hingesOf(model, meta, view));
    STAGE.embeds[def.id] = E;
    embedsChanged();
  }
  // 街の地図を書きかえる（シーンの場所の建物を消す）→ そのあと、シーンの外まわりを街の地図で埋めて仕上げる
  // 道の整理で埋めない所：街に建てた外観（ラッコの配信部屋）と、街の壁にあるドアの前
  const keep = [...EXTERIORS.map((X) => ({ x: X.x, z: X.z, r: 14 })), ...DOORS.filter((d) => !d.embed).map((d) => ({ x: d.at.x, z: d.at.z, r: 10 }))];
  TOWN.carve(Object.values(STAGE.embeds).map((E) => ({ aabb: E.aabb, sample: E.sample })), keep);
  console.info('[town] 道の整理', TOWN.TIDY.result);
  for (const E of Object.values(STAGE.embeds)) {
    E.nav.openOutside((lx, lz) => {
      const w = E.view.world(lx, lz);
      return TOWN.heightAt(w.x, w.z) === 0;
    });
    E.nav.finish([E.def.view, ...(E.def.seeds || [])]); // 入口（エリアマップから飛んだときに立つ所）と店の中からつながっている所だけ
  }
  // 消した建物のはみ出し（TOWN.FILLER）は箱で埋めない：そのマスは streetscape.js の部品のビルと「ビルの裏のかたまり」が埋めるので、
  // 箱を置くと二重に重なって見える（2026-12-16 ユーザー指示「建物が重なってるから綺麗に並べて」）

  // ---------- 店の中 ----------
  for (const { def, meta, bytes, model } of rooms) {
    const group = new THREE.Group();
    group.position.set(...def.offset);
    group.add(model);
    root.add(group);
    const nav = new Nav(meta, bytes, [0, 0, 0]);
    const view = new NavView(nav, { x: def.offset[0], z: def.offset[2] });
    nav.finish([def.spawn]);
    const [ox, , oz] = def.offset;
    STAGE.locs[def.id] = {
      ...def,
      group,
      view,
      meta,
      bounds: [meta.bounds[0] + ox, meta.bounds[1] + oz, meta.bounds[2] + ox, meta.bounds[3] + oz],
      lights: lightsOf(meta, view),
      hinges: hingesOf(model, meta, view),
      extras: [],
      spawnWorld: { x: def.spawn.x + ox, z: def.spawn.z + oz, yaw: def.spawn.yaw },
    };
  }

  // ---------- 街に建てる建物（EXTERIORS） ----------
  await Promise.all(
    EXTERIORS.map(async (X) => {
      try {
        const g = await loader.loadAsync(X.file);
        repaintSigns(g.scene, X.file.split('/').pop().replace(/\.glb$/, ''));
        g.scene.traverse((o) => {
          if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(toRetro) : toRetro(o.material);
        });
        g.scene.position.set(X.x, TOWN.seabedY(X.x, X.z) - 0.05, X.z);
        g.scene.rotation.y = X.rot;
        g.scene.userData.outdoor = true;
        root.add(g.scene);
        X.group = g.scene;
      } catch (e) {
        console.warn(`[stage] ${X.label} の外観を読めなかった`, e);
      }
    }),
  );

  // ---------- 店のドア ----------
  for (const d of DOORS) {
    if (d.embed) {
      const E = STAGE.embeds[d.embed];
      const w = E.view.world(d.at.x, d.at.z);
      const nw = E.view.world(d.at.x + d.at.nx, d.at.z + d.at.nz);
      d.out = { x: w.x, z: w.z, nx: nw.x - w.x, nz: nw.z - w.z };
      d.reach = 0.75; // 細かい地図の中なので、ドアのすぐ前まで行ける
      d.extras = outdoor.extras;
      addDoorDressing(E.group, outdoor.extras, { ...d, out: d.at }, false);
    } else {
      d.out = { ...d.at };
      d.reach = 1.7; // 街の当たり判定は粗いので、少し手前で入る
      if (!d.plain) addDoorDressing(root, outdoor.extras, d, true); // plain：建物にドアと看板がある（外観の建物）
    }
    const L = STAGE.locs[d.loc];
    d.insideWorld = { x: d.inside.x + L.offset[0], z: d.inside.z + L.offset[2] };
  }

  // ---------- 切り替え・毎フレーム ----------
  let lightTimer = 0;
  let cityGroup = null;
  const api = {
    hemi,
    setCity(g) {
      cityGroup = g;
    },
    setActive(id) {
      STAGE.active = id;
      const out = id === 'outdoor';
      for (const E of Object.values(STAGE.embeds)) E.group.visible = out;
      for (const L of Object.values(STAGE.locs)) if (L.indoor) L.group.visible = L.id === id;
      if (cityGroup) cityGroup.visible = out;
      for (const c of root.children) if (c.userData.outdoor) c.visible = out;
      const L = STAGE.locs[id];
      hemi.color.set(L.sky[0]);
      hemi.groundColor.set(L.sky[1]);
      hemi.intensity = L.sky[2];
      moon.intensity = out ? 1.35 : 0;
      for (const p of pool) {
        p.userData.src = null;
        p.intensity = 0;
      }
      lightTimer = 0;
    },
    get active() {
      return STAGE.locs[STAGE.active];
    },
    update(t, dt, camPos) {
      const L = STAGE.locs[STAGE.active];
      // 近くの明かりを灯す（遠いものは霧で見えないので消す）
      lightTimer -= dt;
      if (lightTimer <= 0) {
        lightTimer = 0.3;
        const pick = L.lights
          .map((l) => ({ l, s: l.power / (l.pos.distanceToSquared(camPos) + 9) }))
          .filter((e) => e.l.pos.distanceToSquared(camPos) < 60 * 60)
          .sort((a, b) => b.s - a.s)
          .slice(0, LIGHT_POOL)
          .map((e) => e.l);
        const keep = new Set(pick);
        const free = pool.filter((p) => !keep.has(p.userData.src));
        for (const p of pool) if (keep.has(p.userData.src)) keep.delete(p.userData.src);
        for (const l of keep) {
          const p = free.shift();
          if (!p) break;
          p.userData.src = l;
          p.position.copy(l.pos);
          p.color.copy(l.color);
          p.intensity = 0;
          p.distance = L.indoor ? 7 : 11;
        }
        for (const p of free) p.userData.src = null;
      }
      for (const p of pool) {
        const want = p.userData.src ? p.userData.src.power : 0;
        p.intensity += (want - p.intensity) * (1 - Math.exp(-dt * 6));
      }
      // ドア：人が近づくと開く
      for (const h of L.hinges) {
        const near = Math.hypot(camPos.x - h.x, camPos.z - h.z) < 2.4;
        h.t += ((near ? 1 : 0) - h.t) * (1 - Math.exp(-dt * 5));
        h.obj.rotation.y = h.open * h.t;
      }
      for (const e of L.extras) e(t, dt);
    },
  };
  api.setActive('outdoor');
  STAGE.ready = true;
  STAGE.api = api;
  return api;
}

// ---------- 消した建物の、シーンの外にはみ出した部分を箱で埋め直す ----------
// ---------- 店のドア：ネオンの枠と、店の名前の看板 ----------
// big：街の建物の壁のドア（遠くからも分かるよう、ドアの上に大きな看板も）
function addDoorDressing(parent, extras, d, big) {
  const g = new THREE.Group();
  const { x, z, nx, nz } = d.out;
  g.position.set(x + nx * 0.06, big ? 0 : 0, z + nz * 0.06);
  g.rotation.y = Math.atan2(nx, nz); // 看板の表がドアの外を向く
  const col = new THREE.Color(d.color).multiplyScalar(2.4);
  const neon = new THREE.MeshBasicMaterial({ color: col });
  const W = big ? 1.6 : 1.3;
  const H = big ? 2.6 : 2.45;
  for (const [w, h, px, py] of [
    [0.06, H, -W / 2, H / 2],
    [0.06, H, W / 2, H / 2],
    [W + 0.06, 0.06, 0, H],
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), neon);
    m.position.set(px, py, 0);
    g.add(m);
  }
  if (big) {
    // 街の壁のドア：黒い扉と、上の大きな看板
    const door = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.06, H - 0.06), new THREE.MeshLambertMaterial({ color: '#141018', emissive: d.color, emissiveIntensity: 0.12 }));
    door.position.set(0, H / 2, -0.01);
    g.add(door);
    const tex = signTexture(d.sign, { style: 1 });
    const sw = 4.2;
    const sh = sw / tex.userData.aspect;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(d.color).multiplyScalar(2.0) }));
    sign.position.set(0, H + 0.5 + sh / 2, 0.02);
    g.add(sign);
    // 足もとの光
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(d.color).multiplyScalar(1.2), transparent: true, opacity: 0.35, depthWrite: false });
    const mat2 = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, 1.6), mat);
    mat2.rotation.x = -Math.PI / 2;
    mat2.position.set(0, 0.03, 0.8);
    g.add(mat2);
  } else {
    // 路地のドア：縦の看板（ドアの横の壁。ドアの上はひさしに隠れるので）
    const tex = signTexture(d.sign, { vertical: true, style: 1 });
    const sw = 0.26;
    const sh = sw / tex.userData.aspect;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(d.color).multiplyScalar(1.8) }));
    sign.position.set(-(W / 2 + 0.26), 0.7 + sh / 2, 0.02);
    g.add(sign);
  }
  g.userData.outdoor = true;
  parent.add(g);
  extras.push((t) => {
    // ときどき瞬くネオン
    const k = Math.sin(t * 13 + x) > 0.97 ? 0.4 : 1;
    neon.color.copy(col).multiplyScalar(k);
  });
}
