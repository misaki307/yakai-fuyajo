// =============================================================
//  ダイバー（自分）
//  models/diver/diver.glb（tools/diver_to_glb.py で書き出し）を読みこみ、カメラの少し前で泳がせる。
//  ・泳ぐ速さに合わせて、ひれの動き（Blender の「ゆっくりひれで泳ぐ」）を速くする
//  ・進む向きへゆっくり体を向け、上下に泳ぐと少しだけ頭を上げ下げする。曲がるときはわずかに傾く
//  ・バイザーの顔（6コマ：ふつう/うれしい/びっくり/ねむい/わくわく/どきどき）は setMood で切りかえ
//  ・タンクのクラゲ（8コマ）は Blender と同じ速さ（9フレームに1コマ、24fps）でコマ送り
// =============================================================
import * as THREE from 'three';
import { LOWMEM } from '../lowmem.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const LENGTH = 1.5; // 頭からひれの先まで（m）
const MOODS = { normal: 0, happy: 1, surprised: 2, sleepy: 3, excited: 4, nervous: 5 };

function lambert(m) {
  const pixel = /Visor|jellyfish/.test(m.name); // 光る画面（バイザーの顔・タンクのクラゲ）。タンクの外枠などは体と同じ
  for (const tex of [m.map, m.emissiveMap]) {
    if (!tex) continue;
    if (pixel) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
    }
    tex.needsUpdate = true;
  }
  return new THREE.MeshLambertMaterial({
    name: m.name,
    map: m.map || null,
    color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1),
    // 画面（バイザー・タンク）は光らせる。体は自分の色でうっすら光らせて、暗い海でも見えるように
    // テクスチャの無い材質（タンクの外枠など）は、自分の色でうっすら（白く光らないように）
    emissive: m.map || pixel ? new THREE.Color(1, 1, 1) : (m.color ? m.color.clone() : new THREE.Color(0, 0, 0)),
    emissiveMap: pixel ? m.emissiveMap || m.map : m.map || null,
    emissiveIntensity: pixel ? 1.1 : 0.45,
    side: m.side,
  });
}

export class Diver {
  constructor(scene) {
    this.group = new THREE.Group(); // 位置と向き（向き = yaw、ほかは体の中で）
    this.body = new THREE.Group(); // 頭の上げ下げ・傾き
    this.group.add(this.body);
    scene.add(this.group);
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.mood = 'normal';
    this.moodHold = 0;
    this.ready = false;
  }

  async load(url = 'models/diver/diver.glb') {
    const gltf = await new GLTFLoader().loadAsync(url);
    const model = gltf.scene;
    const mats = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const conv = (m) => {
        if (!mats.has(m)) mats.set(m, lambert(m));
        return mats.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    });
    // 色：ピンクをやめて黄色に（2026-12-15）。体・バイザーの顔・タンクのクラゲの絵を差しかえる（絵は tools/diver_yellow.py で作る）
    const swaps = [
      [(m) => m.map && !/Visor|Tank/.test(m.name), LOWMEM ? 'diver_body_yellow_1k.jpg' : 'diver_body_yellow.jpg'], // スマホは小さい絵（4096 → 1024）
      [(m) => /Visor/.test(m.name), 'diver_visor_yellow.png'],
      [(m) => /jellyfish/.test(m.name), 'diver_tank_yellow.png'],
    ];
    await Promise.all(
      swaps.map(async ([is, file]) => {
        const m = [...mats.values()].find((x) => x.map && is(x));
        if (!m) return;
        const src = m.map;
        const tex = await new THREE.TextureLoader().loadAsync('models/diver/' + file).catch(() => null);
        if (!tex) return;
        for (const k of ['flipY', 'colorSpace', 'wrapS', 'wrapT', 'anisotropy', 'magFilter', 'minFilter', 'generateMipmaps']) tex[k] = src[k];
        m.map = tex;
        m.emissiveMap = tex;
        m.needsUpdate = true;
        src.dispose();
      }),
    );
    // バイザーの表情とタンクのクラゲは、横に並んだコマの1つだけを見せる
    for (const m of mats.values()) {
      const frames = /Visor/.test(m.name) ? 6 : /jellyfish/.test(m.name) ? 8 : 0;
      if (!frames) continue;
      const tex = m.map.clone();
      tex.repeat.set(1 / frames, 1);
      tex.needsUpdate = true;
      m.map = tex;
      m.emissiveMap = tex;
      if (frames === 6) this.visorTex = tex;
      else this.tankTex = tex;
    }
    this.mixer = new THREE.AnimationMixer(model);
    this.action = this.mixer.clipAction(gltf.animations[0]);
    this.action.play();
    this.mixer.update(0);

    // 泳いでいる姿勢（横向き）で大きさと中心を測る。Blender の +X（頭の向き）をサイトの前（-z）へ
    model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    model.traverse((o) => {
      if (o.isSkinnedMesh) {
        o.computeBoundingBox();
        box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));
      }
    });
    const size = box.getSize(new THREE.Vector3());
    const k = LENGTH / Math.max(size.x, size.z);
    const c = box.getCenter(new THREE.Vector3());
    model.scale.setScalar(k);
    model.position.set(-c.x * k, -c.y * k, -c.z * k);
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI / 2;
    holder.add(model);
    this.body.add(holder);
    this.ready = true;
  }

  // 顔を変える。hold 秒のあいだは、ほかの顔に変えられない（びっくり → すぐふつう、にならないように）
  setMood(name, hold = 0) {
    if (this.moodHold > 0 && hold <= 0) return;
    if (hold > 0) this.moodHold = hold;
    this.mood = name;
  }

  // 口もと（泡の出るところ）
  mouth(out = new THREE.Vector3()) {
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return out.copy(this.group.position).addScaledVector(f, 0.62).add(new THREE.Vector3(0, 0.12, 0));
  }

  // pos：いる場所　heading：向きたい向き　vel：泳ぐ速さ（m/秒）　swim：泳いでいる度合い（0〜1）
  update(dt, t, { pos, heading, vel, swim }) {
    if (!this.ready) return;
    this.moodHold = Math.max(0, this.moodHold - dt);
    // ほんの少しだけ浮き沈み（水にゆられる）
    this.group.position.set(pos.x, pos.y + Math.sin(t * 0.8) * 0.04, pos.z);
    let d = heading - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const turn = d * (1 - Math.exp(-dt * 3));
    this.yaw += turn;
    this.group.rotation.y = this.yaw;
    // 上へ泳ぐと頭が上がり、下へ泳ぐと下がる。曲がる向きへ少し傾く
    const flat = Math.hypot(vel.x, vel.z);
    // 速く泳ぐほど体を水平に近づける（もとの姿勢は頭が少し上がった立ち泳ぎ）
    const wantPitch = THREE.MathUtils.clamp(Math.atan2(vel.y, Math.max(flat, 1.2)) * 0.85 - 0.3 * swim * (flat / Math.max(0.5, Math.hypot(flat, vel.y))), -1.15, 1.1);
    const wantRoll = THREE.MathUtils.clamp((turn / Math.max(dt, 1e-3)) * 0.12 * swim, -0.25, 0.25);
    const kk = 1 - Math.exp(-dt * 2.5);
    this.pitch += (wantPitch - this.pitch) * kk;
    this.roll += (wantRoll - this.roll) * kk;
    this.body.rotation.set(this.pitch, 0, this.roll, 'YXZ');
    // 泳ぐ速さに合わせてひれを動かす（止まっていても、ゆっくり立ち泳ぎ）
    this.action.timeScale = 0.75 + swim * 1.1;
    this.mixer.update(dt);
    // 顔とタンクのコマ
    if (this.visorTex) this.visorTex.offset.x = MOODS[this.mood] / 6;
    if (this.tankTex) this.tankTex.offset.x = (Math.floor((t * 24) / 9) % 8) / 8;
  }
}
