// =============================================================
//  GLB の読みこみを1回にまとめる
//  同じファイルを何度も使う（観察できる生き物の個体差・街の住人）ので、ファイルの中身は1回だけ取ってきて、
//  使うたびにそこから組み立てる（サーバーは毎回送り直す設定なので、通信を減らす）
// =============================================================
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LOWMEM } from '../lowmem.js';

const loader = new GLTFLoader();
const buffers = new Map();

export function loadGLTF(url) {
  if (!buffers.has(url)) {
    buffers.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.arrayBuffer();
      }),
    );
    // スマホ：ファイルの中身を持ちつづけるとメモリが足りなくなる（約80MB）→ 同じ時に読む分だけまとめて、少したったら手放す
    if (LOWMEM) buffers.get(url).finally(() => setTimeout(() => buffers.delete(url), 15000)).catch(() => {});
  }
  const base = url.slice(0, url.lastIndexOf('/') + 1);
  return buffers.get(url).then((buf) => new Promise((ok, ng) => loader.parse(buf, base, ok, ng)));
}
