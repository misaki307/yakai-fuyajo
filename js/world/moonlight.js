// =============================================================
//  月明かり：海面の上の月と、海の中へななめに差しこむ光の筋
//  ・MOON_DIR：月のある向き（街の月の光＝stage.js の moon と、頭上の水面＝main.js の空と同じ向き）
//  ・SURFACE_Y：海面の高さ（m）。外で浮かべる上限（100m）より少し上。頭上の水面は main.js の空の絵で描く
//  ・光の筋：海面から海底まで、月の向きにかたむいた細長い光の板（カメラのほうを向く）。
//    見ている人のまわりの四角の中でくり返すので、街がどれだけ広くても数は同じ。
//    海面の波で、筋の向きがゆっくり左右にゆれ、明るさがちらつき、中の細いすじが横へ流れる（ゆらゆら）
// =============================================================
import * as THREE from 'three';

export const MOON_DIR = new THREE.Vector3(-0.42, 0.82, 0.38).normalize();
export const SURFACE_Y = 118;

const BOX = 140; // 光の筋をくり返す四角の一辺

export function buildMoonlight(scene, { mobile = false } = {}) {
  const N = mobile ? 22 : 44;
  const base = new THREE.PlaneGeometry(1, 1);
  base.translate(0, -0.5, 0); // 上のはし（海面）が原点
  const geo = new THREE.InstancedBufferGeometry().copy(base);
  geo.instanceCount = N;
  const off = new Float32Array(N * 3);
  const prm = new Float32Array(N * 3); // 幅・明るさ・揺らぎの位相
  let seed = 9137;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    off.set([rnd() * BOX, 0, rnd() * BOX], i * 3);
    prm.set([2 + rnd() * 7, 0.5 + rnd() * 0.5, rnd() * 100], i * 3);
  }
  const offA = new THREE.InstancedBufferAttribute(off, 3);
  geo.setAttribute('aOff', offA);
  geo.setAttribute('aPrm', new THREE.InstancedBufferAttribute(prm, 3));
  const cam = { value: new THREE.Vector3() };
  const time = { value: 0 };
  const strength = { value: 1 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uCam: cam, uTime: time, uDir: { value: MOON_DIR.clone().negate() }, uTop: { value: SURFACE_Y }, uColor: { value: new THREE.Color('#9cd6ff') }, uK: strength, uBox: { value: BOX } },
    vertexShader: /* glsl */ `
      attribute vec3 aOff; attribute vec3 aPrm;
      uniform vec3 uCam; uniform vec3 uDir; uniform float uTop; uniform float uBox; uniform float uTime;
      varying vec2 vUv; varying float vK; varying float vY; varying float vFade; varying float vPh;
      void main(){
        // 見ている人のまわりの四角の中でくり返す（海面の上の、光の筋の上のはし）
        vec2 o = aOff.xz + vec2(sin(uTime * 0.05 + aPrm.z) * 6.0, cos(uTime * 0.04 + aPrm.z) * 6.0);
        vec2 c = uCam.xz + mod(o - uCam.xz + uBox * 0.5, uBox) - uBox * 0.5;
        // 海底までの長さ（月の向きにかたむけて）
        float len = uTop / max(-uDir.y, 0.2);
        // 筋の向き：海面の波で、ゆっくり左右にゆれる（下のはしほど大きく）
        vec3 dir = normalize(uDir + vec3(sin(uTime * 0.23 + aPrm.z) * 0.07, 0.0, cos(uTime * 0.19 + aPrm.z * 1.3) * 0.07));
        vec3 top = vec3(c.x, uTop, c.y) - dir * (len * 0.5) * vec3(1.0, 0.0, 1.0);
        vec3 p0 = top + dir * (-position.y) * len;
        // 筋の向きを軸に、カメラのほうへ向ける
        vec3 side = normalize(cross(dir, normalize(p0 - uCam)));
        vec3 w = p0 + side * position.x * aPrm.x;
        vUv = vec2(position.x + 0.5, -position.y);
        vY = w.y;
        vK = aPrm.y * (0.6 + 0.4 * sin(uTime * 0.6 + aPrm.z)) * (0.8 + 0.2 * sin(uTime * 2.3 + aPrm.z * 3.0)); // ゆっくり明暗＋水面の波のちらつき
        vPh = aPrm.z;
        float dist = length(w.xz - uCam.xz);
        vFade = smoothstep(4.0, 14.0, dist) * (1.0 - smoothstep(45.0, 68.0, dist)); // 近すぎる・遠すぎる筋は消す
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uK; uniform float uTop;
      uniform float uTime;
      varying vec2 vUv; varying float vK; varying float vY; varying float vFade; varying float vPh;
      void main(){
        float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
        edge = edge * edge;
        float down = smoothstep(0.0, 18.0, vY) * (0.35 + 0.65 * vY / uTop); // 海面に近いほど明るく、海底近くで消える
        // 筋の中の細いすじ（波でゆらゆら横へ流れる）と、上から下へ流れていく明暗
        float str = 0.55 + 0.45 * sin(vUv.x * 9.0 + sin(uTime * 0.7 + vPh) * 2.5 + vPh);
        float flow = 0.75 + 0.25 * sin(vUv.y * 9.0 - uTime * 1.1 + vPh);
        gl_FragColor = vec4(uColor * edge * down * vK * vFade * str * flow * 0.3 * uK, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  return {
    mesh,
    update(t, camPos, visible) {
      mesh.visible = visible;
      time.value = t;
      cam.value.copy(camPos);
    },
  };
}
