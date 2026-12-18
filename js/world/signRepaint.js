// =============================================================
//  模型（.glb）の中の看板・ラベルの文字を、Illustrator の書体（ADSかざぐるま）で描き直す（2026-12-13）
//  ・模型を読みこんだらすぐ repaintSigns(シーン, 模型の名前) を呼ぶ（streetscape.js・stage.js）
//  ・材質の名前で、下の SPECS から描き直し方を探す。元の絵の「文字のところ」だけを地の色でぬりなおし
//    （地のざらつきも足す）、同じことばを かざぐるま で書く。マーク・枠・絵はそのまま残す
//  ・地の色・文字の色は、元の絵から測る（いちばん多い色＝地、地とちがう色でいちばん多い色＝文字）
//  ・かざぐるまに無い漢字は、ことばをかなに言いかえる（SUB）
//  書き方：座標は絵の幅・高さを 1 とした割合。
//    c: [x0, y0, x1, y1] ぬりなおす範囲 / L: [[ことば, 縦の中心, 字の大きさ(高さの割合), { x, align, col, w }]...]
//    v: 縦書きのことば（c の中に縦にならべる。vy: [上, 下]）/ rules: [[y, x0, x1]] 線（文字の色をうすく）
//    fg / bg: 色を決めうち / col: 'edge'（枠の色）・'fg'・色
// =============================================================
import * as THREE from 'three';
import { LOWMEM } from '../lowmem.js';
import { fillSign, fillSignColumn, measureSign } from './signFont.js';

// かざぐるまに無い漢字の言いかえ（長いものから）
const SUB = [
  ['珈琲館', 'コーヒー館'], ['珈琲', 'コーヒー'], ['麦焼酎', 'むぎしょうちゅう'], ['焼酎', 'しょうちゅう'], ['焼鳥', 'やきとり'], ['焼肉', 'やきにく'],
  ['麻雀', 'マージャン'], ['牛丼', 'ぎゅうどん'], ['喫煙所', 'たばこ'], ['歓楽', 'かんらく'], ['寿司', 'すし'], ['餃子', 'ギョーザ'],
  ['潮風', 'しおかぜ'], ['潮路', 'しおじ'], ['潮', 'しお'], ['遊戯', 'ゆうぎ'], ['洗濯', 'せんたく'], ['倶楽部', 'クラブ'],
  ['音盤堂', 'レコード堂'], ['撮影', 'さつえい'], ['一杯', '一ぱい'], ['昭和歌謡', '昭和のうた'], ['懐かしの', 'なつかしの'],
  ['海域', 'うみ'], ['海鳴', 'うみなり'], ['芋', 'いも'],
  ['泡', '炭'], ['珈', '黒'], ['酒処', 'さけどころ'], ['横丁', 'よこちょう'], ['麺', 'めん'], ['菓子', 'おかし'], ['お会計', 'レジ'],
];
const GROW = 1.18; // かざぐるまは字面が小さめなので、元の看板の字と同じくらいに見えるよう大きく
const BOLD = 0.045; // 元の看板は太い字なので、かざぐるまに少し線を足す
const fix = (t) => SUB.reduce((s, [a, b]) => s.split(a).join(b), t);

// ---------- ことば・並べ方 ----------
const plain = (t, o = {}) => ({ plain: t, ...o }); // 枠の中いっぱいに1行（縦長なら縦書き）
// 街の店（street.glb）：同じ形の看板が4種類ずつ
const SHOPS = {
  RAMEN: ['潮ラーメン', 'MIDNIGHT NOODLES'], IZAKAYA: ['海底酒場', '夜の一杯'], ARCADE: ['深海遊戯', 'Game & Capsule', 'DEEP CITY'],
  KARAOKE: ['カラオケ', 'SING ALL NIGHT', 'MIDNIGHT'], ELECTRO: ['電脳商店', 'REPAIR / ELECTRIC', '24 HOURS'], MARKET: ['波止場商店', '24H MINI MARKET', 'DEEP CITY'],
  HOTEL: ['夜光ホテル', 'NIGHT INN', 'MIDNIGHT'], LAUNDRY: ['深夜洗濯', 'COIN LAUNDRY'], FISH: ['海鮮食堂', 'OPEN TILL DAWN'],
  CLUB: ['ABYSS', '深海倶楽部', 'MIDNIGHT'], RECORDS: ['音盤堂', 'VINYL / MUSIC'], BOOKS: ['夜更書房', 'BOOKS & ZINES', 'DEEP CITY'],
};
const MENU_ROWS = [['おすすめ', '350'], ['夜限定', '470'], ['本日の品', '590'], ['人気商品', '710'], ['営業中', '830']];
function shopSpecs() {
  const out = {};
  for (const [k, [name, sub, ad]] of Object.entries(SHOPS)) {
    out[`street:${k} illuminated main`] = { c: [0.185, 0.095, 0.955, 0.905], L: [[name, 0.42, 0.44], [sub, 0.765, 0.12]] };
    const ys = [0.27, 0.405, 0.54, 0.675, 0.805];
    out[`street:${k} illuminated menu`] = {
      c: [0.055, 0.03, 0.945, 0.97],
      L: [[name, 0.095, 0.085], ...ys.flatMap((y, i) => [[MENU_ROWS[i][0], y, 0.055, { x: 0.4 }], [MENU_ROWS[i][1], y, 0.055, { x: 0.9, align: 'right' }]])],
      rules: [[0.17, 0.08, 0.92], [0.338, 0.08, 0.92], [0.472, 0.08, 0.92], [0.607, 0.08, 0.92], [0.742, 0.08, 0.92], [0.875, 0.08, 0.92]],
    };
    out[`street:${k} illuminated vertical`] = { c: [0.12, 0.015, 0.88, 0.985], v: name, vy: [0.03, 0.865], L: [['OPEN', 0.935, 0.04]] };
    if (ad) out[`street:${k} oversized graphic ad`] = { parts: [{ c: [0.04, 0.025, 0.96, 0.205], L: [[name, 0.11, 0.1]] }, { c: [0.04, 0.83, 0.96, 0.965], L: [[ad, 0.895, 0.07]] }] };
  }
  return out;
}

const SPECS = {
  // ----- 街の部品（assets.glb）-----
  'assets:Hotel sign texture': plain('ホテル'),
  'assets:Laundry marquee texture': plain('コインランドリー'),
  'assets:Store illuminated sign texture': plain('深夜薬局'),
  'assets:Store illuminated sign texture.001': plain('潮風ラーメン'),
  'assets:Store illuminated sign texture.002': plain('GAME CENTER'),
  'assets:Store illuminated sign texture.003': plain('BAR ABYSS'),
  'assets:Parking P texture': plain('P  24H'),
  'assets:Store brand texture': plain('HOTEL LUMINA'),
  'assets:Vertical hotel sign texture': plain('LUMINA'),
  'assets:Store brand texture.001': plain('無料案内所'),
  'assets:Guide small board texture': plain('案内'),
  'assets:Cafe 24H texture': plain('24H'),
  'assets:Store brand texture.002': plain('ネットカフェ'),
  'assets:Cafe upper advertising texture': plain('MANGA & NET'),
  'assets:Store brand texture.003': plain('牛丼  潮屋'),
  'assets:Store brand texture.004': plain('海鮮居酒屋'),
  'assets:Store brand texture.005': plain('LIVE HOUSE ABYSS'),
  'assets:Gig poster texture': plain('LIVE'),
  'assets:Gig poster texture.001': plain('LIVE'),
  'assets:Police box sign texture': plain('交番  KOBAN'),
  'assets:Station entry sign texture': plain('地下鉄  入口'),
  'assets:Exit marker texture': plain('地下通路  EXIT'),
  'assets:Store brand texture.006': plain('立体駐車場'),
  'assets:Coin parking sign texture': plain('P 24H'),
  'assets:Vending display header texture': plain('DRINK'),
  'assets:Vending display header texture.001': plain('OCEAN'),
  'assets:Vending display header texture.002': plain('24H'),
  'assets:Vending display header texture.003': plain('COFFEE'),
  'assets:Recycle label texture': plain('缶・ビン'),
  'assets:Smoking booth sign texture': plain('喫煙所'),
  'assets:Graffiti shutter graphic': { c: [0.08, 0.32, 0.92, 0.62], stripes: true, L: [['ABYSS', 0.46, 0.2]] },
  'assets:Road sign texture': plain('止まれ'),
  'assets:Circular sign 30': { c: [0.26, 0.28, 0.74, 0.72], L: [['30', 0.5, 0.36]] },
  'assets:Road sign texture.001': plain('P'),
  'assets:Road sign texture.002': plain('タクシー'),
  'assets:Road sign texture.003': plain('一方通行'),
  'assets:Road sign texture.004': plain('入口→'),
  'assets:Hostclub sign texture': plain('NOIR'),
  'assets:Hostclub sign texture.001': plain('ホストクラブ'),
  'assets:Hostclub sign texture.002': plain('LUNAR'),
  'assets:Hostclub sign texture.003': plain('ROSE'),
  'assets:Hostclub sign texture.004': plain('深夜営業'),
  'assets:Standing menu board texture': plain('料金案内'),
  'assets:Landmark name texture': plain('夜海不夜城'),
  'assets:Landmark name texture.001': plain('深海歓楽街'),
  'assets:A frame shop menu texture': plain('営業中'),
  ...shopSpecs(),
  // ----- 店の中・まわり（models/stage）-----
  'cabaret:Printed sign CLUB': plain('CLUB'),
  'cabaret:Printed sign ROUGE': plain('ROUGE'),
  'concafe:Neighbor shop sign -1': plain('BAR'),
  'concafe:Neighbor shop sign 1': plain('深夜営業'),
  'concafe:Cafe main exterior logo': { c: [0.2, 0.12, 0.8, 0.88], L: [['Lily Drop', 0.42, 0.42], ['CONCEPT CAFE', 0.8, 0.1]] },
  'concafe:Exterior menu left': { c: [0.07, 0.07, 0.93, 0.9], L: [['Tea & Bar', 0.22, 0.3], ['深夜まで営業', 0.62, 0.2]], rules: [[0.42, 0.18, 0.82]] },
  'concafe:Exterior menu right': { c: [0.07, 0.07, 0.93, 0.9], L: [['Sweet Night', 0.22, 0.3], ['ドリンク・チェキ', 0.62, 0.2]], rules: [[0.42, 0.18, 0.82]] },
  'concafe:Standing sign': { c: [0.1, 0.06, 0.9, 0.94], L: [['Welcome', 0.2, 0.07], ['Lily Drop', 0.53, 0.06], ['営業中', 0.7, 0.05]], rules: [[0.4, 0.15, 0.85]] },
  'concafe:Back cafe brand': { c: [0.1, 0.4, 0.9, 0.93], L: [['Lily Drop', 0.58, 0.26], ['CONCEPT CAFE', 0.84, 0.07]] },
  'concafe:Cheki photo corner': { c: [0.06, 0.08, 0.94, 0.88], L: [['Memories', 0.3, 0.4], ['チェキ撮影', 0.7, 0.3]], rules: [[0.5, 0.2, 0.8]] },
  'concafe:Menu board': { c: [0.07, 0.06, 0.93, 0.95], L: [['Menu', 0.17, 0.1], ['クリームソーダ', 0.42, 0.065], ['カクテル', 0.56, 0.065], ['デザート', 0.7, 0.065]], rules: [[0.28, 0.18, 0.82]] },
  'host:Printed sign NOIR': plain('NOIR'),
  'host:Printed sign HOST CLUB': plain('HOST CLUB'),
  'hostclub:Printed sign NOIR': plain('NOIR'),
  'hostclub:Printed sign HOST CLUB': plain('HOST CLUB'),
  'hostclub:NOIR main brand graphic': { c: [0.25, 0.12, 0.96, 0.9], L: [['N O I R', 0.4, 0.38], ['HOST CLUB', 0.78, 0.1]] },
  'hostclub:Rose branding left panel': { c: [0.08, 0.55, 0.92, 0.95], L: [['NOIR', 0.66, 0.17], ['MIDNIGHT LOUNGE', 0.86, 0.05]] },
  'hostclub:NOIR entry guide right': { c: [0.08, 0.06, 0.92, 0.94], L: [['NOIR', 0.17, 0.15], ['HOST CLUB', 0.4, 0.075], ['深夜営業', 0.55, 0.09], ['受付はこちら', 0.73, 0.075], ['ENTRANCE ←', 0.87, 0.055]], rules: [[0.29, 0.2, 0.8]] },
  'hostclub:NOIR vertical building sign': plain('NOIR'),
  'hostclub:Hostclub vertical small': plain('ホストクラブ'),
  'hostclub:Neighbor tenant sign 0': plain('居酒屋'),
  'hostclub:Neighbor tenant sign 1': plain('無料案内'),
  'hostclub:Neighbor tenant sign 2': plain('BAR'),
  'hostclub:Neighbor tenant sign 3': plain('ホテル'),
  'karaoke:Neighbor sign left': plain('海鮮酒場'),
  'karaoke:Main karaoke shop sign': { c: [0.05, 0.1, 0.95, 0.9], L: [['カラオケ', 0.36, 0.46], ['深夜歌館 / MIDNIGHT VOICE', 0.8, 0.12]] },
  'karaoke:Vertical karaoke tower': plain('カラオケ'),
  'karaoke:24H all night': plain('24H'),
  'karaoke:Reception desk front label': plain('受付'),
  'karaoke:Reception wall sign': { c: [0.04, 0.1, 0.96, 0.9], L: [['カラオケ  深夜歌館', 0.38, 0.27], ['MIDNIGHT VOICE', 0.78, 0.12]] },
  'karaoke:Rate board reception': { c: [0.04, 0.1, 0.96, 0.9], L: [['料金 / 深夜フリータイム', 0.3, 0.17], ['ドリンクバー付き', 0.7, 0.17]] },
  'karaoke:Room status board': { c: [0.05, 0.05, 0.95, 0.95], L: [['空室案内', 0.22, 0.2], ['ROOM  01  02', 0.52, 0.16], ['03  04  05', 0.8, 0.16]] },
  'karaoke:POS blue UI': { c: [0.06, 0.08, 0.94, 0.92], L: [['受付', 0.34, 0.25], ['01  02  03', 0.72, 0.16]] },
  'karaoke:POS blue UI.001': { c: [0.06, 0.08, 0.94, 0.92], L: [['受付', 0.34, 0.25], ['01  02  03', 0.72, 0.16]] },
  'karaoke:Room direction': plain('ROOM 01–12 →'),
  'karaoke:Drink machine label': { c: [0.04, 0.1, 0.96, 0.9], L: [['DRINK BAR', 0.36, 0.26], ['ソフトドリンク', 0.72, 0.2]] },
  'karaoke:Left menu sign': { c: [0.04, 0.08, 0.96, 0.92], L: [['ドリンクバー', 0.33, 0.34], ['おかわり自由', 0.73, 0.28]] },
  'karaoke:Side corner karaoke': { c: [0.04, 0.1, 0.96, 0.9], L: [['カラオケ 深夜歌館', 0.38, 0.27], ['MIDNIGHT VOICE', 0.8, 0.12]] },
  'karaoke:Corner tall blue sign': plain('カラオケ'),
  'karaoke:External A-board rate': { c: [0.07, 0.05, 0.93, 0.95], L: [['料金', 0.15, 0.09], ['朝まで', 0.4, 0.06], ['歌い放題', 0.6, 0.055]] },
  'karaoke:Original karaoke score UI': {
    parts: [
      { c: [0.035, 0.07, 0.62, 0.19], L: [['MIDNIGHT VOICE 採点結果', 0.13, 0.075, { x: 0.05, align: 'left' }]] },
      { c: [0.045, 0.23, 0.34, 0.53], L: [['92.4', 0.33, 0.16, { x: 0.06, align: 'left' }], ['POINTS', 0.48, 0.055, { x: 0.06, align: 'left' }]] },
      { c: [0.04, 0.69, 0.42, 0.84], L: [['次の曲を予約 ♪', 0.765, 0.06, { x: 0.05, align: 'left' }]] },
    ],
  },
  'karaoke:Distant shop sign -13.4': plain('夜光商店'),
  'karaoke:Side street tenant 18': plain('居酒屋'),
  'karaoke:Side street tenant 17.5': plain('深夜営業'),
  'konbini:Original NIGHT MART white center logo': { c: [0.05, 0.04, 0.95, 0.84], L: [['NIGHT', 0.27, 0.36], ['MART', 0.63, 0.36]] },
  'kpark:Park entrance placard': { c: [0.02, 0.06, 0.98, 0.94], L: [['夜海公園', 0.4, 0.36], ['YAKAI PARK', 0.78, 0.14]] },
  'park:Park entrance placard': { c: [0.02, 0.06, 0.98, 0.94], L: [['夜海公園', 0.4, 0.36], ['YAKAI PARK', 0.78, 0.14]] },
  'rouge:Printed sign CLUB': plain('CLUB'),
  'rouge:Printed sign ROUGE': plain('ROUGE'),
  'rouge:Adjacent tenant sign 0': plain('BAR'),
  'rouge:Adjacent tenant sign 1': plain('案内所'),
  'rouge:Adjacent tenant sign 2': plain('居酒屋'),
  'rouge:Adjacent tenant sign 3': plain('ホテル'),
  'rouge:ROUGE horizontal brand': { c: [0.05, 0.1, 0.95, 0.92], L: [['R O U G E', 0.42, 0.4], ['CLUB / MIDNIGHT', 0.8, 0.1]] },
  'snack:Vintage printed bottle label 0': { c: [0.07, 0.2, 0.915, 0.56], bg: [216, 198, 152], L: [['むぎ', 0.4, 0.24]] },
  'snack:Vintage printed bottle label 1': { c: [0.1, 0.18, 0.9, 0.62], L: [['WHISKY', 0.4, 0.2]] },
  'snack:Vintage printed bottle label 2': { c: [0.1, 0.18, 0.9, 0.62], L: [['芋', 0.4, 0.26]] },
  'snack:Vintage printed bottle label 3': { c: [0.1, 0.18, 0.9, 0.62], L: [['角', 0.4, 0.26]] },
  'snack:Vintage printed bottle label 4': { c: [0.1, 0.18, 0.9, 0.62], L: [['酒', 0.4, 0.26]] },
  'snack:Vintage printed bottle label 5': { c: [0.1, 0.18, 0.9, 0.62], L: [['ボトル', 0.4, 0.24]] },
  'snack:Retro karaoke CRT screen texture': { c: [0.04, 0.08, 0.96, 0.94], L: [['カラオケ', 0.28, 0.17, { col: 'sample' }], ['次の曲を選んでね', 0.55, 0.11, { col: 'sample' }], ['♪ 予約受付中 ♪', 0.8, 0.11, { col: 'sample' }]] },
  'snack:Old drinks menu printed texture': { c: [0.08, 0.05, 0.92, 0.95], L: [['お品書き', 0.12, 0.11], ['ビール', 0.3, 0.085], ['ウイスキー', 0.42, 0.085], ['焼酎', 0.54, 0.085], ['おつまみ', 0.66, 0.085], ['カラオケ', 0.78, 0.085]] },
  'snack:Enka song poster printed texture': { c: [0.08, 0.05, 0.92, 0.95], L: [['昭和歌謡', 0.15, 0.13, { col: 'sample' }], ['懐かしの', 0.33, 0.085, { col: 'sample' }], ['名曲', 0.45, 0.085, { col: 'sample' }], ['カラオケ大会', 0.58, 0.085, { col: 'sample' }]] },
  'snack:Calendar 1989 printed texture': {
    c: [0.08, 0.05, 0.92, 0.95],
    L: [['11月', 0.12, 0.15], ['日 月 火 水 木', 0.31, 0.085], ['1  2  3  4  5', 0.43, 0.085], ['6  7  8  9  10', 0.55, 0.085], ['11 12 13 14', 0.67, 0.085], ['15 16 17 18', 0.79, 0.085]],
  },
  'streamer:Pixel game capture': { parts: [{ c: [0.01, 0.01, 0.32, 0.1], L: [['DEEP CITY // DISTRICT 07', 0.045, 0.04, { x: 0.02, align: 'left' }]] }, { c: [0.75, 0.9, 0.99, 0.99], L: [['WASD / MOVE', 0.95, 0.035, { x: 0.97, align: 'right' }]] }] },
  'streamer:Upper studio dashboard': { parts: [{ c: [0.01, 0.01, 0.45, 0.08], L: [['MIDNIGHT CONTROL  /  LIVE STUDIO', 0.045, 0.04, { x: 0.02, align: 'left' }]] }] },
  'studentroom:Design software screen': { c: [0.15, 0.24, 0.56, 0.41], L: [['夜海不夜城', 0.325, 0.11, { x: 0.16, align: 'left' }]] },
  'studentroom:Original graphic poster 0': { c: [0.02, 0.02, 0.6, 0.09], L: [['FORM / VOID', 0.055, 0.045, { x: 0.04, align: 'left' }]] },
  'studentroom:Original graphic poster 1': { parts: [{ c: [0.02, 0.02, 0.7, 0.09], L: [['AFTER HOURS', 0.055, 0.045, { x: 0.04, align: 'left' }]] }, { c: [0.02, 0.88, 0.6, 0.96], L: [['NIGHT / 02:48', 0.92, 0.035, { x: 0.04, align: 'left' }]] }] },
  'studentroom:Original graphic poster 2': { parts: [{ c: [0.02, 0.02, 0.7, 0.09], L: [['TYPE STUDY', 0.055, 0.045, { x: 0.04, align: 'left' }]] }, { c: [0.02, 0.18, 0.98, 0.5], L: [['Aa', 0.32, 0.2, { x: 0.04, align: 'left' }], ['どこにもない形', 0.44, 0.05, { x: 0.04, align: 'left' }]] }] },
  'studentroom:Original graphic poster 3': { parts: [{ c: [0.02, 0.02, 0.8, 0.12], L: [['海域の余白', 0.065, 0.05, { x: 0.04, align: 'left' }]] }, { c: [0.02, 0.74, 0.8, 0.82], L: [['VISUAL LANGUAGE', 0.78, 0.035, { x: 0.04, align: 'left' }]] }] },
  'taxi:Left office block photo texture': { c: [0.02, 0.8, 0.98, 0.99], L: [['深夜薬局', 0.895, 0.14]] },
  'taxi:Blue parking board': { c: [0.1, 0.06, 0.9, 0.94], L: [['P', 0.3, 0.4], ['24H', 0.66, 0.18], ['空車', 0.86, 0.18]] },
  'taxi:Large red restaurant menu': { parts: [{ c: [0.06, 0.04, 0.94, 0.17], L: [['深夜食堂', 0.1, 0.11]] }, { c: [0.06, 0.2, 0.94, 0.55], L: [['潮路', 0.38, 0.3]] }, { c: [0.06, 0.84, 0.94, 0.97], L: [['午前五時まで営業', 0.905, 0.075]] }] },
  'taxi:Side vertical menu': plain('海鮮酒場'),
  'taxi:Restaurant name board': plain('深夜食堂  潮路'),
  'taxi:White vertical tenant sign': plain('潮路ビル'),
  'taxi:White and olive building tenant sign': { c: [0.05, 0.08, 0.95, 0.92], L: [['NIGHT', 0.32, 0.36], ['LOUNGE →', 0.72, 0.3]] },
  'taxi:Right building header': plain('MIDNIGHT ARCADE'),
  'taxi:Red illuminated smartphone shop': { c: [0.05, 0.08, 0.95, 0.92], L: [['夜光商店', 0.42, 0.46], ['YAKO STORE 24H', 0.8, 0.17]] },
  'taxi:Directory board': { c: [0.08, 0.05, 0.92, 0.95], L: [['案内', 0.2, 0.22], ['2F', 0.52, 0.2], ['1F', 0.8, 0.2]] },
  'taxi:Stencil タクシー': { c: [0.02, 0.15, 0.98, 0.85], L: [['タクシー', 0.5, 0.42]] },
  'taxi:Printed sign TAXI': plain('TAXI'),
  'taxi:Printed sign のりば': plain('のりば'),
  'undertow:Neighbor tenant left': plain('海鳴ビル'),
  'undertow:Neighbor tenant right': plain('深夜営業'),
  'undertow:Studio brand': { c: [0.022, 0.3, 0.98, 0.7], L: [['UNDERTOW / STUDIO', 0.51, 0.3]] },
  'undertow:B1 directional sign': { c: [0.06, 0.06, 0.94, 0.94], L: [['B1', 0.38, 0.46], ['REHEARSAL', 0.8, 0.11]] },
  'undertow:Studio door overhead': plain('STUDIO 01 →'),
  'undertow:Gig poster example': { c: [0.06, 0.04, 0.94, 0.96], L: [['NIGHT', 0.18, 0.1], ['STAGE', 0.33, 0.1], ['REHEARSAL', 0.64, 0.05], ['24:00', 0.81, 0.075]] },
  'undertow:Abstract LED live wall': { c: [0.265, 0.37, 0.735, 0.73], L: [['UNDERTOW', 0.5, 0.12], ['LIVE HALL', 0.65, 0.04]] },
  // ビルの壁の絵（256×256）の名前の帯：枠の線の内側だけぬりなおす（帯の上下は枠の線の行・2026-12-13 に測った）
  'assets:B11_Parking_Garage facade': { c: [0.02, 0.7129, 0.98, 0.7832], L: [['P', 0.7461, 0.0641]] },
  'assets:B02_Tile_Office facade': { c: [0.02, 0.7363, 0.98, 0.7988], L: [['テナント', 0.7656, 0.0577]] },
  'assets:B04_Apartment facade': { c: [0.02, 0.8184, 0.98, 0.8535], L: [['マンション', 0.8340, 0.0352]] },
  'assets:B12_Closed_Shop facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['営業時間外', 0.7051, 0.0737]] },
  'assets:B15_Concrete_Annex facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['第二ビル', 0.7051, 0.0737]] },
  'assets:B07_Laundry facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['コインランドリー', 0.7051, 0.0737]] },
  'assets:B10_Arcade facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['GAME CENTER', 0.7051, 0.0737]] },
  'assets:B05_Small_Hotel facade': { c: [0.02, 0.7793, 0.98, 0.8262], L: [['HOTEL', 0.8008, 0.0448]] },
  'assets:B01_Narrow_Tenant facade': { c: [0.02, 0.7871, 0.98, 0.8340], L: [['雑居ビル', 0.8086, 0.0448]] },
  'assets:B03_Glass_Tower facade': { c: [0.02, 0.8457, 0.98, 0.8730], L: [['NIGHT PLAZA', 0.8574, 0.0288]] },
  'assets:B13_Bar facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['BAR ABYSS', 0.7051, 0.0737]] },
  'assets:B09_Ramen_Shop facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['潮風ラーメン', 0.7051, 0.0737]] },
  'assets:B14_Slim_Mixed_Use facade': { c: [0.02, 0.8301, 0.98, 0.8613], L: [['NIGHT BLDG', 0.8438, 0.0320]] },
  'assets:B06_Department_Store facade': { c: [0.02, 0.8145, 0.98, 0.8535], L: [['深海百貨', 0.8320, 0.0384]] },
  'assets:B08_Drugstore facade': { c: [0.02, 0.6660, 0.98, 0.7480], L: [['深夜薬局', 0.7051, 0.0737]] },
  // 自販機の中の缶：5列×3段の白いラベルに1字（缶ごとに色がちがうので、色は缶ごとに測る）
  'street:Luminous drink display': { own: true, parts: [
    { c: [0.0938, 0.1068, 0.1680, 0.1641], L: [['泡', 0.1354, 0.0417]] },
    { c: [0.2734, 0.1068, 0.3477, 0.1641], L: [['茶', 0.1354, 0.0417]] },
    { c: [0.4531, 0.1068, 0.5273, 0.1641], L: [['茶', 0.1354, 0.0417]] },
    { c: [0.6328, 0.1068, 0.7070, 0.1641], L: [['水', 0.1354, 0.0417]] },
    { c: [0.8125, 0.1068, 0.8867, 0.1641], L: [['珈', 0.1354, 0.0417]] },
    { c: [0.0938, 0.3984, 0.1680, 0.4557], L: [['水', 0.4271, 0.0417]] },
    { c: [0.2734, 0.3984, 0.3477, 0.4557], L: [['泡', 0.4271, 0.0417]] },
    { c: [0.4531, 0.3984, 0.5273, 0.4557], L: [['泡', 0.4271, 0.0417]] },
    { c: [0.6328, 0.3984, 0.7070, 0.4557], L: [['海', 0.4271, 0.0417]] },
    { c: [0.8125, 0.3984, 0.8867, 0.4557], L: [['水', 0.4271, 0.0417]] },
    { c: [0.0938, 0.6901, 0.1680, 0.7474], L: [['茶', 0.7188, 0.0417]] },
    { c: [0.2734, 0.6901, 0.3477, 0.7474], L: [['海', 0.7188, 0.0417]] },
    { c: [0.4531, 0.6901, 0.5273, 0.7474], L: [['茶', 0.7188, 0.0417]] },
    { c: [0.6328, 0.6901, 0.7070, 0.7474], L: [['海', 0.7188, 0.0417]] },
    { c: [0.8125, 0.6901, 0.8867, 0.7474], L: [['珈', 0.7188, 0.0417]] },
  ] },
  'hostclub:Host club vertical small': plain('ホストクラブ'),
  'karaoke:Distant shop sign -19.2': plain('夜光商店'),
};
// 名前にことばが入っている看板（Printed sign 〇〇 / Product label 〇〇）
function specOf(kit, name) {
  const s = SPECS[`${kit}:${name}`];
  if (s) return s;
  let m = /^Printed sign (.+?)(\.\d+)?$/.exec(name);
  if (m) return plain(m[1]);
  m = /^Product label (.+?)(\.\d+)?$/.exec(name);
  if (m) return { c: [0.03, 0.085, 0.97, 0.28], L: [[m[1], 0.18, 0.15]] }; // 上の白い帯は残す
  return null;
}

// ---------- 色を測る ----------
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
function colorsIn(g, x0, y0, x1, y1) {
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const d = g.getImageData(x0, y0, w, h).data;
  const bins = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    let b = bins.get(k);
    if (!b) bins.set(k, (b = { n: 0, r: 0, g: 0, b: 0 }));
    b.n++;
    b.r += d[i];
    b.g += d[i + 1];
    b.b += d[i + 2];
  }
  // 近い色のまとまりで数える（ざらつきで色が散っても地の色が1番になるように）
  const list = [...bins.values()].map((b) => ({ n: b.n, c: [b.r / b.n, b.g / b.n, b.b / b.n] }));
  const score = (c) => list.reduce((s, o) => s + (dist(o.c, c) < 48 ? o.n : 0), 0);
  list.sort((a, b) => b.n - a.n);
  let bg = list[0];
  let best = -1;
  for (const o of list.slice(0, 12)) {
    const sc = score(o.c);
    if (sc > best) [best, bg] = [sc, o];
  }
  // まとまりの中で、いちばん多い色そのもの（字のふちのにじみで地が暗くならないように）
  {
    const near = list.filter((o) => dist(o.c, bg.c) < 48);
    const top = near.reduce((a, o) => (o.n > a.n ? o : a), bg);
    const ring = near.filter((o) => dist(o.c, top.c) < 20);
    const n = ring.reduce((a, o) => a + o.n, 0);
    bg = { n, c: [0, 1, 2].map((j) => ring.reduce((a, o) => a + o.c[j] * o.n, 0) / n) };
  }
  let fg = null;
  best = -1;
  for (const o of list) {
    if (dist(o.c, bg.c) < 140) continue;
    const sc = score(o.c);
    if (sc > best) [best, fg] = [sc, o];
  }
  // 地のざらつき（地の色に近い点のばらつき）
  let s2 = 0;
  let n2 = 0;
  // （1点ごとに配列を作らない：読みこみ中のメモリのむだを減らす。計算は前と同じ）
  const [br, bgg, bb] = bg.c;
  const bm = (br + bgg + bb) / 3;
  const near = (i) => Math.abs(d[i] - br) + Math.abs(d[i + 1] - bgg) + Math.abs(d[i + 2] - bb) < 48;
  for (let i = 0; i < d.length; i += 4) {
    if (near(i)) {
      s2 += (d[i] + d[i + 1] + d[i + 2]) / 3 - bm;
      n2++;
    }
  }
  let v = 0;
  const mean = s2 / Math.max(1, n2);
  for (let i = 0; i < d.length; i += 4) {
    if (near(i)) v += ((d[i] + d[i + 1] + d[i + 2]) / 3 - bm - mean) ** 2;
  }
  const grain = Math.min(14, Math.sqrt(v / Math.max(1, n2)));
  const fgC = fg ? fg.c : (bg.c[0] + bg.c[1] + bg.c[2]) / 3 > 128 ? [20, 20, 20] : [245, 240, 225];
  return { bg: bg.c, fg: fgC, grain };
}
const css = (c) => (typeof c === 'string' ? c : `rgb(${c.map((v) => Math.round(v)).join(',')})`);

// ---------- 描き直す ----------
function fitFont(g, text, px, maxW) {
  let s = px;
  g.font = `${s}px sans-serif`;
  const w = measureSign(g, text);
  if (w > maxW && w > 0) s = Math.max(4, (s * maxW) / w);
  g.font = `${s}px sans-serif`;
  return s;
}
function paintPart(g, W, H, part, sample, edge) {
  const [cx0, cy0, cx1, cy1] = part.c;
  const X0 = Math.round(cx0 * W);
  const Y0 = Math.round(cy0 * H);
  const X1 = Math.round(cx1 * W);
  const Y1 = Math.round(cy1 * H);
  const col = colorsIn(g, X0, Y0, X1, Y1);
  const bg = part.bg || sample.bg || col.bg;
  const fg = part.fg || sample.fg || col.fg;
  // col: 'sample' の行は、その行のところの元の字の色を、ぬる前に拾っておく
  const lineCol = (part.L || []).map(([, y, s, o = {}]) => {
    if (o.col !== 'sample') return null;
    const c = colorsIn(g, X0, Math.max(Y0, Math.round((y - s * 0.6) * H)), X1, Math.min(Y1, Math.round((y + s * 0.6) * H)));
    return dist(c.fg, bg) > 90 ? css(c.fg) : null;
  });
  // 地をぬる（横じまのシャッターは、行ごとに左はしの色で）
  if (part.stripes) {
    const left = g.getImageData(Math.max(0, X0 - 2), Y0, 1, Y1 - Y0).data;
    for (let y = Y0; y < Y1; y++) {
      const i = (y - Y0) * 4;
      g.fillStyle = `rgb(${left[i]},${left[i + 1]},${left[i + 2]})`;
      g.fillRect(X0, y, X1 - X0, 1);
    }
  } else {
    g.fillStyle = css(bg);
    g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    if (col.grain > 1.5 && !part.bg) {
      const id = g.getImageData(X0, Y0, X1 - X0, Y1 - Y0);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const k = (Math.random() - 0.5) * col.grain * 2.4;
        d[i] += k;
        d[i + 1] += k;
        d[i + 2] += k;
      }
      g.putImageData(id, X0, Y0);
    }
  }
  const fgCss = css(fg);
  // 線
  for (const [y, x0, x1] of part.rules || []) {
    g.globalAlpha = 0.5;
    g.fillStyle = fgCss;
    g.fillRect(x0 * W, y * H - Math.max(1, H * 0.004), (x1 - x0) * W, Math.max(1.5, H * 0.007));
    g.globalAlpha = 1;
  }
  g.textBaseline = 'middle';
  // 縦書き
  if (part.v) {
    const chars = [...fix(part.v)];
    const [vy0, vy1] = part.vy || [cy0 + 0.02, cy1 - 0.02];
    const step = ((vy1 - vy0) * H) / chars.length;
    // かざぐるまの字は字面が字の枠いっぱいなので、1字ぶんの間（step）より大きくしない（字が重ならないように）
    const size = Math.min((X1 - X0) * 0.95, step * 0.98 * GROW, step * 1.02);
    g.font = `${size}px sans-serif`;
    g.textAlign = 'center';
    g.fillStyle = fgCss;
    const at = (i) => vy0 * H + step * (i + 0.5);
    fillSignColumn(g, chars, (X0 + X1) / 2, chars.map((_, i) => at(i)), BOLD);
  }
  (part.L || []).forEach(([t0, y, s, o = {}], li) => {
    const t = fix(t0);
    const align = o.align || 'center';
    const x = (o.x ?? (cx0 + cx1) / 2) * W;
    const maxW = (o.w ?? (cx1 - cx0) * 0.92) * W;
    fitFont(g, t, s * H * GROW, maxW);
    g.textAlign = align;
    g.fillStyle = lineCol[li] || (o.col === 'edge' ? css(edge) : o.col && o.col !== 'fg' && o.col !== 'sample' ? o.col : fgCss);
    fillSign(g, t, x, y * H, BOLD);
  });
}
function repaintImage(img, spec) {
  const w0 = img.width;
  const h0 = img.height;
  const k = Math.max(1, Math.min(4, Math.floor((LOWMEM ? 512 : 1024) / Math.max(w0, h0)))); // スマホは小さめに描く
  const W = w0 * k;
  const H = h0 * k;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false; // 地のざらつきをぼかさない
  g.drawImage(img, 0, 0, W, H);
  g.imageSmoothingEnabled = true;
  const e = g.getImageData(Math.max(0, Math.floor(W * 0.012)), Math.floor(H / 2), 1, 1).data; // 枠の色
  const edge = [e[0], e[1], e[2]];
  let parts = spec.parts;
  if (spec.plain != null) {
    // 枠の内側いっぱいに1行。縦長なら縦書き
    const ins = Math.min(W, H) * 0.12;
    const c4 = [ins / W, ins / H, 1 - ins / W, 1 - ins / H];
    parts = H > W * 1.4 ? [{ c: c4, v: spec.plain }] : [{ c: c4, L: [[spec.plain, 0.5, 0.58]] }];
  }
  parts = parts || [spec];
  // 色は最初の範囲から測る（範囲どうしで色をそろえる）
  const [a0, b0, a1, b1] = parts[0].c;
  const sample = parts.length > 1 && !spec.own ? colorsIn(g, Math.round(a0 * W), Math.round(b0 * H), Math.round(a1 * W), Math.round(b1 * H)) : {};
  for (const p of parts) paintPart(g, W, H, p, spec.own ? {} : parts.length > 1 ? { fg: spec.fg || sample.fg } : { fg: spec.fg, bg: spec.bg }, edge);
  return c;
}

const done = new Map(); // 「模型:材質」→ 描き直した絵（同じ看板は、何度読みこんでも1回だけ描く）
export const repainted = []; // 確かめ用：[名前, 元の絵, 描き直した絵]
export const seen = new Set(); // 確かめ用：読みこんだ模型の「模型:材質」すべて
export function repaintSigns(root, kit) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || !m.map || !m.map.image) continue;
      const name = m.name || `#${m.map.name || ''}`; // 名前の無い材質は、絵の名前（#_tex_10 など）で探す
      seen.add(`${kit}:${name}`);
      const spec = specOf(kit, name);
      if (!spec) continue;
      const src = m.map;
      const key = `${kit}:${name}`;
      let tex = done.get(key);
      if (!tex) {
        try {
          const cv = repaintImage(src.image, spec);
          tex = new THREE.CanvasTexture(cv);
          tex.flipY = src.flipY;
          tex.colorSpace = src.colorSpace;
          tex.wrapS = src.wrapS;
          tex.wrapT = src.wrapT;
          tex.magFilter = THREE.LinearFilter;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.anisotropy = 8;
          tex.offset.copy(src.offset);
          tex.repeat.copy(src.repeat);
          tex.channel = src.channel;
          done.set(key, tex);
          if (!LOWMEM) repainted.push([key, src.image, cv]); // 確かめ用（スマホでは元の絵を持ちつづけない）
        } catch (e) {
          console.warn('[signRepaint] 描き直せなかった', key, e);
          continue;
        }
      }
      if (m.emissiveMap && m.emissiveMap.image === src.image) m.emissiveMap = tex;
      m.map = tex;
      m.needsUpdate = true;
    }
  });
}
