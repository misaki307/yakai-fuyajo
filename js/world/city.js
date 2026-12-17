// =============================================================
//  海の底の街並み（実在の街のGISデータ）
//  town.js の地図をもとに、地面・建物（エリアごとの壁の色と窓）・ネオン看板・小物・海藻・光の筋を並べる。
// =============================================================
import * as THREE from 'three';
import { AREAS } from '../data/areas.js';
import { rng, signTexture, facadeTexture, portraitTexture } from './textures.js';
import {
  GRID, HEIGHT, DIST, MESH, BOUNDS, BUILDINGS, FRONTAGES, DISTRICTS, ENTRANCE, PLAZAS, lookOf, districtAt, heightAt, nearestOpen, distAt, seabedY,
} from './town.js';
import { addOverhead, addLandmark, addViaduct } from './dressing.js';
import { addNeon } from './neonfield.js';

const neon = (hex, k = 2.4) => new THREE.Color(hex).multiplyScalar(k);
const SIGN_RANGE = 95; // エリアのまん中からこの距離までの壁に、看板をたくさん付ける

// assetsTown：建物は部品のビル（streetscape.js）で建てるので、元の建物（GISの形）は描かない
export function buildCity(scene, { mobile = false, assetsTown = false, signs = true } = {}) {
  const r = rng(20261119);
  const city = new THREE.Group();
  scene.add(city);
  const flicker = []; // 点滅する看板
  const spinners = []; // 回るもの（ミラーボール等）
  const time = { value: 0 };

  const lambert = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
  // 地面の穴：半地下のシーン（ライブハウスのホール）の上だけ、街の地面を描かない（世界の座標の四角 [x0, z0, x1, z1] を4つまで）
  const holes = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) };
  // 向きのある穴（半地下の DJ クラブの足もと。streetscape.js の pits）：中心 xz・横の向き (ux, uz) と、半分の幅・奥行き。8 つまで
  const pitA = { value: [...Array(8)].map(() => new THREE.Vector4(0, 0, 1, 0)) };
  const pitB = { value: [...Array(8)].map(() => new THREE.Vector2(0, 0)) };
  const PIT_GLSL = 'for (int i = 0; i < 8; i++) { vec4 pa = uPitA[i]; vec2 q = HW.xz - pa.xy; if (abs(dot(q, pa.zw)) < uPitB[i].x && abs(dot(q, vec2(-pa.w, pa.z))) < uPitB[i].y) discard; }';
  const HOLE_GLSL = 'for (int i = 0; i < 4; i++) { vec4 h = uHoles[i]; if (vHoleW.x > h.x && vHoleW.x < h.z && vHoleW.z > h.y && vHoleW.z < h.w) discard; }\n  ' + PIT_GLSL.replaceAll('HW', 'vHoleW');
  const withHoles = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uHoles = holes;
      sh.uniforms.uPitA = pitA;
      sh.uniforms.uPitB = pitB;
      sh.vertexShader = 'varying vec3 vHoleW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vHoleW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform vec4 uHoles[4];\nuniform vec4 uPitA[8];\nuniform vec2 uPitB[8];\nvarying vec3 vHoleW;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  ' + HOLE_GLSL);
    };
    return mat;
  };
  // 地面の質感（夜海不夜城の道路と海底のテクスチャ：models/assets/seabed_tex/）
  //  ・地面の絵の a（透明度）で、車道（a=1：アスファルト）と歩道（a=0.5：コンクリートの板）を見分けて、
  //    その素材の細かい模様を、世界の座標で貼る（どこまでいっても継ぎ目なく）。色は地面の絵のまま、明るさのむらだけをのせる
  //  ・海底の盛り上がった所（空き地の丘・街の外）は、砂紋のある砂に
  //  ・近くのネオンの色にうっすら染まる（neonfield.js）
  const texLoader = new THREE.TextureLoader();
  const detailTex = (file) => {
    const t = texLoader.load(`models/assets/seabed_tex/${file}`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    return t;
  };
  const groundTex = { asphalt: { value: detailTex('asphalt.png') }, concrete: { value: detailTex('concrete.png') }, sand: { value: detailTex('sand.png') } };
  const withSand = (mat, k = 1, outer = false) => {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, rr) => {
      prev(sh, rr);
      sh.uniforms.uAsph = groundTex.asphalt;
      sh.uniforms.uConc = groundTex.concrete;
      sh.uniforms.uSandT = groundTex.sand;
      sh.fragmentShader = 'uniform sampler2D uAsph;\nuniform sampler2D uConc;\nuniform sampler2D uSandT;\n' + sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 gp = vHoleW.xz;
          ${outer ? 'float kind = 1.0;' : 'float kind = diffuseColor.a;'}
          // 車道はアスファルト（4m でくり返す）、歩道はコンクリートの板（3m）。明るさのむらだけ使う
          float la = dot(texture2D(uAsph, gp / 4.0).rgb, vec3(0.333));
          float lc = dot(texture2D(uConc, gp / 3.0).rgb, vec3(0.333));
          float lum = kind > 0.75 ? clamp(la / 0.30, 0.65, 1.45) : clamp(lc / 0.55, 0.75, 1.3);
          diffuseColor.rgb *= lum;
          diffuseColor.a = 1.0;
          // 盛り上がった海底（空き地の丘・街の外）は、砂紋の砂
          float sand = clamp(smoothstep(0.25, 1.6, vHoleW.y) * ${k.toFixed(2)} ${outer ? '+ 0.55' : ''}, 0.0, 0.9);
          vec3 st = texture2D(uSandT, gp / 5.0).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, st * 0.95, sand);
        }`,
      );
    };
    return addNeon(mat, outer ? 0.25 : 0.75, 6);
  };
  const pick = (arr) => arr[Math.floor(r() * arr.length)];

  const W = BOUNDS.xMax - BOUNDS.xMin;
  const D = BOUNDS.zMax - BOUNDS.zMin;
  const midX = (BOUNDS.xMin + BOUNDS.xMax) / 2;
  const midZ = (BOUNDS.zMin + BOUNDS.zMax) / 2;

  // ---------- 地面：エリアの色のアスファルトと、建物のまわりの歩道を1枚の絵に焼く ----------
  {
    const PX = 2; // 1mあたりのピクセル
    const c = document.createElement('canvas');
    c.width = GRID.w * PX;
    c.height = GRID.h * PX;
    const g = c.getContext('2d');
    const img = g.createImageData(c.width, c.height);
    const groundCol = DISTRICTS.map((d) => new THREE.Color(lookOf(d.area).ground));
    // 夜海不夜城の道路：車道は青みのアスファルト、建物のまわりは明るいコンクリートの歩道、そのふちに白っぽい御影石の縁石
    const walkBase = new THREE.Color('#9aa59c');
    const curbBase = new THREE.Color('#bdbcab');
    const asphaltBase = new THREE.Color('#566670'); // 夜でも道の形が見える明るさ
    // エリアは「いちばん近いまん中」で決まるので、4mごとに求めて使い回す
    const areaIdx = new Uint8Array(Math.ceil(GRID.w / 4) * Math.ceil(GRID.h / 4));
    const aw = Math.ceil(GRID.w / 4);
    for (let j = 0; j < GRID.h; j += 4) {
      for (let i = 0; i < GRID.w; i += 4) areaIdx[(j / 4) * aw + i / 4] = districtAt(GRID.x0 + i + 2, GRID.z0 + j + 2).index;
    }
    const rr = rng(7);
    // 建物からの距離：1m のマスのままだと、ななめの壁の歩道のふちが階段のようにギザギザになる
    // → ピクセルごとに距離を出して、ぼかしてから使う（歩道・縁石のふちが、なめらかな線になる）
    const CW = c.width;
    const CH = c.height;
    const df = new Float32Array(CW * CH);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) df[y * CW + x] = distAt(GRID.x0 + (x + 0.5) / PX, GRID.z0 + (y + 0.5) / PX);
    {
      const tmp = new Float32Array(CW * CH);
      const R = 3;
      for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < CH; y++) {
          let acc = 0;
          for (let x = -R; x <= R; x++) acc += df[y * CW + Math.min(CW - 1, Math.max(0, x))];
          for (let x = 0; x < CW; x++) {
            tmp[y * CW + x] = acc / (2 * R + 1);
            acc += df[y * CW + Math.min(CW - 1, x + R + 1)] - df[y * CW + Math.max(0, x - R)];
          }
        }
        for (let x = 0; x < CW; x++) {
          let acc = 0;
          for (let y = -R; y <= R; y++) acc += tmp[Math.min(CH - 1, Math.max(0, y)) * CW + x];
          for (let y = 0; y < CH; y++) {
            df[y * CW + x] = acc / (2 * R + 1);
            acc += tmp[Math.min(CH - 1, y + R + 1) * CW + x] - tmp[Math.max(0, y - R) * CW + x];
          }
        }
      }
    }
    for (let y = 0; y < c.height; y++) {
      const j = Math.floor(y / PX);
      for (let x = 0; x < c.width; x++) {
        const i = Math.floor(x / PX);
        const k = j * GRID.w + i;
        const ai = areaIdx[Math.floor(j / 4) * aw + Math.floor(i / 4)];
        const dist = DIST[k] > 0 ? Math.max(0.01, df[y * CW + x] - 0.6) : 0;
        let col;
        let a = 255;
        if (dist > 0 && dist < 2.3) {
          col = walkBase.clone().lerp(groundCol[ai], 0.12); // 歩道
          a = 128;
        } else if (dist >= 2.3 && dist < 2.8) {
          col = curbBase; // 縁石
          a = 128;
        } else {
          col = asphaltBase.clone().lerp(groundCol[ai], 0.12); // 車道
        }
        const n = 0.96 + rr() * 0.06;
        const p = (y * c.width + x) * 4;
        img.data[p] = col.r * 255 * n;
        img.data[p + 1] = col.g * 255 * n;
        img.data[p + 2] = col.b * 255 * n;
        img.data[p + 3] = a;
      }
    }
    // ---------- 道路の白線・横断歩道・センターライン（もとにした実在の街の道にあわせて描く） ----------
    const ivory = [232, 226, 196];
    const ochre = [214, 160, 70];
    const plot = (x, z, rgb) => {
      const i = Math.floor((x - GRID.x0) * PX);
      const j = Math.floor((z - GRID.z0) * PX);
      if (i < 0 || j < 0 || i >= c.width || j >= c.height) return;
      const k = Math.floor(j / PX) * GRID.w + Math.floor(i / PX);
      if (!(DIST[k] > 2.6)) return; // 車道の上だけ
      const p = (j * c.width + i) * 4;
      const n = 0.88 + rr() * 0.12; // すり減った塗料
      img.data[p] = rgb[0] * n;
      img.data[p + 1] = rgb[1] * n;
      img.data[p + 2] = rgb[2] * n;
      img.data[p + 3] = 255;
    };
    // 通りの向き（t）と横（n）で表した長方形を塗る
    const band = (f, a0, a1, v0, v1, rgb) => {
      const tx = -f.nz;
      const tz = f.nx;
      for (let a = Math.min(a0, a1); a <= Math.max(a0, a1); a += 0.25) {
        for (let v = v0; v <= v1; v += 0.25) plot(f.x + tx * a + f.nx * v, f.z + tz * a + f.nz * v, rgb);
      }
    };
    const crossings = [];
    let nCross = 0;
    const roadAt = (x, z) => heightAt(x, z) <= 0 && distAt(x, z) > 1.5;
    for (const f of FRONTAGES) {
      if (f.across < 7 || f.across > 22 || f.len < 10) continue;
      const tx = -f.nz;
      const tz = f.nx;
      for (const e of [-1, 1]) {
        // ブロックの本当の角だけ：角の先（交差する道）が、壁の奥へ 3・7・11m とずっと道になっている
        const cx = f.x + tx * e * (f.len / 2);
        const cz = f.z + tz * e * (f.len / 2);
        const bx = cx + tx * e * 4;
        const bz = cz + tz * e * 4;
        if (![3, 7, 11].every((dd) => roadAt(bx - f.nx * dd, bz - f.nz * dd))) continue;
        // 横断歩道の帯が、ぜんぶ車道の上にある
        const a0 = e * (f.len / 2 + 2.8);
        const a1 = e * (f.len / 2 + 5.6);
        let ok = true;
        for (let v = 2.6; v < f.across - 2.6 && ok; v += 1) {
          for (const a of [a0, a1]) if (!roadAt(f.x + tx * a + f.nx * v, f.z + tz * a + f.nz * v)) ok = false;
        }
        if (!ok) continue;
        const mx = cx + tx * e * 4 + f.nx * (f.across / 2);
        const mz = cz + tz * e * 4 + f.nz * (f.across / 2);
        if (crossings.some((q) => Math.hypot(q.x - mx, q.z - mz) < 16)) continue;
        crossings.push({ x: mx, z: mz });
        for (let v = 3.0; v < f.across - 3.0; v += 1.0) band(f, a0, a1, v, v + 0.5, ivory); // しまの太さ 50cm・間 50cm
        band(f, e * (f.len / 2 + 1.2), e * (f.len / 2 + 1.5), 3.0, f.across - 3.0, ivory); // 停止線
        nCross++;
      }
      // 広い道のまん中に、黄色い破線（片側の壁からだけ描く）
      if (f.across >= 12 && f.len >= 10 && (f.nx > 0.1 || (Math.abs(f.nx) <= 0.1 && f.nz > 0))) {
        for (let a = -f.len / 2 + 3; a < f.len / 2 - 3; a += 6) band(f, a, Math.min(a + 3, f.len / 2 - 3), f.across / 2 - 0.12, f.across / 2 + 0.12, ochre);
      }
    }
    console.info(`[city] 横断歩道 ${nCross} か所`);
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter; // 近くでもドット（ブロック）に見えないよう、なめらかに拡大
    tex.anisotropy = 8; // 斜めに見る壁・道もつぶれないように
    tex.minFilter = THREE.LinearMipmapLinearFilter;

    // 地面：2m ごとの網目にして、ひらけた道に砂のゆるい起伏をつける（town.js の seabedY。壁ぎわは平ら）
    const gGeo = new THREE.PlaneGeometry(GRID.w, GRID.h, Math.ceil(GRID.w / 2), Math.ceil(GRID.h / 2));
    bendPlane(gGeo, GRID.x0 + GRID.w / 2, GRID.z0 + GRID.h / 2, 0);
    const ground = new THREE.Mesh(gGeo, withSand(withHoles(lambert('#ffffff', { map: tex })), 0.75));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(GRID.x0 + GRID.w / 2, 0, GRID.z0 + GRID.h / 2);
    city.add(ground);
    // 地図の外（遠くの海底）：街から離れるほど上がる丘
    const oGeo = new THREE.PlaneGeometry(W * 3, D * 3, 150, 150);
    // 街の中は地面の下にかくれるように低く（網目が粗いので、起伏が地面から突き出さないように）
    bendPlane(oGeo, midX, midZ, -0.05, (x, z) => (x > BOUNDS.xMin && x < BOUNDS.xMax && z > BOUNDS.zMin && z < BOUNDS.zMax ? -0.6 : seabedY(x, z)));
    const outer = new THREE.Mesh(oGeo, withSand(withHoles(lambert('#6a7068')), 0.5, true));
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(midX, 0, midZ);
    city.add(outer);
  }

  // 広場は一段高い板（生き物の足元の高さ 0.25 と合わせる）
  for (const P of PLAZAS) {
    const col = new THREE.Color('#3c4056').lerp(new THREE.Color(P.look.ground), 0.45);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(P.size, 0.25, P.size), lambert(col));
    slab.position.set(P.x, 0.125, P.z);
    city.add(slab);
  }

  // ---------- コースティクス（水面の光の網目が地面に映る） ----------
  const causticMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uColor: { value: new THREE.Color('#9af0ff') }, uHoles: holes, uPitA: pitA, uPitB: pitB },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; varying vec3 vW; uniform vec4 uHoles[4]; uniform vec4 uPitA[8]; uniform vec2 uPitB[8];
      float c(vec2 p){
        float v = 0.0;
        v += abs(sin(p.x*1.3 + uTime*0.7 + sin(p.y*0.9 + uTime*0.5)));
        v += abs(sin(p.y*1.1 - uTime*0.6 + sin(p.x*0.8 - uTime*0.4)));
        return pow(1.0 - v*0.5, 6.0);
      }
      void main(){
        for (int i = 0; i < 4; i++) { vec4 h = uHoles[i]; if (vW.x > h.x && vW.x < h.z && vW.z > h.y && vW.z < h.w) discard; }
        ${PIT_GLSL.replaceAll('HW', 'vW')}
        float k = c(vW.xz*0.9) + c(vW.xz*0.45 + 3.0)*0.6;
        float fade = 1.0 - smoothstep(18.0, 75.0, distance(vW, cameraPosition));
        gl_FragColor = vec4(uColor * k * 0.68 * fade, 1.0); // 海面の揺らぎが海底に映る光の模様（月明かり。少し強めに）
      }
    `,
  });
  const cGeo = new THREE.PlaneGeometry(W, D, Math.ceil(W / 2), Math.ceil(D / 2));
  bendPlane(cGeo, midX, midZ, 0.27); // 地面の起伏にそって
  const caustic = new THREE.Mesh(cGeo, causticMat);
  caustic.rotation.x = -Math.PI / 2;
  caustic.position.set(midX, 0, midZ);
  city.add(caustic);

  // ---------- 建物（GISの形そのまま）----------
  // 壁：エリアごとの窓の絵（4種類）を、壁に沿って 3m × 6m ごとにくり返す
  // 屋上：暗い色。エリア × 窓の種類ごとに1つのメッシュにまとめる（軽い）
  {
    const facadeVariants = {};
    AREAS.forEach((a, i) => {
      facadeVariants[a.id] = [0, 1, 2, 3].map((k) => facadeTexture(100 + i * 10 + k, a.colors[k % a.colors.length], lookOf(a).facade));
    });
    const groups = new Map(); // key → { pos:[], uv:[], mat }
    const roofPos = [];
    const roofCol = [];
    const TW = 3;
    const TH = 6;
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    BUILDINGS.forEach((b, bi) => {
      const variant = (bi * 7 + 3) % 4;
      const key = `${b.area.id}|${variant}`;
      if (!groups.has(key)) {
        const tex = facadeVariants[b.area.id][variant];
        groups.set(key, {
          pos: [],
          uv: [],
          mat: lambert('#9aa0bf', { map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55 }),
        });
      }
      const grp = groups.get(key);
      const roofTint = new THREE.Color('#2e2a30').lerp(new THREE.Color(b.area.colors[0]), 0.12);
      for (let t = b.t0; t < b.t0 + b.tn; t++) {
        const o = t * 9;
        const ax = MESH[o];
        const ay = MESH[o + 1];
        const az = MESH[o + 2];
        tmpA.set(MESH[o + 3] - ax, MESH[o + 4] - ay, MESH[o + 5] - az);
        tmpB.set(MESH[o + 6] - ax, MESH[o + 7] - ay, MESH[o + 8] - az);
        nrm.crossVectors(tmpA, tmpB);
        const len = nrm.length();
        if (len < 1e-8) continue;
        nrm.divideScalar(len);
        if (Math.abs(nrm.y) > 0.45) {
          // 屋上
          for (let v = 0; v < 9; v++) roofPos.push(MESH[o + v]);
          for (let v = 0; v < 3; v++) roofCol.push(roofTint.r, roofTint.g, roofTint.b);
          continue;
        }
        // 壁：壁に沿った向き（水平）で u、高さで v
        const hl = Math.hypot(nrm.x, nrm.z) || 1;
        const tx = -nrm.z / hl;
        const tz = nrm.x / hl;
        for (let v = 0; v < 3; v++) {
          const x = MESH[o + v * 3];
          const y = MESH[o + v * 3 + 1];
          const z = MESH[o + v * 3 + 2];
          grp.pos.push(x, y, z);
          grp.uv.push((x * tx + z * tz) / TW, y / TH);
        }
      }
    });
    for (const grp of groups.values()) {
      if (assetsTown) break;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(grp.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(grp.uv, 2));
      geo.computeVertexNormals();
      city.add(new THREE.Mesh(geo, grp.mat));
    }
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
    roofGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));
    roofGeo.computeVertexNormals();
    if (!assetsTown) city.add(new THREE.Mesh(roofGeo, lambert('#ffffff', { vertexColors: true })));
  }

  // 屋上の小物：高いビルには赤い航空灯、ほかは給水タンクや換気口
  const redLamp = new THREE.MeshBasicMaterial({ color: neon('#ff2020', 2.2) });
  {
    const tankGeo = new THREE.CylinderGeometry(0.7, 0.7, 1.4, 6);
    const tankMat = lambert('#3a3d52');
    const lampGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
    const tanks = [];
    const lamps = [];
    for (const b of BUILDINGS) {
      const top = heightAt(b.x, b.z);
      if (!top) continue; // 中心が屋上の上にない（L字など）
      if (b.h > 45) lamps.push(new THREE.Vector3(b.x, top + 0.5, b.z));
      else if (r() < 0.35 && Math.min(b.w, b.d) > 4) tanks.push(new THREE.Vector3(b.x + (r() - 0.5) * b.w * 0.3, top + 0.7, b.z + (r() - 0.5) * b.d * 0.3));
    }
    const m4 = new THREE.Matrix4();
    const tm = new THREE.InstancedMesh(tankGeo, tankMat, Math.max(1, tanks.length));
    tanks.forEach((p, i) => tm.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)));
    tm.count = tanks.length;
    const lm = new THREE.InstancedMesh(lampGeo, redLamp, Math.max(1, lamps.length));
    lamps.forEach((p, i) => lm.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)));
    lm.count = lamps.length;
    if (!assetsTown) city.add(tm, lm);
  }

  // ---------- ネオン看板 ----------
  // 同じ文字の看板はテクスチャを使い回す（たくさん並べても軽く）
  const texCache = new Map();
  const signTex = (text, vertical, style) => {
    const key = `${text}|${vertical}|${style}`;
    if (!texCache.has(key)) texCache.set(key, signTexture(text, { vertical, style }));
    return texCache.get(key);
  };
  const darkMat = new THREE.MeshBasicMaterial({ color: '#111' });

  // 壁の点 (x,z) に、法線 (nx,nz) の向きで看板を付ける
  function sign(text, color, { vertical, x, y, z, nx, nz, intensity = 2.4, canFlicker = true }) {
    const style = Math.floor(r() * 2);
    const tex = signTex(text, vertical, style);
    const aspect = tex.userData.aspect;
    const h = vertical ? Math.min(6, 1.1 / aspect) : 1.4;
    const w = vertical ? 1.1 : Math.min(7, 1.4 * aspect);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: neon(color, intensity), toneMapped: false });
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = Math.atan2(nx, nz); // ローカルの +z を壁の外向きに
    if (vertical) {
      // 壁から道へ突き出した縦看板（文字は道の前後どちらからも読める）
      const edge = new THREE.MeshBasicMaterial({ color: neon(color, 1.2) });
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, w), [mat, mat, edge, edge, darkMat, darkMat]);
      m.position.z = w / 2 + 0.05;
      g.add(m);
    } else {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.z = 0.06;
      g.add(m);
    }
    city.add(g);
    if (canFlicker && r() < 0.3) flicker.push({ mat, base: neon(color, intensity), phase: r() * 100, speed: 0.5 + r() * 2 });
    return g;
  }

  // 壁ごとに、エリアのまん中からの距離を覚えておく
  for (const f of FRONTAGES) {
    const d = districtAt(f.x, f.z);
    f.district = d;
    f.centerDist = Math.hypot(f.x - d.cx, f.z - d.cz);
  }
  const SIGN_BUDGET = mobile ? 380 : 1000;
  let signCount = 0;
  const acGeo = new THREE.BoxGeometry(0.9, 0.6, 0.5);
  const acMat = lambert('#b8bcc8');
  // まん中に近い壁から順に（予算が尽きたら、遠くの壁は看板なし）
  const byNear = [...FRONTAGES].sort((a, b) => a.centerDist - b.centerDist);
  for (const f of byNear) {
    const area = f.area;
    const fh = f.facadeH ?? f.h; // 壁の前に建てたビルの高さ（看板はこれより下に）
    const look = lookOf(area);
    const [sMin, sMax] = look.signs;
    const near = f.centerDist < SIGN_RANGE;
    let n = near ? sMin + Math.floor(r() * (sMax - sMin + 1)) : r() < 0.25 ? 1 : 0;
    n = Math.min(n, Math.max(1, Math.floor(f.len / 3)));
    if (mobile) n = Math.min(n, 2);
    if (signCount >= SIGN_BUDGET || fh < 3.4 || !signs) n = 0; // signs:false → 看板は signboards.js がまとめて付ける
    if (near && !assetsTown) addFrontExtras(f, look); // 部品の街では、壁の小物は streetscape.js が建てたビルに合わせて置く（ここで置くと重なる）
    for (let s = 0; s < n; s++) {
      const vertical = r() < 0.55;
      const along = (r() - 0.5) * Math.max(0, f.len - 2.4);
      // 壁に沿った向き（法線を90°回したもの）
      const tx = -f.nz;
      const tz = f.nx;
      sign(pick(area.signs), pick(area.colors), {
        vertical,
        x: f.x + tx * along,
        z: f.z + tz * along,
        y: Math.min(fh - 1, 2.6 + r() * Math.max(0.5, Math.min(fh - 4.5, 14))),
        nx: f.nx,
        nz: f.nz,
        canFlicker: near,
      });
      signCount++;
    }
  }

  // 壁ごとの小物：エアコンの室外機・倉庫のシャッター・商店の日よけ・ホストの顔写真
  function addFrontExtras(f0, look) {
    const f = { ...f0, h: f0.facadeH ?? f0.h }; // 高さは、建てたビルの高さで
    const tx = -f.nz;
    const tz = f.nx;
    const rot = Math.atan2(f.nx, f.nz);
    const at = (along, out, y, obj) => {
      obj.position.set(f.x + tx * along + f.nx * out, y, f.z + tz * along + f.nz * out);
      obj.rotation.y = rot;
      city.add(obj);
      return obj;
    };
    if (look.facade === 'shack') {
      // 室外機がいくつも
      for (let k = 0; k < 2; k++) if (r() < 0.5) at((r() - 0.5) * (f.len - 1), 0.3, 1 + r() * Math.max(0.5, Math.min(f.h, 10) - 2), new THREE.Mesh(acGeo, acMat));
    }
    if (look.facade === 'warehouse' && f.len > 6 && r() < 0.5) {
      // 大きなシャッターと、その上のネオン管
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(6, f.len - 2), 3.6), lambert('#4a4c56'));
      at(0, 0.05, 1.8, sh);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(Math.min(6, f.len - 2), 0.12, 0.12), new THREE.MeshBasicMaterial({ color: neon(pick(f.area.colors), 2.6) }));
      at(0, 0.15, 3.95, tube);
    }
    if (look.facade === 'shop' && f.len > 3 && r() < 0.6) {
      // 色つきの日よけ
      const aw = new THREE.Mesh(new THREE.BoxGeometry(Math.min(8, f.len - 0.6), 0.12, 1.4), lambert(pick(['#d83a3a', '#2a8a5a', '#2a5ad8', '#e8a020'])));
      at(0, 0.7, 3.3, aw);
      aw.rotateX(0.35);
    }
    if (look.facade === 'gold' && f.h > 16 && f.len > 4.5 && r() < 0.3) {
      // ホストの顔写真の大看板
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(4, 5.4), new THREE.MeshBasicMaterial({ map: portraitTexture(Math.floor(r() * 1e6)), color: new THREE.Color(1.4, 1.4, 1.4) }));
      at((r() - 0.5) * Math.max(0, f.len - 4.5), 0.08, 8 + r() * Math.min(8, f.h - 14), pic);
    }
  }

  // ---------- 入口のアーチ（実在の歓楽街の入口アーチの、海底版）。部品の街では、部品のゲートを使う ----------
  if (!assetsTown) {
    const { x, z } = ENTRANCE;
    // 道の幅を測る（左右の建物まで）
    let wl = 1;
    while (wl < 20 && !heightAt(x - wl, z)) wl += 0.5;
    let wr = 1;
    while (wr < 20 && !heightAt(x + wr, z)) wr += 0.5;
    const x0 = x - wl + 0.6;
    const x1 = x + wr - 0.6;
    const pillarMat = lambert('#2b2e40');
    for (const px of [x0, x1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), pillarMat);
      p.position.set(px, 4.5, z);
      city.add(p);
    }
    const tex = signTexture('不夜海底一番街', { style: 1 });
    const archMat = new THREE.MeshBasicMaterial({ map: tex, color: neon('#ff2a3a', 2.8), toneMapped: false });
    const red = new THREE.MeshBasicMaterial({ color: neon('#ff2a3a', 1.4) });
    const arch = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 1.6, 0.4), [darkMat, darkMat, red, darkMat, archMat, archMat]);
    arch.position.set((x0 + x1) / 2, 8.6, z);
    city.add(arch);
    flicker.push({ mat: archMat, base: neon('#ff2a3a', 2.8), phase: 3, speed: 0.3 });
  }

  // ---------- エリアごとの照明と小物 ----------
  const lights = [];
  const frontsOf = (d) => FRONTAGES.filter((f) => f.district === d && f.centerDist < d.roam);
  for (const d of DISTRICTS) {
    const area = d.area;
    // ネオン色の点光源を3つ（まん中のまわりの、ひらけた場所）
    [0, 1, 2].forEach((k) => {
      const a = (k / 3) * Math.PI * 2 + d.index;
      const p = nearestOpen(d.cx + Math.cos(a) * 25, d.cz + Math.sin(a) * 25, 3);
      const l = new THREE.PointLight(area.colors[k % area.colors.length], 34, 45, 1.3);
      l.position.set(p.x, 6, p.z);
      city.add(l);
      lights.push({ light: l, base: 34, phase: r() * 10 });
    });
    const fronts = frontsOf(d);
    // 部品の街では、壁にそって置く古い小物（ちょうちん・自販機・ゴミ・看板パネル・スピーカー）は置かない（部品のビル・小物と重なるため）
    for (const p of area.props) if (!assetsTown || p === 'discoball') addProp(p, d, fronts);
  }

  // ---------- 海藻（頂点を揺らす） ----------
  const weedMat = lambert('#2f8a6a', { side: THREE.DoubleSide });
  weedMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float ph = modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.37;
       float k = position.y + 1.5;
       transformed.x += sin(uTime * 1.3 + ph + position.y * 0.8) * 0.12 * k * k;
       transformed.z += cos(uTime * 0.9 + ph) * 0.06 * k * k;`,
    );
  };
  const weedGeo = new THREE.PlaneGeometry(0.45, 3, 1, 6);
  weedGeo.translate(0, 1.5, 0);
  // ---------- エリアらしさ：道の上の飾りと、広場の目印（dressing.js） ----------
  const anims = [];
  const ctx = { city, r, neon, lambert, anims, signTex, addWeed: (x, z, y) => addWeed(x, z, y) };
  for (const d of DISTRICTS) addOverhead(ctx, d, lookOf(d.area), frontsOf(d));
  for (const P of PLAZAS) addLandmark(ctx, P);
  // 西の線路と電車（タクシー乗り場の目印が無いときも出す）
  if (!PLAZAS.some((P) => P.look.landmark === 'station')) addViaduct(ctx);

  // 壁の前（歩道の上）に置くための位置と向き
  function spot(f, out = 0.8, along = (r() - 0.5) * 0.7) {
    const tx = -f.nz;
    const tz = f.nx;
    const a = along * f.len;
    return {
      x: f.x + tx * a + f.nx * out,
      z: f.z + tz * a + f.nz * out,
      rot: Math.atan2(f.nx, f.nz),
    };
  }

  function addProp(kind, d, fronts) {
    const area = d.area;
    if (!fronts.length) return;
    if (kind === 'lantern') {
      const mat = new THREE.MeshBasicMaterial({ color: neon('#ff3a2a', 1.9) });
      const geo = new THREE.CylinderGeometry(0.45, 0.45, 0.9, 8);
      for (let k = 0; k < 40; k++) {
        const s = spot(pick(fronts), 0.5);
        const m = new THREE.Mesh(geo, mat);
        m.position.set(s.x, 3.4, s.z);
        city.add(m);
      }
    }
    if (kind === 'vending') {
      for (let k = 0; k < 14; k++) {
        const s = spot(pick(fronts), 0.75);
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.9), lambert(r() < 0.5 ? '#d23a3a' : '#2a6bd2'));
        const front = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), new THREE.MeshBasicMaterial({ color: neon('#e8f6ff', 1.6) }));
        front.position.set(0, 0.25, 0.46);
        g.add(body, front);
        g.position.set(s.x, 1.1, s.z);
        g.rotation.y = s.rot;
        city.add(g);
      }
    }
    if (kind === 'trash') {
      for (let k = 0; k < 40; k++) {
        const s = spot(pick(fronts), 0.6 + r() * 0.8, (r() - 0.5) * 0.9);
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + r() * 0.3, 0), lambert(r() < 0.5 ? '#2a2a2e' : '#d8dce8'));
        m.scale.y = 0.75;
        m.position.set(s.x, 0.35, s.z);
        city.add(m);
      }
    }
    if (kind === 'board') {
      // ホスト・キャバの大きな看板パネル
      const tall = fronts.filter((f) => f.h >= 14 && f.len >= 6);
      for (let k = 0; k < 16 && tall.length; k++) {
        const f = pick(tall);
        const s = spot(f, 0.06, 0);
        const tex = signTex(pick(area.signs), false, 1);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.4), new THREE.MeshBasicMaterial({ map: tex, color: neon(area.colors[2], 2.0) }));
        m.position.set(s.x, 9 + r() * 4, s.z);
        m.rotation.y = s.rot;
        city.add(m);
      }
    }
    if (kind === 'speaker') {
      for (let k = 0; k < 10; k++) {
        const s = spot(pick(fronts), 1.0);
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 1.2), lambert('#15151d')));
        for (const y of [0.55, -0.6]) {
          const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 10), new THREE.MeshBasicMaterial({ color: neon(area.colors[2], 1.3) }));
          cone.rotation.x = Math.PI / 2;
          cone.position.set(0, y, 0.62);
          g.add(cone);
          spinners.push({ obj: cone, kind: 'pulse' });
        }
        g.position.set(s.x, 1.3, s.z);
        g.rotation.y = s.rot;
        city.add(g);
      }
    }
    if (kind === 'discoball') {
      // エリアのまん中あたりの、ひらけた場所の上にミラーボール
      for (let k = 0; k < 3; k++) {
        const p = nearestOpen(d.cx + (r() - 0.5) * 80, d.cz + (r() - 0.5) * 80, 5);
        const ball = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.4, 1),
          new THREE.MeshLambertMaterial({ color: '#cfd6ff', emissive: '#6a6aff', emissiveIntensity: 0.6, flatShading: true }),
        );
        ball.position.set(p.x, 10, p.z);
        city.add(ball);
        spinners.push({ obj: ball, kind: 'spin' });
      }
    }
    if (kind === 'storefront') {
      // コンビニの白く光る店先（道に面した幅の広い低い壁を選ぶ）
      const wide = fronts.filter((f) => f.len > 7 && f.across > 6);
      for (let k = 0; k < 4 && wide.length; k++) {
        const f = wide.splice(Math.floor(r() * wide.length), 1)[0];
        const s = spot(f, 0.05, 0);
        const g = new THREE.Group();
        g.position.set(s.x, 0, s.z);
        g.rotation.y = s.rot;
        const w = Math.min(12, f.len - 1);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.2), new THREE.MeshBasicMaterial({ color: neon('#eaf8ff', 2.2) }));
        glass.position.set(0, 1.85, 0);
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), new THREE.MeshBasicMaterial({ color: neon('#2fd07a', 2.0) }));
        stripe.position.set(0, 3.8, 0.01);
        g.add(glass, stripe);
        city.add(g);
        const light = new THREE.PointLight('#dff4ff', 30, 16, 1.2);
        light.position.set(s.x + f.nx * 2, 2.5, s.z + f.nz * 2);
        city.add(light);
      }
    }
    if (kind === 'cone') {
      // 道ばたに並んだカラーコーン
      const geo = new THREE.ConeGeometry(0.3, 0.8, 6);
      const mat = lambert('#ff7a1a');
      for (let k = 0; k < 6; k++) {
        const f = pick(fronts);
        for (let m = 0; m < 5; m++) {
          const s = spot(f, 1.6, -0.3 + m * 0.15);
          const c = new THREE.Mesh(geo, mat);
          c.position.set(s.x, 0.4, s.z);
          city.add(c);
        }
      }
    }
    if (kind === 'taxipole') {
      for (let k = 0; k < 8; k++) {
        const s = spot(pick(fronts), 1.0);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4, 6), lambert('#888'));
        pole.position.set(s.x, 2, s.z);
        const plate = new THREE.Mesh(
          new THREE.PlaneGeometry(2.2, 0.9),
          new THREE.MeshBasicMaterial({ map: signTex('TAXI', false, 0), color: neon(area.colors[0], 2.6), side: THREE.DoubleSide }),
        );
        plate.position.set(s.x, 4.2, s.z);
        plate.rotation.y = s.rot + Math.PI / 2;
        city.add(pole, plate);
      }
    }
  }

  function addWeed(x, z, y = seabedY(x, z)) {
    const m = new THREE.Mesh(weedGeo, weedMat);
    m.position.set(x, y, z);
    m.scale.y = 0.6 + r() * 1.2;
    m.rotation.y = r() * Math.PI;
    city.add(m);
  }
  // 壁ぎわの海藻（エリアのまん中に近い壁ほど多く）
  const nearFronts = FRONTAGES.filter((f) => f.centerDist < 110);
  for (let k = 0; k < (assetsTown ? (mobile ? 80 : 220) : mobile ? 260 : 700); k++) {
    const s = spot(pick(nearFronts), 0.4 + r() * 1.6, (r() - 0.5) * 0.95);
    addWeed(s.x, s.z);
  }
  // 広い通りのまん中にも、海藻のしげみ
  for (let k = 0; k < (assetsTown ? (mobile ? 12 : 35) : mobile ? 40 : 110); k++) {
    const x = BOUNDS.xMin + r() * W;
    const z = BOUNDS.zMin + r() * D;
    if (distAt(x, z) < 7) continue;
    for (let m = 0; m < 6; m++) addWeed(x + (r() - 0.5) * 4, z + (r() - 0.5) * 4);
  }

  // ---------- 水面から差しこむ光の筋（見ている人のまわりに配置し直す） ----------
  //  筋の中に細い光の線が何本も通り、波にあわせてゆらゆら明るさが変わる。1本ずつ、ゆっくり明るくなったり薄れたり
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color('#4a7ac0') }, uTime: time },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vY; varying float vEdge; varying float vDist; varying float vU; varying float vPulse;
      void main(){
        vY = uv.y; vU = uv.x;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vec3 v = normalize(cameraPosition - w.xyz);
        vEdge = abs(dot(n, v));
        vDist = distance(cameraPosition, w.xyz);
        vec3 o = modelMatrix[3].xyz;
        vPulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 0.23 + o.x * 0.37 + o.z * 0.21), 1.5);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
      varying float vY; varying float vEdge; varying float vDist; varying float vU; varying float vPulse;
      void main(){
        float a = pow(vEdge, 2.0) * smoothstep(0.0, 0.7, vY) * (1.0 - smoothstep(16.0, 46.0, vDist)) * smoothstep(4.0, 12.0, vDist);
        // 筋の中の細い光の線（上の波の形が変わるので、線が左右にゆれる）
        float u = vU * 6.2831853;
        float rays = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(u * 3.0 + sin(uTime * 0.7 + vY * 3.0) * 1.2 + uTime * 0.35), 2.0)
                   + 0.12 * pow(0.5 + 0.5 * sin(u * 7.0 - uTime * 0.5 + vY * 2.0), 4.0);
        float flick = 0.8 + 0.2 * sin(uTime * 2.1 + vU * 30.0 + vY * 5.0);
        vec3 col = mix(uColor, vec3(0.85, 0.97, 1.0), 0.25);
        gl_FragColor = vec4(col * a * rays * flick * vPulse * 0.2, 1.0);
      }
    `,
  });
  const BOX = 70; // この四角の中で光の筋をくり返す
  const shafts = [];
  for (let k = 0; k < (mobile ? 10 : 22); k++) {
    const wide = 2.5 + r() * 2.5;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4 + r() * 0.5, wide, 44, 10, 1, true), shaftMat);
    m.position.y = 22;
    m.rotation.z = (r() - 0.5) * 0.4;
    city.add(m);
    shafts.push({ m, ox: r() * BOX, oz: r() * BOX, phase: r() * 10, base: m.rotation.z });
  }
  const wrap = (o, c) => c + ((((o - c) % BOX) + BOX * 1.5) % BOX) - BOX / 2;

  return {
    group: city,
    // 生活圏ごとの雰囲気（moods.js）で変える色：地面の光の網目・光の筋
    moodU: { caustic: causticMat.uniforms.uColor, shaft: shaftMat.uniforms.uColor },
    // 地面に穴を開ける（半地下のシーンの上）。rects：世界の座標の [x0, z0, x1, z1] の配列（4つまで）
    cutGround(rects) {
      rects.slice(0, 4).forEach((r, i) => holes.value[i].set(r[0], r[1], r[2], r[3]));
    },
    // 向きのある穴を開ける（半地下の DJ クラブの足もと）。list：{ x, z, ux, uz, hw, hd } の配列（8 つまで）
    cutPits(list) {
      list.slice(0, 8).forEach((p, i) => {
        pitA.value[i].set(p.x, p.z, p.ux, p.uz);
        pitB.value[i].set(p.hw, p.hd);
      });
    },
    update(t, camPos) {
      const dt = Math.min(0.1, t - (this._t ?? t));
      this._t = t;
      time.value = t;
      for (const fn of anims) fn(t, dt);
      redLamp.color.set('#ff2020').multiplyScalar(Math.sin(t * 2) > 0.3 ? 2.4 : 0.3);
      for (const f of flicker) {
        // ときどきジジッと消えかかるネオン
        const n = Math.sin(t * f.speed * 7 + f.phase) + Math.sin(t * f.speed * 13.7 + f.phase * 2);
        const k = n > 1.6 ? 0.25 : 1;
        f.mat.color.copy(f.base).multiplyScalar(k);
      }
      for (const s of spinners) {
        if (s.kind === 'spin') s.obj.rotation.y = t * 0.6;
        if (s.kind === 'pulse') s.obj.scale.setScalar(1 + Math.max(0, Math.sin(t * 8.4)) * 0.12);
      }
      for (const L of lights) L.light.intensity = L.base * (0.85 + Math.sin(t * 0.7 + L.phase) * 0.15);
      for (const s of shafts) {
        s.m.rotation.z = s.base + Math.sin(t * 0.2 + s.phase) * 0.06;
        s.m.rotation.x = Math.sin(t * 0.16 + s.phase * 1.7) * 0.05; // ゆらゆら
        if (camPos) {
          s.m.position.x = wrap(s.ox, camPos.x);
          s.m.position.z = wrap(s.oz, camPos.z);
        }
      }
    },
  };
}

// 地面の板（XY の板を -90° 倒して使う）を、海底の起伏（seabedY）に合わせて曲げる。lift = 起伏の上に足す高さ
function bendPlane(geo, cx, cz, lift, fn = seabedY) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = cx + p.getX(i);
    const z = cz - p.getY(i);
    p.setZ(i, fn(x, z) + lift);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
}
