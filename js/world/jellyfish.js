// =============================================================
//  クラゲ（models/assets/jelly.glb ＝ Yakai_Jellyfish.blend の6種類）
//  ミズクラゲ・シーネットル・タルクラゲ・カンムリクラゲ・ヘルメットクラゲ・ハナガサクラゲ
//  ・かさが「開いた形」と「縮んだ形」（tools/jelly_to_glb.py で骨の泳ぎから焼き込んだ2つ）を、シェーダーで行き来させる
//    縮むのは速く（ひとかき）、開くのはゆっくり。縮んだ瞬間に、すっと上へ進む
//  ・触手・口腕は、下ほど水にゆられて、ゆったり流れる
//  ・部品ごとの色と透け具合は jelly.json（Blender の材質の色・Alpha・Emission）。足し算の光で、うっすら光る
//  ・自分のまわりの四角（BOX）の中を漂い、遠くへ離れた子は反対がわへ回る。遠くは霧に消える
//  ・外だけ（店の中では出ない）。種類ごとに1回で描く（InstancedMesh）
//  ・道中のできごと（encounters.js）の「クラゲの群れ」：種類ごとに BLOOM ぴきの予備がいて、bloom() でその場に群れを出す
//    （ふだんは描かない＝mesh.count を減らしておく。aInst.w が透け具合で、ふわっと現れて、ふわっと消える）
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { rng } from './textures.js';

const r = rng(7171);
const BOX = 110; // 自分のまわりの四角の一辺（m）

export async function buildJellyfish(scene, { mobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'jellyfish';
  scene.add(group);
  const time = { value: 0 };
  let gltf;
  let info;
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    [gltf, info] = await Promise.all([new GLTFLoader().loadAsync('models/assets/jelly.glb'), fetch('models/assets/jelly.json').then((x) => x.json())]);
  } catch (e) {
    console.warn('[jellyfish] 読みこめませんでした', e);
    return { group, update() {} };
  }
  const PER = mobile ? 2 : 5; // 種類ごとの数（PC 30 ぴき / スマホ 12 ぴき）
  const BLOOM = mobile ? 4 : 9; // 群れの予備（種類ごと）
  const ALL = PER + BLOOM;
  const kinds = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !info[o.name]) return;
    const I = info[o.name];
    const src = o.geometry;
    const pos = src.attributes.position;
    const n = pos.count;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos);
    g.setAttribute('normal', src.attributes.normal);
    if (src.index) g.setIndex(src.index);
    // 縮んだ形（morph target は「差分」なので、元の形に足す）
    const m = src.morphAttributes.position?.[0];
    const p2 = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p2[i * 3] = pos.getX(i) + (m ? m.getX(i) : 0);
      p2[i * 3 + 1] = pos.getY(i) + (m ? m.getY(i) : 0);
      p2[i * 3 + 2] = pos.getZ(i) + (m ? m.getZ(i) : 0);
    }
    g.setAttribute('aPose2', new THREE.BufferAttribute(p2, 3));
    // 部品の色：UV の u に部品の番号
    const uv = src.attributes.uv;
    const col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const P = I.parts[Math.min(I.parts.length - 1, Math.floor(uv.getX(i)))] || I.parts[0];
      const glow = P.name === 'rim_glow' ? 1.4 : 1;
      col[i * 4] = P.color[0];
      col[i * 4 + 1] = P.color[1];
      col[i * 4 + 2] = P.color[2];
      col[i * 4 + 3] = P.alpha * (0.55 + P.emit * 0.9) * glow;
    }
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
    // ひとりずつ：泳ぎの位相・ひと泳ぎの長さ（秒）・ゆれの種
    const inst = new Float32Array(ALL * 4);
    for (let k = 0; k < ALL; k++) {
      inst[k * 4] = r();
      inst[k * 4 + 1] = I.period * (0.85 + r() * 0.35);
      inst[k * 4 + 2] = r() * 20;
      inst[k * 4 + 3] = k < PER ? 1 : 0; // 透け具合（群れの予備は 0 ＝見えない）
    }
    const instAttr = new THREE.InstancedBufferAttribute(inst, 4);
    instAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst', instAttr);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: time },
      vertexShader: /* glsl */ `
        attribute vec3 aPose2;
        attribute vec4 aCol;
        attribute vec4 aInst;
        uniform float uTime;
        varying vec4 vCol; varying float vRim; varying float vDist; varying float vA;
        void main(){
          vA = aInst.w;
          float ph = fract(uTime / aInst.y + aInst.x);
          // 縮む（はじめの 3 割で速く）→ ゆっくり開く
          float c = ph < 0.3 ? smoothstep(0.0, 0.3, ph) : 1.0 - smoothstep(0.3, 1.0, ph);
          vec3 p = mix(position, aPose2, c);
          // 触手・口腕：下ほど水にゆられる
          float down = clamp(-p.y / 3.0, 0.0, 1.0);
          p.x += sin(uTime * 0.9 + aInst.z + p.y * 1.7) * 0.14 * down * down;
          p.z += cos(uTime * 0.7 + aInst.z * 1.3 + p.y * 1.4) * 0.14 * down * down;
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vec3 v = normalize(cameraPosition - wp.xyz);
          vRim = 1.0 - abs(dot(n, v));
          vDist = distance(cameraPosition, wp.xyz);
          vCol = aCol;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vCol; varying float vRim; varying float vDist; varying float vA;
        void main(){
          float fade = (1.0 - smoothstep(28.0, 72.0, vDist)) * vA;
          float a = vCol.a * (0.3 + vRim * vRim * 0.95);
          gl_FragColor = vec4(vCol.rgb * a * fade * 0.85, 1.0);
        }
      `,
    });
    const mesh = new THREE.InstancedMesh(g, mat, ALL);
    mesh.count = PER;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = o.name;
    group.add(mesh);
    const list = [];
    for (let k = 0; k < PER; k++) {
      list.push({
        x: (r() - 0.5) * BOX,
        z: (r() - 0.5) * BOX,
        y: 5 + r() * 22,
        s: (0.35 + r() * r() * 0.45) * (2.4 / Math.max(1.6, I.W)), // 大きさ：かさの幅がだいたい 0.8〜1.8m
        yaw: r() * Math.PI * 2,
        tilt: (r() - 0.5) * 0.3,
        ph: inst[k * 4],
        period: inst[k * 4 + 1],
        dx: (r() - 0.5) * 0.3,
        dz: (r() - 0.5) * 0.3,
      });
    }
    const bloom = [];
    for (let k = 0; k < BLOOM; k++) bloom.push({ x: 0, y: 0, z: 0, s: list[0].s, yaw: r() * Math.PI * 2, tilt: (r() - 0.5) * 0.3, ph: inst[(PER + k) * 4], period: inst[(PER + k) * 4 + 1], dx: 0, dz: 0 });
    kinds.push({ name: o.name, mesh, list, bloom, inst, instAttr, W: I.W });
  });
  const total = kinds.reduce((a, k) => a + k.list.length, 0);
  console.info(`[jellyfish] クラゲ ${kinds.length} 種類・${total} ぴき（${kinds.map((k) => k.name.slice(4)).join(' ')}）`);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const wrapTo = (o, c) => c + ((((o - c) % BOX) + BOX * 1.5) % BOX) - BOX / 2;

  let bloomK = null; // いま群れを出している種類
  let bloomT = 0;
  let bloomDur = 0;
  // 1ぴきを動かして、行列を書く（ふだんの子と群れの子で同じ泳ぎ）
  const swim = (K, j, i, t, dt) => {
    const ph = (((t / j.period + j.ph) % 1) + 1) % 1;
    const push = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
    j.y += (push * 0.55 - 0.07) * j.s * 2 * dt;
    j.x += j.dx * dt;
    j.z += j.dz * dt;
  };
  const put = (K, j, i, t) => {
    e.set(j.tilt + Math.sin(t * 0.3 + i) * 0.1, j.yaw + t * 0.05, Math.cos(t * 0.27 + i) * 0.1);
    q.setFromEuler(e);
    m4.compose(v.set(j.x, j.y, j.z), q, sc.setScalar(j.s));
    K.mesh.setMatrixAt(i, m4);
  };

  return {
    group,
    kinds,
    // クラゲの群れ：center のまわりに、1種類の群れを出す。toward（自分の場所）へ、ゆっくり流れてくる。dur 秒で消える
    bloom(center, toward, dur = 45) {
      if (bloomK || !kinds.length) return false;
      const K = kinds[Math.floor(Math.random() * kinds.length)];
      const fx = toward.x - center.x;
      const fz = toward.z - center.z;
      const fl = Math.hypot(fx, fz) || 1;
      K.bloom.forEach((j, k) => {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * 7;
        j.x = center.x + Math.cos(a) * d;
        j.z = center.z + Math.sin(a) * d;
        j.y = Math.max(TOWN.heightAt(j.x, j.z) + 2, center.y + (Math.random() - 0.3) * 6);
        j.s = (0.45 + Math.random() * 0.4) * (2.4 / Math.max(1.6, K.W));
        j.dx = (fx / fl) * 0.35 + (Math.random() - 0.5) * 0.15;
        j.dz = (fz / fl) * 0.35 + (Math.random() - 0.5) * 0.15;
      });
      bloomK = K;
      bloomT = 0;
      bloomDur = dur;
      K.mesh.count = ALL;
      return K.name.slice(4);
    },
    update(t, dt, cam) {
      time.value = t;
      if (!group.visible) return;
      dt = Math.min(dt, 0.05);
      for (const K of kinds) {
        if (K === bloomK) {
          // 群れ：3秒でふわっと現れ、最後の4秒でふわっと消える
          bloomT += dt;
          const a = Math.min(1, bloomT / 3, Math.max(0, (bloomDur - bloomT) / 4));
          K.bloom.forEach((j, k) => {
            swim(K, j, PER + k, t, dt);
            j.y = Math.max(j.y, TOWN.heightAt(j.x, j.z) + 1.5, 1.5);
            K.inst[(PER + k) * 4 + 3] = a;
            put(K, j, PER + k, t);
          });
          K.instAttr.needsUpdate = true;
          if (bloomT >= bloomDur) {
            K.mesh.count = PER;
            bloomK = null;
          }
        }
        K.list.forEach((j, i) => {
          // シェーダーと同じ位相：縮んでいるあいだ（はじめの 3 割）に、すっと上へ。あとはゆっくり沈む
          swim(K, j, i, t, dt);
          const x = wrapTo(j.x, cam.x);
          const z = wrapTo(j.z, cam.z);
          // 四角の反対がわへ回ったとき（遠くなので見えない）・高く上りすぎ・低く沈みすぎは、高さを選び直す
          const moved = Math.abs(x - j.x) > 1 || Math.abs(z - j.z) > 1;
          j.x = x;
          j.z = z;
          const floor = Math.max(2.5, TOWN.heightAt(x, z) + 2.5);
          if (moved || j.y > 34 || j.y < floor) j.y = Math.max(floor, moved ? 5 + Math.random() * 22 : j.y < floor ? floor + 0.5 : 6);
          put(K, j, i, t);
        });
        K.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
