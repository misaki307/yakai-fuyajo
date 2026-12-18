// =============================================================
//  ブロック模様の素材テクスチャを、なめらかに作り直す
//  舞台（Blender）の壁・床の素材は 64×64 の画像に 8px 単位のまだら模様が描いてあり、
//  そのまま貼るとマインクラフトのようなブロックに見える。
//  → 読みこむときに 256px へ広げて、ブロックの境目をぼかし（やわらかいムラにする）、細かい粒をのせる。
//  対象は 64×64 の画像だけ（看板・ロゴなど絵のある画像はそのまま）
// =============================================================
import * as THREE from 'three';
import { LOWMEM } from '../lowmem.js';

const OUT = LOWMEM ? 128 : 256; // 作り直した画像の大きさ（スマホは小さく。256 だと iPhone 15 で落ちた）
const BLUR = LOWMEM ? 4 : 7; // ぼかしの半径（256px のとき）。大きいほどムラがやわらかい
const FLATTEN = 0.35; // ムラを平均の色へ寄せる割合（0 = そのまま）
const GRAIN = 7; // 細かい粒の強さ（0〜255）

const cache = new Map(); // 元の画像 → 作り直した画像
// 読みこみが終わったら、控えを捨てる（スマホのメモリ節約。lowmem.js から呼ぶ）
export function clearSmoothCache() {
  cache.clear();
}
const texCache = new WeakMap(); // 元のテクスチャ → 作り直したテクスチャ（map と emissiveMap で同じものを使う）

export function isBlocky(tex) {
  const im = tex?.image;
  return !!im && im.width === 64 && im.height === 64;
}

// 端をつないで（タイルのくりかえしを保って）ぼかす：横・縦の箱ぼかしを2回
function blurWrap(src, S, r) {
  const tmp = new Float32Array(src.length);
  const pass = (a, b, horiz) => {
    const n = 2 * r + 1;
    for (let line = 0; line < S; line++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const p = (k + S) % S;
          sum += a[(horiz ? line * S + p : p * S + line) * 4 + c];
        }
        for (let p = 0; p < S; p++) {
          b[(horiz ? line * S + p : p * S + line) * 4 + c] = sum / n;
          const add = (p + r + 1) % S;
          const sub = (p - r + S) % S;
          sum += a[(horiz ? line * S + add : add * S + line) * 4 + c] - a[(horiz ? line * S + sub : sub * S + line) * 4 + c];
        }
      }
    }
  };
  for (let it = 0; it < 2; it++) {
    pass(src, tmp, true);
    pass(tmp, src, false);
  }
}

function rebuild(image) {
  const sc = document.createElement('canvas');
  sc.width = sc.height = 64;
  const sg = sc.getContext('2d', { willReadFrequently: true });
  sg.drawImage(image, 0, 0, 64, 64);
  const s = sg.getImageData(0, 0, 64, 64).data;

  // 64 → 256：となりの画素となめらかにつなぐ（端は反対側へまわる）
  const S = OUT;
  const k = 64 / S;
  const f = new Float32Array(S * S * 4);
  const mean = [0, 0, 0];
  for (let y = 0; y < S; y++) {
    const sy = (y + 0.5) * k - 0.5;
    const y0 = Math.floor(sy);
    const ty = sy - y0;
    const ya = (y0 + 64) % 64;
    const yb = (y0 + 1 + 64) % 64;
    for (let x = 0; x < S; x++) {
      const sx = (x + 0.5) * k - 0.5;
      const x0 = Math.floor(sx);
      const tx = sx - x0;
      const xa = (x0 + 64) % 64;
      const xb = (x0 + 1 + 64) % 64;
      for (let c = 0; c < 3; c++) {
        const v00 = s[(ya * 64 + xa) * 4 + c];
        const v10 = s[(ya * 64 + xb) * 4 + c];
        const v01 = s[(yb * 64 + xa) * 4 + c];
        const v11 = s[(yb * 64 + xb) * 4 + c];
        const v = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
        f[(y * S + x) * 4 + c] = v;
        mean[c] += v;
      }
    }
  }
  for (let c = 0; c < 3; c++) mean[c] /= S * S;
  blurWrap(f, S, BLUR);

  // ムラを少し平らにして、細かい粒（砂・コンクリートのざらつき）をのせる
  const out = document.createElement('canvas');
  out.width = out.height = S;
  const og = out.getContext('2d');
  const img = og.createImageData(S, S);
  const d = img.data;
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < S * S; i++) {
    const g = (rnd() + rnd() - 1) * GRAIN;
    for (let c = 0; c < 3; c++) {
      const v = f[i * 4 + c] * (1 - FLATTEN) + mean[c] * FLATTEN + g;
      d[i * 4 + c] = Math.max(0, Math.min(255, v));
    }
    d[i * 4 + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  return out;
}

// テクスチャ（three.js）を受けとり、ブロック模様なら作り直したものを返す（貼り方・くりかえしは元のまま）
export function smoothTexture(tex) {
  if (!isBlocky(tex)) return tex;
  if (texCache.has(tex)) return texCache.get(tex);
  let canvas = cache.get(tex.image);
  if (!canvas) {
    try {
      canvas = rebuild(tex.image);
    } catch (e) {
      return tex; // 読めない画像（別のサイトの画像など）はそのまま
    }
    cache.set(tex.image, canvas);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = tex.colorSpace;
  t.flipY = tex.flipY;
  t.wrapS = tex.wrapS;
  t.wrapT = tex.wrapT;
  t.repeat.copy(tex.repeat);
  t.offset.copy(tex.offset);
  t.rotation = tex.rotation;
  t.center.copy(tex.center);
  t.channel = tex.channel;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  texCache.set(tex, t);
  return t;
}
