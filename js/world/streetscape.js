// =============================================================
//  街並み：部品（models/assets/）のビル・小物・看板・海の小物を、夜海不夜城の道に並べる
//
//  ・ビル（B01〜B26 / N 店 / V 高さちがい）：通りに面した壁（town.js の FRONTAGES）ごとに、壁にそって横に並べる。
//    エリアごとに使うビルと高さの幅（STYLE）を決め、となりと高さの近いものを。正面は壁の線にそろえる。
//    ビルどうしは重ならない（足もとの長方形で判定）。区画の土地は面している通りどうしで分け、すき間は最後にうめる
//  ・小物（L01〜L28）：ビルの前の歩道に。ゴミ袋はかたまりで、空き缶や段ボールをそばに。
//    自販機・自転車・室外機・ビールケース・傘・立て看板なども、ビルの前にときどき
//  ・看板・信号（T02〜T19）：街灯・道路標識・カラーコーンは歩道のふち、広い道には信号。
//    電柱（T01）は歩道のふちに 20m おきに1列（向かいには立てない）、となりどうしを電線でつなぐ
//    ホストクラブのエリアには、ホストの看板を壁に。大きなゲートは通りの入口に
//  ・海の小物（S01〜S20）：海藻・サンゴ・イソギンチャク・岩・貝を、壁ぎわと、ひらけた場所に
//  ・高さちがいのビル（V01〜V12、vertical.glb）・ネオン街の店（N01〜N12、street.glb）も STYLE の中に。
//    いちばん高いタワー（67〜95m）は街に数本だけ、大通りぞいに離して。路上の小物（P01〜P26）も少しずつまぜる
//  ・海の建築（O01〜O06、models/assets/ocean.glb）：街の目印として1つずつ、街じゅうに離して建てる。
//    O06（門）は道をまたいで、柱を左右の区画に
//  元の建物（GISの形）は見た目には出さず、当たり判定の地図としてだけ使う。
//  同じ部品はまとめて1回で描く（InstancedMesh）
// =============================================================
import * as THREE from 'three';
import { smoothTexture } from './smoothTex.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TOWN from './town.js';
import { sceneCovers, embedAt, STAGE, EMBEDS } from './stage.js';
import { rng } from './textures.js';
import { zoneOf } from '../data/areas.js';
import { genreOfArea, FACILITIES } from './landmarks.js';
import { addNeon } from './neonfield.js';
import { repaintSigns } from './signRepaint.js';
import { fillSign, measureSign } from './signFont.js'; // 看板の文字は Illustrator の書体（ADSかざぐるま）で
import { KAN_LOOK, dressKanraku, roofScreen, screenMaterial, bulbMaterial } from './kanraku.js'; // 歓楽街だけの光る飾り（電光掲示板・ネオンの柱・電球の列）
import { DISTRICT_LOOK, dressDistrict, pulseMaterial } from './districts.js'; // 音楽街・商業街・大通りの個性（住宅街はそのまま）
import { CROSSING, crossingFree, crossingNear, crossingArea, applyCrossingGround, crossingLights, ledMaterial, addHotGlow } from './crossing.js'; // 歓楽街の入口のネオン交差点
import { ROJI, rojiFree, rojiNear, applyRojiGround, rojiLights } from './roji.js'; // 路地裏の高層ビル・通り・広場の飲食店（2026-12-17）

const loader = new GLTFLoader();
const NOKAN = typeof location !== 'undefined' && /[?&]nokan\b/.test(location.search); // 見くらべ用：?nokan で歓楽街・各エリアの個性の飾りを出さない
let MOBILE = false; // スマホ：建物の光の模様は省く（軽く）
const WHITE = new THREE.Color(1, 1, 1);

// ---------- エリアごとの街並み（統一感を出すため、エリアごとに使うビルと高さの幅を決める） ----------
// set：そのエリアで使うビル（B 部品のビル / N ネオン街の店 / V 高さちがいのビル）
// band：通りに並ぶビルの高さの幅（m）。となりのビルとは高さが近いものを選ぶ（通りの壁がそろう）
// narrow：すき間をうめる細いビル（エリアに合うものだけ。歓楽街の無料案内所が住宅街に出ないように）
// 2026-12-13「雰囲気が合っていない・建物をエリアごとにそろえて」→ 種類ごとにまとめた（住宅街は住まいと町の店、商業街は店、音楽街は音楽の店…）
// 歓楽街の新しいビル（tools/district_bldg_to_glb.py → models/assets/kan1〜6.glb・towers_c.glb）
const KAN_LOW = ['D15_Jelly_Lounge_O', 'D16_Shell_Theater_O', 'D17_LED_Dance_Club_O']; // 低い店（6〜14m）
const KAN_TALL = ['D18_Screen_Tower_O', 'D19_Round_LED_Tower_O', 'D20_Terrace_Night_O', 'D21_Twin_Atrium_O', 'D22_Folding_Screen_O', 'D23_Vertical_LED_O',
  'D24_Coral_Arch_O', 'D25_Fin_Show_O', 'D26_Spiral_Rock_O', 'D27_Shelf_Coral_Club_O', 'D28_Jelly_Neon_Club_O', 'D29_Fish_Screen_O',
  'R01_Stair_Tenant_C', 'R02_Tile_Tower_C', 'R03_Pipe_Works_C', 'R04_Stepped_Inn_C', 'R05_Fin_Slim_C', 'R06_Cooling_Tower_C', 'R07_Market_Tower_C', 'R08_Coral_Apartment_C']; // 高いビル（30〜48m）
const KAN_NEW = new Set([...KAN_LOW, ...KAN_TALL]);
const KAN_PROPS = ['D31_Coral_Planter_O', 'D33_Reef_Cluster_O']; // 新しいビルの前の、枝珊瑚の植えこみ・付着礁
// 正面がほとんど扉と丸い壁のビル：植えこみを置かない幅（通りにそった 0〜1）
const DOOR_SPAN = { D17_LED_Dance_Club_O: [0, 1] };
const OWN = (n) => n[0] === 'D' || n[0] === 'R'; // 部品そのままの色・電飾のビル（壁を塗らない・飾りを足さない）
const STYLE = {
  // 2026-12-17「路地裏こういう店をメインにおいて（Yakai_Dining_Blocks）」→ 路地裏の通りは飲食店のビル D09〜D14 を中心に（favor で選ばれやすく）。低い提灯の居酒屋・バーを少しだけ
  roji: { band: [4, 17], favor: 8, set: ['D09_Dining_Corner_O', 'D10_Terrace_Diner_O', 'D11_Ramen_Wedge_O', 'D12_Sushi_Slim_O', 'D13_Charcoal_Tavern_O', 'D14_Bridge_Kappo_O', 'B20_Izakaya_Lanterns', 'N02_Seabed_Izakaya', 'B13_Bar'], narrow: ['B20_Izakaya_Lanterns', 'B13_Bar', 'B12_Closed_Shop'] }, // 路地裏：飲食店の並び
  snack: { band: [4, 13], set: ['D02_Stair_Alley_K', 'D02_Stair_Alley_H', 'D04_Terrace_Bar_K', 'D04_Terrace_Bar_H', 'N02_Seabed_Izakaya', 'B13_Bar', 'B20_Izakaya_Lanterns', 'B12_Closed_Shop', 'N09_Fish_Diner', 'V02_alley_snack', 'V01_alley_izakaya', 'B01_Narrow_Tenant'], narrow: ['B13_Bar', 'B20_Izakaya_Lanterns', 'B01_Narrow_Tenant'] },
  // 2026-12-17「これを歓楽街に設置して（Yakai_Neon_Quarter・LED_Towers・LED_Avenue・Reef_Landmarks・珊瑚の歓楽街・Neon_Festival）。地味な建物と置き換えて」
  //  「この茶色い建物消して。路地裏の高いビル（Yakai_Alley_Towers）に変えて。小さい建物も、さっき送ったのに」
  //  → 歓楽街（キャバ・ホスト）の通りから、単色の箱のビル（雑居ビル B01・細長いビル B14・小さなホテル B05・漫画喫茶 B18・ガラスのタワー B03・
  //    ナイトホテル N07・V04/V05/V08 のタワー）を外し、新しいネオンのビル D15〜D29 と路地裏の高層ビル R01〜R08（_C）を中心に（favor）
  kyaba: { band: [6, 48], favor: 6, set: [...KAN_LOW, ...KAN_TALL, 'D01_Neon_Corner_K', 'D02_Stair_Alley_K', 'D01_Neon_Corner_H', 'D03_Glass_Hall_K', 'D04_Terrace_Bar_K', 'N03_Deep_Arcade', 'N04_Karaoke_Tower', 'B16_Love_Hotel_Lumina', 'B10_Arcade'], narrow: ['D04_Terrace_Bar_K', 'D02_Stair_Alley_K'] }, // 歓楽街：ネオンのクラブ・LED のビル・ゲームセンター
  host: { band: [10, 48], favor: 6, set: [...KAN_LOW, ...KAN_TALL, 'D01_Neon_Corner_H', 'D02_Stair_Alley_H', 'D03_Glass_Hall_H', 'D03_Glass_Hall_K', 'D04_Terrace_Bar_H', 'B16_Love_Hotel_Lumina'], narrow: ['D04_Terrace_Bar_H', 'D02_Stair_Alley_H'] },
  dj: { band: [5, 42], favor: 5, set: ['D05_Live_Hall_O', 'D06_Record_Shop_O', 'D07_Sunken_Club_O', 'D08_Studio_Tower_O', 'D01_Neon_Corner_M', 'D02_Stair_Alley_M', 'N10_Abyss_Club', 'N11_Record_Store', 'N04_Karaoke_Tower', 'B21_Live_House', 'B11_Parking_Garage', 'V07_music_stack', 'V04_karaoke'], narrow: ['N11_Record_Store', 'B14_Slim_Mixed_Use'] }, // 音楽街：クラブ・レコード・ライブハウスとコンクリート
  konbini: { band: [4, 38], set: ['D06_Record_Shop_O', 'D08_Studio_Tower_O', 'B18_Internet_Manga_Cafe', 'B06_Department_Store', 'V06_department'], narrow: ['B14_Slim_Mixed_Use', 'B17_Free_Information_Center'] }, // 商業街：レコード店・スタジオ・漫画喫茶・デパート
  taxi: { band: [10, 55], set: ['B06_Department_Store', 'B03_Glass_Tower', 'B25_Multistory_Car_Park', 'B05_Small_Hotel', 'N07_Night_Hotel', 'V06_department', 'V08_glass_hotel', 'V09_twin_tower'], narrow: ['B14_Slim_Mixed_Use', 'B01_Narrow_Tenant'] }, // 大通り：オフィス・ガラスのビル・デパート
  jutaku: { band: [4, 20], set: ['B04_Apartment', 'V03_apartment', 'N08_Coin_Laundry', 'B07_Laundry', 'B15_Concrete_Annex', 'B12_Closed_Shop', 'B19_Gyudon_Shop', 'B01_Narrow_Tenant'], narrow: ['B12_Closed_Shop', 'B01_Narrow_Tenant'] }, // 住宅街：マンションと町の小さな店（ネオンの店は置かない）
  highway: { band: [6, 14], set: ['B11_Parking_Garage', 'B25_Multistory_Car_Park', 'B26_Coin_Parking_Entrance'], narrow: ['B26_Coin_Parking_Entrance', 'B12_Closed_Shop'] },
};
// D〜：細かいネオンのビル（tools/district_bldg_to_glb.py → models/assets/district.glb・district2.glb）。色ちがいは _K 歓楽街 ピンク／_H ホスト街 赤と金／_M 音楽街 青とすみれ
//   D01 ネオン角ビル・D02 階段の横丁（_K _H _M）、D03 斜めガラスの会館・D04 段丘のバー（歓楽街だけ：_K _H。2026-12-15「歓楽街に追加」）
//   2026-12-15「細かい茶色の低いビルばかりで住宅街みたい。こういうビルを歓楽街か音楽街に、何個か、色を変えて区別して」
//   D05 ライブハウス UNDERTOW・D06 試聴レコード店・D07 半地下の DJ クラブ・D08 高層レコーディングスタジオ（元の色 _O。district3.glb・district4.glb）
//   2026-12-15「住宅のような建物（レンガ・タイルの低い建物）を消して、入れ替えで配置」：住宅街の外から、本屋 N12・コインランドリー N08・牛丼 B19・
//   ランドリー B07・ドラッグストア B08・タイルのオフィス B02・アパート B04・電器店 N05・コンクリートの別棟 B15・
//   レンガの食堂 N01・閉じた店 B12（商業街）を外した（住宅街はそのまま）
//   D07 は地面の 1.9m 下に床がある：音楽街（DJ広場）だけに、何棟かだけ（CLUB_MAX）。足もとの地面に穴を開ける（pits → city.cutPits）
const CLUB = 'D07_Sunken_Club_O';
const CLUB_MAX = 6;
const STYLE_OF_ZONE = { kanraku: 'kyaba', ongaku: 'dj', shogyo: 'konbini', jutaku: 'jutaku', odori: 'taxi' }; // エリアの外の通りは、生活圏で
// ビルの壁の色：生活圏ごとの色見本から、ビルごとに1色（null = 元の色のまま）。となりと同じ色が続きにくいように
const PAINT = {
  kanraku: ['#8a2d5c', '#c0607a', '#2a2230', '#b08a3a', '#6e2232', '#e0b4c4', '#4a2a4a', '#d8c8b0'], // 歓楽街：マゼンタ・ローズ・黒・金・ワイン・パールピンク
  ongaku: ['#3a3f8f', '#6a3fa0', '#1e1e2a', '#4c6a8c', '#2f7f86', '#8a8f9a', '#5a2a6a'], // 音楽街：藍・すみれ・黒・コンクリートの青・青緑
  shogyo: ['#e8e6de', '#8fcfbf', '#9cc3e6', '#e6d27a', '#e08a6a', '#f2f0ea', '#b8d8a8'], // 商業街：白いタイル・ミント・水色・レモン・コーラル
  jutaku: ['#e8dcc0', '#b86a4a', '#8ca07a', '#9a4a3a', '#a8bccc', '#c8a050', '#d8d0c8'], // 住宅街：クリーム・テラコッタ・セージ・レンガ・うすい青・からし
  odori: ['#7a8a9a', '#3c6c9a', '#8a6a4a', '#2a2e36', '#c0b090', '#a0a8b0', '#5a6a5a'], // 大通り：鋼・ガラスの青・ブロンズ・黒・砂色
};
let lastPaint = null;
const pr = rng(5150); // 色選び用（街の並び方の乱数とは別にする：並び方が変わらないように）
// 通りの色：1つの通りのビルは、同じ色の濃い・薄いでそろえる（ときどき同じ生活圏のとなりの色）。ばらばらの色が並ばないように
let street = null; // { zone, base, alt }
function streetPaint(zone) {
  const pal = PAINT[zone] || PAINT.odori;
  const i = Math.floor(pr() * pal.length);
  street = { zone, base: new THREE.Color(pal[i]), alt: new THREE.Color(pal[(i + 1 + Math.floor(pr() * 2)) % pal.length]) };
}
function paintOnStreet(zone) {
  if (!street || street.zone !== zone) streetPaint(zone);
  const c = (pr() < 0.18 ? street.alt : street.base).clone();
  return c.offsetHSL(0, (pr() - 0.5) * 0.06, (pr() - 0.5) * 0.08);
}
function paintFor(zone, name) {
  const pal = PAINT[zone] || PAINT.odori;
  if (pr() < 0.12) return (lastPaint = null); // ときどき元の色のまま
  let c;
  for (let k = 0; k < 4; k++) {
    c = pal[Math.floor(pr() * pal.length)];
    if (c !== lastPaint) break;
  }
  lastPaint = c;
  return new THREE.Color(c);
}
const NARROW = ['B14_Slim_Mixed_Use', 'B17_Free_Information_Center', 'B01_Narrow_Tenant']; // すき間をうめる細いビル
const V_SKY = ['V10_terrace', 'V11_spire', 'V12_crown']; // 67〜95m（街の目印になるタワー）
const SKY_ZONES = new Set(['shogyo', 'odori', 'ongaku']); // 2026-12-17 歓楽街には単色の目印タワーを立てない（新しいビルで高低差）
// 高低差（2026-12-13）：低い店のすぐうしろに高層ビルがそびえる、谷のような街に
//  ・通りのビル：となりと高さをそろえすぎない。のびる形のビル（STRETCH）はときどき縦にのばす
//  ・区画の奥（ビルの裏のかたまり）にも、高層ビルを立てる（BACK_TOWERS。通りの低い店の奥にそびえる）
//  ・いちばん高いところは海面（118m）の少し下まで
const TOP_H = 112;
const STRETCH = new Set(['B03_Glass_Tower', 'B14_Slim_Mixed_Use', 'N07_Night_Hotel', 'N04_Karaoke_Tower', 'V04_karaoke', 'V05_host_tower', 'V06_department', 'V07_music_stack', 'V08_glass_hotel', 'V09_twin_tower']);
// 区画の奥の高層ビルも、生活圏に合うものだけ（住宅街に音楽のビル・ホストのタワーを立てない）
const BACK_TOWERS = {
  kanraku: KAN_TALL, // 2026-12-17 歓楽街は新しいビルと路地裏の高層ビルに（単色のタワーをやめた）
  ongaku: ['V07_music_stack', 'V04_karaoke', 'V11_spire', 'B03_Glass_Tower'],
  shogyo: ['V06_department', 'V09_twin_tower', 'V10_terrace', 'B03_Glass_Tower'],
  odori: ['V09_twin_tower', 'V08_glass_hotel', 'V06_department', 'V11_spire', 'V12_crown', 'B03_Glass_Tower'],
  jutaku: ['V03_apartment', 'B04_Apartment', 'V10_terrace'],
};
const BACK_TOWER_H = { kanraku: [34, 62], ongaku: [36, 100], shogyo: [34, 104], odori: [50, 112], jutaku: [18, 44] };
// 海の建築（Ocean Architecture）：1つずつ。O06 は道をまたぐ門
const OCEAN = ['O01_Tidal_Fold', 'O02_Current_Vortex', 'O03_Origami_Reef', 'O04_Pelagic_Capsule', 'O05_Checker_Current'];
const GATE = 'O06_Abyss_Gate';
const GATE_OPEN = 4.6; // 門の通り抜けられる幅（m）
const BAGS = ['L01_Trash_Bag_Black', 'L02_Trash_Bag_White', 'L03_Trash_Bag_Blue', 'P05_Garbage_Bags'];
const CANS = ['L04_Empty_Can_Red', 'L05_Empty_Can_Blue', 'L06_Empty_Can_Green', 'L07_Crushed_Can'];
const VENDING = ['L10_Vending_DRINK', 'L11_Vending_OCEAN', 'L12_Vending_24H', 'L13_Vending_COFFEE', 'P01_Red_Vending', 'P02_Blue_Vending', 'P03_White_Vending'];
// 食べ物の店（N01・N02・N09）の前：屋台・ちょうちん・丸いす・ガスボンベ・立て看板
const FOOD_SHOPS = new Set(['D09_Dining_Corner_O', 'D10_Terrace_Diner_O', 'D11_Ramen_Wedge_O', 'D12_Sushi_Slim_O', 'D13_Charcoal_Tavern_O', 'D14_Bridge_Kappo_O', 'N01_Tide_Ramen', 'N02_Seabed_Izakaya', 'N09_Fish_Diner', 'N06_Wharf_Market', 'B09_Ramen_Shop', 'B20_Izakaya_Lanterns', 'B19_Gyudon_Shop']);
const BIKES = ['L21_City_Bicycle_Blue', 'L22_City_Bicycle_Red'];
const ROAD_SIGNS = ['T05_Road_Sign_1', 'T06_Road_Sign_2', 'T07_Road_Sign_3', 'T08_Road_Sign_4', 'T09_Road_Sign_5', 'T10_Road_Sign_6'];
const HOST_FLAT = ['T11_Host_Sign_Noir', 'T13_Host_Sign_Lunar', 'T15_Host_Sign_Midnight'];
const HOST_TALL = ['T12_Host_Sign_Vertical', 'T14_Host_Sign_Rose'];
// ---------- 海の生態系：ジャンル（エリア）ごとに、育つ生き物・色・光る割合・しげり方を変える ----------
// base：壁ぎわ・屋上・電柱のまわり / reef：ひらけた海底のサンゴ礁 / tint：色（部品の色にかける）/ glow：光る色（生物発光）
const ECO = {
  kanraku: { density: 1.0, glowP: 0.3, base: ['S11_Anemone', 'S16_Glowing_Anemone', 'S05_Branching_Coral_1', 'S03_Seaweed_3', 'S18_Spiral_Seashell'], reef: ['S05_Branching_Coral_1', 'S06_Branching_Coral_2', 'S08_Branching_Coral_4', 'S10_Sea_Fan', 'S16_Glowing_Anemone'], tint: ['#ff8fb4', '#ff6f86', '#ffb0d0', '#f07aa8', '#ffc0a0'], glow: ['#ff4fc0', '#ff6f9a'] },
  ongaku: { density: 0.9, glowP: 0.42, base: ['S09_Tube_Sponge', 'S16_Glowing_Anemone', 'S10_Sea_Fan', 'S01_Seaweed_1', 'S11_Anemone'], reef: ['S10_Sea_Fan', 'S07_Branching_Coral_3', 'S09_Tube_Sponge', 'S16_Glowing_Anemone', 'S20_Long_Seaweed_Cluster'], tint: ['#8f9cff', '#a88cff', '#7fe8ff', '#b0b8ff', '#6fb0ff'], glow: ['#4fa8ff', '#a070ff', '#4ff0ff'] },
  roji: { density: 1.25, glowP: 0.14, base: ['S01_Seaweed_1', 'S02_Seaweed_2', 'S04_Seaweed_4', 'S20_Long_Seaweed_Cluster', 'P26_Seaweed_Clump', 'S11_Anemone', 'S17_Scallop_Shell', 'S18_Spiral_Seashell'], reef: ['S20_Long_Seaweed_Cluster', 'S02_Seaweed_2', 'S11_Anemone', 'S12_Rock_Cluster', 'S04_Seaweed_4'], tint: ['#7fb070', '#9ab060', '#6fa080', '#ffb070', '#e8c8a0'], glow: ['#ffb35a', '#ffd070'] },
  life: { density: 0.75, glowP: 0.1, base: ['S09_Tube_Sponge', 'S17_Scallop_Shell', 'S14_Kelp_Covered_Pole', 'S20_Long_Seaweed_Cluster', 'S11_Anemone'], reef: ['S05_Branching_Coral_1', 'S06_Branching_Coral_2', 'S12_Rock_Cluster', 'S14_Kelp_Covered_Pole', 'S09_Tube_Sponge'], tint: ['#f4f0d8', '#ffe8a0', '#a8e0a8', '#e0f0f0', '#ffd8b0'], glow: ['#7ff0b0', '#c0ff9a'] },
  odori: { density: 0.7, glowP: 0.08, base: ['S12_Rock_Cluster', 'S20_Long_Seaweed_Cluster', 'S14_Kelp_Covered_Pole', 'S17_Scallop_Shell'], reef: ['S12_Rock_Cluster', 'S10_Sea_Fan', 'S14_Kelp_Covered_Pole', 'S20_Long_Seaweed_Cluster', 'S08_Branching_Coral_4'], tint: ['#a8b0c0', '#d8b080', '#80a890', '#c09070', '#b8c8d0'], glow: ['#ffe07a', '#7ff6ff'] },
};
// 群生している場所と、何もない場所（ゆるい模様の値が高いところだけに生き物が集まる）
const colonyAt = (x, z) => {
  const a = Math.sin(x * 0.041 + Math.sin(z * 0.057) * 2.1) * 0.5 + 0.5;
  const b = Math.sin(z * 0.047 - Math.cos(x * 0.033) * 1.7 + 1.3) * 0.5 + 0.5;
  return a * 0.6 + b * 0.4 + (Math.sin(x * 0.19 + z * 0.13) * 0.5 + 0.5) * 0.15 - 0.075;
};
// 海流にそって揺れるもの / 光ってよいもの
const SWAYS = /Seaweed|Kelp|Anemone|Sea_Fan|sea_fan|P26|C12_Coral/;
const CAN_GLOW = /Anemone|Coral|coral|Sponge|sponges|Sea_Fan|sea_fan|staghorn/;

// ビルの裏のかたまり（ビルとビルのすき間・区画の奥を埋める箱）の見た目。
// 箱のままだと「ただの四角」に見えるので、壁に窓・階の線・雨だれのよごれ・根もとの海藻とフジツボを描く（絵は使わず、場所から計算）
// colors：壁の色（箱ごとにどれか）/ kinds：[窓が並ぶ, 窓の少ない裏壁, 横長の帯窓] の割合 / lit：明かりのついた窓の割合
const BACK_LOOK = {
  colors: ['#66727c', '#56646e', '#7c7464', '#74584c', '#4c6a66', '#6c6a5a', '#5a5470', '#808890', '#6a5e52'],
  kinds: [0.5, 0.28],
  lit: 0.42,
  winColors: ['#ffd08a', '#ffe7b8', '#9fe8ff', '#ff8ad8', '#c8a0ff'],
};
// ビルの裏のかたまりの屋上の設備：室外機・給水タンク・階段室（上から見て、ただの板に見えないように）
//  ひとつの屋上に 1〜4個。ふちから 1m 内側に、重ならないように置く。高層ビルが建った屋上には置かない
function roofKit({ HT, isBack, GW, GH, rects }) {
  const rr = rng(7171);
  const kinds = [
    { geo: new THREE.BoxGeometry(1.0, 0.75, 0.8).translate(0, 0.375, 0), cols: ['#9aa6ad', '#b4bcc0', '#8c979e'], r: 0.75 }, // 室外機
    { geo: new THREE.CylinderGeometry(0.65, 0.65, 1.3, 10).translate(0, 1.15, 0), cols: ['#5e8a96', '#7a9aa0', '#a0a8a8'], r: 0.8 }, // 給水タンク（台の上）
    { geo: new THREE.BoxGeometry(1.2, 0.5, 1.2).translate(0, 0.25, 0), cols: ['#4a5258', '#555c60'], r: 0.8, under: 1 }, // タンクの台
    { geo: new THREE.BoxGeometry(2.2, 2.4, 2.6).translate(0, 1.2, 0), cols: ['#7a7e80', '#6c7276', '#84807a'], r: 1.7 }, // 階段室
    { geo: new THREE.BoxGeometry(0.7, 0.9, 0.6).translate(0, 0.45, 0), cols: ['#d0d4d0', '#a8b0b4'], r: 0.55 }, // 小さな室外機・換気口
  ];
  const lists = kinds.map(() => []);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  // 高層ビルが建った屋上のマス
  const towerCell = new Uint8Array(GW * GH);
  for (const R of rects) if (R.tower) for (let j = R.j0; j <= R.j1; j++) for (let i = R.i0; i <= R.i1; i++) towerCell[j * GW + i] = 1;
  // (x, z) のまわり半径 rad がぜんぶ同じ高さ h の屋上か
  const flatAt = (x, z, rad) => {
    const ci = Math.floor(x - TOWN.GRID.x0), cj = Math.floor(z - TOWN.GRID.z0);
    if (!isBack(ci, cj) || towerCell[cj * GW + ci]) return 0;
    const h = HT[cj * GW + ci];
    const n = Math.ceil(rad + 0.8);
    for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
      const i = ci + di, j = cj + dj;
      if (!isBack(i, j) || HT[j * GW + i] !== h || towerCell[j * GW + i]) return 0;
    }
    return h;
  };
  const placed = [];
  const free = (x, z, r) => !placed.some((p) => Math.abs(p.x - x) < 6 && Math.abs(p.z - z) < 6 && Math.hypot(p.x - x, p.z - z) < p.r + r + 0.4);
  const STEP = 4.2;
  for (let z = TOWN.GRID.z0 + 1; z < TOWN.GRID.z0 + GH - 1; z += STEP) {
    for (let x = TOWN.GRID.x0 + 1; x < TOWN.GRID.x0 + GW - 1; x += STEP) {
      if (rr() > 0.55) continue;
      let ki = rr() < 0.5 ? 0 : rr() < 0.45 ? 1 : rr() < 0.5 ? 4 : 3;
      const K = kinds[ki];
      const px = x + (rr() - 0.5) * STEP * 0.8, pz = z + (rr() - 0.5) * STEP * 0.8;
      const h = flatAt(px, pz, K.r);
      if (!h || !free(px, pz, K.r)) continue;
      placed.push({ x: px, z: pz, r: K.r });
      const yaw = Math.floor(rr() * 4) * (Math.PI / 2);
      q.setFromAxisAngle(up, yaw);
      const col = K.cols[Math.floor(rr() * K.cols.length)];
      lists[ki].push({ m: m4.clone().compose(new THREE.Vector3(px, h, pz), q, new THREE.Vector3(1, 1, 1)), col });
      if (ki === 1) lists[2].push({ m: m4.clone().compose(new THREE.Vector3(px, h, pz), q, new THREE.Vector3(1, 1, 1)), col: kinds[2].cols[0] });
      // 室外機は、となりに1〜2台ならべることが多い
      if (ki === 0) {
        for (let n = 1; n <= 2 && rr() < 0.6; n++) {
          const x2 = px + Math.cos(yaw) * 1.15 * n, z2 = pz - Math.sin(yaw) * 1.15 * n;
          if (flatAt(x2, z2, 0.75) !== h || !free(x2, z2, 0.5)) break;
          placed.push({ x: x2, z: z2, r: 0.5 });
          lists[0].push({ m: m4.clone().compose(new THREE.Vector3(x2, h, z2), q, new THREE.Vector3(1, 1, 1)), col });
        }
      }
    }
  }
  const mat = addCaustics(new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#18262c' }), ecoTime, 0.2);
  const c = new THREE.Color();
  let total = 0;
  kinds.forEach((K, ki) => {
    const L = lists[ki];
    if (!L.length) return;
    const im = new THREE.InstancedMesh(K.geo, mat, L.length);
    L.forEach((it, i) => {
      im.setMatrixAt(i, it.m);
      im.setColorAt(i, c.set(it.col));
    });
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.name = 'roofKit';
    roofGroup.add(im);
    total += L.length;
  });
  console.info(`[streetscape] 屋上の設備 ${total} 個`);
}
let roofGroup = null;

function backFacade(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = { value: BACK_LOOK.lit };
    sh.uniforms.uWinCols = { value: BACK_LOOK.winColors.map((c) => new THREE.Color(c)) };
    sh.vertexShader = 'attribute vec3 aBk;\nvarying vec3 vBk;\nvarying vec3 vBW;\nvarying vec3 vBN;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vBk = aBk;
      vBW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vBN = normalize(mat3(modelMatrix) * objectNormal);`,
    );
    sh.fragmentShader = 'uniform float uLit;\nuniform vec3 uWinCols[5];\nvarying vec3 vBk;\nvarying vec3 vBW;\nvarying vec3 vBN;\n' +
      'float ykH1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n' +
      'float ykBand(float lo, float hi, float x, float w){ w *= 0.75; return smoothstep(lo - w, lo + w, x) * (1.0 - smoothstep(hi - w, hi + w, x)); }\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float ykWin = 0.0;
          vec3 ykWC = vec3(0.0);
          {
            vec3 bn = normalize(vBN);
            float sd = vBk.x, kind = vBk.y, top = vBk.z;
            float y = vBW.y;
            if (abs(bn.y) < 0.5) {
              // 2026-12-17「建物がガビガビ」→ 窓・階の線・すじを、ふちのなめらかな形に（fwidth で 1 画素ぶんぼかす）。
              // 遠くで窓が画素より小さくなったら、窓の平均の色に溶かす（チラチラ・モアレを出さない）
              float u = abs(bn.x) > abs(bn.z) ? vBW.z : vBW.x;
              float fy = y / 3.2;
              float fl = floor(fy), fv = fract(fy);
              float cw = 2.4 + fract(sd * 7.3) * 1.6;
              float fu = u / cw + sd * 13.0;
              float cl = floor(fu), cu = fract(fu);
              float h = ykH1(vec2(cl, fl) + sd * 31.0);
              float au = max(fwidth(fu), 1e-4), av = max(fwidth(fy), 1e-4);
              float far = smoothstep(0.12, 0.4, max(au, av)); // 1 つの窓が数画素しかない遠さ
              vec3 c = diffuseColor.rgb;
              // 雨だれのよごれ（縦のすじ）：やわらかい波に（細い縞はチラつくので）
              float st = 0.5 + 0.5 * sin(u * 1.9 + sd * 40.0) * sin(u * 0.73 + sd * 9.0);
              c *= 0.84 + 0.18 * st * (0.5 + 0.5 * fv) + 0.08 * smoothstep(0.0, 30.0, y);
              // 階のさかい（床の厚み）
              c *= 1.0 - 0.3 * (1.0 - ykBand(0.07, 1.0, fv, av)) * (1.0 - far);
              // 屋上のふち（手すり）
              c *= 1.0 - 0.35 * smoothstep(top - 0.45 - fwidth(y), top - 0.45 + fwidth(y), y);
              float w = 0.0, wAvg = 0.0;
              if (kind < 0.5) { w = ykBand(0.18, 0.82, cu, au) * ykBand(0.3, 0.86, fv, av); wAvg = 0.64 * 0.56; }
              else if (kind < 1.5) { w = ykBand(0.4, 0.6, cu, au) * ykBand(0.4, 0.78, fv, av) * step(0.55, h); wAvg = 0.2 * 0.38 * 0.45; }
              else { w = ykBand(0.32, 0.72, fv, av); wAvg = 0.4; }
              // 1階：シャッターか、ガラスの入口
              bool shutter = fl < 0.5 && h < 0.55;
              if (fl < 0.5) { w = shutter ? 0.0 : ykBand(0.12, 0.88, cu, au) * ykBand(0.12, 0.78, fv, av); wAvg = shutter ? 0.0 : 0.5; }
              w *= 1.0 - smoothstep(top - 0.8 - fwidth(y), top - 0.8, y); // 屋上のふちにはかからない
              w = mix(w, wAvg, far);
              // 窓：上が明るく映るガラス（わくの細い線はやめた：遠くで点々になるので）
              vec3 glass = mix(vec3(0.05, 0.09, 0.12), vec3(0.2, 0.32, 0.38), smoothstep(0.3, 0.9, fv) * 0.6 + 0.15 * h);
              c = mix(c, glass, w);
              if (shutter) c *= mix(fv < 0.82 ? 0.8 + 0.2 * (0.5 + 0.5 * sin(y * 44.0)) : 0.7, 0.85, smoothstep(0.2, 0.6, fwidth(y * 7.0)));
              // 根もと：海藻とフジツボ（ところどころ高くまで）。点々はやめて、ゆるいまだらに
              float lim = 1.2 + 1.4 * (0.5 + 0.5 * sin(u * 0.6 + sd * 20.0));
              float alg = 1.0 - smoothstep(lim * 0.5, lim, y);
              float dots = 0.5 + 0.5 * sin(u * 5.0 + sin(y * 4.0)) * sin(y * 6.0 + u);
              c = mix(c, vec3(0.13, 0.22, 0.11) + vec3(0.12, 0.11, 0.07) * dots * (1.0 - far), alg * 0.8);
              diffuseColor.rgb = c;
              float lit = step(1.0 - uLit, ykH1(vec2(cl * 1.3, fl * 2.1) + sd * 7.0));
              // 明かり：ブラインドの窓（横すじは近くだけ）と、カーテンの窓。1階の入口は少し暗め
              float bl = mix(0.55 + 0.45 * (0.5 + 0.5 * sin(fv * 88.0)), 0.78, smoothstep(0.15, 0.5, av * 14.0));
              float blind = h > 0.5 ? bl : 0.75 + 0.25 * smoothstep(0.2, 0.9, fv);
              ykWin = w * mix(lit, uLit, far) * blind * (fl < 0.5 ? 0.5 : 1.0);
              int wi = int(floor(ykH1(vec2(cl, fl * 3.0) + sd) * 4.99));
              ykWC = wi == 0 ? uWinCols[0] : wi == 1 ? uWinCols[1] : wi == 2 ? uWinCols[2] : wi == 3 ? uWinCols[3] : uWinCols[4];
            } else if (bn.y > 0.5) {
              // 屋上：コンクリの板の目地と、砂・海藻のまだら
              vec2 q = vBW.xz;
              // 2026-12-17「市松模様に見える」→ 9m ごとの色むら・3m の目地・33cm のまだらをやめ、なめらかな色むらだけに
              vec3 c = vec3(0.27, 0.3, 0.32) * (0.94 + 0.1 * sin(q.x * 0.11 + sd * 5.0) * sin(q.y * 0.13 - sd * 3.0));
              float m1 = sin(q.x * 0.35 + sin(q.y * 0.27) * 2.0) * sin(q.y * 0.31 + sd * 6.0);
              float m2 = 0.5 + 0.5 * sin(q.x * 1.3 + q.y * 0.9);
              c = mix(c, vec3(0.42, 0.4, 0.32), smoothstep(0.2, 0.7, m1) * 0.6);
              c = mix(c, vec3(0.14, 0.26, 0.12) + 0.04 * m2, smoothstep(0.35, 0.8, -m1) * 0.75);
              diffuseColor.rgb = c;
            }
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += ykWC * ykWin * 1.1 + diffuseColor.rgb * 0.1;`,
        );
  };
  mat.customProgramCacheKey = () => 'yk-backs';
  return mat;
}

// GLB の材質を、街と同じレトロな陰影に。光る部分（看板・窓）はそのまま光らせ、ほかもうっすら自分の色で見えるように
const matCache = new Map();
// 材質を写す（three の clone は onBeforeCompile を写さないので、つけ足した描き方もそのまま持っていく）
function cloneMat(m) {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  return c;
}
const ecoTime = { value: 0 }; // 海藻を揺らす・光るサンゴをまたたかせる時間
// 建物に映る光の模様（海面の揺らぎ。上から差す光なので、上を向いた面ほど強く・近くだけ）
export const CAUSTIC_GLSL = `
  float ykCaustic(vec2 p, float t){
    float v = abs(sin(p.x * 1.3 + t * 0.7 + sin(p.y * 0.9 + t * 0.5))) + abs(sin(p.y * 1.1 - t * 0.6 + sin(p.x * 0.8 - t * 0.4)));
    return pow(1.0 - v * 0.5, 6.0);
  }`;
export function addCaustics(mat, time, k = 0.2) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, rr) => {
    if (prev) prev(sh, rr);
    sh.uniforms.uCT = time;
    sh.vertexShader = 'varying vec3 vCW;\nvarying vec3 vCN;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 cw = vec4(transformed, 1.0);
        vec3 cn = objectNormal;
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw;
          cn = mat3(instanceMatrix) * cn;
        #endif
        vCW = (modelMatrix * cw).xyz;
        vCN = normalize(mat3(modelMatrix) * cn);
      }`,
    );
    sh.fragmentShader = 'uniform float uCT;\nvarying vec3 vCW;\nvarying vec3 vCN;\n' + CAUSTIC_GLSL + '\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec2 cp = vCW.xz * 0.8 + vec2(vCW.y * 0.35, -vCW.y * 0.25);
        float ck = ykCaustic(cp, uCT) + ykCaustic(cp * 0.5 + 3.0, uCT) * 0.6;
        float up = 0.45 + 0.55 * max(vCN.y, 0.0);
        float fade = 1.0 - smoothstep(20.0, 70.0, distance(vCW, cameraPosition));
        totalEmissiveRadiance += vec3(0.55, 0.9, 1.0) * ck * up * fade * ${k.toFixed(3)};
      }`,
    );
  };
  const pk = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => pk() + '|caustic';
  return mat;
}

function toRetro(m, selfLight, glowK = 0.85, { sway = false, bio = false, caustic = false, neon = false, paint = false } = {}) {
  const key = `${m.uuid}|${selfLight}|${glowK}|${sway}|${bio}|${caustic}|${neon}|${paint}`;
  if (matCache.has(key)) return matCache.get(key);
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
    map,
    color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1),
    emissive: glow ? m.emissive.clone() : new THREE.Color(1, 1, 1),
    emissiveMap: glow ? emap : map,
    emissiveIntensity: glow ? glowK : map ? selfLight : selfLight * 0.4,
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    side: m.side,
  });
  if (!glow && !map) out.emissive.copy(out.color); // テクスチャの無い材質は、自分の色でうっすら
  if (bio) {
    // 生物発光：部品ごとの色（instanceColor）で光り、ゆっくりまたたく
    out.emissive.set('#ffffff');
    out.emissiveIntensity = 0.95;
  }
  if (sway || bio) {
    out.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = ecoTime;
      sh.vertexShader = 'uniform float uTime;\nvarying float vBioPh;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3]);
        #else
          vec3 ip = vec3(modelMatrix[3]);
        #endif
        vBioPh = ip.x * 0.7 + ip.z * 0.4;
        ${sway ? `
        // 海流：x の向きへ、場所ごとに少しずつずれて波のように揺れる（根もとは動かない）
        float hk = max(position.y, 0.0);
        float ph = uTime * 1.05 - ip.x * 0.12 + ip.z * 0.05;
        transformed.x += (sin(ph + position.y * 1.4) * 0.08 + 0.04) * hk * hk;
        transformed.z += cos(ph * 0.83 + position.y) * 0.035 * hk * hk;` : ''}`,
      );
      sh.fragmentShader = 'uniform float uTime;\nvarying float vBioPh;\n' + sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${bio ? `
        #if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
          totalEmissiveRadiance *= vColor * (0.7 + 0.3 * sin(uTime * 1.6 + vBioPh));
        #endif` : ''}`,
      );
    };
    out.customProgramCacheKey = () => `eco${sway ? 's' : ''}${bio ? 'b' : ''}`;
  }
  if (paint && !glow && map) addPaint(out);
  if (caustic && !MOBILE) addCaustics(out, ecoTime, 0.2);
  if (neon) addNeon(out, 0.7, 5);
  if (paint && !glow && map) out.customProgramCacheKey = () => `paint${caustic && !MOBILE ? 'c' : ''}${neon ? 'n' : ''}`; // 近くのネオンの色が、砂・岩・サンゴにうつる
  matCache.set(key, out);
  return out;
}

// ビルの壁の塗り替え：ビルごとの色（instanceColor）で、壁らしいところ（色の薄い・中くらいの明るさ）だけを塗る。
// 窓（暗い青・明るい黄色）・看板（あざやかな色）は元のまま。壁の汚れ・目地の明暗は残す。白（1,1,1）は塗らない
function addPaint(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, rr) => {
    if (prev) prev(sh, rr);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <color_fragment>',
        `float ykPaint = 0.0;
        vec3 ykTint = vec3(1.0);
        #ifdef USE_COLOR
          ykTint = vColor.rgb;
          if (distance(ykTint, vec3(1.0)) > 0.01) {
            vec3 t = diffuseColor.rgb;
            float mx = max(t.r, max(t.g, t.b));
            float mn = min(t.r, min(t.g, t.b));
            float sat = (mx - mn) / max(mx, 1e-3);
            float L = dot(t, vec3(0.3, 0.59, 0.11));
            ykPaint = (1.0 - smoothstep(0.5, 0.8, sat)) * smoothstep(0.045, 0.1, L) * (1.0 - smoothstep(0.6, 0.85, L)); // 色は直線の値なので、彩度は大きめに出る
            diffuseColor.rgb = mix(t, ykTint * (0.35 + L * 2.2), ykPaint);
          }
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance = mix(totalEmissiveRadiance, ykTint * (0.04 + dot(totalEmissiveRadiance, vec3(0.3, 0.59, 0.11)) * 1.6), ykPaint);`,
      );
  };
}

// 頂点の色で塗る材質（色だけの部品をまとめたもの）。うっすら光る分も頂点の色で
const vcMats = new Map();
function vertexColorMat(selfLight, glowK, flags) {
  const key = `${selfLight}|${glowK}|${flags.sway}|${flags.bio}|${flags.caustic}|${flags.neon}`;
  if (vcMats.has(key)) return vcMats.get(key);
  const m = toRetro({ uuid: `vc-${key}`, color: new THREE.Color(1, 1, 1), emissive: new THREE.Color(0, 0, 0) }, selfLight, glowK, flags);
  m.vertexColors = true;
  if (!flags.bio) {
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => {
      if (prev) prev(sh, rr);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor;');
    };
    const pk = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
    m.customProgramCacheKey = () => pk() + '|vc';
  }
  vcMats.set(key, m);
  return m;
}

// ---------- 砂地の部品（Yakai_Road_Seabed：だんだん消える砂の3種類） ----------
const SAND_DECALS = new Set(['YS04_sand_fade_edge', 'YS05_sand_fade_corner', 'YS06_sand_fade_island']);
// 細かい板（3200 三角形）を、四すみの UV をそのまま使った2枚の三角形に
function decalGeometry(src) {
  const p = src.attributes.position;
  const uv = src.attributes.uv;
  src.computeBoundingBox();
  const b = src.boundingBox;
  const corner = (cx, cz) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i) - cx, p.getZ(i) - cz);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return [uv.getX(best), uv.getY(best)];
  };
  const xs = [b.min.x, b.max.x];
  const zs = [b.min.z, b.max.z];
  const pos = [];
  const uvs = [];
  for (const z of zs) for (const x of xs) {
    pos.push(x, 0, z);
    uvs.push(...corner(x, z));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  return g;
}
const sandMats = new Map();
function sandDecalMaterial(m) {
  if (sandMats.has(m)) return sandMats.get(m);
  const map = m.map;
  if (map) {
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = 8;
  }
  const out = new THREE.MeshLambertMaterial({
    map,
    color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1),
    emissive: new THREE.Color(1, 1, 1),
    emissiveMap: map,
    emissiveIntensity: 0.32,
    transparent: true,
    depthWrite: false,
    alphaTest: 0.03,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  addNeon(out, 0.85, 4);
  if (!MOBILE) addCaustics(out, ecoTime, 0.16);
  sandMats.set(m, out);
  return out;
}

export async function buildStreetscape(scene, { mobile = false } = {}) {
  const KITS = ['assets', 'vertical', 'street', 'ocean', 'seabed', 'crossing', 'district', 'district2', 'district3', 'district4', 'alley', 'dining', 'towers', 'towers_c', 'kan1', 'kan2', 'kan3', 'kan4', 'kan5', 'kan6', 'mus1', 'mus2']; // models/assets/ の部品集（seabed：夜海不夜城の道路と海底 / crossing：歓楽街の入口の交差点 / alley：路地裏の小物 / towers：路地裏の高層ビルと通り）
  MOBILE = mobile;
  const loaded = await Promise.all(KITS.map((k) => Promise.all([loader.loadAsync(`models/assets/${k}.glb`), fetch(`models/assets/${k}.json`).then((r) => r.json())])));
  const gltf = loaded[0][0];
  const info = Object.assign({}, ...loaded.map((l) => l[1]));
  loaded.forEach(([g], i) => repaintSigns(g.scene, KITS[i])); // 模型の看板の文字を Illustrator の書体で描き直す
  const nodeOf = (name) => {
    for (const [g] of loaded) {
      const n = g.scene.getObjectByName(name);
      if (n) return n;
    }
    return null;
  };
  // ビル・海の建築の、本当の壁と屋上を測っておく（看板・ネオン・屋上の物を、浮かせずに付けるため）
  for (const name of Object.keys(info)) {
    if (!/^[BNVODR]\d/.test(name) || SHAPE[name]) continue;
    const node = nodeOf(name);
    if (node) SHAPE[name] = measureModel(node);
  }
  applyCrossingGround(TOWN); // 歓楽街の入口の交差点：建物の足もとと、空けておく店先を地図に（ビルを並べる前に）
  applyRojiGround(TOWN, info); // 路地裏：高層ビルと通り・広場の飲食店の足もと、空けておく所
  const group = new THREE.Group();
  scene.add(group);
  roofGroup = group; // 屋上の設備（roofKit）もここに
  let r = rng(77001);
  const R0 = r; // 交差点のまわりの通りだけ別の乱数にする（下の「通りごとに」）。ほかの通りの並びは変えない
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const rand = (a, b) => a + r() * (b - a);

  // 部品ごとに、置く場所（行列）をためておく
  const placements = new Map(); // name → Matrix4[]
  const colors = new Map(); // name → (THREE.Color|null)[]（部品の色にかける色。null = そのまま）
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const put = (name, x, y, z, yaw, sx = 1, sy = sx, sz = sx, color = null) => {
    if (!info[name.split('#')[0]]) return;
    if (!placements.has(name)) {
      placements.set(name, []);
      colors.set(name, []);
    }
    q.setFromAxisAngle(yAxis, yaw);
    placements.get(name).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
    colors.get(name).push(color);
  };
  // 小物を置いてよい地面か（シーンの中・建物の中・広場の目印の上は避ける）
  const freeGround = (x, z, wallOk = false) => {
    if (sceneCovers(x, z) || embedAt(x, z, 0.5)) return false;
    if (!crossingFree(x, z)) return false; // 交差点の建物・店先の機械・植え込みのまわり
    if (!rojiFree(x, z)) return false; // 路地裏の高層ビル・通り・広場の飲食店のまわり
    if (TOWN.heightAt(x, z) > 0) return false;
    if (!wallOk && TOWN.distAt(x, z) < 0.3) return false;
    if (TOWN.HUB.ready && Math.hypot(x - TOWN.HUB.x, z - TOWN.HUB.z) < TOWN.HUB.r + 2) return false; // 中央広場の上には置かない
    const P = TOWN.isInPlaza(x, z);
    return !(P && Math.hypot(x - P.x, z - P.z) < 8);
  };
  const groundY = (x, z) => (TOWN.isInPlaza(x, z) ? 0.25 : TOWN.seabedY(x, z)); // 海底の起伏の上に

  // ---------- ビル ----------
  const scale = mobile ? 0.75 : 1; // スマホは小物を少なめに
  let buildings = 0;
  const skies = []; // 建てたタワーの場所（離して建てる）
  const SKY_MAX = mobile ? 12 : 26;
  // 建てたビルの高さを、足もとのマスに書いておく（あとで当たり判定の地図 TOWN.HEIGHT を、見た目のビルに合わせる）
  const built = new Uint8Array(TOWN.HEIGHT.length);
  // ビルの正面の前・横のすぐそば（1m 弱）：「ビルの裏のかたまり」で埋めない（細い柱が正面にめりこんで見えないように）
  const nearFront = new Uint8Array(TOWN.HEIGHT.length);
  // 2026-12-18「追加した建物を、そのエリアの生き物が利用しているように」：新しいビルの入口（townsfolk.js が住人を店先に）
  //  { x, z：入口（壁の前）, fx, fz：正面の向き, tx, tz：壁にそった向き, w：店の幅, area：エリアの id, name }
  const venues = [];
  const musicPlaced = [];
  const VENUE_AREAS = new Set(['kyaba', 'host', 'roji', 'dj']);
  // 模型の本当の足もと（measureModel の foot）から、固いマス（1m）とその高さを出す：Map(k → 高さ)。測れない部品は null
  //  1m のマスの中の 4 点を見て、どれかに地面までとどく面（lo × sy < 2.6m）があれば固い。高さはその点の面のいちばん高い所
  const FOOT_SUB = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]];
  const modelCells = (name, cx, cz, yaw, sx, sy, sz) => {
    const F = SHAPE[name.split('#')[0]]?.foot;
    if (!F) return null;
    const tx = Math.cos(yaw), tz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
    const R = Math.ceil(F.R * Math.max(sx, sz)) + 1;
    const out = new Map();
    for (let z = Math.floor(cz - R); z <= cz + R; z++) {
      for (let x = Math.floor(cx - R); x <= cx + R; x++) {
        const i = x - TOWN.GRID.x0, j = z - TOWN.GRID.z0;
        if (i < 0 || j < 0 || i >= TOWN.GRID.w || j >= TOWN.GRID.h) continue;
        let top = 0;
        for (const [ox, oz] of FOOT_SUB) {
          const dx = x + 0.5 + ox - cx, dz = z + 0.5 + oz - cz;
          const lx = (dx * tx + dz * tz) / sx, lz = (dx * fx + dz * fz) / sz;
          const a = Math.floor((lx - F.x0) / F.cell), b = Math.floor((lz - F.z0) / F.cell);
          if (a < 0 || b < 0 || a >= F.nx || b >= F.nz) continue;
          const q = b * F.nx + a;
          if (F.lo[q] * sy < 2.6 && F.hi[q] * sy > top) top = F.hi[q] * sy;
        }
        if (top >= 0.8) out.set(j * TOWN.GRID.w + i, Math.min(255, Math.ceil(top)));
      }
    }
    return out;
  };
  // 世界の点 (wx, wz) の下に、模型の地面までとどく固い面（壁・カウンター・柱）があるか（0.5m の足もとの地図）
  const footSolid = (name, cx, cz, yaw, sx, sy, sz, wx, wz) => {
    const F = SHAPE[name.split('#')[0]]?.foot;
    if (!F) return false;
    const dx = wx - cx, dz = wz - cz;
    const lx = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / sx, lz = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / sz;
    const a = Math.floor((lx - F.x0) / F.cell), b = Math.floor((lz - F.z0) / F.cell);
    if (a < 0 || b < 0 || a >= F.nx || b >= F.nz) return false;
    const q = b * F.nx + a;
    return F.lo[q] * sy < 1.2 && F.hi[q] * sy > 1.8; // 背の高い壁（低いカウンターやベンチではなく）
  };
  // cells（modelCells）があれば、長方形の中でも模型の無いマスは「ひらけた所」（nearFront：裏のかたまりで埋めない・地面）にする
  const raise = (cx, cz, tx, tz, w, d, h, nx = null, nz = null, cells = null) => {
    const top = Math.min(255, Math.ceil(h));
    const R = Math.ceil(Math.hypot(w, d) / 2) + 2;
    const SIDE = 0.6;
    const FRONT = 1.2;
    for (let z = Math.floor(cz - R); z <= cz + R; z++) {
      for (let x = Math.floor(cx - R); x <= cx + R; x++) {
        const dx = x + 0.5 - cx;
        const dz = z + 0.5 - cz;
        const along = Math.abs(dx * tx + dz * tz);
        const i = x - TOWN.GRID.x0;
        const j = z - TOWN.GRID.z0;
        if (i < 0 || j < 0 || i >= TOWN.GRID.w || j >= TOWN.GRID.h) continue;
        const k = j * TOWN.GRID.w + i;
        if (along <= w / 2 && Math.abs(dz * tx - dx * tz) <= d / 2) {
          if (cells) {
            const c = cells.get(k);
            if (c) {
              if (built[k] < c) built[k] = c;
            } else if (!built[k]) nearFront[k] = 1;
          } else if (built[k] < top) built[k] = top;
          continue;
        }
        if (nx === null) continue;
        const out = dx * nx + dz * nz; // 正面（通り）側へ +
        if (along <= w / 2 + SIDE && out <= d / 2 + FRONT && out >= -d / 2) nearFront[k] = 1;
      }
    }
  };
  // ---------- 重なり防止：建てたビルの足もと（向きのある長方形）を覚えておき、新しいビルが重なったら建てない ----------
  const occ = new Map(); // 16m のマス → 長方形の列
  const CELL = 16;
  const boxOf = (x, z, ux, uz, w, d) => {
    const hw = w / 2;
    const hd = d / 2;
    const vx = -uz;
    const vz = ux;
    const pts = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + ux * a * hw + vx * b * hd, z + uz * a * hw + vz * b * hd]);
    return { x, z, ux, uz, hw, hd, pts };
  };
  const sepAxis = (A, B, ax, az, tol) => {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [px, pz] of A.pts) { const v = px * ax + pz * az; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
    for (const [px, pz] of B.pts) { const v = px * ax + pz * az; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    return Math.min(a1, b1) - Math.max(a0, b0) <= tol;
  };
  const overlaps = (A, B, tol) => sepAxis(A, B, A.ux, A.uz, tol) || sepAxis(A, B, -A.uz, A.ux, tol) || sepAxis(A, B, B.ux, B.uz, tol) || sepAxis(A, B, -B.uz, B.ux, tol) ? false : true;
  const cellsOf = (b) => {
    const R = Math.hypot(b.hw, b.hd);
    const out = [];
    for (let i = Math.floor((b.x - R) / CELL); i <= Math.floor((b.x + R) / CELL); i++) for (let j = Math.floor((b.z - R) / CELL); j <= Math.floor((b.z + R) / CELL); j++) out.push(i + ',' + j);
    return out;
  };
  const hits = (b, tol = 0.12) => {
    // 埋めこんだシーン（店の外観と中・路地など）にかかるところには建てない（店の中にビルの壁が入りこまないように）
    for (const [a, c] of [[0, 0], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = b.x + b.ux * a * b.hw * 0.95 - b.uz * c * b.hd * 0.95;
      const z = b.z + b.uz * a * b.hw * 0.95 + b.ux * c * b.hd * 0.95;
      if (sceneCovers(x, z) || embedAt(x, z, 0.6)) return true;
    }
    const seen = new Set();
    for (const c of cellsOf(b)) for (const o of occ.get(c) || []) {
      if (seen.has(o)) continue;
      seen.add(o);
      if (overlaps(b, o, tol)) return true;
    }
    return false;
  };
  const occupy = (b) => {
    for (const c of cellsOf(b)) {
      if (!occ.has(c)) occ.set(c, []);
      occ.get(c).push(b);
    }
  };
  // 区画の奥行き（壁から中へ、建物が続く長さ）
  const availOf = (f) => {
    let avail = 1;
    while (avail < 32 && TOWN.heightAt(f.x - f.nx * (avail + 0.5), f.z - f.nz * (avail + 0.5)) > 0) avail += 1;
    return avail;
  };

  // ---------- 海の建築（目印）：先に場所を決めて、そこにはふつうのビルを建てない ----------
  const marks = []; // { name, x, z, yaw, sx, sy, sz, w, d, h, ux, uz }（ux,uz：建物の横向き）
  const nearMark = (x, z, R) => marks.some((m) => Math.hypot(m.x - x, m.z - z) < R);
  const okSpot = (x, z) => !sceneCovers(x, z) && !embedAt(x, z, 4) && !TOWN.isInPlaza(x, z) && Math.hypot(x - TOWN.ENTRANCE.x, z - TOWN.ENTRANCE.z) > 25;
  {
    const cands = [];
    for (const f of TOWN.FRONTAGES) {
      if (f.len < 9 || f.across < 8 || !okSpot(f.x, f.z)) continue; // 前がひらけた通り（遠くから見える）
      const avail = availOf(f);
      // 海の建築は、住宅街・高速道路には置かない（静かな住まいの街に、派手な目印が合わない）
      if (avail >= 6 && zoneOf(f.area).id !== 'jutaku' && f.area?.id !== 'highway') cands.push({ f, avail, zone: zoneOf(f.area).id });
    }
    // 乱数で並べかえて、ほかの目印から離れたところへ。生活圏も1つに固まらないように
    for (let i = cands.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [cands[i], cands[j]] = [cands[j], cands[i]];
    }
    const zoneUse = {};
    for (const name of OCEAN) {
      const a = info[name];
      let done = false;
      for (let R = 140; R >= 50 && !done; R -= 30) {
        for (const c of cands) {
          const { f, avail } = c;
          if ((zoneUse[c.zone] || 0) >= (R > 80 ? 1 : 2)) continue;
          const k = Math.min(rand(1.05, 1.3), (f.len - 1) / a.w, (avail + 0.5) / a.d); // 目印なので少し大きく（区画に収まるまで）
          if (k < 0.85) continue;
          const tx = -f.nz;
          const tz = f.nx;
          const along = rand(-1, 1) * Math.max(0, (f.len - a.w * k) / 2 - 0.3);
          const d = a.d * k;
          const x = f.x + tx * along - f.nx * (d / 2);
          const z = f.z + tz * along - f.nz * (d / 2);
          if (!okSpot(x, z) || nearMark(x, z, R)) continue;
          marks.push({ name, across: f.across, x, z, yaw: Math.atan2(f.nx, f.nz), sx: k, sy: k, sz: k, w: a.w * k, d, h: a.h * k, ux: tx, uz: tz });
          zoneUse[c.zone] = (zoneUse[c.zone] || 0) + 1;
          done = true;
          break;
        }
      }
    }
    // 門（O06）：道幅が門の口に合う道をまたいで。クラブ ABYSS の近くを優先
    const ab = STAGE.embeds.abyss ? STAGE.embeds.abyss.view.world(0, 0) : null;
    const gates = [];
    const g = info[GATE];
    for (const f of TOWN.FRONTAGES) {
      if (f.len < g.d + 2 || f.across < 4.5 || f.across > GATE_OPEN * 1.6 - 0.3) continue;
      const cx = f.x + f.nx * (f.across / 2);
      const cz = f.z + f.nz * (f.across / 2);
      if (!okSpot(cx, cz) || !okSpot(f.x, f.z) || nearMark(cx, cz, 45)) continue;
      // 向かい側も建物（柱を立てる区画）があること
      const ox = f.x + f.nx * (f.across + 1);
      const oz = f.z + f.nz * (f.across + 1);
      if (TOWN.heightAt(ox, oz) <= 0 || TOWN.heightAt(f.x - f.nx, f.z - f.nz) <= 0) continue;
      // 少し広めの道（門が大きく見える）で、ABYSS から 40m くらい
      const score = (ab ? Math.abs(Math.hypot(cx - ab.x, cz - ab.z) - 40) : 0) - f.across * 6 + r() * 25;
      gates.push({ f, cx, cz, score });
    }
    gates.sort((a, b) => a.score - b.score);
    if (gates.length) {
      const { f, cx, cz } = gates[0];
      const k = Math.max(1, (f.across + 0.3) / GATE_OPEN); // 口が道幅より狭くならないように
      // 門の横（x）を道の幅の向きに、正面（+z）を道の先へ
      marks.push({ name: GATE, x: cx, z: cz, yaw: Math.atan2(-f.nz, f.nx), sx: k, sy: Math.max(1, k * 0.95), sz: 1, w: g.w * k, d: g.d, h: g.h * Math.max(1, k * 0.95), ux: f.nx, uz: f.nz, gate: true });
    }
  }
  // 交差点の建物・小物・空けておく店先も、重なり防止に（ここにはふつうのビルを建てない）
  for (const p of CROSSING.PIECES) if (p.kind !== 'deco') occupy(boxOf(p.x, p.z, Math.cos(p.yaw), -Math.sin(p.yaw), p.w, p.d));
  for (const R of CROSSING.CLEAR_RECTS) occupy(boxOf(R.x, R.z, R.ux, R.uz, R.w, R.d));
  // 路地裏の建物・空けておく所も
  for (const p of ROJI.PIECES) if (p.rect && p.kind !== 'lane') occupy(boxOf(p.rect.x, p.rect.z, p.rect.ux, p.rect.uz, p.rect.w, p.rect.d));
  for (const [x0, z0, x1, z1] of ROJI.CLEARS) occupy(boxOf((x0 + x1) / 2, (z0 + z1) / 2, 1, 0, x1 - x0, z1 - z0));
  // 海の建築の足もとも、重なり防止に入れておく（門は左右の柱だけ）
  for (const m of marks) {
    if (m.gate) {
      const inner = (GATE_OPEN / 2) * m.sx;
      const pw = m.w / 2 - inner;
      for (const side of [-1, 1]) occupy(boxOf(m.x + m.ux * side * (inner + pw / 2), m.z + m.uz * side * (inner + pw / 2), m.ux, m.uz, pw, m.d));
    } else occupy(boxOf(m.x, m.z, m.ux, m.uz, m.w, m.d));
  }

  // ---------- 区画の土地を、面している通りどうしで分ける ----------
  // 道に面した壁から内側へ同時に広げて、どのマスがどの通りのものかを決める（区画の表と裏の通りで、ちょうど半分ずつになる）
  // → ビルの奥行きは、その通りの土地の中まで（裏の通りから見て、ビルの背中が見えないように）
  const { w: GW0, h: GH0, x0: GX0, z0: GZ0 } = TOWN.GRID;
  const owner = new Int32Array(TOWN.HEIGHT.length).fill(-1);
  const cellAt = (x, z) => {
    const i = Math.floor(x - GX0);
    const j = Math.floor(z - GZ0);
    return i < 0 || j < 0 || i >= GW0 || j >= GH0 ? -1 : j * GW0 + i;
  };
  // 地図の壁には、同じ壁が2回（ぴったり重なって、または 1m 以内に平行に）入っていることがある → 長いほうだけ使う
  const dup = new Set();
  {
    const G = new Map();
    TOWN.FRONTAGES.forEach((f, fi) => {
      const key = Math.floor(f.x / 20) + ',' + Math.floor(f.z / 20);
      if (!G.has(key)) G.set(key, []);
      G.get(key).push(fi);
    });
    TOWN.FRONTAGES.forEach((f, fi) => {
      const gx = Math.floor(f.x / 20);
      const gz = Math.floor(f.z / 20);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const gi of G.get(gx + a + ',' + (gz + b)) || []) {
        if (gi === fi || dup.has(gi) || dup.has(fi)) continue;
        const g = TOWN.FRONTAGES[gi];
        if (g.nx * f.nx + g.nz * f.nz < 0.97) continue;
        const dx = g.x - f.x;
        const dz = g.z - f.z;
        if (Math.abs(dx * f.nx + dz * f.nz) > 1.0) continue; // 壁の線が 1m 以上ずれていれば別の壁
        const al = -dx * f.nz + dz * f.nx; // f の壁にそった、g のまん中の位置
        const ov = Math.min(f.len / 2, al + g.len / 2) - Math.max(-f.len / 2, al - g.len / 2);
        if (ov < Math.min(f.len, g.len) * 0.5) continue;
        dup.add(g.len > f.len || (g.len === f.len && gi < fi) ? fi : gi);
      }
    });
  }
  {
    let queue = [];
    TOWN.FRONTAGES.forEach((f, fi) => {
      if (dup.has(fi) || f.across < 3 || f.len < 2.5 || sceneCovers(f.x, f.z)) return;
      for (let a = -f.len / 2; a <= f.len / 2; a += 0.5) {
        for (const dd of [0.5, 1.2]) {
          const k = cellAt(f.x - f.nz * a - f.nx * dd, f.z + f.nx * a - f.nz * dd);
          if (k >= 0 && TOWN.HEIGHT[k] && owner[k] < 0) {
            owner[k] = fi;
            queue.push(k);
          }
        }
      }
    });
    while (queue.length) {
      const next = [];
      for (const k of queue) {
        const i = k % GW0;
        const j = (k - i) / GW0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= GW0 || jj >= GH0) continue;
          const kk = jj * GW0 + ii;
          if (!TOWN.HEIGHT[kk] || owner[kk] >= 0) continue;
          owner[kk] = owner[k];
          next.push(kk);
        }
      }
      queue = next;
    }
  }
  // 通り fi の土地の、壁から内側への深さ（along の位置で）
  const ownDepth = (fi, f, along) => {
    let d = 0;
    let started = false;
    while (d < 32) {
      const k = cellAt(f.x - f.nz * along - f.nx * (d + 0.5), f.z + f.nx * along - f.nz * (d + 0.5));
      if (k >= 0 && !started && !TOWN.HEIGHT[k] && d < 1) {
        d++; // 壁の線のすぐ内側がまだ道のマス
        continue;
      }
      if (k < 0 || owner[k] !== fi) break;
      started = true;
      d++;
    }
    return started ? d : 0;
  };

  // ---------- 通りごとに、ビルを横に並べる ----------
  // 広い通りから順に建てる（大通りの並びがきれいにそろい、裏の細い通りは空いているところだけ）
  for (const fi of dup) TOWN.FRONTAGES[fi].slots = []; // 重なった壁は使わない（看板・小物も付けない）
  const order = TOWN.FRONTAGES.filter((f, fi) => !dup.has(fi) && f.len >= 2.5 && !sceneCovers(f.x, f.z)).sort((a, b) => b.across - a.across || b.len - a.len);
  const nCount = {}; // 店・ビルを何軒ずつ建てたか（同じものばかりにならないように）
  for (const f of order) {
    const fi = TOWN.FRONTAGES.indexOf(f);
    r = crossingArea(f.x, f.z) ? rng(91000 + fi) : R0; // 交差点のまわりの通りは、その通りだけの乱数で
    const tx = -f.nz;
    const tz = f.nx;
    const yaw = Math.atan2(f.nx, f.nz);
    // この通りの土地の奥行き（区画の表と裏で分けたあと）。ビルごとにも測りなおす
    let avail = 0;
    for (let a = -f.len / 2 + 0.5; a < f.len / 2; a += 1) avail = Math.max(avail, ownDepth(fi, f, a));
    avail = Math.min(16, avail + 0.6);
    if (avail < 2) {
      f.slots = [];
      f.facadeH = f.h;
      continue;
    }
    const zone = zoneOf(f.area).id;
    const st = STYLE[f.area?.id] || STYLE[STYLE_OF_ZONE[zone]] || STYLE.kyaba;
    const NARROW_HERE = st.narrow || NARROW;
    streetPaint(zone); // この通りの色
    // この通りのビルの高さのめやす：元の建物の高さを、エリアの高さの幅に収める。細い道は低く
    const cap = f.across < 6 ? 11 : f.across < 10 ? 24 : Infinity;
    const H = Math.min(THREE.MathUtils.clamp(f.h * 0.8, st.band[0], st.band[1]), cap);
    let s = -f.len / 2;
    let prevH = null;
    let prev = '';
    let prev2 = '';
    let minH = Infinity;
    f.slots = [];
    while (s < f.len / 2 - 1.2) {
      const rest = f.len / 2 - s;
      const fits = (n) => info[n] && info[n].w * 0.85 <= rest && info[n].d * (n === CLUB ? 0.7 : KAN_NEW.has(n) ? 0.7 : 0.42) <= avail && n !== prev && n !== prev2 && (n !== CLUB || (nCount[CLUB] || 0) < CLUB_MAX);
      let cands = st.set.filter((n) => fits(n) && info[n].h >= H * 0.55 && info[n].h <= Math.min(H * 1.6, cap * 1.15));
      if (!cands.length) cands = st.set.filter((n) => fits(n) && info[n].h <= cap * 1.15);
      if (st.set.includes(CLUB) && fits(CLUB) && !cands.includes(CLUB) && r() < 0.8) cands.push(CLUB); // 半地下のクラブは低いので、高さで外さない（地面より上は 5m ほど）
      // 音楽街・路地裏（favor）：D のビル（音楽のビル・飲食店のビル）は高さが合わなくても候補に入れ、選ばれやすくする
      if (st.favor) for (const n of st.set) if (OWN(n) && n !== CLUB && fits(n) && !cands.includes(n) && info[n].h <= cap * 1.15) cands.push(n);
      if (!cands.length) cands = NARROW_HERE.filter((n) => fits(n) && info[n].h <= cap * 1.3);
      // 街の目印になるタワー：大通りぞいの奥行きのある区画に、ほかのタワーから離して
      let name = null;
      if (SKY_ZONES.has(zone) && f.area?.id !== 'roji' && skies.length < SKY_MAX && avail >= 10 && f.across >= 8 && r() < 0.2) {
        const cand = pick(V_SKY);
        const cx = f.x + tx * (s + info[cand].w / 2);
        const cz = f.z + tz * (s + info[cand].w / 2);
        if (rest >= info[cand].w * 0.9 && skies.every((p) => Math.hypot(p.x - cx, p.z - cz) > 42) && !crossingNear(cx, cz, 45)) name = cand; // 交差点の目印のそばにはタワーを建てない
      }
      if (!name) {
        if (!cands.length) {
          // 入るビルが無い：前のビルを少し広げてすき間をうめる
          const last = f.slots[f.slots.length - 1];
          if (last && Math.abs(last.s + last.w - s) < 0.01 && rest < last.w * 0.3) {
            // 広げる分（はしの細い帯）が、角のむこうのビルに重ならないときだけ
            const strip = boxOf(last.cx + tx * (last.w / 2 + rest / 2), last.cz + tz * (last.w / 2 + rest / 2), tx, tz, rest, last.d);
            if (!hits(strip, 0.12)) {
              last.grow = rest;
              occupy(strip);
            }
          }
          break;
        }
        // となりと高さが近いもの・街にまだ少ないものほど選ばれやすく
        const ref = prevH ?? H;
        let tot = 0;
        const wts = cands.map((n) => {
          const wt = ((st.favor && OWN(n)) ? st.favor : 1) / (1 + Math.abs(info[n].h - ref) / 16) / (1 + (nCount[n] || 0) / 60); // となりと高さが近すぎないように（高低差）
          tot += wt;
          return wt;
        });
        let x = r() * tot;
        name = cands[cands.length - 1];
        for (let i = 0; i < cands.length; i++) if ((x -= wts[i]) <= 0) { name = cands[i]; break; }
      }
      const a = info[name];
      let sx = rand(0.97, 1.03);
      let w = a.w * sx;
      if (w > rest) {
        sx = rest / a.w;
        w = rest;
      } else if (rest - w < 2.2) {
        // 残りが細すぎる：このビルで最後までうめる（広げすぎない）
        const k = rest / a.w;
        if (k <= 1.28) {
          sx = k;
          w = rest;
        }
      }
      // 正面は壁の線にそろえる。奥行きは区画まで。ほかのビルに重なるなら浅くする（それでもだめなら少しずらす）
      const along = s + w / 2;
      // このビルの土地の奥行き（まん中で測る。はしは角で、となりの通りの土地になっていることがある → 重なりは下の判定で防ぐ）
      const here = Math.max(ownDepth(fi, f, along), (ownDepth(fi, f, s + 0.4) + ownDepth(fi, f, along) + ownDepth(fi, f, s + w - 0.4)) / 3) + 0.6;
      let d = Math.min(avail, here, a.d * 1.15);
      if (d < 2) {
        s += 1;
        prevH = null;
        continue;
      }
      if (name === CLUB && d < a.d * 0.85) {
        // 半地下のクラブは、階段と床がつぶれないよう奥行きがあるところだけ
        s += 1;
        prevH = null;
        continue;
      }
      const dMin = Math.min(Math.max(2.2, a.d * (name === CLUB ? 0.85 : KAN_NEW.has(name) ? 0.7 : 0.42)), d);
      let box = null;
      for (; d >= dMin; d -= 0.75) {
        const b = boxOf(f.x + tx * along - f.nx * (d / 2), f.z + tz * along - f.nz * (d / 2), tx, tz, w, d);
        if (!hits(b)) {
          box = b;
          break;
        }
      }
      if (!box) {
        s += 1;
        prevH = null;
        continue;
      }
      occupy(box);
      const sz = d / a.d;
      let sy = rand(0.92, 1.14); // 高さを少しずつ変える（屋根の線がそろいすぎないように）
      // のびる形のビルは、ときどき縦にのばして高層に（細い道ぞいはのばさない）
      if (STRETCH.has(name) && cap === Infinity && r() < 0.45 && !crossingNear(box.x, box.z, 30) && !rojiNear(box.x, box.z, 30)) sy = Math.min(rand(1.3, 2.4), TOP_H / a.h);
      // タワーは 85〜112m に
      if (V_SKY.includes(name)) sy = rand(85, TOP_H) / a.h;
      if (V_SKY.includes(name)) skies.push({ x: box.x, z: box.z });
      const besideMark = marks.some((m) => Math.hypot(m.x - box.x, m.z - box.z) < m.w / 2 + w / 2 + 4);
      f.slots.push({ name, s, w, sx, sy, sz, d, h: a.h * sy, cx: box.x, cz: box.z, nearMark: besideMark });
      nCount[name] = (nCount[name] || 0) + 1;
      prev2 = prev;
      prev = name;
      prevH = a.h * sy;
      s += w;
      if (OWN(name)) s += 0.7; // 音楽・ネオンのビル（D）は屋根やひさしが張り出すので、となりと少し離す（重なって見えないように）
    }
    for (const sl of f.slots) {
      const w = sl.w + (sl.grow || 0);
      const sx = sl.sx * (w / sl.w);
      const cx = sl.cx + tx * ((sl.grow || 0) / 2);
      const cz = sl.cz + tz * ((sl.grow || 0) / 2);
      sl.w = w;
      sl.sx = sx;
      const pc = paintOnStreet(zone);
      sl.paint = OWN(sl.name) ? null : pc; // 細かいネオンのビルは、色ちがいの部品そのままの色で
      put(sl.name, cx, 0, cz, yaw, sx, sl.sy, sl.sz, sl.paint);
      raise(cx, cz, tx, tz, w, sl.d, sl.h, f.nx, f.nz, modelCells(sl.name, cx, cz, yaw, sx, sl.sy, sl.sz));
      minH = Math.min(minH, sl.h);
      buildings++;
    }
    f.facadeH = Number.isFinite(minH) ? minH : f.h; // 看板の高さの上限（city.js）
  }
  r = R0;
  // ---------- すき間うめ：通りに面しているのに、まだビルの無いところ（角・短い壁）に、幅を合わせたビルを ----------
  const covered = (x, z) => {
    for (const o of occ.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []) {
      const dx = x - o.x;
      const dz = z - o.z;
      if (Math.abs(dx * o.ux + dz * o.uz) <= o.hw + 0.05 && Math.abs(-dx * o.uz + dz * o.ux) <= o.hd + 0.6) return true;
    }
    return false;
  };
  let filled = 0;
  const backRects = []; // ビルの裏のかたまり（平らな屋上）：屋上のサンゴ畑に使う
  for (const f of order) {
    if (f.across < 4) continue;
    const tx = -f.nz;
    const tz = f.nx;
    const yaw = Math.atan2(f.nx, f.nz);
    const zone = zoneOf(f.area).id;
    const st = STYLE[f.area?.id] || STYLE[STYLE_OF_ZONE[zone]] || STYLE.kyaba;
    const NARROW_HERE = st.narrow || NARROW;
    streetPaint(zone); // この通りの色
    // まだビルの無い区間を探す
    const gaps = [];
    let g0 = null;
    for (let a = -f.len / 2 + 0.25; a <= f.len / 2; a += 0.5) {
      const x = f.x + tx * a - f.nx * 0.7;
      const z = f.z + tz * a - f.nz * 0.7;
      const open = TOWN.heightAt(x, z) > 0 && !covered(x, z);
      if (open && g0 === null) g0 = a - 0.25;
      if (!open && g0 !== null) {
        gaps.push([g0, a - 0.25]);
        g0 = null;
      }
    }
    if (g0 !== null) gaps.push([g0, f.len / 2]);
    for (const [a0, a1] of gaps) {
      let s0 = a0;
      while (a1 - s0 >= 1.6) {
        const W = Math.min(a1 - s0, 8);
        // となりのビルの高さに近く、幅の合うビル
        const nb = f.slots.filter((sl) => Math.abs(sl.s - (s0 + W)) < 1 || Math.abs(sl.s + sl.w - s0) < 1);
        const ref = nb.length ? nb.reduce((t, sl) => t + sl.h, 0) / nb.length : st.band[0] + 4;
        const cands = [...st.set, ...NARROW_HERE].filter((n) => info[n] && n !== CLUB && W / info[n].w >= 0.6 && W / info[n].w <= 1.5 && info[n].h <= ref * 1.6 + 3);
        if (!cands.length) break;
        cands.sort((p, q) => Math.abs(info[p].h - ref) + Math.abs(info[p].w - W) * 2 - (Math.abs(info[q].h - ref) + Math.abs(info[q].w - W) * 2));
        const name = cands[Math.floor(r() * Math.min(2, cands.length))];
        const a = info[name];
        const along = s0 + W / 2;
        let box = null;
        let d;
        for (d = Math.min(a.d, 7); d >= 1.6; d -= 0.5) {
          const b = boxOf(f.x + tx * along - f.nx * (d / 2), f.z + tz * along - f.nz * (d / 2), tx, tz, W, d);
          if (!hits(b, 0.2)) {
            box = b;
            break;
          }
        }
        if (!box) {
          s0 += 1;
          continue;
        }
        occupy(box);
        const sx = W / a.w;
        const sy = rand(0.92, 1.14);
        const pc = paintOnStreet(zone);
        const paint = OWN(name) ? null : pc;
        put(name, box.x, 0, box.z, yaw, sx, sy, d / a.d, paint);
        raise(box.x, box.z, tx, tz, W, d, a.h * sy, f.nx, f.nz, modelCells(name, box.x, box.z, yaw, sx, sy, d / a.d));
        f.slots.push({ name, s: s0, w: W, sx, sy, sz: d / a.d, d, h: a.h * sy, cx: box.x, cz: box.z, fill: true, paint });
        buildings++;
        filled++;
        s0 += W;
      }
    }
    f.slots.sort((p, q) => p.s - q.s);
    if (f.slots.length) f.facadeH = Math.min(...f.slots.map((sl) => sl.h));
  }

  // ---------- ビルの飾り：ネオン管のふち・屋上のもの（ビルごとに形を変えて、同じ箱の並びに見えないように） ----------
  // ビルごとの、本当の壁の引っこみと屋上の高さ（看板・ネオンを壁にぴったり付ける。signboards.js も使う）
  for (const f of TOWN.FRONTAGES) for (const sl of f.slots || []) {
    const M = SHAPE[sl.name];
    sl.inset = (M?.inset || 0) * (sl.sz || 1);
    sl.roofH = M ? M.roofH * (sl.sy || 1) : sl.h;
    // 通りにそった位置 a0〜a1・高さ y0〜y1 の壁に、模型の看板などがもう付いているか（signboards.js が看板を重ねないように使う）
    // 部品のローカルの +x は、通りにそった向きと逆（外から見て右）
    const mid = sl.s + sl.w / 2, sx = sl.sx || 1, sy = sl.sy || 1;
    sl.busy = (a0, a1, y0, y1) => !!M && busyIn(M, M.busy.cx - (a0 - mid) / sx, M.busy.cx - (a1 - mid) / sx, y0 / sy, y1 / sy);
    // 通りにそった位置 a0〜a1・高さ y0〜y1 の、本当の壁の面（引っこみは世界の大きさ m）。壁が無い（空中）なら cover が小さい
    const sz = sl.sz || 1;
    sl.wall = (a0, a1, y0, y1) => {
      const W = M && wallIn(M, M.busy.cx - (a0 - mid) / sx, M.busy.cx - (a1 - mid) / sx, y0 / sy, y1 / sy);
      return W ? { inset: W.inset * sz, spread: W.spread * sz, cover: W.cover, front: W.front * sz } : { inset: sl.inset || 0, spread: 0, cover: M ? 0 : 1, front: 0 };
    };
  }
  const neonLights = buildDecor(group, TOWN.FRONTAGES, mobile); // ネオン管の光（ネオンの光の地図に足す）
  neonLights.push(...crossingLights()); // 交差点の LED・店の灯り
  neonLights.push(...rojiLights()); // 路地裏の店先・通りの灯り

  // 海の建築を建てる。門は柱の下だけ固くする（口の下は泳いで通れる）
  for (const m of marks) {
    put(m.name, m.x, 0, m.z, m.yaw, m.sx, m.sy, m.sz);
    if (m.gate) {
      const inner = (GATE_OPEN / 2) * m.sx;
      const pw = m.w / 2 - inner;
      for (const side of [-1, 1]) {
        const c = inner + pw / 2;
        raise(m.x + m.ux * side * c, m.z + m.uz * side * c, m.ux, m.uz, pw, m.d, m.h);
      }
    } else raise(m.x, m.z, m.ux, m.uz, m.w, m.d, m.h);
    buildings++;
  }
  // 歓楽街の入口の交差点（crossing.js）：決めた場所に、決めた向きで。店の灯りを光らせる部品は名前に #w
  for (const p of CROSSING.PIECES) {
    const nm = p.name[0] === 'C' ? p.name : p.name + '#w';
    put(nm, p.x, p.y ?? 0, p.z, p.yaw);
    if (p.kind === 'deco') continue;
    const sh = p.kind === 'bld' ? 1 : 0.7;
    raise(p.x, p.z, Math.cos(p.yaw), -Math.sin(p.yaw), p.w * sh, p.d * sh, p.h);
    if (p.kind === 'bld') buildings++;
  }
  // 路地裏（roji.js）：高層ビル・通りの飾り・広場の飲食店。足もとは roji.js が地図に書いた形のまま（built にも同じ高さ）
  for (const p of ROJI.PIECES) {
    if (!info[p.name]) continue;
    put(p.name, p.x, 0, p.z, p.yaw, 1, 1, p.sz || 1);
    if (p.kind !== 'lane') buildings++;
  }
  for (const [k, top] of ROJI.stamped) if (built[k] < top) built[k] = top;
  // 当たり判定の地図を、見た目のビルに合わせる：ビルの下のマスはそのビルの高さに。
  // ビルの無い区画のマス（元の建物だけ）は、近くのビルの高さに（見えない高い壁を残さない）
  {
    const { w: GW, h: GH } = TOWN.GRID;
    const HT = TOWN.HEIGHT;
    const orig = HT.slice();
    // ビルの下のマスは、そのビルの高さに
    // 埋めこんだシーンのマスは、シーンのものなので変えない・埋めない
    const inScene = new Uint8Array(HT.length);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const k = j * GW + i;
      if (!HT[k]) continue;
      const x = TOWN.GRID.x0 + i + 0.5;
      const z = TOWN.GRID.z0 + j + 0.5;
      if (sceneCovers(x, z) || embedAt(x, z, 1.0)) inScene[k] = 1;
    }
    for (let k = 0; k < HT.length; k++) if (HT[k] && built[k] && !inScene[k]) HT[k] = built[k];
    // ビルの無いマス：元の建物（同じ高さでつながったマスのまとまり）ごとに、1つの高さにそろえる。
    // 高さは、まわりの建てたビルのいちばん低いものより少し低く（通りからは前のビルにかくれる。当たり判定もこの高さ）
    const comp = new Int32Array(HT.length).fill(-1);
    const stack = [];
    let nComp = 0;
    for (let k0 = 0; k0 < HT.length; k0++) {
      if (!orig[k0] || built[k0] || comp[k0] >= 0 || inScene[k0]) continue;
      const cells = [];
      comp[k0] = nComp;
      stack.push(k0);
      let lowNear = Infinity;
      while (stack.length) {
        const k = stack.pop();
        cells.push(k);
        const i = k % GW;
        const j = (k - i) / GW;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
          const kk = jj * GW + ii;
          if (built[kk]) lowNear = Math.min(lowNear, built[kk]);
          if (comp[kk] >= 0 || !orig[kk] || built[kk] || inScene[kk] || orig[kk] !== orig[k0]) continue;
          comp[kk] = nComp;
          stack.push(kk);
        }
      }
      // 高さは 4m きざみにそろえる（上から見て、ばらばらの段々にならないように）
      const h = Math.max(3, Math.floor(Math.min(orig[k0], Number.isFinite(lowNear) ? Math.floor(lowNear * 0.85) : 8) / 4) * 4);
      for (const k of cells) HT[k] = h;
      nComp++;
    }
    // つながった裏のかたまりは、いちばん低い高さ1つにそろえる（区画の中が段々にならないように）
    {
      const seen = new Uint8Array(HT.length);
      const isB = (k) => HT[k] && !built[k] && !inScene[k];
      for (let k0 = 0; k0 < HT.length; k0++) {
        if (seen[k0] || !isB(k0)) continue;
        const cells = [];
        let lo = Infinity;
        seen[k0] = 1;
        stack.push(k0);
        while (stack.length) {
          const k = stack.pop();
          cells.push(k);
          lo = Math.min(lo, HT[k]);
          const i = k % GW;
          const j = (k - i) / GW;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ii = i + di;
            const jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
            const kk = jj * GW + ii;
            if (seen[kk] || !isB(kk)) continue;
            seen[kk] = 1;
            stack.push(kk);
          }
        }
        for (const k of cells) HT[k] = lo;
      }
    }
    // ビルの無い区画のマス（区画の奥・ビルとビルのすき間）は、飾りのない「ビルの裏側」のかたまりで埋める
    // （上から見て地面が見えないように。高さは当たり判定と同じ）。同じ高さのマスは長方形にまとめる
    // ビルの正面のすぐ前（nearFront）は、見た目も当たり判定も地面に（見えない壁にしない）
    for (let k = 0; k < HT.length; k++) if (nearFront[k] && !built[k] && !inScene[k]) HT[k] = 0;
    // 2026-12-18「音楽の街、こんな所（屋上のような低い箱が並ぶ所）全部、後から追加した音楽の建物たちに置き換えて」
    //  → 音楽街の「ビルの裏のかたまり」（つながったマスのまとまり）ごとに、道に面した辺から音楽のビル（D05〜D08・D34〜D38・D01/D02 の青）を
    //    正面を道に向けて建てる。ビルの無いマスは地面（中庭）にして、箱は出さない
    {
      const MUSIC_LOW = ['D34_Speaker_Livehouse_O', 'D35_Record_Bar_O', 'D37_Drum_Rehearsal_O', 'D38_Conch_Jazz_Bar_O', 'D05_Live_Hall_O', 'D06_Record_Shop_O', 'D02_Stair_Alley_M'];
      const MUSIC_TALL = ['D36_Recording_Tower_O', 'D08_Studio_Tower_O', 'D01_Neon_Corner_M'];
      const mr = rng(31337);
      const isB = (k) => HT[k] && !built[k] && !inScene[k] && !nearFront[k];
      const openK = (i, j) => i >= 0 && j >= 0 && i < GW && j < GH && !HT[j * GW + i] && !inScene[j * GW + i];
      const seen = new Uint8Array(HT.length);
      const topOf = new Uint8Array(HT.length);
      const taken = new Uint8Array(HT.length); // ビルの長方形の下（もう建てた）
      const inB = (b, x, z) => {
        const dx = x - b.x;
        const dz = z - b.z;
        return Math.abs(dx * b.ux + dz * b.uz) <= b.hw && Math.abs(-dx * b.uz + dz * b.ux) <= b.hd;
      };
      const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // 北・南・西・東
      const YAWS = [Math.PI, 0, -Math.PI / 2, Math.PI / 2];
      let nMusic = 0;
      for (let k0 = 0; k0 < HT.length; k0++) {
        if (seen[k0] || !isB(k0)) continue;
        const cells = [];
        seen[k0] = 1;
        const st2 = [k0];
        while (st2.length) {
          const k = st2.pop();
          cells.push(k);
          const i = k % GW;
          const j = (k - i) / GW;
          for (const [di, dj] of DIRS) {
            const ii = i + di;
            const jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
            const kk = jj * GW + ii;
            if (!seen[kk] && isB(kk)) {
              seen[kk] = 1;
              st2.push(kk);
            }
          }
        }
        if (cells.length < 24) continue;
        let cx0 = 0;
        let cz0 = 0;
        for (const k of cells) {
          cx0 += (k % GW) / cells.length;
          cz0 += Math.floor(k / GW) / cells.length;
        }
        cx0 += TOWN.GRID.x0;
        cz0 += TOWN.GRID.z0;
        if (zoneOf(TOWN.areaAt(cx0, cz0)).id !== 'ongaku') continue;
        if (TOWN.HUB.ready && Math.hypot(cx0 - TOWN.HUB.x, cz0 - TOWN.HUB.z) < TOWN.HUB.r + 6) continue;
        const mine = new Set(cells);
        const edges = [];
        for (const k of cells) {
          const i = k % GW;
          const j = (k - i) / GW;
          DIRS.forEach(([di, dj], d) => { if (openK(i + di, j + dj)) edges.push([i, j, d]); });
        }
        for (let n = edges.length - 1; n > 0; n--) {
          const m = Math.floor(mr() * (n + 1));
          [edges[n], edges[m]] = [edges[m], edges[n]];
        }
        let placed = 0;
        for (const [i, j, d] of edges) {
          if (taken[j * GW + i]) continue;
          const yaw = YAWS[d];
          const fx = Math.sin(yaw);
          const fz = Math.cos(yaw);
          const alongX = d < 2;
          let done = false;
          for (let t = 0; t < 4 && !done; t++) {
            const pool = mr() < 0.2 ? MUSIC_TALL : MUSIC_LOW;
            const name = pool[Math.floor(mr() * pool.length)];
            const a = info[name];
            if (!a) continue;
            for (const k of [1.04, 0.9, 0.78, 0.66]) {
              const w = a.w * k;
              const dd = a.d * k;
              // 正面の線：このマスの、道に面した辺
              const line = d === 0 ? TOWN.GRID.z0 + j : d === 1 ? TOWN.GRID.z0 + j + 1 : d === 2 ? TOWN.GRID.x0 + i : TOWN.GRID.x0 + i + 1;
              for (const off of [0, -w / 2 + 0.5, w / 2 - 0.5]) {
                const cx = alongX ? TOWN.GRID.x0 + i + 0.5 + off : line - fx * (dd / 2 + 0.15);
                const cz = alongX ? line - fz * (dd / 2 + 0.15) : TOWN.GRID.z0 + j + 0.5 + off;
                const b = boxOf(cx, cz, alongX ? 1 : 0, alongX ? 0 : 1, w, dd);
                // ビルの下のマスは、ぜんぶこのかたまりの空いているマス
                const R = Math.hypot(w, dd) / 2 + 1;
                const under = [];
                let ok = true;
                for (let jj = Math.floor(cz - R - TOWN.GRID.z0); jj <= Math.floor(cz + R - TOWN.GRID.z0) && ok; jj++) {
                  for (let ii = Math.floor(cx - R - TOWN.GRID.x0); ii <= Math.floor(cx + R - TOWN.GRID.x0); ii++) {
                    if (!inB(b, TOWN.GRID.x0 + ii + 0.5, TOWN.GRID.z0 + jj + 0.5)) continue;
                    const kk = jj * GW + ii;
                    if (!mine.has(kk) || taken[kk]) {
                      ok = false;
                      break;
                    }
                    under.push(kk);
                  }
                }
                if (!ok || under.length < 6 || hits(b, 0.15)) continue;
                // 2026-12-18「大通りに音楽エリアの建物おかないで」：ビルも、正面の道（6m 先）も、DJ のエリアの中だけ
                if (TOWN.areaAt(cx, cz).id !== 'dj' || TOWN.areaAt(cx + fx * (dd / 2 + 6), cz + fz * (dd / 2 + 6)).id !== 'dj') continue;
                const sy = pool === MUSIC_TALL ? k : k * (mr() < 0.5 ? 1 : 1.12);
                occupy(b);
                put(name, cx, 0, cz, yaw, k, sy, k, null);
                const top = Math.min(255, Math.ceil(a.h * sy));
                const mc = modelCells(name, cx, cz, yaw, k, sy, k);
                musicPlaced.push({ name, cx, cz, yaw, k, d: dd, w });
                for (const kk of under) {
                  taken[kk] = 1;
                  topOf[kk] = mc ? mc.get(kk) || 0 : top;
                }
                placed++;
                nMusic++;
                buildings++;
                done = true;
                break;
              }
              if (done) break;
            }
          }
        }
        if (!placed) continue;
        for (const k of cells) {
          HT[k] = topOf[k] || 0;
          if (topOf[k]) built[k] = topOf[k];
        }
      }
      console.info(`[streetscape] 音楽街の裏のかたまりを、音楽のビル ${nMusic} 棟に`);
    }
    const runs = new Map(); // "i0,i1,h" → 前の行の長方形
    const rects = backRects;
    for (let j = 0; j < GH; j++) {
      const now = new Map();
      let i = 0;
      while (i < GW) {
        const k = j * GW + i;
        if (!HT[k] || built[k] || inScene[k] || nearFront[k]) {
          i++;
          continue;
        }
        const h = HT[k];
        let i1 = i;
        while (i1 + 1 < GW && HT[j * GW + i1 + 1] === h && !built[j * GW + i1 + 1] && !inScene[j * GW + i1 + 1] && !nearFront[j * GW + i1 + 1]) i1++;
        const key = i + ',' + i1 + ',' + h;
        const R = runs.get(key);
        if (R) {
          R.j1 = j;
          now.set(key, R);
        } else {
          const nr = { i0: i, i1, j0: j, j1: j, h };
          rects.push(nr);
          now.set(key, nr);
        }
        i = i1 + 1;
      }
      runs.clear();
      for (const [k2, v] of now) runs.set(k2, v);
    }
    const isBack = (i, j) => i >= 0 && j >= 0 && i < GW && j < GH && HT[j * GW + i] && !built[j * GW + i] && !inScene[j * GW + i] && !nearFront[j * GW + i];
    const same = (i, j, h) => isBack(i, j) && HT[j * GW + i] === h;
    const CH = 64; // かたまりごとに分けて、見えないところは描かない
    const chunks = new Map();
    const br = rng(6262);
    const bcol = new THREE.Color();
    for (const R of rects) {
      // となりが同じ高さの裏のかたまりなら、すき間をあけずにつなげる（屋上にみぞの縞ができないように）
      // （一部でもとなりが同じ屋上なら、その面はすき間なし）
      let sw = false, se = false, sn = false, ss = false;
      for (let j = R.j0; j <= R.j1; j++) {
        if (same(R.i0 - 1, j, R.h)) sw = true;
        if (same(R.i1 + 1, j, R.h)) se = true;
      }
      for (let i = R.i0; i <= R.i1; i++) {
        if (same(i, R.j0 - 1, R.h)) sn = true;
        if (same(i, R.j1 + 1, R.h)) ss = true;
      }
      const x0 = TOWN.GRID.x0 + R.i0 + (sw ? 0 : 0.15);
      const x1 = TOWN.GRID.x0 + R.i1 + 1 - (se ? 0 : 0.15);
      const z0 = TOWN.GRID.z0 + R.j0 + (sn ? 0 : 0.15);
      const z1 = TOWN.GRID.z0 + R.j1 + 1 - (ss ? 0 : 0.15);
      const key = Math.floor(x0 / CH) + ',' + Math.floor(z0 / CH);
      if (!chunks.has(key)) chunks.set(key, []);
      const g = new THREE.BoxGeometry(x1 - x0, R.h, z1 - z0);
      g.translate((x0 + x1) / 2, R.h / 2, (z0 + z1) / 2);
      g.deleteAttribute('uv');
      // かたまりごとの壁の色と、壁の種類（BACK_LOOK）
      const nv = g.attributes.position.count;
      bcol.set(BACK_LOOK.colors[Math.floor(br() * BACK_LOOK.colors.length)]).offsetHSL(0, 0, (br() - 0.5) * 0.06);
      const kr = br();
      let kind = kr < BACK_LOOK.kinds[0] ? 0 : kr < BACK_LOOK.kinds[0] + BACK_LOOK.kinds[1] ? 1 : 2;
      // 2026-12-17「路地裏に住宅街と同じ（窓が格子に並ぶ）ビルはやめて」→ 路地裏の裏のかたまりは、窓の少ない裏壁だけに
      if (TOWN.areaAt((x0 + x1) / 2, (z0 + z1) / 2)?.id === 'roji') kind = 1;
      const cols = new Float32Array(nv * 3), bk = new Float32Array(nv * 3);
      const sd = br();
      for (let v = 0; v < nv; v++) {
        cols.set([bcol.r, bcol.g, bcol.b], v * 3);
        bk.set([sd, kind, R.h], v * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.setAttribute('aBk', new THREE.BufferAttribute(bk, 3));
      chunks.get(key).push(g);
    }
    // 屋上のふち（手すりの壁）：同じ高さでつながった屋上の外まわりだけを 0.6m 立ち上げる（屋上がただの板に見えないように）
    {
      const PH = 0.6;
      const PT = 0.22;
      const IN = 0.15; // 裏のかたまりは、マスのふちから 0.15m 内側
      // ふちが見える側：となりのマスがこの屋上より低い（地面・低いビル）。高いビルの壁ぎわには付けない
      // 斜めの段々の所（1〜2マスの短いふち）には付けない（ギザギザが目立たないように）
      const open = (i, j, h) => !same(i, j, h) && (!(i >= 0 && j >= 0 && i < GW && j < GH) || (HT[j * GW + i] || 0) < h + 1);
      const rimCol = new THREE.Color('#58626a');
      const addRim = (ax0, ax1, az0, az1, h) => {
        const key = Math.floor(ax0 / CH) + ',' + Math.floor(az0 / CH);
        if (!chunks.has(key)) chunks.set(key, []);
        const pg = new THREE.BoxGeometry(ax1 - ax0, PH, az1 - az0);
        pg.translate((ax0 + ax1) / 2, h + PH / 2, (az0 + az1) / 2);
        pg.deleteAttribute('uv');
        const pn = pg.attributes.position.count;
        const pc = new Float32Array(pn * 3), pb = new Float32Array(pn * 3);
        for (let v = 0; v < pn; v++) {
          pc.set([rimCol.r, rimCol.g, rimCol.b], v * 3);
          pb.set([0.37, 2, h + PH], v * 3);
        }
        pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
        pg.setAttribute('aBk', new THREE.BufferAttribute(pb, 3));
        chunks.get(key).push(pg);
      };
      // 横（x 方向）のふち：北・南の面。となりのマスが同じ高さの裏のかたまりでなければ、ふちを付ける
      for (let j = 0; j < GH; j++) {
        for (const dj of [-1, 1]) {
          let i = 0;
          while (i < GW) {
            const k = j * GW + i;
            if (!isBack(i, j) || !open(i, j + dj, HT[k])) { i++; continue; }
            const h = HT[k];
            let i1 = i;
            while (i1 + 1 < GW && isBack(i1 + 1, j) && HT[j * GW + i1 + 1] === h && open(i1 + 1, j + dj, h)) i1++;
            const zE = TOWN.GRID.z0 + j + (dj < 0 ? IN : 1 - IN);
            if (i1 - i + 1 >= 3) addRim(TOWN.GRID.x0 + i + IN, TOWN.GRID.x0 + i1 + 1 - IN, dj < 0 ? zE : zE - PT, dj < 0 ? zE + PT : zE, h);
            i = i1 + 1;
          }
        }
      }
      // 縦（z 方向）のふち：西・東の面
      for (let i = 0; i < GW; i++) {
        for (const di of [-1, 1]) {
          let j = 0;
          while (j < GH) {
            const k = j * GW + i;
            if (!isBack(i, j) || !open(i + di, j, HT[k])) { j++; continue; }
            const h = HT[k];
            let j1 = j;
            while (j1 + 1 < GH && isBack(i, j1 + 1) && HT[(j1 + 1) * GW + i] === h && open(i + di, j1 + 1, h)) j1++;
            const xE = TOWN.GRID.x0 + i + (di < 0 ? IN : 1 - IN);
            if (j1 - j + 1 >= 3) addRim(di < 0 ? xE : xE - PT, di < 0 ? xE + PT : xE, TOWN.GRID.z0 + j + IN, TOWN.GRID.z0 + j1 + 1 - IN, h);
            j = j1 + 1;
          }
        }
      }
    }
    const backMat = addCaustics(backFacade(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#16242c' })), ecoTime, 0.22);
    let backTris = 0;
    for (const list of chunks.values()) {
      const merged = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      backTris += merged.index.count / 3;
      const mesh = new THREE.Mesh(merged, backMat);
      mesh.name = 'backs';
      group.add(mesh);
    }
    console.info(`[streetscape] ビルの裏のかたまり ${rects.length} 個、三角形 ${backTris}`);
    // 区画の奥の高層ビル：広い「裏のかたまり」の上に、ほかのタワーから離して立てる（通りの低い店の奥にそびえる）
    const btr = rng(9091);
    const towers = skies.map((p) => ({ x: p.x, z: p.z }));
    const MAXB = mobile ? 14 : 42;
    let nb = 0;
    const order2 = rects.filter((R) => (R.i1 - R.i0 + 1) >= 7 && (R.j1 - R.j0 + 1) >= 7).sort(() => btr() - 0.5);
    for (const R of order2) {
      if (nb >= MAXB) break;
      const W = R.i1 - R.i0 + 1;
      const D = R.j1 - R.j0 + 1;
      const cx = TOWN.GRID.x0 + R.i0 + W / 2;
      const cz = TOWN.GRID.z0 + R.j0 + D / 2;
      if (towers.some((p) => Math.hypot(p.x - cx, p.z - cz) < 34) || crossingNear(cx, cz, 40)) continue;
      if (TOWN.HUB.ready && Math.hypot(cx - TOWN.HUB.x, cz - TOWN.HUB.z) < TOWN.HUB.r + 20) continue;
      if (TOWN.areaAt(cx, cz)?.id === 'roji') continue; // 路地裏には高層ビルを立てない（飲食店の低い並みに）
      const zone = zoneOf(TOWN.areaAt(cx, cz)).id;
      const band = BACK_TOWER_H[zone] || BACK_TOWER_H.odori;
      const BT = BACK_TOWERS[zone] || BACK_TOWERS.odori;
      const name = BT[Math.floor(btr() * BT.length)];
      const a = info[name];
      if (!a) continue;
      const turn = btr() < 0.5;
      const fw = turn ? a.d : a.w; // x 方向の幅
      const fd = turn ? a.w : a.d;
      let sxz = Math.min(1.25, (W - 1) / fw, (D - 1) / fd);
      // 通りのビルに重ならない大きさまで小さくする（斜めの通りのビルは、マスの裏のかたまりにはみ出していることがある）
      while (sxz >= 0.6 && hits(boxOf(cx, cz, 1, 0, fw * sxz, fd * sxz), 0.1)) sxz -= 0.05;
      if (sxz < 0.6) continue;
      const hgt = Math.min(TOP_H, band[0] + Math.pow(btr(), 0.8) * (band[1] - band[0]));
      if (hgt < R.h + 8) continue; // 裏のかたまりより十分高いときだけ
      const sy = OWN(name) ? Math.min(hgt / a.h, sxz * 1.15, 1.3) : Math.min(hgt / a.h, sxz * 2.6); // 細長くのばしすぎない（形のある新しいビルは、ほぼそのままの形で）
      const yaw = (turn ? Math.PI / 2 : 0) + (btr() < 0.5 ? Math.PI : 0);
      put(name, cx, 0, cz, yaw, sxz, sy, sxz, OWN(name) ? null : paintFor(zone, name));
      const top = Math.min(255, Math.ceil(a.h * sy));
      const mcT = modelCells(name, cx, cz, yaw, sxz, sy, sxz); // 足もとは模型の形で（無ければ長方形）
      const hw = (fw * sxz) / 2;
      const hd = (fd * sxz) / 2;
      for (let j = Math.floor(cz - hd - TOWN.GRID.z0); j <= Math.floor(cz + hd - TOWN.GRID.z0); j++) {
        for (let i = Math.floor(cx - hw - TOWN.GRID.x0); i <= Math.floor(cx + hw - TOWN.GRID.x0); i++) {
          if (i < R.i0 || i > R.i1 || j < R.j0 || j > R.j1) continue;
          const k = j * GW + i;
          const tk = mcT ? mcT.get(k) || 0 : top;
          if (HT[k] < tk) HT[k] = tk;
        }
      }
      R.tower = true;
      towers.push({ x: cx, z: cz });
      nb++;
      buildings++;
    }
    console.info(`[streetscape] 区画の奥の高層ビル ${nb} 本`);
    roofKit({ HT, isBack, GW, GH, rects });
  }

  // ---------- 小物：ビルの前の歩道 ----------
  for (const f of TOWN.FRONTAGES) {
    if (!f.slots) continue;
    const tx = -f.nz;
    const tz = f.nx;
    const yaw = Math.atan2(f.nx, f.nz);
    const at = (along, out) => ({ x: f.x + tx * along + f.nx * out, z: f.z + tz * along + f.nz * out });
    const host = f.area?.id === 'host';
    const curb = f.across >= 6 ? Math.min(f.across / 2 - 0.5, 2.8) : null; // 歩道のふち
    for (const sl of f.slots) {
      const mid = sl.s + sl.w / 2;
      const roll = () => r() < scale;
      // ゴミ袋のかたまり（＋段ボール・空き缶）
      if (r() < 0.38 && roll()) {
        const base = sl.s + rand(0.5, Math.max(0.6, sl.w - 0.5));
        const n = 2 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const p = at(base + rand(-0.45, 0.45), rand(0.35, 0.8));
          if (freeGround(p.x, p.z, true)) put(pick(BAGS), p.x, groundY(p.x, p.z), p.z, r() * Math.PI * 2, rand(0.85, 1.25));
        }
        if (r() < 0.5) {
          const p = at(base + rand(-0.9, 0.9), rand(0.3, 0.6));
          if (freeGround(p.x, p.z, true)) put('L08_Cardboard_Box', p.x, groundY(p.x, p.z), p.z, r() * Math.PI * 2, rand(0.8, 1.3));
        }
        const cans = Math.floor(r() * 4);
        for (let k = 0; k < cans; k++) {
          const p = at(base + rand(-1.4, 1.4), rand(0.4, 1.6));
          if (freeGround(p.x, p.z)) put(pick(CANS), p.x, groundY(p.x, p.z), p.z, r() * Math.PI * 2, 1);
        }
      }
      // 自販機（1〜2台）と、空き缶入れ
      if (r() < 0.1 && sl.w > 2.4) {
        const n = r() < 0.4 ? 2 : 1;
        for (let k = 0; k < n; k++) {
          const p = at(mid + (k - (n - 1) / 2) * 1.05, 0.4);
          if (freeGround(p.x, p.z, true)) put(pick(VENDING), p.x, groundY(p.x, p.z), p.z, yaw, 1);
        }
        const p = at(mid + (n / 2) * 1.05 + 0.4, 0.35);
        if (r() < 0.6 && freeGround(p.x, p.z, true)) put('L26_Can_Recycling_Bin', p.x, groundY(p.x, p.z), p.z, yaw, 1);
      }
      // 新しいビルの入口（店先の住人用）：ビルのまん中 2m の、1〜2.5m の高さの壁の面の前
      if (OWN(sl.name) && VENUE_AREAS.has(f.area?.id) && sl.w > 4) {
        const Wv = sl.wall ? sl.wall(mid - 1, mid + 1, 1.05, 2.5) : null;
        const inset = Wv && Wv.cover > 0.3 ? Wv.front : sl.inset || 0; // いちばん前に出ている面（カウンター・ひさしの柱）の前
        const p = at(mid, -inset + 0.25);
        venues.push({ x: p.x, z: p.z, fx: f.nx, fz: f.nz, tx, tz, w: sl.w, area: f.area.id, name: sl.name });
      }
      // 歓楽街の新しいビルの前：枝珊瑚の植えこみ・付着礁（Yakai_Neon_Quarter の配置例のように、歩道の店先に 1〜2 つ）
      if (KAN_NEW.has(sl.name) && r() < 0.75) {
        const n = sl.w > 9 && r() < 0.6 ? 2 : 1;
        // 2026-12-18「珊瑚が建物から離れてる」→ 背中を、その幅の壁のいちばん前の面（模型の測った壁）にぴったり付ける
        for (let k = 0; k < n; k++) {
          const name = pick(KAN_PROPS);
          const pa = info[name];
          const ks = rand(0.85, 1.1);
          // 入口のある まん中 はさけて、左右のはしの、まっすぐで前に出ている壁の面をさがす
          const hw = (pa.w * ks) / 2;
          const side = n === 1 ? (r() < 0.5 ? 0 : 1) : k;
          let a0 = null;
          let face = Infinity;
          // 通りの線から奥へ 0.1m ずつ進んで、模型の足もとの地図で、地面までとどく壁（カウンター・柱）に当たる深さ
          const depthAt = (ac) => {
            if (sl.cx === undefined || !SHAPE[sl.name]?.foot) return null;
            for (let dd = -0.5; dd <= Math.min(sl.d || 6, 6); dd += 0.1) {
              const q = at(ac, -dd);
              if (footSolid(sl.name, sl.cx, sl.cz, yaw, sl.sx || 1, sl.sy || 1, sl.sz || 1, q.x, q.z)) return dd;
            }
            return null;
          };
          // 1 回目は、扉のネオンのわく・看板の無い所だけ。どこにも無ければ 2 回目に、壁ぎわならどこでも
          const sides = n === 1 ? [side, 1 - side] : [side];
          for (let pass = 0; pass < 2 && a0 === null; pass++) for (const sd of sides) for (let t = 0; t < 6; t++) {
            if (a0 !== null && sd !== sides[0]) break;
            const fr = sd === 0 ? 0.06 + t * 0.05 : 0.94 - t * 0.05;
            const ac = sl.s + sl.w * fr;
            if (ac - hw < sl.s + 0.2 || ac + hw > sl.s + sl.w - 0.2) continue;
            const ds0 = DOOR_SPAN[sl.name];
            if (ds0 && (ac + hw - sl.s) / sl.w > ds0[0] && (ac - hw - sl.s) / sl.w < ds0[1]) continue;
            if (pass === 0 && sl.busy?.(ac - hw, ac + hw, 0.3, 2.2)) continue;
            const ds = [-1, -0.5, 0, 0.5, 1].map((u) => depthAt(ac + u * hw * 0.85));
            if (ds.some((v) => v === null)) continue; // 背中のどこかに壁が無い（入口・ひらいた店先・柱のすき間）
            if (Math.max(...ds) - Math.min(...ds) > (pass ? 0.6 : 0.3)) continue; // でこぼこ（柱だけ・奥の壁）。2 回目は丸い壁も
            const fr0 = Math.min(...ds);
            if (fr0 < face - 0.05) {
              face = fr0; // 通りの線から、いちばん出ている壁の面まで
              a0 = ac;
            }
          }
          if (a0 === null) continue;
          const p = at(a0, -face + (pa.d * ks) / 2 + 0.08);
          if (sceneCovers(p.x, p.z) || embedAt(p.x, p.z, 0.5) || !crossingFree(p.x, p.z) || !rojiFree(p.x, p.z)) continue;
          put(name, p.x, groundY(p.x, p.z), p.z, yaw, ks);
        }
      }
      // 食べ物の店の前：屋台（丸いすつき）・ちょうちん・ガスボンベ・メニュー
      if (FOOD_SHOPS.has(sl.name)) {
        if (r() < 0.15 && f.across >= 5.5) {
          const p = at(mid + rand(-0.3, 0.3) * sl.w, 1.1);
          if (freeGround(p.x, p.z)) {
            put('P23_Street_Food_Stall', p.x, groundY(p.x, p.z), p.z, yaw, 1);
            for (let k = 0; k < 3; k++) {
              const q2 = at(mid + (k - 1) * 0.55, 1.95);
              if (r() < 0.75 && freeGround(q2.x, q2.z)) put('P07_Stool', q2.x, groundY(q2.x, q2.z), q2.z, r() * Math.PI, 1);
            }
          }
        }
        if (r() < 0.35) {
          const p = at(sl.s + rand(0.4, Math.max(0.5, sl.w - 0.4)), 0.3);
          if (freeGround(p.x, p.z, true)) put(r() < 0.6 ? 'P16_Gas_Cylinder' : 'P21_Crate', p.x, groundY(p.x, p.z), p.z, r() * Math.PI * 2, 1);
        }
        if (r() < 0.3) {
          const p = at(mid + rand(-0.4, 0.4) * sl.w, 0.8);
          if (freeGround(p.x, p.z, true)) put(r() < 0.5 ? 'P14_Menu_Board' : 'P22_Lantern', p.x, groundY(p.x, p.z), p.z, yaw + rand(-0.3, 0.3), 1);
        }
      }
      // 壁にそって止めた自転車
      if (r() < 0.09 * scale) {
        const p = at(sl.s + rand(0.8, Math.max(0.9, sl.w - 0.8)), 0.45);
        if (freeGround(p.x, p.z, true)) put(pick(BIKES), p.x, groundY(p.x, p.z), p.z, yaw + Math.PI / 2 + rand(-0.15, 0.15), 1);
      }
      // 室外機・ダクト・ビールケース・傘・立て看板・ゴミ箱・シャッター
      const extras = [
        ['L15_Outdoor_AC', 0.14, 0.3, yaw],
        ['L25_Exhaust_Duct', 0.05, 0.35, yaw],
        [r() < 0.5 ? 'L19_Beer_Crate' : 'L20_Stacked_Beer_Crates', 0.07, 0.35, yaw + rand(-0.3, 0.3)],
        [r() < 0.5 ? 'L23_Open_Vinyl_Umbrella' : 'L24_Folded_Umbrella', 0.04, 0.5, r() * Math.PI * 2],
        ['T19_A_Frame_Menu_Board', 0.08, 0.9, yaw + rand(-0.4, 0.4)],
        ['T16_Standing_Advertisement', 0.05, 0.8, yaw],
        ['L09_Street_Bin', 0.04, 0.5, yaw],
        ['L28_Graffiti_Shutter', 0.03, 0.06, yaw],
        ['P19_Planter', 0.04, 0.45, yaw],
        ['P15_Scooter', 0.04, 0.6, yaw + Math.PI / 2 + rand(-0.2, 0.2)],
        ['P20_AC_Unit', 0.05, 0.25, yaw],
        ['P09_Cardboard_Boxes', 0.04, 0.35, yaw + rand(-0.4, 0.4)],
        ['P04_Recycling_Bin', 0.02, 0.35, yaw],
        ['P24_Litter_Cluster', 0.05, 1.0, r() * Math.PI * 2],
      ];
      for (const [name, p0, out, ry] of extras) {
        if (r() >= p0 * scale) continue;
        // 壁にくっつける物（室外機・ダクト・シャッター）は、引っこんだ本当の壁に
        const p = at(sl.s + rand(0.6, Math.max(0.7, sl.w - 0.6)), out < 0.4 ? out - (sl.inset || 0) : out);
        if (freeGround(p.x, p.z, true) || (out < 0.4 && sl.inset > 0.1)) put(name, p.x, groundY(p.x, p.z), p.z, ry, 1);
      }
      // ホストクラブのエリア：壁にホストの看板
      if (host && r() < 0.35) {
        const tall = r() < 0.4;
        const name = tall ? pick(HOST_TALL) : pick(HOST_FLAT);
        const y = Math.max(2.4, Math.min((sl.roofH || sl.h) - (tall ? 3.4 : 1.2), tall ? 3 : 3.4 + r() * 3));
        const p = at(mid + rand(-0.3, 0.3) * sl.w, 0.08 - (sl.inset || 0)); // 本当の壁に貼る
        put(name, p.x, y, p.z, yaw, 1);
      }
      // 歩道のふち：電柱・街灯・標識・コーン・柵
      if (curb != null) {
        const curbs = [
          ['T02_Street_Lamp', 0.12, yaw],
          [pick(ROAD_SIGNS), 0.05, yaw],
          ['L14_Traffic_Cone', 0.04, r() * Math.PI],
          ['L16_Pedestrian_Rail', 0.04, yaw],
          ['L18_Bench', 0.02, yaw + Math.PI],
          ['P17_Payphone', 0.012, yaw],
          ['P11_Mailbox', 0.012, yaw],
          ['YP01_streetlight', 0.05, yaw + Math.PI],
          ['YP02_cycle_rack', 0.02, yaw + Math.PI / 2],
          ['YP03_utility_bin', 0.02, yaw],
        ];
        for (const [name, p0, ry] of curbs) {
          if (r() >= p0) continue;
          const p = at(sl.s + rand(0.5, Math.max(0.6, sl.w - 0.5)), curb);
          if (freeGround(p.x, p.z)) put(name, p.x, groundY(p.x, p.z), p.z, ry, 1);
        }
        // 広い道：信号機と、横断歩道の信号
        if (f.across >= 10 && r() < 0.03) {
          const p = at(mid, curb);
          if (freeGround(p.x, p.z)) put(r() < 0.6 ? 'T03_Road_Traffic_Signal' : 'T04_Pedestrian_Signal', p.x, 0, p.z, yaw, 1);
        }
        // マンホール
        if (r() < 0.04) {
          const p = at(mid, Math.min(f.across / 2, curb + 1.2));
          if (freeGround(p.x, p.z)) put('L17_Manhole', p.x, 0.01, p.z, r() * Math.PI, 1);
        }
      }
    }
  }

  // ---------- 路地裏の小物（Yakai_Alley_Props → models/assets/alley.glb、2026-12-16） ----------
  //  壁・頭上：二連の室外機・曲がり排気ダクト・電気メーター・排水管・格子付き壁灯・消火器ボックス・たるんだケーブル束
  //           → 本当の壁の面（sl.wall）に、模型の看板やひさし（sl.busy）をよけて貼る
  //  店先・足もと：空き瓶ケース・ゴミ袋と段ボール・台車・置き看板（店先）、側溝（壁ぎわ）とマンホール（道のまん中）
  {
    const ALLEY_AREAS = new Set(['roji', 'snack']);
    const ra = rng(51216); // 路地の小物だけの乱数（ほかの並びを変えない）
    const rr = (a, b) => a + ra() * (b - a);
    const sc2 = mobile ? 0.7 : 1;
    // 壁の物：[名前, 置く確率（1軒ごと）, 下の高さの範囲, 幅]
    const WALL = [
      ['AL01_Twin_AC', 0.3, [1.6, 2.6], 1.55],
      ['AL02_Bent_Duct', 0.18, [2.6, 3.6], 1.9],
      ['AL03_Meter_Panel', 0.28, [0.9, 1.2], 1.4],
      ['AL04_Drain_Pipes', 0.22, [0, 0], 1.6],
      ['AL05_Cage_Lamp', 0.32, [2.3, 2.8], 0.65],
      ['AL06_Extinguisher_Box', 0.14, [0.15, 0.3], 1.05],
      ['AL07_Cable_Bundle', 0.3, [2.4, 3.4], 1.55],
    ];
    const GROUND = [
      ['AL08_Bottle_Crates', 0.3, 0.45, 0.5],
      ['AL09_Bags_Cardboard', 0.3, 0.62, 0.8],
      ['AL10_Hand_Truck', 0.12, 0.45, 0.4],
      ['AL11_Lamp_Sign', 0.22, 0.85, 0],
    ];
    // 足もとの重なり防止：ここまでに置いた小物（ゴミ袋・自販機…）と、ここで置く物の場所（2m のマス）
    const GC = 2;
    const taken = new Map();
    const addTaken = (x, z, rad) => {
      const k = Math.floor(x / GC) + ',' + Math.floor(z / GC);
      if (!taken.has(k)) taken.set(k, []);
      taken.get(k).push([x, z, rad]);
    };
    const isTaken = (x, z, rad) => {
      for (let i = Math.floor((x - 2) / GC); i <= Math.floor((x + 2) / GC); i++)
        for (let j = Math.floor((z - 2) / GC); j <= Math.floor((z + 2) / GC); j++)
          for (const [px, pz, pr] of taken.get(i + ',' + j) || []) if (Math.hypot(px - x, pz - z) < pr + rad) return true;
      return false;
    };
    for (const [name, list] of placements) {
      if (/^[BNVODC]\d|^Y[SK]|^T0[1-4]/.test(name)) continue; // ビル・海の建築・道路は数えない
      const a = info[name.split('#')[0]];
      if (!a || a.h > 4) continue;
      const rad = Math.min(1.2, Math.max(a.w, a.d) / 2);
      for (const mm of list) if (mm.elements[13] < 3.5) addTaken(mm.elements[12], mm.elements[14], rad);
    }
    const radOf = (name) => Math.max(info[name]?.w || 1, info[name]?.d || 1) / 2;
    let nWall = 0, nGround = 0;
    for (const f of TOWN.FRONTAGES) {
      if (!f.slots || !f.slots.length || !ALLEY_AREAS.has(f.area?.id)) continue;
      const tx = -f.nz;
      const tz = f.nx;
      const yaw = Math.atan2(f.nx, f.nz);
      const at = (along, out) => ({ x: f.x + tx * along + f.nx * out, z: f.z + tz * along + f.nz * out });
      const narrow = f.across > 0 && f.across < 7; // 細い路地：両側の壁から出る物で頭上がにぎやかに
      for (const sl of f.slots) {
        if (sl.w < 1.8) continue;
        const used = []; // この壁に貼った物の [a0, a1, y0, y1]（重ねない）
        const clash = (a0, a1, y0, y1) => used.some(([b0, b1, z0, z1]) => a0 < b1 + 0.15 && b0 < a1 + 0.15 && y0 < z1 + 0.1 && z0 < y1 + 0.1);
        for (const [name, p0, [ylo, yhi], W] of WALL) {
          const pr = (narrow && /AC|Duct|Cable|Lamp/.test(name) ? p0 * 1.3 : p0) * sc2;
          if (ra() >= pr || sl.w < W + 0.4) continue;
          const H = info[name]?.h || 1;
          const top = (sl.roofH || sl.h) - 0.4;
          const hiY = /AC|Duct|Cable|Lamp/.test(name) ? Math.max(yhi, Math.min(top - H, 7)) : yhi; // 頭上の物は上の階の空いた壁にも
          for (let tries = 0; tries < 10; tries++) {
            const y = Math.min(tries < 4 ? rr(ylo, yhi) : rr(ylo, hiY), top - H);
            if (y < ylo - 0.4) break; // 背の低いビル：入らない
            const a = sl.s + rr(W / 2 + 0.2, sl.w - W / 2 - 0.2);
            const a0 = a - W / 2, a1 = a + W / 2;
            if (clash(a0, a1, y, y + H)) continue;
            if (sl.busy && sl.busy(a0, a1, Math.max(1, y), y + H)) continue; // 模型の看板・ひさしの所はよける
            const Wf = sl.wall ? sl.wall(a0, a1, Math.max(1.05, y), Math.max(1.3, y + H)) : null;
            if (Wf && (Wf.cover < 0.8 || Wf.spread > 0.3)) continue; // まっすぐな壁が無い（空中・でこぼこ）
            const p = at(a, -(Wf ? Wf.inset : sl.inset || 0) + 0.01);
            if (y < 0.5) {
              const q0 = at(a, -(Wf ? Wf.inset : sl.inset || 0) + 0.3);
              if (!freeGround(at(a, 0.4).x, at(a, 0.4).z, true) || isTaken(q0.x, q0.z, W / 2 * 0.8)) continue; // 足もとの物：前が歩けない所・ほかの小物の所はやめる
              addTaken(q0.x, q0.z, W / 2 * 0.8);
            }
            put(name, p.x, groundY(p.x, p.z) + y, p.z, yaw, 1);
            used.push([a0, a1, y, y + H]);
            nWall++;
            break;
          }
        }
        // 店先・足もと
        for (const [name, p0, out, spin] of GROUND) {
          if (ra() >= p0 * sc2) continue;
          const a = sl.s + rr(0.7, Math.max(0.8, sl.w - 0.7));
          const o2 = out - (sl.inset || 0) * 0.5;
          if (used.some(([b0, b1, y0]) => y0 < 0.5 && a > b0 - 0.6 && a < b1 + 0.6)) continue; // 排水管・消火器の前はあける
          const p = at(a, o2);
          const rad = radOf(name) * 0.85;
          if (!freeGround(p.x, p.z, true) || isTaken(p.x, p.z, rad)) continue;
          put(name, p.x, groundY(p.x, p.z), p.z, yaw + rr(-spin, spin), rr(0.95, 1.05));
          addTaken(p.x, p.z, rad);
          nGround++;
        }
        // 側溝：壁ぎわの地面に、通りにそって（長い方を通りの向きに）
        if (ra() < 0.35 * sc2) {
          const a = sl.s + rr(1, Math.max(1.1, sl.w - 1));
          const p = at(a, 0.3);
          if (freeGround(p.x, p.z, true) && !isTaken(p.x, p.z, 0.6)) { put('AL12_Gutter', p.x, groundY(p.x, p.z) + 0.005, p.z, yaw + Math.PI / 2, 1); addTaken(p.x, p.z, 0.7); nGround++; }
        }
      }
      // 丸いマンホール：道のまん中に、通り1本に0〜1枚
      if (f.across >= 2.4 && ra() < 0.35 && f.len > 6) {
        const p = at(rr(-f.len / 3, f.len / 3), Math.min(f.across / 2, 3.5));
        if (freeGround(p.x, p.z) && !isTaken(p.x, p.z, 0.4)) { put('AL13_Manhole', p.x, groundY(p.x, p.z) + 0.005, p.z, ra() * Math.PI * 2, 1); addTaken(p.x, p.z, 0.4); nGround++; }
      }
    }
    console.info(`[streetscape] 路地裏の小物：壁 ${nWall}・足もと ${nGround}`);
  }

  // ---------- 電柱と電線：歩道のふちに、通りにそって一定の間かくで1列に。となりの電柱どうしを電線でつなぐ ----------
  //  ・電柱どうしは POLE_GAP m 以上はなす（向かいの歩道にも立てない → 片側にだけ並ぶ）
  //  ・腕木（横の棒）は道を横切る向きに。電線は通りにそって、腕木の碍子どうし・柱の下の通信線をつなぐ
  //  ・とても広い道（向かいまで 24m 以上）は、電柱ではなく街灯と信号だけ
  {
    const POLE_GAP = 20;
    const GRID = 10;
    const grid = new Map();
    const keyOf = (x, z) => `${Math.floor(x / GRID)},${Math.floor(z / GRID)}`;
    const near = (x, z, d) => {
      const gi = Math.floor(x / GRID);
      const gj = Math.floor(z / GRID);
      const R = Math.ceil(d / GRID);
      for (let i = gi - R; i <= gi + R; i++) {
        for (let j = gj - R; j <= gj + R; j++) {
          for (const o of grid.get(`${i},${j}`) || []) if (Math.hypot(o.x - x, o.z - z) < d) return o;
        }
      }
      return null;
    };
    const addTo = (o) => {
      const k = keyOf(o.x, o.z);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(o);
    };
    // 街灯・信号のすぐそばには立てない
    const others = [];
    for (const n of ['T02_Street_Lamp', 'YP01_streetlight', 'T03_Road_Traffic_Signal', 'T04_Pedestrian_Signal']) {
      for (const M of placements.get(n) || []) others.push({ x: M.elements[12], z: M.elements[14] });
    }
    const otherGrid = new Map();
    for (const o of others) {
      const k = keyOf(o.x, o.z);
      if (!otherGrid.has(k)) otherGrid.set(k, []);
      otherGrid.get(k).push(o);
    }
    const nearOther = (x, z, d) => {
      const gi = Math.floor(x / GRID);
      const gj = Math.floor(z / GRID);
      for (let i = gi - 1; i <= gi + 1; i++) for (let j = gj - 1; j <= gj + 1; j++) for (const o of otherGrid.get(`${i},${j}`) || []) if (Math.hypot(o.x - x, o.z - z) < d) return true;
      return false;
    };
    const poles = [];
    for (const f of TOWN.FRONTAGES) {
      if (!(f.across >= 6 && f.across < 24) || f.len < 3) continue;
      const curb = Math.min(f.across / 2 - 0.5, 2.8);
      const tx = -f.nz;
      const tz = f.nx;
      for (let s = 1; s <= f.len - 1; s += 2.5) {
        const x = f.x + tx * s + f.nx * curb;
        const z = f.z + tz * s + f.nz * curb;
        if (near(x, z, POLE_GAP) || nearOther(x, z, 2.5) || !freeGround(x, z)) continue;
        const o = { x, z, tx, tz, nx: f.nx, nz: f.nz, y: groundY(x, z) };
        addTo(o);
        poles.push(o);
      }
    }
    for (const o of poles) put('T01_Utility_Pole', o.x, o.y, o.z, Math.atan2(o.nx, o.nz) + Math.PI / 2, 1);
    // 電線：電柱ごとに、通りの前とうしろの、いちばん近い電柱へ（同じ通りにそっているものだけ）
    const segs = [];
    const done = new Set();
    let spans = 0;
    const sag = (ax, ay, az, bx, by, bz, k) => {
      const n = 8;
      let px = ax;
      let py = ay;
      let pz = az;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t - Math.sin(t * Math.PI) * k;
        const z = az + (bz - az) * t;
        segs.push(px, py, pz, x, y, z);
        px = x;
        py = y;
        pz = z;
      }
    };
    poles.forEach((a, ia) => {
      for (const dir of [1, -1]) {
        let best = null;
        let bd = 1e9;
        poles.forEach((b, ib) => {
          if (ib === ia) return;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > POLE_GAP * 1.9 || d >= bd) return;
          const along = (dx * a.tx + dz * a.tz) * dir;
          if (along < d * 0.94) return; // 通りにそっていない（角をまがる・向かいの通り）はつながない
          best = ib;
          bd = d;
        });
        if (best == null) continue;
        const key = ia < best ? `${ia}-${best}` : `${best}-${ia}`;
        if (done.has(key)) continue;
        const b = poles[best];
        // とちゅうに建物があればつながない
        let blocked = false;
        for (let t = 0.2; t < 0.9; t += 0.2) if (TOWN.heightAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > 0) blocked = true;
        if (blocked) continue;
        done.add(key);
        spans++;
        // 腕木の向き（道を横切る向き）。となりの電柱と向きがそろうように、法線の向きを合わせる
        const flip = a.nx * b.nx + a.nz * b.nz < 0 ? -1 : 1;
        const k = 0.35 + bd * 0.012;
        for (const w of [-0.78, 0.78]) sag(a.x + a.nx * w, a.y + 5.58, a.z + a.nz * w, b.x + b.nx * w * flip, b.y + 5.58, b.z + b.nz * w * flip, k);
        sag(a.x, a.y + 4.1, a.z, b.x, b.y + 4.1, b.z, k * 1.4); // 柱の下のほうの通信線（少し太くたるむ）
      }
    });
    if (segs.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#141820' }));
      lines.name = 'power-lines';
      group.add(lines);
    }
    console.info(`[streetscape] 電柱 ${poles.length} 本、電線 ${spans} 区間`);
  }

  // ---------- 店からもれる暖かい光：店先の地面に、だいだい色の光だまり ----------
  {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 64;
    const g2 = c.getContext('2d');
    const grd = g2.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = grd;
    g2.fillRect(0, 0, 16, 64);
    const tex = new THREE.CanvasTexture(c);
    const pos = [];
    const uv = [];
    const col = [];
    const idx = [];
    const warm = ['#ffb35c', '#ffc77a', '#ff9e58', '#ffd890'].map((h) => new THREE.Color(h));
    const quad = (cx, cz, tx, tz, nx, nz, w, d, colr, y0) => {
      const o = pos.length / 3;
      for (const [a, b] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]) {
        const x = cx + tx * a * w + nx * b * d;
        const z = cz + tz * a * w + nz * b * d;
        pos.push(x, (y0 ?? TOWN.seabedY(x, z)) + 0.06, z);
        uv.push(a + 0.5, b);
        col.push(colr.r, colr.g, colr.b);
      }
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    };
    for (const f of TOWN.FRONTAGES) {
      if (!f.slots) continue;
      const tx = -f.nz;
      const tz = f.nx;
      for (const sl of f.slots) {
        if (!(sl.name[0] === 'N' || sl.name[0] === 'B') || r() > (sl.name[0] === 'N' ? 0.95 : 0.6)) continue;
        const mid = sl.s + sl.w / 2;
        const x = f.x + tx * mid + f.nx * 0.05;
        const z = f.z + tz * mid + f.nz * 0.05;
        if (sceneCovers(x, z)) continue;
        quad(x, z, tx, tz, f.nx, f.nz, sl.w * 0.85, Math.min(3.2, f.across * 0.45), pick(warm).clone().multiplyScalar(sl.name[0] === 'N' ? 0.55 : 0.38));
      }
    }
    // 入れるお店の入口は、ひとまわり大きく
    for (const F of FACILITIES) {
      if (!F.entry) continue;
      const e = F.entry;
      quad(e.x - e.nx * 0.3, e.z - e.nz * 0.3, -e.nz, e.nx, e.nx, e.nz, e.upright ? 5 : e.size * 2.4, 5, warm[0].clone().multiplyScalar(0.7), null);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const spill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
    spill.renderOrder = 2;
    spill.name = 'warm-spill';
    group.add(spill);
  }

  // ---------- 海の生態系：海の生き物が、深夜の夜海不夜城に住みついている ----------
  // 群生している場所（colonyAt が高い所）にだけ、エリアの種類・色で集まって育つ。何もない場所も残す。
  // 通り道・お店の入口・中央広場はふさがない
  const B = TOWN.BOUNDS;
  const reefSpots = []; // 海底の群生地（sealife.js が小魚・エビを集める）
  const ecoOf = (x, z) => ECO[genreOfArea(TOWN.areaAt(x, z)?.id).id] || ECO.odori;
  const tintOf = (E) => new THREE.Color(pick(E.tint)).lerp(new THREE.Color('#ffffff'), 0.25);
  const nearEntry = (x, z, R = 5.5) => FACILITIES.some((F) => F.entry && Math.hypot(F.entry.x - x, F.entry.z - z) < R);
  const okEco = (x, z, wallOk) => freeGround(x, z, wallOk) && !nearEntry(x, z);
  // 1つ植える：光れるものは、エリアの割合で光る（生物発光）。色はエリアの色
  const grow = (name, x, y, z, yaw, k, E) => {
    const glow = CAN_GLOW.test(name) && r() < E.glowP;
    put(glow ? `${name}#g` : name, x, y, z, yaw, k, k, k, glow ? new THREE.Color(pick(E.glow)) : tintOf(E));
  };
  let ecoCount = 0;
  const ecoMax = mobile ? 2600 : 9000;
  // (1) 壁ぎわ：ビルの足もとに、海藻・イソギンチャク・貝・サンゴのかたまり
  for (const f of TOWN.FRONTAGES) {
    if (!f.slots) continue;
    const tx = -f.nz;
    const tz = f.nx;
    for (const sl of f.slots) {
      const mx = f.x + tx * (sl.s + sl.w / 2);
      const mz = f.z + tz * (sl.s + sl.w / 2);
      const E = ecoOf(mx, mz);
      const c = colonyAt(mx, mz) * E.density;
      let n = c > 0.55 ? 1 + Math.round((c - 0.55) * 16 * scale) : r() < 0.06 ? 1 : 0;
      for (let k = 0; k < n && ecoCount < ecoMax; k++) {
        const along = sl.s + rand(0.2, Math.max(0.3, sl.w - 0.2));
        const out = rand(0.12, 0.85) * (k % 3 === 0 ? 1.4 : 1);
        const x = f.x + tx * along + f.nx * out;
        const z = f.z + tz * along + f.nz * out;
        if (!okEco(x, z, true)) continue;
        grow(pick(E.base), x, groundY(x, z), z, r() * Math.PI * 2, rand(0.6, 1.3), E);
        ecoCount++;
      }
      // (2) 壁のサンゴ：群生地のビルの壁面に、はりつくサンゴ（2.5m より上。看板の少ない高さ）
      if (c > 0.62 && r() < 0.3 && sl.h > 5) {
        const along = sl.s + rand(0.6, Math.max(0.7, sl.w - 0.6));
        const y = rand(2.6, Math.min(sl.h - 1.2, 11));
        const gl = r() < E.glowP;
        put(gl ? 'S13_Wall_Coral_Cluster#g' : 'S13_Wall_Coral_Cluster', f.x + tx * along + f.nx * 0.05, y, f.z + tz * along + f.nz * 0.05, Math.atan2(f.nx, f.nz), rand(0.7, 1.2), rand(0.7, 1.2), 1, gl ? new THREE.Color(pick(E.glow)) : tintOf(E));
        ecoCount++;
      }
      // (3) 屋上のサンゴ畑：群生地の低いビルの屋上（V・海の建築以外）
      if (c > 0.6 && sl.h < 26 && (sl.name[0] === 'B' || sl.name[0] === 'N') && r() < 0.32) {
        const m = 2 + Math.floor(r() * 5);
        for (let k = 0; k < m; k++) {
          const along = sl.s + rand(0.6, Math.max(0.7, sl.w - 0.6));
          const dep = rand(0.8, Math.max(0.9, sl.d - 0.8));
          grow(pick(E.reef), f.x + tx * along - f.nx * dep, sl.h, f.z + tz * along - f.nz * dep, r() * Math.PI * 2, rand(0.7, 1.4), E);
          ecoCount++;
        }
      }
    }
  }
  // (4) ビルとビルの間（裏のかたまりの平らな屋上）：群生地なら、サンゴと海藻の畑
  for (const R of backRects) {
    if (R.tower) continue; // 高層ビルの立つ屋上は畑にしない
    const x0 = TOWN.GRID.x0 + R.i0;
    const x1 = TOWN.GRID.x0 + R.i1 + 1;
    const z0 = TOWN.GRID.z0 + R.j0;
    const z1 = TOWN.GRID.z0 + R.j1 + 1;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const E = ecoOf(cx, cz);
    const c = colonyAt(cx, cz) * E.density;
    if (c < 0.58 || ecoCount >= ecoMax) continue;
    const area = (x1 - x0) * (z1 - z0);
    const m = Math.min(14, Math.round(area * (c - 0.5) * 0.25 * scale));
    for (let k = 0; k < m; k++) grow(pick(r() < 0.6 ? E.reef : E.base), rand(x0 + 0.4, x1 - 0.4), R.h, rand(z0 + 0.4, z1 - 0.4), r() * Math.PI * 2, rand(0.7, 1.5), E);
    ecoCount += m;
  }
  // (5) 電柱と室外機：群生地では、電柱にイソギンチャクがつき、根もとに海藻。室外機の上に貝やイソギンチャク
  for (const [pname, yOn, kk] of [['T01_Utility_Pole', null, 1], ['L15_Outdoor_AC', 0.62, 0.55], ['P20_AC_Unit', 0.45, 0.5]]) {
    for (const M of placements.get(pname) || []) {
      const px = M.elements[12];
      const pz = M.elements[14];
      const E = ecoOf(px, pz);
      const c = colonyAt(px, pz) * E.density;
      if (c < 0.5 || r() > 0.6) continue;
      if (yOn == null) {
        const a = r() * Math.PI * 2;
        grow(r() < 0.5 ? 'S11_Anemone' : 'S16_Glowing_Anemone', px + Math.cos(a) * 0.22, rand(2.0, 3.6), pz + Math.sin(a) * 0.22, a, rand(0.45, 0.7), E);
        if (okEco(px + 0.3, pz + 0.3, true)) grow(pick(E.base), px + 0.3, groundY(px, pz), pz + 0.3, r() * 6, rand(0.6, 1.0), E);
      } else {
        grow(r() < 0.5 ? 'S17_Scallop_Shell' : 'S11_Anemone', px, M.elements[13] + yOn, pz, r() * 6, kk, E);
      }
      ecoCount++;
    }
  }
  // (6) ひらけた海底：群生地にはサンゴ礁・ケルプの森（3〜9個のかたまり）、そうでない所は何も置かない
  for (let x = B.xMin; x < B.xMax; x += 7) {
    for (let z = B.zMin; z < B.zMax; z += 7) {
      if (ecoCount >= ecoMax) break;
      const jx = x + rand(-2.5, 2.5);
      const jz = z + rand(-2.5, 2.5);
      const E = ecoOf(jx, jz);
      const hillY = TOWN.seabedY(jx, jz);
      const onHill = hillY > 2.5; // 空き地の丘：大きな岩と、背の高いケルプの森と、光るイソギンチャク
      const c = colonyAt(jx, jz) * E.density + (onHill ? 0.22 : 0);
      if (c < 0.72 || TOWN.distAt(jx, jz) < 3.5 || !okEco(jx, jz) || nearEntry(jx, jz, 9)) continue; // ひらけた海底は、岩場のサンゴ礁（下）が中心
      if (onHill) {
        const nb = 1 + Math.floor(r() * 3);
        for (let m = 0; m < nb; m++) {
          const px = jx + rand(-3, 3);
          const pz = jz + rand(-3, 3);
          put('S12_Rock_Cluster', px, TOWN.seabedY(px, pz) - 0.4, pz, r() * Math.PI * 2, rand(2.2, 4.2), rand(2.5, 5), rand(2.2, 4.2), new THREE.Color(pick(['#8fa4b0', '#a8b8b8', '#7f98a8'])));
        }
        const nk = 2 + Math.floor(r() * 4);
        for (let m = 0; m < nk; m++) {
          const px = jx + rand(-3.5, 3.5);
          const pz = jz + rand(-3.5, 3.5);
          const k = rand(1.6, 3.2);
          put(r() < 0.5 ? 'S20_Long_Seaweed_Cluster' : 'S14_Kelp_Covered_Pole', px, TOWN.seabedY(px, pz), pz, r() * 6, k, k * rand(1.1, 1.6), k, new THREE.Color(pick(['#8fd0a0', '#a8e0a0', '#7fc8b0'])));
        }
        ecoCount += nb + nk;
      }
      const n = 3 + Math.floor((c - 0.6) * 18 + r() * 3);
      reefSpots.push({ x: jx, z: jz, y: groundY(jx, jz), r: 3, genre: genreOfArea(TOWN.areaAt(jx, jz)?.id).id });
      for (let m = 0; m < n; m++) {
        const px = jx + rand(-2.6, 2.6);
        const pz = jz + rand(-2.6, 2.6);
        if (okEco(px, pz)) grow(pick(E.reef), px, groundY(px, pz), pz, r() * Math.PI * 2, rand(0.8, 1.9), E);
      }
      ecoCount += n;
    }
  }
  // 壁ぎわの群生地も、小魚・エビの集まる場所に
  for (const f of TOWN.FRONTAGES) {
    if (!f.slots?.length || f.across < 4) continue;
    if (colonyAt(f.x, f.z) * ecoOf(f.x, f.z).density < 0.68 || r() > 0.35) continue;
    const x = f.x + f.nx * 1.2;
    const z = f.z + f.nz * 1.2;
    reefSpots.push({ x, z, y: groundY(x, z), r: 1.8, genre: genreOfArea(TOWN.areaAt(x, z)?.id).id });
  }
  // (7) 海底の砂だまり：小石と貝殻（砂が盛り上がった所に、ぱらぱらと）
  for (let k = 0; k < (mobile ? 700 : 1600); k++) {
    const x = rand(B.xMin, B.xMax);
    const z = rand(B.zMin, B.zMax);
    const sy = TOWN.seabedY(x, z);
    if (sy < 0.18 || !freeGround(x, z, true) || nearEntry(x, z, 4)) continue;
    const n = 2 + Math.floor(r() * 4);
    for (let m = 0; m < n; m++) {
      const px = x + rand(-1.2, 1.2);
      const pz = z + rand(-1.2, 1.2);
      const pebble = r() < 0.6;
      put(pebble ? 'S12_Rock_Cluster' : r() < 0.5 ? 'S17_Scallop_Shell' : 'S18_Spiral_Seashell', px, TOWN.seabedY(px, pz) - 0.03, pz, r() * Math.PI * 2, pebble ? rand(0.18, 0.35) : rand(0.4, 0.75), pebble ? rand(0.15, 0.3) : rand(0.4, 0.75), pebble ? rand(0.18, 0.35) : rand(0.4, 0.75), new THREE.Color(pebble ? '#b8b0a0' : '#f0e0d0'));
    }
  }
  console.info(`[streetscape] 生態系 ${ecoCount} 個、群生地 ${reefSpots.length} か所`);

  // =============================================================
  //  夜海不夜城の道路と海底（Yakai_Road_Seabed）：砂地・岩場とサンゴ礁・路面の細部
  // =============================================================
  // 海流で運ばれた砂の吹きだまり：海流の向き（東北東）にのびた、ゆるい模様の値が高い所に砂がたまる（四角く並べない）
  const CUR = { x: 0.82, z: 0.57 };
  const sandField = (x, z) => {
    const u = x * CUR.x + z * CUR.z;
    const v = -x * CUR.z + z * CUR.x;
    const a = Math.sin(u * 0.016 + Math.sin(v * 0.05) * 1.9) * 0.5 + 0.5;
    const b = Math.sin(v * 0.043 + u * 0.009 + 1.7) * 0.5 + 0.5;
    const c = Math.sin(x * 0.21 + z * 0.17) * 0.5 + 0.5;
    return a * 0.55 + b * 0.35 + c * 0.1;
  };
  const SK = mobile ? 0.55 : 1; // スマホは少なめ
  const flatAt = (x, z, r) => Math.max(TOWN.seabedY(x, z), TOWN.seabedY(x + r, z), TOWN.seabedY(x - r, z), TOWN.seabedY(x, z + r), TOWN.seabedY(x, z - r)) < 0.12;
  let decalK = 0;
  const decalY = (x, z) => groundY(x, z) + 0.012 + (decalK++ % 5) * 0.003; // 重なる砂どうしがちらつかないよう、少しずつずらす
  let nSand = 0;
  // (1) 壁ぎわの吹きだまり（S04：壁の側が砂、道のほうへだんだん消える）と、交差点の角（S05）
  for (const f of TOWN.FRONTAGES) {
    if (!f.slots || !f.slots.length) continue;
    const tx = -f.nz;
    const tz = f.nx;
    const yawIn = Math.atan2(-f.nx, -f.nz); // 部品の +z（砂の側）を壁へ
    for (let a = -f.len / 2 + 2; a < f.len / 2 - 2; a += rand(4, 7)) {
      const wx = f.x + tx * a;
      const wz = f.z + tz * a;
      const sf = sandField(wx, wz);
      // 海流を受ける側の壁（流れに向いた壁）ほどたまりやすい
      const lee = 0.08 * (-(f.nx * CUR.x + f.nz * CUR.z));
      if (sf + lee < 0.56 || r() > SK) continue;
      const wd = rand(5, 9.5);
      const dp = Math.min(rand(2.4, 4.6), f.across * 0.45);
      const cx = wx + f.nx * (dp * 0.38);
      const cz = wz + f.nz * (dp * 0.38);
      if (!freeGround(cx, cz, true) || nearEntry(cx, cz, 3.5) || !flatAt(cx, cz, 2)) continue;
      put('YS04_sand_fade_edge', cx, decalY(cx, cz), cz, yawIn, wd / 12, 1, dp / 12);
      nSand++;
    }
    for (const e of [-1, 1]) {
      const cx0 = f.x + tx * e * (f.len / 2);
      const cz0 = f.z + tz * e * (f.len / 2);
      if (f.across < 5 || TOWN.heightAt(cx0 + tx * e * 3 - f.nx, cz0 + tz * e * 3 - f.nz) > 0) continue; // 交差点の角だけ
      if (sandField(cx0, cz0) < 0.5 || r() > 0.55 * SK) continue;
      const sz = rand(6, 10);
      const cx = cx0 + tx * e * (sz * 0.35) + f.nx * (sz * 0.35);
      const cz = cz0 + tz * e * (sz * 0.35) + f.nz * (sz * 0.35);
      if (!freeGround(cx, cz, true) || nearEntry(cx, cz, 4) || !flatAt(cx, cz, 2)) continue;
      put('YS05_sand_fade_corner', cx, decalY(cx, cz), cz, yawIn, (e * sz) / 12, 1, sz / 12);
      nSand++;
    }
  }
  // (2) 砂の島（S06）：路地・広場・建物のすき間・道のまん中にも。砂が深い所は、砂山（S01）で道が少し埋もれる
  for (let k = 0; k < (mobile ? 500 : 1100); k++) {
    const x = rand(B.xMin, B.xMax);
    const z = rand(B.zMin, B.zMax);
    const sf = sandField(x, z);
    if (sf < 0.6) continue;
    const dw = TOWN.distAt(x, z);
    if (dw < 0.8 || !freeGround(x, z, true) || nearEntry(x, z, 4.5) || !flatAt(x, z, 1.5)) continue;
    if (TOWN.HUB.ready && Math.hypot(x - TOWN.HUB.x, z - TOWN.HUB.z) < TOWN.HUB.r + 3) continue;
    const sc = rand(0.24, 0.55) * (sf > 0.75 ? 1.25 : 1);
    put('YS06_sand_fade_island', x, decalY(x, z), z, r() * Math.PI * 2, sc * rand(0.8, 1.2), 1, sc);
    nSand++;
    if (sf > 0.78 && dw > 3.5 && r() < 0.35) {
      // 道に砂がつもって、アスファルトが少し埋もれている（低い砂山）
      const k2 = rand(0.22, 0.38);
      put('YS01_sand', x, -0.5 * 0.5 + 0.14, z, r() * Math.PI * 2, k2, 0.5, k2);
    }
  }
  // (3) 岩場とサンゴ礁：岩を中心に、まわりにサンゴ（種類・大きさ・向き・密度をばらばらに）。少し地面に埋める。
  //     建物の根元・壁ぎわ・ひらけた海底・街の外まわり。群生地（colonyAt）と、何もない所を作る
  const ROCKS_S = ['YK01_boulder_field', 'YS02_rocks', 'YK03_basalt_columns'];
  const ROCKS_L = ['YK02_layered_ledge', 'YK03_basalt_columns', 'YK04_rock_arch', 'YS02_rocks', 'YK01_boulder_field'];
  // ノウサンゴ（YC05）は形が細かいので少なめに（重くならないように）
  const CORALS = ['YC01_staghorn', 'YC02_table_coral', 'YC03_sea_fan', 'YC04_tube_sponges', 'YS03_coral_reef', 'YC01_staghorn', 'YC03_sea_fan', 'YC02_table_coral', 'YC04_tube_sponges', 'YC05_brain_coral'];
  const rockTint = ['#9aa8b0', '#8a9aa2', '#a8aca0', '#7f9098'];
  const lowest = (x, z, rad) => Math.min(TOWN.seabedY(x, z), TOWN.seabedY(x + rad, z), TOWN.seabedY(x - rad, z), TOWN.seabedY(x, z + rad), TOWN.seabedY(x, z - rad));
  // 置いてよいか：建物・ほかの岩と重ならない、入口・広場・中央広場をふさがない
  const reefOk = (x, z, rad, wall = false) => {
    if (!freeGround(x, z, wall) || nearEntry(x, z, 6) || TOWN.isInPlaza(x, z)) return false;
    if (TOWN.distAt(x, z) < rad * (wall ? 0.55 : 0.9)) return false;
    return !hits(boxOf(x, z, 1, 0, rad * 1.6, rad * 1.6), 0.05);
  };
  let nRock = 0;
  let nCoral = 0;
  const coralAround = (cx, cz, R, n, E, kMin, kMax, wallN = null) => {
    for (let m = 0; m < n; m++) {
      const a = r() * Math.PI * 2;
      const d = R * (0.55 + r() * 0.7);
      let x = cx + Math.cos(a) * d;
      let z = cz + Math.sin(a) * d;
      if (wallN && (x - cx) * wallN.x + (z - cz) * wallN.z < 0) {
        // 壁の側には置かない（建物にめりこまない）
        x = cx + (x - cx) - wallN.x * 2 * ((x - cx) * wallN.x + (z - cz) * wallN.z);
        z = cz + (z - cz) - wallN.z * 2 * ((x - cx) * wallN.x + (z - cz) * wallN.z);
      }
      const name = pick(CORALS);
      const k = rand(kMin, kMax);
      const rad = (info[name].w * k) / 2;
      if (!freeGround(x, z, true) || nearEntry(x, z, 5.5) || TOWN.distAt(x, z) < rad * 0.6) continue;
      grow(name, x, lowest(x, z, rad) - info[name].h * k * rand(0.05, 0.18), z, r() * Math.PI * 2, k, E);
      nCoral++;
    }
  };
  // (3a) 建物の根元・壁ぎわ：小さな岩と、2〜5このサンゴ
  for (const f of TOWN.FRONTAGES) {
    if (!f.slots || !f.slots.length || f.across < 4) continue;
    const tx = -f.nz;
    const tz = f.nx;
    for (const sl of f.slots) {
      const mx = f.x + tx * (sl.s + sl.w / 2);
      const mz = f.z + tz * (sl.s + sl.w / 2);
      const E = ecoOf(mx, mz);
      const c = colonyAt(mx, mz) * E.density;
      if (c < 0.6 || r() > 0.45 * SK) continue;
      const name = pick(ROCKS_S);
      const k = rand(0.28, 0.48);
      const dep = info[name].d * k;
      const along = sl.s + rand(0.8, Math.max(0.9, sl.w - 0.8));
      const x = f.x + tx * along + f.nx * (dep / 2 + 0.12);
      const z = f.z + tz * along + f.nz * (dep / 2 + 0.12);
      if (!reefOk(x, z, (info[name].w * k) / 2, true)) continue;
      put(name, x, lowest(x, z, 0.8) - info[name].h * k * 0.22, z, Math.atan2(f.nx, f.nz) + rand(-0.4, 0.4), k, k * rand(0.8, 1.2), k, new THREE.Color(pick(rockTint)));
      occupy(boxOf(x, z, tx, tz, info[name].w * k, dep));
      nRock++;
      coralAround(x, z, 1.4, 1 + Math.floor((c - 0.6) * 8 + r() * 2), E, 0.18, 0.42, { x: f.nx, z: f.nz });
    }
  }
  // (3b) ひらけた海底・丘・街の外まわり：大きな岩（岩棚・柱状の岩・アーチ）と、サンゴ礁
  const bigReef = (x, z, E, size) => {
    const name = pick(ROCKS_L);
    const k = size * rand(0.8, 1.2);
    const rad = (Math.max(info[name].w, info[name].d) * k) / 2;
    if (!reefOk(x, z, rad)) return false;
    const yaw = r() * Math.PI * 2;
    put(name, x, lowest(x, z, rad) - info[name].h * k * rand(0.12, 0.28), z, yaw, k, k * rand(0.85, 1.25), k, new THREE.Color(pick(rockTint)));
    occupy(boxOf(x, z, Math.cos(yaw), -Math.sin(yaw), info[name].w * k, info[name].d * k));
    nRock++;
    // そばに小さな岩をいくつか（大小を組みあわせて）
    for (let m = 0; m < 1 + Math.floor(r() * 3); m++) {
      const a = r() * Math.PI * 2;
      const px = x + Math.cos(a) * rad * rand(1.0, 1.6);
      const pz = z + Math.sin(a) * rad * rand(1.0, 1.6);
      const n2 = pick(ROCKS_S);
      const k2 = k * rand(0.25, 0.5);
      if (!reefOk(px, pz, (info[n2].w * k2) / 2)) continue;
      put(n2, px, lowest(px, pz, 1) - info[n2].h * k2 * 0.3, pz, r() * 6, k2, k2, k2, new THREE.Color(pick(rockTint)));
      nRock++;
    }
    coralAround(x, z, rad + 1.2, (mobile ? 2 : 3) + Math.floor(r() * 5), E, 0.35, 0.95);
    return true;
  };
  for (let x = B.xMin; x < B.xMax; x += 11) {
    for (let z = B.zMin; z < B.zMax; z += 11) {
      const jx = x + rand(-4, 4);
      const jz = z + rand(-4, 4);
      const d = TOWN.distAt(jx, jz);
      if (d < 7) continue;
      const E = ecoOf(jx, jz);
      const c = colonyAt(jx, jz) * E.density + (TOWN.seabedY(jx, jz) > 2.5 ? 0.18 : 0);
      if (c < 0.62 || r() > SK) continue;
      if (bigReef(jx, jz, E, d > 16 ? rand(1.1, 1.8) : rand(0.6, 1.0))) reefSpots.push({ x: jx, z: jz, y: groundY(jx, jz), r: 3.5, genre: genreOfArea(TOWN.areaAt(jx, jz)?.id).id });
    }
  }
  // 街の外まわり：地図のふちにそって、岩場の帯（すき間をあけて）
  for (let a = 0; a < 1; a += mobile ? 0.012 : 0.007) {
    const per = 2 * (B.xMax - B.xMin + B.zMax - B.zMin);
    let q = a * per;
    let x;
    let z;
    const W2 = B.xMax - B.xMin;
    const D2 = B.zMax - B.zMin;
    if (q < W2) [x, z] = [B.xMin + q, B.zMin + 6];
    else if ((q -= W2) < D2) [x, z] = [B.xMax - 6, B.zMin + q];
    else if ((q -= D2) < W2) [x, z] = [B.xMax - q, B.zMax - 6];
    else [x, z] = [B.xMin + 6, B.zMax - (q - W2)];
    if (colonyAt(x, z) < 0.45) continue;
    bigReef(x + rand(-4, 4), z + rand(-4, 4), ecoOf(x, z), rand(1.2, 2.2));
  }
  // (4) 路面の細部：マンホール・ひび・補修のあと（広い道のまん中に、道の向きにそろえて）。広場には石だたみの広場の板
  let nDetail = 0;
  for (const f of TOWN.FRONTAGES) {
    if (!f.slots || f.across < 9 || f.len < 14 || !(f.nx > 0.1 || (Math.abs(f.nx) <= 0.1 && f.nz > 0))) continue;
    const tx = -f.nz;
    const tz = f.nx;
    for (let a = -f.len / 2 + 6; a < f.len / 2 - 6; a += rand(18, 30)) {
      if (r() > SK) continue;
      const x = f.x + tx * a + f.nx * (f.across / 2);
      const z = f.z + tz * a + f.nz * (f.across / 2);
      if (!freeGround(x, z) || !flatAt(x, z, 3)) continue;
      const k = Math.min(1, (f.across - 5) / 7.2);
      put(r() < 0.5 ? 'YR01_straight_street_details' : 'YR05_alley_street_details', x, 0.008, z, Math.atan2(tx, tz) + (r() < 0.5 ? Math.PI : 0), k, 1, 1);
      nDetail++;
    }
  }
  for (const P of TOWN.PLAZAS) {
    // 広場：石だたみの広場の板（一段高い広場の板と同じ高さに）
    put('YR06_plaza', P.x, 0.25 - 0.384 * 0.4 + 0.004, P.z, 0, P.size / 12, 0.4, P.size / 12);
  }
  console.info(`[streetscape] 砂地 ${nSand}、岩 ${nRock}、サンゴ ${nCoral}、路面の細部 ${nDetail}`);

  // ---------- 大きなゲート：一番街の入口（ENTRANCE）。路地の入口のゲート（T18）は看板がいらないので置かない ----------
  // 2026-12-18 ユーザー「入り口の看板取って（夜海不夜城って書いてあるやつ）」→ 一番街の入口のゲート（T17）も置かない
  if (false) {
    const { x, z } = TOWN.ENTRANCE;
    let wl = 1;
    while (wl < 20 && !TOWN.heightAt(x - wl, z)) wl += 0.5;
    let wr = 1;
    while (wr < 20 && !TOWN.heightAt(x + wr, z)) wr += 0.5;
    const w = wl + wr - 1.2;
    put('T17_Main_Gate', x + (wr - wl) / 2, 0, z, 0, w / info.T17_Main_Gate.w, 1.5, 1.5);
  }

  // ---------- 部品ごとに、まとめて描く ----------
  const selfLight = (name) => ('BVN'.includes(name[0]) ? 0.3 : name[0] === 'O' ? 0.36 : 0.4); // 背景のビルは少し暗く（入れるお店が目立つように）
  // 高いビルの窓・ネオンは、壁一面で光りすぎないようひかえめに。ネオン街の店・海の建築も光る面が多いので少しひかえめ
  // 店の窓・看板は暖かく光る（ネオン街の店はとくに）。高いビルの窓はひかえめに
  const glowOf = (name) => ({ B: 0.78, V: 0.48, N: 0.9, O: 0.7 })[name[0]] ?? 0.85;
  let draws = 0;
  // 遠くの部品は描かない：霧で見えなくなる距離（ビル）・小物はもっと手前で。高いタワー（V）と海の建築は、遠くからも見えるので残す
  const FAR_BUILD = mobile ? 150 : 190; // 霧（0.011）でほぼ見えなくなる距離
  const FAR_PROP = mobile ? 60 : 85;
  const C_BUILD = /^C(0[2379]|13)/; // 交差点の建物（C01 全面LEDは目印なので遠くからも）
  const farOf = (name) => (name[0] === 'V' || name[0] === 'O' || name.startsWith('C01') ? Infinity : name[0] === 'B' || name[0] === 'N' || name[0] === 'D' || name[0] === 'R' || C_BUILD.test(name) ? FAR_BUILD : FAR_PROP);
  const culled = []; // { far, pos: Float32Array(x,y,z…), mats: Float32Array(16×n), meshes: InstancedMesh[] }
  for (const [name, list] of placements) {
    const base = name.split('#')[0];
    const bio = name.endsWith('#g');
    const sway = SWAYS.test(base);
    const node = nodeOf(base);
    if (!node) continue;
    const far = farOf(name);
    const cl = colors.get(name) || [];
    const tinted = cl.some((c) => c);
    const entry = Number.isFinite(far) ? { far, pos: new Float32Array(list.length * 3), mats: new Float32Array(list.length * 16), cols: tinted ? new Float32Array(list.length * 3) : null, meshes: [] } : null;
    if (entry) {
      list.forEach((mm, i) => {
        mm.toArray(entry.mats, i * 16);
        entry.pos[i * 3] = mm.elements[12];
        entry.pos[i * 3 + 1] = mm.elements[13];
        entry.pos[i * 3 + 2] = mm.elements[14];
        if (entry.cols) (cl[i] || WHITE).toArray(entry.cols, i * 3);
      });
      culled.push(entry);
    }
    node.updateMatrixWorld(true);
    const meshes = [];
    node.traverse((o) => o.isMesh && meshes.push(o));
    if (SAND_DECALS.has(base)) {
      // 砂地（だんだん消える砂）：細かい形は使わず、同じ貼り方の板1枚に（軽く）。透明な部分で地面になじむ
      const src = meshes[0];
      const im = new THREE.InstancedMesh(decalGeometry(src.geometry), sandDecalMaterial(src.material), list.length);
      im.name = name;
      im.renderOrder = 1;
      list.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.computeBoundingSphere();
      if (entry) entry.meshes.push(im);
      group.add(im);
      draws++;
      continue;
    }
    for (const mesh of meshes) {
      // 部品の中の位置（ノードの中で動かしてある分）は、形に焼きこむ
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().copy(node.matrixWorld).invert().multiply(mesh.matrixWorld));
      const isSea = base[0] === 'S' || base[0] === 'P' && base.startsWith('P26') || /^Y[SKC]/.test(base);
      const flags = { sway, bio, caustic: 'BNVODR'.includes(base[0]) || /^Y[KS]0/.test(base) || C_BUILD.test(base), neon: isSea, paint: 'BNV'.includes(base[0]) && !name.endsWith('#w') };
      let mats;
      const ms = Array.isArray(mesh.material) ? mesh.material : null;
      if (ms && geo.groups.length && ms.every((m) => !m.map && !m.emissiveMap && !(m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0.01) && !m.transparent)) {
        // 色だけの材質がいくつもある部品（岩・サンゴ・小物）：色を頂点に焼きこんで材質1つに（描く回数を減らす。スマホでも軽く）
        const n = geo.attributes.position.count;
        const col = new Float32Array(n * 3);
        for (const gr of geo.groups) {
          const c = ms[gr.materialIndex].color || WHITE;
          for (let q = gr.start; q < gr.start + gr.count; q++) {
            const v = geo.index ? geo.index.getX(q) : q;
            col[v * 3] = c.r;
            col[v * 3 + 1] = c.g;
            col[v * 3 + 2] = c.b;
          }
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.clearGroups();
        mats = vertexColorMat(selfLight(name), glowOf(name), flags);
      } else if ((base[0] === 'D' || base[0] === 'R') && geo.attributes.color_1) {
        // 細かいネオンのビル：色は頂点に焼いてある（書き出しで 2 つめの色の層 COLOR_1 に入る。1 つめは白だけ）。
        // 本体（_body）はうっすら、光る所（_glow）はしっかり光らせる
        const src = geo.attributes.color_1; // RGBA（0〜65535）→ 頂点の色の材質は RGB の 3 つで読む
        const rgb = new Float32Array(src.count * 3);
        for (let i = 0; i < src.count; i++) {
          rgb[i * 3] = src.getX(i);
          rgb[i * 3 + 1] = src.getY(i);
          rgb[i * 3 + 2] = src.getZ(i);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        geo.deleteAttribute('color_1');
        const lit = mesh.name.endsWith('_glow');
        mats = vertexColorMat(lit ? 3.4 : 1.1, glowOf(name), { ...flags, caustic: !lit && flags.caustic });
      } else if (/^C0[12]/.test(base) && mesh.material.name === '全面のLED・文字なし波形') {
        mats = ledMaterial(ecoTime, { calm: base.startsWith('C02') }); // 全面LED：波の模様が流れる（段々のオフィスはひかえめに）
      } else {
        mats = ms ? ms.map((m) => toRetro(m, selfLight(name), glowOf(name), flags)) : toRetro(mesh.material, selfLight(name), glowOf(name), flags);
        // 交差点の建物・店：窓の灯り・ちょうちん・ネオン（テクスチャの明るくあざやかな所）を光らせる
        if (base[0] === 'C' || name.endsWith('#w')) mats = addHotGlow(cloneMat(mats), name.endsWith('#w') || /^C0[37]/.test(base) ? 1.1 : 0.7);
      }
      const im = new THREE.InstancedMesh(geo, mats, list.length);
      im.name = name;
      list.forEach((mm, i) => im.setMatrixAt(i, mm));
      if (tinted) list.forEach((mm, i) => im.setColorAt(i, cl[i] || WHITE));
      im.computeBoundingSphere();
      if (entry) entry.meshes.push(im);
      group.add(im);
      draws++;
    }
  }
  const nShops = [...placements].filter(([n]) => n[0] === 'N').reduce((a, [, l]) => a + l.length, 0);
  console.info(`[streetscape] ビル ${buildings} 棟（すき間うめ ${filled}、タワー ${skies.length} 本、ネオン街の店 ${nShops} 軒、海の建築 ${marks.map((m) => m.name.slice(0, 3)).join(' ')}）、部品 ${placements.size} 種、描画 ${draws} 回`);
  // カメラが 8m 動くたびに、近くの部品だけを並べなおす（描く数を減らす）
  const last = new THREE.Vector3(1e9, 0, 0);
  const update = (cam) => {
    if (last.distanceToSquared(cam) < 64) return;
    last.copy(cam);
    for (const e of culled) {
      const R2 = e.far * e.far;
      const n0 = e.pos.length / 3;
      let n = 0;
      const arr0 = e.meshes[0].instanceMatrix.array;
      for (let i = 0; i < n0; i++) {
        const dx = e.pos[i * 3] - cam.x;
        const dy = e.pos[i * 3 + 1] - cam.y;
        const dz = e.pos[i * 3 + 2] - cam.z;
        if (dx * dx + dy * dy + dz * dz > R2) continue;
        arr0.set(e.mats.subarray(i * 16, i * 16 + 16), n * 16);
        if (e.cols) e.meshes[0].instanceColor.array.set(e.cols.subarray(i * 3, i * 3 + 3), n * 3);
        n++;
      }
      for (const im of e.meshes) {
        if (im !== e.meshes[0]) {
          im.instanceMatrix.array.set(arr0.subarray(0, n * 16));
          if (e.cols) im.instanceColor.array.set(e.meshes[0].instanceColor.array.subarray(0, n * 3));
        }
        if (e.cols) im.instanceColor.needsUpdate = true;
        im.count = n;
        im.visible = n > 0;
        im.instanceMatrix.needsUpdate = true;
        if (n) im.computeBoundingSphere();
      }
    }
  };
  const tick = (t) => {
    ecoTime.value = t;
  };
  // 半地下の DJ クラブの足もと：地面の穴（世界の座標の中心・横の向き・半分の幅と奥行き）。少し内側にして、壁のすき間から下が見えないように
  const pits = (placements.get(CLUB) || []).map((mm) => {
    const pos = new THREE.Vector3();
    const qq = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    mm.decompose(pos, qq, sc);
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(qq);
    return { x: pos.x, z: pos.z, ux: ax.x, uz: ax.z, hw: (info[CLUB].w * sc.x) / 2 - 0.12, hd: (info[CLUB].d * sc.z) / 2 - 0.12 };
  });
  // 中に入れるビル（正面が開いた1階）：ビルの中の座標で、開けるところ・天井・屋根（模型を測った値。2026-12-16「入れるようにして」）
  //  D05 ライブハウス：側壁 x=±5.0・奥の壁 z=-4.2・床 0.13・ステージ台 0.68・1階の天井 3.55（ひさしの上 3.91）・上の階の壁 z≈3.4・屋根 12.6
  const ROOM_KITS = { D05_Live_Hall_O: { hw: 4.3, back: -3.5, front: 4.4, face: 3.4, ceil: 3.55, canopy: 3.91, top: 12.6 } };
  const rooms = [];
  for (const [name, K] of Object.entries(ROOM_KITS)) {
    for (const mm of placements.get(name) || []) {
      const pos = new THREE.Vector3();
      const qq = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      mm.decompose(pos, qq, sc);
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(qq);
      const ux = ax.x / Math.hypot(ax.x, ax.z);
      const uz = ax.z / Math.hypot(ax.x, ax.z);
      const sx = Math.abs(sc.x);
      const sz = Math.abs(sc.z);
      const sy = Math.abs(sc.y);
      rooms.push({ x: pos.x, z: pos.z, ux, uz, x0: -K.hw * sx, x1: K.hw * sx, z0: K.back * sz, z1: K.front * sz + 1.2, face: K.face * sz, front: K.front * sz, ceil: pos.y + K.ceil * sy, canopy: pos.y + K.canopy * sy, top: pos.y + K.top * sy });
    }
  }
  // くぼみの内側（壁と底）：地面の穴から下の何もない所が見えないように。内側の面だけを描く（上は開けておく）
  if (pits.length) {
    const PIT_D = 2.3;
    const parts = pits.map((p) => {
      const g = new THREE.BoxGeometry(p.hw * 2 + 0.24, PIT_D, p.hd * 2 + 0.24).toNonIndexed();
      // 上の面（+y）を消す。BoxGeometry の面は +x,-x,+y,-y,+z,-z の順に 6 頂点（三角形 2 つ）ずつ
      const pos = g.attributes.position.array;
      const nrm = g.attributes.normal.array;
      const keep = [];
      for (let f = 0; f < 6; f++) if (f !== 2) keep.push(f);
      const P = new Float32Array(keep.length * 18);
      const Nn = new Float32Array(keep.length * 18);
      keep.forEach((f, i) => {
        P.set(pos.subarray(f * 18, f * 18 + 18), i * 18);
        Nn.set(nrm.subarray(f * 18, f * 18 + 18), i * 18);
      });
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(P, 3));
      gg.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
      gg.rotateY(Math.atan2(-p.uz, p.ux));
      gg.translate(p.x, -PIT_D / 2 + 0.02, p.z);
      return gg;
    });
    const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts);
    const liner = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ color: '#22323c', emissive: '#0c1820', side: THREE.BackSide }));
    liner.name = 'club-pits';
    group.add(liner);
  }
  // 音楽街の裏のかたまりのビル・路地裏の飲食店とスナックの路地のビルの入口も
  const venueOf = (name, cx, cz, yaw, sx, sz, area) => {
    const a = info[name];
    const M = SHAPE[name];
    if (!a) return;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const Wv = M ? wallIn(M, -1 / sx, 1 / sx, 1.05, 2.5) : null;
    const face = M ? (M.front.maxZ - (Wv && Wv.cover > 0.3 ? Wv.front : M.inset)) * sz : (a.d * sz) / 2;
    venues.push({ x: cx + fx * (face + 0.25), z: cz + fz * (face + 0.25), fx, fz, tx: Math.cos(yaw), tz: -Math.sin(yaw), w: a.w * sx, area, name });
  };
  for (const m of musicPlaced) venueOf(m.name, m.cx, m.cz, m.yaw, m.k, m.k, 'dj');
  for (const p of ROJI.PIECES) if (p.kind === 'bld' && info[p.name]) venueOf(p.name, p.x, p.z, p.yaw, 1, p.sz || 1, p.snack ? 'snack' : 'roji');
  console.info(`[streetscape] 新しいビルの入口 ${venues.length}`);
  return { group, buildings, placements, gltf, info, marks, update, tick, reefSpots, neonLights, pits, rooms, venues, shape: SHAPE, debug: { occ, boxOf, overlaps, availOf, owner, ownDepth, cellAt } }; // placements・gltf はステッカー（stickers.js）が使う
}

// =============================================================
//  ビルの飾り（buildDecor）
//  ・ネオン管：正面の左右の角を縦に／屋上のふちを横に／階ごとの横じま。生活圏の色（歓楽街はピンク・赤・金、音楽街は青・紫…）
//  ・屋上：給水タンク・アンテナ（先に赤い灯）・屋上の看板（光る板とネオンのふち）・室外機
//  形は全部まとめて、80m の区画ごとに2つ（光らない形 / 光る形）にして描く（見えない区画は描かない）
// =============================================================
const DECOR = {
  // corner：角のネオン、band：屋上のふちのネオン、stripe：階ごとの横じま、board：屋上の看板、roof：屋上に何か置く
  kanraku: { corner: 0.9, band: 0.75, stripe: 0.35, board: 0.75, roof: 0.85, halo: 1, zig: 0.3, cols: ['#ff3a8a', '#ff2a4a', '#ffc23a', '#ff6ad8', '#b84aff', '#3ae0ff'] }, // 歓楽街：ネオンだらけ（2026-12-14）
  ongaku: { corner: 0.65, band: 0.45, stripe: 0.3, board: 0.35, roof: 0.6, halo: 0.7, zig: 0.12, cols: ['#3a6aff', '#9b3bff', '#2bd6ff', '#ff2bd6'] },
  shogyo: { corner: 0.2, band: 0.35, stripe: 0.1, board: 0.25, roof: 0.65, cols: ['#e8fbff', '#7fe0ff', '#9dffb8', '#ffe07a'] },
  jutaku: { corner: 0.05, band: 0.08, stripe: 0.0, board: 0.05, roof: 0.8, cols: ['#ffd27a', '#ffb060', '#9dffb8'] },
  odori: { corner: 0.2, band: 0.3, stripe: 0.1, board: 0.3, roof: 0.6, cols: ['#ffb02a', '#3ad0ff', '#ff4a5a', '#ffffff'] },
};
// 屋上の看板の文字（生活圏ごと）
const BOARD_WORDS = {
  kanraku: ['CLUB サンゴ', 'ひめ', 'Lounge', '指名', 'No.1', 'CHAMPAGNE', 'しんじゅ', '夜光'],
  ongaku: ['LIVE', 'DJ', 'BASS', '♪', 'B1F', '音波', 'ROCK'],
  shogyo: ['24h', 'OPEN', 'SALE', '深海マート', '薬', 'ATM', '100円'],
  jutaku: ['ゆ', '月極', 'アパート'],
  odori: ['TAXI', 'HOTEL', '空車', '駐車場', 'P', '深海銀行'],
};
// 看板の絵を1枚の大きな絵（256×96 のマス、4列）にまとめる。黒い地に、ネオンの文字
function boardAtlas() {
  const list = [];
  for (const [zone, words] of Object.entries(BOARD_WORDS)) {
    const cols = DECOR[zone].cols;
    words.forEach((w, i) => list.push({ zone, word: w, color: cols[i % cols.length] }));
  }
  const C = 4;
  const rows = Math.ceil(list.length / C);
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = rows * 96;
  const g = cv.getContext('2d');
  list.forEach((e, k) => {
    const x = (k % C) * 256;
    const y = Math.floor(k / C) * 96;
    g.fillStyle = '#08080e';
    g.fillRect(x, y, 256, 96);
    g.strokeStyle = e.color;
    g.lineWidth = 3;
    g.strokeRect(x + 6, y + 6, 244, 84);
    let size = 64;
    g.font = `${size}px "DotGothic16", "Hiragino Kaku Gothic ProN", sans-serif`;
    while (measureSign(g, e.word) > 220 && size > 20) g.font = `${(size -= 4)}px "DotGothic16", "Hiragino Kaku Gothic ProN", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = e.color;
    g.shadowBlur = 14;
    g.fillStyle = e.color;
    fillSign(g, e.word, x + 128, y + 50);
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.55;
    fillSign(g, e.word, x + 128, y + 50);
    g.globalAlpha = 1;
    e.cell = k;
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, list, rows, C };
}
// ---------- ビルの部品の、本当の壁と屋上を測る（2026-12-13） ----------
// 部品の箱（w・d・h）は、ひさし・看板・アンテナ・塔の先までふくむ大きさ。
// 箱のはしに看板やネオンを付けると、引っこんだ壁の前や屋上の上に浮いてしまう → 形の三角形から測っておく
//  inset：箱の正面（+z）から、本当の壁（1〜14m の高さの、正面を向いた面のまん中）までの引っこみ（m、部品の大きさのまま）
//  roof：上から見た 0.5m ごとの屋上の高さ（上を向いた面のいちばん高い所。無い所は -1）
//  roofH：屋上のふつうの高さ（屋上のマスの下から3割）
function measureModel(node) {
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  // 三角形の頂点（先に数えて、ちょうどの大きさの配列に入れる：読みこみ中のメモリのむだを減らす）
  let nTri = 0;
  node.traverse((o) => {
    if (o.isMesh) nTri += Math.floor((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3);
  });
  const tris = new Float64Array(nTri * 9);
  let tp = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const box = new THREE.Box3();
  node.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.Matrix4().copy(inv).multiply(o.matrixWorld);
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(m);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m);
      tris[tp++] = a.x; tris[tp++] = a.y; tris[tp++] = a.z;
      tris[tp++] = b.x; tris[tp++] = b.y; tris[tp++] = b.z;
      tris[tp++] = c.x; tris[tp++] = c.y; tris[tp++] = c.z;
      box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    }
  });
  if (!tris.length) return null;
  // 三角形の、ある面（u, v）への投影の中に点が入るか
  const inTri = (pu, pv, u0, v0, u1, v1, u2, v2) => {
    const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (Math.abs(d) < 1e-9) return false;
    const l1 = ((pu - u0) * (v2 - v0) - (u2 - u0) * (pv - v0)) / d;
    const l2 = ((u1 - u0) * (pv - v0) - (pu - u0) * (v1 - v0)) / d;
    return l1 >= -1e-3 && l2 >= -1e-3 && l1 + l2 <= 1.001;
  };
  // 屋上の高さの地図
  const RC = 0.5;
  const rx0 = box.min.x, rz0 = box.min.z;
  const rnx = Math.max(1, Math.ceil((box.max.x - rx0) / RC)), rnz = Math.max(1, Math.ceil((box.max.z - rz0) / RC));
  const roof = new Float32Array(rnx * rnz).fill(-1);
  // 正面の壁（x, y）ごとの、いちばん前の面の z
  const FC = 0.25;
  const fy1 = Math.min(box.max.y, 120); // 壁の高さ全部（上の階の看板・ネオンも壁に合わせる）
  const fnx = Math.max(1, Math.ceil((box.max.x - box.min.x) / FC)), fny = Math.max(1, Math.ceil((fy1 - 1) / FC));
  const front = new Float32Array(fnx * fny).fill(-Infinity);
  // 足もとの地図（当たり判定用。2026-12-18「ビルの間が通れない」）：屋上の地図と同じマスごとに、そこを通る面のいちばん低い所 lo・高い所 hi。
  //  壁（たての面）も、ふちの線でマスを拾う。lo が低い（地面までとどく）マスだけを、あとで「固いマス」にする
  //  （アーチの口・ひさし・張り出した看板の下は通れる）
  const footLo = new Float32Array(rnx * rnz).fill(Infinity);
  const footHi = new Float32Array(rnx * rnz).fill(-Infinity);
  const footMark = (px, pz, ylo, yhi) => {
    const i = Math.floor((px - rx0) / RC), j = Math.floor((pz - rz0) / RC);
    if (i < 0 || j < 0 || i >= rnx || j >= rnz) return;
    const k = j * rnx + i;
    if (ylo < footLo[k]) footLo[k] = ylo;
    if (yhi > footHi[k]) footHi[k] = yhi;
  };
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let t = 0; t < tris.length; t += 9) {
    const x0 = tris[t], y0 = tris[t + 1], z0 = tris[t + 2], x1 = tris[t + 3], y1 = tris[t + 4], z1 = tris[t + 5], x2 = tris[t + 6], y2 = tris[t + 7], z2 = tris[t + 8];
    if (Math.max(y0, y1, y2) >= 0.6) { // 地面の床板・段は見ない
      const ylo = Math.min(y0, y1, y2), yhi = Math.max(y0, y1, y2);
      // 3つの辺（1辺ごとに配列を作らない：読みこみ中のメモリのむだを減らす）
      for (let e = 0; e < 3; e++) {
        const ax = e === 0 ? x0 : e === 1 ? x1 : x2, az = e === 0 ? z0 : e === 1 ? z1 : z2;
        const bx = e === 0 ? x1 : e === 1 ? x2 : x0, bz = e === 0 ? z1 : e === 1 ? z2 : z0;
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (RC * 0.4)) + 1;
        for (let s = 0; s <= n; s++) footMark(ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n, ylo, yhi);
      }
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1, x2) - rx0) / RC)), i1 = Math.min(rnx - 1, Math.floor((Math.max(x0, x1, x2) - rx0) / RC));
      const j0 = Math.max(0, Math.floor((Math.min(z0, z1, z2) - rz0) / RC)), j1 = Math.min(rnz - 1, Math.floor((Math.max(z0, z1, z2) - rz0) / RC));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = rx0 + (i + 0.5) * RC, pz = rz0 + (j + 0.5) * RC;
          if (inTri(px, pz, x0, z0, x1, z1, x2, z2)) footMark(px, pz, ylo, yhi);
        }
    }
    e1.set(x1 - x0, y1 - y0, z1 - z0);
    e2.set(x2 - x0, y2 - y0, z2 - z0);
    nn.crossVectors(e1, e2);
    const L = nn.length();
    if (L < 1e-9) continue;
    nn.divideScalar(L);
    if (Math.abs(nn.y) > 0.6) {
      // 上下を向いた面：屋上の高さ（いちばん高い所）
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1, x2) - rx0) / RC)), i1 = Math.min(rnx - 1, Math.floor((Math.max(x0, x1, x2) - rx0) / RC));
      const j0 = Math.max(0, Math.floor((Math.min(z0, z1, z2) - rz0) / RC)), j1 = Math.min(rnz - 1, Math.floor((Math.max(z0, z1, z2) - rz0) / RC));
      const ymax = Math.max(y0, y1, y2);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = rx0 + (i + 0.5) * RC, pz = rz0 + (j + 0.5) * RC;
          if (!inTri(px, pz, x0, z0, x1, z1, x2, z2)) continue;
          const k = j * rnx + i;
          if (ymax > roof[k]) roof[k] = ymax;
        }
    }
    if (Math.abs(nn.z) > 0.6) {
      // 前後を向いた面：正面の壁のいちばん前
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1, x2) - box.min.x) / FC)), i1 = Math.min(fnx - 1, Math.floor((Math.max(x0, x1, x2) - box.min.x) / FC));
      const j0 = Math.max(0, Math.floor((Math.min(y0, y1, y2) - 1) / FC)), j1 = Math.min(fny - 1, Math.floor((Math.max(y0, y1, y2) - 1) / FC));
      const zmax = Math.max(z0, z1, z2);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = box.min.x + (i + 0.5) * FC, py = 1 + (j + 0.5) * FC;
          if (!inTri(px, py, x0, y0, x1, y1, x2, y2)) continue;
          const k = j * fnx + i;
          if (zmax > front[k]) front[k] = zmax;
        }
    }
  }
  // 足もとの地図：地面までとどく壁にかこまれた内側（外とつながっていない所 = 建物の中の部屋）は、固いマスにする
  //  （屋根の上から中へ沈まないように。アーチの口・ひさしの下のように外とつながっている所は通れる）
  {
    const wallC = (k) => footLo[k] < 2.6;
    const out = new Uint8Array(rnx * rnz);
    const st = [];
    for (let j = 0; j < rnz; j++)
      for (let i = 0; i < rnx; i++) {
        if (i && j && i < rnx - 1 && j < rnz - 1) continue;
        const k = j * rnx + i;
        if (!wallC(k)) {
          out[k] = 1;
          st.push(k);
        }
      }
    while (st.length) {
      const k = st.pop();
      const i = k % rnx, j = (k - i) / rnx;
      for (let q = 0; q < 4; q++) {
        const ii = i + (q === 0 ? 1 : q === 1 ? -1 : 0), jj = j + (q === 2 ? 1 : q === 3 ? -1 : 0);
        if (ii < 0 || jj < 0 || ii >= rnx || jj >= rnz) continue;
        const kk = jj * rnx + ii;
        if (out[kk] || wallC(kk)) continue;
        out[kk] = 1;
        st.push(kk);
      }
    }
    for (let k = 0; k < out.length; k++) if (!out[k] && footHi[k] > -Infinity && !wallC(k)) footLo[k] = 0;
  }
  // 引っこみ：正面のまん中 7 割の幅の、壁のある所の z のまん中の値
  const zs = [];
  for (let j = 0; j < fny; j++)
    for (let i = Math.floor(fnx * 0.15); i < Math.ceil(fnx * 0.85); i++) if (front[j * fnx + i] > -Infinity) zs.push(front[j * fnx + i]);
  zs.sort((p, q) => p - q);
  const wallZ = zs.length ? zs[Math.floor(zs.length * 0.5)] : box.max.z;
  const rs = [...roof].filter((v) => v > box.min.y + 1).sort((p, q) => p - q);
  const roofH = rs.length ? rs[Math.floor(rs.length * 0.3)] : box.max.y;
  // 壁から出ている物（模型にもともと付いている看板・ひさし・ベランダ…）の地図。ここには看板を足さない（重ねない）
  const busy = new Uint8Array(fnx * fny);
  for (let j = 0; j < fny; j++)
    for (let i = 0; i < fnx; i++) {
      if (!(front[j * fnx + i] > wallZ + 0.06)) continue;
      for (let b = Math.max(0, j - 1); b <= Math.min(fny - 1, j + 1); b++) for (let a2 = Math.max(0, i - 1); a2 <= Math.min(fnx - 1, i + 1); a2++) busy[b * fnx + a2] = 1;
    }
  return {
    inset: Math.max(0, box.max.z - wallZ),
    roof: { x0: rx0, z0: rz0, nx: rnx, nz: rnz, cell: RC, data: roof },
    foot: { x0: rx0, z0: rz0, nx: rnx, nz: rnz, cell: RC, lo: footLo, hi: footHi, R: Math.hypot(Math.max(-box.min.x, box.max.x), Math.max(-box.min.z, box.max.z)) },
    roofH,
    top: box.max.y,
    busy: { x0: box.min.x, cx: (box.min.x + box.max.x) / 2, nx: fnx, ny: fny, cell: FC, data: busy },
    front: { x0: box.min.x, nx: fnx, ny: fny, cell: FC, data: front, maxZ: box.max.z },
  };
}
// 壁の (lx0〜lx1, y0〜y1)（部品の大きさのまま。lx は部品の原点から）の、本当の壁の面。
//  inset：箱の前から壁の面までの引っこみ（まん中の値）/ spread：でこぼこ（前後の差）/ cover：壁のある割合（0 = 空中）
function wallIn(M, lx0, lx1, y0, y1) {
  const F = M?.front;
  if (!F) return null;
  const i0 = Math.max(0, Math.floor((Math.min(lx0, lx1) - F.x0) / F.cell)), i1 = Math.min(F.nx - 1, Math.floor((Math.max(lx0, lx1) - F.x0) / F.cell));
  const j0 = Math.max(0, Math.floor((y0 - 1) / F.cell)), j1 = Math.min(F.ny - 1, Math.floor((y1 - 1) / F.cell));
  if (i1 < i0 || j1 < j0) return { inset: 0, spread: 0, cover: 0 };
  const zs = [];
  let n = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      n++;
      const z = F.data[j * F.nx + i];
      if (z > -Infinity) zs.push(z);
    }
  if (!zs.length) return { inset: 0, spread: 0, cover: 0 };
  zs.sort((a, b) => a - b);
  const q = (t) => zs[Math.min(zs.length - 1, Math.floor(zs.length * t))];
  return { inset: F.maxZ - q(0.5), spread: q(0.85) - q(0.15), cover: zs.length / n, front: F.maxZ - q(0.95) };
}
// 壁の (lx0〜lx1, y0〜y1)（部品の大きさのまま）に、模型の看板などが出ているか
function busyIn(M, lx0, lx1, y0, y1) {
  const B = M?.busy;
  if (!B) return false;
  const i0 = Math.max(0, Math.floor((Math.min(lx0, lx1) - B.x0) / B.cell)), i1 = Math.min(B.nx - 1, Math.floor((Math.max(lx0, lx1) - B.x0) / B.cell));
  const j0 = Math.max(0, Math.floor((y0 - 1) / B.cell)), j1 = Math.min(B.ny - 1, Math.floor((y1 - 1) / B.cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (B.data[j * B.nx + i]) return true;
  return false;
}
// 部品の中の (lx, lz)（部品の大きさのまま）の屋上の高さ。屋上でなければ -1
function roofAt(M, lx, lz) {
  const R = M?.roof;
  if (!R) return -1;
  const i = Math.floor((lx - R.x0) / R.cell);
  const j = Math.floor((lz - R.z0) / R.cell);
  if (i < 0 || j < 0 || i >= R.nx || j >= R.nz) return -1;
  return R.data[j * R.nx + i];
}
// 屋上の平らな所か：まわり r の高さが、ふつうの屋上の高さに近くてそろっている
function flatRoof(M, lx, lz, r = 0.6) {
  const y = roofAt(M, lx, lz);
  if (y < M.roofH - 1.2) return null;
  for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (Math.abs(roofAt(M, lx + a, lz + b) - y) > 0.25) return null;
  return y;
}
const SHAPE = {}; // 部品の名前 → measureModel の結果

function buildDecor(group, fronts, mobile) {
  const dr = rng(9091);
  const atlas = boardAtlas();
  const CELL = 80;
  const cells = new Map(); // key → { solid: [], glow: [] }
  const cellOf = (x, z) => {
    const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (!cells.has(k)) cells.set(k, { solid: [], glow: [], board: [], halo: [], screen: [], bulb: [], pulse: [] });
    return cells.get(k);
  };
  const col = new THREE.Color();
  const tint = (g, c, k = 1) => {
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r * k, c.g * k, c.b * k], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(key)) g.deleteAttribute(key);
    return g.index ? g.toNonIndexed() : g;
  };
  // ネオン管のまわりの、壁ににじむ光（ふちがぼやけた板。重ねて足す）。across = にじむ向きの幅、len = 管の長さ
  //  vert：縦の管（にじみは横へ）／横の管（にじみは上下へ）
  const halo = (c, len, across, vert, k = 0.55) => {
    const g = vert ? new THREE.PlaneGeometry(across, len) : new THREE.PlaneGeometry(len, across);
    const uv = g.attributes.uv;
    if (!vert) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); // にじみの絵を、上下の向きに
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r * k, c.g * k, c.b * k], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('normal');
    return g.toNonIndexed();
  };
  const lights = []; // ネオンの光の地図（neonfield.js）へ
  // 形を置く：local（ビルの正面の向き：x = 正面にそって、y = 上、z = 通りの向き）→ 世界
  const m4 = new THREE.Matrix4();
  const place = (list, g, cx, cz, yaw, lx, ly, lz) => {
    m4.makeRotationY(yaw).setPosition(cx, 0, cz);
    g.applyMatrix4(new THREE.Matrix4().makeTranslation(lx, ly, lz)).applyMatrix4(m4);
    list.push(g);
  };
  const steel = new THREE.Color('#5a6670');
  const dark = new THREE.Color('#2a3038');
  let n = 0;
  for (const f of fronts) {
    if (!f.slots || !f.slots.length) continue;
    const zone = zoneOf(f.area).id;
    const D = DECOR[zone] || DECOR.odori;
    const pal = (f.area?.colors?.length ? f.area.colors : D.cols).concat(D.cols);
    const yaw = Math.atan2(f.nx, f.nz); // ローカルの +z が通りの向き
    for (const sl of f.slots) {
      if (!sl.h || sl.h < 3) continue;
      if (OWN(sl.name)) continue; // 細かいネオンのビルは、自分の電飾があるので飾りを足さない
      const w = sl.w;
      const d = sl.d;
      const M = SHAPE[sl.name];
      const sx = sl.sx || 1, sy = sl.sy || 1, sz = sl.sz || 1;
      const h = sl.roofH || sl.h; // 屋上のふつうの高さ（塔の先・アンテナまでではない）
      const cx = sl.cx;
      const cz = sl.cz;
      const C = cellOf(cx, cz);
      const front = d / 2 - (sl.inset || 0) + 0.06; // 本当の壁の前（ひさしの前ではない）
      // 屋上の高さ（ビルの中の lx, lz）。平らな屋上でなければ null
      const roofY = (lx, lz, r = 0.6) => (M ? ((y) => (y == null ? null : y * sy))(flatRoof(M, lx / sx, lz / sz, r / Math.max(sx, sz))) : h);
      const neon = () => col.set(pal[Math.floor(dr() * pal.length)]).clone();
      // その高さの本当の壁の面（ビルのローカルの lx0〜lx1・y0〜y1）。平らな壁がそこに無ければ null（空中にネオンを浮かせない）
      const mid = sl.s + sl.w / 2;
      const faceZ = (lx0, lx1, y0, y1, cover = 0.85, spread = 0.25) => {
        const W = sl.wall ? sl.wall(mid - lx0, mid - lx1, y0, y1) : null;
        if (!W) return front;
        if (W.cover < cover || W.spread > spread) return null;
        return d / 2 - W.inset + 0.06;
      };
      // 歓楽街だけ：電光掲示板・ネオンの柱・ひし形・電球の列・足もとの光・ちょうちん（kanraku.js）
      const KL = zone === 'kanraku' && !mobile && !NOKAN ? KAN_LOOK[f.area?.id] : null;
      let kanUsed = KL ? dressKanraku({ L: KL, sl, w, h, faceZ, place, C, cx, cz, yaw, dr, tint, halo, lights, mid }) : false;
      // 音楽街・商業街・大通り：エリアの個性の飾り（districts.js）。住宅街は付けない
      if (!KL && !mobile && !NOKAN && DISTRICT_LOOK[zone]) kanUsed = dressDistrict(zone, { sl, w, d, h, faceZ, roofY, place, C, cx, cz, yaw, dr, tint, halo, lights, mid }) || kanUsed;
      // 角のネオン（縦）：壁の角に、屋上のふちまで。角の壁がまっすぐ続いているときだけ
      if (dr() < D.corner) {
        const c = neon();
        const y0 = 3.2;
        const len = Math.max(1, h - y0 - 0.3);
        for (const s2 of [-1, 1]) {
          const ex = s2 * (w / 2 - 0.1);
          const z = faceZ(ex - s2 * 0.5, ex - s2 * 0.1, y0, y0 + len, 0.8, 0.3);
          if (z == null) continue;
          place(C.glow, tint(new THREE.BoxGeometry(D.halo ? 0.14 : 0.1, len, D.halo ? 0.14 : 0.1), c, 2.2), cx, cz, yaw, ex, y0 + len / 2, z);
          if (D.halo && dr() < D.halo) place(C.halo, halo(c, len + 0.8, 2.2, true), cx, cz, yaw, ex - s2 * 0.5, y0 + len / 2, z - 0.02);
          if (D.halo && s2 === 1) {
            const wp = new THREE.Vector3(ex, 0, z + 1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
            lights.push({ x: cx + wp.x, z: cz + wp.z, color: c.clone(), k: 0.5, r: 7 });
          }
        }
      }
      // 壁のまん中を、ネオン管がジグザグに上る（歓楽街・音楽街）
      if (D.zig && !kanUsed && h > 10 && w > 5 && dr() < D.zig) {
        const c = neon();
        const zw = Math.min(w * 0.5, 4);
        const step = 2.4;
        for (let y = 5; y + step < Math.min(h - 1, 30); y += step) {
          const z = faceZ(-zw / 2, zw / 2, y, y + step, 0.9, 0.2);
          if (z == null) break;
          const dx = zw, dy = step;
          const L = Math.hypot(dx, dy);
          const tube = new THREE.BoxGeometry(0.12, L, 0.12);
          tube.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(dx, dy) * ((Math.round((y - 5) / step) % 2) ? 1 : -1)));
          place(C.glow, tint(tube, c, 2.4), cx, cz, yaw, 0, y + step / 2, z);
          if (D.halo) {
            const hg = halo(c, L + 0.6, 2.0, true, 0.45);
            hg.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(dx, dy) * ((Math.round((y - 5) / step) % 2) ? 1 : -1)));
            place(C.halo, hg, cx, cz, yaw, 0, y + step / 2, z - 0.02);
          }
        }
      }
      // 屋上のふち（横）：屋上のすぐ下の壁がまっすぐなときだけ
      if (dr() < D.band) {
        const c = neon();
        const z = faceZ(-(w / 2 - 0.4), w / 2 - 0.4, h - 0.95, h - 0.2);
        if (z != null) {
          place(C.glow, tint(new THREE.BoxGeometry(w - 0.2, 0.1, 0.1), c, 2.2), cx, cz, yaw, 0, h - 0.35, z);
          if (dr() < 0.5) place(C.glow, tint(new THREE.BoxGeometry(w - 0.2, 0.1, 0.1), c, 2.2), cx, cz, yaw, 0, h - 0.75, z);
          if (D.halo && dr() < D.halo) place(C.halo, halo(c, w + 0.6, 1.8, false), cx, cz, yaw, 0, h - 0.55, z - 0.02);
        }
      }
      // 階ごとの横じま：その高さの壁がまっすぐなところだけ
      if (h > 9 && !kanUsed && dr() < D.stripe) {
        const c = neon();
        for (let y = 6.5; y < h - 1; y += 3.2) {
          const z = faceZ(-(w / 2 - 0.4), w / 2 - 0.4, y - 0.2, y + 0.2, 0.9, 0.2);
          if (z == null) continue;
          place(C.glow, tint(new THREE.BoxGeometry(w - 0.4, 0.06, 0.08), c, 1.8), cx, cz, yaw, 0, y, z);
          if (D.halo) place(C.halo, halo(c, w, 1.2, false, 0.35), cx, cz, yaw, 0, y, z - 0.02);
        }
      }
      // 屋上：平らな屋上の上にだけ置く（塔の先・すき間の上に浮かせない）
      if (dr() < D.roof) {
        const k = dr();
        if (k < D.board && w > 4 && h < 40 && !sl.ledFacade) {
          // 屋上の看板：脚と、光る板と、ネオンのふち（通りに向ける）。脚の下が両方とも平らな屋上のときだけ
          const led = KL && dr() < KL.roofLED; // 歓楽街：屋上の電光掲示板（大きめ）
          const bw = led ? Math.min(w * 0.95, 12) : Math.min(w * 0.8, 7);
          const bh = led ? 3 + dr() * 3.5 : 1.6 + dr() * 1.6; // 歓楽街の屋上の電光掲示板は大きく
          const c = neon();
          const zb = front - 1.0; // 正面の壁から 1m 内側（屋上の上）
          // 看板の下が全部、平らな屋上のときだけ（前のふち・うしろ・両はし・まん中）
          const ys = [];
          for (const fx of [-0.45, 0, 0.45]) for (const fz of [0.3, -0.6]) ys.push(roofY(fx * bw, zb + fz, 0.3));
          const ok = ys.every((y) => y != null) && Math.max(...ys) - Math.min(...ys) < 0.3;
          if (ok) {
            const ry = Math.max(...ys);
            const LEG = 0.9; // 脚の長さ（屋上から板の下まで）
            const metal = new THREE.Color('#8a96a2'); // 脚は明るい鉄の色（暗い夜でも見えるように：浮いて見えない）
            // 脚（4本）・板の下の横の梁・うしろの斜めの支え・屋上に置いた土台
            for (const s2 of [-0.42, 0.42]) {
              place(C.solid, tint(new THREE.BoxGeometry(0.2, LEG + bh * 0.6, 0.2), metal), cx, cz, yaw, s2 * bw, ry + (LEG + bh * 0.6) / 2, zb - 0.12);
              place(C.solid, tint(new THREE.BoxGeometry(0.16, LEG, 0.16), metal), cx, cz, yaw, s2 * bw, ry + LEG / 2, zb - 0.9);
              const br = new THREE.BoxGeometry(0.1, 0.1, Math.hypot(0.8, LEG));
              br.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.atan2(LEG, 0.8)));
              place(C.solid, tint(br, metal), cx, cz, yaw, s2 * bw, ry + LEG / 2, zb - 0.52);
              place(C.solid, tint(new THREE.BoxGeometry(0.5, 0.14, 1.2), dark), cx, cz, yaw, s2 * bw, ry + 0.07, zb - 0.5);
            }
            place(C.solid, tint(new THREE.BoxGeometry(bw, 0.14, 0.14), metal), cx, cz, yaw, 0, ry + LEG, zb - 0.12);
            place(C.solid, tint(new THREE.BoxGeometry(bw, bh, 0.12), dark), cx, cz, yaw, 0, ry + LEG + bh / 2, zb - 0.07);
            if (led) {
              const S = roofScreen(KL, dr, bw - 0.3, bh - 0.3);
              place(C.screen, S.geo, cx, cz, yaw, 0, ry + LEG + bh / 2, zb);
              c.set(S.color);
              const wp = new THREE.Vector3(0, 0, zb + 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
              lights.push({ x: cx + wp.x, z: cz + wp.z, color: c.clone(), k: 0.7, r: 9 });
            }
            // 板：看板の絵の1マスを貼る（生活圏の文字）
            const words = atlas.list.filter((e) => e.zone === zone);
            const E = words[Math.floor(dr() * words.length)] || atlas.list[0];
            const pg = new THREE.PlaneGeometry(bw - 0.3, bh - 0.3);
            const uv = pg.attributes.uv;
            const cu = (E.cell % atlas.C) / atlas.C;
            const rv = Math.floor(E.cell / atlas.C);
            for (let i = 0; i < uv.count; i++) uv.setXY(i, cu + uv.getX(i) / atlas.C, 1 - (rv + 1 - uv.getY(i)) / atlas.rows);
            pg.deleteAttribute('normal');
            if (!led) place(C.board, pg.toNonIndexed(), cx, cz, yaw, 0, ry + LEG + bh / 2, zb);
            if (!led) c.set(E.color);
            for (const [gw, gh, gx, gy] of [[bw, 0.08, 0, bh / 2], [bw, 0.08, 0, -bh / 2], [0.08, bh, bw / 2, 0], [0.08, bh, -bw / 2, 0]]) place(C.glow, tint(new THREE.BoxGeometry(gw, gh, 0.08), c, 2.4), cx, cz, yaw, gx, ry + LEG + bh / 2 + gy, zb + 0.04);
          }
        } else if (k < 0.55) {
          // 給水タンク（脚の台の上の円柱）
          const rr = 0.7 + dr() * 0.5;
          for (let t = 0; t < 6; t++) {
            const lx = (dr() - 0.5) * Math.max(0, w - 3);
            const lz = (dr() - 0.5) * Math.max(0, d - 3);
            const ry = roofY(lx, lz, rr + 0.2);
            if (ry == null) continue;
            place(C.solid, tint(new THREE.BoxGeometry(rr * 2, 0.8, rr * 2), dark), cx, cz, yaw, lx, ry + 0.4, lz);
            place(C.solid, tint(new THREE.CylinderGeometry(rr, rr, 1.6 + dr(), 8), steel), cx, cz, yaw, lx, ry + 1.7, lz);
            break;
          }
        } else if (k < 0.8) {
          // アンテナ（先に赤い灯）
          const ah = 3 + dr() * 5;
          for (let t = 0; t < 6; t++) {
            const lx = (dr() - 0.5) * Math.max(0, w - 2);
            const lz = (dr() - 0.5) * Math.max(0, d - 2);
            const ry = roofY(lx, lz, 0.3);
            if (ry == null) continue;
            place(C.solid, tint(new THREE.BoxGeometry(0.12, ah, 0.12), steel), cx, cz, yaw, lx, ry + ah / 2, lz);
            place(C.glow, tint(new THREE.SphereGeometry(0.16, 6, 4), new THREE.Color('#ff3030'), 3), cx, cz, yaw, lx, ry + ah + 0.1, lz);
            break;
          }
        } else {
          // 室外機がいくつか
          const m = 2 + Math.floor(dr() * 3);
          for (let i = 0; i < m; i++) {
            const lx = (dr() - 0.5) * Math.max(0, w - 1.5);
            const lz = (dr() - 0.5) * Math.max(0, d - 1.5);
            const ry = roofY(lx, lz, 0.5);
            if (ry != null) place(C.solid, tint(new THREE.BoxGeometry(0.9, 0.7, 0.5), steel), cx, cz, yaw, lx, ry + 0.35, lz);
          }
        }
      }
      n++;
    }
  }
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#1a2028' });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  const screenMat = screenMaterial(ecoTime); // 歓楽街の電光掲示板（動く絵）
  const bulbMat = bulbMaterial(ecoTime); // 歓楽街の電球（順番に点く）
  const pulseMat = pulseMaterial(ecoTime); // 音楽街の拍で光る棒・大通りの航空灯
  const boardMat = new THREE.MeshBasicMaterial({ map: atlas.tex, toneMapped: false, side: THREE.DoubleSide, color: new THREE.Color(1.7, 1.7, 1.7) });
  // にじむ光：まん中が明るく、ふちへなめらかに消える絵（横向き）
  const hc = document.createElement('canvas');
  hc.width = 64;
  hc.height = 4;
  const hg2 = hc.getContext('2d');
  const grd = hg2.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(0.3, 'rgba(70,70,70,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(0.7, 'rgba(70,70,70,1)');
  grd.addColorStop(1, 'rgba(0,0,0,1)');
  hg2.fillStyle = grd;
  hg2.fillRect(0, 0, 64, 4);
  const haloTex = new THREE.CanvasTexture(hc);
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  // 重ねて足す光は、霧の中で「霧の色」に近づくと霧の色を足してしまう（遠くが白っぽくなる）→ 遠いほど消えるだけにする
  haloMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
      #ifdef FOG_EXP2
        float hFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float hFog = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      gl_FragColor.rgb *= 1.0 - hFog;
    #endif`);
  };
  let draws = 0;
  for (const C of cells.values()) {
    for (const [list, mat] of [[C.solid, solidMat], [C.glow, glowMat], [C.board, boardMat], [C.halo, haloMat], [C.screen, screenMat], [C.bulb, bulbMat], [C.pulse, pulseMat]]) {
      if (!list.length) continue;
      const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)));
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = 'building-decor';
      group.add(mesh);
      draws++;
    }
  }
  console.info(`[streetscape] ビルの飾り ${n} 棟ぶん、${draws} 回で描く（ネオンの光 ${lights.length}）`);
  return lights;
}
