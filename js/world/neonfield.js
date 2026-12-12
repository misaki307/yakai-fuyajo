// =============================================================
//  ネオンの光の地図：看板・お店の入口・店の窓の光の色を、上から見た小さな絵（2m で 1 ピクセル）にためておく。
//  海底の砂・岩・サンゴ・地面のシェーダーがこの絵を読んで、近くのネオンの色にうっすら染まる（ライトを何百個も置かずに軽く）
//  ・光は地面の近くほど強く、上にいくほど弱い（看板の高さのあたりまで）
//  ・絵はゲームの始めに1回だけ作る（看板が出そろったあと main.js が buildNeonField を呼ぶ）
// =============================================================
import * as THREE from 'three';

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
// シェーダーに渡す値（材質はゲームの始めに作るので、あとから中身だけ差しかえる）
export const NEON = {
  tex: { value: blank },
  box: { value: new THREE.Vector4(0, 0, 1, 1) }, // x0, z0, 幅, 奥行き（m）
};

const PX = 2; // 1 ピクセル = 2m
// lights：[{ x, z, color: THREE.Color, k: 強さ, r: 届く距離(m) }]
export function buildNeonField(lights, { x0, z0, w, h }) {
  const W = Math.ceil(w / PX);
  const H = Math.ceil(h / PX);
  const acc = new Float32Array(W * H * 3);
  for (const L of lights) {
    const r = L.r || 6;
    const ci = (L.x - x0) / PX;
    const cj = (L.z - z0) / PX;
    const rp = r / PX;
    for (let j = Math.max(0, Math.floor(cj - rp)); j <= Math.min(H - 1, Math.ceil(cj + rp)); j++) {
      for (let i = Math.max(0, Math.floor(ci - rp)); i <= Math.min(W - 1, Math.ceil(ci + rp)); i++) {
        const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) / rp;
        if (d >= 1) continue;
        const f = (1 - d) * (1 - d) * L.k;
        const o = (j * W + i) * 3;
        acc[o] += L.color.r * f;
        acc[o + 1] += L.color.g * f;
        acc[o + 2] += L.color.b * f;
      }
    }
  }
  // たまった光を 0〜1 に（たくさん重なっても白くとびすぎない）
  const data = new Uint8Array(W * H * 4);
  for (let p = 0; p < W * H; p++) {
    for (let c = 0; c < 3; c++) data[p * 4 + c] = Math.round((1 - Math.exp(-acc[p * 3 + c] * 0.9)) * 255);
    data[p * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  NEON.tex.value = tex;
  NEON.box.value.set(x0, z0, W * PX, H * PX);
  return tex;
}

// 材質に「ネオンの光」を足す（k：強さ、fall：上へ弱くなる高さ m）
export function addNeon(mat, k = 0.6, fall = 7) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, rr) => {
    if (prev) prev(sh, rr);
    sh.uniforms.uNeonTex = NEON.tex;
    sh.uniforms.uNeonBox = NEON.box;
    sh.vertexShader = 'varying vec3 vNW;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 nw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          nw = instanceMatrix * nw;
        #endif
        vNW = (modelMatrix * nw).xyz;
      }`,
    );
    sh.fragmentShader = 'uniform sampler2D uNeonTex;\nuniform vec4 uNeonBox;\nvarying vec3 vNW;\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec2 nuv = (vNW.xz - uNeonBox.xy) / uNeonBox.zw;
        vec3 neon = texture2D(uNeonTex, nuv).rgb;
        totalEmissiveRadiance += neon * (diffuseColor.rgb * 0.7 + 0.18) * ${k.toFixed(3)} * exp(-max(vNW.y - 0.3, 0.0) / ${fall.toFixed(1)});
      }`,
    );
  };
  const pk = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => pk() + '|neon';
  return mat;
}
