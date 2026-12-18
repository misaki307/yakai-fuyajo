// =============================================================
//  スマホ・タブレット（メモリの少ない端末）向けの節約（2026-12-18）
//  iPhone の Safari は、1つのページが使えるメモリを超えると、読みこみ直しを何度かくり返したあと
//  「問題が繰り返し起きました」で開けなくなる。→ 指で触る端末では、絵（テクスチャ）を小さくして読む。
//   ・模型（GLB）の絵：読みこんだ直後に TEX_MAX 以下へ縮める（createImageBitmap を包む）
//   ・それでも大きい絵：画面へ送るときに 1024 へ縮める（three.js の maxTextureSize）
//   ・作り直す絵（smoothTex.js・signRepaint.js）・ダイバーの体の絵も小さく
//  パソコン（展示版を含む）では何もしない。?mobile を付けると、パソコンでもスマホ版をためせる
//  ※ main.js でいちばん先に読む（模型を読む前に包むため）
// =============================================================
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const params = new URLSearchParams(location.search);
export const LOWMEM = matchMedia('(pointer: coarse)').matches || params.has('mobile');
const PHONE = LOWMEM && Math.min(screen.width, screen.height) <= 600;
// 模型の絵のいちばん長い辺（px）。スマホ 512・タブレット 1024・パソコンは制限なし
export const TEX_MAX = !LOWMEM ? Infinity : params.has('tex') ? +params.get('tex') : PHONE || params.has('mobile') ? 512 : 1024; // ?tex=256 で試せる（2026-12-19 256 にしたら画質が悪く、メモリはほとんど減らなかったので 512 に戻した）
// 画面へ送る絵の上限。配信画面（640×360・何度も描きかえる）を毎回縮めずにすむよう、1024 にしておく
const SEND_MAX = !LOWMEM ? Infinity : 1024;

if (LOWMEM && typeof createImageBitmap === 'function') {
  const orig = createImageBitmap.bind(window);
  window.createImageBitmap = async function (src, ...args) {
    const bmp = await orig(src, ...args);
    const big = Math.max(bmp.width, bmp.height);
    if (big <= TEX_MAX) return bmp;
    const k = TEX_MAX / big;
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const opts = args.length === 1 && args[0] && typeof args[0] === 'object' ? { ...args[0] } : {};
    delete opts.imageOrientation; // 上下の反転は1回目で済んでいる
    let small = null;
    try {
      small = await orig(bmp, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
    } catch {
      small = null;
    }
    // 縮められないブラウザ：キャンバスに描いて縮める
    if (!small || small.width > w + 1) {
      small?.close?.();
      const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      c.getContext('2d').drawImage(bmp, 0, 0, w, h);
      small = await orig(c, opts);
    }
    bmp.close();
    return small;
  };
}

// 模型（GLB）を読み終えたら、読みこみ用の控え（ファイルまるごと・途中のデータ）を手放す
//  three.js の GLTFLoader は、読み終えたあとも parser.cache にファイルの中身を持ちつづける（模型の数だけ）。
//  このゲームは読み終えたあとに parser を使わないので、スマホでは捨てる（約120MB）
if (LOWMEM) {
  const parse = GLTFLoader.prototype.parse;
  GLTFLoader.prototype.parse = function (data, path, onLoad, onError) {
    return parse.call(
      this,
      data,
      path,
      (gltf) => {
        const p = gltf.parser;
        try {
          onLoad(gltf);
        } finally {
          if (p) {
            p.cache?.removeAll?.();
            p.extensions = {};
            p.plugins = {};
            p.json = {};
            p.associations = new Map();
            p.sourceCache = {};
            p.textureCache = {};
            p.meshCache = { refs: {}, uses: {} };
            p.cameraCache = { refs: {}, uses: {} };
            p.lightCache = { refs: {}, uses: {} };
            p.nodeCache = {};
          }
          gltf.parser = null;
        }
      },
      onError,
    );
  };
}

// 読みこみが終わったら呼ぶ：動かない街の「形」と「絵」は、画面（GPU）へ送ったあと、手元の控えを捨てる
//  スマホでは、手元の控え（形 約200MB・絵 約250MB）がそのまま Safari のメモリに乗る。
//  画面へ送り終えた控えは使わない（動かない・形を測りなおさない・絵を描きかえない）ので、送った直後に手放す。
//  ・形：位置・法線などの配列 → 長さ0の配列に（大きさの箱と球は先に測っておく）
//  ・絵：キャンバス・ImageBitmap → 1×1 の絵に（同じ絵を使う材質がすべて送り終えてから）
//  動くもの（住人・生き物・水・配信画面など）は roots に入れない／userData.live の絵は手放さない
const DOT = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: 1, height: 1 }) : null;
const handled = new WeakSet();
export function freeAfterUpload(roots) {
  if (!LOWMEM) return;
  const pending = new Map(); // 絵（キャンバス・ImageBitmap）→ まだ送っていないテクスチャ
  for (const root of roots) {
    root?.traverse((o) => {
      // ---- 形 ----
      const g = o.geometry;
      if (g && !handled.has(g) && !o.isSkinnedMesh && !Object.keys(g.morphAttributes || {}).length && !o.isPoints && !o.isLine) {
        handled.add(g);
        try {
          if (!g.boundingBox) g.computeBoundingBox();
          if (!g.boundingSphere) g.computeBoundingSphere();
        } catch {}
        const list = Object.values(g.attributes);
        if (g.index) list.push(g.index);
        for (const a of list) {
          if (!a.isBufferAttribute || a.isInstancedBufferAttribute || a.isInterleavedBufferAttribute || !a.array) continue;
          a.onUpload(function () {
            this.array = new this.array.constructor(0);
            this.onUploadCallback = () => {};
          });
        }
      }
      // ---- 絵 ----
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const k in m) {
          const t = m[k];
          if (!t || !t.isTexture || t.userData.live || t.isDataTexture || t.isRenderTargetTexture || t.isVideoTexture || t.isCompressedTexture) continue;
          const im = t.image;
          if (!(im instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap))) continue;
          if (!pending.has(im)) pending.set(im, new Set());
          pending.get(im).add(t);
        }
      }
    });
  }
  for (const [im, texs] of pending) {
    if (handled.has(im)) continue;
    handled.add(im);
    const all = [...texs];
    for (const t of all) {
      const prev = t.onUpdate;
      t.onUpdate = function (tex) {
        prev?.call(this, tex);
        t.onUpdate = prev || null;
        texs.delete(t);
        if (texs.size) return;
        // この絵を使うテクスチャが、ぜんぶ画面へ送り終えた → 手元の絵を手放す
        for (const u of all) if (u.source.data === im) u.source.data = DOT;
        // キャンバスは 1×1 に縮めて、すぐにメモリを返す（Safari はキャンバスのメモリを、片づけ（GC）まで持ちつづけるので）
        // ImageBitmap は close しない（ほかで使っているかもしれないので、手放すだけ）
        if (im instanceof HTMLCanvasElement) im.width = im.height = 1;
      };
    }
  }
}

// WebGL が一度切れて戻ったとき（裏に回してしばらくした時など）：控えを捨てているので、読みなおす
export function reloadOnContextRestore(canvas) {
  if (!LOWMEM) return;
  canvas.addEventListener('webglcontextrestored', () => location.reload());
}

// renderer を作ったら呼ぶ：画面へ送る絵の上限
export function capTextures(renderer) {
  if (!LOWMEM) return;
  const cap = renderer.capabilities;
  cap.maxTextureSize = Math.min(cap.maxTextureSize, SEND_MAX);
}
