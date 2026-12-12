// =============================================================
//  道中のできごと：泳いでいると、ときどき目の前で何かが起きる（ただ泳ぐだけで終わらないように）
//  ・魚の川：イワシの大群が、うしろから追いこしていく／前からまっすぐ向かってきて、自分のところで割れる
//  ・頭上の影：マンタ・ジンベエザメが、すぐ上をすべっていく（sealife.js の大きな生き物を1ぴき借りる）
//  ・泡の噴き出し：足もとの割れ目から、大きな泡がいっせいに噴き出す。砂けむりも上がる
//  ・夜光虫：光るプランクトンの雲。泳いだところだけ、青く光って尾を引く
//  ・クラゲの群れ：1種類のクラゲの群れが、通りをゆっくり流れてくる（jellyfish.js の予備）
//  探検中（外・ふつうの泳ぎ）に、泳いだ時間がたまると1つ起きる。同じものは続けて起きない。
//  起きたときは、画面に短い一文（生き物はしゃべらないので、ナレーションの文）と、音
//  ためすとき：YAKAI.encounter('school' | 'flyover' | 'vent' | 'plankton' | 'jelly')
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';

const FIRST = 14; // 潜ってから最初のできごとまで（泳いでいる秒）
const GAP = [28, 42]; // できごとの間（泳いでいる秒）
const KINDS = ['school', 'flyover', 'vent', 'plankton', 'jelly'];

const rand = (a, b) => a + Math.random() * (b - a);
const open = (x, z, r) => TOWN.heightAt(x, z) <= 0 && TOWN.distAt(x, z) > r;

// =============================================================
//  魚の川
// =============================================================
function fishGeometry() {
  // 前が +z、長さ 1。体の横（左右の面）が光を返す
  const P = { n: [0, 0, 0.5], t: [0, 0.12, 0.05], b: [0, -0.1, 0.05], l: [-0.05, 0, 0.05], r: [0.05, 0, 0.05], k: [0, 0, -0.28], tt: [0, 0.14, -0.5], tb: [0, -0.14, -0.5] };
  const tris = [['n', 't', 'l'], ['n', 'l', 'b'], ['n', 'b', 'r'], ['n', 'r', 't'], ['t', 'k', 'l'], ['l', 'k', 'b'], ['b', 'k', 'r'], ['r', 'k', 't'], ['k', 'tt', 'tb']];
  const pos = [];
  for (const t of tris) for (const k of t) pos.push(...P[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function buildSchool(scene, mobile, time) {
  const N = mobile ? 170 : 420;
  const g = fishGeometry();
  const ph = new Float32Array(N);
  for (let i = 0; i < N; i++) ph[i] = Math.random();
  g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying float vPh;
      void main(){
        vec3 p = position;
        float tail = smoothstep(0.35, -0.5, p.z);
        p.x += sin(uTime * (9.0 + aPhase * 4.0) + aPhase * 6.283 - p.z * 5.0) * 0.1 * tail;
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vPh = aPhase;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying float vPh;
      void main(){
        vec3 n = normalize(vN);
        // 銀色：上は暗い青、横腹は明るい銀。体をひるがえした瞬間に、上からの光をきらっと返す
        float up = n.y * 0.5 + 0.5;
        vec3 c = mix(vec3(0.55, 0.7, 0.8), vec3(0.12, 0.22, 0.32), smoothstep(0.55, 0.95, up));
        vec3 rf = reflect(-normalize(vV), n);
        float glint = pow(max(rf.y, 0.0), 10.0) * (0.6 + 0.4 * sin(uTime * 3.0 + vPh * 40.0));
        c += vec3(0.8, 0.95, 1.0) * glint * 1.8;
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(g, mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  // 1ぴきごと：川の中の位置（0 = 先頭、1 = しんがり）・川の太さの中の場所（角度・半径）・大きさ
  const fish = [];
  for (let i = 0; i < N; i++) fish.push({ u: Math.pow(i / N, 0.9) + Math.random() * 0.02, a: Math.random() * Math.PI * 2, rr: Math.sqrt(Math.random()), s: rand(0.2, 0.3), w: rand(0.6, 1.4) });
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const S = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const pc = new THREE.Vector3();
  let run = null;
  // 川の道すじ（ゆるい曲線）
  const at = (s, out) => {
    const k = 1 - s;
    return out.set(0, 0, 0).addScaledVector(p0, k * k).addScaledVector(pc, 2 * k * s).addScaledVector(p1, s * s);
  };
  return {
    get busy() {
      return !!run;
    },
    // me：ダイバーの場所、fwd：見ている向き（水平）。うまく置けたら、ナレーションの文を返す
    start(me, fwd) {
      const side = tmp.set(fwd.z, 0, -fwd.x);
      const head = Math.random() < 0.5; // 前から向かってくる
      for (const sg of [1, -1]) {
        if (head) {
          p0.copy(me).addScaledVector(fwd, 50).addScaledVector(side, sg * 1.5).setY(me.y + 2.5);
          p1.copy(me).addScaledVector(fwd, -30).addScaledVector(side, sg * -1).setY(me.y + 0.3);
          pc.copy(me).addScaledVector(fwd, 10).addScaledVector(side, sg * 0.5).setY(me.y + 0.6);
        } else {
          p0.copy(me).addScaledVector(fwd, -30).addScaledVector(side, sg * 3.5).setY(me.y + 1.6);
          p1.copy(me).addScaledVector(fwd, 55).addScaledVector(side, sg * -2).setY(me.y + 1.2);
          pc.copy(me).addScaledVector(fwd, 8).addScaledVector(side, sg * 2.6).setY(me.y - 0.4);
        }
        // 道すじが建物にめりこむなら、反対がわでためす
        let bad = 0;
        for (let k = 0; k <= 16; k++) {
          at(k / 16, P);
          if (!open(P.x, P.z, 3)) bad++; // 道ぞいのビル（見た目の壁）にもめりこまないよう、建物から 3m はなす
        }
        if (bad <= 1) {
          let len = 0;
          at(0, S);
          for (let k = 1; k <= 24; k++) {
            at(k / 24, P);
            len += P.distanceTo(S);
            S.copy(P);
          }
          run = { t: 0, len, speed: 8.5, body: 34, head };
          mesh.visible = true;
          return head ? '前から、イワシの大群がまっすぐ向かってくる' : 'うしろから、イワシの大群が川のように追いこしていく';
        }
      }
      return null;
    },
    update(dt, t, me) {
      if (!run) return;
      run.t += dt;
      const front = run.t * run.speed; // 先頭が道すじを何m進んだか
      let alive = false;
      fish.forEach((f, i) => {
        const d = front - f.u * run.body;
        if (d < 0 || d > run.len) {
          m4.makeScale(0, 0, 0);
          mesh.setMatrixAt(i, m4);
          if (d < 0) alive = true;
          return;
        }
        alive = true;
        const s = d / run.len;
        at(s, P);
        at(Math.min(1, s + 0.01), T).sub(P).normalize();
        // 川の太さ：まん中が太く、先頭としんがりは細い。ゆっくりねじれる
        const fat = 2.4 * Math.sin(Math.min(1, f.u * 1.15) * Math.PI) + 0.5;
        const a = f.a + t * 0.6 + s * 4;
        const side = tmp.set(T.z, 0, -T.x).normalize();
        P.addScaledVector(side, Math.cos(a) * f.rr * fat).setY(P.y + Math.sin(a) * f.rr * fat * 0.6 + Math.sin(t * 2 + f.u * 20) * 0.15);
        // 自分のまわりは、ぐっと割れてよける
        S.copy(P).sub(me);
        const dd = S.length();
        if (dd < 3) P.addScaledVector(S.normalize(), (3 - dd) * 1.1);
        q.setFromUnitVectors(zAxis, T);
        m4.compose(P, q, S.setScalar(f.s * f.w * 0.9 + 0.1));
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (!alive) {
        run = null;
        mesh.visible = false;
      }
    },
  };
}

// =============================================================
//  泡の噴き出し
// =============================================================
function buildVent(scene, mobile, time) {
  const N = mobile ? 220 : 520;
  const NS = mobile ? 60 : 140; // 砂けむり
  const pos = new Float32Array((N + NS) * 3).fill(-9999);
  const info = new Float32Array((N + NS) * 2); // 大きさ（m）・種類（0 泡 / 1〜2 砂：1 + 濃さ）
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('info', new THREE.BufferAttribute(info, 2).setUsage(THREE.DynamicDrawUsage));
  const vh = { value: 800 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time, uVH: vh },
    vertexShader: /* glsl */ `
      attribute vec2 info; uniform float uVH;
      varying float vKind; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float z = max(-mv.z, 0.1);
        vKind = info.y;
        vA = 1.0 - smoothstep(25.0, 45.0, z);
        gl_PointSize = clamp(projectionMatrix[1][1] * uVH * 0.5 * abs(info.x) / z, 1.5, 160.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vKind; varying float vA;
      void main(){
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        if (d > 1.0) discard;
        if (vKind > 0.5) {
          // 砂けむり：ぼんやりした茶色
          gl_FragColor = vec4(vec3(0.42, 0.4, 0.32), (1.0 - d) * (1.0 - d) * 0.22 * (vKind - 1.0) * vA);
          return;
        }
        // 泡：ふちが光る輪と、左上の小さなハイライト
        float ring = smoothstep(0.7, 0.95, d) * (1.0 - smoothstep(0.95, 1.0, d));
        float hi = 1.0 - smoothstep(0.0, 0.22, length(p - vec2(-0.18, 0.2)));
        vec3 c = vec3(0.75, 0.95, 1.0);
        gl_FragColor = vec4(c * (1.0 + hi * 1.5), (ring * 0.8 + hi * 0.9 + 0.06) * vA);
      }
    `,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.visible = false;
  pts.renderOrder = 4;
  scene.add(pts);
  // 割れ目のうっすらした光
  const glowMat = new THREE.MeshBasicMaterial({ color: '#7fe8ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 64, 64);
    glowMat.map = new THREE.CanvasTexture(c);
  }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.scale.setScalar(5);
  glow.visible = false;
  scene.add(glow);
  const vel = new Float32Array((N + NS) * 3);
  const life = new Float32Array(N + NS);
  let next = 0;
  let run = null;
  return {
    setViewport(h) {
      vh.value = h;
    },
    get busy() {
      return !!run;
    },
    start(me, fwd) {
      for (const d of [11, 8, 14, 6]) {
        const x = me.x + fwd.x * d;
        const z = me.z + fwd.z * d;
        if (!open(x, z, 2)) continue;
        const y = TOWN.seabedY(x, z);
        run = { t: 0, x, y, z, emit: 0 };
        glow.position.set(x, y + 0.05, z);
        glow.visible = pts.visible = true;
        // 砂けむり：いっぺんに
        for (let k = 0; k < NS; k++) {
          const i = N + k;
          const a = Math.random() * Math.PI * 2;
          const sp = rand(0.8, 3);
          pos.set([x + Math.cos(a) * 0.3, y + 0.2, z + Math.sin(a) * 0.3], i * 3);
          vel.set([Math.cos(a) * sp, rand(0.3, 1.6), Math.sin(a) * sp], i * 3);
          life[i] = rand(3, 5.5);
          info[i * 2] = rand(0.8, 2);
          info[i * 2 + 1] = 2; // 砂は 1 + 濃さ（泡は 0）
        }
        return '足もとの割れ目から、泡がいっせいに噴き出した';
      }
      return null;
    },
    update(dt, t) {
      if (!run) return;
      run.t += dt;
      // 泡を出す：はじめの 1.5 秒がいちばん強く、9 秒かけて弱まる
      const rate = run.t < 9 ? (run.t < 1.5 ? 220 : 90 * (1 - (run.t - 1.5) / 7.5) + 12) * (mobile ? 0.45 : 1) : 0;
      run.emit += rate * dt;
      while (run.emit >= 1) {
        run.emit -= 1;
        const i = next++ % N;
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * 0.5;
        pos.set([run.x + Math.cos(a) * rr, run.y + 0.1, run.z + Math.sin(a) * rr], i * 3);
        vel.set([Math.cos(a) * rand(0, 0.5), rand(1.5, 3.2), Math.sin(a) * rand(0, 0.5)], i * 3);
        life[i] = rand(5, 8);
        info[i * 2] = Math.random() < 0.15 ? rand(0.18, 0.38) : rand(0.04, 0.14);
        info[i * 2 + 1] = 0;
      }
      let any = false;
      for (let i = 0; i < N + NS; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        any = true;
        const sand = i >= N;
        if (sand) {
          vel[i * 3] *= 1 - dt * 1.2;
          vel[i * 3 + 2] *= 1 - dt * 1.2;
          vel[i * 3 + 1] = vel[i * 3 + 1] * (1 - dt * 1.5) - dt * 0.05;
          info[i * 2 + 1] = 1 + Math.max(0.01, Math.min(1, life[i] / 2)); // 薄れていく
          info[i * 2] += dt * 0.5;
        } else {
          // 大きい泡ほど速く上る。ゆらゆら左右にゆれる
          const big = info[i * 2];
          vel[i * 3 + 1] = Math.min(4.5, vel[i * 3 + 1] + dt * (0.6 + big * 3));
          pos[i * 3] += Math.sin(t * 7 + i) * 0.35 * dt * (1 + big * 4);
          pos[i * 3 + 2] += Math.cos(t * 6 + i * 1.7) * 0.35 * dt * (1 + big * 4);
          info[i * 2] = big * (1 + dt * 0.04); // 上るほど少しふくらむ
        }
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (life[i] <= 0) pos[i * 3 + 1] = -9999;
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.info.needsUpdate = true;
      glowMat.opacity = Math.max(0, Math.min(0.5, run.t * 2) * (1 - run.t / 11)) * (0.8 + 0.2 * Math.sin(t * 13));
      if (!any && run.t > 2) {
        run = null;
        glow.visible = pts.visible = false;
      }
    },
  };
}

// =============================================================
//  夜光虫：泳いだところだけ青く光る
// =============================================================
function buildPlankton(scene, mobile, time) {
  const N = mobile ? 1600 : 4200;
  const R = 15; // 雲の半径
  const base = new Float32Array(N * 3);
  const pos = new Float32Array(N * 3);
  const glowA = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aGlow', new THREE.BufferAttribute(glowA, 1).setUsage(THREE.DynamicDrawUsage));
  const fade = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uFade: fade },
    vertexShader: /* glsl */ `
      attribute float aGlow; uniform float uTime; uniform float uFade;
      varying float vG; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float z = max(-mv.z, 0.1);
        float tw = 0.5 + 0.5 * sin(uTime * 1.7 + position.x * 3.1 + position.z * 2.3);
        vG = aGlow;
        vA = uFade * (1.0 - smoothstep(14.0, 26.0, z)) * (0.03 + tw * tw * 0.05 + aGlow * 3.2);
        gl_PointSize = (1.2 + aGlow * 4.0) * clamp(12.0 / z, 0.6, 3.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vG; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        vec3 c = mix(vec3(0.2, 0.45, 1.0), vec3(0.15, 0.85, 1.0), vG);
        gl_FragColor = vec4(c * vA * (1.0 - d * d), 1.0);
      }
    `,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.visible = false;
  pts.renderOrder = 4;
  scene.add(pts);
  let run = null;
  const last = new THREE.Vector3();
  return {
    get busy() {
      return !!run;
    },
    start(me, fwd) {
      // 雲のまん中は、少し前。自分もはじめから雲の中
      const cx = me.x + fwd.x * 6;
      const cz = me.z + fwd.z * 6;
      for (let i = 0; i < N; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * R;
        base[i * 3] = cx + Math.cos(a) * d;
        base[i * 3 + 1] = me.y + rand(-2.5, 4.5);
        base[i * 3 + 2] = cz + Math.sin(a) * d;
        glowA[i] = 0;
      }
      run = { t: 0, cx, cz, out: 0 };
      last.copy(me);
      pts.visible = true;
      return '夜光虫の群れに入った。泳ぐと、まわりが青く光る';
    },
    update(dt, t, me, extra) {
      if (!run) return;
      run.t += dt;
      // 雲から出たら（または 70 秒たったら）消えていく
      const away = Math.hypot(me.x - run.cx, me.z - run.cz) > R + 12 || run.t > 70;
      run.out = away ? run.out + dt : 0;
      fade.value = Math.min(1, run.t / 2) * Math.max(0, 1 - run.out / 3);
      const sp = me.distanceTo(last) / Math.max(dt, 1e-3);
      last.copy(me);
      const hit = 1.3 + Math.min(1.6, sp * 0.35); // 速く泳ぐほど、広く光る
      const decay = Math.exp(-dt * 0.7);
      for (let i = 0; i < N; i++) {
        const k = i * 3;
        const x = base[k] + Math.sin(t * 0.3 + i) * 0.25;
        const y = base[k + 1] + Math.sin(t * 0.21 + i * 1.3) * 0.2;
        const z = base[k + 2] + Math.cos(t * 0.27 + i * 0.7) * 0.25;
        pos[k] = x;
        pos[k + 1] = y;
        pos[k + 2] = z;
        let gl = glowA[i] * decay;
        if (sp > 0.4) {
          const dx = x - me.x;
          const dy = y - me.y;
          const dz = z - me.z;
          if (dx * dx + dy * dy + dz * dz < hit * hit) gl = 1;
        }
        // エサ・生き物も光らせる（extra：[{x,y,z}]）
        if (extra) for (const e of extra) if (Math.abs(x - e.x) < 1 && Math.abs(y - e.y) < 1 && Math.abs(z - e.z) < 1) gl = Math.max(gl, 0.8);
        glowA[i] = gl;
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.aGlow.needsUpdate = true;
      if (run.out > 3) {
        run = null;
        pts.visible = false;
      }
    },
  };
}

// =============================================================
//  まとめ役
// =============================================================
export function buildEncounters(scene, { mobile = false, sealife, jellyfish, hud, ambience } = {}) {
  const time = { value: 0 };
  const school = buildSchool(scene, mobile, time);
  const vent = buildVent(scene, mobile, time);
  const plankton = buildPlankton(scene, mobile, time);
  let wait = FIRST;
  let bag = [];
  let lastKind = null;
  let current = null; // いま起きているできごと（{ kind, t }）
  const fwd = new THREE.Vector3();
  const me = new THREE.Vector3();

  function pickKind() {
    if (!bag.length) {
      bag = KINDS.slice().sort(() => Math.random() - 0.5);
      if (bag[bag.length - 1] === lastKind) bag.unshift(bag.pop()); // 続けて同じにしない
    }
    return bag.pop();
  }

  // 起こす。うまく起きたら true
  function trigger(kind, diver, camDir) {
    me.copy(diver);
    fwd.set(camDir.x, 0, camDir.z);
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    let text = null;
    if (kind === 'school' && !school.busy) text = school.start(me, fwd);
    else if (kind === 'vent' && !vent.busy) text = vent.start(me, fwd);
    else if (kind === 'plankton' && !plankton.busy) text = plankton.start(me, fwd);
    else if (kind === 'jelly') {
      const c = me.clone().addScaledVector(fwd, 16).setY(me.y + 2.5);
      if (open(c.x, c.z, 2) && jellyfish?.bloom?.(c, me, 45)) text = 'クラゲの群れが、通りをゆっくり流れてくる';
    } else if (kind === 'flyover' && sealife?.flyover) {
      const manta = Math.random() < 0.6;
      // 自分の近く（前後 25m）で建物の上を通らない線を、左右にずらして探す（道のまん中の上をすべらせる）
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
      let best = 0;
      let bestTop = Infinity;
      for (const o of [0, 3, -3, 6, -6, 9, -9, 12, -12]) {
        let top = 0;
        for (let k = -25; k <= 25; k += 2.5) {
          const x = me.x + fwd.x * k + side.x * o;
          const z = me.z + fwd.z * k + side.z * o;
          top = Math.max(top, TOWN.heightAt(x, z));
        }
        if (top < bestTop - 0.5) {
          bestTop = top;
          best = o;
        }
        if (top <= 0) break;
      }
      const from = me.clone().addScaledVector(fwd, -35).addScaledVector(side, best).setY(me.y + 6);
      const to = me.clone().addScaledVector(fwd, 60).addScaledVector(side, best).setY(me.y + 8);
      if (sealife.flyover(manta ? 'manta' : 'whale_shark', from, to, manta ? 5.5 : 4, me)) text = manta ? '頭の上を、大きなマンタがすべっていく' : 'ジンベエザメの大きな影が、すぐ上を通りすぎていく';
    }
    if (!text) return false;
    lastKind = kind;
    current = { kind, t: 0 };
    hud?.scene?.(text);
    ambience?.fx?.(kind);
    return true;
  }

  return {
    trigger(kind, diver, camDir) {
      return trigger(kind, diver, camDir);
    },
    setViewport(h) {
      vent.setViewport(h);
    },
    // active：外で、ふつうに探検しているとき。swimming：泳いでいるか
    update(dt, t, { diver, camDir, active, swimming, extra }) {
      time.value = t;
      school.update(dt, t, diver);
      vent.update(dt, t);
      plankton.update(dt, t, diver, extra);
      if (current) {
        current.t += dt;
        if (current.t > 12) current = null; // つぎのできごとは、少なくとも 12 秒あけてから数えはじめる
        return;
      }
      if (!active) return;
      wait -= dt * (swimming ? 1 : 0.35); // 止まっているあいだは、ゆっくり
      if (wait > 0) return;
      // 起こせなかったら（建物がじゃま等）、別のできごとを少しあとで
      if (trigger(pickKind(), diver, camDir)) wait = rand(GAP[0], GAP[1]);
      else wait = 3;
    },
  };
}
