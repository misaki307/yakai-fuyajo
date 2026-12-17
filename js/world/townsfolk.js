// =============================================================
//  街の住人：観察できる生き物と同じ種類の「ほかの子たち」が、街じゅうの道を行き来する
//  ・16種類の生き物（creatures.js の SPECIES。パンクシロワニははずした）を、種類ごとに何びきも。住んでいるエリアに多めで、ほかのエリアにも少し
//  ・地面の子（ウミウシ・カニ・カエル・ペンギン…）は道を歩き、泳ぐ子（サメ・マグロ・クジラ…）は少し上を泳ぐ
//  ・ときどき立ち止まって、きょろきょろしてから、また次の場所へ（道にそって。建物は通りぬけない）
//  ・1ぴきずつ個体差がある（data/residents.js：名前・年齢・体つき・色と模様・性格・好物・レア度）。
//    近づいて「観察する」と、その子の個体情報が見られる（main.js → hud.js の住人パネル）。出会った子は図鑑の「住人」に記録される
//  ・性格で動きが変わる：人なつこい・好奇心旺盛な子は寄ってくる、こわがりな子は離れる、のんびり・ねぼすけはよく立ち止まる
//  ・レア・ひかる個体のまわりには、小さなきらめき（遠くからでも気になるように）
//  軽くするため、種類ごとに1回で描く（InstancedMesh）。動きは、アニメの2つの姿勢を行ったり来たりさせる（シェーダーで）
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { SPECIES_LIST } from '../data/creatures.js';
import { RESIDENTS, residentsOf } from '../data/residents.js';
import { toRetroMaterial } from '../creatures/creature.js';
import { loadGLTF } from './glbCache.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './textures.js';
import { BUDDY, BUDDY_TIME, BUDDY_CALL, newSeat, seatPos, catchUp, notify, lostBuddy, resetChase } from '../game/buddy.js';

const seatV = new THREE.Vector3();

const time = { value: 0 };

// 泳ぐときの体の波打ち（種類ごと）。[向き, 大きさ, 速さ]。null = 足さない（アニメの動きだけ）
// 書いていない泳ぐ子は ['side', 0.06]、地面の子は足さない
const WAVE = {
  karaoke_kujira: ['up', 0.07, 2.4], // クジラは尾びれを上下に
  haishin_rakko: ['up', 0.08, 2.8], // ラッコも体を上下にくねらせる（アニメはほぼ座ったまま）
  taxi_kame: ['up', 0.025, 2.0], // カメは甲らがあるので少しだけ（ひれはアニメで動く）
  host_kouika: ['side', 0.03, 4.0], // コウイカはふちのひれを小さく
  maguro_dekotora: ['side', 0.07, 4.2],
  punk_shirowani: ['side', 0.08, 3.2],
  snack_coelacanth: ['side', 0.05, 2.2],
  nautilus_gakusei: ['up', 0.025, 1.6], // 地面の子だが、ふわふわ浮くように
  mama_tatsu: ['side', 0.02, 2.0], // タツノオトシゴは背びれをそよがせる程度
};

// アニメの時刻 t の姿勢で、部品ごとの頂点を（モデル全体の座標で）取り出す
function bakePose(model, mixer, t) {
  if (mixer) mixer.setTime(t);
  model.updateMatrixWorld(true);
  const out = new Map();
  const v = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const p = o.geometry.attributes.position;
    const arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      if (o.isSkinnedMesh) o.getVertexPosition(i, v);
      else v.fromBufferAttribute(p, i);
      v.applyMatrix4(o.matrixWorld);
      arr[i * 3] = v.x;
      arr[i * 3 + 1] = v.y;
      arr[i * 3 + 2] = v.z;
    }
    out.set(o, arr);
  });
  return out;
}

// 1種類ぶんの形（大きさ1・足もとが原点・正面が +z）と、2つの姿勢
async function buildKind(sp, count, group) {
  const gltf = await loadGLTF(sp.model);
  const model = gltf.scene;
  let mixer = null;
  let dur = 1.2;
  if (gltf.animations.length) {
    mixer = new THREE.AnimationMixer(model);
    const clip = new THREE.AnimationClip('Loop', -1, gltf.animations.flatMap((c) => c.tracks));
    dur = clip.duration || 1.2;
    mixer.clipAction(clip).play();
  }
  // 大きさ・足もとは、骨で動く本体だけで測る（creature.js と同じ）
  const bodies = [];
  model.traverse((o) => o.isSkinnedMesh && bodies.push(o));
  // 2つめの姿勢は「最初の姿勢からいちばん形がちがう時刻」を選ぶ（はじめは長さの半分にしていたが、
  // 8秒のアニメの中で泳ぎを何回もくり返す子は、半分の時刻で最初とほぼ同じ姿勢になって、ほとんど動かなかった）
  // 行ったり来たりの速さも、その時刻に合わせる（1往復 = その時刻の2倍）
  let tb = dur / 2;
  if (mixer && bodies.length) {
    const vv = new THREE.Vector3();
    const snap = (t) => {
      mixer.setTime(t);
      model.updateMatrixWorld(true);
      const arr = [];
      for (const o of bodies) {
        o.skeleton.update();
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i += 37) {
          o.getVertexPosition(i, vv);
          vv.applyMatrix4(o.matrixWorld);
          arr.push(vv.x, vv.y, vv.z);
        }
      }
      return arr;
    };
    const a0 = snap(0);
    let best = -1;
    for (let t = 0.3; t <= Math.min(dur / 2, 2.5) + 1e-6; t += 0.1) {
      const b0 = snap(t);
      let sum = 0;
      for (let i = 0; i < a0.length; i += 3) sum += Math.hypot(a0[i] - b0[i], a0[i + 1] - b0[i + 1], a0[i + 2] - b0[i + 2]);
      if (sum > best) {
        best = sum;
        tb = t;
      }
    }
  }
  const A = bakePose(model, mixer, 0);
  const B = bakePose(model, mixer, tb);
  const box = new THREE.Box3();
  for (const o of bodies.length ? bodies : [...A.keys()]) {
    const a = A.get(o);
    for (let i = 0; i < a.length; i += 3) box.expandByPoint(new THREE.Vector3(a[i], a[i + 1], a[i + 2]));
  }
  const size = box.getSize(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z);
  const c = box.getCenter(new THREE.Vector3());
  const rot = new THREE.Matrix4().makeRotationY(sp.yaw || 0);
  const fix = new THREE.Matrix4().multiplyMatrices(rot, new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z)));
  const v = new THREE.Vector3();
  const meshes = [];
  const phase = new Float32Array(count);
  const look = new Float32Array(count * 4); // 色相・あざやかさ・明るさ・模様の種類
  const pat = new Float32Array(count * 4); // 模様の色・模様の濃さ
  const glow = new Float32Array(count); // ひかる個体
  const mats = new Map();
  const speed = (Math.PI / tb).toFixed(3);
  // 泳ぐ子は、体を波打たせる動きを足す（アニメにほとんど動きがない子も、ちゃんと泳いで見えるように）
  // side：魚・サメのように左右にくねる / up：クジラ・ラッコのように上下にくねる / amp：大きさ（体長を 1 として）
  const wv = WAVE[sp.id] !== undefined ? WAVE[sp.id] : sp.habitat === 'swim' ? ['side', 0.06] : null;
  const waveGLSL = wv
    ? `{
              float tailW = clamp((0.2 - transformed.z) / 0.7, 0.0, 1.0);
              float wph = uTime * ${(wv[2] || 3.4).toFixed(2)} + aPhase * 1.7 - transformed.z * 5.5;
              transformed.${wv[0] === 'up' ? 'y' : 'x'} += sin(wph) * ${wv[1].toFixed(3)} * (0.25 + tailW * tailW);
            }`
    : '';
  const conv = (m) => {
    if (!mats.has(m)) {
      const r = toRetroMaterial(m);
      r.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = time;
        sh.vertexShader =
          'attribute vec3 aPose2;\nattribute float aPhase;\nattribute vec4 aLook;\nattribute vec4 aPat;\nattribute float aGlow;\nuniform float uTime;\nvarying vec4 vLook;\nvarying vec4 vPat;\nvarying float vGlow;\nvarying vec3 vPatPos;\n' +
          sh.vertexShader.replace(
            '#include <begin_vertex>',
            `vec3 transformed = mix(position, aPose2, 0.5 - 0.5 * cos(uTime * ${speed} + aPhase));
            ${waveGLSL}
            vLook = aLook; vPat = aPat; vGlow = aGlow; vPatPos = position;`,
          );
        // 個体差：色相・あざやかさ・明るさ（YIQ で回す）と、模様（水玉・しま・まだら）。creature.js の個体差と同じ計算
        sh.fragmentShader = sh.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uTime;
            varying vec4 vLook; varying vec4 vPat; varying float vGlow; varying vec3 vPatPos;
            vec3 lookColor(vec3 c) {
              const mat3 toYIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
              const mat3 toRGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
              vec3 q = toYIQ * c;
              float cs = cos(vLook.x); float sn = sin(vLook.x);
              q.yz = vec2(q.y * cs - q.z * sn, q.y * sn + q.z * cs) * vLook.y;
              q.x *= vLook.z;
              return max(toRGB * q, 0.0);
            }
            float lookPattern() {
              vec3 p = vPatPos * 7.0;
              if (vLook.w < 0.5) return 0.0;
              if (vLook.w < 1.5) { vec3 f = fract(p) - 0.5; return 1.0 - smoothstep(0.17, 0.24, length(f)); }
              if (vLook.w < 2.5) return step(0.55, fract(p.x * 0.55 + p.y * 0.2));
              return smoothstep(0.15, 0.35, sin(p.x * 1.3 + sin(p.y * 2.1)) * sin(p.z * 1.1 + sin(p.x * 1.7)));
            }`,
          )
          .replace('#include <map_fragment>', `#include <map_fragment>\n            diffuseColor.rgb = mix(lookColor(diffuseColor.rgb), vPat.rgb, lookPattern() * vPat.a);`)
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            totalEmissiveRadiance = mix(lookColor(totalEmissiveRadiance), vPat.rgb * max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)), lookPattern() * vPat.a);
            totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.55 + 0.35 * sin(uTime * 2.2 + vPatPos.y * 6.0)); // ひかる個体`,
          );
      };
      r.customProgramCacheKey = () => `townsfolk-look-${speed}-${wv ? wv.join('/') : ''}`;
      mats.set(m, { mat: r, parts: [] });
    }
    return mats.get(m);
  };
  // 部品ごとの形を作り、同じ材質の部品は1つにまとめる（描く回数を減らす）
  const f32 = (attr, size) => {
    const out = new Float32Array(attr.count * size);
    for (let i = 0; i < attr.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = attr.getComponent(i, c);
    return new THREE.BufferAttribute(out, size);
  };
  for (const [o, a] of A) {
    const b = B.get(o);
    for (let i = 0; i < a.length; i += 3) {
      v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(fix);
      a[i] = v.x;
      a[i + 1] = v.y;
      a[i + 2] = v.z;
      v.set(b[i], b[i + 1], b[i + 2]).applyMatrix4(fix);
      b[i] = v.x;
      b[i + 1] = v.y;
      b[i + 2] = v.z;
    }
    const src = o.geometry;
    const n = src.attributes.position.count;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
    geo.setAttribute('aPose2', new THREE.BufferAttribute(b, 3));
    geo.setAttribute('uv', src.attributes.uv ? f32(src.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (src.index) geo.setIndex(Array.from(src.index.array));
    else geo.setIndex(Array.from({ length: n }, (_, i) => i));
    geo.computeVertexNormals();
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if (ms.length === 1) conv(ms[0]).parts.push(geo);
    else {
      // 材質が何枚もある部品は、材質ごとに切り分ける
      for (const g of src.groups) {
        const part = geo.clone();
        part.setIndex(geo.index.array.slice(g.start, g.start + g.count));
        conv(ms[g.materialIndex]).parts.push(part);
      }
    }
  }
  for (const { mat, parts } of mats.values()) {
    if (!parts.length) continue;
    const geo = parts.length > 1 ? mergeGeometries(parts) : parts[0];
    if (!geo) continue;
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
    geo.setAttribute('aPat', new THREE.InstancedBufferAttribute(pat, 4));
    geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 1));
    if (mat.vertexColors) mat.vertexColors = false; // 頂点の色は使わない（まとめたときに無い部品があるため）
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.frustumCulled = false;
    im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(im);
    meshes.push(im);
  }
  return { meshes, phase, look, pat, glow, order: [], height: size.y * k };
}

export async function buildTownsfolk(scene, { mobile = false, onFoodArrive = null, venues = [] } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const r = rng(80808);
  const rand = (a, b) => a + r() * (b - a);
  // 1種類あたりの数は図鑑の住人の数と同じ（residentsOf：ふつう 20、クジラは 2）。見えるのは近くの子だけ：VIEW
  const VIEW = mobile ? 45 : 65; // この距離より遠い子は描かない（霧の中で見えないので）
  const kinds = [];
  const list = SPECIES_LIST.filter((s) => s.model);
  const built = await Promise.all(
    list.map((sp) =>
      buildKind(sp, residentsOf(sp), group).catch((e) => {
        console.warn(`[townsfolk] ${sp.name} を読めなかった:`, e);
        return null;
      }),
    ),
  );
  const agents = [];
  list.forEach((sp, i) => {
    const K = built[i];
    if (!K) return;
    kinds.push(K);
    const home = TOWN.DISTRICTS.find((d) => d.area.id === sp.area);
    const swim = sp.habitat === 'swim';
    const per = residentsOf(sp);
    for (let j = 0; j < per; j++) {
      // 半分は住んでいるエリア、残りは街のどこか（どこへ行っても、いろんな子がいるように）。クジラは住んでいるエリアには置かない（主役のクジラと重ならないように）
      const d = home && !sp.giant && r() < 0.5 ? home : TOWN.DISTRICTS[Math.floor(r() * TOWN.DISTRICTS.length)];
      const p = TOWN.randomRoadPoint(d, r);
      const res = RESIDENTS[sp.id][j]; // この子の個体情報
      const size = sp.size * 0.82 * res.scale; // 年齢で大きさがちがう（長老は大きい）
      K.phase[j] = r() * 10;
      const PAT = { none: 0, dots: 1, stripes: 2, patch: 3 };
      const pc = new THREE.Color(res.look.patternColor || '#ffffff');
      agents.push({
        K,
        j,
        res,
        lookV: [res.look.hue || 0, res.look.sat ?? 1, res.look.light ?? 1, PAT[res.look.pattern] || 0],
        patV: [pc.r, pc.g, pc.b, res.look.pattern && res.look.pattern !== 'none' ? res.look.patternAmount ?? 0.5 : 0],
        glowV: res.look.glow ? 0.9 : res.rarity.id === 'rare' ? 0.15 : 0,
        d,
        home: home || d,
        swim,
        size,
        hold: false,
        speed: (swim ? 1.1 : 0.55) * (sp.speed ? THREE.MathUtils.clamp(sp.speed, 0.4, 1.6) : 1) * rand(0.85, 1.15) * res.trait.speed,
        pos: new THREE.Vector3(p.x, 0, p.z),
        h: swim ? rand(1.4, 5.5) : 0,
        giant: !!sp.giant, // 巨大な子（クジラ）：道の上でも、ビルより高いところを泳ぐ
        yaw: r() * Math.PI * 2,
        route: [],
        wait: rand(0, 4),
        bob: r() * 10,
      });
    }
  });
  for (const K of kinds) for (const m of K.meshes) m.geometry.attributes.aPhase.needsUpdate = true;

  // ---------- 新しいビルの店先（2026-12-18「追加した建物の中、そのエリアの生き物が利用してるように」） ----------
  // そのエリアに住む種類の子（キャバ＝ウミウシ、ホスト＝コウイカ、路地裏＝タコ・アシカ、スナック＝シーラカンス、音楽街＝シオマネキ・シャコ・ペンギン）を、
  // 種類ごとに半分まで、新しいビルの入口に 1〜2 ひきずつ。店先で立ち話 → 入口から中へ入る（しばらく見えない）→ 出てきて、また店先で…をくり返す
  const VENUE_SHARE = mobile ? 0.35 : 0.5;
  const venueOK = (V) => {
    // 入口の前（1〜2.5m）が、建物の外の歩ける所か
    for (const s of [0.9, 1.8]) {
      const x = V.x + V.fx * s, z = V.z + V.fz * s;
      if (TOWN.heightAt(x, z) > 0) return false;
    }
    return true;
  };
  {
    const byArea = new Map();
    for (const V of venues) {
      if (!venueOK(V)) continue;
      if (!byArea.has(V.area)) byArea.set(V.area, []);
      byArea.get(V.area).push(V);
    }
    for (const list of byArea.values()) list.sort(() => r() - 0.5);
    const used = new Map(); // V → 人数
    let nv = 0;
    list.forEach((sp, i) => {
      if (!built[i]) return;
      const vs = byArea.get(sp.area);
      if (!vs?.length || sp.giant) return;
      const mine = agents.filter((a) => a.K === built[i]);
      const want = Math.floor(mine.length * VENUE_SHARE);
      let vi = 0;
      for (let n = 0; n < want; n++) {
        const a = mine[n];
        // まだ人の少ない入口へ（2 ひきまで）
        let V = null;
        for (let t = 0; t < vs.length && !V; t++) {
          const c = vs[(vi + t) % vs.length];
          if ((used.get(c) || 0) < 2) V = c;
        }
        if (!V) break;
        vi = (vs.indexOf(V) + 1) % vs.length;
        const slot = used.get(V) || 0;
        used.set(V, slot + 1);
        a.venue = V;
        // 店先の立ち位置：入口から 1.1〜1.9m 前、2 ひきなら左右に少し離れて、向かい合うように
        const side = slot === 0 ? rand(-0.4, 0.4) : (r() < 0.5 ? -1 : 1) * rand(0.9, 1.3);
        const out = rand(1.1, 1.9) + a.size * 0.3;
        a.vSpot = { x: V.x + V.fx * out + V.tx * side, z: V.z + V.fz * out + V.tz * side };
        a.vDoor = { x: V.x + V.fx * 0.15 + V.tx * rand(-0.5, 0.5), z: V.z + V.fz * 0.15 + V.tz * rand(-0.5, 0.5) };
        a.vState = r() < 0.3 ? 'inside' : 'stand';
        a.inside = a.vState === 'inside';
        a.vT = a.inside ? rand(2, 20) : rand(3, 16);
        a.pos.set(a.vSpot.x, 0, a.vSpot.z);
        a.yaw = Math.atan2(-V.fx, -V.fz) + rand(-0.6, 0.6);
        a.route.length = 0;
        a.wait = 0;
        if (a.swim) a.h = rand(1.0, 2.2);
        nv++;
      }
    });
    console.info(`[townsfolk] 新しいビルの店先に ${nv} ひき（入口 ${used.size} か所）`);
  }
  // 店先の子の、ふだんの動き（エサ・観察・一緒に泳ぐのあいだは、そちらが先）
  function venueStep(a, dt, t) {
    const V = a.venue;
    if (a.vState === 'inside') {
      a.inside = true;
      a.vT -= dt;
      a.pos.set(a.vDoor.x, a.pos.y, a.vDoor.z);
      if (a.vT <= 0) {
        // 出てくる：入口から、店先の立ち位置へ
        a.inside = false;
        a.vState = 'out';
        a.yaw = Math.atan2(V.fx, V.fz);
      }
      return;
    }
    a.inside = false;
    const goal = a.vState === 'in' ? a.vDoor : a.vSpot;
    const dx = goal.x - a.pos.x;
    const dz = goal.z - a.pos.z;
    const dist = Math.hypot(dx, dz);
    if (a.vState === 'in' || a.vState === 'out' || a.vState === 'back') {
      if (dist > 0.12) {
        const step = Math.min(dist, a.speed * 0.8 * dt);
        a.pos.x += (dx / dist) * step;
        a.pos.z += (dz / dist) * step;
        let dy = Math.atan2(dx, dz) - a.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        a.yaw += dy * Math.min(1, dt * 4);
        a.vMoving = true;
        if (a.vState === 'back') TOWN.collide(a.pos, 0.25); // 入口への出入り（1〜2m）は壁ぎわまで行くので、当たり判定は見ない
        a.vT -= dt;
        if (a.vState === 'in' && a.vT < -8) a.pos.set(goal.x, a.pos.y, goal.z); // 着けないときも、中へ
        return;
      }
      a.vMoving = false;
      if (a.vState === 'in') {
        a.vState = 'inside';
        a.vT = rand(8, 26); // 店の中で過ごす
      } else {
        a.vState = 'stand';
        a.vT = rand(6, 18) * (a.res.trait.wait || 1);
      }
      return;
    }
    // 店先から離れていたら（エサ・一緒に泳いだあと）、店先へもどる。遠すぎて見えていなければ、そのまま店先へ
    if (dist > 0.6) {
      if (dist > 30 && !a.shownLast) a.pos.set(a.vSpot.x, a.pos.y, a.vSpot.z);
      else a.vState = 'back';
      return;
    }
    // 店先で：入口（ビル）のほうを向いて、ときどき、となりの子・通りのほうをきょろきょろ
    a.vMoving = false;
    a.vT -= dt;
    const face = Math.atan2(-V.fx, -V.fz) + Math.sin(t * 0.35 + a.bob) * 0.7;
    let dy = face - a.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    a.yaw += dy * Math.min(1, dt * 1.2);
    if (a.vT <= 0) {
      a.vState = 'in';
      a.vT = 0;
    }
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const pp = new THREE.Vector3();
  let routeBudget = 0;
  console.info(`[townsfolk] 街の住人 ${agents.length} ひき（${kinds.length} 種類）`);

  // レア・ひかる個体のきらめき（小さな星。ブルームでにじむ）
  const SPARK_N = 64;
  const sparkPos = new Float32Array(SPARK_N * 3);
  const sparkCol = new Float32Array(SPARK_N * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const starC = document.createElement('canvas');
  starC.width = starC.height = 32;
  {
    const g = starC.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.6)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#fff';
    g.fillRect(15, 2, 2, 28);
    g.fillRect(2, 15, 28, 2);
  }
  const sparkMat = new THREE.PointsMaterial({ size: 0.26, map: new THREE.CanvasTexture(starC), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  group.add(sparks);
  const sparkRare = new THREE.Color(1.5, 1.3, 0.75);
  const sparkLegend = new THREE.Color(0.9, 1.6, 1.6);
  const ray = new THREE.Raycaster();

  return {
    group,
    agents,
    // いちばん近い、見えている住人（maxD m 以内）
    nearest(p, maxD = 4.5) {
      let best = null;
      let bd = maxD;
      for (const a of agents) {
        if (!a.shown) continue;
        const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z, (a.y || 0) - p.y);
        if (d < bd) {
          bd = d;
          best = a;
        }
      }
      return best;
    },
    // 画面のクリック・タップで選ぶ（ndc：-1〜1 の画面の位置）
    pick(ndc, camera) {
      ray.setFromCamera(ndc, camera);
      let best = null;
      let bd = Infinity;
      for (const K of kinds) {
        for (const m of K.meshes) {
          if (!m.count) continue;
          m.boundingSphere = null; // 動いているので、毎回測りなおす
          for (const h of ray.intersectObject(m, false)) {
            if (h.distance < bd && K.order[h.instanceId]) {
              bd = h.distance;
              best = K.order[h.instanceId];
            }
          }
        }
      }
      return bd < 30 ? best : null;
    },
    // 近く（R m）にいる、まだ出会っていないレア・ひかる個体
    rareNear(p, R, isMet) {
      let best = null;
      let bd = R;
      for (const a of agents) {
        if (a.res.rarity.id !== 'rare' && a.res.rarity.id !== 'legend') continue;
        if (isMet(a.res.id)) continue;
        const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
        if (d < bd) {
          bd = d;
          best = a;
        }
      }
      return best ? { a: best, d: bd } : null;
    },
    // エサ：近くの住人を n ひき呼ぶ（大好物の子を先に。遠すぎる子・観察中の子・巨大な子は来ない）。来た子の情報を返す
    callToFood(food, n, maxDist = 30, at = null) {
      const p = at || food.mesh.position; // at：投げたエサが飛んでいく先
      const cand = [];
      for (const a of agents) {
        if (a.hold || a.giant || a.food) continue;
        const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
        if (d > maxDist) continue;
        const fav = a.res.food?.id === food.type;
        cand.push({ a, score: d - (fav ? 8 : 0), fav }); // 近い子を先に（好物の子は少し遠くても）
      }
      cand.sort((x, y) => x.score - y.score);
      const out = [];
      for (const { a, fav } of cand.slice(0, n)) {
        if (a.venue) {
          a.inside = false;
          a.vState = 'back';
        }
        a.food = food;
        a.foodFav = fav;
        a.foodT = 0;
        a.eating = false;
        a.route.length = 0;
        a.wait = 0;
        out.push(a);
      }
      return out;
    },
    // エサのそばで食べている住人の数
    eatersOf(food) {
      let n = 0;
      for (const a of agents) if (a.food === food && a.eating) n++;
      return n;
    },
    update(dt, t, viewer) {
      time.value = t;
      routeBudget = 3; // 道さがしは1フレームに3回まで（重くならないように）
      for (const K of kinds) K.shown = 0;
      let spark = 0;
      for (const a of agents) {
        const vdist = viewer ? Math.hypot(a.pos.x - viewer.x, a.pos.z - viewer.z) : Infinity;
        if (a.hold && viewer) {
          // 観察されている：止まって、こちらを向く
          let dy = Math.atan2(viewer.x - a.pos.x, viewer.z - a.pos.z) - a.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          a.yaw += dy * Math.min(1, dt * 3);
          a.route.length = 0;
          a.wait = 1;
        } else if (a.res.trait.flee && vdist < 4.5 && !a.fleeing) {
          // こわがり：近づくと、少し離れたところへ
          a.fleeing = true;
          const ax = (a.pos.x - viewer.x) / (vdist || 1);
          const az = (a.pos.z - viewer.z) / (vdist || 1);
          a.route = [{ x: a.pos.x + ax * 7, z: a.pos.z + az * 7 }];
          a.wait = 0;
        } else if (a.res.trait.approach && vdist < 9 && vdist > 2.8 && a.wait > 0 && !a.came) {
          // 人なつこい・好奇心旺盛：こっちへ寄ってくる（1回だけ）
          a.came = true;
          a.route = [{ x: viewer.x + (a.pos.x - viewer.x) * (2.4 / vdist), z: viewer.z + (a.pos.z - viewer.z) * (2.4 / vdist) }];
          a.wait = 0;
        }
        if (vdist > 14) {
          a.came = false;
          a.fleeing = false;
        }
        // エサを食べにいく：エサのそばまでまっすぐ泳ぐ（歩く）→ エサのほうを向いて、少しずつ食べる → 食べ終わったら、ふだんにもどる
        if (a.food && !a.hold) {
          const f = a.food;
          a.foodT += dt;
          if (f.eaten || f.removed || a.foodT > 40) {
            // 食べた子は、なついてしばらくダイバーのとなりを泳ぐ（歩く子は、となりを歩く）
            if (f.eaten && a.eating && BUDDY.active && viewer && Math.hypot(a.pos.x - viewer.x, a.pos.z - viewer.z) < (a.swim ? BUDDY_CALL : 25)) {
              a.buddyT = rand(BUDDY_TIME[0], BUDDY_TIME[1]);
              a.seat = newSeat(r, Math.max(1, a.size * 0.8));
              resetChase(a);
              notify('resident', `住人の${a.res.name}（${a.res.species.name}）`);
            }
            a.food = null;
            a.eating = false;
            a.wait = rand(1, 3);
          } else {
            const fp = f.mesh.position;
            const dx = fp.x - a.pos.x;
            const dz = fp.z - a.pos.z;
            const dist = Math.hypot(dx, dz);
            const near = 0.35 + a.size * 0.45;
            if (dist > near) {
              const step = Math.min(dist - near, Math.max(a.speed * 2.2, a.swim ? 2.6 : 1.8) * (a.foodFav ? 1.3 : 1) * dt); // エサへは急いで
              a.pos.x += (dx / dist) * step;
              a.pos.z += (dz / dist) * step;
              a.eating = false;
            } else if (!a.eating) {
              a.eating = true;
              onFoodArrive?.(a, f);
            }
            let dy = Math.atan2(dx, dz) - a.yaw;
            dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            a.yaw += dy * Math.min(1, dt * 4);
            if (a.swim) a.h += (Math.max(0.6, fp.y - 0.2) - a.h) * Math.min(1, dt * 1.5); // 泳ぐ子は、エサの高さへ
          }
        }
        // 次の行き先：近くの道の上（たまに住んでいるエリアへ戻る）
        if (a.buddyT > 0 && (!BUDDY.active || lostBuddy(a, vdist, dt))) a.buddyT = 0;
        if (a.food) {
          // エサのところ（上で動かした）
        } else if (a.hold) {
          // 止まっている
        } else if (a.buddyT > 0) {
          // 一緒に泳ぐ：ダイバーの横の席へ。建物の中には入らない
          a.buddyT -= dt;
          seatPos(seatV, a.seat, t);
          const dx = seatV.x - a.pos.x;
          const dz = seatV.z - a.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.05) {
            const step = Math.min(dist, catchUp(dist, a.swim ? (a.caught ? 9 : 12) : 4.5) * dt);
            a.pos.x += (dx / dist) * step;
            a.pos.z += (dz / dist) * step;
          }
          TOWN.collide(a.pos, 0.3 + a.size * 0.3);
          let dy = (dist > 0.3 ? Math.atan2(dx, dz) : Math.atan2(BUDDY.fwd.x, BUDDY.fwd.z)) - a.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          a.yaw += dy * Math.min(1, dt * 4);
          if (a.swim) a.h += (seatV.y - a.h) * Math.min(1, dt * 2);
          a.buddyMoving = dist > 0.3;
          if (a.buddyT <= 0) {
            a.route.length = 0;
            a.wait = rand(1, 3);
          }
        } else if (a.venue) {
          venueStep(a, dt, t);
        } else if (a.wait > 0) {
          a.wait -= dt;
          a.yaw += Math.sin(t * 0.7 + a.bob) * dt * 0.4; // 立ち止まってきょろきょろ
        } else if (!a.route.length) {
          if (routeBudget > 0) {
            routeBudget--;
            const d = r() < 0.25 ? a.home : a.d;
            a.d = d;
            const goal = TOWN.randomRoadPoint(d, r);
            a.route = TOWN.roadRoute(a.pos, goal).slice(0, 12);
          }
        } else {
          const g = a.route[0];
          const dx = g.x - a.pos.x;
          const dz = g.z - a.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.4) {
            a.route.shift();
            if (!a.route.length) a.wait = rand(1.5, 7) * a.res.trait.wait;
          } else {
            // 自分（ダイバー）がすぐ近くにいたら、少しよけて通る
            let sx = dx / dist;
            let sz = dz / dist;
            if (viewer) {
              const vx = a.pos.x - viewer.x;
              const vz = a.pos.z - viewer.z;
              const vd = Math.hypot(vx, vz);
              if (vd < 2.2 && vd > 0.01) {
                sx += (vx / vd) * (2.2 - vd) * 0.8;
                sz += (vz / vd) * (2.2 - vd) * 0.8;
              }
            }
            const step = Math.min(dist, a.speed * dt);
            const sl = Math.hypot(sx, sz) || 1;
            a.pos.x += (sx / sl) * step;
            a.pos.z += (sz / sl) * step;
            let dy = Math.atan2(sx, sz) - a.yaw;
            dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            a.yaw += dy * Math.min(1, dt * 3);
          }
        }
        // 高さ：地面の子は道の上（広場は一段高い）、泳ぐ子はふわふわ
        const ground = TOWN.isInPlaza(a.pos.x, a.pos.z) ? 0.25 : TOWN.seabedY(a.pos.x, a.pos.z); // 海底の起伏の上を歩く
        if (a.giant) {
          let top = 0;
          for (const [dx, dz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) top = Math.max(top, TOWN.heightAt(a.pos.x + dx, a.pos.z + dz));
          const want = Math.max(18 + (a.bob % 1) * 14, top + a.size * 0.5 + 3);
          a.h += (want - a.h) * Math.min(1, dt * 0.5);
        }
        const moving = a.venue && !a.food && !(a.buddyT > 0) ? !!a.vMoving : (a.route.length && a.wait <= 0) || (a.food && !a.eating) || (a.buddyT > 0 && a.buddyMoving);
        pp.set(a.pos.x, a.swim ? Math.max(a.h, ground + 0.6) + Math.sin(t * 0.9 + a.bob) * 0.25 : ground + (moving ? Math.abs(Math.sin(t * 5 + a.bob)) * 0.03 * a.size : 0), a.pos.z);
        e.set(a.swim ? Math.sin(t * 0.8 + a.bob) * 0.08 : 0, a.yaw, a.swim ? Math.sin(t * 1.1 + a.bob) * 0.1 : Math.sin(t * 5 + a.bob) * (moving ? 0.05 : 0), 'YXZ');
        q.setFromEuler(e);
        sc.set(a.size * a.res.build.sx, a.size * a.res.build.sy, a.size * a.res.build.sx); // 体つき（ほっそり・ずんぐり）
        m4.compose(pp, q, sc);
        a.y = pp.y;
        // 近くの子だけ、前から順につめて描く（個体差の色・模様も同じ順に）
        a.shown = (!viewer || vdist < (a.giant ? VIEW * 2 : VIEW)) && !(a.inside && !a.food && !(a.buddyT > 0) && !a.hold);
        a.shownLast = a.shown;
        if (a.shown) {
          const K = a.K;
          const i = K.shown++;
          K.phase[i] = a.bob;
          K.look.set(a.lookV, i * 4);
          K.pat.set(a.patV, i * 4);
          K.glow[i] = a.glowV;
          K.order[i] = a;
          for (const m of K.meshes) m.setMatrixAt(i, m4);
          // レア・ひかる個体のきらめき
          if (a.res.rarity.id === 'rare' || a.res.rarity.id === 'legend') {
            if (spark < SPARK_N && Math.sin(t * 3 + a.bob * 7) > 0.2) {
              const h = a.K.height * a.size * a.res.build.sy;
              sparkPos[spark * 3] = a.pos.x + Math.sin(t * 1.7 + a.bob) * a.size * 0.6;
              sparkPos[spark * 3 + 1] = pp.y + h * (0.6 + 0.5 * Math.abs(Math.sin(t * 1.3 + a.bob)));
              sparkPos[spark * 3 + 2] = a.pos.z + Math.cos(t * 1.9 + a.bob) * a.size * 0.6;
              const c = a.res.rarity.id === 'legend' ? sparkLegend : sparkRare;
              sparkCol[spark * 3] = c.r;
              sparkCol[spark * 3 + 1] = c.g;
              sparkCol[spark * 3 + 2] = c.b;
              spark++;
            }
          }
        }
      }
      for (const K of kinds) {
        K.order.length = K.shown;
        for (const m of K.meshes) {
          m.count = K.shown;
          m.instanceMatrix.needsUpdate = true;
          const ga = m.geometry.attributes;
          ga.aPhase.needsUpdate = ga.aLook.needsUpdate = ga.aPat.needsUpdate = ga.aGlow.needsUpdate = true;
        }
      }
      sparkGeo.setDrawRange(0, spark);
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
    },
  };
}
