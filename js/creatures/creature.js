// =============================================================
//  生き物1体の動きと反応
//  状態：wander（うろうろ）/ idle（休む）/ seek（エサへ向かう）
//        eat（食べる）/ react（喜ぶ・怒る・隠れる）/ sleep（寝る）
// =============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { homeOf, spotOf, outdoorHome } from '../world/stage.js';
import * as TOWN from '../world/town.js';
import { buildPlaceholder } from './placeholders.js';
import { emoteTexture } from '../world/textures.js';
import { NEED_LINES } from '../data/creatures.js';
import { loadGLTF } from '../world/glbCache.js';
import { BUDDY, BUDDY_TIME, newSeat, seatPos, catchUp, notify } from '../game/buddy.js';

const BUDDY_TETHER = 45; // 主役の子は、自分の場所の地図の中だけ：食べた場所からこれより離れると、あきらめて戻る（m）

const gltfLoader = new GLTFLoader();
const CREATURES_SPEAK = false; // 生き物のセリフ（ふきだし）を出すか

// GLBの材質（PBR）を、街と同じレトロな陰影（Lambert）に置きかえる。
// テクスチャはドットがにじまないよう最近傍で拡大し、光る部分（emissive）はネオンと同じくブルームで光らせる。
const CREATURE_SELF_LIGHT = 0.45; // 生き物の「うっすら光る」強さ（0で無し）
export function toRetroMaterial(m) {
  for (const tex of [m.map, m.emissiveMap]) {
    if (!tex) continue;
    tex.magFilter = THREE.LinearFilter; // 近くでもドット（ブロック）に見えないよう、なめらかに拡大
    tex.anisotropy = 8; // 斜めに見る壁・道もつぶれないように
    tex.minFilter = THREE.LinearMipmapLinearFilter; // 遠くはなめらかに縮める（高い解像度でちらつかないように）
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
  }
  const glow = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b > 0.01 || m.emissiveMap);
  const out = new THREE.MeshLambertMaterial({
    name: m.name,
    map: m.map || null,
    color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1),
    // 光る材質はそのまま光らせる。それ以外も自分の色でうっすら光らせて、暗い夜道でも見えるように
    emissive: glow ? m.emissive.clone() : new THREE.Color(1, 1, 1),
    emissiveMap: glow ? m.emissiveMap || null : m.map || null,
    emissiveIntensity: glow ? 1.0 : m.map ? CREATURE_SELF_LIGHT : 0,
    userData: { selfLight: !glow && !!m.map },
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    side: m.side,
    vertexColors: m.vertexColors,
  });
  return out;
}
// ---------- 個体差：色と模様 ----------
// look = { hue, sat, light, pattern: 'dots' | 'stripes' | 'patch', patternColor, patternAmount }
// GLB のテクスチャの色を、YIQ という色の表し方で回して（色相）、あざやかさ・明るさを変える。
// 模様は体の形（モデルの中の座標）にのせるので、動いてもずれない
const PATTERN_ID = { dots: 1, stripes: 2, patch: 3 };
function applyLook(mat, look, patScale) {
  const u = {
    uHue: { value: look.hue || 0 },
    uSat: { value: look.sat ?? 1 },
    uLight: { value: look.light ?? 1 },
    uPat: { value: PATTERN_ID[look.pattern] || 0 },
    uPatCol: { value: new THREE.Color(look.patternColor || '#ffffff') },
    uPatAmt: { value: look.patternAmount ?? 0.6 },
    uPatScale: { value: patScale },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPatPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatPos = transformed;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPatPos;
        uniform float uHue; uniform float uSat; uniform float uLight;
        uniform float uPat; uniform vec3 uPatCol; uniform float uPatAmt; uniform float uPatScale;
        vec3 lookColor(vec3 c) {
          const mat3 toYIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
          const mat3 toRGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
          vec3 q = toYIQ * c;
          float cs = cos(uHue); float sn = sin(uHue);
          q.yz = vec2(q.y * cs - q.z * sn, q.y * sn + q.z * cs) * uSat;
          q.x *= uLight;
          return max(toRGB * q, 0.0);
        }
        float lookPattern() {
          vec3 p = vPatPos * uPatScale;
          if (uPat < 0.5) return 0.0;
          if (uPat < 1.5) { vec3 f = fract(p) - 0.5; return 1.0 - smoothstep(0.17, 0.24, length(f)); }
          if (uPat < 2.5) return step(0.55, fract(p.x * 0.55 + p.y * 0.2));
          return smoothstep(0.15, 0.35, sin(p.x * 1.3 + sin(p.y * 2.1)) * sin(p.z * 1.1 + sin(p.x * 1.7)));
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        diffuseColor.rgb = mix(lookColor(diffuseColor.rgb), uPatCol, lookPattern() * uPatAmt);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance = mix(lookColor(totalEmissiveRadiance), uPatCol * max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)), lookPattern() * uPatAmt);`,
      );
  };
  mat.customProgramCacheKey = () => 'look';
  mat.needsUpdate = true;
}

// 大好物を食べたときの、その子だけの動き（creatures.js の favReact.motion）。st = リアクションが始まってからの秒数
//  返す値：hop 上へ（大きさ3のとき m）・rx 前後の傾き・rz 左右の傾き・spin 回る速さ（ラジアン/秒）・sq つぶれ・roll 横まわり・flip 宙返り
const FAV_MOTION = {
  spin: (st) => ({ spin: 7, hop: Math.abs(Math.sin(st * 5)) * 0.25 }),
  flash: (st) => ({ spin: 11, sq: 0.5 + 0.5 * Math.sin(st * 20) }),
  bounce: (st) => ({ hop: Math.abs(Math.sin(st * 7)) * 0.6 }),
  hop: (st) => ({ hop: Math.abs(Math.sin(st * 5.5)) * 0.9, rz: Math.sin(st * 5.5) * 0.12 }),
  headbang: (st) => ({ rx: Math.abs(Math.sin(st * 9)) * 0.35, rz: Math.sin(st * 4.5) * 0.15 }),
  flex: (st) => ({ rx: -0.3, hop: Math.abs(Math.sin(st * 3)) * 0.3, sq: Math.abs(Math.sin(st * 6)) * 0.6 }),
  sway: (st) => ({ rz: Math.sin(st * 2.2) * 0.35, rx: Math.sin(st * 1.1) * 0.12 }),
  waltz: (st) => ({ spin: 1.6, rz: Math.sin(st * 1.6) * 0.2, hop: 0.1 + Math.sin(st * 1.6) * 0.1 }),
  rise: (st, dur) => ({ hop: Math.sin(Math.min(1, st / dur) * Math.PI) * 1.6, spin: 1.2 }),
  nod: (st) => ({ rx: Math.max(0, Math.sin(st * 2.5)) * 0.3 }),
  rock: (st) => ({ rz: Math.sin(st * 3) * 0.2, hop: Math.abs(Math.sin(st * 3)) * 0.15 }),
  shake: (st) => ({ rz: Math.sin(st * 22) * 0.18, hop: 0.15 }),
  roll: (st) => ({ roll: st * 5 }),
  jump: (st) => {
    const ph = (st % 1.4) / 1.4;
    return { hop: Math.sin(ph * Math.PI) * 1.2, spin: ph < 0.5 ? 9 : 0 };
  },
  dash: (st) => ({ rz: 0.25 }), // ぐるっと回る移動は update の react で
  flip: (st) => {
    const ph = Math.min(1, (st % 2) / 1.2);
    return { flip: ph * Math.PI * 2, hop: Math.sin(ph * Math.PI) * 0.6 };
  },
};

const tmp = new THREE.Vector3();
const pick = (arr) => (arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : null);

export class Creature {
  constructor(data, scene, { onEvent }) {
    this.data = data;
    this.scene = scene;
    this.onEvent = onEvent || (() => {});
    // 暮らす場所：loc＝外か店の中か（表示の切り替え）、nav＝歩く地図（路地・大通り・店の中・街の道）
    const spotKey = data.hangout ? data.hangout.spot || data.hangout.act : null; // たまり場の場所（個体ごとに別の場所もある）
    const home = data.giant ? outdoorHome(data.area) : homeOf(spotKey, data.area, data.home); // 巨大な子は外（店には入らない）
    this.loc = home.loc;
    this.nav = home.nav;
    this.region = home.region; // 地図の中で歩きまわる範囲（null = ぜんぶ）
    this.radius = this.nav.radiusFor(data.size); // 壁・机にぶつかる半径（＝道順を探すときに空ける幅）
    this.clear = this.radius;
    this.k = data.size / 3; // 動きの大きさ（体の大きさに合わせる）
    this.phase = Math.random() * 10;
    this.route = []; // 曲がり角を経由する道順
    this.swims = data.habitat === 'swim';

    this.group = new THREE.Group(); // 位置
    this.body = new THREE.Group(); // 向き・つぶれ
    this.group.add(this.body);
    scene.add(this.group);

    this.vel = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.state = 'idle';
    this.stateTime = 0;
    this.target = new THREE.Vector3();
    this.food = null;
    this.react = null; // 'happy' | 'angry' | 'hide' | 'refuse'
    this.petMeter = 0;
    this.lastHeart = 0;
    this.squish = 0;
    this.affinity = 0;
    this.observed = false;
    this.wiggles = [];
    this.energy = 1;
    // お腹と眠気（観察できる「いまの調子」）。hunger 0 = まんぷく → 1 = ぺこぺこ、sleepiness 0 = ぱっちり → 1 = うとうと
    this.hunger = 0.1 + Math.random() * 0.5;
    this.fatigue = Math.random() * 0.35; // 起きている時間の疲れ
    // 個体ごとの体質：お腹の減る速さ（秒）と、眠くなりにくさ（秒）
    this.hungerTime = data.hungerTime || 420 + Math.random() * 480;
    this.stamina = data.stamina || 900 + Math.random() * 900;
    this.sleepiness = 0;
    this.needs = { hungry: false, sleepy: false };
    this.needTimer = 3 + Math.random() * 6; // 次にお腹・眠気のしぐさをするまで
    this.needSeen = { hungry: 0, sleepy: 0 }; // 観察中に見ていた秒数（観察ノート用）
    this.body.rotation.order = 'YXZ'; // 向き → 前後の傾き（お辞儀）→ 左右の傾き の順に回す

    // たまり場ですること（creatures.js の hangout、場所は stage.js の SPOTS）
    this.spotDef = spotKey ? spotOf(spotKey) : null;
    this.hang = this.spotDef ? data.hangout : null;
    this.pose = { y: 0, rx: 0, rz: 0, fwd: 0 }; // いまの体の傾き・上下・前へのつき出し
    this.poseT = { y: 0, rx: 0, rz: 0, fwd: 0 }; // 目標

    // 初期位置：自分のエリアの中の歩ける所
    const start = this.nav.randomPoint(this.region, this.clear);
    this.group.position.set(start.x, this.swims ? this.swimY() : this.nav.floorAt(start.x, start.z), start.z);
    this.pickWanderTarget();
    // 7割の子は、はじめからたまり場にいる（hangout.start で変えられる。DJのカニは必ず）
    if (this.hang && Math.random() < (this.hang.start ?? 0.7)) {
      const sp = this.hangSpot();
      this.group.position.set(sp.x, sp.y, sp.z);
      this.yaw = sp.yaw;
      this.spot = sp;
      this.beginHang();
      this.hangT = Math.random() * this.hangDur * 0.5;
      // 酔っ払いは半分の確率で、もう自販機の前で寝ている
      if (this.hang.act === 'drunk' && Math.random() < 0.5) {
        const e = this.spotDef.end;
        this.group.position.set(e.x, this.nav.floorAt(e.x, e.z), e.z);
        this.actStep = 1;
      }
    }

    // 巨大な子（クジラ）：カラオケ店の上を中心に、ビルより高いところを大きな輪を描いて回る
    if (data.giant) {
      this.giant = true;
      this.hang = null;
      this.spotDef = null;
      const S = spotOf('sing'); // カラオケ 深夜歌館
      const D = TOWN.DISTRICTS.find((d) => d.area.id === data.area);
      this.giantC = S ? { x: S.x, z: S.z } : { x: D?.cx ?? 0, z: D?.cz ?? 0 };
      this.giantA = Math.random() * Math.PI * 2;
      this.giantR = 24 + data.size;
      this.group.position.set(this.giantC.x + Math.cos(this.giantA) * this.giantR, this.giantY(this.giantC.x, this.giantC.z), this.giantC.z + Math.sin(this.giantA) * this.giantR);
      this.setState('cruise');
    }

    // 当たり判定（見えない球）：クリックや撫でる判定を取りやすくする（小さな子でも押しやすいように、半径は 0.35m 以上）
    const hr = Math.max(0.35, data.size * 0.6);
    this.hitbox = new THREE.Mesh(new THREE.SphereGeometry(hr, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    this.hitbox.position.y = data.size * 0.35;
    this.hitbox.userData.creature = this;
    this.group.add(this.hitbox);

    // 頭の上の感情アイコン
    this.emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    this.emoteSprite.visible = false;
    this.emoteSprite.material.color.setScalar(1.6);
    this.group.add(this.emoteSprite);
    this.emoteTime = 0;

    // 頭上に浮かぶ目印（？／★）。霧を無視して遠くからでも光って見える
    this.beacon = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: emoteTexture('question'), transparent: true, depthWrite: false, fog: false }),
    );
    this.beacon.material.color.setScalar(2.2); // ネオンと同じくブルームで光る
    this.beacon.visible = false;
    this.group.add(this.beacon);
  }

  async load() {
    if (this.data.model) {
      try {
        const gltf = await loadGLTF(this.data.model);
        const model = gltf.scene;
        const bodies = [];
        const converted = new Map(); // 同じ材質を共有している部品は同じものを使う
        model.traverse((o) => {
          if (!o.isMesh || !o.material) return;
          o.frustumCulled = false; // 骨で動くと本来の枠からはみ出して消えることがあるため
          if (o.isSkinnedMesh) bodies.push(o);
          const toRetro = (m) => {
            if (!converted.has(m)) converted.set(m, toRetroMaterial(m));
            return converted.get(m);
          };
          o.material = Array.isArray(o.material) ? o.material.map(toRetro) : toRetro(o.material);
        });
        // 大きさ・足元は「骨で動く本体」だけで測る（泡やキラキラの小物は含めない）
        model.updateMatrixWorld(true);
        const box = new THREE.Box3();
        (bodies.length ? bodies : [model]).forEach((o) => box.expandByObject(o));
        const size = box.getSize(new THREE.Vector3());
        const k = this.data.size / Math.max(size.x, size.y, size.z);
        // 個体差（色・模様）。模様は部品の長さあたり7個くらい（部品ごとの大きさで測る）
        if (this.data.look) {
          const dims = new Map();
          model.traverse((o) => {
            if (!o.isMesh) return;
            o.geometry.computeBoundingBox();
            const g = o.geometry.boundingBox.getSize(new THREE.Vector3());
            const d = Math.max(g.x, g.y, g.z) || 1;
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) dims.set(m, Math.max(dims.get(m) || 0, d));
          });
          for (const m of converted.values()) applyLook(m, this.data.look, 7 / (dims.get(m) || 1));
        }
        model.scale.setScalar(k);
        const center = box.getCenter(new THREE.Vector3());
        model.position.set(-center.x * k, -box.min.y * k, -center.z * k);
        const holder = new THREE.Group();
        holder.rotation.y = this.data.yaw || 0; // 正面合わせ
        holder.add(model);
        this.body.add(holder);
        this.height = size.y * k;
        if (gltf.animations.length) {
          this.mixer = new THREE.AnimationMixer(model);
          const named = this.data.clips && Object.keys(this.data.clips).length;
          // clips が空なら、部品ごとに分かれた動き（体・泡・EQバー…）を1本のループにまとめる
          this.clips = named
            ? gltf.animations
            : [new THREE.AnimationClip('Loop', -1, gltf.animations.flatMap((c) => c.tracks))];
          this.playClip('idle');
        }
        this._finishLoad();
        return;
      } catch (e) {
        console.warn(`[${this.data.name}] GLBを読めなかったので仮モデルを使います:`, e);
      }
    }
    const ph = buildPlaceholder(this.data);
    this.body.add(ph.root);
    this.wiggles = ph.wiggles;
    this.hideable = ph.hideable;
    this.height = ph.height;
    this._finishLoad();
  }

  _finishLoad() {
    // 店の中は照明が明るいので、うっすら光る分は控えめに（白く飛ばないように）
    if (this.loc.indoor) {
      this.body.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (m.userData?.selfLight && !m.userData.dimmed) {
            m.emissiveIntensity *= 0.3;
            m.userData.dimmed = true;
          }
        }
      });
    }
    this.emoteSprite.position.y = this.height + 0.3;
    this.emoteSprite.scale.setScalar(0.45);
    this.beacon.position.y = this.height + 0.75;
    this.beacon.scale.setScalar(0.34);
  }

  // 頭上の目印：まだ見つけていない子は「？」、見つけた子は「★」
  setBeacon(kind, on) {
    this.beacon.visible = on;
    if (on && this.beaconKind !== kind) {
      this.beaconKind = kind;
      this.beacon.material.map = emoteTexture(kind);
      this.beacon.material.needsUpdate = true;
    }
  }

  // GLBのアニメーション切り替え（clips に名前の対応表を書く）
  playClip(stateName) {
    if (!this.mixer) return;
    const want = (this.data.clips && this.data.clips[stateName]) || stateName;
    const clip =
      this.clips.find((c) => c.name === want) ||
      this.clips.find((c) => c.name.toLowerCase().includes(stateName)) ||
      this.clips[0];
    if (this.currentClip === clip) return;
    const next = this.mixer.clipAction(clip);
    next.reset().fadeIn(0.3).play();
    if (this.currentAction) this.currentAction.fadeOut(0.3);
    this.currentAction = next;
    this.currentClip = clip;
  }

  // ---------- 行動 ----------
  // 泳ぐ高さ（天井にぶつからない範囲）
  // 巨大な子の泳ぐ高さ：まわりのビルより、体の半分くらい上
  giantY(x, z) {
    let h = 0;
    for (const [dx, dz] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) h = Math.max(h, TOWN.heightAt(x + dx, z + dz));
    return Math.max(20, h + this.data.size * 0.5 + 4);
  }

  swimY() {
    // 店の中は天井の照明に近づかないよう低めに（範囲は地図ごと：stage.js の swimRange）
    const [lo, hi] = this.nav.swimRange(this.height || this.data.size * 0.5, this.loc);
    return lo + Math.random() * Math.max(0.1, hi - lo);
  }

  // エリアの中の歩ける所から行き先を選び、曲がり角を経由する道順を作る
  pickWanderTarget() {
    const y = this.swims ? this.swimY() : 0;
    const p = this.group.position;
    const goal = this.nav.randomPoint(this.region, this.clear);
    // 箱の上・カウンターの中など、歩けない所にいるときは、まずいちばん近い通れる所へ出る
    const from = this.nav.sdAt(p.x, p.z) < this.clear ? this.nav.nearestOpen(p.x, p.z, this.clear + 0.05) : null;
    this.route = this.nav.route(from || p, goal, this.clear).map((q) => new THREE.Vector3(q.x, y, q.z));
    if (from) this.route.unshift(new THREE.Vector3(from.x, y, from.z));
    this.escaping = !!from; // 出るまでは壁で止めない
    if (!this.route.length) this.route.push(p.clone());
    this.target.copy(this.route.shift());
  }

  setState(s) {
    // エサを追うのをやめた（食べずに）→ エサを手ばなす（ほかの子が取りに行けるように）
    if (this.food && s !== 'seek' && s !== 'eat') {
      if (this.food.claimedBy === this) this.food.claimedBy = null;
      this.food = null;
    }
    if (s === 'seek') {
      this.seekBest = Infinity;
      this.seekStall = 0;
    }
    this.state = s;
    this.stateTime = 0;
    const clipFor = { cruise: 'swim', wander: 'swim', seek: 'swim', buddy: 'swim', idle: 'idle', eat: 'eat', react: 'pet', sleep: 'idle', doze: 'idle' };
    this.playClip(clipFor[s] || 'idle');
  }

  isAwake(hour) {
    const [a, b] = this.data.active || [0, 24];
    return hour >= a && hour < b;
  }

  emote(kind, dur = 1.6) {
    this.emoteSprite.material.map = emoteTexture(kind);
    this.emoteSprite.material.needsUpdate = true;
    this.emoteSprite.visible = true;
    this.emoteTime = dur;
    this.emoteDur = dur;
  }

  // セリフ：いまは喋らない（ふきだしを出さない）。気持ちは頭の上のマーク（♪・♥・💢…）と動きで伝える
  // 喋らせたくなったら CREATURES_SPEAK を true に
  say(key) {
    if (!CREATURES_SPEAK) return null;
    const line = pick(this.data.lines?.[key] || NEED_LINES[key]);
    if (line) this.onEvent(this, 'say', line);
    return line;
  }

  note(key) {
    this.onEvent(this, 'note', key);
  }

  // ---------- たまり場 ----------
  // たまり場の定位置（act ごと）。{ x, y, z, yaw }。y は足元（泳ぐ子は浮かぶ高さ）
  hangSpot() {
    const S = this.spotDef;
    const fy = (x, z, y) => (y != null ? y : this.swims ? 1.2 : this.nav.floorAt(x, z));
    if (S.ellipse) {
      const E = S.ellipse;
      return { x: E.x + E.rx, y: fy(E.x + E.rx, E.z, S.y), z: E.z, yaw: 0 };
    }
    if (S.points) {
      const q = S.points[0];
      return { x: q.x, y: fy(q.x, q.z, S.y), z: q.z, yaw: q.yaw ?? S.yaw ?? 0 };
    }
    return { x: S.x, y: fy(S.x, S.z, S.y), z: S.z, yaw: S.yaw ?? 0 };
  }

  // たまり場へ向かう：歩ける所を通って定位置まで（最後の1歩は机や箱の上でもよい）
  goHang() {
    const sp = this.hangSpot();
    const y = this.swims ? sp.y : 0;
    const p = this.group.position;
    const from = this.nav.sdAt(p.x, p.z) < this.clear ? this.nav.nearestOpen(p.x, p.z, this.clear + 0.05) : null;
    this.route = this.nav.route(from || p, sp, this.clear).map((q) => new THREE.Vector3(q.x, y, q.z));
    if (from) this.route.unshift(new THREE.Vector3(from.x, y, from.z));
    this.escaping = !!from;
    const last = this.route[this.route.length - 1];
    if (!last || Math.hypot(last.x - sp.x, last.z - sp.z) > 0.2) this.route.push(new THREE.Vector3(sp.x, y, sp.z));
    this.target.copy(this.route.shift());
    this.spot = sp;
    this.setState('goHang');
  }

  beginHang() {
    if (!this.spot) this.spot = this.hangSpot();
    const [a, b] = this.hang.time || [25, 50];
    this.hangDur = a + Math.random() * (b - a);
    this.hangT = 0;
    this.hangNoted = false;
    this.hangYaw = this.spot.yaw;
    this.actTimer = 0;
    this.actStep = 0;
    this.orbitA = 0;
    this.setState('hang');
  }

  // 点から点へ歩く（着いたら true）
  _walkTo(q, pos, out) {
    if (Math.hypot(pos.x - q.x, pos.z - q.z) > 0.35) {
      out.v = tmp.set(q.x, pos.y, q.z);
      this.hangYaw = Math.atan2(q.x - pos.x, q.z - pos.z);
      return false;
    }
    return true;
  }

  // たまり場での動き。移動したいときは行き先（Vector3）を返す
  _hangUpdate(dt, t, world) {
    const pos = this.group.position;
    const sp = this.spot;
    const S = this.spotDef;
    const h = (this.hangT += dt);
    this.actTimer += dt;
    const camDist = pos.distanceTo(world.cameraPos);
    const pt = this.poseT;
    Object.assign(pt, { y: 0, rx: 0, rz: 0, fwd: 0 });
    const out = { v: null };
    const stay = () => {
      // 定位置にとどまる（少しずれたら戻る）
      if (Math.hypot(pos.x - sp.x, pos.z - sp.z) > 0.3) out.v = tmp.set(sp.x, pos.y, sp.z);
    };
    const faceCam = () => Math.atan2(world.cameraPos.x - pos.x, world.cameraPos.z - pos.z);
    const ease = (k) => 1 - Math.exp(-dt * k);
    // 楕円の上を回る（a = 角度）
    const onEllipse = (a, y, k = 2) => {
      const E = S.ellipse;
      pos.x += (E.x + Math.cos(a) * E.rx - pos.x) * ease(k);
      pos.z += (E.z + Math.sin(a) * E.rz - pos.z) * ease(k);
      pos.y += (y - pos.y) * ease(k);
      this.hangYaw = Math.atan2(-Math.sin(a) * E.rx, Math.cos(a) * E.rz); // 進む向き
    };

    switch (this.hang.act) {
      case 'dj': {
        // DJ卓のうしろで、124BPMに合わせて上下に揺れる。ときどき客席（路地）を見回す
        stay();
        const beat = (h * 124) / 60;
        pt.y = Math.abs(Math.sin(beat * Math.PI)) * 0.25;
        pt.rz = Math.sin(beat * Math.PI) * 0.1;
        pt.rx = 0.08;
        this.hangYaw = sp.yaw + Math.sin(h * 0.5) * 0.4;
        this.energy = 2.2;
        if (this.actTimer > 7) {
          this.actTimer = 0;
          this.emote('note', 1.4);
        }
        break;
      }
      case 'guard': {
        // 店の入口の横で見張る。ゆっくり見回して、ときどきシュッとパンチ
        stay();
        this.hangYaw = camDist < 6 ? faceCam() : sp.yaw + Math.sin(h * 0.35) * 0.9;
        const c = this.actTimer % 6.5;
        if (c > 5.8) {
          pt.fwd = Math.sin(((c - 5.8) / 0.7) * Math.PI) * 0.7;
          this.energy = 2.5;
          if (this.actStep === 0) {
            this.actStep = 1;
            this.emote('bang', 0.8);
            if (camDist < 5) this.say('greet');
          }
        } else {
          this.actStep = 0;
          this.energy = 0.9;
        }
        break;
      }
      case 'orbit': {
        // シャンパンタワーのまわりを泳ぐ。18秒ごとに止まって、くるっと1回転のポーズ
        const c = h % 18;
        if (c < 14) {
          this.orbitA += dt * 0.45;
          onEllipse(this.orbitA, S.y + Math.sin(h * 0.8) * 0.15);
          this.actStep = 0;
          this.energy = 1.2;
        } else {
          if (this.actStep === 0) {
            this.actStep = 1;
            this.poseYaw = this.yaw;
            this.emote('star', 1.6);
          }
          this.hangYaw = this.poseYaw + ((c - 14) / 4) * Math.PI * 2;
          this.yaw = this.hangYaw; // 1回転はそのまま見せる
          this.energy = 2;
        }
        break;
      }
      case 'sway': {
        // 席の横でゆらゆら。人が近づくと、そっちを向いてハート
        stay();
        pt.rz = Math.sin(h * 1.3) * 0.13;
        pt.y = Math.max(0, Math.sin(h * 2.6)) * 0.06;
        this.hangYaw = camDist < 6 ? faceCam() : sp.yaw;
        if (camDist < 4 && this.actTimer > 12) {
          this.actTimer = 0;
          this.emote('heart', 1.6);
          this.say('greet');
        }
        break;
      }
      case 'sweep': {
        // 店の前を行ったり来たり。端に着いたらお辞儀
        const q = S.points[this.actStep % 2 === 0 ? 1 : 0];
        if (this.bowT > 0) {
          this.bowT -= dt;
          pt.rx = 0.5 * Math.sin(Math.min(1, (1.6 - this.bowT) / 1.6) * Math.PI);
          if (camDist < 6) this.hangYaw = faceCam();
        } else if (this._walkTo(q, pos, out)) {
          this.actStep++;
          this.bowT = 1.6;
          this.emote('note', 1.2);
          if (camDist < 5) this.say('greet');
        }
        break;
      }
      case 'drunk': {
        // 路地を千鳥足で自販機へ。着いたら横になって寝る
        const end = S.end;
        if (this.actStep === 0) {
          const dx = end.x - pos.x;
          const dz = end.z - pos.z;
          const d = Math.hypot(dx, dz) || 1;
          const lateral = Math.sin(h * 0.9) * 0.6; // 進む向きと直角に、ふらふら
          out.v = tmp.set(end.x - (dz / d) * lateral, pos.y, end.z + (dx / d) * lateral);
          pt.rz = Math.sin(h * 1.7) * 0.32;
          this.hangYaw = Math.atan2(dx, dz) + Math.sin(h * 0.9) * 0.4;
          this.energy = 0.8;
          if (d < 0.6) {
            this.actStep = 1;
            this.emote('zzz', 2);
          }
          if (this.actTimer > 6) {
            this.actTimer = 0;
            this.emote('dots', 1.2);
          }
        } else {
          // 横に倒れて寝る
          pt.rz = 1.0;
          pt.y = 0.66;
          this.energy = 0.3;
          this.hangYaw = S.yaw;
          if (this.actTimer > 5) {
            this.actTimer = 0;
            this.emote('zzz', 2);
          }
        }
        break;
      }
      case 'taxi': {
        // 乗り場の先頭で客待ち → 空車のまま大通りの端まで流して、戻ってくる
        if (this.actStep === 0) {
          stay();
          this.hangYaw = camDist < 6 ? faceCam() : sp.yaw;
          pt.y = Math.sin(h * 1.4) * 0.12;
          this.energy = 0.7;
          if (camDist < 5 && this.actTimer > 9) {
            this.actTimer = 0;
            this.emote('question', 1.4);
            this.say('greet');
          }
          if (this.actTimer > 14 && camDist > 6) {
            this.actStep = 1;
            this.actTimer = 0;
          }
        } else {
          const goal = this.actStep === 1 ? S.far : sp;
          this.energy = 1.6;
          if (this._walkTo(goal, pos, out)) {
            this.actStep = this.actStep === 1 ? 2 : 0;
            this.actTimer = 0;
            if (this.actStep === 0) this.emote('note', 1.2);
          }
        }
        break;
      }
      case 'rock': {
        // タクシー待ちで、ベビーカーを前後にゆらしてあやす。ときどきため息
        stay();
        pt.fwd = Math.sin(h * 1.6) * 0.2;
        pt.rx = Math.sin(h * 1.6) * 0.04;
        this.hangYaw = sp.yaw + Math.sin(h * 0.25) * 0.25;
        this.energy = 0.8;
        if (this.actTimer > 10) {
          this.actTimer = 0;
          this.emote('dots', 1.6);
          if (camDist < 5) this.say('greet');
        }
        break;
      }
      case 'sing': {
        // カラオケの前で熱唱。24秒ごとのサビで少し浮き上がって、ゆっくり1回転
        const c = h % 24;
        pos.x += (sp.x - pos.x) * ease(1.5);
        pos.z += (sp.z - pos.z) * ease(1.5);
        const lift = c < 16 ? 0 : Math.sin(((c - 16) / 8) * Math.PI) * 0.25;
        pos.y += (sp.y + lift + Math.sin(h * 0.7) * 0.12 - pos.y) * ease(1.5);
        pt.rx = -0.12 - Math.max(0, Math.sin(h * 2.2)) * 0.14; // 顔を上げて歌う
        if (c < 16) {
          this.actStep = 0;
          this.hangYaw = camDist < 8 ? faceCam() : sp.yaw;
          this.energy = 1.2;
          if (this.actTimer > 3.5) {
            this.actTimer = 0;
            this.emote('note', 1.6);
            if (camDist < 6 && Math.random() < 0.35) this.say('talk');
          }
        } else {
          if (this.actStep === 0) {
            this.actStep = 1;
            this.poseYaw = this.yaw;
            this.emote('star', 1.8);
          }
          this.hangYaw = this.poseYaw + ((c - 16) / 8) * Math.PI * 2;
          this.yaw = this.hangYaw;
          this.energy = 2;
        }
        break;
      }
      case 'loiter': {
        // 店の前でたむろ。人が来たらガンを飛ばす。ときどき少し横へ移る
        const q = S.points[this.actStep % S.points.length];
        const arrived = this._walkTo(q, pos, out);
        pos.y += (S.y + Math.sin(h * 0.9) * 0.1 - pos.y) * ease(2);
        pt.rz = Math.sin(h * 0.45) * 0.08; // だらっと傾く
        if (arrived) this.hangYaw = camDist < 6 ? faceCam() : (S.yaw ?? 0) + Math.sin(h * 0.3) * 0.5;
        this.energy = 0.7;
        if (camDist < 4.5 && this.actTimer > 10) {
          this.actTimer = 0;
          this.emote('bang', 1);
          this.say('greet');
        } else if (this.actTimer > 16 && camDist > 6) {
          this.actTimer = 0;
          this.actStep++;
        }
        break;
      }
      case 'smoke': {
        // カウンターの中で一服。人が来たら「あら、いらっしゃい」
        stay();
        pos.y += (sp.y + Math.sin(h * 0.6) * 0.08 - pos.y) * ease(2);
        this.hangYaw = camDist < 6 ? faceCam() : sp.yaw + Math.sin(h * 0.2) * 0.6;
        this.energy = 0.6;
        if (this.actTimer > 9) {
          this.actTimer = 0;
          if (camDist < 5) {
            this.emote('heart', 1.4);
            this.say('greet');
          } else this.emote('dots', 1.6);
        }
        break;
      }
      case 'serve': {
        // トレイを持って、ステージの前とテーブルを順に回る。止まったら会釈、人が来たら注文を聞く
        const q = S.points[this.actStep % S.points.length];
        if (!this._walkTo(q, pos, out)) {
          pt.y = Math.abs(Math.sin(h * 7)) * 0.12; // ぴょこぴょこ歩く
          this.energy = 1.6;
          this.actTimer = 0;
        } else {
          this.hangYaw = camDist < 5 ? faceCam() : q.yaw;
          pt.rx = this.actTimer < 1.2 ? 0.3 * Math.sin((this.actTimer / 1.2) * Math.PI) : 0; // 着いたら会釈
          this.energy = 1;
          if (camDist < 4 && this.actTimer > 8) {
            this.actTimer = 0;
            this.emote('note', 1.4);
            this.say('greet');
          } else if (this.actTimer > 6 && camDist > 4) {
            this.actTimer = 0;
            this.actStep++;
          }
        }
        // カウンターの中（bartend）：踏み台に乗って、上半身をカウンターの上に出す（lift：持ち上げる m／lean：頭を起こす）
        pt.y += S.lift || 0;
        pt.rx += S.lean || 0;
        break;
      }
      case 'stream': {
        // 仰向けに浮かんでゲーム配信。ゆっくり回りながら、ときどき大きくリアクション
        stay();
        pos.y += (sp.y - pos.y) * ease(2);
        if (this.reactT > 0) {
          this.reactT -= dt;
          pt.y = Math.sin(((1.2 - this.reactT) / 1.2) * Math.PI) * 0.9;
          pt.rz = Math.sin(this.reactT * 14) * 0.15;
          this.energy = 2.4;
        } else {
          pt.y = Math.sin(h * 0.8) * 0.2;
          this.energy = 0.9;
        }
        this.hangYaw = camDist < 5 ? faceCam() : sp.yaw + h * 0.12; // のんびり回る
        if (this.actTimer > 7 + Math.random() * 3) {
          this.actTimer = 0;
          this.reactT = 1.2;
          const r = Math.random();
          this.emote(r < 0.4 ? 'bang' : r < 0.7 ? 'star' : 'anger', 1.3);
          if (camDist < 5) this.say('talk');
        }
        break;
      }
      case 'hop': {
        // テーブルを順に、ぴょんぴょん跳ねて回る。止まると席を向いて、人が来たら「おかえりなさいませ」
        const q = S.points[this.actStep % S.points.length];
        if (!this._walkTo(q, pos, out)) {
          pt.y = Math.abs(Math.sin(h * 5)) * 0.9; // ぴょん、ぴょん
          this.energy = 1.8;
          this.actTimer = 0;
        } else {
          this.hangYaw = camDist < 5 ? faceCam() : q.yaw;
          pt.rz = Math.sin(h * 3) * 0.08;
          this.energy = 1.2;
          if (camDist < 4 && this.actTimer > 7) {
            this.actTimer = 0;
            this.emote('heart', 1.6);
            this.say('greet');
          } else if (this.actTimer > 4 && camDist > 4) {
            this.actTimer = 0;
            this.actStep++;
          }
        }
        break;
      }
      case 'guitar': {
        // 路上ライブでギターをかき鳴らす。150BPMでヘッドバンギング、ときどきジャンプ
        stay();
        const beat = (h * 150) / 60;
        pt.rx = Math.abs(Math.sin(beat * Math.PI)) * 0.25;
        this.hangYaw = sp.yaw + Math.sin(h * 0.4) * 0.5;
        this.energy = 2.2;
        if (this.jumpT > 0) {
          this.jumpT -= dt;
          pt.y = Math.sin(((0.8 - this.jumpT) / 0.8) * Math.PI) * 1.1;
        }
        if (this.actTimer > 9) {
          this.actTimer = 0;
          this.jumpT = 0.8;
          this.emote(Math.random() < 0.5 ? 'star' : 'note', 1.3);
          if (camDist < 6) this.say('talk');
        }
        break;
      }
      case 'cruise': {
        // 大通りを、電飾を光らせて大きく回る。30秒ごとに少し止まって休憩
        const c = h % 30;
        if (c < 24) {
          this.orbitA += dt * (S.speed ? S.speed / ((S.ellipse.rx + S.ellipse.rz) / 2) : 0.2); // speed があれば、その速さ（m/秒）で
          onEllipse(this.orbitA, S.y + Math.sin(h * 1.1) * 0.1);
          this.energy = 2;
          this.actStep = 0;
        } else {
          if (this.actStep === 0) {
            this.actStep = 1;
            this.emote('note', 1.4);
            if (camDist < 8) this.say('greet');
          }
          this.energy = 0.6;
        }
        break;
      }
      case 'study': {
        // ビールケースの上でノートパソコンに向かう。16秒ごとに、うとうと → はっと目を覚ます
        stay();
        const c = h % 16;
        this.hangYaw = camDist < 4 ? faceCam() : sp.yaw;
        if (c < 9) {
          pt.rx = 0.05;
          this.energy = 1;
          this.actStep = 0;
        } else if (c < 14) {
          pt.rx = 0.05 + ((c - 9) / 5) * 0.3; // だんだん頭が下がる
          this.energy = 0.4;
          if (this.actStep === 0) {
            this.actStep = 1;
            this.emote('zzz', 2);
          }
        } else {
          pt.y = Math.sin(((c - 14) / 2) * Math.PI) * 0.35; // はっ！
          this.energy = 1.6;
          if (this.actStep === 1) {
            this.actStep = 2;
            this.emote('bang', 1);
            if (camDist < 5) this.say('talk');
          }
        }
        break;
      }
    }

    // 観察ノート：たまり場で過ごしているところを近くで見た
    if (!this.hangNoted && (this.observed || camDist < 5)) {
      this.hangNoted = true;
      this.note('hangout');
    }
    // 時間が来たらたまり場をはなれる（酔っ払いは自販機の前で寝てから数える）
    const counting = !(this.hang.act === 'drunk' && this.actStep === 0);
    if (!counting) this.hangT -= dt;
    if (counting && h > this.hangDur) {
      this.spot = null;
      this.hangYaw = null;
      this.setState('idle');
    }
    return out.v ? out.v.clone() : null;
  }

  // エサを見つけたら向かう（fav：大好物 → まんぷくでも来る。遠くから、急いで）
  goEat(food, { fav = false } = {}) {
    if (this.state === 'sleep') {
      this.emote('zzz');
      return false;
    }
    if (this.hunger < 0.08 && !fav) {
      // まんぷくなので見向きもしない
      this.emote('dots', 1.2);
      this.say('full');
      return false;
    }
    if (this.state === 'doze') this.emote('bang', 0.6); // 居眠りから、はっと起きる
    this.food = food;
    this.favRush = fav;
    food.claimedBy = this;
    this.setState('seek');
    this.emote(fav ? 'heart' : 'bang', fav ? 1.4 : 0.9);
    if (fav) this.onEvent(this, 'notice', food);
    return true;
  }

  // 撫でる（ドラッグした量が amount）
  pet(amount, now) {
    if (this.state === 'doze') {
      // 居眠りしていたら、なでると起きる
      this.setState('idle');
      this.emote('bang', 0.8);
      this.fatigue = Math.max(0, this.fatigue - 0.3);
      return;
    }
    if (this.state === 'sleep') {
      if (now - this.lastHeart > 1.5) {
        this.emote('zzz');
        this.lastHeart = now;
      }
      return;
    }
    if (this.react === 'angry' || this.react === 'hide') return;
    this.petMeter += amount;
    this.squish = Math.min(1, this.squish + amount * 0.3);
    const tol = this.data.petTolerance ?? 8;
    if (this.petMeter > tol) {
      this.startReact((this.data.traits || []).includes('hides') ? 'hide' : 'angry', 3.5);
      this.emote('anger', 2);
      this.say('angry');
      this.note('pet_angry');
      this.changeAffinity(-1);
      this.petMeter = 0;
      return;
    }
    if (now - this.lastHeart > 1.1) {
      this.lastHeart = now;
      this.emote('heart', 1.2);
      this.changeAffinity(0.15);
      if (this.state !== 'react') this.startReact('happy', 1.2);
      if (Math.random() < 0.35) this.say('pet');
      this.note('pet_happy');
    }
  }

  talk(hour) {
    if (this.state === 'sleep' || !this.isAwake(hour)) {
      this.note('sleep');
      return this.say('sleepy');
    }
    this.note('talk');
    this.emote('note', 1.2);
    this.changeAffinity(0.1);
    return this.say(this.affinity < 1 ? 'greet' : 'talk');
  }

  changeAffinity(d) {
    this.affinity = Math.max(0, Math.min(10, this.affinity + d));
    this.onEvent(this, 'affinity', this.affinity);
  }

  startReact(kind, dur) {
    this.react = kind;
    this.reactDur = dur;
    this.setState('react');
  }

  _eat() {
    const f = this.food;
    this.food = null;
    if (!f || f.eaten) return;
    const likes = this.data.likes || [];
    const dislikes = this.data.dislikes || [];
    if (dislikes.includes(f.type)) {
      f.claimedBy = null;
      this.emote('anger', 1.5);
      this.say('fed_dislike');
      this.note('fed_dislike');
      this.startReact('refuse', 1.5);
      return;
    }
    f.eaten = true;
    this.onEvent(this, 'ate', { food: f }); // 食べた（ミッション）
    this.hunger = Math.max(0, this.hunger - (likes.includes(f.type) ? 0.7 : 0.45));
    this.buddyNext = !this.giant && BUDDY.active && this.group.position.distanceTo(BUDDY.pos) < 25; // 食べたら、なついて一緒に泳ぐ
    if (likes[0] === f.type) {
      // 大好物：親密度が大きく上がり、その子だけのリアクション
      const R = this.data.favReact || { motion: 'bounce', emote: 'heart' };
      this.emote(R.emote || 'heart', 3);
      this.say('fed_like');
      this.note('fed_like');
      this.changeAffinity(2);
      this.favCenter = this.group.position.clone();
      this.startReact('fav', 3.4);
      this.onEvent(this, 'fav', { food: f, reaction: R });
    } else if (likes.includes(f.type)) {
      this.emote('heart', 2);
      this.say('fed_like');
      this.note('fed_like');
      this.changeAffinity(1);
      this.startReact('happy', 2);
    } else {
      this.emote('star', 1.4);
      this.changeAffinity(0.3);
      this.afterReact();
    }
  }

  // リアクションのあと：エサを食べた子は、なついてしばらくダイバーのとなりを泳ぐ（歩く子は、となりを歩く）
  afterReact() {
    if (!this.buddyNext) return this.setState('idle');
    this.buddyNext = false;
    this.buddyT = BUDDY_TIME[0] + Math.random() * (BUDDY_TIME[1] - BUDDY_TIME[0]);
    this.buddySeat = newSeat(Math.random, Math.max(1, (this.data.size || 1) * 0.9));
    this.buddyHome = this.group.position.clone();
    this.buddyHeart = 6;
    this.route = [];
    this.setState('buddy');
    notify('creature', this.data.name);
  }

  // ---------- 毎フレーム ----------
  update(dt, t, world) {
    this.stateTime += dt;
    const pos = this.group.position;
    const awake = this.isAwake(world.hour);

    // 寝る・起きる
    if (!awake && this.state !== 'sleep' && this.state !== 'react') {
      this.setState('sleep');
      this.food = null;
    } else if (awake && this.state === 'sleep') {
      this.setState('idle');
    }

    // ---------- お腹と眠気 ----------
    this.hunger = Math.min(1, this.hunger + dt / this.hungerTime); // 7〜15分くらいでぺこぺこ（個体による）
    if (this.state === 'sleep') this.fatigue = Math.max(0, this.fatigue - dt / 60);
    else this.fatigue = Math.min(1, this.fatigue + dt / this.stamina);
    // ぺこぺこのまましばらくすると、自分で何か見つけて食べる（たまり場のつまみ・落ちていた何か）
    if (this.hunger > 0.85 && awake && this.state !== 'eat' && Math.random() < dt / 90) {
      this.hunger = 0.2 + Math.random() * 0.2;
      this.emote('star', 1.2);
    }
    {
      const [, b] = this.data.active || [0, 24];
      const bedtime = awake ? THREE.MathUtils.clamp(1 - (b - world.hour) / 1.2, 0, 1) : 1; // 寝る時間が近いほど眠い
      const full = Math.max(0, 0.25 - this.hunger) * 1.4; // 食べたあとは少し眠い
      const nap = Math.max(0, Math.sin(t / 47 + this.phase * 3)) * 0.3 * this.fatigue; // ときどき来る眠気の波
      this.sleepiness = THREE.MathUtils.clamp(Math.max(bedtime, this.fatigue * 0.85) + full + nap, 0, 1);
    }
    this.needs.hungry = this.hunger > 0.65;
    this.needs.sleepy = awake && this.sleepiness > 0.6;
    // お腹が空いた・眠いしぐさ（ときどき）
    this.needTimer -= dt;
    if (this.needTimer <= 0) {
      this.needTimer = 8 + Math.random() * 7;
      const busy = ['sleep', 'doze', 'eat', 'react', 'seek'].includes(this.state) || this.emoteSprite.visible;
      const near = pos.distanceTo(world.cameraPos) < 5;
      if (!busy && this.needs.hungry && (!this.needs.sleepy || Math.random() < 0.5)) {
        this.emote('hungry', 1.6);
        if (near && Math.random() < 0.5) this.say('hungry');
      } else if (!busy && this.needs.sleepy) {
        this.emote('yawn', 1.8);
        this.yawnT = 1.6;
        if (near && Math.random() < 0.5) this.say('sleepyish');
      }
    }
    // 観察ノート：お腹を空かせているところ・眠そうなところを、観察しながら2秒見た
    for (const key of ['hungry', 'sleepy']) {
      const on = this.observed && (key === 'hungry' ? this.needs.hungry : this.needs.sleepy || this.state === 'doze');
      this.needSeen[key] = on ? this.needSeen[key] + dt : 0;
      if (this.needSeen[key] > 2 && this.needSeen[key] - dt <= 2) this.note(key);
    }

    let speed = (this.data.speed ?? 1) * this.nav.speedScale;
    if (this.observed) speed *= 0.4;
    if (this.needs.sleepy) speed *= 0.65; // 眠いとのろのろ
    if (this.needs.hungry) speed *= 1.1; // お腹が空くと少しせかせか
    let desired = null;
    this.energy = 1;

    // 巨大な子は、ふだんは輪を描いて回る（道を歩く・たまり場へ行く・居眠り はしない）
    if (this.giant && ['idle', 'wander', 'goHang', 'hang', 'doze'].includes(this.state)) this.setState('cruise');
    switch (this.state) {
      case 'cruise': {
        // カラオケ店の上を、大きな輪を描いてゆっくり回る。20 秒ごとに体をそらせて、うたう
        const sp0 = (this.observed ? 0.8 : 2.2) / this.giantR;
        this.giantA += dt * sp0;
        const gx = this.giantC.x + Math.cos(this.giantA + 0.25) * this.giantR;
        const gz = this.giantC.z + Math.sin(this.giantA + 0.25) * this.giantR;
        desired = tmp.set(gx, this.giantY(gx, gz) + Math.sin(this.giantA * 2) * 3, gz);
        speed = this.observed ? 1 : 2.6;
        this.energy = 0.8;
        this.actTimer = (this.actTimer || 0) + dt;
        if (this.actTimer > 20) {
          this.actTimer = 0;
          this.singT = 4;
          this.emote('note', 3);
        }
        if (this.singT > 0) {
          this.singT -= dt;
          this.energy = 1.4;
        }
        break;
      }
      case 'doze':
        // 居眠り：立ったまま（浮いたまま）こっくりこっくり。しばらくすると起きる
        this.energy = 0.2;
        if (this.stateTime > this.dozeDur) {
          this.setState('idle');
          this.fatigue = Math.max(0, this.fatigue - 0.45); // ひと眠りで、かなりすっきり
          this.emote('bang', 0.8);
        }
        break;
      case 'idle':
        // とても眠いと、その場で居眠りしてしまう
        if (this.sleepiness > 0.85 && awake && this.stateTime > 1 && Math.random() < dt * 0.25) {
          this.dozeDur = 4 + Math.random() * 5;
          this.setState('doze');
          this.emote('zzz', 2);
          break;
        }
        if (this.stateTime > 2 + Math.random() * 3) {
          if (this.hang && Math.random() < (this.hang.chance ?? 0.5)) this.goHang();
          else {
            this.pickWanderTarget();
            this.setState('wander');
          }
        }
        break;
      case 'goHang': {
        // たまり場へ向かう（道順は wander と同じ。最後の1点がたまり場の定位置）
        desired = this.target;
        speed *= 1.3;
        const d = tmp.copy(this.target).sub(pos);
        const dy = Math.abs(d.y); // 泳ぐ子は高さが少し違っても着いたことにする（天井の低い所で引っかからないよう）
        d.y = 0;
        if (d.length() < Math.max(this.nav.arrive, this.swims ? 0.4 : 0.3) && (!this.swims || dy < 0.8)) {
          this.escaping = false;
          if (this.route.length) {
            this.target.copy(this.route.shift());
            this.stateTime = 0;
          } else this.beginHang();
        }
        if (this.stateTime > (this.nav.timeout || 90)) this.setState('idle');
        break;
      }
      case 'hang':
        desired = this._hangUpdate(dt, t, world);
        break;
      case 'wander': {
        desired = this.target;
        const d = tmp.copy(this.target).sub(pos);
        const dy = Math.abs(d.y); // 泳ぐ子は高さが少し違っても着いたことにする（天井の低い所で引っかからないよう）
        d.y = 0;
        if (d.length() < Math.max(this.nav.arrive, this.swims ? 0.4 : 0.3) && (!this.swims || dy < 0.8)) {
          // 曲がり角に着いたら次へ。最後まで着いたらひと休み
          this.escaping = false;
          if (this.route.length) {
            this.target.copy(this.route.shift());
            this.stateTime = 0;
          }
          else this.setState('idle');
        }
        if (this.stateTime > (this.nav.timeout || 90)) this.setState('idle'); // 引っかかったとき用
        break;
      }
      case 'seek':
        if (!this.food || this.food.eaten || this.food.removed) {
          this.food = null;
          this.setState('idle');
          break;
        }
        desired = tmp.copy(this.food.mesh.position);
        if (!this.swims) desired.y = 0;
        if (this.giant) desired.y += (this.height || 3) * 0.6; // 巨大な子は、エサの上に浮かんで吸いこむ
        speed *= this.favRush ? 3.2 : 2;
        this.energy = this.favRush ? 2.6 : 1.8;
        {
          const d = new THREE.Vector3().copy(this.food.mesh.position).sub(pos);
          if (!this.swims) d.y = Math.max(0, d.y - 1.2); // 底を歩く子は、エサが沈んでくれば届く
          const dl = d.length();
          if (dl < this.data.size * 0.6) this.setState('eat');
          else {
            // 近づけない（段の上・壁の向こうに落ちた など）ときは、あきらめる
            if (dl < this.seekBest - 0.2) {
              this.seekBest = dl;
              this.seekStall = 0;
            } else this.seekStall += dt;
            if (this.seekStall > 5) {
              this.emote('dots', 1.2);
              this.setState('idle');
              break;
            }
          }
        }
        if (this.stateTime > (this.favRush ? 40 : 20)) this.setState('idle');
        break;
      case 'eat':
        this.energy = 1.6;
        if (this.food && !this.food.eaten) this.food.mesh.position.lerp(pos.clone().setY(pos.y + this.height * 0.4), 0.15);
        if (this.stateTime > 1.2) this._eat();
        break;
      case 'react':
        if (this.react === 'happy') this.energy = 2.3;
        if (this.react === 'fav') {
          this.energy = 2.6;
          if (this.data.favReact?.motion === 'dash' && this.favCenter) {
            const a = this.stateTime * 2.4;
            const R0 = Math.max(1.2, this.data.size * 1.1);
            desired = tmp.set(this.favCenter.x + Math.cos(a) * R0, this.favCenter.y, this.favCenter.z + Math.sin(a) * R0);
            speed *= 3.5;
          }
        }
        if (this.react === 'angry') {
          this.energy = 2.6;
          // 見ている人（カメラ）から少し離れる
          desired = tmp.copy(pos).sub(world.cameraPos).setY(0).normalize().multiplyScalar(3).add(pos);
          speed *= 1.6;
        }
        if (this.react === 'hide') this.energy = 0.1;
        if (this.react === 'refuse') this.yaw += dt * 3;
        if (this.stateTime > this.reactDur) {
          this.react = null;
          this.afterReact();
        }
        break;
      case 'buddy': {
        // 一緒に泳ぐ：ダイバーの横の席へ（壁は自分の地図で止まる）。時間がたつ・離れすぎる・自分の場所から遠くなると、あきらめる
        this.buddyT -= dt;
        const me = BUDDY.pos;
        const far = Math.hypot(me.x - pos.x, me.z - pos.z);
        const away = Math.hypot(me.x - this.buddyHome.x, me.z - this.buddyHome.z);
        if (this.buddyT <= 0 || !BUDDY.active || far > 20 || away > BUDDY_TETHER) {
          this.emote(this.buddyT <= 0 ? 'note' : 'dots', 1.2);
          this.setState('idle');
          break;
        }
        desired = seatPos(tmp, this.buddySeat, t);
        if (!this.swims) desired.y = 0;
        speed = this.observed ? speed : catchUp(desired.distanceTo(pos), this.swims ? 8 : 4);
        this.energy = 1.5;
        this.buddyHeart -= dt;
        if (this.buddyHeart <= 0) {
          this.buddyHeart = 9 + Math.random() * 6;
          this.emote('heart', 1.2);
        }
        break;
      }
      case 'sleep':
        this.energy = 0.25;
        if (this.swims && pos.y > 0.9 && !this.giant) pos.y -= dt * 0.3; // 巨大な子は、ビルの上に浮かんだまま眠る
        if (Math.floor(t) % 5 === 0 && !this.emoteSprite.visible) this.emote('zzz', 1.5);
        break;
    }

    // 移動（ふわっと加速・減速）
    if (desired) {
      const dir = new THREE.Vector3().copy(desired).sub(pos);
      if (!this.swims) dir.y = 0;
      const dist = dir.length();
      if (dist > 0.001) dir.multiplyScalar(Math.min(speed, dist) / dist);
      this.vel.lerp(dir, 1 - Math.exp(-dt * 2));
    } else {
      this.vel.multiplyScalar(Math.exp(-dt * 2.5));
    }
    pos.addScaledVector(this.vel, dt);
    // 万一、位置が数でなくなったら（道順の計算の失敗など）、自分の地図の歩ける所に置き直す
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
      const q = this.nav.randomPoint(this.region, this.clear);
      pos.set(q.x, this.swims ? 1.2 : 0, q.z);
      this.vel.set(0, 0, 0);
      this.route = [];
      this.setState('idle');
    }
    // 壁や机で止まる。たまり場では決まった動き（箱の上・カウンターの中にも入る）なので止めない
    //（たまり場へ向かう最後の1歩＝道順の最後の点へ向かうあいだも止めない）
    const sp = this.spot;
    const finalLeg = this.state === 'goHang' && this.route.length === 0;
    const nearSpot = sp && Math.hypot(pos.x - sp.x, pos.z - sp.z) < 1.2 && (this.state === 'goHang' || this.state === 'hang');
    if (this.state !== 'hang' && !nearSpot && !finalLeg && !this.escaping && !this.giant) {
      // 箱の上やカウンターの中から出るときに、ぱっと飛ばないよう少しずつ押し出す
      const bx = pos.x;
      const bz = pos.z;
      this.nav.collide(pos, this.radius);
      const mx = pos.x - bx;
      const mz = pos.z - bz;
      const ml = Math.hypot(mx, mz);
      const lim = dt * 1.5;
      if (ml > lim) {
        pos.x = bx + (mx / ml) * lim;
        pos.z = bz + (mz / ml) * lim;
      }
    }
    const ceil = Math.min(this.nav.ceilAt(pos.x, pos.z), this.loc.maxY + (this.height || 1));
    if (this.swims) {
      // 天井の下におさまるように（たまり場では決まった高さなので、植え込みの上などにも浮かべる）
      const atSpot = this.state === 'hang' || nearSpot || finalLeg;
      pos.y = atSpot ? Math.max(0.4, pos.y) : THREE.MathUtils.clamp(pos.y, 0.4, Math.max(0.5, ceil - (this.height || 1) - 0.1));
      if (this.state !== 'sleep') pos.y += Math.sin(t * 1.3 + this.phase) * 0.002; // ゆらゆら
    } else {
      // 足元の高さ：段差やステージの上に乗る。たまり場の定位置では決まった高さ（箱の上など）
      let fy = this.nav.floorAt(pos.x, pos.z);
      if (this.state === 'hang' && sp && sp.y != null && this.spotDef.y != null && Math.hypot(pos.x - sp.x, pos.z - sp.z) < 0.8) fy = sp.y;
      pos.y += (fy - pos.y) * (1 - Math.exp(-dt * 8));
    }

    // 向き
    const hv = Math.hypot(this.vel.x, this.vel.z);
    let wantYaw = this.yaw;
    if (this.state === 'hang' && this.hangYaw != null) wantYaw = this.hangYaw;
    else if (hv > 0.15) wantYaw = Math.atan2(this.vel.x, this.vel.z);
    else if (this.observed && this.state === 'idle') wantYaw = Math.atan2((world.viewPos || world.cameraPos).x - pos.x, (world.viewPos || world.cameraPos).z - pos.z); // 観察中はカメラのほうを向く
    let dy = wantYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * 3));
    this.body.rotation.y = this.yaw;
    // 泳ぐ子は上下の向きも少し
    if (this.swims) this.body.rotation.x = THREE.MathUtils.lerp(this.body.rotation.x, -this.vel.y * 0.3, 0.1);

    // 喜ぶとぴょこっと跳ね、撫でるとむにっとつぶれる
    this.squish = Math.max(0, this.squish - dt * 2);
    let hop = 0;
    if (this.state === 'react' && this.react === 'happy') hop = Math.abs(Math.sin(this.stateTime * 9)) * 0.25;
    let fm = null; // 大好物のリアクションの動き
    if (this.state === 'react' && this.react === 'fav') {
      fm = (FAV_MOTION[this.data.favReact?.motion] || FAV_MOTION.bounce)(this.stateTime, this.reactDur);
      const fade = Math.min(1, (this.reactDur - this.stateTime) * 2); // 終わりぎわに、ふつうの姿勢へもどす
      hop += (fm.hop || 0) * fade;
      if (fm.spin) {
        this.yaw += fm.spin * dt * fade;
        this.body.rotation.y = this.yaw;
      }
      if (fm.sq) this.squish = Math.max(this.squish, fm.sq * fade);
    }
    if (this.state === 'react' && this.react === 'angry') this.body.position.x = Math.sin(this.stateTime * 50) * 0.04;
    else this.body.position.x = 0;
    // 広場での体の傾き・上下（広場にいないときは元に戻る）
    if (this.state !== 'hang') Object.assign(this.poseT, { y: 0, rx: 0, rz: 0, fwd: 0 });
    // 眠いとうつむき気味、居眠り中はこっくりこっくり、あくびのときは少しのけぞる
    if (this.needs.sleepy && this.state !== 'sleep') {
      this.poseT.rx += 0.14;
      this.poseT.y -= 0.04;
    }
    if (this.state === 'doze') this.poseT.rx += 0.2 + Math.max(0, Math.sin(this.stateTime * 1.6)) * 0.22;
    if (this.singT > 0) this.poseT.rx -= Math.sin((1 - this.singT / 4) * Math.PI) * 0.22; // クジラがうたう：体をそらせる
    if (this.yawnT > 0) {
      this.yawnT -= dt;
      this.poseT.rx -= Math.sin((1 - this.yawnT / 1.6) * Math.PI) * 0.25;
    }
    const pk = 1 - Math.exp(-dt * 6);
    for (const key of ['y', 'rx', 'rz', 'fwd']) this.pose[key] += (this.poseT[key] - this.pose[key]) * pk;
    // 上下・前へのつき出しは、体の大きさに合わせる（大きさ3のときの値で書いてある）
    this.body.position.y = (hop + this.pose.y) * this.k;
    this.body.position.x += Math.sin(this.yaw) * this.pose.fwd * this.k;
    this.body.position.z = Math.cos(this.yaw) * this.pose.fwd * this.k;
    if (!this.swims) this.body.rotation.x = this.pose.rx;
    else this.body.rotation.x += this.pose.rx * pk;
    this.body.rotation.z = this.pose.rz;
    if (fm) {
      const fade = Math.min(1, (this.reactDur - this.stateTime) * 2);
      this.body.rotation.x += ((fm.rx || 0) + (fm.flip || 0)) * fade;
      this.body.rotation.z += ((fm.rz || 0) + (fm.roll || 0)) * fade;
    }
    const sq = this.squish * 0.12;
    this.body.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);

    // 殻に隠れる（ヤドカリ）
    if (this.hideable) {
      const s = this.react === 'hide' ? 0.05 : 1;
      this.hideable.scale.lerp(new THREE.Vector3(s, s, s), 1 - Math.exp(-dt * 10));
    }

    // 撫でたメーターは時間で冷める
    this.petMeter = Math.max(0, this.petMeter - dt * 1.2);

    // 部品を揺らす（仮モデル）
    const k = this.energy;
    for (const w of this.wiggles) {
      w.obj.rotation[w.ax] = w.base + Math.sin(t * w.f * (0.6 + k * 0.6) + w.ph) * w.amp * Math.min(1.4, 0.4 + k * 0.6);
    }
    if (this.mixer) this.mixer.update(dt * Math.max(0.3, k) * (this.needs.sleepy ? 0.6 : 1)); // 眠いと動きもゆっくり

    // 「？」の目印：ふわふわ上下して、ゆっくり明滅する
    if (this.beacon.visible) {
      this.beacon.position.y = this.height + 0.75 + Math.sin(t * 2 + this.phase) * 0.1;
      this.beacon.material.color.setScalar(1.6 + Math.sin(t * 3 + this.phase) * 0.6);
    }

    // 感情アイコン
    if (this.emoteSprite.visible) {
      this.emoteTime -= dt;
      const pop = Math.min(1, (this.emoteDur - this.emoteTime) * 6);
      this.emoteSprite.scale.setScalar(0.45 * THREE.MathUtils.clamp(this.data.size / 2.5, 1, 4) * Math.max(0.2, pop)); // 大きな子は大きく
      this.emoteSprite.position.y = this.height + 0.3 + Math.sin(t * 4) * 0.03;
      if (this.emoteTime <= 0) this.emoteSprite.visible = false;
    }
  }

  get worldCenter() {
    return this.group.position.clone().add(new THREE.Vector3(0, (this.height || 1) * 0.5, 0));
  }
}
