// =============================================================
//  エリア一覧
//  街は夜海不夜城のもとにした実在の街（tools/town_build.py で STL から作った地図）。
//  そこに Blender のシーン（路地・大通り）を埋めこみ、店の中（スナック・キャバクラ・ホストクラブ）へはドアから入る
//  （シーンの置き場所・ドア・生き物のたまり場は js/world/stage.js）。
//
//  center = エリアのまん中 [x, z]（m。x = 東、z = 南。地図のまん中あたりが原点）。
//    街のどこにいても、いちばん近い center のエリアの見た目・色になる。生き物は center から75mの中を歩く
//    center が無いエリア（スナック花月）は店の中だけのエリア
//  colors[0] がメインのネオン色。signs は看板に出る文字。
//  look：街並みの見た目
//    facade   ビルの壁   shack（木造の飲み屋）/ glass（ガラスの高層）/ gold（金と赤の高層）/
//                        warehouse（倉庫）/ shop（白い商店）/ office（オフィス）
//    signs    1つの壁に付く看板の数 [少ない, 多い]   ground  地面の色
//    overhead 道の上の飾り  lanterns（赤ちょうちん）/ bulbs（電球飾り）/ wires（電線）/ lasers（レーザー）/ signals（信号機）
//    landmark 広場の目印  shrine（神社）/ heart（ネオンのハート）/ champagne（シャンパンタワー）/
//                         stage（野外ステージ）/ parking（駐車場）/ station（タクシー乗り場と線路）
//    plaza    広場（目印を置く場所）のまん中 [x, z]。建物から11m以上離れた、ひらけた場所にする
// =============================================================

// 生活圏：街を5つにまとめる。エリア（下の AREAS）はどれか1つの生活圏に入る。
// 画面左上・エリアマップは「生活圏 ｜ エリア」の形で出る
export const ZONES = [
  { id: 'kanraku', name: '歓楽街', en: 'ENTERTAINMENT DISTRICT', color: '#ff4f8b', blurb: 'キャバクラ・ホストクラブ・スナック・バー。ピンクと赤と金の夜。' },
  { id: 'ongaku', name: '音楽街', en: 'MUSIC STREET', color: '#5a7bff', blurb: 'DJの野外ステージ・クラブ ABYSS・ライブハウス UNDERTOW・カラオケ。青と紫の低音。' },
  { id: 'shogyo', name: '商業街', en: 'SHOPPING STREET', color: '#8ff0ff', blurb: '24時間のコンビニと、メイドカフェ。白く明るい通り。' },
  { id: 'jutaku', name: '住宅街', en: 'RESIDENTIAL', color: '#ffd27a', blurb: '静かな公園とアパート。美大生の部屋と、ラッコの配信部屋。' },
  { id: 'odori', name: '大通り', en: 'MAIN AVENUE', color: '#ffb02a', blurb: 'タクシー乗り場と高速道路。' },
];
export const zoneById = (id) => ZONES.find((z) => z.id === id);

export const AREAS = [
  {
    id: 'roji',
    zone: 'kanraku',
    center: [250, 40],
    name: '路地裏',
    en: 'BACK ALLEY',
    colors: ['#ff2a4a', '#2f5bff', '#ff4fd8'],
    signs: ['路地裏', 'BAR', 'スナック澪', '占', '酒', '呑'],
    blurb: '赤ちょうちんの飲み屋の路地。奥にスナック花月、通りにバー Nocturne。',
    props: ['lantern', 'vending', 'trash'],
    // 見た目：低い木造の飲み屋がぎっしり（ゴールデン街風）。道の上に赤ちょうちん、広場は小さな神社
    look: { facade: 'shack', signs: [2, 4], ground: '#b09088', overhead: 'lanterns', poles: true, landmark: 'shrine', plaza: [235, -13] },
  },
  {
    id: 'kyaba',
    zone: 'kanraku',
    center: [70, 40],
    name: 'キャバクラ',
    en: 'CABARET',
    colors: ['#ff5fb7', '#ffc2a8', '#ff8fd0'],
    signs: ['CLUB サンゴ', 'ひめ', 'Pearl', '初回60分', 'Lounge'],
    blurb: 'ピンクとローズゴールドの光。ハートの噴水の広場に、歩いて入れる CLUB ROUGE。',
    props: ['board', 'trash'],
    // 見た目：段々になったガラスの高層ビル。道の上にピンクの電球飾り、広場は巨大なネオンのハート
    look: { facade: 'glass', signs: [1, 3], ground: '#c09ab4', overhead: 'bulbs', bulbColor: '#ff7ac8', landmark: 'heart', plaza: [106, -2] },
  },
  {
    id: 'host',
    zone: 'kanraku',
    center: [215, -125],
    name: 'ホストクラブ',
    en: 'HOST CLUB',
    colors: ['#ff2244', '#a23bff', '#ffcc33'],
    signs: ['イカ', 'No.1', 'AQUA KING', '永久指名', 'CHAMPAGNE'],
    blurb: '赤・紫・金。シャンパンタワーの広場の南に HOST CLUB NOIR、東に夜海公園。',
    props: ['board'],
    // 見た目：金と赤の高層ビルに顔写真の大看板。道の上に金の電球飾り、広場はシャンパンタワー
    look: { facade: 'gold', signs: [1, 3], ground: '#a07078', overhead: 'bulbs', bulbColor: '#ffd04a', landmark: 'champagne', plaza: [209, -109] },
  },
  {
    id: 'dj',
    zone: 'ongaku',
    center: [-110, -60],
    name: 'DJ広場',
    en: 'DJ PLAZA',
    colors: ['#2b6bff', '#9b3bff', '#ff2bd6'],
    signs: ['CLUB TIDE', 'DJ', 'BASS', '♪', 'B1F'],
    blurb: '低音が水を揺らす。野外ステージを囲んで、クラブ ABYSS・ライブハウス UNDERTOW・カラオケ 深夜歌館。',
    props: ['speaker', 'discoball'],
    // 見た目：黒い倉庫街。屋上からレーザー、広場は野外ステージ
    look: { facade: 'warehouse', signs: [0, 2], ground: '#605c78', overhead: 'lasers', landmark: 'stage', plaza: [-116, -51] },
  },
  {
    id: 'konbini',
    zone: 'shogyo',
    center: [60, -140],
    name: 'コンビニ',
    en: 'CONVENIENCE',
    colors: ['#f4fbff', '#7fe0ff', '#9dffb8'],
    signs: ['24h', '深海マート', 'OPEN', 'ATM'],
    blurb: '白く明るい NIGHT MART と駐車場。向かいにメイドカフェ Lily Drop。ここだけ朝まで眠らない。',
    props: ['storefront', 'vending', 'trash'],
    // 見た目：白っぽい低い商店街。電柱と電線、広場は駐車場と「24h」の大看板
    look: { facade: 'shop', signs: [1, 2], ground: '#d0d4e0', overhead: 'wires', poles: true, landmark: 'parking', plaza: [92, -128] },
  },
  {
    id: 'taxi',
    zone: 'odori',
    center: [-140, 140],
    name: 'タクシー乗り場',
    en: 'TAXI STAND',
    colors: ['#ffd23a', '#ff9a2a', '#3aa0ff'],
    signs: ['TAXI', '乗り場', '空車', '迎車'],
    blurb: '駅前の広い通りに、深夜食堂と夜光商店の並ぶ乗り場。',
    props: ['cone', 'taxipole'],
    // 見た目：オフィスビルと信号機。乗り場は Blender のシーン（stage.js）、西の線路を電車が通る
    look: { facade: 'office', signs: [1, 2], ground: '#c8b890', overhead: 'signals', landmark: null, plaza: [-150, 162] },
  },
  {
    id: 'jutaku',
    zone: 'jutaku',
    center: [-292, -248],
    name: '住宅街',
    en: 'RESIDENTIAL',
    colors: ['#7fb8ff', '#ffd27a', '#9dffb8'],
    signs: ['アパート', '月極', '公園'],
    blurb: '北西の静かな住宅街と公園。美大生のアパートと、ラッコの配信部屋がある。',
    props: ['vending', 'trash'],
    // 見た目：白っぽい低い建物と電線。広場の目印は無し（公園は Blender のシーン）
    look: { facade: 'shop', signs: [0, 1], ground: '#8a9aa8', overhead: 'wires', poles: true, landmark: null, plaza: null },
  },
  {
    id: 'highway',
    zone: 'odori',
    center: [-240, 0],
    name: '高速道路',
    en: 'EXPRESSWAY',
    colors: ['#ffb02a', '#3ad0ff', '#ff4a5a'],
    signs: ['出口', 'JCT', '新宿'],
    blurb: '線路ぞいを南北に走る海底の高速道路。電飾のデコトラが行ったり来たりしている。',
    props: ['cone'],
    // 見た目：倉庫のような建物。道の上の飾りは無し
    look: { facade: 'warehouse', signs: [0, 1], ground: '#5a5e6a', overhead: null, landmark: null, plaza: null },
  },
  {
    id: 'snack',
    zone: 'kanraku',
    name: 'スナック花月',
    en: 'SNACK KAGETSU',
    colors: ['#ffb060', '#ff5a3a', '#4a8aff'],
    blurb: '路地裏の飲み屋の路地にある小さなスナック。ママのボトル棚と、ブラウン管のカラオケ。',
  },
];

export function areaById(id) {
  return AREAS.find((a) => a.id === id);
}
export const zoneOf = (area) => zoneById(area?.zone) || ZONES[0];
