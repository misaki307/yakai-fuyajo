// =============================================================
//  生き物一覧（図鑑データ）
//
//  新しい生き物を増やすときは、下の CREATURES に1ブロック足すだけ。
//  - model: Tripo→Blenderで作った .glb を models/ に置いてパスを書く。
//           null のあいだは body の「仮モデル」で表示される。
//  - yaw:   GLBの正面が進む向きとずれていたら回す（ラジアン）。
//  - clips: 空 {} のとき → GLBの中の動きを全部まとめて1本のループとして流す。
//           Blenderで「Idle」「Swim」など動きを分けたら名前を対応づける。
//  - 文章（personality / lines / notes）は仮のテキスト。自由に書き換えてOK。
// =============================================================

// 小さな生き物の種類の名前（エサの「誘引対象」の説明に使う）
export const ATTRACT_LABEL = {
  gold_surgeon: '黄色い小魚（キイロハギ）',
  clownfish: 'オレンジ色の小魚（クマノミ）',
  blue_tang: '青い小魚（ナンヨウハギ）',
  neon_wrasse: '緑色の小魚（ベラ）',
  shrimp: '小さなエビ',
};

// エサの種類：深夜の食べもの（models/assets/food.glb ＝ Yakai_Night_Food-2.blend。絵は food_icons/）
//  名前・誘引対象は Yakai_Food_UI の food-data.js（最新版）に合わせた
//  name：短い名前（ボタン）/ fullName：くわしい名前 / model：food.glb の中の名前 / color：小さな丸・光の色
//  attracts：とくに集まる小さな生き物（sealife.js の種類。遠くからでも気づく。ほかの子は近くの子だけ）
//    ゲームの海にいない「白い・赤い・ピンクの小魚」は、色の近い魚に置きかえた（青＝ナンヨウハギ、オレンジ＝クマノミ、緑＝ベラ）
export const FOODS = [
  { id: 'yakisoba', name: '焼きそば', fullName: '濃厚ソース焼きそば', model: 'F01_yakisoba', color: '#c8683a', attracts: 'gold_surgeon' },
  { id: 'popsicle', name: '棒アイス', fullName: 'ソーダ棒アイス', model: 'F02_popsicle', color: '#7ad8ff', attracts: 'blue_tang' },
  { id: 'jiro', name: '二郎系ラーメン', fullName: 'もやし野菜マシマシ二郎系ラーメン', model: 'F03_jiro', color: '#f0d890', attracts: 'clownfish' },
  { id: 'pasta', name: 'ナポリタン', fullName: '濃厚ナポリタン', model: 'F04_pasta', color: '#e8603a', attracts: 'clownfish' },
  { id: 'energy', name: 'エナジードリンク', fullName: 'MIDNIGHT ENERGY（深夜充電）', model: 'F06_energy', color: '#4a8aff', attracts: 'gold_surgeon' },
  { id: 'burger', name: 'ハンバーガー', fullName: 'ダブルチーズバーガー', model: 'F07_burger', color: '#d8a050', attracts: 'shrimp' },
  { id: 'chips', name: 'ポテチ', fullName: 'ポテトチップス うすしお味', model: 'F08_chips', color: '#ffe0a0', attracts: 'neon_wrasse' },
  { id: 'karaage', name: 'からあげ', fullName: 'からあげ', model: 'F12_karaage', color: '#d98a3a', attracts: 'shrimp' },
  { id: 'tonkotsu', name: '家系ラーメン', fullName: '締めの家系ラーメン', model: 'F13_tonkotsu', color: '#f4e4c0', attracts: 'gold_surgeon' },
  { id: 'champagne', name: 'シャンパン', fullName: 'シャンパン', model: 'F14_champagne', color: '#ffe680', attracts: 'neon_wrasse' },
  { id: 'chocolate', name: 'チョコレート', fullName: '高級チョコレート', model: 'F15_chocolate', color: '#8a4a2a', attracts: 'shrimp' },
  { id: 'tequila', name: 'テキーラ', fullName: 'テキーラ', model: 'F16_tequila', color: '#f0c050', attracts: 'blue_tang' },
  { id: 'fruit', name: 'フルーツ盛り', fullName: 'フルーツ盛り', model: 'F17_fruit', color: '#ff7a5a', attracts: 'neon_wrasse' },
  { id: 'coffee', name: '缶コーヒー', fullName: '夜海珈琲 無糖缶コーヒー', model: 'F18_coffee', color: '#c8a070', attracts: 'gold_surgeon' },
  { id: 'katsu', name: 'カツサンド', fullName: 'カツサンド', model: 'F19_katsu', color: '#e0a860', attracts: 'shrimp' },
  { id: 'fries', name: 'ポテト', fullName: '山盛りフライドポテト', model: 'F20_fries', color: '#ffd04a', attracts: 'gold_surgeon' },
  { id: 'cola', name: 'コーラ', fullName: 'コーラ（炭酸飲料）', model: 'F21_cola', color: '#ff4a4a', attracts: 'clownfish' },
  { id: 'parfait', name: 'パフェ', fullName: 'チョコレートパフェ', model: 'F22_parfait', color: '#ffb0d0', attracts: 'neon_wrasse' },
  { id: 'nuts', name: 'ミックスナッツ', fullName: 'ミックスナッツ', model: 'F23_nuts', color: '#b8803a', attracts: 'shrimp' },
  { id: 'cup_yakisoba', name: 'カップ焼きそば', fullName: 'カップ焼きそば', model: 'F24_cup_yakisoba', color: '#e84a3a', attracts: 'gold_surgeon' },
].map((f) => ({ ...f, icon: `models/assets/food_icons/${f.model}.png`, size: f.size || 0.45, target: ATTRACT_LABEL[f.attracts] || '周囲の生き物' }));

// 観察ノートの共通の項目（生き物ごとに notes で文章を上書きできる）
export const NOTE_KEYS = [
  { key: 'fed_like', label: '好物を食べた' },
  { key: 'fav_food', label: '大好物を食べて、とっておきのよろこび方を見せた' },
  { key: 'fed_dislike', label: '嫌いなエサを出された' },
  { key: 'pet_happy', label: '撫でられて喜んだ' },
  { key: 'pet_angry', label: '撫ですぎて怒った' },
  // { key: 'talk', label: '話しかけた' }, // 生き物は話さないので、はずした（2026-12）
  { key: 'sleep', label: '眠っているところを見た' },
  { key: 'photo', label: '撮影した' },
  { key: 'hangout', label: 'たまり場で過ごしているところを見た' },
  { key: 'hungry', label: 'お腹を空かせているところを見た' },
  { key: 'sleepy', label: '眠そうにしているところを見た' },
];

// ---------- 種類（いちばんよく見かける姿）----------
const SPECIES = [
  {
    id: 'kyaba_umiushi',
    name: 'キャバ嬢ウミウシ',
    base: 'ウミウシ',
    human: 'キャバクラのキャスト',
    area: 'kyaba',
    body: 'nudibranch',
    habitat: 'floor',
    size: 0.35, // 本物：ウミウシ 5〜15cm → ゲーム 0.35m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.5,
    colors: { main: '#ff7fc4', sub: '#fff0f6', accent: '#ffcf5a' },
    active: [0, 4],
    likes: ['fruit', 'champagne'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['jiro'],
    petTolerance: 12,
    personality: 'フリルを揺らして相手の気を引く。誰にでも優しいが本心は見せない。',
    lines: {
      greet: ['いらっしゃいませ〜♡', 'はじめまして？'],
      talk: ['フリル、かわいいでしょ？', '指名してくれたら嬉しいな〜', 'ここだけの話ね……'],
      fed_like: ['え、シャンパン！？　ありがと〜！'],
      fed_dislike: ['ごめんね、揚げ物はちょっと……'],
      pet: ['くすぐったい〜'],
      angry: ['……お触りは禁止です。'],
      sleepy: ['アフター無理……'],
    },
    // たまり場ですること（act。場所は js/world/stage.js の SPOTS）：dj / guard / orbit / sway / sweep / drunk / taxi / rock / sing / loiter / smoke / serve / stream / hop / guitar / cruise / study。chance = ひと休みのたびに広場へ行く確率
    hangout: { act: 'sway', chance: 0.5, time: [25, 50], label: 'ソファの横で客を待っている' },
    notes: { pet_happy: '撫でられるとフリルを大きく揺らす。', hangout: 'CLUB ROUGEの手前の席の横で、入ってくる人に向かってフリルを揺らしている。' },
    model: 'models/nudibranch.glb',
    yaw: -Math.PI / 2, // GLBの正面がずれていたらここで回す（ラジアン。Math.PI/2 = 90°）
    clips: {},
  },
  {
    id: 'konbini_yadokari',
    name: 'コンビニヤドカリ',
    base: 'ヤドカリ',
    human: 'コンビニの新人店員',
    area: 'konbini',
    body: 'hermit',
    habitat: 'floor',
    size: 0.39, // 本物：ヤドカリ 10〜15cm → ゲーム 0.39m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.8,
    traits: ['hides'], // 驚くと殻に引きこもる
    colors: { main: '#ff7a3d', sub: '#f4fbff', accent: '#2fa86a' },
    active: [0, 5],
    likes: ['karaage'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['tequila'],
    petTolerance: 3,
    personality: '入って3日目の新人。驚くとすぐ殻（制服）に引きこもる。',
    lines: {
      greet: ['い、いらっしゃいませっ！', 'あっ、お、お疲れさまです！'],
      talk: ['レジ打ち、まだ慣れなくて……', 'からあげ、揚げたてです！', '店長には内緒でお願いします……'],
      fed_like: ['廃棄じゃないやつだ……！'],
      fed_dislike: ['み、未成年なので……'],
      pet: ['ひゃっ……！'],
      angry: ['（殻にこもってしまった）'],
      sleepy: ['夜勤明け……'],
    },
    // たまり場ですること（act。場所は js/world/stage.js の SPOTS）：dj / guard / orbit / sway / sweep / drunk / taxi / rock / sing / loiter / smoke / serve / stream / hop / guitar / cruise / study。chance = ひと休みのたびに広場へ行く確率
    hangout: { act: 'sweep', chance: 0.5, time: [25, 50], label: 'NIGHT MART の通路を掃除している' },
    notes: { pet_angry: '警戒すると殻に引きこもる。', hangout: 'NIGHT MART の通路を行ったり来たり掃いて、端に着くたびにお辞儀する。' },
    model: 'models/hermit.glb',
    yaw: -Math.PI / 2, // GLBの正面がずれていたらここで回す（ラジアン。Math.PI/2 = 90°）
    clips: {},
  },
  {
    id: 'dj_shiomaneki',
    name: 'DJシオマネキ',
    base: 'シオマネキ',
    human: 'クラブのDJ',
    area: 'dj',
    body: 'crab',
    habitat: 'floor',
    size: 0.28, // 本物：シオマネキ はさみまで 8cm → ゲーム 0.28m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.6,
    colors: { main: '#3d7bff', sub: '#1a1a2a', accent: '#ff2bd6' },
    active: [0, 5],
    likes: ['tequila', 'energy'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['coffee'],
    petTolerance: 7,
    personality: '大きいほうのハサミでスクラッチする。演奏が始まると周りの生き物が集まってくる。',
    lines: {
      greet: ['Yo。', 'フロア、温まってるよ。'],
      talk: ['このハサミ、片方だけデカいのは仕様。', '次の曲で上げるから。', '朝までノンストップ。'],
      fed_like: ['エナジー補給、サンキュ。'],
      fed_dislike: ['DJブースは飲食禁止。'],
      pet: ['ヘッドホン、ずらさないで。'],
      angry: ['音、止めんなよ。'],
      sleepy: ['……クローズ。'],
    },
    // たまり場ですること（act。場所は js/world/stage.js の SPOTS）：dj / guard / orbit / sway / sweep / drunk / taxi / rock / sing / loiter / smoke / serve / stream / hop / guitar / cruise / study。chance = ひと休みのたびに広場へ行く確率
    hangout: { act: 'dj', chance: 0.95, time: [120, 240], start: 1, label: 'DJブースで回している' }, // ほとんどずっとブースにいる
    notes: { hangout: 'クラブ ABYSS のDJブースで、ハサミを振ってノっている。' },
    model: 'models/dj_crab.glb',
    yaw: -Math.PI / 2, // GLBの正面がずれていたらここで回す（ラジアン。Math.PI/2 = 90°）
    clips: {},
  },
  {
    id: 'bodyguard_shako',
    name: 'ボディガードシャコ',
    base: 'シャコ',
    human: 'クラブの用心棒',
    area: 'dj',
    body: 'mantis',
    habitat: 'floor',
    size: 0.55, // 本物：シャコ 15〜30cm → ゲーム 0.55m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.9,
    colors: { main: '#38b86a', sub: '#ff4a3a', accent: '#111111' },
    active: [0, 5],
    likes: ['burger'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['parfait'],
    petTolerance: 5,
    personality: '音楽街のクラブ ABYSS の入口を守る。パンチは銃弾並みの速さだが、ふだんは静か。',
    lines: {
      greet: ['身分証。', '……通っていい。'],
      talk: ['中で揉め事は起こすな。', 'サングラスは外さない主義だ。', '昔は路地裏にいた。'],
      fed_like: ['……いただこう。'],
      fed_dislike: ['勤務中だ。'],
      pet: ['……。'],
      angry: ['（パンチの構え）'],
      sleepy: ['……交代の時間だ。'],
    },
    // たまり場ですること（act。場所は js/world/stage.js の SPOTS）：dj / guard / orbit / sway / sweep / drunk / taxi / rock / sing / loiter / smoke / serve / stream / hop / guitar / cruise / study。chance = ひと休みのたびに広場へ行く確率
    hangout: { act: 'guard', chance: 0.6, time: [30, 60], label: 'クラブ ABYSS の入口に立っている' },
    notes: { hangout: 'クラブ ABYSS の入口のロープの横に立って見張り、ときどき空中にパンチを打つ。' },
    model: 'models/mantis.glb',
    yaw: 0, // GLBの正面がずれていたらここで回す（ラジアン。Math.PI/2 = 90°）
    clips: {},
  },
  {
    id: 'host_kouika',
    name: 'ホストコウイカ',
    base: 'コウイカ',
    human: 'ホスト',
    area: 'host',
    body: 'cuttlefish',
    habitat: 'swim',
    size: 0.63, // 本物：コウイカ 20〜50cm → ゲーム 0.63m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 1.0,
    colors: { main: '#c9a2ff', sub: '#2a1838', accent: '#ffcc33' },
    active: [0, 5],
    likes: ['champagne', 'chocolate'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['chips'],
    petTolerance: 10,
    personality: '体の色を変えて相手を口説く。営業トークが止まらない。',
    lines: {
      greet: ['姫、来てくれたんだ。', 'え、初めまして？　運命じゃん。'],
      talk: ['今日いちばん会いたかった。', 'このあと時間ある？', '俺、ナンバーワンになるから見てて。'],
      fed_like: ['シャンパンいただきました〜！'],
      fed_dislike: ['え、それ俺に？　……ありがと。'],
      pet: ['手、あったかいね。'],
      angry: ['ちょ、髪型崩れるって。'],
      sleepy: ['アフター行けない……'],
    },
    // たまり場ですること（act。場所は js/world/stage.js の SPOTS）：dj / guard / orbit / sway / sweep / drunk / taxi / rock / sing / loiter / smoke / serve / stream / hop / guitar / cruise / study。chance = ひと休みのたびに広場へ行く確率
    hangout: { act: 'orbit', chance: 0.85, time: [40, 80], label: 'シャンパンタワーを回っている' },
    notes: { fed_like: 'シャンパンを出されると体の色が変わる。', hangout: 'シャンパンタワーのまわりを泳ぎ、ときどき止まってポーズを決める。' },
    model: 'models/cuttlefish.glb',
    yaw: 0, // GLBの正面がずれていたらここで回す（ラジアン。Math.PI/2 = 90°）
    clips: {},
  },
  {
    id: 'yopparai_tako',
    name: '酔っ払いタコ',
    base: 'マダコ',
    human: '酔っ払い',
    area: 'roji',
    body: 'octopus',
    habitat: 'floor',
    size: 0.95, // 本物：マダコ 腕を広げて 60cm〜1m → ゲーム 0.95m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.35,
    colors: { main: '#e2483a', sub: '#ff9a9a', accent: '#f4f4f4' },
    active: [0, 3.5],
    likes: ['tonkotsu'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['energy'],
    petTolerance: 15,
    personality: '8本の腕をゆっくり動かす。3時半を過ぎると路地裏で寝てしまう。',
    lines: {
      greet: ['お〜、にいちゃん、ねえちゃん！', 'もう一軒いこ〜'],
      talk: ['終電？　とっくにないよ〜', 'うち、どっちだっけ……', 'タクシー……タクシーどこ……'],
      fed_like: ['しめはこれだよね〜'],
      fed_dislike: ['もう飲めない……'],
      pet: ['えへへ〜'],
      angry: ['……うっぷ'],
      sleepy: ['zzz……'],
    },
    // たまり場ですること（act。場所は js/world/stage.js の SPOTS）：dj / guard / orbit / sway / sweep / drunk / taxi / rock / sing / loiter / smoke / serve / stream / hop / guitar / cruise / study。chance = ひと休みのたびに広場へ行く確率
    hangout: { act: 'drunk', chance: 0.6, time: [30, 60], label: '自販機の前で酔いつぶれている' },
    notes: { sleep: '3時半を過ぎると路地裏で眠ってしまう。', hangout: '路地を千鳥足で歩き、自販機の前で横になって寝てしまう。' },
    model: 'models/yoidako.glb',
    yaw: -Math.PI / 2, // GLBの正面がずれていたらここで回す（ラジアン。Math.PI/2 = 90°）
    clips: {},
  },
  {
    id: 'snack_coelacanth',
    name: 'スナックママシーラカンス',
    base: 'シーラカンス',
    human: 'スナックのママ',
    area: 'snack',
    body: 'shark',
    habitat: 'swim',
    size: 1.8, // 本物：シーラカンス 1.5〜2m → ゲーム 1.8m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.45,
    colors: { main: '#2a4a8a', sub: '#c8d8ff', accent: '#b89aff' },
    active: [0, 5],
    likes: ['pasta'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['energy'],
    petTolerance: 9,
    personality: '路地のスナック花月を何十年も続けているママ。煙管をくゆらせ、酔いつぶれた子の面倒も見る。',
    lines: {
      greet: ['あら、いらっしゃい。', '見ない顔ね。座んなさい。'],
      talk: ['生きた化石？　年齢不詳って言いなさい。', 'この街のことなら、だいたい見てきたわよ。', 'タコちゃん、また寝てるわね……'],
      fed_like: ['気が利くじゃない。'],
      fed_dislike: ['うちはそういう店じゃないの。'],
      pet: ['あらあら。'],
      angry: ['……ツケにしとくわよ。'],
      sleepy: ['看板にするわね……'],
    },
    hangout: { act: 'smoke', chance: 0.6, time: [30, 60], label: 'カウンターの中で一服している' },
    notes: { hangout: 'スナック花月のカウンターの中で煙をくゆらせ、入ってきた客に声をかける。' },
    model: 'models/coelacanth.glb',
    yaw: 0,
    clips: {},
  },
  {
    id: 'karaoke_kujira',
    name: 'カラオケマッコウクジラ',
    base: 'マッコウクジラ',
    human: 'カラオケ好きの常連客',
    area: 'dj',
    body: 'shark',
    habitat: 'swim',
    size: 8, // 本物：マッコウクジラ（オス）16m ほど → ゲーム 8m（本物の大きさだと大きすぎたので半分に。それでもいちばん大きい）
    speed: 0.7,
    colors: { main: '#3a3a8a', sub: '#e8e0f0', accent: '#ff7ac8' },
    active: [0, 5],
    likes: ['fries'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['chips'],
    petTolerance: 20,
    personality: 'カラオケ 深夜歌館の常連。マイクを握ると離さない。カチカチと響く声は何キロ先まで届く。',
    lines: {
      greet: ['お、一緒に歌う？', '次、オレの番ね！'],
      talk: ['十八番、聴いてく？', 'マッコウクジラはね、カチカチ鳴いて仲間と話すの。', 'あと一曲だけ！　あと一曲だけ！'],
      fed_like: ['ノド潤った〜！'],
      fed_dislike: ['歌う前はちょっと……'],
      pet: ['ビブラート出ちゃう〜'],
      angry: ['マイク取らないで！'],
      sleepy: ['声、枯れた……'],
    },
    giant: true, // 本物の大きさの巨大な子：道や店には入らず、ビルより高いところを回る（creature.js の giant）
    hangout: { act: 'serenade', chance: 1, time: [60, 120], label: 'カラオケ 深夜歌館の上を、うたいながらゆっくり回っている' },
    notes: { hangout: 'カラオケ 深夜歌館の上の海を、大きな輪を描いて回る。ときどき体をそらせて、低い声でうたう。' },
    model: 'models/karaoke_whale.glb',
    yaw: Math.PI,
    clips: {},
  },
  {
    id: 'punk_shirowani',
    name: 'パンクシロワニ',
    base: 'シロワニ',
    human: 'バンドマン',
    area: 'konbini',
    body: 'shark',
    habitat: 'swim',
    size: 1.6,
    speed: 1.0,
    colors: { main: '#4a2a4a', sub: '#ffd23a', accent: '#c8c8d8' },
    active: [0, 5],
    likes: ['karaage', 'burger'], // 先頭が大好物
    dislikes: ['fruit'],
    petTolerance: 4,
    personality: 'サメのフードをかぶったワニ。ライブ帰りにコンビニ前でたむろする。見た目より人懐っこい。',
    lines: {
      greet: ['……あ？', 'なに見てんだよ。'],
      talk: ['シロワニってサメなんだよ。ワニじゃねえ。', '今度ライブ来いよ。', 'からあげ、半分やるよ。'],
      fed_like: ['……サンキュ。'],
      fed_dislike: ['オレ肉食なんだけど。'],
      pet: ['フード触んな。……まあいいけど。'],
      angry: ['ガルルル……'],
      sleepy: ['リハ早えんだよな……'],
    },
    hangout: { act: 'loiter', chance: 0.6, time: [30, 60], label: '駐車場でたむろしている' },
    notes: { hangout: '駐車場の車の上でだらっと浮かび、近づくとこちらをにらむ。' },
    model: 'models/punk_shark.glb',
    yaw: 0,
    clips: {},
  },
  {
    id: 'taxi_kame',
    name: 'タクシーガメ',
    base: 'アオウミガメ',
    human: 'タクシー運転手',
    area: 'taxi',
    body: 'turtle',
    habitat: 'swim',
    size: 1.1, // 本物：アオウミガメ 甲羅 1m ほど → ゲーム 1.1m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 1.1,
    colors: { main: '#ffd23a', sub: '#6a8a4a', accent: '#1a1a1a' },
    active: [0, 5],
    likes: ['coffee', 'katsu'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['tequila'],
    petTolerance: 10,
    personality: '甲羅がタクシー。ゆっくりだけど道は誰より詳しい。終電を逃した生き物を家まで運ぶ。',
    lines: {
      greet: ['どちらまで？', '空車ですよ。'],
      talk: ['この街は、海に沈む前から走ってます。', '近道？　ありますよ。', '深夜料金、ちょっとだけ高くなります。'],
      fed_like: ['休憩にちょうどいい。'],
      fed_dislike: ['運転中なんで。'],
      pet: ['甲羅、ワックスかけたばかりで。'],
      angry: ['……回送にします。'],
      sleepy: ['今日はもう上がり……'],
    },
    hangout: { act: 'taxi', chance: 0.6, time: [35, 70], label: '乗り場で客を待っている' },
    notes: { hangout: '乗り場の先頭で客を待ち、ときどき大通りの端まで流して戻ってくる。' },
    model: 'models/taxi_turtle.glb',
    yaw: Math.PI,
    clips: {},
  },
  {
    id: 'mama_tatsu',
    name: 'ベビーカータツノオトシゴ',
    base: 'タツノオトシゴ',
    human: '子連れで終電を逃した親',
    area: 'taxi',
    body: 'octopus',
    habitat: 'floor',
    size: 0.5, // 本物：タツノオトシゴ 10〜30cm → ゲーム 0.5m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.5,
    colors: { main: '#ff9a6a', sub: '#ff7ac8', accent: '#6a3a8a' },
    active: [0, 5],
    likes: ['popsicle'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['tequila'],
    petTolerance: 6,
    personality: 'しっぽでベビーカーを押している。子どもたちがやっと寝たので、起こさないよう小声で話す。',
    lines: {
      greet: ['しーっ……やっと寝たとこなの。', 'こんばんは。（小声）'],
      talk: ['タクシー、なかなか来ないわね……', 'この子たち、さっきまで大泣きで。', '髪？　カーラー巻いたまま出てきちゃった。'],
      fed_like: ['ありがとう、何も食べてなかったの。'],
      fed_dislike: ['子どもの前だから……'],
      pet: ['ふふ、私まで寝ちゃいそう。'],
      angry: ['起きちゃうでしょ……！'],
      sleepy: ['……（ベビーカーにもたれて寝ている）'],
    },
    hangout: { act: 'rock', chance: 0.6, time: [35, 70], label: 'タクシーを待ちながら子どもをあやしている' },
    notes: { hangout: '「TAXIのりば」の柱の横でベビーカーを前後にゆらし、ときどきため息をつく。' },
    model: 'models/seahorse.glb',
    yaw: Math.PI,
    clips: {},
  },
  {
    id: 'bartender_ashika',
    name: 'バーテンダーアシカ',
    base: 'アシカ',
    human: 'バーのバーテンダー',
    area: 'roji', // 路地裏の BAR Nocturne のマスター（2026-12-12 ホストクラブから移った）
    body: 'shark',
    habitat: 'floor',
    size: 2.2, // 本物：アシカ 2〜2.5m → ゲーム 2.2m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.8,
    colors: { main: '#d8d0c0', sub: '#1a1a1a', accent: '#c83a8a' },
    active: [0, 5],
    likes: ['tequila', 'nuts'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['burger'],
    petTolerance: 8,
    personality: 'BAR Nocturne のマスター。グラスを鼻先にのせて運べる元ショー出身。常連の好みは全部おぼえている。',
    lines: {
      greet: ['いらっしゃいませ。お飲み物は？', 'いつもので？'],
      talk: ['グラス、落としたことないんですよ。', '昔は水族館でショーに出てました。', '今夜は静かな曲にしましょうか。'],
      fed_like: ['お客様から？　光栄です。'],
      fed_dislike: ['カウンターは揚げ物NGで……'],
      pet: ['オウッ。……失礼しました。'],
      angry: ['グラスがこぼれます！'],
      sleepy: ['ラストオーダーです……'],
    },
    hangout: { act: 'serve', spot: 'bartend', chance: 1, time: [90, 160], label: 'バー Nocturne のカウンターの中にいる' },
    notes: { hangout: 'カウンターの中を右へ左へ行き来して、止まるたびに客へ会釈する。' },
    model: 'models/sealion.glb',
    yaw: 0,
    clips: {},
  },
  {
    id: 'haishin_rakko',
    name: '配信者ラッコ',
    base: 'ラッコ',
    human: 'ゲーム配信者',
    area: 'jutaku',
    body: 'otter',
    habitat: 'swim',
    size: 1.3, // 本物：ラッコ 1.2〜1.5m → ゲーム 1.3m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.6,
    colors: { main: '#6a4a3a', sub: '#2ad0d8', accent: '#d83a2a' },
    active: [0, 5],
    likes: ['chips', 'cola'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['coffee'],
    petTolerance: 7,
    personality: '仰向けに浮かんだまま朝までゲーム配信。コーラとポテチはコンビニで調達。リアクションが大きい。',
    lines: {
      greet: ['あ、いま配信中なんで映っちゃいますよ〜', 'どうも〜！　コメントありがとう〜'],
      talk: ['うわっ、今の見た！？', 'ここ、Wi-Fi弱いんだよな……', '同接、あと3人で100人！'],
      fed_like: ['差し入れきた〜！　スパチャより嬉しい！'],
      fed_dislike: ['配信中は飲まない派で……'],
      pet: ['ちょ、手元ブレる！'],
      angry: ['いま大事なとこだから！！'],
      sleepy: ['……寝落ち配信になってる……'],
    },
    hangout: { act: 'stream', chance: 0.6, time: [35, 70], label: '配信部屋で配信している' },
    notes: { hangout: '住宅街のマンションの配信部屋で、ゲーミングチェアに浮かんでゲーム配信。ときどき大声でリアクションする。' },
    model: 'models/otter.glb',
    yaw: Math.PI,
    clips: {},
  },
  {
    id: 'maid_kaeru',
    name: 'メイドカエル',
    base: 'ヤドクガエル',
    human: 'コンカフェのメイド',
    area: 'konbini',
    body: 'octopus',
    habitat: 'floor',
    size: 0.22, // 本物：ヤドクガエル 2〜5cm → ゲーム 0.22m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.9,
    colors: { main: '#8a3ab8', sub: '#ff4a8a', accent: '#ffd0e8' },
    active: [0, 5],
    likes: ['parfait'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['jiro'],
    petTolerance: 9,
    personality: 'ハートのストローのパフェを運ぶメイド。ぴょんと跳ねるたびにフリルが揺れる。色は派手だけど毒はない（たぶん）。商業街、コンビニの向かいのコンカフェ「Lily Drop」で働いている。',
    lines: {
      greet: ['おかえりなさいませ、ご主人さま♡', 'おかえりなさいませ〜！'],
      talk: ['おいしくな〜れ、萌え萌えきゅん♡', 'パフェ、溶けちゃう前にどうぞ！', 'この色？　天然です♡'],
      fed_like: ['きゃっ、ご主人さまからのプレゼント！'],
      fed_dislike: ['メイドは揚げ物NGなんです〜'],
      pet: ['ケロッ♡'],
      angry: ['お触りは別料金です！'],
      sleepy: ['お見送りの時間です……'],
    },
    hangout: { act: 'hop', chance: 0.6, time: [35, 70], label: 'Lily Drop のテーブルを回ってパフェを運んでいる' },
    notes: { hangout: 'コンカフェ Lily Drop のテーブルとカウンターを順にぴょんぴょん跳ねて回り、止まるたびに客席を向く。' },
    model: 'models/maid_frog.glb',
    yaw: -Math.PI / 2,
    clips: {},
  },
  {
    id: 'penguin_bandman',
    name: 'バンドマンペンギン',
    base: 'イワトビペンギン',
    human: 'ギタリスト',
    area: 'dj',
    body: 'octopus',
    habitat: 'floor',
    size: 0.74, // 本物：イワトビペンギン 55cm → ゲーム 0.74m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.7,
    colors: { main: '#3a2a4a', sub: '#f4f4f4', accent: '#ffb02a' },
    active: [0, 5],
    likes: ['yakisoba'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['fruit'],
    petTolerance: 5,
    personality: '黄色い冠羽を逆立てたギタリスト。DJブースの横で勝手にギターを鳴らす。陸ではよちよち、ステージでは別人。',
    lines: {
      greet: ['イェー！', 'ロックしてるか！'],
      talk: ['次の曲、速いぞ！', 'この髪？　生まれつきだ。', 'アンプ、もっと上げてくれ！'],
      fed_like: ['ロックな差し入れだぜ！'],
      fed_dislike: ['おにぎりはライブ後に食う。'],
      pet: ['冠羽はさわるな、セットが崩れる。'],
      angry: ['ギター振り回すぞ！'],
      sleepy: ['アンコールは……明日……'],
    },
    hangout: { act: 'guitar', chance: 0.6, time: [35, 70], label: 'ステージでギターを弾いている' },
    notes: { hangout: '野外ステージのDJブースの横でギターをかき鳴らし、ときどきジャンプする。' },
    model: 'models/penguin.glb',
    yaw: -Math.PI / 2,
    clips: {},
  },
  {
    id: 'maguro_dekotora',
    name: 'デコトラマグロ',
    base: 'クロマグロ',
    human: '長距離トラックの運転手',
    area: 'highway',
    body: 'shark',
    habitat: 'swim',
    size: 3.0, // 本物：クロマグロ 最大 3m → ゲーム 3.0m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 1.6,
    colors: { main: '#2a3a6a', sub: '#c8d0e0', accent: '#ffc83a' },
    active: [0, 5],
    likes: ['jiro'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['parfait'],
    petTolerance: 8,
    personality: '電飾ぎらぎらのデコトラ。止まると息ができないので、ひと晩じゅう高速道路を行ったり来たりしている。',
    lines: {
      greet: ['おう、乗ってくか！', 'どいたどいた〜！'],
      talk: ['止まったら死んじまうんだ、マグロだからな。', 'この電飾、ぜんぶ自腹よ。', '築地の頃からこの道を走ってる。'],
      fed_like: ['これがいちばんの燃料よ！'],
      fed_dislike: ['運転中は飲まねえ！'],
      pet: ['荷台の絵、いいだろ？'],
      angry: ['クラクション鳴らすぞ！'],
      sleepy: ['……仮眠……（でも泳いでいる）'],
    },
    hangout: { act: 'cruise', chance: 0.6, time: [35, 70], label: '高速道路を流している' },
    notes: { hangout: '線路ぞいの高速道路を上り・下りで行ったり来たりして、ときどき止まってひと休みする。' },
    model: 'models/tuna_truck.glb',
    yaw: 0,
    clips: {},
  },
  {
    id: 'nautilus_gakusei',
    name: '美大生オウムガイ',
    base: 'オウムガイ',
    human: '徹夜で課題をする美大生',
    area: 'jutaku',
    body: 'octopus',
    habitat: 'floor',
    size: 0.47, // 本物：オウムガイ 20cm → ゲーム 0.47m（1m 以上は本物の大きさ、小さい子は √ でちぢめる）
    speed: 0.5,
    colors: { main: '#2a2a2a', sub: '#e8e8e8', accent: '#d82a2a' },
    active: [0, 5],
    likes: ['energy', 'cup_yakisoba'], // 先頭が大好物（food-data.js の好物）
    dislikes: ['tequila'],
    petTolerance: 6,
    personality: 'ヘッドホンをして、締め切り前の課題をノートパソコンで作っている。ときどき寝落ちして、はっと起きる。',
    lines: {
      greet: ['あ……どうも。（ヘッドホンをずらす）', '締め切り、朝9時なんです……'],
      talk: ['この殻の模様、黄金比なんですよ。', 'デッサンより3Dのほうが好きで。', 'あと少し……あと少しで終わる……'],
      fed_like: ['夜食……！　ありがとうございます……'],
      fed_dislike: ['お酒は作業がにぶるので……'],
      pet: ['殻、つるつるでしょ。'],
      angry: ['データ飛んだらどうするんですか！'],
      sleepy: ['……（キーボードに突っ伏している）'],
    },
    hangout: { act: 'study', chance: 0.6, time: [35, 70], label: 'アパートの部屋で課題をしている' },
    notes: { hangout: '住宅街のアパートの1階の部屋で、机のノートパソコンに向かい、うとうとしては、はっと目を覚ます。' },
    model: 'models/nautilus.glb',
    yaw: Math.PI,
    clips: {},
  },
];

// 種類ごとの性別（いちばんよく見かける姿）と、図鑑に書く「性別の豆知識」
const SEX = {
  kyaba_umiushi: ['雌雄同体', 'ウミウシはオスとメスの両方の体を持っている。'],
  konbini_yadokari: ['オス', ''],
  dj_shiomaneki: ['オス', 'シオマネキのハサミが片方だけ大きいのはオスだけ。メスは両方とも小さい。'],
  bodyguard_shako: ['オス', ''],
  host_kouika: ['オス', 'コウイカのオスは、体の色を次々に変えてメスに言い寄る。'],
  yopparai_tako: ['オス', ''],
  snack_coelacanth: ['メス', 'シーラカンスはお腹の中で卵をかえして、子どもを産む。'],
  karaoke_kujira: ['オス', 'マッコウクジラはオスのほうがずっと大きい（オス 16m・メス 11m ほど）。'],
  punk_shirowani: ['オス', ''],
  taxi_kame: ['オス', ''],
  mama_tatsu: ['メス', 'タツノオトシゴは、オスのお腹の袋で子どもを育てる。'],
  bartender_ashika: ['オス', ''],
  haishin_rakko: ['オス', ''],
  maid_kaeru: ['メス', ''],
  penguin_bandman: ['オス', ''],
  maguro_dekotora: ['オス', ''],
  nautilus_gakusei: ['メス', ''],
};
for (const s of SPECIES) {
  s.species = s.id;
  s.tag = '';
  s.sex = SEX[s.id]?.[0] || '不明';
  s.sexNote = SEX[s.id]?.[1] || '';
  s.desc = 'この街でいちばんよく見かける姿。';
}

// ---------- 個体差（同じ種類の、ほかの個体）----------
// of：どの種類か。tag：名前のうしろに付く呼び名。scale：大きさ（1 = ふつう）
// look：色と模様  hue（色相を回す。ラジアン）/ sat（あざやかさ）/ light（明るさ）/
//                 pattern（'dots' 水玉 / 'stripes' しま / 'patch' まだら）/ patternColor / patternAmount
// home：たまり場が無い子が暮らす場所（'alley' 路地 / 'taxi' 大通り / 店の id。無ければエリアの街の道）
// hangout：たまり場（spot で、stage.js の SPOTS のほかの位置を選べる）。null なら歩きまわるだけ
// lines / notes / personality：書いたものだけ、種類のものを上書き
const INDIVIDUALS = [
  {
    id: 'kyaba_umiushi_blue',
    of: 'kyaba_umiushi',
    tag: 'ブルー',
    sex: '雌雄同体',
    scale: 0.85,
    look: { hue: 2.6, sat: 1.15, pattern: 'dots', patternColor: '#ffffff', patternAmount: 0.75 },
    desc: '青い体に白い水玉。ひとまわり小さい。',
    personality: '店に入ったばかりの新人。先輩のフリルの揺らし方をこっそりまねしている。',
    lines: { greet: ['い、いらっしゃいませ……！', 'はじめまして、です。'], talk: ['先輩みたいに揺れたいな。', '水玉、地毛なんです。'] },
    hangout: { act: 'sway', spot: 'sway_b', chance: 0.5, time: [25, 50], label: '奥の席の横で客を待っている' },
  },
  {
    id: 'maid_kaeru_cobalt',
    of: 'maid_kaeru',
    tag: 'コバルト',
    sex: 'メス',
    scale: 0.9,
    look: { hue: 1.3, sat: 1.45, light: 0.95, pattern: 'dots', patternColor: '#101018', patternAmount: 0.8 },
    desc: '青い体に黒い水玉（コバルトヤドクガエルの色）。',
    personality: 'メイドカエルの後輩。テーブルを先輩と反対まわりで回る。',
    hangout: { act: 'hop', spot: 'hop_b', chance: 0.6, time: [35, 70], label: '反対まわりでパフェを運んでいる' },
  },
  {
    id: 'host_kouika_gold',
    of: 'host_kouika',
    tag: 'ゴールド',
    sex: 'オス',
    scale: 1.3,
    look: { hue: 2.9, sat: 1.4, light: 1.15, pattern: 'stripes', patternColor: '#fff0a0', patternAmount: 0.55 },
    desc: '金色の縞。ほかのコウイカよりひとまわり大きい（ナンバーワン）。',
    personality: '店のナンバーワン。タワーの上のほうをゆっくり回って、下の後輩を見張っている。',
    lines: { greet: ['ようこそ、NOIRへ。'], talk: ['ナンバーワンは、泳ぐ高さも違うんだ。', '金の縞は、努力の証。'] },
    hangout: { act: 'orbit', spot: 'orbit_b', chance: 0.85, time: [40, 80], label: 'タワーの上を回っている' },
  },
  {
    id: 'yopparai_tako_chibi',
    of: 'yopparai_tako',
    tag: 'ちび',
    sex: 'メス',
    scale: 0.65,
    look: { hue: -0.45, sat: 1.15, light: 1.1, pattern: 'patch', patternColor: '#fff2c0', patternAmount: 0.5 },
    desc: 'オレンジ色にまだら模様。小さいのに、よく飲む。',
    personality: '酔っ払いタコの飲み仲間。小さいのでゴミ箱の横で丸くなって寝る。',
    lines: { greet: ['ひっく。……だれ？'], talk: ['もう一軒だけ……', 'ちいさくても、のめるもん。'] },
    hangout: { act: 'drunk', spot: 'drunk_b', chance: 0.6, time: [30, 60], label: 'ゴミ箱の横で丸くなっている' },
  },
  {
    id: 'nautilus_gakusei_shima',
    of: 'nautilus_gakusei',
    tag: 'しま',
    sex: 'オス',
    scale: 1.15,
    look: { light: 0.85, pattern: 'stripes', patternColor: '#c8442a', patternAmount: 0.7 },
    desc: '赤茶色の太い縞。少し大きめ。',
    personality: '美大生オウムガイの同級生。課題はもう終わっていて、近所の公園をぶらぶらしている。',
    lines: { talk: ['ぼくはもう提出したよ。', '縞の数で年がわかるんだ。'] },
    area: 'jutaku',
    home: 'park',
    hangout: null,
  },
  {
    id: 'taxi_kame_kuro',
    of: 'taxi_kame',
    tag: '個人タクシー',
    sex: 'メス',
    scale: 1.25,
    look: { sat: 0.25, light: 0.5 },
    desc: '黒い甲羅の大きなカメ。個人タクシー。',
    personality: '黒塗りの個人タクシー。乗り場の2番目で、静かに順番を待つ。',
    lines: { greet: ['どちらまで。'], talk: ['個人でやって、もう30年。', '前のカメさんが出たら、うちの番。'] },
    hangout: { act: 'taxi', spot: 'taxi_b', chance: 0.6, time: [35, 70], label: '乗り場の2番目で待っている' },
  },
  {
    id: 'mama_tatsu_papa',
    of: 'mama_tatsu',
    tag: 'パパ',
    sex: 'オス',
    scale: 1.05,
    look: { hue: 2.4, sat: 0.9 },
    desc: '青っぽい色。お腹の袋に、まだ生まれていない子どもがいる。',
    personality: 'ママの隣でタクシーを待つパパ。タツノオトシゴはオスがお腹で子どもを育てる。',
    lines: { greet: ['こんばんは。（お腹をさすっている）'], talk: ['この中に、もうすぐ生まれる子がいるんです。', 'ママには休んでてもらわないと。'] },
    hangout: { act: 'rock', spot: 'rock_b', chance: 0.6, time: [35, 70], label: 'ママの隣でタクシーを待っている' },
  },
  {
    id: 'konbini_yadokari_mini',
    of: 'konbini_yadokari',
    tag: 'みどり',
    sex: 'メス',
    scale: 0.7,
    look: { hue: 1.9, sat: 1.1 },
    desc: '緑色の小さなヤドカリ。殻はまだぶかぶか。',
    personality: 'コンビニのアルバイト。殻が大きすぎて、ときどき引きずって歩く。',
    lines: { greet: ['いらっしゃいませー！'], talk: ['この殻、店長のおさがりなんです。'] },
    hangout: null,
  },
  {
    id: 'punk_shirowani_mesu',
    of: 'punk_shirowani',
    tag: 'メス',
    sex: 'メス',
    scale: 1.2,
    look: { hue: 0.9, pattern: 'stripes', patternColor: '#ff4fd8', patternAmount: 0.5 },
    desc: 'ピンクの縞のフード。ほかのシロワニより大きい（シロワニはメスのほうが大きい）。',
    personality: 'バンドのベース担当。ライブのあとは、路地裏のバー Nocturne のカウンターで一杯やる。',
    lines: { greet: ['……なに？　飲みに来たの？'], talk: ['ベースはね、海の底みたいな音がするの。', 'ここのマスター、選曲がいいんだ。'] },
    area: 'roji',
    hangout: { act: 'smoke', spot: 'barseat', chance: 0.7, time: [40, 80], label: 'バー Nocturne のカウンターで一杯やっている' },
    notes: { hangout: 'バー Nocturne のカウンター席で、グラスを前にゆらゆら浮かんでいる。' },
  },
  {
    id: 'haishin_rakko_kodomo',
    of: 'haishin_rakko',
    tag: 'こども',
    sex: 'メス',
    scale: 0.6,
    look: { light: 1.3, sat: 0.7 },
    desc: '明るい毛色の小さなラッコ。配信者ラッコの妹。',
    personality: 'お兄ちゃんの配信に映りたくて、駐車場のまわりをついて回る。',
    lines: { greet: ['こんばんはー！'], talk: ['お兄ちゃんのチャンネル、登録してね！'] },
    hangout: null,
  },
  {
    id: 'penguin_bandman_hina',
    of: 'penguin_bandman',
    tag: 'ひな',
    sex: 'オス',
    scale: 0.55,
    look: { sat: 0.15, light: 1.25, pattern: 'patch', patternColor: '#9a9aa8', patternAmount: 0.4 },
    desc: '灰色のふわふわの羽。まだ冠羽が生えそろっていない。',
    personality: 'ライブハウス UNDERTOW のステージで、毎晩こっそりリハーサルしている。',
    lines: { greet: ['ピィ！'], talk: ['ぼくもいつか、あのステージに立つんだ。', 'いまは UNDERTOW で練習中！'] },
    hangout: { act: 'guitar', spot: 'rehearse', chance: 0.7, time: [35, 70], label: 'ライブハウス UNDERTOW のステージでリハーサルしている' },
  },
];

// 大好物（likes の先頭）を食べたときの、その子だけのリアクション
//  motion：体の動き（creature.js の FAV_MOTION）/ emote：頭の上のマーク / label：画面に出す説明（話さないので、ようすを書く）
const FAV_REACTION = {
  kyaba_umiushi: { motion: 'spin', emote: 'heart', label: '今夜のご褒美に、くるくる回ってよろこんでいる' },
  konbini_yadokari: { motion: 'bounce', emote: 'heart', label: '殻ごとぴょんぴょん跳ねて、よろこんでいる' },
  dj_shiomaneki: { motion: 'headbang', emote: 'note', label: 'テンションMAX。ビートに合わせて大きなはさみを振り上げている' },
  bodyguard_shako: { motion: 'flex', emote: 'star', label: '腹ごしらえして、胸を張って力こぶを見せつけている' },
  host_kouika: { motion: 'flash', emote: 'star', label: '乾杯気分で、ぴかぴか光りながら高速で回っている' },
  yopparai_tako: { motion: 'sway', emote: 'heart', label: 'シメの一杯に大満足。ふらふら揺れながら、ばんざいしている' },
  snack_coelacanth: { motion: 'waltz', emote: 'note', label: '懐かしい味に目を細め、ゆったりワルツを踊るように回っている' },
  karaoke_kujira: { motion: 'rise', emote: 'note', label: '歌の合間のポテトに、ひと声うたいながら、ゆっくり浮かび上がっていく' },
  taxi_kame: { motion: 'nod', emote: 'heart', label: '一服してほっとしたように、ゆっくりうなずいている' },
  mama_tatsu: { motion: 'rock', emote: 'heart', label: '子どもが寝たすきに、ゆらゆらベビーカーを揺らしてひと休み' },
  bartender_ashika: { motion: 'shake', emote: 'star', label: 'カクテルを作るみたいに、ひれでシェイクしてみせた' },
  haishin_rakko: { motion: 'roll', emote: 'star', label: '配信のお供を抱えて、仰向けでごろごろ転がっている' },
  maid_kaeru: { motion: 'hop', emote: 'heart', label: '大はしゃぎ。ハートを飛ばしながら、ぴょんぴょん跳ねている' },
  penguin_bandman: { motion: 'jump', emote: 'note', label: 'ライブ後の一皿に、ギターソロみたいにくるっと回ってジャンプした' },
  maguro_dekotora: { motion: 'dash', emote: 'star', label: '山盛りで気合いが入って、ぐるっとひと回り、全速力で泳いでみせた' },
  nautilus_gakusei: { motion: 'flip', emote: 'star', label: '締切前に生き返ったように、くるりと宙返りしている' },
};
for (const sp of SPECIES) sp.favReact = FAV_REACTION[sp.id] || { motion: 'bounce', emote: 'heart', label: 'うれしそうに跳ねている' };

// 出さない種類（データは残しておく。もどすときはここから消す）
//  ・punk_shirowani（パンクシロワニ）：2026-12 にはずした（観察の子・メスの個体・街の住人ぜんぶ）
const RETIRED = new Set(['punk_shirowani']);
for (let i = SPECIES.length - 1; i >= 0; i--) if (RETIRED.has(SPECIES[i].id)) SPECIES.splice(i, 1);
for (let i = INDIVIDUALS.length - 1; i >= 0; i--) if (RETIRED.has(INDIVIDUALS[i].of)) INDIVIDUALS.splice(i, 1);

const byId = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
function expand(v) {
  const b = byId[v.of];
  const scale = v.scale ?? 1;
  return {
    ...b,
    ...v,
    species: b.id,
    size: +(b.size * scale).toFixed(2),
    name: `${b.name}（${v.tag}）`,
    lines: { ...b.lines, ...(v.lines || {}) },
    notes: { ...b.notes, ...(v.notes || {}) },
    hangout: v.hangout ? { ...b.hangout, ...v.hangout } : null,
    sexNote: b.sexNote,
  };
}

// サイトに出る生き物ぜんぶ（種類 ＋ 個体差）。図鑑は種類ごとにまとめて出す
export const CREATURES = [...SPECIES, ...INDIVIDUALS.map(expand)];
export const SPECIES_LIST = SPECIES;

// どの生き物にも使える、お腹が空いた・眠いときのセリフ（lines.hungry / lines.sleepyish が無いとき）
export const NEED_LINES = {
  hungry: ['おなかすいた……', 'なにか食べたいな……', 'ぐう……（お腹が鳴った）'],
  sleepyish: ['ふわぁ……', 'ねむい……', 'まぶたが重い……'],
  full: ['もうおなかいっぱい……', 'いまはいいかな。'],
};

export function creatureById(id) {
  return CREATURES.find((c) => c.id === id);
}

export function foodById(id) {
  return FOODS.find((f) => f.id === id);
}
