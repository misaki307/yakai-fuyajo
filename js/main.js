// =============================================================
//  夜海不夜城 — 全体をつなぐところ
//  URLの後ろに付けられるオプション：
//    ?kiosk=1   展示モード（保存しない／放置で自動観察＋タイトルに戻る）
//    ?time=3.6  夜の時刻を指定して始める（0〜5）
//    ?mobile    パソコンでスマホ版をためす（絵を小さく・横画面の並び。lowmem.js）
// =============================================================
import { LOWMEM, capTextures, freeAfterUpload, reloadOnContextRestore } from './lowmem.js'; // スマホのメモリ節約（いちばん先に読む）
import * as THREE from 'three';
import { AREAS, areaById } from './data/areas.js';
import { CREATURES, NOTE_KEYS, foodById, SPECIES_LIST, FOODS } from './data/creatures.js';
import { TITLES } from './data/residents.js';
import { RetroPipeline } from './world/retroPipeline.js';
import { buildStreamScreens } from './world/streamScreen.js';
import { clearSmoothCache } from './world/smoothTex.js';
import { loadStage, STAGE, DOORS, EMBEDS, LINKS, locAt, locById, areaAt, sceneCovers, embedAt, collideWorld, heightRange, exteriorTop } from './world/stage.js';
import { buildCity } from './world/city.js';
import { buildStreetscape } from './world/streetscape.js';
import { buildSignboards } from './world/signboards.js';
import { buildStickers } from './world/stickers.js';
import { buildTownsfolk } from './world/townsfolk.js';
import { buildFacilities, buildLandmarks, FACILITIES } from './world/landmarks.js';
import { buildFish } from './world/fish.js';
import { buildDeepSea } from './world/deepsea.js';
import { buildJellyfish } from './world/jellyfish.js';
import { buildEncounters } from './world/encounters.js';
import { buildSeabed } from './world/seabed.js';
import { buildPenguins } from './world/penguins.js';
import { buildPatrons } from './world/patrons.js';
import { buildWildlife } from './world/wildlife.js';
import { BUDDY, updateBuddy } from './game/buddy.js';
import { Gamepad, PadFocus } from './game/gamepad.js'; // ゲームコントローラー
import { buildMissions } from './game/missions.js'; // ミッション（左上の札）
import { genreOfArea } from './world/landmarks.js';
import { buildSeaLife, foodPull } from './world/sealife.js';
import { loadGLTF } from './world/glbCache.js';
import './ui/food-picker.js'; // エサを選ぶパネル（Yakai_Food_UI。window.YakaiFoodPicker）
import { PLAZAS, inEmbed, nearestOpen, districtOf } from './world/town.js';
import * as TOWN from './world/town.js';
import { buildWater, fogColorFor } from './world/water.js';
import { makeMood, stepMood } from './world/moods.js'; // 生活圏ごとの海の雰囲気（水の色・光・海底の草）
import { buildMoonlight, MOON_DIR, SURFACE_Y } from './world/moonlight.js';
import { buildWayfinding, placeHub, HUB_COLOR } from './world/wayfind.js';
import { buildNeonField } from './world/neonfield.js';
import { Ambience } from './game/ambience.js';
import { emoteTexture } from './world/textures.js';
import { Creature } from './creatures/creature.js';
import { SaveData } from './game/save.js';
import { Input, CameraRig, bindMovePad } from './game/controls.js';
import { Diver } from './game/diver.js';
import { Hud, toggleFullscreen } from './ui/hud.js';
import { setupPhoneLayout, enterLandscape } from './ui/phoneLayout.js';
import { ControlsGuide } from './ui/guide.js';

const params = new URLSearchParams(location.search);
const KIOSK = params.has('kiosk');
const TOUCH = LOWMEM; // 指で触る端末（?mobile でパソコンからスマホ版をためせる。lowmem.js）
setupPhoneLayout(TOUCH); // スマホは横画面用に並べかえる・縦なら「横にしてね」（js/ui/phoneLayout.js）
const IDLE_TO_DEMO = KIOSK ? 40 : 75; // 何秒さわらないと自動観察になるか
const NIGHT_SECONDS = 30 * 60; // 0:00→5:00 を現実の何秒で進めるか
let hour = params.has('time') ? Math.min(4.99, Math.max(0, parseFloat(params.get('time')) || 0)) : 1.5;

// 読みこみの進みぐあい（「LOADING…」の下に、いまの段階と棒。止まって見えないように）2026-12-18
const LOAD_STEPS = 6;
async function loadStep(i, label) {
  const el = document.getElementById('loading');
  if (!el) return;
  if (!el.querySelector('.ld-bar')) el.innerHTML = '<div class="ld"><div class="ld-t">LOADING…</div><div class="ld-bar"><i></i></div><div class="ld-s"></div></div>';
  el.querySelector('.ld-bar i').style.width = `${Math.round((i / LOAD_STEPS) * 100)}%`;
  el.querySelector('.ld-s').textContent = `${label}（${i}/${LOAD_STEPS - 1}）`;
  if (params.has('memlog')) fetch(`http://localhost:8790/step${i}`, { mode: 'no-cors' }).catch(() => {}); // 確かめ用：段階の時刻をサーバーの記録に残す
  if (params.has('halt') && i >= +params.get('halt')) await new Promise(() => {}); // 確かめ用：その段階で止める（メモリの内訳を測る）
  // 画面に描かせてから続ける（裏のタブでは requestAnimationFrame が来ないので、時間でも進む）
  await Promise.race([new Promise((r) => requestAnimationFrame(() => r())), new Promise((r) => setTimeout(r, 60))]);
}

// ドットフォントが読めてから看板を描く（読めなくても2.5秒で先へ）
await Promise.race([document.fonts.load('22px "DotGothic16"'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});

// ---------- 描画の準備 ----------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
// 画面の解像度：ドットに縮めず、高精細の画面ではそのぶん細かく描く（スマホは軽さのため少し控えめ）
const RES = () => Math.min(devicePixelRatio || 1, TOUCH ? 1.5 : 2);
renderer.setPixelRatio(RES());
renderer.setSize(innerWidth, innerHeight, false);
capTextures(renderer); // スマホは絵を小さくして画面へ送る
reloadOnContextRestore(canvas); // スマホ：WebGL が切れて戻ったら読みなおす（控えを捨てているので）

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0f4452');
scene.fog = new THREE.FogExp2('#0f4452', 0.015);
// 頭上の水と海面：上を見るほど明るい青。その上（SURFACE_Y）に、波打つ海面を下から見たところを描く
//  ・真上のまるい窓（水の中から見ると、空は真上の円の中だけに見える）に、夜空と、波でゆらぐ月
//  ・窓の外は、海面に映った水の中（暗い）と、きらきらした波のふち
//  ・遠くの海面ほど水の色にとける（霧より少し薄く：街の中からでも海面が見える）
//  ・海面には、波で集まった月明かりの網目と明るいまだらが、ゆらゆら形を変えながら流れる（uShimmer で強さ）
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    uHorizon: { value: new THREE.Color() },
    uTop: { value: new THREE.Color('#3aa6c4') },
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uSurf: { value: SURFACE_Y },
    uMoon: { value: MOON_DIR.clone() },
    uShimmer: { value: 1.55 }, // 水面の月明かりのゆらぎの強さ
  },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uHorizon; uniform vec3 uTop; uniform float uTime; uniform vec3 uCam; uniform float uSurf; uniform vec3 uMoon; uniform float uShimmer; varying vec3 vDir;
    float ykCaustic(vec2 p, float t){
      float v = abs(sin(p.x * 1.3 + t * 0.7 + sin(p.y * 0.9 + t * 0.5))) + abs(sin(p.y * 1.1 - t * 0.6 + sin(p.x * 0.8 - t * 0.4)));
      return pow(1.0 - v * 0.5, 6.0);
    }
    // 太めの光のゆらぎ（網目の線を、帯のように太く・やわらかく）
    float ykSoft(vec2 p, float t){
      float v = abs(sin(p.x * 1.3 + t * 0.7 + sin(p.y * 0.9 + t * 0.5))) + abs(sin(p.y * 1.1 - t * 0.6 + sin(p.x * 0.8 - t * 0.4)));
      return pow(1.0 - v * 0.5, 2.4);
    }
    float wave(vec2 p){
      return sin(p.x * 0.09 + uTime * 0.7) * 0.6 + sin(p.y * 0.11 - uTime * 0.55) * 0.5
           + sin((p.x + p.y) * 0.21 + uTime * 1.1) * 0.25 + sin((p.x - p.y * 0.7) * 0.37 - uTime * 1.4) * 0.12;
    }
    void main(){
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);
      vec3 c = mix(uHorizon, uTop, pow(h, 0.8));
      if (d.y > 0.02) {
        float t = (uSurf - uCam.y) / d.y; // 海面までの距離
        vec2 P = uCam.xz + d.xz * t;
        // 波の傾き → 海面の向き（下から見ているので下向き）
        float e = 0.6;
        float hx = wave(P + vec2(e, 0.0)) - wave(P - vec2(e, 0.0));
        float hz = wave(P + vec2(0.0, e)) - wave(P - vec2(0.0, e));
        vec3 n = normalize(vec3(-hx * 0.9, 1.0, -hz * 0.9));
        float cosA = dot(d, n);
        // 真上の窓（水から空気へ光が抜けられる角度：約49°まで）
        float win = smoothstep(0.62, 0.74, cosA);
        vec3 r = refract(d, -n, 1.33);
        float mo = max(dot(normalize(r + vec3(0.0, 1e-4, 0.0)), uMoon), 0.0);
        vec3 night = mix(vec3(0.10, 0.20, 0.34), vec3(0.30, 0.46, 0.62), pow(mo, 6.0));
        vec3 moon = vec3(1.0, 0.97, 0.88) * (pow(mo, 2600.0) * 5.0 + pow(mo, 120.0) * 0.55 + pow(mo, 10.0) * 0.12);
        vec3 sky = (night + moon) * win;
        // 窓の外：水の中が映った暗い色に、波のふちの光
        float rip = pow(1.0 - abs(sin(wave(P * 1.7) * 2.2)), 10.0);
        vec3 under = uTop * 0.55 + vec3(0.25, 0.55, 0.65) * rip * 0.06;
        vec3 surf = mix(under, sky + vec3(0.18, 0.4, 0.5) * rip * 0.08, win);
        // 月明かりのゆらぎ：波で集まった光の網目（大小2つ）と、ゆっくり形を変える明るいまだら。
        // 月のある向きほど明るく、真上の窓の中はもっと明るい
        vec2 Q = P + vec2(hx, hz) * 6.0; // 波の傾きで、模様もゆがむ
        float ck = ykSoft(Q * 0.04, uTime * 0.8) + ykSoft(Q * 0.019 + 5.0, uTime * 0.5) * 0.7;
        float blob = 0.5 + 0.25 * (sin(Q.x * 0.021 + uTime * 0.11 + sin(Q.y * 0.017 + uTime * 0.07) * 2.0) + sin(Q.y * 0.026 - uTime * 0.09 + sin(Q.x * 0.015) * 2.0));
        float mottle = smoothstep(0.5, 0.92, blob);
        float face = 0.35 + 0.65 * pow(max(dot(d, uMoon), 0.0), 2.0);
        float glowL = (ck * 0.42 + mottle * 0.45 + ck * mottle * 0.8) * face * (0.6 + 0.4 * win);
        surf += vec3(0.62, 0.86, 1.0) * glowL * uShimmer;
        // 波のてっぺんで、月明かりがキラキラまたたく
        vec2 gq = Q * 0.33;
        vec2 gc = floor(gq);
        float gh = fract(sin(dot(gc, vec2(127.1, 311.7))) * 43758.5453);
        vec2 gf = fract(gq) - 0.5 - (vec2(fract(gh * 7.3), fract(gh * 13.1)) - 0.5) * 0.5;
        float gtw = pow(max(0.0, sin(uTime * (1.4 + gh * 3.0) + gh * 50.0)), 24.0);
        float glint = step(0.62, gh) * gtw * exp(-dot(gf, gf) * 70.0);
        surf += vec3(1.0, 0.98, 0.9) * glint * 2.6 * face * (0.4 + ck) * uShimmer;
        // 遠くの海面は水の色にとける
        float vis = exp(-pow(t * 0.0036, 2.0));
        c = mix(c, surf, vis * smoothstep(0.02, 0.12, d.y));
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), skyMat);
sky.renderOrder = -10;
sky.frustumCulled = false;
scene.add(sky);

// 縦長の画面（スマホ縦持ち）は画角を広げる
const fovFor = (aspect) => (aspect < 1 ? 82 : TOUCH ? 68 : 60);
const camera = new THREE.PerspectiveCamera(fovFor(innerWidth / innerHeight), innerWidth / innerHeight, 0.05, TOUCH ? 140 : 175); // 霧で見えない遠くは描かない（澄んだ水：遠くの建物まで見える）

// 画面の高さに応じてドットの大きさを決める（だいたい縦300ドット前後）
// シーンを描く解像度（画面の何倍か）。1 = 画面のCSSピクセルと同じ。大きいほどなめらか・重い
const SCENE_RES = () => Math.min(devicePixelRatio || 1, TOUCH ? 1.5 : 1.25); // スマホは画面が細かいので 1.5（1.0 だと粗かった。2026-12-19）
const pipe = new RetroPipeline(renderer, { pixelSize: 1 });
pipe.setSize(innerWidth * SCENE_RES(), innerHeight * SCENE_RES());

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = fovFor(camera.aspect);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(RES());
  renderer.setSize(innerWidth, innerHeight, false);
  pipe.setSize(innerWidth * SCENE_RES(), innerHeight * SCENE_RES());
  try { water.setViewport(pipe.lowSize.h); encounters.setViewport(pipe.lowSize.h); seabed.setViewport(pipe.lowSize.h); } catch {} // 読みこみ中の resize では、まだ水が無い
});

// ---------- 世界 ----------
// 先に Blender のシーンを読む（街の地図をシーンに合わせて書きかえる）→ そのあと街を組み立てる
await loadStep(1, '海の舞台を読みこんでいます');
const stage = await loadStage(scene, { mobile: TOUCH });
const streamScreens = buildStreamScreens(STAGE); // ラッコの配信部屋のモニター（ゲーム実況の画面）
// 海底の起伏は、埋めこんだシーン（店・路地・公園など）の床とそのまわりでは平らに（地面がシーンの床から出て、生き物が沈んで見えないように）
// 施設の一覧（入口の場所・ジャンル）と、中央広場の場所を先に決める（街の小物を広場に置かないように）
buildFacilities();
placeHub();
TOWN.setSeabedFlat((x, z) => {
  if (embedAt(x, z, 1.2)) return 1;
  const dh = Math.hypot(x - TOWN.HUB.x, z - TOWN.HUB.z) - TOWN.HUB.r;
  if (dh < 0.5) return 1;
  // シーンのまわりは、離れるほどゆるやかに起伏へ（丘がシーンのふちで急に立ち上がらないように）
  const e = embedAt(x, z, 4) ? 0.8 : embedAt(x, z, 9) ? 0.55 : embedAt(x, z, 15) ? 0.3 : embedAt(x, z, 22) ? 0.12 : 0;
  return Math.max(e, dh < 4 ? 0.6 : dh < 10 ? 0.3 : 0);
});
await loadStep(2, '街を建てています');
const streetscape = await buildStreetscape(scene, { mobile: TOUCH }); // 部品のビル・小物を道に並べる
// 街に建てた外観の建物（stage.js の EXTERIORS）の中に、街の小物・海藻がめりこまないように消す
{
  const m4 = new THREE.Matrix4();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  streetscape.group.traverse((o) => {
    if (!o.isInstancedMesh) return;
    let hit = false;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m4);
      const x = m4.elements[12];
      const z = m4.elements[14];
      if (m4.elements[13] < 12 && exteriorTop(x, z, 0.8) != null) {
        o.setMatrixAt(i, zero);
        hit = true;
      }
    }
    if (hit) o.instanceMatrix.needsUpdate = true;
  });
}
const city = buildCity(scene, { mobile: TOUCH, assetsTown: true, signs: false });
await loadStep(3, '看板に灯りをともしています');
const signboards = await buildSignboards(scene, { mobile: TOUCH }); // ビルの壁を埋めつくす光る看板
const stickers = await buildStickers(scene, streetscape, { mobile: TOUCH }); // 電柱・標識・自販機・壁のステッカー
// ネオンの光の地図：看板とお店の入口の光の色を、砂・岩・サンゴ・地面にうつす（neonfield.js）
{
  const lights = [...signboards.lights, ...(streetscape.neonLights || [])];
  for (const f of FACILITIES) if (f.entry) lights.push({ x: f.entry.x + f.entry.nx * 2, z: f.entry.z + f.entry.nz * 2, color: new THREE.Color(f.genre.color), k: 1.3, r: 9 });
  buildNeonField(lights, { x0: TOWN.GRID.x0, z0: TOWN.GRID.z0, w: TOWN.GRID.w, h: TOWN.GRID.h });
}
stage.setCity(city.group);
// シーンを置いた場所に、街の小物（海藻・看板・ライトなど）が重ならないよう外す
for (const o of [...city.group.children]) {
  if ((o.position.x || o.position.z) && inEmbed(o.position.x, o.position.z, 1) && sceneCovers(o.position.x, o.position.z)) city.group.remove(o);
}
// 半地下のシーン（ライブハウスのホール）の上は、街の地面を抜く
city.cutGround(
  EMBEDS.filter((E) => E.pit && STAGE.embeds[E.id]).map((E) => {
    const v = STAGE.embeds[E.id].view;
    const [a, b, c, d] = E.pit;
    const ps = [v.world(a, b), v.world(c, b), v.world(a, d), v.world(c, d)];
    return [Math.min(...ps.map((p) => p.x)), Math.min(...ps.map((p) => p.z)), Math.max(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.z))];
  }),
);
city.cutPits(streetscape.pits || []);
TOWN.openRooms(streetscape.rooms || []); // 正面が開いたライブハウス（D05）の1階に、入れるようにする // 半地下の DJ クラブ（D07）の足もとも、街の地面を抜く
// 遠くから見える目印（光の柱＋看板）・入口のリング・中央広場・ナビ
const landmarks = buildLandmarks(scene);
const wayfind = buildWayfinding(scene, { mobile: TOUCH });
const ambience = new Ambience(FACILITIES); // お店ごとの環境音（ジャンルごとに違う音）
const water = buildWater(scene, { mobile: TOUCH });
water.setViewport(pipe.lowSize.h);
const moonlight = buildMoonlight(scene, { mobile: TOUCH }); // 海の中へ差しこむ月の光の筋
const fish = buildFish(scene, { mobile: TOUCH }); // 魚の群れ（外だけ）
const deep = buildDeepSea(scene, { mobile: TOUCH }); // クラゲ・海底のカニ（外だけ）
await loadStep(4, '海の生き物を呼んでいます');
const jellyfish = await buildJellyfish(scene, { mobile: TOUCH }); // Blender のクラゲ6種類（外だけ）
const seabed = buildSeabed(scene, { mobile: TOUCH, streetscape }); // 昆布の林・海草の原・泡の柱（外だけ）
seabed.setViewport(pipe.lowSize.h);
const penguins = buildPenguins(scene, { mobile: TOUCH }); // ペンギンの群れとコロニー（読みこみは裏で。外だけ）
const patrons = buildPatrons(scene, { mobile: TOUCH, penguins }); // 店のお客さん（ペンギン。ライブハウス・クラブ・バー…）
const wildlife = buildWildlife(scene, { mobile: TOUCH, seabed }); // 野生の生き物（主役たちの衣装なしの姿 14種類。読みこみは裏で。外だけ）
const sealife = await buildSeaLife(scene, { mobile: TOUCH, reefSpots: streetscape.reefSpots }); // ジンベエザメ・サメ・マンタ・小魚・エビ（外だけ）
const save = new SaveData({ persist: !KIOSK });

const creatures = CREATURES.map((d) => new Creature(d, scene, { onEvent }));
const diver = new Diver(scene); // 自分（ダイバー）
// 街の住人（観察できる子と同じ種類の、ほかの子たち）も、同じ GLB を使うので一緒に読む
await loadStep(5, '夜の住人たちを呼んでいます');
const [townsfolk] = await Promise.all([
  buildTownsfolk(scene, { mobile: TOUCH, onFoodArrive: (a, f) => residentAtFood(a, f), venues: streetscape.venues }),
  ...creatures.map((c) => c.load()),
  diver.load().catch((e) => console.warn('ダイバーを読めませんでした', e)),
]);
creatures.forEach((c) => (c.affinity = save.getAffinity(c.data.id)));
const hitboxes = creatures.map((c) => c.hitbox);
// いま見ている舞台の生き物だけ表示する
function showCreaturesOf(locId) {
  for (const c of creatures) c.group.visible = c.loc.id === locId;
}
showCreaturesOf(STAGE.active);

// ---------- 状態 ----------
const rig = new CameraRig(camera);
let started = false;
let demo = true; // タイトルの裏では自動観察
let demoTimer = 0;
let demoTarget = null;
let observed = null;
let lastInput = performance.now();
let currentArea = null;
let clock = 0;

// ---------- UI ----------
const hud = new Hud(
  {
    onStart: start,
    onAny: anyInput,
    onOpenMap: (mode) => openAreaMap(mode),
    // 発見の点：種類ごとに、1匹でも見つけていれば塗る
    speciesState: () => SPECIES_LIST.map((sp) => CREATURES.some((c) => (c.species || c.id) === sp.id && save.isDiscovered(c.id))),
    onContext: () => contextNow && contextNow.go && contextNow.go(),
    onResFeed: (id) => residentFeed(id),
    onResBack: () => closeResident(),
    onOpenZukan: () => hud.openZukan(CREATURES, save),
    onGoArea: (id) => goArea(id),
    onGoFacility: (id) => goFacility(id), // すぐ行く（ワープ）
    onRouteTo: (id) => routeTo(id), // 光る道で案内
    onClearRoute: () => wayfind.setTarget(null),
    onHub: () => goHub(),
    onSound: () => hud.setSound(ambience.toggle()),
    onDoor: () => doorPrompt && doorPrompt.go(),
    onFood: dropFood,
    onFeed: () => openFoodPicker('throw'),
    onGuide: () => openGuide(),
    onFeedObserve: () => openFoodPicker('observe'),
    onFeedResident: () => openFoodPicker('resident'),
    onDiscover: () => discoverObserved(),
    onDiscoverResident: () => discoverResident(),
    onPhotoResident: () => residentPhoto(),
    onCancelAim: () => cancelAim(),
    onPhoto: takePhoto,
    onBack: leaveObserve,
  },
  { touch: TOUCH },
);
// 操作説明（js/ui/guide.js）：開いたときの見せ方は、コントローラーがつながっていればコントローラー、スマホならタッチ
const guide = new ControlsGuide({ touch: TOUCH });
function openGuide(device, mode) {
  if (guide.isOpen && !device) return guide.close();
  guide.open(device || (padHints ? 'pad' : TOUCH ? 'touch' : 'keys'), mode || (observed ? 'observe' : 'swim'));
}
document.getElementById('btn-guide').addEventListener('click', (e) => {
  e.stopPropagation();
  openGuide();
});
hud.setFound(save.discoveredCount, CREATURES.length);
hud.setClock(hour);
// ミッション（左上の札）：見つける・一緒に泳ぐ・エサ・散歩。達成すると次が出る（js/game/missions.js）
const missions = buildMissions({
  el: document.getElementById('missions'),
  save,
  creatures,
  facilities: FACILITIES,
  stage: STAGE,
  hud,
  ambience,
  routeToFacility: (id) => routeTo(id),
  facilityOf: (c) => FACILITIES.find((f) => creaturesIn(f).includes(c)) || FACILITIES.find((f) => f.area?.id === c.data.area) || null,
});
// その施設の中にいるか（散歩のミッション）。店の中だけの店は、その店に入っているか
function inFacility(f, p) {
  if (!f) return false;
  if (f.go.kind === 'door') return STAGE.active === f.go.loc;
  if (STAGE.active !== 'outdoor') return false;
  if (f.go.kind === 'plaza') return Math.hypot(p.x - f.x, p.z - f.z) < 22;
  const E = STAGE.embeds[f.id];
  return !!E && E.view.contains(p.x, p.z, 0);
}
hud.setExploreVisible(false); // タイトル中は隠す
// ---------- 効果音（ambience.fx）：ボタン・パネルをひらく ----------
// 画面のボタン（押せる所）を押すと、小さな泡の音
document.addEventListener(
  'click',
  (e) => {
    if (!started) return;
    let el = e.target;
    for (let k = 0; el && el !== document.body && k < 5; k++, el = el.parentElement) {
      if (el.matches?.('button, a, [role="button"]') || getComputedStyle(el).cursor === 'pointer') {
        ambience.fx('ui');
        return;
      }
    }
  },
  true,
);
for (const fn of ['openMap', 'openZukan']) {
  const orig = hud[fn].bind(hud);
  hud[fn] = (...a) => {
    ambience.fx('open');
    return orig(...a);
  };
}
hud.loaded();
hud.setSound(ambience.on);
// 道中のできごと：泳いでいると、ときどき目の前で何かが起きる（魚の川・頭上の影・泡の噴き出し・夜光虫・クラゲの群れ）
const encounters = buildEncounters(scene, { mobile: TOUCH, sealife, jellyfish, hud, ambience });
encounters.setViewport(pipe.lowSize.h);
// エリアマップを開く（お店ごとの、まだ見つけていない生き物の数つき）
// 称号の知らせ（音つき。出会いの音のあとに少し遅れて）
function titleToast(text) {
  hud.toast(text);
  setTimeout(() => ambience.fx('title'), 900);
}
function openAreaMap(mode = 'map') {
  const facCounts = {};
  for (const f of FACILITIES) facCounts[f.id] = creaturesIn(f).filter((c) => !save.isDiscovered(c.data.id)).length;
  hud.openMap(currentArea?.id, areaCounts(), facCounts, mode);
}
hud.setFound(save.discoveredCount, CREATURES.length); // 発見の点（種類ごと）を描く
// 右下の案内（近づいたときだけ）：いちばん近い生き物 → ドア・入口 → 案内所 → お店の名前だけ
let contextNow = null;
function pickContext(near) {
  if (!started || demo || transit || rig.mode !== 'explore') return null;
  const p = rig.ex.pos;
  let best = null;
  let bd = 5.5;
  for (const c of creatures) {
    if (!c.group.visible || c === observed) continue;
    const d = c.group.position.distanceTo(p);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  if (best) {
    const known = save.isDiscovered(best.data.id);
    return { title: known ? best.data.name : '？？？', sub: known ? '観察記録あり' : 'まだ記録のない生き物', label: '近くの生き物', action: 'observe', go: () => enterObserve(best) };
  }
  // 街の住人
  const a = townsfolk.nearest(p, 4.5);
  if (a) {
    const met = save.isMet(a.res.id);
    const rare = a.res.rarity.id === 'rare' || a.res.rarity.id === 'legend';
    return { title: met ? a.res.name : rare ? `${a.res.rarity.mark} めずらしい住人` : '街の住人', sub: `${a.res.species.name}${met ? '' : '　・　まだ会っていない'}`, label: '近くの住人', action: 'observe', go: () => openResident(a) };
  }
  if (doorPrompt) return { title: doorPrompt.title, sub: doorPrompt.sub || '', label: doorPrompt.label || '入口', action: doorPrompt.action || 'enter', go: doorPrompt.go };
  if (near && near.f) {
    const f = near.f;
    const cs = creaturesIn(f);
    const unk = cs.filter((c) => !save.isDiscovered(c.data.id)).length;
    const sub = `${f.genre.name}${unk ? `　・　未発見 ${unk}` : cs.length ? '　・　すべて記録ずみ' : ''}`;
    // シーンのお店：入口のリングの近く（外側）なら「入る」で中へ
    const e = f.entry;
    const E = STAGE.embeds[f.id];
    const def = EMBEDS.find((x) => x.id === f.id);
    const l = E ? E.view.local(p.x, p.z) : null;
    const insideShop = def && l && l.z < def.region[3] && l.x > def.region[0] && l.x < def.region[2] && l.z > def.region[1];
    if (e && E && near.d < 6.5 && !insideShop && f.go.kind === 'embed') {
      return { title: f.label, sub, label: '入店できます', action: 'enter', go: () => transition(() => moveTo('outdoor', e.x - e.nx * 2.6, e.z - e.nz * 2.6, Math.atan2(e.nx, e.nz), 1.5)) };
    }
    return { title: f.label, sub, label: '', action: null };
  }
  // まだ会っていないレア・ひかる個体が近く（35m）にいると、気配だけ知らせる（どっちの方向か）
  const rn = townsfolk.rareNear(p, 35, (id) => save.isMet(id));
  if (rn) {
    const ang = Math.atan2(rn.a.pos.x - p.x, rn.a.pos.z - p.z);
    const fwd = Math.atan2(camDir.x, camDir.z);
    let dA = ang - fwd;
    dA = Math.atan2(Math.sin(dA), Math.cos(dA));
    const dir = Math.abs(dA) < 0.6 ? '前のほう' : Math.abs(dA) > 2.5 ? '後ろのほう' : dA > 0 ? '左のほう' : '右のほう';
    return { title: '', sub: '', label: `${rn.a.res.rarity.mark} めずらしい気配　${dir}・${Math.round(rn.d)}m`, action: null };
  }
  return null;
}

// ---------- 街の住人を観察する（個体情報・話す・エサ） ----------
let resident = null;
function openResident(a) {
  if (resident && resident !== a) resident.hold = false;
  resident = a;
  a.hold = true;
  hud.setHover(null);
  const r = a.res;
  hud.showResident(resInfo()); // 住人は話さない（セリフは出さない。ようすは説明の文とハートで）
  // はじめて会った住人は「発見する」ボタンを出す（押すと図鑑に登録）
  hud.setDiscover('rs', !save.isMet(r.id));
  if (save.isMet(r.id)) diver.setMood('happy');
}
function discoverResident() {
  if (!resident) return;
  const r = resident.res;
  if (save.meet(r.id)) {
    diver.setMood('surprised', 1.4);
    const rare = r.rarity.id === 'rare' || r.rarity.id === 'legend';
    ambience.fx(rare ? 'rare' : 'meet');
    hud.toast(rare ? `${r.rarity.mark} ${r.rareKind ? r.rareKind.label : r.rarity.label}の${r.species.name}に出会った！　${r.name}` : `住人に出会った：${r.name}（${r.species.name}）`);
    if (r.rarity.id === 'rare' && save.addTitle('レアハンター')) titleToast('称号：「レアハンター」');
    if (r.rarity.id === 'legend' && save.addTitle('ひかりを見た者')) titleToast('称号：「ひかりを見た者」');
    for (const t of TITLES) if (save.metCount >= t.n && save.addTitle(t.label)) titleToast(`称号：「${t.label}」　出会った住人 ${save.metCount}`);
    pipe.triggerFlash();
  }
  hud.setDiscover('rs', false);
}
function residentPhoto() {
  if (!resident) return;
  pipe.triggerFlash();
  ambience.fx('photo');
  hud.toast(`撮影：${resident.res.name}（${resident.res.species.name}）を記録した`);
}
function resInfo() {
  const r = resident.res;
  return { res: r, aff: save.getResAff(r.id), knowFood: save.hasNote(r.id, 'food') };
}
function residentFeed(foodId) {
  if (!resident) return;
  const r = resident.res;
  const fav = foodId === r.food.id;
  const gourmet = r.trait.id === 'gourmet';
  const aff = save.getResAff(r.id);
  const food = foodById(foodId);
  if (fav || gourmet) {
    save.setResAff(r.id, aff + 1);
    if (fav) save.addNote(r.id, 'food');
    hud.sayResident(fav ? `♥ ${food.name}をうれしそうに食べた（大好物みたい）` : `♥ ${food.name}をおいしそうに食べた（なんでも好きみたい）`);
  } else {
    hud.sayResident(`${food.name}を少しだけ食べた（あんまり好きじゃないみたい）`);
  }
  hud.updateResident(resInfo());
}
function closeResident() {
  if (!resident) return;
  resident.hold = false;
  resident = null;
  if (pickerMode === 'resident') foodPicker?.close();
  hud.hideResident();
}

const input = new Input(canvas, {
  any: anyInput,
  down(x, y, e) {
    if (!started) return 'none';
    if (aimFood && e?.button === 2) {
      cancelAim();
      return 'none';
    }
    if (rig.mode === 'observe') {
      const hit = pick(x, y);
      if (hit && hit.creature === observed) {
        canvas.classList.add('petting');
        return 'pet';
      }
      return 'orbit';
    }
    return 'look';
  },
  move(mode, dx, dy, x, y) {
    if (mode === 'look') rig.dragLook(dx, dy);
    else if (mode === 'orbit') rig.dragOrbit(dx, dy);
    else if (mode === 'pet') {
      const hit = pick(x, y);
      if (hit && hit.creature === observed) {
        observed.pet(Math.hypot(dx, dy) / (TOUCH ? 70 : 90), clock);
        sparkle(hit.point);
      }
    }
  },
  up(mode, x, y, tap) {
    canvas.classList.remove('petting');
    if (!tap || !started) return;
    if (aimFood && rig.mode === 'explore') {
      // 選んだエサを、クリックした場所へ投げる
      dropFood(aimFood, null, null, aimPoint(x, y));
      cancelAim();
      return;
    }
    const hit = pick(x, y);
    if (hit && hit.creature !== observed) enterObserve(hit.creature);
    else if (!hit && rig.mode === 'explore' && STAGE.active === 'outdoor') {
      // 街の住人をタップ（クリック）しても観察できる
      const a = townsfolk.pick(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
      if (a) openResident(a);
    }
  },
  pinch: (d) => started && rig.zoom(-d),
  wheel: (d) => started && rig.zoom(d),
  hover(x, y) {
    if (!started || rig.mode !== 'explore' || x == null) {
      hud.setHover(null);
      canvas.classList.remove('pointing');
      return;
    }
    const hit = pick(x, y);
    canvas.classList.toggle('pointing', !!hit);
    if (hit) hud.setHover(save.isDiscovered(hit.creature.data.id) ? hit.creature.data.name : '？？？', x, y);
    else hud.setHover(null);
  },
  key(code) {
    if (code === 'KeyH') return openGuide(); // 操作説明（タイトルでも）
    if (!started) {
      if (guide.isOpen) {
        if (code === 'Escape') guide.close();
        return;
      }
      if (code === 'Enter' || code === 'Space') start();
      return;
    }
    if (code === 'Escape') {
      if (aimFood) cancelAim();
      else if (hud.modalOpen) hud.closeModals();
      else if (observed) leaveObserve();
      else if (resident) closeResident();
    }
    if (code === 'KeyG' && rig.mode === 'explore' && !demo) dropFood(lastFood); // さっきのエサを、もう一度投げる
    if (code === 'KeyM') openAreaMap();
    if (code === 'KeyE') {
      // 観察中・住人のパネル：「発見する」　探索中：観察する・入る
      if (observed && !save.isDiscovered(observed.data.id)) discoverObserved();
      else if (resident && !save.isMet(resident.res.id)) discoverResident();
      else if (!observed && !resident && contextNow?.go) contextNow.go();
    }
    if (code === 'KeyX' && (observed || resident) && !hud.modalOpen) openFoodPicker(observed ? 'observe' : 'resident');
    if (code === 'KeyC') {
      if (observed) takePhoto();
      else if (resident) residentPhoto();
    }
    if (code === 'KeyJ') hud.openZukan(CREATURES, save);
    if (code === 'KeyZ') hud.openZukan(CREATURES, save);
    if (code === 'KeyF') toggleFullscreen();
  },
});
bindMovePad(document.getElementById('movepad'), input, anyInput); // 画面の移動パッド（PC・スマホどちらにも出す）

// ---------- ゲームコントローラー ----------
//  探索：左スティック 泳ぐ（右スティックで向いた方へ、上下も斜めも自由に） ／ 右スティック 見回す
//        R・ZR 上へ ／ L・ZL 下へ（なくてもスティックだけで泳げる）
//        十字キー ↑ ミッションの札をひらく・たたむ ／ ← エリア ／ → マップ ／ ↓ 広場へ
//        A 観察する・入る（近くに何もなければ、画面のまんなかの生き物・住人を観察） ／ B やめる
//        X エサ ／ Y 図鑑 ／ ＋ マップ ／ − さっきのエサをもう一度
//  観察：スティック 回り込む ／ A まだ見つけていない子は「発見する」、見つけた子は（押しているあいだ）なでる ／ X エサをあげる ／ R・L 寄る・離れる ／ − 写真 ／ B 戻る
//  図鑑・マップ・エサ・住人のパネル：十字キー（左スティック）でボタンを選ぶ ／ R・ZR で右、L・ZL で左のボタンへ ／ A 押す ／ B 閉じる ／ 右スティック スクロール
//  タイトル：A か ＋ で潜る
const pad = new Gamepad();
const padFocus = new PadFocus();
let padScope = null;
function padUiScope() {
  const fp = document.querySelector('.yk-food-picker');
  if (fp && !fp.hidden) return fp;
  const m = [...document.querySelectorAll('.modal')].find((x) => !x.classList.contains('hidden'));
  if (m) return m;
  const r = document.getElementById('resident');
  if (r && !r.classList.contains('hidden')) return r;
  return null;
}
function padEscape() {
  for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { code: 'Escape', key: 'Escape', bubbles: true }));
}
function padScroll(scope, dy) {
  const all = [scope, ...scope.querySelectorAll('*')];
  const sc = all.find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY));
  if (sc) sc.scrollTop += dy;
}
function gamepadFrame(dt) {
  input.pad.set(0, 0, 0);
  input.padFree = false;
  if (!pad.poll(dt)) {
    setPadHints(false);
    if (padScope) padFocus.clear();
    padScope = null;
    return;
  }
  setPadHints(true);
  if (pad.justConnected) {
    pad.justConnected = null;
    if (started) hud.toast('コントローラーがつながりました');
    else padTitleHint();
  }
  if (pad.active) anyInput();
  const P = (n) => pad.pressed(n);
  if (!started) {
    // タイトル：A・＋ で潜る ／ 左スティック押しこみ・− で操作説明（B で閉じる）
    if (guide.isOpen) {
      if (P('b') || P('ls') || P('minus')) guide.close();
      else if (P('a') || P('plus')) {
        guide.close();
        start();
      }
    } else if (P('ls') || P('minus')) openGuide('pad');
    else if (P('a') || P('plus')) start();
    return;
  }
  // メニュー（図鑑・マップ・エサ・住人）
  const scope = padUiScope();
  if (scope !== padScope) {
    padFocus.clear();
    padScope = scope;
  }
  if (scope) {
    if (P('ls') && guide.isOpen) return guide.close();
    padFocus.keep(scope);
    const T = (...ns) => ns.some((n) => pad.tick(n));
    // R・ZR は右のボタンへ、L・ZL は左のボタンへ（十字キーの左右と同じ）
    const dir = T('up', 'sup') ? [0, -1] : T('down', 'sdown') ? [0, 1] : T('left', 'sleft', 'l', 'zl') ? [-1, 0] : T('right', 'sright', 'r', 'zr') ? [1, 0] : null;
    if (dir) padFocus.move(scope, dir);
    if (P('a')) padFocus.press(scope);
    else if (P('b')) padEscape();
    if (pad.ry) padScroll(scope, pad.ry * 900 * dt);
    return;
  }
  if (demo) return;
  if (rig.mode === 'observe' && observed) {
    rig.dragOrbit((pad.rx + pad.lx) * 260 * dt, (pad.ry + pad.ly) * 200 * dt);
    if (P('a') && !save.isDiscovered(observed.data.id)) discoverObserved(); // まだ見つけていない子：A で「発見する」
    else if (pad.held('a')) observed.pet(dt * 5, clock);
    if (pad.held('r') || pad.held('zr')) rig.zoom(-dt * 4);
    if (pad.held('l') || pad.held('zl')) rig.zoom(dt * 4);
    if (P('b')) leaveObserve();
    else if (P('ls')) openGuide('pad', 'observe');
    else if (P('x')) openFoodPicker('observe');
    else if (P('minus')) takePhoto();
    else if (P('y')) hud.openZukan(CREATURES, save);
    else if (P('plus')) openAreaMap();
    return;
  }
  if (rig.mode !== 'explore') return;
  const up = (pad.held('r') || pad.held('zr') ? 1 : 0) - (pad.held('l') || pad.held('zl') ? 1 : 0);
  input.pad.set(pad.lx, -pad.ly, up);
  input.padFree = Math.hypot(pad.lx, pad.ly) > 0.05; // スティックで泳ぐときは、見ている向きへそのまま（上を見れば上へ、斜め上なら斜め上へ）
  if (pad.rx || pad.ry) rig.dragLook(-pad.rx * 450 * dt, -pad.ry * 380 * dt);
  if (P('a')) {
    if (aimFood) {
      // エサを選んだあと：画面のまんなかへ投げる
      dropFood(aimFood, null, null, aimPoint(innerWidth / 2, innerHeight / 2));
      cancelAim();
    } else if (contextNow?.go) contextNow.go();
    else {
      const cx = innerWidth / 2;
      const cy = innerHeight / 2;
      const hit = pick(cx, cy);
      if (hit) enterObserve(hit.creature);
      else if (STAGE.active === 'outdoor') {
        const a = townsfolk.pick(new THREE.Vector2(0, 0), camera);
        if (a) openResident(a);
      }
    }
  } else if (P('b')) cancelAim();
  else if (P('x')) openFoodPicker('throw');
  else if (P('y')) hud.openZukan(CREATURES, save);
  else if (P('plus')) openAreaMap();
  else if (P('minus')) dropFood(lastFood);
  else if (P('rs')) missions.guide(0); // 右スティック押しこみ：ミッション（いちばん上）へ案内
  else if (P('ls')) openGuide('pad', 'swim'); // 左スティック押しこみ：操作説明
  // 十字キー：↑ ミッションの札をひらく・たたむ ／ ← エリア ／ → マップ ／ ↓ 広場へ
  else if (P('up')) missions.toggle();
  else if (P('left')) openAreaMap('list');
  else if (P('right')) openAreaMap('map');
  else if (P('down')) goHub();
}
// ---------- 魚群探知（右上のレーダー＋その下の「探知」一覧） ----------
//  レーダーの円の中（外は半径 75m、店の中はその部屋）にいる生き物・魚の群れを映す
//  一覧は近い順に3つ。まだ見つけていない子は名前を出さず「正体不明の反応」（見つける楽しみを残す）
const SONAR_OUT = 75;
function sonarDots() {
  const out = creatures
    .filter((c) => c.group.visible !== false)
    .map((c) => ({ x: c.group.position.x, z: c.group.position.z, kind: 'creature', unknown: !save.isDiscovered(c.data.id), big: (c.height || 1) > 1.3 }));
  if (STAGE.active === 'outdoor') {
    fish.schools.forEach((sc, i) => out.push({ x: sc.lead.x, z: sc.lead.z, kind: 'school', color: sc.kind.color, n: sc.n, spread: sc.spread, seed: i * 1.7 }));
  }
  return out;
}
const sonarEl = document.getElementById('sonar');
let sonarT = 0;
let sonarHtml = '';
function bearingWord(dx, dz, dy) {
  const yaw = Math.atan2(-camDir.x, -camDir.z);
  let rel = Math.atan2(-dx, -dz) - yaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel)); // ＋＝左
  const i = Math.round(rel / (Math.PI / 4));
  const w = { 0: '前', 1: '左前', 2: '左', 3: '左うしろ', 4: 'うしろ', '-4': 'うしろ', '-3': '右うしろ', '-2': '右', '-1': '右前' }[i];
  return w + (dy > 5 ? '・上' : dy < -5 ? '・下' : '');
}
function updateSonar(dt) {
  if (!sonarEl) return;
  sonarT -= dt;
  if (sonarT > 0) return;
  sonarT = 0.35;
  const show = started && !demo && rig.mode === 'explore';
  sonarEl.classList.toggle('hidden', !show);
  if (!show) return;
  const me = rig.ex.pos;
  const here = STAGE.active;
  const range = here === 'outdoor' ? SONAR_OUT : 9;
  const list = [];
  for (const c of creatures) {
    if (c.group.visible === false || c.loc.id !== here) continue;
    const p = c.group.position;
    const d = Math.hypot(p.x - me.x, p.z - me.z);
    if (!(d <= range)) continue; // 遠い・位置がまだ決まっていない子は出さない
    const known = save.isDiscovered(c.data.id);
    list.push({ d, dy: p.y - me.y, dx: p.x - me.x, dz: p.z - me.z, cls: known ? 'known' : 'unknown', text: known ? c.data.name : (c.height || 1) > 1.3 ? '正体不明の大きな反応' : '正体不明の反応' });
  }
  list.sort((a, b) => a.d - b.d);
  const top = list.slice(0, 3);
  if (here === 'outdoor') {
    let best = null;
    for (const sc of fish.schools) {
      const d = Math.hypot(sc.lead.x - me.x, sc.lead.z - me.z);
      if (d <= SONAR_OUT && (!best || d < best.d)) best = { d, dy: sc.lead.y - me.y, dx: sc.lead.x - me.x, dz: sc.lead.z - me.z, cls: 'school', color: sc.kind.color, text: `魚群 ${sc.kind.name} ×${sc.n}` };
    }
    if (best) {
      if (top.length >= 3) top.pop();
      top.push(best);
      top.sort((a, b) => a.d - b.d);
    }
  }
  const rows = top.map((r) => `<li class="${r.cls}"${r.color ? ` style="--sc:${r.color}"` : ''}><i></i><span>${r.text}</span><b>${Math.round(r.d)}m ${bearingWord(r.dx, r.dz, r.dy)}</b></li>`).join('');
  const html = `<div class="sn-head">SONAR<span>探知 ${list.length}</span></div>${rows ? `<ul>${rows}</ul>` : '<p>反応なし</p>'}`;
  if (html !== sonarHtml) {
    sonarHtml = html;
    sonarEl.innerHTML = html;
  }
}

// コントローラーがつながっているあいだは、下のボタンの「キー」の印をコントローラーのボタンに変える
const PAD_KEYS = { areas: '←', map: '＋', book: 'Y', home: '↓', feed: 'X', help: 'LS' };
let padHints = false;
function setPadHints(on) {
  if (on === padHints) return;
  padHints = on;
  document.body.classList.toggle('gp', on);
  const bar = document.getElementById('hud-explore');
  for (const [name, glyph] of Object.entries(PAD_KEYS)) {
    for (const b of bar.querySelectorAll(`[data-action="${name}"]`)) {
      let k = b.querySelector('.yk-key');
      if (on) {
        if (!k) {
          k = document.createElement('kbd');
          k.className = 'yk-key';
          k.dataset.made = '1';
          b.append(k);
        }
        if (k.dataset.orig == null) k.dataset.orig = k.dataset.made ? '' : k.textContent;
        k.textContent = glyph;
      } else if (k) {
        if (k.dataset.made) k.remove();
        else if (k.dataset.orig != null) k.textContent = k.dataset.orig;
      }
    }
  }
}
function padTitleHint() {
  const el = document.getElementById('title-hint');
  if (el && !el.textContent.includes('コントローラー')) el.textContent += '　／　コントローラー：A で潜る';
}

// ---------- 観察 ----------
function enterObserve(c) {
  closeFoodUI();
  if (observed) observed.observed = false;
  observed = c;
  c.observed = true;
  rig.enterObserve(c);
  hud.setHover(null);
  if (demo) return; // 自動観察中は図鑑に記録しない
  ambience.fx('observe');
  hud.showObserve(c);
  diver.setMood('happy');
  // まだ見つけていない子は「発見する」ボタンを出す（押すと図鑑に登録）
  hud.setDiscover('obs', !save.isDiscovered(c.data.id));
  if (save.isDiscovered(c.data.id)) missions.event('observe', c); // 見つける・観察のミッション
  if (!c.isAwake(hour)) {
    noteFor(c, 'sleep');
  }
}

// 観察パネルの「発見する」：図鑑に登録する。同じ種類をもう見つけていれば「新しい個体」、はじめてなら「新種」
function discoverObserved() {
  const c = observed;
  if (!c || demo) return;
  const knownSpecies = CREATURES.some((d) => d.species === c.data.species && d.id !== c.data.id && save.isDiscovered(d.id));
  if (save.discover(c.data.id)) {
    diver.setMood('surprised', 1.8);
    ambience.fx('discover');
    pipe.triggerFlash();
    hud.toast(knownSpecies ? `新しい個体を発見！　${c.data.name}` : `新種発見！　${c.data.name}`);
    hud.setFound(save.discoveredCount, CREATURES.length);
    hud.updateObserve?.(c);
    c.emote('bang');
  }
  hud.setDiscover('obs', false);
  missions.event('observe', c); // 見つける・観察のミッション
}

function leaveObserve() {
  if (!observed) return;
  observed.observed = false;
  observed = null;
  if (pickerMode === 'observe') foodPicker?.close();
  rig.exitObserve();
  hud.hideObserve();
  if (demo) hud.setExploreVisible(false);
}

function takePhoto() {
  if (!observed) return;
  pipe.triggerFlash();
  ambience.fx('photo');
  observed.emote('star');
  noteFor(observed, 'photo');
  hud.toast(`撮影：${observed.data.name}を記録した`);
}

// ---------- 生き物からの知らせ ----------
function onEvent(c, type, payload) {
  // 生き物は喋らない（'say' の知らせは来ない）
  if (type === 'note') {
    noteFor(c, payload);
  } else if (type === 'ate') {
    if (!demo) missions.event('ate', c); // エサを食べた（ミッション）
    if (!demo && c.group.position.distanceTo(camera.position) < 14) ambience.fx('eat');
  } else if (type === 'affinity') {
    if (!demo) save.setAffinity(c.data.id, payload);
  } else if (type === 'notice') {
    // 大好物に気づいた：近くなら知らせる
    if (!demo && c !== observed && c.group.position.distanceTo(camera.position) < FAV_NOTICE + 5) hud.toast(`${save.isDiscovered(c.data.id) ? c.data.name : '何かの生き物'}が${payload.def.name}に気づいて、急いでやってくる`);
  } else if (type === 'fav') {
    // 大好物を食べた：その子だけのリアクション
    const { food, reaction } = payload;
    burst(c.worldCenter.add(new THREE.Vector3(0, (c.height || 1) * 0.4, 0)), reaction.emote === 'note' ? 'note' : reaction.emote === 'star' ? 'star' : 'heart', 9);
    diver.setMood('happy', 2);
    if (!demo) {
      ambience.fx('fav');
      hud.toast(`♥ ${save.isDiscovered(c.data.id) ? c.data.name : '何かの生き物'}は${food.def.name}が大好物。${reaction.label}`); // 話さないので、ようすを説明する文で（「名前：」のセリフの形にしない）
      noteFor(c, 'fav_food');
    }
  }
}

function noteFor(c, key) {
  if (demo || !save.isDiscovered(c.data.id)) return;
  if (save.addNote(c.data.id, key)) {
    if (key !== 'photo' && key !== 'fav_food') setTimeout(() => ambience.fx('note'), 500); // 撮影・大好物の音とは重ねない
    const text = c.data.notes?.[key] || NOTE_KEYS.find((n) => n.key === key)?.label || key;
    hud.toast(`観察ノート（${c.data.name}）：${text}`); // 生き物のセリフに見えないよう「」でくくらない
  }
}

// ---------- エサ ----------
// ・エサは深夜の食べもの（models/assets/food.glb）。投げると前へ飛んで、水の中をゆっくり沈み、床に落ちて止まる
// ・近くの小魚・エビが気づいて集まり（sealife.js のシェーダー）、まわりを泳ぎながら少しずつ食べる → エサが小さくなる
//   食べ終わると、小魚・エビは元の泳ぎにもどる
// ・主役の生き物は、大好物（likes の先頭）なら遠く（FAV_NOTICE m）からでも気づいて急いで来る。食べると親密度が大きく上がり、その子だけのリアクション
const foods = [];
const FAV_NOTICE = 30; // 大好物に気づく距離（m）
const LIKE_NOTICE = 12; // 好物に気づく距離
const NIBBLE = 0.004; // 小さな生き物1ぴきが1秒に食べる量（エサ1個 = 1）。住人が着くまで残るくらいに
const FOOD_FADE = 25; // だれも食べに来ないエサは、この秒数で溶けて消える（そこに残りっぱなしにしない）
const foodGeo = new THREE.IcosahedronGeometry(0.16, 0); // 3D が読みこめるまでの代わり
let foodModels = null;
const foodInfo = {};
Promise.all([loadGLTF('models/assets/food.glb'), fetch('models/assets/food.json').then((r) => r.json())])
  .then(([g, info]) => {
    foodModels = {};
    Object.assign(foodInfo, info);
    g.scene.traverse((o) => {
      if (info[o.name] && !foodModels[o.name]) foodModels[o.name] = o;
    });
    // 水の中でも見えるように、少し自分で光らせる
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.map) {
          m.emissiveMap = m.map;
          m.emissive = new THREE.Color(0.35, 0.35, 0.35);
        } else if (m.color) m.emissive = m.color.clone().multiplyScalar(0.3);
        m.roughness = Math.max(0.5, m.roughness ?? 1);
      }
    });
  })
  .catch((e) => console.warn('[food] 読みこめませんでした', e));

function makeFoodMesh(f) {
  const src = foodModels?.[f.model];
  if (!src) {
    const m = new THREE.Mesh(foodGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(f.color).multiplyScalar(1.7) }));
    return { obj: m, base: 1 };
  }
  const I = foodInfo[f.model];
  const k = f.size / Math.max(I.W, I.H, 0.01);
  const inner = src.clone();
  inner.position.set(0, -I.H * 0.5, 0); // 回るときのまん中を、形のまん中に
  const obj = new THREE.Group();
  obj.add(inner);
  return { obj, base: k, half: I.H * 0.5 * k };
}

let lastFood = FOODS[0].id;
// target：投げる先（画面をクリックした場所）。口もとから弧を描いて飛んでいき、そこから沈む
function dropFood(type, x, y, target = null) {
  if (!started) return;
  const f = foodById(type);
  if (!f) return;
  lastFood = type;
  const obs = rig.mode === 'observe' ? observed : null;
  if (!demo) ambience.fx('throw');
  diver.setMood('happy', 1.5);
  let pos;
  const vel = new THREE.Vector3();
  if (x == null) {
    if (obs) {
      // 観察中にボタンを押した → 生き物の少し上に落とす
      const toCam = camera.position.clone().sub(obs.group.position).setY(0).normalize();
      pos = obs.group.position.clone().addScaledVector(toCam, obs.data.size * 0.5);
      pos.y += obs.height + 0.5;
    } else {
      // 探索中 → 口もとから前へ投げる（ふわっと前へ飛んで、ゆっくり沈む）
      const fwd = rig.forward();
      fwd.y = Math.max(fwd.y, -0.2);
      fwd.normalize();
      pos = diver.mouth().addScaledVector(fwd, 0.6);
      vel.copy(fwd).multiplyScalar(4.2).add(new THREE.Vector3(0, 1.3, 0));
    }
  } else {
    // ドラッグして離した場所へ投げる
    const ray = rayAt(x, y);
    const d = obs ? camera.position.distanceTo(obs.worldCenter) : 2.5;
    pos = ray.origin.clone().addScaledVector(ray.direction, d);
  }
  pos.y = Math.max(0.4, Math.min(pos.y, locAt(pos.x, pos.z).maxY));
  const { obj, base, half = 0.12 } = makeFoodMesh(f);
  obj.position.copy(pos);
  obj.scale.setScalar(base);
  obj.rotation.set(Math.random() * 0.6, Math.random() * 6.28, Math.random() * 0.6);
  scene.add(obj);
  const food = { type, def: f, mesh: obj, base, half, vel, landed: false, amount: 1, age: 0, presence: 1, eaters: [], eatersT: 0, floorY: 0, eaten: false, removed: false, claimedBy: null, spin: (Math.random() - 0.5) * 2, fly: null };
  if (target) {
    const dist = pos.distanceTo(target);
    food.fly = { from: pos.clone(), to: target.clone(), t: 0, dur: THREE.MathUtils.clamp(dist / 9, 0.35, 1.1), h: Math.min(2.2, dist * 0.15) };
    food.age = -food.fly.dur; // 小魚・エビが気づくのは、着いてから
    vel.set(0, -0.2, 0);
  }
  foods.push(food);
  const at = target || pos;
  // まわりから小魚の群れ（とエビ）が泳いでくる（どこに投げても必ず）
  sealife.callVisitors(food, f.attracts, TOUCH ? 7 + Math.floor(Math.random() * 4) : 10 + Math.floor(Math.random() * 7), (x, y, z) => {
    const [lo, hi] = heightRange(x, z, y);
    if (y < lo + 0.2 || y > hi - 0.3) return false;
    const q = new THREE.Vector3(x, y, z);
    collideWorld(q, 0.2);
    return q.distanceToSquared(new THREE.Vector3(x, y, z)) < 0.01;
  }, at);
  // 主役の生き物：大好物の子 → 好物の子 → 近くのお腹が空いた子 の順に、だれか1ぴきが取りに来る
  const eater = obs || nearestAwake(at, FAV_NOTICE, (c) => (c.data.likes || [])[0] === type, true) || nearestAwake(at, LIKE_NOTICE, (c) => (c.data.likes || []).includes(type)) || nearestAwake(at, 7);
  if (eater) eater.goEat(food, { fav: (eater.data.likes || [])[0] === type });
  // 作った生き物（街の住人）も、毎回 1〜2 ひき食べにくる（主役の子が来るときは住人1ぴき）。観察中にあげたときは呼ばない
  if (!obs && STAGE.active === 'outdoor') {
    const n = eater ? 1 : Math.random() < 0.5 ? 1 : 2; // 主役の子が来るときも、住人は1ぴき（合わせて2ひき）
    if (!townsfolk.callToFood(food, n, 30, at).length) townsfolk.callToFood(food, n, 70, at); // 近くにいなければ、もう少し遠くから
    penguins.callToFood(food, at); // 近くのペンギンも 2〜3 羽
    wildlife.callToFood(food, at); // 近くの野生の生き物も
  }
}

// 住人がエサのところに着いた：好物ならハート、そうでなければ星。近くなら知らせる
function residentAtFood(a, f) {
  const fav = a.res.food?.id === f.type;
  const top = new THREE.Vector3(a.pos.x, (a.swim ? a.h : TOWN.seabedY(a.pos.x, a.pos.z)) + (a.K.height || 1) * a.size + 0.2, a.pos.z);
  burst(top, fav ? 'heart' : 'star', fav ? 6 : 3);
  if (!demo && a.pos.distanceTo(camera.position) < 30) ambience.fx(fav ? 'fav' : 'eat', { vol: 0.8 });
  if (!demo && a.pos.distanceTo(camera.position) < 30) hud.toast(fav ? `♥ 住人の${a.res.name}（${a.res.species.name}）がやってきて、大好きな${f.def.name}をうれしそうに食べている` : `住人の${a.res.name}（${a.res.species.name}）が、${f.def.name}を食べにやってきた`);
}

// エサを食べた子が、なついて一緒に泳ぎだした：画面に一文（生き物はしゃべらないので、ナレーション）。
// 小魚の知らせは、ほかの子の知らせのすぐあとには出さない
const buddyToast = { t: -1e9, kind: null };
BUDDY.listener = (kind, label) => {
  if (demo) return;
  const now = performance.now();
  if (now - buddyToast.t < 3500 && (kind === 'fish' || kind === buddyToast.kind)) return;
  buddyToast.t = now;
  buddyToast.kind = kind;
  const text = {
    fish: 'エサを食べた小魚たちが、なついて、となりを一緒に泳いでいる',
    penguin: `${label}が、くるりと回って、となりを一緒に泳ぎだした`,
    resident: `${label}が、なついて、うしろからついてくる`,
    creature: `${label}が、なついて、となりを一緒に泳ぎだした`,
    wild: `${label}が、なついて、となりを一緒に泳ぎだした`,
    wildcrawl: `${label}が、なついて、足もとをちょこちょこついてくる`,
  }[kind];
  if (text) {
    ambience.fx('buddy');
    hud.toast(text);
  }
};

// ---------- エサを選ぶパネル（Yakai_Food_UI）と、投げる場所えらび ----------
// 探索中：パネルで選ぶ → 画面の好きな場所をクリック（タップ）すると、そこへ投げる（右クリック・Esc でやめる）
// 観察中：観察している子にあげる / 住人のパネル：その住人にあげる
const pickerFavorites = []; // 好物がわかった生き物だけ（図鑑のノートで、好物を食べたところを見た子）
var pickerMode = 'throw'; // var：観察・自動観察（このあとの行より先に動くことがある）から閉じられるように
var aimFood = null;
var foodPicker = window.YakaiFoodPicker.create(document.getElementById('food-picker-root'), {
  items: FOODS.map((f) => ({ id: f.model, name: f.fullName, icon: `food_icons/${f.model}.png`, target_description: f.target, foodId: f.id })),
  favorites: pickerFavorites,
  assetBase: 'models/assets/',
  onChoose(food) {
    const id = food.foodId;
    lastFood = id;
    if (pickerMode === 'observe' && observed) dropFood(id);
    else if (pickerMode === 'resident' && resident) residentFeed(id);
    else startAim(id);
  },
  onClose() {
    document.body.classList.remove('picker-open');
    hud.setFeedPressed(false);
  },
});
foodPicker.close();
function openFoodPicker(mode) {
  if (!started) return;
  pickerMode = mode;
  cancelAim();
  // 好物がわかっている種類だけ、パネルに ♥ を出す
  pickerFavorites.length = 0;
  for (const sp of SPECIES_LIST) {
    const known = CREATURES.some((c) => (c.species || c.id) === sp.id && (save.hasNote(c.id, 'fed_like') || save.hasNote(c.id, 'fav_food')));
    if (known) pickerFavorites.push({ catalog_number: sp.id, creature_name: sp.name, favorite_food_ids: (sp.likes || []).map((id) => foodById(id)?.model).filter(Boolean) });
  }
  const target = mode === 'observe' && observed ? observed.data.species || observed.data.id : mode === 'resident' ? 'resident' : null;
  foodPicker.open({ target, selectedId: foodById(lastFood)?.model });
  document.body.classList.add('picker-open');
  hud.setFeedPressed(mode === 'throw');
}
function startAim(id) {
  aimFood = id;
  document.body.classList.add('aiming');
  hud.setAim(`${foodById(id).name}を投げる場所を${TOUCH ? 'タップ' : 'クリック'}　／　${TOUCH ? '「×」' : '右クリック・Esc'}でやめる`);
}
// 観察を始める・自動観察になるときは、パネルと投げる場所えらびを閉じる
function closeFoodUI() {
  if (aimFood) cancelAim();
  if (foodPicker && pickerMode === 'throw') foodPicker.close();
}
function cancelAim() {
  if (!aimFood) return;
  aimFood = null;
  document.body.classList.remove('aiming');
  hud.setAim(null);
}
// 画面の場所 → 投げる先（見ている方向へ進んで、床・壁に当たる手前。遠すぎるときは 14m 先）
function aimPoint(x, y) {
  const ray = rayAt(x, y);
  const o = ray.origin.clone();
  const d = ray.direction.clone();
  const me = diver.group.position;
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  let last = o.clone();
  for (let s = 0.5; s < 40; s += 0.4) {
    p.copy(o).addScaledVector(d, s);
    if (p.distanceTo(me) > 14) break;
    const [lo, hi] = heightRange(p.x, p.z, p.y);
    if (p.y < lo + 0.05 || p.y > hi) break;
    q.copy(p);
    collideWorld(q, 0.05);
    if (q.distanceToSquared(p) > 0.0004) break;
    last.copy(p);
  }
  return last;
}

// 大好物の子（まんぷくでも来る）
function favLover(food, maxDist) {
  return nearestAwake(food.mesh.position, maxDist, (c) => (c.data.likes || [])[0] === food.type, true);
}

function updateFoods(dt, t) {
  const tick = Math.floor(t * 2) !== Math.floor((t - dt) * 2); // 0.5 秒ごと
  for (let i = foods.length - 1; i >= 0; i--) {
    const f = foods[i];
    f.age += dt;
    const p = f.mesh.position;
    if (f.eaten) {
      // 食べ終わった：エサは消えて、小魚・エビはゆっくり元の泳ぎへ（presence を 0 へ）
      f.presence = Math.max(0, f.presence - dt / 2.5);
      if (f.mesh.parent) {
        f.mesh.scale.multiplyScalar(Math.exp(-dt * 8));
        if (f.mesh.scale.x < f.base * 0.05) scene.remove(f.mesh);
      }
      if (f.presence <= 0 && !f.mesh.parent) {
        f.removed = true;
        foods.splice(i, 1);
      }
      continue;
    }
    const held = f.claimedBy && f.claimedBy.state === 'eat'; // 主役の子が口にくわえている
    if (f.fly) {
      // 投げた先へ、弧を描いて飛んでいく
      const F = f.fly;
      F.t = Math.min(1, F.t + dt / F.dur);
      p.lerpVectors(F.from, F.to, F.t);
      p.y += Math.sin(F.t * Math.PI) * F.h;
      f.mesh.rotation.y += dt * f.spin * 4;
      f.mesh.rotation.x += dt * f.spin * 3;
      if (F.t >= 1) f.fly = null;
    } else if (!held && !f.landed) {
      // 水の中：勢いはすぐ弱まり、ゆっくり沈む。くるくる回りながら
      f.vel.multiplyScalar(Math.exp(-dt * 1.6));
      f.vel.y = Math.max(f.vel.y - 0.9 * dt, -0.45);
      p.addScaledVector(f.vel, dt);
      collideWorld(p, 0.2);
      const [lo, hi] = heightRange(p.x, p.z, p.y);
      if (p.y > hi - 0.2) {
        p.y = hi - 0.2;
        f.vel.y = Math.min(0, f.vel.y);
      }
      f.mesh.rotation.y += dt * f.spin;
      f.mesh.rotation.x += dt * f.spin * 0.6;
      if (p.y <= lo + f.half) {
        p.y = lo + f.half;
        f.landed = true;
      }
    } else if (f.landed && !held) {
      // 床の上：まっすぐ立つ
      const [lo] = heightRange(p.x, p.z, p.y + 0.5);
      p.y += (lo + f.half - p.y) * (1 - Math.exp(-dt * 6));
      f.mesh.rotation.x *= Math.exp(-dt * 4);
      f.mesh.rotation.z *= Math.exp(-dt * 4);
    }
    f.floorY = heightRange(p.x, p.z, p.y)[0];
    // 近くの小魚・エビ（0.5 秒ごとに数え直す）が、気づいて寄ってきた分だけ、少しずつ食べる
    if (tick || f.eatersT === 0) {
      f.eatersT = 1;
      f.eaters = STAGE.active === 'outdoor' ? sealife.eatersNear(p, f.def.attracts) : [];
    }
    let rate = sealife.visitorsEating(f) + townsfolk.eatersOf(f) * 3 + penguins.eatersOf(f) * 3 + wildlife.eatersOf(f) * 3; // 呼んだ群れのうち、エサのまわりでつついている子（住人は3びき分）
    for (const e of f.eaters) rate += foodPull(e.d, f.age, e.crawl, e.h); // もともと近くにいた子
    const bite = Math.min(0.075, rate * NIBBLE) * dt; // いちばん速くても 13 秒ほどかけて食べきる
    f.amount -= bite;
    if (bite > 0) dropCrumbs(f, bite);
    if (rate < 0.5 && f.age > FOOD_FADE) f.amount -= dt / 3; // だれも食べに来ない：溶けていく
    if (!held) f.mesh.scale.setScalar(f.base * (0.25 + 0.75 * Math.max(0, f.amount)));
    if (f.amount <= 0 || f.age > 60) {
      f.eaten = true; // 食べつくした（または溶けた）
      continue;
    }
    // だれも取りに来ないエサには、あとから気づく子も（大好物の子は遠くから）
    if (tick && !f.claimedBy) {
      const c = favLover(f, FAV_NOTICE) || nearestAwake(p, 4, (c) => !(c.data.dislikes || []).includes(f.type));
      if (c) c.goEat(f, { fav: (c.data.likes || [])[0] === f.type });
    }
  }
  // 小魚・エビに、いまあるエサを知らせる（新しい順）
  sealife.setFoods(
    foods
      .filter((f) => f.presence > 0)
      .sort((a, b) => a.age - b.age)
      .map((f) => ({ pos: f.mesh.position, presence: f.presence, age: f.age, floorY: f.floorY, attracts: f.def.attracts })),
  );
}

function nearestAwake(pos, maxDist, filter = () => true, evenFull = false) {
  let best = null;
  let bd = maxDist;
  for (const c of creatures) {
    if (!c.group.visible || !c.isAwake(hour) || c.state === 'seek' || c.state === 'eat' || c.state === 'react' || !filter(c)) continue;
    if (c.hunger < 0.08 && !evenFull) continue; // まんぷくの子は来ない（大好物は別）
    const d = c.group.position.distanceTo(pos) / (c.needs?.hungry ? 1.6 : 1); // お腹が空いている子は遠くからでも気づく
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

// エサのかけら：食べられるたびに、小さなかけらが散って、ゆっくり沈んで消える
const CRUMB_N = 240;
const crumbPos = new Float32Array(CRUMB_N * 3).fill(-999);
const crumbCol = new Float32Array(CRUMB_N * 3);
const crumbVel = new Float32Array(CRUMB_N * 3);
const crumbLife = new Float32Array(CRUMB_N);
let crumbNext = 0;
const crumbGeo = new THREE.BufferGeometry();
crumbGeo.setAttribute('position', new THREE.BufferAttribute(crumbPos, 3));
crumbGeo.setAttribute('color', new THREE.BufferAttribute(crumbCol, 3));
const crumbs = new THREE.Points(crumbGeo, new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
crumbs.frustumCulled = false;
scene.add(crumbs);
const crumbC = new THREE.Color();
function dropCrumbs(f, bite) {
  f.crumbAcc = (f.crumbAcc || 0) + bite * 60; // 食べた量に合わせて
  crumbC.set(f.def.color);
  const p = f.mesh.position;
  while (f.crumbAcc >= 1) {
    f.crumbAcc -= 1;
    const i = crumbNext++ % CRUMB_N;
    crumbPos.set([p.x + (Math.random() - 0.5) * 0.3, p.y + Math.random() * 0.2, p.z + (Math.random() - 0.5) * 0.3], i * 3);
    crumbVel.set([(Math.random() - 0.5) * 0.6, Math.random() * 0.3, (Math.random() - 0.5) * 0.6], i * 3);
    crumbCol.set([crumbC.r * 1.3, crumbC.g * 1.3, crumbC.b * 1.3], i * 3);
    crumbLife[i] = 1.6 + Math.random();
  }
}
function updateCrumbs(dt) {
  let any = false;
  for (let i = 0; i < CRUMB_N; i++) {
    if (crumbLife[i] <= 0) continue;
    any = true;
    crumbLife[i] -= dt;
    crumbVel[i * 3 + 1] -= dt * 0.35;
    for (let c = 0; c < 3; c++) {
      crumbVel[i * 3 + c] *= Math.exp(-dt * 1.5);
      crumbPos[i * 3 + c] += crumbVel[i * 3 + c] * dt;
    }
    if (crumbLife[i] <= 0) crumbPos[i * 3 + 1] = -999;
  }
  if (any || crumbNext) crumbGeo.attributes.position.needsUpdate = true;
  crumbGeo.attributes.color.needsUpdate = true;
}

// 大好物を食べたときのハートや星：頭の上にいくつも舞い上がる
function burst(pos, kind, n = 7) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emoteTexture(kind), transparent: true, depthWrite: false }));
    s.material.color.setScalar(1.8);
    s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 0.4, (Math.random() - 0.5) * 1.2));
    s.scale.setScalar(0.22 + Math.random() * 0.12);
    s.userData.life = 1.2 + Math.random() * 0.6;
    s.userData.max = s.userData.life;
    scene.add(s);
    sparkles.push(s);
  }
}

// ---------- なでたときのキラキラ ----------
const sparkles = [];
let lastSparkle = 0;
function sparkle(point) {
  if (clock - lastSparkle < 0.08) return;
  lastSparkle = clock;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emoteTexture('star'), transparent: true, depthWrite: false }));
  s.material.color.setScalar(1.8);
  s.position.copy(point);
  s.scale.setScalar(0.15);
  s.userData.life = 0.7;
  scene.add(s);
  sparkles.push(s);
}
function updateSparkles(dt) {
  for (let i = sparkles.length - 1; i >= 0; i--) {
    const s = sparkles[i];
    s.userData.life -= dt;
    s.position.y += dt * 0.8;
    s.material.opacity = Math.max(0, s.userData.life / (s.userData.max || 0.7));
    if (s.userData.life <= 0) {
      scene.remove(s);
      s.material.dispose();
      sparkles.splice(i, 1);
    }
  }
}

// ---------- 当たり判定 ----------
const raycaster = new THREE.Raycaster();
function rayAt(x, y) {
  raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  return raycaster.ray;
}
function pick(x, y) {
  rayAt(x, y);
  const hits = raycaster.intersectObjects(hitboxes, false).filter((h) => h.object.userData.creature.group.visible);
  if (!hits.length) return null;
  // 遠すぎる生き物は選ばない（霧の向こう）
  if (hits[0].distance > 22) return null;
  return { creature: hits[0].object.userData.creature, point: hits[0].point };
}

function project(c) {
  const v = c.group.position.clone();
  v.y += (c.height || 1) + 0.45;
  v.project(camera);
  if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) return null;
  return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
}

function areaCounts() {
  const out = {};
  for (const a of AREAS) {
    const list = CREATURES.filter((c) => c.area === a.id);
    out[a.id] = { total: list.length, found: list.filter((c) => save.isDiscovered(c.id)).length };
  }
  return out;
}

// ---------- タイトル・自動観察（展示用） ----------
function start() {
  ambience.start(); // 環境音（ボタンを押したときにしか音を出せないので、ここで）
  if (started) return;
  started = true;
  if (TOUCH) enterLandscape(); // スマホ（Android など）：全画面にして横に固定
  stopDemo();
  hud.start();
  hud.setExploreVisible(true);
  if (currentArea) hud.areaBanner(currentArea);
  lastInput = performance.now();
}

function anyInput() {
  lastInput = performance.now();
  if (started && demo) stopDemo();
}

function startDemo() {
  demo = true;
  demoTimer = 0;
  hud.closeModals();
  closeFoodUI();
  foodPicker?.close();
  if (observed) leaveObserve();
  hud.setExploreVisible(false);
  if (KIOSK) {
    // 展示：次の人のために記録を消してタイトルへ
    save.reset();
    creatures.forEach((c) => (c.affinity = 0));
    hud.setFound(0, CREATURES.length);
    started = false;
    hud.showTitle();
  } else {
    hud.setDemoCaption('自動観察モード ― どこかを触るともどります');
  }
}

function stopDemo() {
  demo = false;
  demoTarget = null;
  if (rig.mode === 'observe') {
    if (observed) observed.observed = false;
    observed = null;
    rig.exitObserve();
  }
  hud.setDemoCaption(null);
  if (started) hud.setExploreVisible(true);
}

function updateDemo(dt) {
  demoTimer += dt;
  if (!demoTarget && demoTimer > 12) {
    // 近くにいる起きている子を1体観察する
    const near = creatures
      .filter((c) => c.group.visible && c.group.position.distanceTo(rig.ex.pos) < 16)
      .sort((a, b) => a.group.position.distanceTo(rig.ex.pos) - b.group.position.distanceTo(rig.ex.pos));
    const c = near[0];
    if (c) {
      demoTarget = c;
      enterObserve(c);
      demoTimer = 0;
      if (started || !KIOSK) hud.setDemoCaption(`観察中：${c.data.name}（${c.data.base} × ${c.data.human}）`);
    }
  } else if (demoTarget && demoTimer > 9) {
    demoTarget.observed = false;
    observed = null;
    demoTarget = null;
    demoTimer = 0;
    rig.exitObserve();
    hud.setDemoCaption(KIOSK ? null : '自動観察モード ― どこかを触るともどります');
  }
}

// ---------- 店のドア・場所の移動 ----------
// 画面を暗くしているあいだに移る（ドアをくぐる・エリアマップから飛ぶ）
const fadeEl = document.getElementById('fade');
let transit = null;
let doorPrompt = null; // いま近くにあるドア { text, go }
// 泳ぎの効果音（魚の群れが横を通りすぎる・群れが逃げる・ひれのひとかき）は鳴らさない：擦れるような変な音に聞こえるため（2026-12-16 ユーザー指示で廃止）
function transition(fn) {
  if (transit) return;
  transit = { t: 0, fn, done: false };
  fadeEl.classList.add('on');
  if (started && !demo) ambience.fx('warp');
}
function updateTransition(dt) {
  if (!transit) return;
  transit.t += dt;
  if (!transit.done && transit.t > 0.32) {
    transit.done = true;
    if (observed) leaveObserve();
    transit.fn();
  }
  if (transit.t > 0.5) {
    fadeEl.classList.remove('on');
    if (transit.t > 0.8) transit = null;
  }
}
function moveTo(locId, x, z, yaw, y) {
  stage.setActive(locId);
  showCreaturesOf(locId);
  rig.teleport(x, z, yaw, y);
  const L = locById(locId);
  scene.fog.density = L.fog;
}
function enterShop(d) {
  transition(() => {
    const L = locById(d.loc);
    moveTo(d.loc, L.spawnWorld.x, L.spawnWorld.z, L.spawnWorld.yaw);
  });
}
function leaveShop(d) {
  const k = d.reach + 0.6;
  transition(() => moveTo('outdoor', d.out.x + d.out.nx * k, d.out.z + d.out.nz * k, Math.atan2(-d.out.nx, -d.out.nz)));
}
// エリアマップから：
//  スナック → 店の中 / キャバクラ・ホストクラブ → 店のドアの前（ドアを見る向き）/
//  路地裏・タクシー乗り場 → Blender のシーンの入口 / DJクラブ・コンビニ → 広場の手前（南）から広場を見る
function goArea(id) {
  const a = AREAS.find((x) => x.id === id);
  if (!a) return;
  const door = DOORS.find((d) => d.area === id);
  const E = id === 'dj' ? null : EMBEDS.find((e) => e.area === id); // 音楽街は、まん中の野外ステージの広場へ
  if (id === 'snack') return enterShop(door);
  if (door && door.gis) {
    const k = 5;
    return transition(() => moveTo('outdoor', door.out.x + door.out.nx * k, door.out.z + door.out.nz * k, Math.atan2(door.out.nx, door.out.nz), 2.4));
  }
  if (E) {
    const w = STAGE.embeds[E.id].view.world(E.view.x, E.view.z);
    return transition(() => moveTo('outdoor', w.x, w.z, E.view.yaw + E.rot, 1.7));
  }
  const P = PLAZAS.find((q) => q.area.id === id);
  const d = districtOf(id);
  const c = P || { x: d.cx, z: d.cz };
  const q = nearestOpen(c.x, c.z + 15, 3);
  transition(() => moveTo('outdoor', q.x, q.z, Math.atan2(-(c.x - q.x), -(c.z - q.z)), 3.4));
}
// 地図・一覧から施設を選んだとき：その施設の前へ（店の中だけの店は、中へ）
function goFacility(id) {
  const f = FACILITIES.find((x) => x.id === id);
  if (!f) return;
  const g = f.go;
  if (g.kind === 'door') return enterShop(DOORS.find((d) => d.loc === g.loc));
  if (g.kind === 'plaza') return goArea(g.area);
  transition(() => moveTo('outdoor', g.x, g.z, g.yaw, 1.7));
}
// 地図で選んだ施設へ、海底に光る道で案内する（外にいるときだけ。店の中なら先に外へ）
function routeTo(id) {
  const f = FACILITIES.find((x) => x.id === id);
  if (!f) return;
  if (STAGE.active !== 'outdoor') {
    const d = DOORS.find((x) => x.loc === STAGE.active);
    if (d) leaveShop(d);
    setTimeout(() => routeTo(id), 700);
    return;
  }
  wayfind.setTarget(f, rig.ex.pos);
  ambience.fx('route');
  hud.toast(`${f.label} への道を表示しました（光る矢印をたどってね）`);
}
// 中央広場（案内所の前）へもどる
function goHub() {
  wayfind.setTarget(null);
  const H = TOWN.HUB;
  const k = H.r + 3;
  const q = TOWN.nearestOpen(H.x, H.z + k, 2);
  transition(() => moveTo('outdoor', q.x, q.z, Math.atan2(q.x - H.x, q.z - H.z), 2.4));
}
// そのお店（施設）にいる生き物：シーンの中・店の中・広場
function creaturesIn(f) {
  const E = STAGE.embeds[f.id];
  return creatures.filter((c) => {
    const p = c.group.position;
    if (f.go.kind === 'door') return c.loc.id === f.go.loc;
    if (f.go.kind === 'plaza') return c.loc.id === 'outdoor' && Math.hypot(p.x - f.x, p.z - f.z) < 16;
    return c.loc.id === 'outdoor' && E && E.view.contains(p.x, p.z, 1.5);
  });
}

// 毎フレーム：ドアに近づいたら案内、さらに近づいたら（またはボタンで）入る・出る
function updateDoors() {
  doorPrompt = null;
  if (transit || rig.mode !== 'explore' || !started && !demo) return hud.setDoorPrompt(null);
  const p = rig.ex.pos;
  const L = locAt(p.x, p.z);
  if (!L.indoor) {
    let best = null;
    let bd = Infinity;
    for (const d of DOORS) {
      const dist = Math.hypot(p.x - d.out.x, p.z - d.out.z);
      if (dist < d.reach + 1.6 && dist < bd && p.y < 4) {
        bd = dist;
        best = d;
      }
    }
    if (best && bd < best.reach) return enterShop(best);
    if (best) doorPrompt = { text: `▶ ${best.label} に入る`, title: best.label, sub: '入店できます', label: '入口', action: 'enter', go: () => enterShop(best) };
    // 案内所の前：地図を開ける
    if (!best && Math.hypot(p.x - TOWN.HUB.x, p.z - TOWN.HUB.z) < 4.5 && p.y < 6) doorPrompt = { text: '▶ 案内所', title: '案内所', sub: '中央広場　/　INFORMATION', label: '行き先を選ぶ', action: 'map', go: () => openAreaMap() };
    // シーンの中の、つながっていない部屋どうし（カラオケの受付 ⇔ 個室）
    for (const k of LINKS) {
      const E = STAGE.embeds[k.embed];
      if (!E) continue;
      const l = E.view.local(p.x, p.z);
      const go = (q) => {
        const w = E.view.world(q.x, q.z);
        transition(() => moveTo('outdoor', w.x, w.z, q.yaw + E.rot, 1.5));
      };
      const df = Math.hypot(l.x - k.from.x, l.z - k.from.z);
      if (df < 0.8 && p.y < E.view.y + 3) return go(k.to);
      if (df < 2) doorPrompt = { text: `▶ ${k.label}`, title: k.label, action: 'enter', go: () => go(k.to) };
      const inRoom = l.z < k.to.z + 1.2 && l.z > k.to.z - 9 && l.x > k.backX[0] && l.x < k.backX[1];
      if (inRoom && l.z > k.backZ && p.y < E.view.y + 3.5) return go(k.backTo);
      if (inRoom && l.z > k.to.z - 0.6 && E.view.contains(p.x, p.z)) doorPrompt = { text: '▶ 受付にもどる', title: '受付にもどる', action: 'back', go: () => go(k.backTo) };
    }
  } else {
    const d = DOORS.find((x) => x.loc === L.id);
    const w = d.insideWorld;
    if (d.wall ? p.z > w.z + 0.04 && Math.abs(p.x - w.x) < 0.7 : p.z > w.z + 0.3 && Math.abs(p.x - w.x) < 1.3) return leaveShop(d); // 手前に壁がある部屋は、ドアに当たったら外へ
    if (Math.hypot(p.x - w.x, p.z - w.z) < 1.8) doorPrompt = { text: '▶ 外へ出る', title: '外へ出る', action: 'back', go: () => leaveShop(d) };
  }
  hud.setDoorPrompt(started && !demo && doorPrompt ? doorPrompt.text : null);
}

// ---------- 毎フレーム ----------
const fogTarget = new THREE.Color();
const mood = makeMood(); // いまの海の雰囲気（いる場所の生活圏へ少しずつ移る）
const SKY_BASE = [new THREE.Color('#a4ecf4'), new THREE.Color('#4f93a2')]; // 外の空の明かり（stage.js の LOCATIONS と同じ）
const camDir = new THREE.Vector3();
let last = performance.now();
let hudTick = 0;
let lastStroke = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;

  // 夜の時間が進む（5:00で次の夜の0:00へ）
  hour += (dt * 5) / NIGHT_SECONDS;
  if (hour >= 5) hour = 0;
  const dawn = THREE.MathUtils.smoothstep(hour, 4.2, 5);

  if (started && !demo && (now - lastInput) / 1000 > IDLE_TO_DEMO && !hud.modalOpen) startDemo();
  if (demo) updateDemo(dt);

  gamepadFrame(dt); // ゲームコントローラー（つながっていれば）
  rig.update(dt, input, { demo, t: clock });
  // ダイバーの顔：観察中はうれしい、DJクラブではわくわく、しばらく操作しないと眠そう
  {
    const idle = started && !demo && (now - lastInput) / 1000 > 15;
    diver.setMood(rig.mode === 'observe' ? 'happy' : idle ? 'sleepy' : currentArea?.id === 'dj' ? 'excited' : 'normal');
  }
  diver.update(dt, clock, { pos: rig.ex.pos, heading: rig.heading, vel: rig.vel, swim: rig.swimAmount || 0 });
  diver.group.visible = !rig.tooClose || rig.mode === 'observe';
  const me = diver.group.position; // 自分のいる場所（生き物・魚が気にするのはダイバー）
  updateBuddy(me, camDir, dt, started && !demo); // エサを食べてなついた子が、ダイバーのとなりを泳ぐ（buddy.js）
  streamScreens.update(dt);
  updateSonar(dt); // 魚群探知の一覧（レーダーの下）
  missions.update(dt, { active: started && !demo, me, inFacility, genreName: currentArea ? genreOfArea(currentArea.id).name : '' });

  const world = { hour, cameraPos: me, viewPos: camera.position, creatures };
  scene.fog.density += (stage.active.fog * (STAGE.active === 'outdoor' ? mood.fog : 1) - scene.fog.density) * (1 - Math.exp(-dt * 2));
  for (const c of creatures) {
    // 頭上の目印：観察中の子と、すぐ近く（2m以内）の子には出さない（画面いっぱいになるので）
    // 頭の上の「？」「☆」は、近く（18m）に来たときだけ
    const cd = c.group.position.distanceTo(camera.position);
    c.setBeacon(save.isDiscovered(c.data.id) ? 'star' : 'question', c !== observed && cd > 2.2 && cd < 18);
    c.update(dt, clock, world);
  }
  updateFoods(dt, clock);
  updateCrumbs(dt);
  updateSparkles(dt);
  stage.update(clock, dt, camera.position);
  if (STAGE.active === 'outdoor') city.update(clock, camera.position);
  updateDoors();
  updateTransition(dt);
  water.update(clock, dt, camera.position);
  moonlight.update(clock, camera.position, STAGE.active === 'outdoor');
  seabed.group.visible = STAGE.active === 'outdoor';
  if (STAGE.active === 'outdoor') seabed.update(clock, camera.position);
  fish.group.visible = STAGE.active === 'outdoor';
  streetscape.group.visible = STAGE.active === 'outdoor';
  if (STAGE.active === 'outdoor') streetscape.update(camera.position); // 遠くの部品は描かない
  streetscape.tick(clock); // 海藻の揺れ・光るサンゴ
  signboards.group.visible = STAGE.active === 'outdoor';
  stickers.group.visible = STAGE.active === 'outdoor';
  townsfolk.group.visible = STAGE.active === 'outdoor';
  if (STAGE.active === 'outdoor') townsfolk.update(dt, clock, me);
  signboards.update(clock);
  // 屋根のある店の中では、遠くの施設の光の柱・名前の看板を出さない（店の中に柱や看板が入りこまないように）
  {
    const Ein = embedAt(camera.position.x, camera.position.z, 0.2);
    const inside = Ein && Ein.roofed && camera.position.y < Ein.view.ceilAt(camera.position.x, camera.position.z);
    landmarks.group.visible = STAGE.active === 'outdoor' && !inside;
  }
  landmarks.update(camera.position, clock, wayfind.target);
  // 道案内：入口のリング・近くのお店の案内・光る道
  {
    const outdoor = STAGE.active === 'outdoor';
    const { near, arrived } = wayfind.update(dt, clock, rig.ex.pos, outdoor && !demo);
    if (arrived) {
      ambience.fx('arrive');
      hud.toast(`${arrived.label} に着きました`);
    }
    if (resident && (Math.hypot(resident.pos.x - rig.ex.pos.x, resident.pos.z - rig.ex.pos.z) > 8 || rig.mode !== 'explore' || STAGE.active !== 'outdoor')) closeResident();
    contextNow = resident ? null : pickContext(near);
    hud.setContext(contextNow);
    hud.setNavChip(wayfind.target);
    ambience.update(dt, camera.position, camDir, STAGE.active, started && !demo, started); // BGM はデモ中も鳴らす
  }
  fish.update(dt, clock, me, rig.vel);
  deep.group.visible = STAGE.active === 'outdoor';
  deep.update(clock, dt, me);
  jellyfish.group.visible = STAGE.active === 'outdoor';
  jellyfish.update(clock, dt, me);
  sealife.update(clock, dt, camera.position, STAGE.active === 'outdoor', diver.group.position); // エサを食べた小魚は、ダイバーについてくる
  penguins.update(clock, dt, camera.position, STAGE.active === 'outdoor');
  patrons.update(clock, dt, camera.position, STAGE.active);
  wildlife.update(clock, dt, camera.position, STAGE.active === 'outdoor');
  encounters.update(dt, clock, {
    diver: diver.group.position,
    camDir,
    active: started && !demo && !transit && rig.mode === 'explore' && STAGE.active === 'outdoor' && !aimFood,
    swimming: (rig.swimAmount || 0) > 0.15,
  });
  // 泳いでいると、ひとかきごとに口もとから泡が出る（止まっていても、ときどき）
  {
    const k = Math.floor(rig.stroke / Math.PI);
    if (k !== lastStroke && rig.mode === 'explore' && !transit) {
      lastStroke = k;
      const sw = rig.swimAmount || 0;
      if (sw > 0.15 || Math.random() < 0.25) water.breathe(diver.mouth(), sw > 0.15 ? 3 + Math.floor(Math.random() * 3) : 2);
    }
  }

  // いまいるエリア
  const area = areaAt(me.x, me.z);
  water.setArea(area, dt);
  if (area !== currentArea) {
    currentArea = area;
    hud.setArea(area);
    if (started && !demo) hud.areaBanner(area);
  }
  stepMood(mood, area.id, 1 - Math.exp(-dt * 0.7)); // 生活圏が変わると、数秒かけて水の色・光が変わる
  fogTarget.copy(fogColorFor(area.id, dawn, mood.water));
  scene.fog.color.lerp(fogTarget, 1 - Math.exp(-dt * 1.5));
  if (STAGE.active === 'outdoor') {
    // 空の明かりは、外の基本の色に雰囲気の色を混ぜる（明るさは変えない）
    stage.hemi.color.copy(SKY_BASE[0]).lerp(mood.sky0, 0.6);
    stage.hemi.groundColor.copy(SKY_BASE[1]).lerp(mood.sky1, 0.6);
    stage.hemi.intensity = 3.5 * mood.light;
    city.moodU.caustic.value.copy(mood.caustic);
    city.moodU.shaft.value.copy(mood.shaft);
    seabed.moodU.base.value.copy(mood.grass0);
    seabed.moodU.tip.value.copy(mood.grass1);
  }
  scene.background.copy(scene.fog.color);
  // 頭上の水：外だけ。カメラについてくる
  sky.visible = STAGE.active === 'outdoor';
  sky.position.copy(camera.position);
  skyMat.uniforms.uHorizon.value.copy(scene.fog.color);
  skyMat.uniforms.uTop.value.copy(mood.top).lerp(scene.fog.color, 0.2); // 上を見ると明るい水面の色（生活圏ごと）
  skyMat.uniforms.uTime.value = clock;
  skyMat.uniforms.uCam.value.copy(camera.position);

  hudTick -= dt;
  if (hudTick <= 0) {
    hudTick = 0.25;
    hud.setClock(hour);
    if (observed && !demo) hud.updateObserve(observed);
  }
  hud.updateBubble(dt, project);

  // 地図：自分の位置と向き、見つけた生き物
  camera.getWorldDirection(camDir);
  hud.drawMaps({
    player: me,
    yaw: Math.atan2(-camDir.x, -camDir.z),
    // 魚群探知：生き物（見つけた子は白、まだの子は赤橙の反応）と、魚の群れ（その魚の色の点のかたまり）
    dots: sonarDots(),
    t: clock,
    here: area.id,
    route: wayfind.route,
    routeColor: wayfind.target?.genre.color,
    hub: TOWN.HUB,
    target: wayfind.target,
    // まだ会っていないレア・ひかる個体：レーダーに「このあたり」のぼんやりした輪（正確な場所は出さない）
    rares: townsfolk.agents
      .filter((a) => (a.res.rarity.id === 'rare' || a.res.rarity.id === 'legend') && !save.isMet(a.res.id) && Math.hypot(a.pos.x - me.x, a.pos.z - me.z) < 75)
      .map((a) => ({ x: a.pos.x + ((a.j % 3) - 1) * 6, z: a.pos.z + ((Math.floor(a.j / 3) % 3) - 1) * 6, legend: a.res.rarity.id === 'legend' })),
  });

  pipe.setWater(scene.fog.color, STAGE.active === 'outdoor' ? 1 : 0.35); // 水の色と濁り（遠くのものほど色が抜けて水にとける）
  // 確かめ用：開発者ツールで YAKAI.camOverride = { p: [x, y, z], l: [x, y, z] } にすると、その場所から見る（null で元に戻る）
  if (window.YAKAI?.camOverride) {
    camera.position.set(...YAKAI.camOverride.p);
    camera.lookAt(...YAKAI.camOverride.l);
    camera.updateMatrixWorld();
  }
  pipe.render(scene, camera, dt);
  requestAnimationFrame(frame);
}
// スマホ：動かない街の形と絵は、画面へ送ったら手元の控えを捨てる（メモリ節約。lowmem.js）
// 確かめ用：?blankAfter=秒 で、その秒数のあと空のページへ（メモリを測ったあと、開いたままにしない）
if (params.has('blankAfter')) setTimeout(() => location.replace('about:blank'), (parseFloat(params.get('blankAfter')) || 60) * 1000);
if (params.has('memlog')) {
  fetch('http://localhost:8790/loaded', { mode: 'no-cors' }).catch(() => {});
  // 確かめ用：絵の種類と大きさを記録に送る
  setTimeout(() => {
    const seen = new Set();
    const hist = {};
    const roots = [scene, ...Object.values(STAGE.locs).map((L) => L.group)];
    for (const r of roots)
      r.traverse((o) => {
        for (const m of o.material ? [].concat(o.material) : [])
          for (const k in m) {
            const t = m[k];
            if (!t?.isTexture || seen.has(t)) continue;
            seen.add(t);
            const im = t.image;
            const key = `${im?.constructor?.name} ${Math.max(im?.width || 0, im?.height || 0)}`;
            hist[key] = (hist[key] || 0) + 1;
          }
      });
    const info = { ua: navigator.userAgent, lowmem: LOWMEM, maxTex: renderer.capabilities.maxTextureSize, mem: renderer.info.memory, hist };
    fetch('http://localhost:8790/report?' + encodeURIComponent(JSON.stringify(info)), { mode: 'no-cors' }).catch(() => {});
  }, 3000);
}
if (LOWMEM) {
  freeAfterUpload([streetscape.group, city.group, sealife.group, signboards.group, stickers.group, landmarks.group, ...Object.values(STAGE.locs).map((L) => L.group)]);
  clearSmoothCache();
}
requestAnimationFrame(frame);

// 開発中に触れるように（ブラウザのコンソールから）
window.YAKAI = { encounters, encounter: (k) => encounters.trigger(k, diver.group.position, camDir), foods, dropFood, jellyfish, sealife, wayfind, ambience, routeTo, goHub, renderer, pipe, hud, signboards, stickers, townsfolk, scene, camera, creatures, rig, diver, landmarks, FACILITIES, goFacility, save, areaById, startDemo, enterObserve, stage, STAGE, goArea, moveTo, city, fish, deep, streetscape, seabed, penguins, patrons, wildlife, BUDDY, missions };
