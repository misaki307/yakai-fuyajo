// =============================================================
//  歓楽街らしさ（2026-12-15「電光掲示板のビルを増やして、ほかのエリアと見分けがつくように」）
//  歓楽街（キャバクラ・ホストクラブ・路地裏）の通りのビルだけに付ける、大きく光る飾り。
//  ほかのエリアのビルには付けない（ネオン管のふち・看板はどのエリアにもあるので、ここは「光る面」で差をつける）
//
//  ・電光掲示板：壁に付けた LED の画面。絵はシェーダーで動く（波・泡・豹柄・クラゲ・ハート・流れる文字・音の棒・魚の群れ）
//    LED の粒が見える（5 粒/m）。遠くは粒の平均の明るさに
//  ・電光掲示板のビル：正面ぜんぶが LED の画面
//  ・屋上の電光掲示板：屋上の看板の一部を LED に（streetscape.js の屋上の看板）
//  ・ネオンの柱：太い光る板を何本も縦に並べる（みぞのある板）
//  ・ひし形の光る板：縦に3つ
//  ・電球の列：1階の上と、画面のまわり。順番に点いて流れる
//  ・足もとの光：ビルの足もとの壁ぎわに光の線（道のふちが光って見える）
//  ・ちょうちんの列（路地裏）：のきの下に、赤・だいだいのちょうちん
//  エリアごとに色と、画面の絵の種類と、多さを変える（キャバクラ：ピンク・ローズ・水色、ホスト：赤・紫・金、路地裏：暖かい色で控えめ）
//  看板（signboards.js）が画面に重ならないように、使った壁の場所を sl.kan に書いておく
// =============================================================
import * as THREE from 'three';

// 画面の絵の種類
// 8 から上は LED の粒の無い絵（districts.js：ほかのエリア用）：店の窓の棚・貼り紙・光る看板箱・スピーカー
export const K = { waves: 0, bubbles: 1, spots: 2, jelly: 3, heart: 4, ticker: 5, eq: 6, fish: 7, shelves: 8, posters: 9, lightbox: 10, woofer: 11 };

// エリアごとの飾り方（f.area.id）
export const KAN_LOOK = {
  kyaba: {
    screen: 0.62, blade: 0.4, full: 0.2, pillar: 0.24, diamond: 0.2, marquee: 0.5, kick: 0.7, lantern: 0, roofLED: 0.65,
    kinds: [K.jelly, K.heart, K.bubbles, K.waves, K.ticker, K.fish, K.heart],
    cols: ['#ff4fb0', '#ff8fd0', '#3ae0ff', '#ffc2a8', '#b84aff', '#ff2a6a'],
    bulb: ['#ff7ac8', '#ffd0e8', '#ffe07a'],
  },
  host: {
    screen: 0.62, blade: 0.4, full: 0.2, pillar: 0.28, diamond: 0.26, marquee: 0.55, kick: 0.65, lantern: 0, roofLED: 0.65,
    kinds: [K.spots, K.waves, K.eq, K.heart, K.ticker, K.bubbles],
    cols: ['#ff2244', '#a23bff', '#ffcc33', '#3a6aff', '#ff4fd8', '#7cff3a'],
    bulb: ['#ffd04a', '#fff0b0', '#ff5a3a'],
  },
  roji: {
    screen: 0.16, blade: 0.12, full: 0, pillar: 0.05, diamond: 0.06, marquee: 0.25, kick: 0.45, lantern: 0.6, roofLED: 0.2,
    kinds: [K.ticker, K.fish, K.jelly],
    cols: ['#ff5a3a', '#ffb060', '#4a8aff', '#ff2a4a'],
    bulb: ['#ffb060', '#ffe0a0'],
  },
};
KAN_LOOK.snack = KAN_LOOK.roji;

// ---------- 形 ----------
// 画面：幅 w・高さ h の板（ローカルの +z を向く）。絵の種類・色は頂点に持たせる（1つのシェーダーで全部の画面）
export function screenGeometry(w, h, kind, seed, c1, c2) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
  g.deleteAttribute('normal');
  const n = g.attributes.position.count;
  const info = new Float32Array(n * 4);
  const a1 = new Float32Array(n * 3);
  const a2 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    info.set([kind, seed, w, h], i * 4);
    a1.set([c1.r, c1.g, c1.b], i * 3);
    a2.set([c2.r, c2.g, c2.b], i * 3);
  }
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  g.setAttribute('aC1', new THREE.BufferAttribute(a1, 3));
  g.setAttribute('aC2', new THREE.BufferAttribute(a2, 3));
  return g;
}
// 電球：小さな玉。phase で点く順番をずらす（列にそって流れる）
const BULB = new THREE.OctahedronGeometry(0.085, 0);
BULB.deleteAttribute('normal');
BULB.deleteAttribute('uv');
export function bulbGeometry(c, phase, r = 1) {
  const g = BULB.clone();
  if (r !== 1) g.scale(r, r, r);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    col.set([c.r, c.g, c.b], i * 3);
    ph[i] = phase;
  }
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  return g;
}

// ---------- 材質 ----------
const FOG_VS = `
  #include <common>
  #include <fog_pars_vertex>`;
export function screenMaterial(time) {
  const m = new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `
      attribute vec4 aInfo;
      attribute vec3 aC1;
      attribute vec3 aC2;
      varying vec2 vUv;
      varying vec4 vInfo;
      varying vec3 vC1;
      varying vec3 vC2;
      ${FOG_VS}
      void main() {
        vUv = uv; vInfo = aInfo; vC1 = aC1; vC2 = aC2;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec4 vInfo;
      varying vec3 vC1;
      varying vec3 vC2;
      #include <common>
      #include <fog_pars_fragment>
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float kind = vInfo.x;
        float seed = vInfo.y;
        vec2 res = max(floor(vInfo.zw * 5.0), vec2(6.0)); // LED の粒の数（5 粒/m）
        vec2 g = vUv * res;
        vec2 q = floor(g) + 0.5;      // 粒の位置（粒の単位）
        vec2 p = q / res;             // 0〜1
        float t = uTime + seed * 37.0;
        float mn = min(res.x, res.y);
        vec3 bg = vC2 * 0.08 + vec3(0.01, 0.015, 0.04);
        vec3 col = bg;
        if (kind < 0.5) {
          // 波（全面LEDと同じ色の帯）
          float f = sin(p.y * 7.0 - t * 0.8 + sin(p.x * 6.2832 + t * 0.35) * 1.5) * 0.5 + 0.5;
          col = mix(vC2 * 0.35, vC1, smoothstep(0.15, 0.95, f)) + vec3(1.0) * pow(f, 12.0) * 0.5;
        } else if (kind < 1.5) {
          // 泡：丸い輪が上へのぼる
          vec2 b = q + vec2(0.0, -t * 2.5);
          vec2 id = floor(b / 8.0);
          vec2 lp = mod(b, 8.0) - 4.0 - (vec2(h21(id), h21(id + 7.3)) - 0.5) * 2.0;
          float r = 1.6 + h21(id + 3.1) * 1.8;
          float d = length(lp);
          col = mix(vC2 * 0.25, vC2 * 0.45, p.y);
          if (d < r) col = mix(vC1, vec3(1.0), d < r - 1.2 ? 0.0 : 0.15);
          if (d < r * 0.4) col = vec3(1.0);
        } else if (kind < 2.5) {
          // 豹柄：あざやかな地に、暗いふちの斑点。ゆっくり横へ流れる
          vec2 b = q / 6.0 + vec2(t * 0.25, 0.0);
          vec2 id = floor(b);
          vec2 f = fract(b) - 0.5 - (vec2(h21(id), h21(id + 1.7)) - 0.5) * 0.35;
          float d = length(f * vec2(1.0, 1.25));
          col = vC1;
          if (d < 0.34) col = vC2 * 0.25;
          if (d < 0.22) col = mix(vC1, vC2, 0.5) * 0.7;
        } else if (kind < 3.5) {
          // クラゲ：画面のまん中で、ふわふわ上下に
          vec2 c = res * 0.5 + vec2(0.0, sin(t * 1.4) * res.y * 0.06 + res.y * 0.08);
          vec2 d = q - c;
          float s = mn * 0.36;
          col = mix(bg, vC2 * 0.3, p.y);
          float pulse = 1.0 + sin(t * 2.8) * 0.08;
          vec2 e = d / vec2(s * pulse, s * 0.72);
          if (d.y >= 0.0 && dot(e, e) < 1.0) {
            col = vC1;
            if (dot(e, e) < 0.35 && d.y > s * 0.18) col = mix(vC1, vec3(1.0), 0.55);
          }
          for (int k = 0; k < 4; k++) {
            float lane = (float(k) - 1.5) * s * 0.42;
            float wig = sin(-d.y * 0.55 + t * 3.0 + float(k)) * 1.2;
            if (d.y < 0.0 && d.y > -s * 1.25 && abs(d.x - lane - wig) < 0.75) col = vC1 * 0.85;
          }
          if (h21(q + floor(t * 3.0)) > 0.985) col += vec3(0.6); // 小さな光の粒
        } else if (kind < 4.5) {
          // ハート：どきどき大きくなる
          float beat = 1.0 + 0.12 * pow(abs(sin(t * 3.0)), 6.0);
          vec2 d = (q - res * 0.5) / (mn * 0.36 * beat);
          d.y = -d.y * 1.1 + 0.1;
          float a = d.x * d.x + d.y * d.y - 1.0;
          float hv = a * a * a + d.x * d.x * d.y * d.y * d.y;
          col = mix(vC2 * 0.18, vC2 * 0.4, p.y);
          if (hv < 0.0) col = vC1;
          if (hv < 0.0 && d.y < -0.2 && d.x < -0.15 && d.x > -0.55) col = mix(vC1, vec3(1.0), 0.6);
          if (mod(q.x + q.y + floor(t * 6.0), 9.0) < 1.0 && hv > 0.0) col += vC1 * 0.25;
        } else if (kind < 5.5) {
          // 流れる文字：ドットの文字が、2段で左へ流れる
          float row = floor(q.y / 9.0);
          float ly = mod(q.y, 9.0) - 1.0;
          float x = q.x + t * (8.0 + row * 3.0) * (mod(row, 2.0) < 1.0 ? 1.0 : -1.0);
          float gi = floor(x / 6.0);
          float lx = mod(x, 6.0);
          col = bg;
          if (lx < 5.0 && ly >= 0.0 && ly < 7.0) {
            float bit = step(0.5, h21(vec2(gi, floor(lx) * 7.0 + floor(ly)) + row * 13.0 + seed));
            if (h21(vec2(gi, row + seed)) < 0.15) bit = 0.0; // 文字のあいだ
            col = mix(bg, mod(row, 2.0) < 1.0 ? vC1 : vC2, bit);
          }
        } else if (kind < 6.5) {
          // 音の棒：下から光る棒が上下する
          float bx = floor(q.x / 3.0);
          float lv = (0.35 + 0.65 * abs(sin(t * (2.0 + h21(vec2(bx, seed)) * 3.0) + bx))) * res.y * 0.9;
          col = bg;
          if (mod(q.x, 3.0) < 2.0 && q.y < lv) col = mix(vC2, vC1, q.y / res.y);
          if (mod(q.x, 3.0) < 2.0 && abs(q.y - lv) < 1.0) col = vec3(1.0);
        } else if (kind > 7.5) {
          // （LED の粒の無い絵。下で描く）
        } else {
          // 魚の群れ：小さな魚が横へ泳ぐ
          float row = floor(q.y / 7.0);
          float dir = mod(row, 2.0) < 1.0 ? 1.0 : -1.0;
          float x = q.x - t * (5.0 + mod(row, 3.0) * 2.0) * dir;
          float lx = mod(x, 13.0) * dir;
          if (dir < 0.0) lx = 13.0 + lx;
          float ly = mod(q.y, 7.0) - 3.5;
          col = mix(bg, vC2 * 0.35, p.y);
          float body = (lx - 6.0) * (lx - 6.0) / 9.0 + ly * ly / 2.6;
          bool tail = lx > 1.0 && lx < 3.2 && abs(ly) < (3.2 - lx) * 1.2;
          if (h21(vec2(floor(x / 13.0), row + seed)) > 0.35 && (body < 1.0 || tail)) col = mod(row, 2.0) < 1.0 ? vC1 : mix(vC1, vC2, 0.6);
        }
        if (kind > 7.5) {
          vec2 mm = vUv * vInfo.zw; // m（メートル）
          if (kind < 8.5) {
            // 店の窓：白く明るい棚に、色とりどりの商品
            float sy = fract(mm.y / 0.5);
            float col0 = floor(mm.x / 0.17);
            float row0 = floor(mm.y / 0.5);
            float ph = 0.12 + h21(vec2(col0, row0 + seed * 9.0)) * 0.26;
            col = mix(vec3(0.92, 0.96, 1.0), vC2, 0.15);
            if (sy * 0.5 < ph && fract(mm.x / 0.17) > 0.12) {
              float hh = h21(vec2(col0 * 1.7, row0 + seed));
              col = hh < 0.25 ? vC1 : hh < 0.5 ? vec3(1.0, 0.35, 0.3) : hh < 0.75 ? vec3(1.0, 0.85, 0.2) : vec3(0.3, 0.75, 1.0);
              col *= 0.8 + 0.2 * h21(vec2(col0, row0));
            }
            if (sy < 0.07) col = vec3(0.45, 0.48, 0.52);
            col *= 0.85 + 0.25 * vUv.y;
          } else if (kind < 9.5) {
            // 貼り紙：ライブの告知が重なって貼られた壁
            vec2 cs = vec2(0.62, 0.86);
            vec2 o = vec2(mod(floor(mm.y / cs.y), 2.0) * 0.31, 0.0);
            vec2 id = floor((mm + o) / cs);
            vec2 f = fract((mm + o) / cs);
            float hh = h21(id + seed * 3.0);
            vec3 pc = hh < 0.2 ? vC1 : hh < 0.4 ? vC2 : hh < 0.6 ? vec3(1.0, 0.85, 0.2) : hh < 0.8 ? vec3(0.95) : vec3(1.0, 0.3, 0.45);
            vec3 ink = hh < 0.6 ? vec3(0.05) : vC1;
            col = pc;
            float shp = h21(id + 5.1);
            if (shp < 0.33 && length(f - vec2(0.5, 0.58)) < 0.26) col = ink;
            else if (shp < 0.66 && abs(f.y - 0.6) < 0.14 && f.x > 0.12 && f.x < 0.88) col = ink;
            else if (shp >= 0.66 && f.y > 0.35 && f.y < 0.85 && abs(f.x - 0.5) < (0.85 - f.y) * 0.6) col = ink;
            if (f.y < 0.22 && f.y > 0.1 && f.x > 0.15 && f.x < 0.85 && mod(floor(f.x * 14.0), 2.0) < 1.0) col = ink; // 文字の列
            if (f.x < 0.04 || f.x > 0.96 || f.y < 0.03 || f.y > 0.97) col *= 0.35;
            col *= 0.75;
          } else if (kind < 10.5) {
            // 光る看板箱：白い面に、色の帯
            col = vec3(1.0, 1.0, 0.98);
            if (vUv.y > 0.34 && vUv.y < 0.66) col = vC1;
            if (vUv.y > 0.4 && vUv.y < 0.6 && abs(vUv.x - 0.5) < 0.3 && mod(floor(vUv.x * 24.0), 3.0) < 2.0) col = mix(vC1, vec3(1.0), 0.85);
            col *= 0.95 - 0.15 * abs(vUv.y - 0.5);
          } else {
            // スピーカー：低音で光るふちがふくらむ（120 拍/分、エリアじゅうでそろう）
            float beat = pow(1.0 - fract(uTime * 2.0), 4.0);
            vec2 d = (vUv - 0.5) * vec2(vInfo.z / vInfo.w, 1.0) * 2.0;
            float r = length(d) * (1.0 + beat * 0.06);
            col = vec3(0.03, 0.03, 0.05);
            if (r < 0.92) col = mix(vec3(0.02), vec3(0.12), r);
            if (r > 0.8 && r < 0.92) col = vC1 * (0.35 + beat * 1.4);
            if (r < 0.28) col = vec3(0.08) + vC1 * beat * 0.5;
          }
          gl_FragColor = vec4(col * 1.05, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
          return;
        }
        // LED の粒（遠くはちらつかないよう、平均の明るさに）
        vec2 fw = max(fwidth(g), vec2(1e-4));
        vec2 cc = fract(g);
        vec2 m = 1.0 - smoothstep(vec2(0.8) - fw * 0.5, vec2(0.8) + fw * 0.5, cc);
        float mask = mix(m.x * m.y, 0.64, clamp(max(fw.x, fw.y) * 1.5 - 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * (0.1 + mask * 1.4), 1.0); // 白く飛ばない明るさ（色が見えるように）
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uTime = time;
  return m;
}
export function bulbMaterial(time) {
  const m = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `
      uniform float uTime;
      attribute vec3 aCol;
      attribute float aPhase;
      varying vec3 vCol;
      ${FOG_VS}
      void main() {
        float on = step(0.45, fract(uTime * 1.3 - aPhase));
        vCol = aCol * mix(0.35, 1.9, on);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec3 vCol;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(vCol, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uTime = time;
  return m;
}

// 屋上の電光掲示板の絵（streetscape.js の屋上の看板から）
export function roofScreen(L, dr, bw, bh) {
  const i1 = Math.floor(dr() * L.cols.length);
  const i2 = (i1 + 1 + Math.floor(dr() * (L.cols.length - 1))) % L.cols.length;
  const kinds = [K.waves, K.bubbles, K.spots, K.ticker, ...L.kinds];
  return { geo: screenGeometry(bw, bh, kinds[Math.floor(dr() * kinds.length)], dr(), new THREE.Color(L.cols[i1]), new THREE.Color(L.cols[i2])), color: L.cols[i1] };
}

// ---------- 1棟ぶんの飾り ----------
// X：streetscape.js の buildDecor から（place・faceZ・tint・halo・リスト C など）
// 戻り値：true なら、ふつうの横じま・ジグザグのネオンは付けない（画面・柱とけんかしないように）
export function dressKanraku(X) {
  const { L, sl, w, h, faceZ, place, C, cx, cz, yaw, dr, tint, halo, lights, mid } = X;
  if (!L) return false;
  const pick = (a) => a[Math.floor(dr() * a.length)];
  const color = (hex) => new THREE.Color(hex);
  const reserve = (lx0, lx1, y0, y1) => (sl.kan || (sl.kan = [])).push({ a0: mid - Math.max(lx0, lx1), a1: mid - Math.min(lx0, lx1), y0, y1 });
  const busy = (lx0, lx1, y0, y1) => !!sl.busy?.(mid - lx0, mid - lx1, y0, y1);
  const worldAt = (lx, lz) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
  };
  const top = Math.min(h - 0.8, 48);
  let used = false;
  const dark = color('#0c0e14');

  // 画面（フレームつき）。ring：まわりに電球
  const screen = (lx, y, sw, sh, z, ring) => {
    const i1 = Math.floor(dr() * L.cols.length);
    const i2 = (i1 + 1 + Math.floor(dr() * (L.cols.length - 1))) % L.cols.length; // 2色めは1色めと別の色
    const c1 = color(L.cols[i1]);
    const c2 = color(L.cols[i2]);
    place(C.solid, tint(new THREE.BoxGeometry(sw + 0.3, sh + 0.3, 0.16), dark), cx, cz, yaw, lx, y, z + 0.08);
    place(C.screen, screenGeometry(sw, sh, pick(L.kinds), dr(), c1, c2), cx, cz, yaw, lx, y, z + 0.17);
    if (ring) {
      const bc = color(pick(L.bulb));
      const step = 0.42;
      const per = 2 * (sw + sh + 0.6);
      let s = 0;
      for (let k = 0; s < per; k++, s += step) {
        let bx, by;
        const W2 = sw / 2 + 0.3, H2 = sh / 2 + 0.3;
        if (s < sw + 0.6) [bx, by] = [-W2 + s, H2];
        else if (s < sw + sh + 1.2) [bx, by] = [W2, H2 - (s - sw - 0.6)];
        else if (s < 2 * sw + sh + 1.8) [bx, by] = [W2 - (s - sw - sh - 1.2), -H2];
        else [bx, by] = [-W2, -H2 + (s - 2 * sw - sh - 1.8)];
        place(C.bulb, bulbGeometry(bc, k * 0.09), cx, cz, yaw, lx + bx, y + by, z + 0.2);
      }
    }
    const p = worldAt(lx, z + 1.5);
    lights.push({ x: p.x, z: p.z, color: c1.clone(), k: 0.9, r: Math.max(6, sw * 1.3) });
  };

  // 1) 電光掲示板のビル：正面ぜんぶが画面
  if (h > 10 && w > 4.5 && dr() < L.full) {
    const sw = w - 1.0;
    const y0 = 4.2;
    const sh = Math.min(top, 46) - y0 - 0.4;
    const z = faceZ(-sw / 2, sw / 2, y0, y0 + sh, 0.75, 0.35);
    if (z != null && sh > 8) {
      screen(0, y0 + sh / 2, sw, sh, z + 0.05, false);
      reserve(-sw / 2 - 0.3, sw / 2 + 0.3, y0 - 0.3, y0 + sh + 0.3);
      used = true;
      sl.ledFacade = true;
    }
  }
  // 2) 壁の電光掲示板（はしの縦看板の列はよけて、まん中寄りに）
  if (!used && h > 7 && w > 3.6 && dr() < L.screen) {
    const sw = Math.min(w - 2.0, 3.5 + dr() * 7); // 壁の大部分をおおう大きさ
    const sh = Math.min(top - 5.2, 3 + dr() * 5, sw * 1.2);
    if (sw > 1.4 && sh > 1.4) {
      for (let t = 0; t < 4; t++) {
        const lx = (dr() - 0.5) * Math.max(0, w - 2.6 - sw);
        const y = 5.0 + sh / 2 + dr() * Math.max(0, Math.min(top, 22) - 5.6 - sh);
        if (busy(lx - sw / 2, lx + sw / 2, y - sh / 2, y + sh / 2)) continue;
        const z = faceZ(lx - sw / 2, lx + sw / 2, y - sh / 2, y + sh / 2, 0.85, 0.25);
        if (z == null) continue;
        screen(lx, y, sw, sh, z, dr() < 0.55);
        reserve(lx - sw / 2 - 0.5, lx + sw / 2 + 0.5, y - sh / 2 - 0.5, y + sh / 2 + 0.5);
        used = true;
        break;
      }
    }
  }
  // 2b) 道へ突き出した電光掲示板（縦長・両面）。通りを歩く人に正面から見える。
  //     看板の縦の列（signboards.js）は外から見て右のはしなので、左のはしに付ける
  if (h > 9 && w > 3.2 && dr() < (L.blade || 0)) {
    const depth = 1.3 + dr() * 0.8; // 壁から突き出す長さ（＝画面の幅）
    const bh = Math.min(top - 4.6, 3.6 + dr() * 6);
    const lx = -(w / 2 - 0.75);
    const y0 = 4.4 + dr() * 0.8;
    const free = !(sl.kan || []).some((r) => mid - lx >= r.a0 - 0.5 && mid - lx <= r.a1 + 0.5 && y0 < r.y1 && y0 + bh > r.y0);
    if (bh > 3 && free && !busy(lx - 0.25, lx + 0.25, y0, y0 + bh)) {
      const z = faceZ(lx - 0.3, lx + 0.3, y0, y0 + bh, 0.75, 0.45);
      if (z != null) {
        const i1 = Math.floor(dr() * L.cols.length);
        const i2 = (i1 + 1 + Math.floor(dr() * (L.cols.length - 1))) % L.cols.length;
        const c1 = color(L.cols[i1]);
        const c2 = color(L.cols[i2]);
        const kind = pick(L.kinds);
        const seed = dr();
        const zc = z + 0.15 + depth / 2;
        const yc = y0 + bh / 2;
        place(C.solid, tint(new THREE.BoxGeometry(0.26, bh + 0.3, depth + 0.3), dark), cx, cz, yaw, lx, yc, zc);
        for (const sgn of [1, -1]) {
          const g = screenGeometry(depth, bh, kind, seed, c1, c2);
          g.rotateY((sgn * Math.PI) / 2);
          place(C.screen, g, cx, cz, yaw, lx + sgn * 0.14, yc, zc);
        }
        // 道側のふち：電球の列（上から下へ流れる）
        const bc = color(pick(L.bulb));
        let k = 0;
        for (let y = y0 + bh; y >= y0; y -= 0.4, k++) place(C.bulb, bulbGeometry(bc, k * 0.1), cx, cz, yaw, lx, y, zc + depth / 2 + 0.2);
        place(C.glow, tint(new THREE.BoxGeometry(0.3, 0.08, depth + 0.3), c1, 2.0), cx, cz, yaw, lx, y0 + bh + 0.19, zc);
        place(C.glow, tint(new THREE.BoxGeometry(0.3, 0.08, depth + 0.3), c1, 2.0), cx, cz, yaw, lx, y0 - 0.19, zc);
        reserve(lx - 0.6, lx + 0.6, y0 - 0.3, y0 + bh + 0.3);
        const p = worldAt(lx, zc + 1);
        lights.push({ x: p.x, z: p.z, color: c1.clone(), k: 0.9, r: 8 });
      }
    }
  }
  // 3) ネオンの柱：光る板を縦に何本も（みぞのある板）
  if (h > 11 && w > 5 && dr() < L.pillar) {
    const nb = 3 + Math.floor(dr() * 2);
    const bw = 0.42;
    const gap = 0.22;
    const tw = nb * bw + (nb - 1) * gap;
    const ph = Math.min(top - 4.5, 6 + dr() * 12);
    const side = dr() < 0.5 ? -1 : 1;
    const lx = side * (w / 2 - 1.3 - tw / 2);
    const y0 = 4.4;
    if (ph > 5 && !busy(lx - tw / 2, lx + tw / 2, y0, y0 + ph) && !(sl.kan || []).some((r) => mid - lx >= r.a0 - tw && mid - lx <= r.a1 + tw && y0 < r.y1 && y0 + ph > r.y0)) {
      const z = faceZ(lx - tw / 2, lx + tw / 2, y0, y0 + ph, 0.85, 0.3);
      if (z != null) {
        const c = color(pick(L.cols));
        for (let i = 0; i < nb; i++) {
          const bx = lx - tw / 2 + bw / 2 + i * (bw + gap);
          const hh = ph * (i % 2 ? 0.92 : 1);
          place(C.glow, tint(new THREE.BoxGeometry(bw, hh, 0.3), c, 1.9), cx, cz, yaw, bx, y0 + hh / 2, z + 0.15);
          for (let y = y0 + 0.35; y < y0 + hh - 0.2; y += 0.5) place(C.solid, tint(new THREE.BoxGeometry(bw + 0.02, 0.07, 0.04), c.clone().multiplyScalar(0.35)), cx, cz, yaw, bx, y, z + 0.31);
        }
        place(C.halo, halo(c, ph + 1.2, tw + 2.6, true, 0.6), cx, cz, yaw, lx, y0 + ph / 2, z - 0.02);
        reserve(lx - tw / 2 - 0.3, lx + tw / 2 + 0.3, y0, y0 + ph);
        const p = worldAt(lx, z + 1.5);
        lights.push({ x: p.x, z: p.z, color: c.clone(), k: 0.8, r: 8 });
        used = true;
      }
    }
  }
  // 4) ひし形の光る板（縦に3つ）
  if (h > 9 && w > 3.5 && dr() < L.diamond) {
    const side = dr() < 0.5 ? -1 : 1;
    const lx = side * (w / 2 - 1.5);
    const s = 0.95;
    const y0 = 5.2;
    const n = Math.min(3, Math.floor((top - y0) / 1.5));
    const ok = n >= 2 && !busy(lx - 0.8, lx + 0.8, y0 - 0.7, y0 + n * 1.5) && !(sl.kan || []).some((r) => mid - lx >= r.a0 - 1 && mid - lx <= r.a1 + 1 && y0 - 0.8 < r.y1 && y0 + n * 1.5 > r.y0);
    const z = ok ? faceZ(lx - 0.8, lx + 0.8, y0 - 0.7, y0 + n * 1.5, 0.85, 0.3) : null;
    if (z != null) {
      const c = color(pick(L.cols));
      for (let i = 0; i < n; i++) {
        const y = y0 + i * 1.5;
        const back = new THREE.BoxGeometry(s * 1.18, s * 1.18, 0.1);
        back.rotateZ(Math.PI / 4);
        place(C.solid, tint(back, dark), cx, cz, yaw, lx, y, z + 0.05);
        const gem = new THREE.BoxGeometry(s, s, 0.1);
        gem.rotateZ(Math.PI / 4);
        place(C.glow, tint(gem, c, 1.6), cx, cz, yaw, lx, y, z + 0.12);
      }
      place(C.halo, halo(c, n * 1.5 + 1, 2.6, true, 0.5), cx, cz, yaw, lx, y0 + (n - 1) * 0.75, z - 0.02);
      reserve(lx - 0.9, lx + 0.9, y0 - 0.8, y0 + n * 1.5);
    }
  }
  // 5) 電球の列（入口の上、店の看板の下）。順番に点いて流れる。看板の場所はふさがない
  if (w > 2.5 && dr() < L.marquee) {
    const y = 2.62;
    const rows = dr() < 0.35 ? 2 : 1;
    const z = faceZ(-(w / 2 - 0.4), w / 2 - 0.4, y - 0.35 * rows, y + 0.1, 0.8, 0.35);
    if (z != null && !busy(-(w / 2 - 0.4), w / 2 - 0.4, y - 0.35 * rows, y + 0.1)) {
      const bc = color(pick(L.bulb));
      for (let rr = 0; rr < rows; rr++) {
        let k = 0;
        for (let x = -(w / 2 - 0.5); x <= w / 2 - 0.5; x += 0.45, k++) place(C.bulb, bulbGeometry(bc, k * 0.11 + rr * 0.5), cx, cz, yaw, x, y - rr * 0.3, z + 0.12);
      }
    }
  }
  // 6) ちょうちんの列（路地裏）：のきの下に、赤・だいだいのちょうちん
  if (w > 2.5 && dr() < L.lantern) {
    const y = 3.4 + dr() * 0.6;
    const z = faceZ(-(w / 2 - 0.4), w / 2 - 0.4, y - 0.4, y + 0.2, 0.7, 0.4);
    if (z != null) {
      place(C.solid, tint(new THREE.BoxGeometry(w - 0.6, 0.03, 0.03), dark), cx, cz, yaw, 0, y + 0.32, z + 0.5);
      const LC = ['#ff3a22', '#ff6a1a', '#ffb030', '#ff3a22'];
      for (let x = -(w / 2 - 0.7); x <= w / 2 - 0.7; x += 0.75 + dr() * 0.2) {
        const c = color(pick(LC));
        place(C.glow, tint(new THREE.CylinderGeometry(0.2, 0.2, 0.46, 8), c, 1.25), cx, cz, yaw, x, y, z + 0.5);
        place(C.solid, tint(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 8), dark), cx, cz, yaw, x, y + 0.25, z + 0.5);
        place(C.solid, tint(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 8), dark), cx, cz, yaw, x, y - 0.25, z + 0.5);
      }
      const p = worldAt(0, z + 1.2);
      lights.push({ x: p.x, z: p.z, color: color('#ff6a2a'), k: 0.7, r: 6 });
    }
  }
  // 7) 足もとの光：壁ぎわの地面に光の線（道のふちが光って見える）
  if (w > 2 && dr() < L.kick) {
    const z = faceZ(-(w / 2 - 0.2), w / 2 - 0.2, 0.2, 1.4, 0.6, 0.5);
    if (z != null) {
      const c = color(pick(L.cols));
      place(C.glow, tint(new THREE.BoxGeometry(w - 0.3, 0.08, 0.16), c, 1.7), cx, cz, yaw, 0, 0.06, z + 0.35);
      place(C.halo, halo(c, w, 1.4, false, 0.5), cx, cz, yaw, 0, 0.55, z + 0.02);
    }
  }
  return used;
}
