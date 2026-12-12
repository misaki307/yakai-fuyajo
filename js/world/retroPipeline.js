// =============================================================
//  描画の仕上げ（水の中らしさ＋ネオンの光）
//  1. シーンを描く（奥行き＝深さの絵もいっしょに取る）
//  2. 明るい部分（ネオン・光る看板）だけ抜き出す。遠くの光ほど水に吸われて弱い
//  3. 光を2段階にぼかす
//      ・せまい光：ネオン管のまわりのにじみ
//      ・ひろい光：水の中の濁りで、光が大きくぼんやり広がる（水の中でライトを見たときの「もや」）
//  4. 仕上げ
//      ・水の吸収：遠くのものほど赤→黄の順に色が抜けて、青緑の水の色にとける（空気の霧とちがう、水の中の見え方）
//      ・画面がゆっくりゆらぐ・画面のふちで色が少しずれる（水とマスクごしに見ている感じ）
//      ・ネオンの光を重ねる・周辺を暗く
// =============================================================
import * as THREE from 'three';

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// 奥行きの絵（0〜1）→ カメラからの距離（m）
const depthFn = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float cNear;
  uniform float cFar;
  float distAt(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    if (d >= 0.99999) return -1.0; // 何も無い（頭上の水・海面）
    float z = d * 2.0 - 1.0;
    return 2.0 * cNear * cFar / (cFar + cNear - z * (cFar - cNear));
  }
`;

// 明るいところだけ取り出す（同時に縮小）。遠くの光は水に吸われて弱く
const brightFrag = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 texel;
  uniform float threshold;
  uniform float absorb;
  ${depthFn}
  varying vec2 vUv;
  vec3 pick(vec2 o) {
    vec2 uv = vUv + o * texel;
    vec3 c = texture2D(tScene, uv).rgb;
    float l = max(c.r, max(c.g, c.b));
    float dist = distAt(uv);
    float far = dist < 0.0 ? 0.0 : exp(-dist * 0.011 * absorb);
    // 明るすぎる所は頭打ちに（看板のすぐ目の前でも、画面が真っ白にならないように）
    return min(c, vec3(2.2)) * smoothstep(threshold, threshold + 0.8, l) * far;
  }
  void main() {
    vec3 c = pick(vec2(-0.5,-0.5)) + pick(vec2(0.5,-0.5)) + pick(vec2(-0.5,0.5)) + pick(vec2(0.5,0.5));
    gl_FragColor = vec4(c * 0.25, 1.0);
  }
`;

// 縮小（4つを平均）
const downFrag = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv + texel * vec2(-1.0,-1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0,-1.0)).rgb
           + texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(c * 0.25, 1.0);
  }
`;

// 9タップのガウスぼかし（横・縦の2回に分ける）
const blurFrag = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 dir;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
    c += texture2D(tSrc, vUv + dir * 1.385).rgb * 0.316;
    c += texture2D(tSrc, vUv - dir * 1.385).rgb * 0.316;
    c += texture2D(tSrc, vUv + dir * 3.231).rgb * 0.070;
    c += texture2D(tSrc, vUv - dir * 3.231).rgb * 0.070;
    gl_FragColor = vec4(c, 1.0);
  }
`;

// 仕上げ
const compositeFrag = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tGlow;
  uniform sampler2D tWide;
  uniform vec2 lowRes;
  uniform float levels;
  uniform float glowStrength;
  uniform float wideStrength;
  uniform float flash;
  uniform float time;
  uniform float wobble;
  uniform float absorb;
  uniform float aberr;
  uniform vec3 water;
  ${depthFn}
  varying vec2 vUv;

  // 4x4 ベイヤー行列（ドットの網目模様）
  float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

  vec3 toSRGB(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }

  // 水の吸収：赤がいちばん早く、次に緑が抜ける。抜けたぶん、水の色（光が水に散ったもの）に置きかわる
  vec3 underwater(vec3 c, float dist) {
    if (dist < 0.0) return c;
    vec3 ext = exp(-dist * vec3(0.030, 0.011, 0.008) * absorb);
    float scat = 1.0 - exp(-dist * 0.012 * absorb);
    return c * ext + water * scat;
  }

  void main() {
    // 水ごしに見ているように、画面がゆっくりゆらぐ
    vec2 wv = vUv + vec2(sin(vUv.y * 21.0 + time * 1.3) + 0.5 * sin(vUv.y * 47.0 - time * 2.1), cos(vUv.x * 17.0 + time * 1.1)) * wobble;
    vec2 px = floor(wv * lowRes);
    // 画面のふちほど、赤と青が少しずれる（水とマスクのレンズ）
    vec2 off = (wv - 0.5) * aberr * dot(wv - 0.5, wv - 0.5) * 4.0;
    float dist = distAt(wv);
    vec3 lin = vec3(texture2D(tScene, wv + off).r, texture2D(tScene, wv).g, texture2D(tScene, wv - off).b);
    vec3 c = toSRGB(underwater(lin, dist));

    // 色数を減らして、境目をドットの網目でつなぐ
    float d = bayer4(px) - 0.5;
    c = floor(c * levels + d + 0.5) / levels;
    c = clamp(c, 0.0, 1.0);

    // ネオンの光：せまいにじみ＋水の中で大きく広がるもや（もやは少し水の色に寄る）
    vec3 g = texture2D(tGlow, wv).rgb;
    vec3 w = texture2D(tWide, wv).rgb;
    w = mix(w, vec3(dot(w, vec3(0.3, 0.5, 0.2))) * vec3(0.55, 1.0, 1.05), 0.25);
    vec3 glow = min(toSRGB(g * glowStrength + w * wideStrength), vec3(0.72)); // 光だけで真っ白にはしない
    c = 1.0 - (1.0 - c) * (1.0 - glow); // 重ねても真っ白に飛びにくい（スクリーン合成）

    // 周辺を暗く（水の中は、まわりから暗く沈む）
    vec2 v = vUv - 0.5;
    c *= 1.0 - 0.62 * dot(v, v) * 1.6;

    c = mix(c, vec3(1.0), flash);
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class RetroPipeline {
  constructor(renderer, { pixelSize = 1, levels = 64, glowStrength = 1.25, wideStrength = 1.15, threshold = 0.9 } = {}) {
    this.renderer = renderer;
    this.pixelSize = pixelSize;
    this.flash = 0;

    const rtOpts = (filter) => ({
      type: THREE.HalfFloatType,
      minFilter: filter,
      magFilter: filter,
      depthBuffer: true,
    });
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, rtOpts(THREE.LinearFilter));
    this.sceneRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    const glowRT = () => new THREE.WebGLRenderTarget(1, 1, { ...rtOpts(THREE.LinearFilter), depthBuffer: false });
    this.glowA = glowRT(); // 1/2
    this.glowB = glowRT();
    this.q4 = glowRT(); // 1/4
    this.wideA = glowRT(); // 1/8
    this.wideB = glowRT();

    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const depthU = () => ({ tDepth: { value: this.sceneRT.depthTexture }, cNear: { value: 0.05 }, cFar: { value: 175 } });
    this.absorbU = { value: 1 };
    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: brightFrag,
      uniforms: { tScene: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: threshold }, absorb: this.absorbU, ...depthU() },
      depthTest: false,
      depthWrite: false,
    });
    this.downMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: downFrag,
      uniforms: { tSrc: { value: null }, texel: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: blurFrag,
      uniforms: { tSrc: { value: null }, dir: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: compositeFrag,
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tGlow: { value: this.glowA.texture },
        tWide: { value: this.wideA.texture },
        lowRes: { value: new THREE.Vector2() },
        levels: { value: levels },
        glowStrength: { value: glowStrength },
        wideStrength: { value: wideStrength },
        flash: { value: 0 },
        time: { value: 0 },
        wobble: { value: 0.0022 }, // 画面のゆらぎの強さ（0で無し）
        aberr: { value: 0.006 }, // 画面のふちの色ずれ
        absorb: this.absorbU,
        water: { value: new THREE.Color('#0d3c46') },
        ...depthU(),
      },
      depthTest: false,
      depthWrite: false,
    });
  }

  setSize(w, h) {
    const lw = Math.max(1, Math.ceil(w / this.pixelSize));
    const lh = Math.max(1, Math.ceil(h / this.pixelSize));
    this.lowW = lw;
    this.lowH = lh;
    this.sceneRT.setSize(lw, lh);
    const sz = (k) => [Math.max(1, Math.ceil(lw / k)), Math.max(1, Math.ceil(lh / k))];
    const [gw, gh] = sz(2);
    this.glowA.setSize(gw, gh);
    this.glowB.setSize(gw, gh);
    this.q4.setSize(...sz(4));
    const [ww, wh] = sz(8);
    this.wideA.setSize(ww, wh);
    this.wideB.setSize(ww, wh);
    this.brightMat.uniforms.texel.value.set(1 / lw, 1 / lh);
    this.glowTexel = new THREE.Vector2(1 / gw, 1 / gh);
    this.q4Texel = new THREE.Vector2(1 / sz(4)[0], 1 / sz(4)[1]);
    this.wideTexel = new THREE.Vector2(1 / ww, 1 / wh);
    this.compositeMat.uniforms.lowRes.value.set(lw, lh);
  }

  // 水の色（霧の色）と、水の濁り（1 = 外のふつう。店の中は小さく）
  setWater(color, absorb = 1) {
    this.compositeMat.uniforms.water.value.copy(color);
    this.absorbU.value = absorb;
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  _blur(a, b, texel, spreads) {
    for (const s of spreads) {
      this.blurMat.uniforms.tSrc.value = a.texture;
      this.blurMat.uniforms.dir.value.set(texel.x * s, 0);
      this._pass(this.blurMat, b);
      this.blurMat.uniforms.tSrc.value = b.texture;
      this.blurMat.uniforms.dir.value.set(0, texel.y * s);
      this._pass(this.blurMat, a);
    }
  }

  render(scene, camera, dt) {
    const r = this.renderer;
    this.compositeMat.uniforms.time.value += dt || 0;
    for (const m of [this.brightMat, this.compositeMat]) {
      m.uniforms.cNear.value = camera.near;
      m.uniforms.cFar.value = camera.far;
    }
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);

    this.brightMat.uniforms.tScene.value = this.sceneRT.texture;
    this._pass(this.brightMat, this.glowA);
    // せまい光（1/2）
    this._blur(this.glowA, this.glowB, this.glowTexel, [1.0, 1.8]);
    // ひろい光（1/2 → 1/4 → 1/8 に縮めて、大きくぼかす）
    this.downMat.uniforms.tSrc.value = this.glowA.texture;
    this.downMat.uniforms.texel.value.copy(this.glowTexel);
    this._pass(this.downMat, this.q4);
    this.downMat.uniforms.tSrc.value = this.q4.texture;
    this.downMat.uniforms.texel.value.copy(this.q4Texel);
    this._pass(this.downMat, this.wideA);
    this._blur(this.wideA, this.wideB, this.wideTexel, [1.0, 2.0, 3.2]);

    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.compositeMat.uniforms.flash.value = this.flash;
    this._pass(this.compositeMat, null);
  }

  // 撮影したときの白いフラッシュ
  triggerFlash() {
    this.flash = 0.85;
  }

  // 画面座標 → 低解像度のピクセル境界に合わせる（ラベル等をドットに揃えたいとき用）
  get lowSize() {
    return { w: this.lowW, h: this.lowH };
  }
}
