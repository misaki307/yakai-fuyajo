// =============================================================
//  水中の粒子
//  - キラキラ：ネオンを受けて瞬く粒（強く光る瞬間だけブルームがかかる）
//  - 泡：下から上へゆっくり上る
//  どちらも「見ている人のまわりの四角」の中でくり返すので、街がどれだけ広くても数は同じ。
//  キラキラの色は、いまいるエリアのネオン色に少しずつ変わる。
// =============================================================
import * as THREE from 'three';
import { AREAS } from '../data/areas.js';
import { rng } from './textures.js';

const BOX = 64; // 粒をくり返す四角の一辺

export function buildWater(scene, { mobile = false } = {}) {
  const r = rng(42);
  const time = { value: 0 };
  const camU = { value: new THREE.Vector3() };
  const areaCols = [0, 1, 2].map((k) => new THREE.Color(AREAS[0].colors[k]));

  // ---------- キラキラ ----------
  const N = mobile ? 900 : 2200;
  const pos = new Float32Array(N * 3);
  const ci = new Float32Array(N); // 0〜2 = エリアの色、3 = 白
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos.set([r() * BOX, 0.3 + r() * 16, r() * BOX], i * 3);
    ci[i] = r() < 0.3 ? 3 : Math.floor(r() * 3);
    seed[i] = r() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('ci', new THREE.BufferAttribute(ci, 1));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const sparkleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uScale: { value: 1 }, uCam: camU, uCols: { value: areaCols } },
    vertexShader: /* glsl */ `
      attribute float ci; attribute float seed;
      uniform float uTime; uniform float uScale; uniform vec3 uCam; uniform vec3 uCols[3];
      varying vec3 vColor; varying float vTw; varying float vFade;
      void main(){
        vec3 p = position;
        // 見ている人のまわりの四角に折りたたむ
        p.xz = uCam.xz + mod(p.xz - uCam.xz + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
        vec3 color = ci > 2.5 ? vec3(0.81, 0.91, 1.0) : (ci > 1.5 ? uCols[2] : (ci > 0.5 ? uCols[1] : uCols[0]));
        p.x += sin(uTime*0.2 + seed) * 0.6;
        p.y += sin(uTime*0.15 + seed*1.7) * 0.8;
        p.z += cos(uTime*0.17 + seed*0.3) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        float tw = pow(0.5 + 0.5*sin(uTime*(1.2 + fract(seed)*2.5) + seed*6.0), 10.0);
        vTw = tw; vColor = color;
        vFade = 1.0 - smoothstep(10.0, 30.0, -mv.z); // 遠くの粒は消す（霧と同じ感覚）
        gl_PointSize = (1.2 + tw*7.0) * uScale * (14.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor; varying float vTw; varying float vFade;
      void main(){
        vec2 d = abs(gl_PointCoord - 0.5) * 2.0;
        if (vFade <= 0.0) discard;
        // まん中の光＋強く光る瞬間だけ、十字の光の線（キラッ）
        float core = 1.0 - smoothstep(0.08, 0.32 + 0.2 * (1.0 - vTw), length(d));
        float flare = (exp(-d.x * 14.0) * (1.0 - d.y) + exp(-d.y * 14.0) * (1.0 - d.x)) * vTw;
        float a = max(core, flare);
        if (a <= 0.01) discard;
        gl_FragColor = vec4(vColor * (0.35 + vTw*3.5) * a * vFade, 1.0);
      }
    `,
  });
  const sparkles = new THREE.Points(g, sparkleMat);
  sparkles.frustumCulled = false;
  scene.add(sparkles);

  // ---------- 光のつぶ（ボケ） ----------
  //  水の中を、ぼんやりした丸い光がゆっくりただよい、ふわっと明るくなっては消える（ときどきキラッと光る）
  //  目の前の粒ほど大きくぼやけ、ふちが少し明るい丸に。上のほう（水面に近いほう）に多い
  const KB = 20; // 立方体の一辺
  const NK = mobile ? 90 : 240;
  const kpos = new Float32Array(NK * 3);
  const kinfo = new Float32Array(NK * 2);
  for (let i = 0; i < NK; i++) {
    kpos.set([r() * KB, Math.pow(r(), 0.6) * KB, r() * KB], i * 3);
    kinfo.set([r() * 100, r()], i * 2); // ゆれの種・色（白〜エリアの色）
  }
  const kg = new THREE.BufferGeometry();
  kg.setAttribute('position', new THREE.BufferAttribute(kpos, 3));
  kg.setAttribute('info', new THREE.BufferAttribute(kinfo, 2));
  const bokehMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uCam: camU, uVH: { value: 800 }, uCols: { value: areaCols } },
    vertexShader: /* glsl */ `
      attribute vec2 info;
      uniform float uTime; uniform vec3 uCam; uniform float uVH; uniform vec3 uCols[3];
      varying float vA; varying vec3 vC; varying float vBlur; varying float vFlash;
      void main(){
        float sd = info.x;
        vec3 p = position;
        p.x += sin(uTime * 0.11 + sd) * 1.2 + uTime * 0.05;
        p.y += sin(uTime * 0.09 + sd * 1.7) * 0.9 + uTime * 0.035; // ゆっくり上へ
        p.z += cos(uTime * 0.13 + sd * 0.6) * 1.2;
        vec3 c0 = uCam - vec3(${(KB / 2).toFixed(1)}, 4.0, ${(KB / 2).toFixed(1)});
        p = c0 + mod(p - c0, ${KB.toFixed(1)});
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float z = -mv.z;
        // ふわっと明るくなって、消える（ゆっくり）＋ときどきキラッ
        float life = pow(max(0.0, sin(uTime * (0.25 + fract(sd * 0.71) * 0.35) + sd * 3.0)), 2.0);
        float flash = pow(max(0.0, sin(uTime * (1.3 + fract(sd * 0.37) * 1.5) + sd * 9.0)), 40.0);
        vFlash = flash;
        vBlur = 1.0 - smoothstep(2.0, 9.0, z); // 近いほどぼやける
        float px = projectionMatrix[1][1] * uVH * 0.5 / max(z, 0.3);
        gl_PointSize = clamp(px * mix(0.06, 0.3, vBlur) * (1.0 + flash * 0.6), 2.5, 110.0);
        vA = (life * 0.8 + flash) * smoothstep(0.6, 1.6, z) * (1.0 - smoothstep(9.0, ${(KB * 0.55).toFixed(1)}, z));
        vA /= 1.0 + vBlur * 1.6; // 大きくぼやけた粒は、うすく
        vC = mix(vec3(0.88, 0.98, 1.0), info.y < 0.33 ? uCols[0] : (info.y < 0.66 ? uCols[1] : uCols[2]), 0.3 * step(0.55, info.y));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA; varying vec3 vC; varying float vBlur; varying float vFlash;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0 || vA <= 0.003) discard;
        // ぼやけた粒：ふちが少し明るい丸　ピントの合った粒：まん中が明るい点
        float disc = (1.0 - smoothstep(0.78, 1.0, d)) * (0.55 + 0.45 * smoothstep(0.45, 0.92, d));
        float dot_ = exp(-d * d * 7.0);
        float a = mix(dot_, disc, vBlur);
        gl_FragColor = vec4(vC * a * vA * (1.15 + vFlash * 2.2), 1.0);
      }
    `,
  });
  const bokeh = new THREE.Points(kg, bokehMat);
  bokeh.frustumCulled = false;
  bokeh.renderOrder = 4;
  scene.add(bokeh);

  // ---------- マリンスノー（水の中にただよう、白いちり） ----------
  //  カメラのまわりの立方体の中でくり返す。ゆっくり沈みながら、水にゆられる
  //  すぐ目の前の粒は大きくぼやけ（ピントが合わない）、遠くは水にとけて消える
  const SB = 26; // 立方体の一辺
  const NS = mobile ? 700 : 1800;
  const spos = new Float32Array(NS * 3);
  const sinfo = new Float32Array(NS * 2);
  for (let i = 0; i < NS; i++) {
    spos.set([r() * SB, r() * SB, r() * SB], i * 3);
    sinfo.set([0.004 + r() * r() * 0.016, r() * 100], i * 2); // 大きさ（m）・ゆれの種
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  sg.setAttribute('info', new THREE.BufferAttribute(sinfo, 2));
  const vh = { value: 800 };
  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uCam: camU, uVH: vh, uTint: { value: new THREE.Color('#bfeff0') } },
    vertexShader: /* glsl */ `
      attribute vec2 info;
      uniform float uTime; uniform vec3 uCam; uniform float uVH;
      varying float vA; varying float vSoft;
      void main(){
        float sd = info.y;
        vec3 p = position;
        p.y -= uTime * (0.05 + fract(sd * 0.37) * 0.1); // ゆっくり沈む
        p.x += sin(uTime * 0.23 + sd) * 0.5 + uTime * 0.04; // 水の流れ
        p.z += cos(uTime * 0.19 + sd * 1.3) * 0.5;
        p = uCam + mod(p - uCam + ${(SB / 2).toFixed(1)}, ${SB.toFixed(1)}) - ${(SB / 2).toFixed(1)};
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float z = -mv.z;
        float px = projectionMatrix[1][1] * uVH * 0.5 * info.x / max(z, 0.05);
        // 目の前（1.2m より近い）はピントが合わず、大きくうすく
        float blur = 1.0 - smoothstep(0.25, 1.2, z);
        float size = max(px * 2.2, 1.6) + blur * 14.0;
        vSoft = blur;
        vA = (1.0 - smoothstep(6.0, ${(SB / 2).toFixed(1)}, z)) * smoothstep(0.08, 0.3, z) * (0.55 + 0.45 * min(px, 1.0));
        vA /= 1.0 + blur * 10.0;
        gl_PointSize = size;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      varying float vA; varying float vSoft;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = vSoft > 0.2 ? (1.0 - smoothstep(0.55, 1.0, d)) * (0.6 + 0.4 * smoothstep(0.6, 0.95, d)) : 1.0 - smoothstep(0.2, 1.0, d);
        if (a <= 0.0 || vA <= 0.0) discard;
        gl_FragColor = vec4(uTint * a * vA * 0.32, 1.0);
      }
    `,
  });
  const snow = new THREE.Points(sg, snowMat);
  snow.frustumCulled = false;
  snow.renderOrder = 3;
  scene.add(snow);

  // ---------- 泡 ----------
  const NB = mobile ? 120 : 260;
  const bpos = new Float32Array(NB * 3);
  const bspeed = [];
  for (let i = 0; i < NB; i++) {
    bpos.set([r() * BOX, r() * 18, r() * BOX], i * 3);
    bspeed.push(0.4 + r() * 0.9);
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
  const bubbles = new THREE.Points(
    bg,
    new THREE.PointsMaterial({ color: '#bfe6ff', size: 0.12, transparent: true, opacity: 0.65, depthWrite: false }),
  );
  bubbles.frustumCulled = false;
  scene.add(bubbles);

  // ---------- 自分の息の泡（泳ぐと、ひとかきごとに口もとから出る） ----------
  const NP = 60;
  const ppos = new Float32Array(NP * 3).fill(-9999);
  const plife = new Float32Array(NP);
  const pvel = new Float32Array(NP * 3);
  let pNext = 0;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
  const breath = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#dff4ff', size: 0.035, transparent: true, opacity: 0.8, depthWrite: false }));
  breath.frustumCulled = false;
  scene.add(breath);

  return {
    // 泡を n 個、pos のまわりに出す
    breathe(pos, n = 4) {
      for (let k = 0; k < n; k++) {
        const i = pNext++ % NP;
        ppos[i * 3] = pos.x + (r() - 0.5) * 0.12;
        ppos[i * 3 + 1] = pos.y + (r() - 0.5) * 0.08;
        ppos[i * 3 + 2] = pos.z + (r() - 0.5) * 0.12;
        pvel[i * 3] = (r() - 0.5) * 0.15;
        pvel[i * 3 + 1] = 0.35 + r() * 0.35;
        pvel[i * 3 + 2] = (r() - 0.5) * 0.15;
        plife[i] = 2.5 + r() * 1.5;
      }
    },
    // シーンを描く絵の高さ（px）。マリンスノーの粒の大きさに使う
    setViewport(h) {
      vh.value = h;
      bokehMat.uniforms.uVH.value = h;
    },
    setPixelScale(s) {
      sparkleMat.uniforms.uScale.value = s;
    },
    // いまいるエリアの色へ少しずつ寄せる
    setArea(area, dt) {
      const k = 1 - Math.exp(-dt * 1.2);
      areaCols.forEach((c, i) => c.lerp(tmpC.set(area.colors[i % area.colors.length]), k));
    },
    update(t, dt, camPos) {
      time.value = t;
      // 息の泡：ゆらゆら上って、しばらくすると消える
      for (let i = 0; i < NP; i++) {
        if (plife[i] <= 0) continue;
        plife[i] -= dt;
        ppos[i * 3] += (pvel[i * 3] + Math.sin(t * 6 + i) * 0.08) * dt;
        ppos[i * 3 + 1] += pvel[i * 3 + 1] * dt;
        ppos[i * 3 + 2] += (pvel[i * 3 + 2] + Math.cos(t * 5 + i) * 0.08) * dt;
        pvel[i * 3 + 1] = Math.min(1.2, pvel[i * 3 + 1] + dt * 0.3);
        if (plife[i] <= 0) ppos[i * 3 + 1] = -9999;
      }
      pg.attributes.position.needsUpdate = true;
      if (camPos) camU.value.copy(camPos);
      const cx = camU.value.x;
      const cz = camU.value.z;
      const a = bg.attributes.position;
      for (let i = 0; i < NB; i++) {
        let y = a.getY(i) + bspeed[i] * dt;
        if (y > 18) y = 0;
        a.setY(i, y);
        // 見ている人のまわりの四角からはみ出した泡は反対側へ
        let x = a.getX(i) + Math.sin(t * 2 + i) * 0.004;
        let z = a.getZ(i);
        while (x < cx - BOX / 2) x += BOX;
        while (x > cx + BOX / 2) x -= BOX;
        while (z < cz - BOX / 2) z += BOX;
        while (z > cz + BOX / 2) z -= BOX;
        a.setX(i, x);
        a.setZ(i, z);
      }
      a.needsUpdate = true;
    },
  };
}

const tmpC = new THREE.Color();

// エリアごとの霧の色（深夜→明け方で変化）
// waterBase：土台の水の色（生活圏ごとの雰囲気 moods.js。無ければ夜の海の青緑）
export function fogColorFor(areaId, dawn, waterBase = null) {
  const area = AREAS.find((a) => a.id === areaId) || AREAS[0];
  // エリアごとに霧の色を変える（黄色や白のような明るい色は、濁らないよう控えめに）
  // 夜でも真っ暗にしない：青緑の水の色を土台に、エリアの色をほんの少しだけ混ぜる
  // （色は画面で見たままの値＝sRGB で混ぜる。three.js の lerp は暗い色ほど相手の色に強く寄ってしまうため）
  const S = THREE.SRGBColorSpace;
  const c = new THREE.Color(area.colors[0]).getRGB({}, S);
  const base = (waterBase || new THREE.Color('#16767c')).getRGB({}, S); // 澄んだ夜の海の青緑（遠くの景色は青緑の霧にとける）
  const morning = new THREE.Color('#3a7a90').getRGB({}, S);
  const lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  const k = 0.12 * (1 - lum * 0.65);
  const mix = (ch) => {
    const n = base[ch] + (c[ch] - base[ch]) * k;
    return n + (morning[ch] - n) * dawn;
  };
  return tmpC.setRGB(mix('r'), mix('g'), mix('b'), S).clone();
}
