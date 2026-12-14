// =============================================================
//  エリアの個性（2026-12-15「他のエリアもエリアごとの個性を。生活エリア（住宅街）はそのまま」）
//  歓楽街は kanraku.js。ここは音楽街・商業街・大通りの、通りに面したビルだけに付ける飾り。住宅街には付けない
//
//  音楽街（青・紫・マゼンタ、低音）
//   ・スピーカーの山：入口の横の歩道に、黒い箱を積む。コーンのふちが低音で光る（120 拍/分、エリアじゅうでそろう）
//   ・大きなスピーカーの輪：壁にコーンの絵
//   ・ビートの光の棒：壁の縦の棒が、同じ拍で光る
//   ・ライブの貼り紙の壁（1階の壁）・音の棒の画面
//  商業街（白く明るい）
//   ・しま模様のひさし（店の看板の下）・明るい店の窓（棚に商品）・のぼり旗・白い光る看板箱（壁の上のほう）
//  大通り（だいだい・白、オフィス）
//   ・ニュースの流れる文字の帯（上の階）・高いビルの白い光の線・屋上のかどの赤い航空灯（ゆっくり点滅）
//  看板（signboards.js）がこれらと重ならないように、使った壁の場所を sl.kan に書く（歓楽街と同じしくみ）
// =============================================================
import * as THREE from 'three';
import { screenGeometry, K } from './kanraku.js';

export const DISTRICT_LOOK = {
  ongaku: {
    speaker: 0.4, woofer: 0.28, beat: 0.7, poster: 0.8, eq: 0.25, blade: 0.55, bladeKinds: [K.eq, K.waves, K.eq],
    cols: ['#2b6bff', '#9b3bff', '#ff2bd6', '#2bd6ff'],
  },
  shogyo: {
    awning: 0.9, window: 0.8, flags: 0.45, lightbox: 0.5, blade: 0.6, bladeKinds: [K.lightbox],
    cols: ['#2bbf8a', '#ff4a3a', '#2b7bff', '#ffc21a', '#ff7aa8'],
    stripes: [['#ffffff', '#2bbf8a'], ['#ffffff', '#e8323a'], ['#ffffff', '#2b6bff'], ['#ffd21a', '#ffffff'], ['#ffffff', '#ff7aa8']],
  },
  odori: {
    ticker: 0.6, vlines: 0.75, aviation: 0.9, // 大通りは今の看板が多いので、光る看板箱は付けない（看板を押しのけてしまう）
    cols: ['#ffb02a', '#ffd27a', '#3ad0ff', '#ffffff'],
  },
};

// 光り方が時間で変わる形（拍で光る棒・点滅する灯）。mode 0：低音の拍、1：航空灯の点滅
export function pulseGeometry(g, c, phase, mode) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const pm = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    col.set([c.r, c.g, c.b], i * 3);
    pm.set([phase, mode], i * 2);
  }
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPM', new THREE.BufferAttribute(pm, 2));
  return g;
}
export function pulseMaterial(time) {
  const m = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `
      uniform float uTime;
      attribute vec3 aCol;
      attribute vec2 aPM;
      varying vec3 vCol;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        float k;
        if (aPM.y < 0.5) k = 0.25 + 1.6 * pow(1.0 - fract(uTime * 2.0 - aPM.x), 3.0); // 低音の拍（120 拍/分）
        else k = fract(uTime * 0.55 + aPM.x) < 0.18 ? 2.4 : 0.12; // 航空灯：ゆっくり、短く光る
        vCol = aCol * k;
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

// ---------- 1棟ぶん ----------
// X：streetscape.js の buildDecor から（kanraku.js の dressKanraku と同じ道具）。戻り値 true なら、ふつうの横じまネオンは付けない
export function dressDistrict(zone, X) {
  const L = DISTRICT_LOOK[zone];
  if (!L) return false;
  const { sl, w, h, faceZ, roofY, place, C, cx, cz, yaw, dr, tint, halo, lights, mid } = X;
  const pick = (a) => a[Math.floor(dr() * a.length)];
  const color = (hex) => new THREE.Color(hex);
  const dark = color('#0c0e14');
  const top = Math.min(h - 0.8, 60);
  const reserve = (lx0, lx1, y0, y1) => (sl.kan || (sl.kan = [])).push({ a0: mid - Math.max(lx0, lx1), a1: mid - Math.min(lx0, lx1), y0, y1 });
  const taken = (lx0, lx1, y0, y1) => (sl.kan || []).some((r) => mid - Math.min(lx0, lx1) > r.a0 && mid - Math.max(lx0, lx1) < r.a1 && y1 > r.y0 && y0 < r.y1);
  const busy = (lx0, lx1, y0, y1) => !!sl.busy?.(mid - lx0, mid - lx1, y0, y1) || taken(lx0, lx1, y0, y1);
  const worldAt = (lx, lz) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
  };
  const flat = (lx0, lx1, y0, y1, cover = 0.85, spread = 0.25) => (busy(lx0, lx1, y0, y1) ? null : faceZ(lx0, lx1, y0, y1, cover, spread));
  let used = false;

  if (zone === 'ongaku') {
    // ライブの貼り紙の壁（1階の壁、入口のまん中はあける）
    if (w > 3 && dr() < L.poster) {
      const side = dr() < 0.5 ? -1 : 1;
      const pw = Math.min(w / 2 - 0.9, 1.2 + dr() * 2.4);
      const lx = side * (w / 2 - 0.35 - pw / 2);
      const z = flat(lx - pw / 2, lx + pw / 2, 0.5, 2.5, 0.6, 0.45);
      if (pw > 0.9 && z != null) place(C.screen, screenGeometry(pw, 1.9, K.posters, dr(), color(pick(L.cols)), color(pick(L.cols))), cx, cz, yaw, lx, 1.5, z + 0.03);
    }
    // スピーカーの山：入口の横の歩道に（壁にぴったり）
    if (w > 3 && dr() < L.speaker) {
      const side = dr() < 0.5 ? -1 : 1;
      const z = faceZ(side * (w / 2 - 1.6), side * (w / 2 - 0.4), 0.2, 2.6, 0.6, 0.5);
      if (z != null) {
        const c = color(pick(L.cols));
        const stack = [[1.1, 1.1, 0.9], [1.1, 1.1, 0.9], [0.9, 0.7, 0.8]];
        let y = 0;
        const lx = side * (w / 2 - 1.0);
        stack.slice(0, 2 + Math.floor(dr() * 2)).forEach(([bw, bh, bd], i) => {
          place(C.solid, tint(new THREE.BoxGeometry(bw, bh, bd), dark), cx, cz, yaw, lx + (i === 2 ? (dr() - 0.5) * 0.2 : 0), y + bh / 2, z + bd / 2);
          place(C.screen, screenGeometry(bw * 0.86, bh * 0.86, K.woofer, dr(), c, c), cx, cz, yaw, lx, y + bh / 2, z + bd + 0.01);
          y += bh;
        });
        const p = worldAt(lx, z + 1.5);
        lights.push({ x: p.x, z: p.z, color: c.clone(), k: 0.6, r: 5 });
      }
    }
    // 大きなスピーカーの輪（壁）
    if (h > 9 && w > 4 && dr() < L.woofer) {
      const s = Math.min(w - 2.2, 2.4 + dr() * 2.6, top - 5);
      const lx = (dr() - 0.5) * Math.max(0, w - 2.4 - s);
      const y = 5 + s / 2 + dr() * Math.max(0, Math.min(top, 20) - 5.4 - s);
      const z = s > 1.6 ? flat(lx - s / 2, lx + s / 2, y - s / 2, y + s / 2) : null;
      if (z != null) {
        const c = color(pick(L.cols));
        place(C.solid, tint(new THREE.BoxGeometry(s + 0.3, s + 0.3, 0.3), dark), cx, cz, yaw, lx, y, z + 0.15);
        place(C.screen, screenGeometry(s, s, K.woofer, dr(), c, c), cx, cz, yaw, lx, y, z + 0.31);
        reserve(lx - s / 2 - 0.4, lx + s / 2 + 0.4, y - s / 2 - 0.4, y + s / 2 + 0.4);
        used = true;
      }
    }
    // 音の棒の画面
    if (!used && h > 9 && w > 4 && dr() < L.eq) {
      const sw = Math.min(w - 2.2, 3 + dr() * 4);
      const sh = Math.min(top - 5.5, 2.4 + dr() * 2.6);
      const y = 5.2 + sh / 2;
      const z = sw > 1.6 && sh > 1.4 ? flat(-sw / 2, sw / 2, y - sh / 2, y + sh / 2) : null;
      if (z != null) {
        place(C.solid, tint(new THREE.BoxGeometry(sw + 0.3, sh + 0.3, 0.16), dark), cx, cz, yaw, 0, y, z + 0.08);
        place(C.screen, screenGeometry(sw, sh, dr() < 0.6 ? K.eq : K.waves, dr(), color(pick(L.cols)), color(pick(L.cols))), cx, cz, yaw, 0, y, z + 0.17);
        reserve(-sw / 2 - 0.4, sw / 2 + 0.4, y - sh / 2 - 0.4, y + sh / 2 + 0.4);
        used = true;
      }
    }
    // ビートの光の棒（縦に3〜5本。同じ拍で光る。少しずつずらして、波のように）
    if (h > 10 && w > 4 && dr() < L.beat) {
      const n = 3 + Math.floor(dr() * 3);
      const gap = Math.min(0.9, (w - 2.6) / n);
      const bh = Math.min(top - 4.4, 5 + dr() * 10);
      const x0 = -((n - 1) * gap) / 2;
      const z = bh > 3 && gap > 0.35 ? flat(x0 - 0.3, -x0 + 0.3, 4.2, 4.2 + bh, 0.85, 0.3) : null;
      if (z != null) {
        const c = color(pick(L.cols));
        for (let i = 0; i < n; i++) place(C.pulse, pulseGeometry(new THREE.BoxGeometry(0.16, bh, 0.16), c, i * 0.06, 0), cx, cz, yaw, x0 + i * gap, 4.2 + bh / 2, z + 0.1);
        place(C.halo, halo(c, bh + 1, n * gap + 2.4, true, 0.55), cx, cz, yaw, 0, 4.2 + bh / 2, z - 0.02);
        reserve(x0 - 0.5, -x0 + 0.5, 4.0, 4.4 + bh);
        const p = worldAt(0, z + 1.5);
        lights.push({ x: p.x, z: p.z, color: c.clone(), k: 0.6, r: 7 });
        used = true;
      }
    }
  }

  if (zone === 'shogyo') {
    // しま模様のひさし（店の看板の下。歩道へ 1.2m、少し下がる）
    if (w > 2.4 && dr() < L.awning) {
      const aw = w - 0.6;
      const z = faceZ(-aw / 2, aw / 2, 2.3, 2.9, 0.55, 0.5);
      if (z != null && !sl.busy?.(mid + aw / 2, mid - aw / 2, 2.3, 2.9)) {
        const [ca, cb] = pick(L.stripes).map(color);
        const n = Math.max(3, Math.round(aw / 0.42));
        const sw = aw / n;
        const dep = 1.6;
        const ang = Math.atan2(0.4, dep);
        for (let i = 0; i < n; i++) {
          const g = new THREE.BoxGeometry(sw, 0.04, Math.hypot(dep, 0.4));
          g.rotateX(ang);
          place(C.glow, tint(g, i % 2 ? cb : ca, 1.05), cx, cz, yaw, -aw / 2 + sw / 2 + i * sw, 2.65, z + dep / 2);
          place(C.glow, tint(new THREE.BoxGeometry(sw, 0.3, 0.03), i % 2 ? cb : ca, 1.05), cx, cz, yaw, -aw / 2 + sw / 2 + i * sw, 2.32, z + dep + 0.01); // 前のたれ
        }
        const p = worldAt(0, z + 2);
        lights.push({ x: p.x, z: p.z, color: color('#fff4e0'), k: 0.9, r: 6 }); // 店先が白く明るい
      }
    }
    // 明るい店の窓（入口のまん中はあけて、左右に）
    if (w > 3.4 && dr() < L.window) {
      const ww = Math.min(w / 2 - 1.0, 1.4 + dr() * 1.6);
      for (const side of [-1, 1]) {
        if (ww < 0.9) break;
        const lx = side * (w / 2 - 0.3 - ww / 2);
        const z = flat(lx - ww / 2, lx + ww / 2, 0.5, 2.2, 0.6, 0.45);
        if (z == null) continue;
        place(C.screen, screenGeometry(ww, 1.6, K.shelves, dr(), color(pick(L.cols)), color('#ffffff')), cx, cz, yaw, lx, 1.35, z + 0.03);
        place(C.solid, tint(new THREE.BoxGeometry(ww + 0.12, 0.08, 0.08), color('#d8dde4')), cx, cz, yaw, lx, 2.2, z + 0.05);
        const p = worldAt(lx, z + 1.4);
        lights.push({ x: p.x, z: p.z, color: color('#f4fbff'), k: 0.8, r: 5 });
      }
    }
    // のぼり旗（歩道の壁ぎわに 2〜4 本）
    if (w > 3 && dr() < L.flags) {
      const n = 2 + Math.floor(dr() * 3);
      const c = color(pick(L.cols));
      const side = dr() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const lx = side * (w / 2 - 0.5 - i * 0.75);
        const z = faceZ(lx - 0.2, lx + 0.2, 0.2, 2.6, 0.5, 0.6);
        if (z == null) continue;
        place(C.solid, tint(new THREE.CylinderGeometry(0.025, 0.025, 2.6, 5), color('#c8ccd2')), cx, cz, yaw, lx, 1.3, z + 0.7);
        const fc = i % 2 ? c : color(pick(L.cols));
        place(C.glow, tint(new THREE.BoxGeometry(0.5, 1.7, 0.02), fc, 0.95), cx, cz, yaw, lx + 0.26, 1.65, z + 0.7);
        place(C.glow, tint(new THREE.BoxGeometry(0.5, 0.18, 0.025), color('#ffffff'), 1.0), cx, cz, yaw, lx + 0.26, 2.3, z + 0.7);
      }
    }
  }

  if (zone === 'odori') {
    // ニュースの流れる文字の帯（上の階）
    if (h > 10 && w > 5 && dr() < L.ticker) {
      const tw = w - 0.8;
      const y = Math.min(h - 2.0, 30);
      const z = flat(-tw / 2, tw / 2, y - 0.7, y + 0.7, 0.8, 0.3);
      if (z != null) {
        place(C.solid, tint(new THREE.BoxGeometry(tw + 0.2, 1.4, 0.2), dark), cx, cz, yaw, 0, y, z + 0.1);
        place(C.screen, screenGeometry(tw, 1.1, K.ticker, dr(), color(pick(['#ffb02a', '#ffd27a'])), color(pick(['#ffffff', '#3ad0ff']))), cx, cz, yaw, 0, y, z + 0.21);
        reserve(-tw / 2 - 0.2, tw / 2 + 0.2, y - 0.9, y + 0.9);
        used = true;
      }
    }
    // 高いビルの白い光の線（壁にそって縦に）
    if (h > 12 && w > 4.5 && dr() < L.vlines) {
      const n = Math.max(2, Math.floor(w / 3.2));
      const gap = (w - 1.2) / (n - 1);
      const c = color(pick(['#d8ecff', '#bfe6ff', '#ffe6c0']));
      for (let i = 0; i < n; i++) {
        const lx = -(w - 1.2) / 2 + i * gap;
        const y0 = 4.5;
        const y1 = Math.min(top, 70);
        const z = faceZ(lx - 0.1, lx + 0.1, y0, y1, 0.85, 0.3);
        if (z == null || busy(lx - 0.1, lx + 0.1, y0, y1)) continue;
        place(C.glow, tint(new THREE.BoxGeometry(0.14, y1 - y0, 0.14), c, 2.0), cx, cz, yaw, lx, (y0 + y1) / 2, z + 0.08);
        place(C.halo, halo(c, y1 - y0, 1.6, true, 0.4), cx, cz, yaw, lx, (y0 + y1) / 2, z - 0.02);
      }
      used = true;
    }
    // 屋上のかどの赤い航空灯（高いビル）
    if (h > 24 && dr() < L.aviation) {
      const red = color('#ff2020');
      const ph = dr() * 0.2; // となりのビルとはほとんど同じ拍で（街じゅうでゆっくり明滅）
      for (const [fx, fz] of [[-0.45, 0.4], [0.45, 0.4], [0, -0.4]]) {
        const lx = fx * w;
        const lz = fz * X.d;
        const ry = roofY(lx, lz, 0.3);
        if (ry == null) continue;
        place(C.solid, tint(new THREE.BoxGeometry(0.1, 0.9, 0.1), color('#5a6670')), cx, cz, yaw, lx, ry + 0.45, lz);
        place(C.pulse, pulseGeometry(new THREE.OctahedronGeometry(0.22, 0), red, ph, 1), cx, cz, yaw, lx, ry + 1.0, lz);
      }
    }
  }

  // 道へ突き出した縦の看板（両面。通りを歩く人に正面から見える）：音楽街は音の棒の画面、商業街は白い光る看板箱
  //  看板の縦の列（signboards.js）は外から見て右のはしなので、左のはしに付ける
  if (L.blade && h > 7 && w > 3 && dr() < L.blade) {
    const depth = 1.1 + dr() * 0.6;
    const bh = Math.min(top - 4.2, zone === 'shogyo' ? 2.6 + dr() * 3 : 3.4 + dr() * 5);
    const lx = -(w / 2 - 0.7);
    const y0 = 4.2 + dr() * 0.6;
    if (bh > 2 && !busy(lx - 0.25, lx + 0.25, y0, y0 + bh)) {
      const z = faceZ(lx - 0.3, lx + 0.3, y0, y0 + bh, 0.75, 0.45);
      if (z != null) {
        const c1 = color(pick(L.cols));
        const c2 = color(pick(L.cols));
        const kind = pick(L.bladeKinds);
        const seed = dr();
        const zc = z + 0.12 + depth / 2;
        const yc = y0 + bh / 2;
        place(C.solid, tint(new THREE.BoxGeometry(0.24, bh + 0.2, depth + 0.2), zone === 'shogyo' ? color('#c8ccd2') : dark), cx, cz, yaw, lx, yc, zc);
        for (const sgn of [1, -1]) {
          const g = screenGeometry(depth, bh, kind, seed, c1, zone === 'shogyo' ? color('#ffffff') : c2);
          g.rotateY((sgn * Math.PI) / 2);
          place(C.screen, g, cx, cz, yaw, lx + sgn * 0.13, yc, zc);
        }
        if (zone === 'ongaku') for (let y = y0; y <= y0 + bh; y += 0.5) place(C.pulse, pulseGeometry(new THREE.BoxGeometry(0.28, 0.06, 0.06), c1, (y - y0) * 0.05, 0), cx, cz, yaw, lx, y, zc + depth / 2 + 0.12);
        reserve(lx - 0.6, lx + 0.6, y0 - 0.3, y0 + bh + 0.3);
        const p = worldAt(lx, zc + 1);
        lights.push({ x: p.x, z: p.z, color: zone === 'shogyo' ? color('#eaf6ff') : c1.clone(), k: 0.7, r: 7 });
      }
    }
  }
  // 白い光る看板箱（商業街：壁の上のほう。小さめに、色の帯入り）
  if (zone === 'shogyo' && h > 7 && w > 4 && dr() < L.lightbox) {
    const bw = Math.min(w - 2.2, 2.0 + dr() * 1.4);
    const bh = 0.8 + dr() * 0.4;
    const y = Math.min(top - bh / 2 - 0.2, 5 + dr() * 6);
    const z = bw > 1.6 ? flat(-bw / 2, bw / 2, y - bh / 2, y + bh / 2) : null;
    if (z != null) {
      place(C.solid, tint(new THREE.BoxGeometry(bw + 0.1, bh + 0.1, 0.3), color('#9aa4ae')), cx, cz, yaw, 0, y, z + 0.15);
      place(C.screen, screenGeometry(bw, bh, K.lightbox, dr(), color(pick(L.cols)), color('#ffffff')), cx, cz, yaw, 0, y, z + 0.31);
      reserve(-bw / 2 - 0.3, bw / 2 + 0.3, y - bh / 2 - 0.3, y + bh / 2 + 0.3);
      const p = worldAt(0, z + 1.5);
      lights.push({ x: p.x, z: p.z, color: color('#eaf6ff'), k: 0.5, r: 6 });
    }
  }
  return used;
}
