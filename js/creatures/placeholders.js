// =============================================================
//  仮モデル（Tripo→BlenderのGLBができるまでの代役）
//  ざっくりしたシルエットだけ作る。前は +Z 向き。
//  wiggles に「揺らす部品」を登録しておくと、自動で動く。
// =============================================================
import * as THREE from 'three';

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
const glow = (color, k = 2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

function sphere(r, color, sx = 1, sy = 1, sz = 1, seg = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)), typeof color === 'string' ? mat(color) : color);
  m.scale.set(sx, sy, sz);
  return m;
}
function box(w, h, d, color) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color) : color);
}
function cone(r, h, color, seg = 6) {
  return new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), typeof color === 'string' ? mat(color) : color);
}
// 回転の中心（関節）になるグループ
function pivot(parent, x, y, z) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  parent.add(p);
  return p;
}
const W = (obj, ax, amp, f, ph = 0) => ({ obj, ax, amp, f, ph, base: obj.rotation[ax] });

// 触手（関節が連なった鎖）
function tentacle(parent, { segs = 4, len = 0.5, rad = 0.14, color, wiggles, ax = 'x', amp = 0.35, f = 1.2, ph = 0 }) {
  let p = parent;
  for (let i = 0; i < segs; i++) {
    const j = new THREE.Group();
    if (i > 0) j.position.y = -len;
    p.add(j);
    const rr = rad * (1 - i / (segs + 1));
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr * 0.8, len, 5), mat(color));
    seg.position.y = -len / 2;
    j.add(seg);
    wiggles.push(W(j, ax, amp * (0.5 + i * 0.25), f, ph + i * 0.6));
    p = j;
  }
}

function eye(parent, x, y, z, r = 0.12) {
  const e = sphere(r, '#ffffff', 1, 1, 1, 6);
  e.position.set(x, y, z);
  const p = sphere(r * 0.55, '#111111', 1, 1, 1, 5);
  p.position.set(0, 0, r * 0.7);
  e.add(p);
  parent.add(e);
  return e;
}

// ---------------- 体の型ごとの作り方 ----------------
const BUILDERS = {
  // タクシー亀：甲羅がタクシーの車体
  turtle(c) {
    const root = new THREE.Group();
    const w = [];
    const shell = sphere(1, c.main, 1, 0.45, 1.3);
    shell.position.y = 0.2;
    root.add(shell);
    const belly = sphere(0.95, c.sub, 1, 0.25, 1.2);
    root.add(belly);
    // 窓（黒い帯）とタクシー行灯
    const win = box(1.6, 0.2, 1.4, mat('#1b2333'));
    win.position.set(0, 0.55, -0.05);
    root.add(win);
    const lamp = box(0.5, 0.22, 0.22, glow('#fff3b0', 2.2));
    lamp.position.set(0, 0.78, 0);
    root.add(lamp);
    // タイヤ
    for (const sx of [-1, 1])
      for (const sz of [-0.7, 0.7]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 8), mat('#111'));
        t.rotation.z = Math.PI / 2;
        t.position.set(sx * 0.98, 0.05, sz);
        root.add(t);
      }
    const head = sphere(0.38, '#8fae6a');
    head.position.set(0, 0.15, 1.45);
    root.add(head);
    eye(head, 0.18, 0.12, 0.25, 0.09);
    eye(head, -0.18, 0.12, 0.25, 0.09);
    // ヒレ
    for (const sx of [-1, 1]) {
      const p = pivot(root, sx * 0.9, 0.05, 0.6);
      const fin = box(1.3, 0.08, 0.5, '#7f9d5c');
      fin.position.x = sx * 0.65;
      p.add(fin);
      w.push(W(p, 'z', 0.55 * sx, 1.6));
      const p2 = pivot(root, sx * 0.8, 0.05, -0.9);
      const fin2 = box(0.6, 0.08, 0.35, '#7f9d5c');
      fin2.position.x = sx * 0.3;
      p2.add(fin2);
      w.push(W(p2, 'z', 0.35 * sx, 1.6, 1.5));
    }
    return { root, wiggles: w };
  },

  // シロワニ：口の中にワニ
  shark(c) {
    const root = new THREE.Group();
    const w = [];
    const body = pivot(root, 0, 0, 0);
    const torso = sphere(0.55, c.main, 1, 1, 3.2);
    body.add(torso);
    const bellyM = sphere(0.5, c.sub, 0.9, 0.7, 2.9);
    bellyM.position.y = -0.18;
    body.add(bellyM);
    // 口とワニ
    const mouth = box(0.6, 0.18, 0.4, mat('#3a1010'));
    mouth.position.set(0, -0.2, 1.55);
    body.add(mouth);
    const croc = box(0.28, 0.16, 0.6, c.accent);
    croc.position.set(0, -0.12, 1.7);
    body.add(croc);
    eye(croc, 0.1, 0.1, 0.15, 0.06);
    eye(croc, -0.1, 0.1, 0.15, 0.06);
    eye(body, 0.38, 0.15, 1.2, 0.08);
    eye(body, -0.38, 0.15, 1.2, 0.08);
    const dorsal = cone(0.3, 0.8, c.main);
    dorsal.position.set(0, 0.75, 0.1);
    dorsal.rotation.x = -0.4;
    body.add(dorsal);
    for (const sx of [-1, 1]) {
      const p = pivot(body, sx * 0.45, -0.25, 0.5);
      const fin = box(0.9, 0.06, 0.4, c.main);
      fin.position.x = sx * 0.4;
      fin.rotation.z = sx * -0.4;
      p.add(fin);
      w.push(W(p, 'z', 0.2 * sx, 1));
    }
    const tail = pivot(body, 0, 0, -1.6);
    const t1 = cone(0.25, 1.0, c.main);
    t1.position.set(0, 0.4, -0.2);
    t1.rotation.x = -0.6;
    const t2 = cone(0.2, 0.6, c.main);
    t2.position.set(0, -0.3, -0.1);
    t2.rotation.x = Math.PI + 0.6;
    tail.add(t1, t2);
    w.push(W(tail, 'y', 0.45, 1.4));
    w.push(W(body, 'y', 0.08, 1.4, Math.PI));
    return { root, wiggles: w };
  },

  // キャバ嬢ウミウシ：フリル
  nudibranch(c) {
    const root = new THREE.Group();
    const w = [];
    const body = sphere(0.5, c.main, 1, 0.55, 2.2);
    body.position.y = 0.3;
    root.add(body);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = pivot(root, Math.sin(a) * 0.5, 0.3, Math.cos(a) * 1.05);
      p.rotation.y = a;
      const fr = sphere(0.28, i % 2 ? c.sub : c.main, 1.2, 0.2, 0.7, 6);
      fr.position.z = 0.15;
      p.add(fr);
      w.push(W(p, 'x', 0.35, 2.2, i * 0.9));
    }
    for (const sx of [-1, 1]) {
      const p = pivot(root, sx * 0.15, 0.55, 0.85);
      const rh = cone(0.07, 0.45, c.accent, 5);
      rh.position.y = 0.2;
      p.add(rh);
      w.push(W(p, 'z', 0.25, 1.4, sx));
    }
    // 背中のエラ（ティアラ風）
    for (let i = 0; i < 6; i++) {
      const g = cone(0.06, 0.4, c.accent, 4);
      const a = (i / 6) * Math.PI * 2;
      g.position.set(Math.sin(a) * 0.15, 0.7, -0.6 + Math.cos(a) * 0.15);
      g.rotation.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5);
      root.add(g);
    }
    eye(root, 0.15, 0.5, 1.0, 0.07);
    eye(root, -0.15, 0.5, 1.0, 0.07);
    return { root, wiggles: w };
  },

  // コンビニヤドカリ：コンビニ色の縞の殻
  hermit(c) {
    const root = new THREE.Group();
    const w = [];
    const shellG = pivot(root, 0, 0.6, -0.2);
    const shell = cone(0.75, 1.6, c.sub, 8);
    shell.rotation.x = -1.9;
    shellG.add(shell);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62 - i * 0.17, 0.08, 4, 10), mat(i === 1 ? '#2a7bd2' : c.accent));
      ring.position.set(0, 0.12 + i * 0.12, -0.3 - i * 0.38);
      ring.rotation.x = -0.35;
      shellG.add(ring);
    }
    const body = pivot(root, 0, 0, 0);
    body.userData.hideable = true;
    const head = sphere(0.38, c.main, 1, 0.8, 1);
    head.position.set(0, 0.35, 0.55);
    body.add(head);
    for (const sx of [-1, 1]) {
      const stalk = box(0.05, 0.35, 0.05, c.main);
      stalk.position.set(sx * 0.15, 0.8, 0.7);
      body.add(stalk);
      eye(body, sx * 0.15, 1.0, 0.72, 0.08);
      const claw = pivot(body, sx * 0.3, 0.25, 0.85);
      const cl = box(0.25, 0.22, 0.35, c.main);
      cl.position.z = 0.15;
      claw.add(cl);
      w.push(W(claw, 'x', 0.25, 2, sx));
      for (let k = 0; k < 2; k++) {
        const leg = pivot(body, sx * 0.35, 0.25, 0.4 - k * 0.25);
        const l = box(0.5, 0.07, 0.07, c.main);
        l.position.x = sx * 0.25;
        l.rotation.z = sx * -0.6;
        leg.add(l);
        w.push(W(leg, 'y', 0.4, 3, k * Math.PI));
      }
    }
    return { root, wiggles: w, hideable: body };
  },

  // DJシオマネキ：片方だけ大きいハサミ、DJ卓
  crab(c) {
    const root = new THREE.Group();
    const w = [];
    const shell = sphere(0.75, c.main, 1.2, 0.5, 0.85);
    shell.position.y = 0.55;
    root.add(shell);
    // ヘッドホン
    const hp = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 4, 12, Math.PI), mat('#111'));
    hp.position.set(0, 0.85, 0.1);
    root.add(hp);
    for (const sx of [-1, 1]) {
      const cup = sphere(0.16, glow(c.accent, 1.6), 1, 1, 0.6, 6);
      cup.position.set(sx * 0.55, 0.85, 0.1);
      root.add(cup);
      const stalk = box(0.05, 0.5, 0.05, c.main);
      stalk.position.set(sx * 0.25, 1.05, 0.45);
      root.add(stalk);
      eye(root, sx * 0.25, 1.32, 0.45, 0.08);
      for (let k = 0; k < 3; k++) {
        const leg = pivot(root, sx * 0.75, 0.45, 0.25 - k * 0.3);
        const l = box(0.7, 0.07, 0.07, c.main);
        l.position.set(sx * 0.32, -0.15, 0);
        l.rotation.z = sx * -0.5;
        leg.add(l);
        w.push(W(leg, 'y', 0.25, 2.5, k));
      }
    }
    // 大きいハサミ（右）でスクラッチ
    const big = pivot(root, 0.8, 0.6, 0.55);
    const arm = box(0.3, 0.3, 0.6, c.main);
    arm.position.z = 0.25;
    const claw = box(0.55, 0.6, 0.75, mat('#f2f2ff'));
    claw.position.set(0.15, 0.1, 0.7);
    big.add(arm, claw);
    w.push(W(big, 'y', 0.35, 3.2));
    const small = pivot(root, -0.7, 0.5, 0.6);
    const sc = box(0.18, 0.18, 0.35, c.main);
    sc.position.z = 0.15;
    small.add(sc);
    w.push(W(small, 'x', 0.3, 3.2, 1));
    // DJ卓とレコード
    const deck = box(1.6, 0.25, 0.5, mat('#15151d'));
    deck.position.set(0, 0.2, 1.35);
    root.add(deck);
    for (const sx of [-0.45, 0.45]) {
      const rec = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 10), glow(c.accent, 1.5));
      rec.position.set(sx, 0.35, 1.35);
      root.add(rec);
      w.push(W(rec, 'y', 3, 1.5));
    }
    return { root, wiggles: w };
  },

  // ボディガードシャコ：サングラス、パンチの構え
  mantis(c) {
    const root = new THREE.Group();
    const w = [];
    const body = pivot(root, 0, 0.35, 0);
    for (let i = 0; i < 5; i++) {
      const s = box(0.7 - i * 0.07, 0.4 - i * 0.03, 0.42, i % 2 ? c.sub : c.main);
      s.position.z = 0.6 - i * 0.42;
      body.add(s);
    }
    const tail = pivot(body, 0, 0, -1.4);
    const fan = box(0.9, 0.06, 0.4, c.sub);
    fan.position.z = -0.15;
    tail.add(fan);
    w.push(W(tail, 'x', 0.2, 1.2));
    const head = pivot(body, 0, 0.1, 0.85);
    const glasses = box(0.6, 0.14, 0.12, mat('#050505'));
    glasses.position.set(0, 0.42, 0.05);
    head.add(glasses);
    for (const sx of [-1, 1]) {
      const st = box(0.06, 0.35, 0.06, c.main);
      st.position.set(sx * 0.16, 0.25, 0);
      head.add(st);
    }
    // 捕脚（パンチする腕）
    for (const sx of [-1, 1]) {
      const p = pivot(head, sx * 0.22, -0.1, 0.1);
      const a1 = box(0.12, 0.12, 0.5, c.sub);
      a1.position.z = 0.25;
      const a2 = box(0.16, 0.16, 0.35, c.sub);
      a2.position.set(0, 0.15, 0.45);
      a2.rotation.x = -1;
      p.add(a1, a2);
      w.push(W(p, 'x', 0.2, 1.5, sx));
    }
    return { root, wiggles: w };
  },

  // ホストコウイカ：盛った髪、ヒレのスカート
  cuttlefish(c) {
    const root = new THREE.Group();
    const w = [];
    const mantle = sphere(0.6, c.main, 1, 0.75, 1.9);
    root.add(mantle);
    const back = sphere(0.55, c.sub, 0.9, 0.4, 1.7);
    back.position.y = 0.2;
    root.add(back);
    // ヒレ
    const n = 10;
    for (let i = 0; i < n; i++) {
      for (const sx of [-1, 1]) {
        const p = pivot(root, sx * 0.55, -0.05, 0.9 - (i / (n - 1)) * 1.9);
        const fin = box(0.35, 0.03, 0.22, c.main);
        fin.position.x = sx * 0.15;
        p.add(fin);
        w.push(W(p, 'z', 0.45 * sx, 3, i * 0.7));
      }
    }
    // 盛り髪
    for (let i = 0; i < 6; i++) {
      const s = cone(0.12, 0.6, c.accent, 4);
      s.position.set((i - 2.5) * 0.12, 0.6, 0.6 - i * 0.05);
      s.rotation.x = -0.9;
      s.rotation.z = (i - 2.5) * 0.12;
      root.add(s);
    }
    eye(root, 0.42, 0.15, 0.85, 0.12);
    eye(root, -0.42, 0.15, 0.85, 0.12);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = pivot(root, Math.cos(a) * 0.2, Math.sin(a) * 0.15, 1.1);
      p.rotation.x = Math.PI / 2;
      tentacle(p, { segs: 2, len: 0.25, rad: 0.07, color: c.main, wiggles: w, ax: 'z', amp: 0.4, f: 2, ph: i });
    }
    for (const sx of [-1, 1]) {
      const p = pivot(root, sx * 0.12, -0.1, 1.1);
      p.rotation.x = Math.PI / 2;
      tentacle(p, { segs: 4, len: 0.28, rad: 0.05, color: c.accent, wiggles: w, ax: 'x', amp: 0.35, f: 1.4, ph: sx });
    }
    return { root, wiggles: w };
  },

  // 酔っ払いタコ：赤い顔、8本の腕
  octopus(c) {
    const root = new THREE.Group();
    const w = [];
    const headP = pivot(root, 0, 1.25, 0);
    const head = sphere(0.7, c.main, 1, 1.15, 1);
    headP.add(head);
    w.push(W(headP, 'z', 0.12, 0.6));
    for (const sx of [-1, 1]) {
      const cheek = sphere(0.14, c.sub, 1, 0.6, 0.4, 6);
      cheek.position.set(sx * 0.4, -0.25, 0.55);
      headP.add(cheek);
      // 半目
      const lid = box(0.22, 0.05, 0.05, mat('#111'));
      lid.position.set(sx * 0.22, 0, 0.66);
      lid.rotation.z = sx * 0.2;
      headP.add(lid);
    }
    // ネクタイを頭に巻いている
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.06, 4, 12), mat('#2a4cd2'));
    tie.rotation.x = Math.PI / 2;
    tie.position.y = 0.35;
    headP.add(tie);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = pivot(root, Math.sin(a) * 0.45, 0.7, Math.cos(a) * 0.45);
      p.rotation.y = a;
      p.rotation.x = 1.0;
      tentacle(p, { segs: 4, len: 0.32, rad: 0.15, color: c.main, wiggles: w, ax: 'x', amp: 0.3, f: 0.8, ph: i * 0.8 });
    }
    return { root, wiggles: w };
  },
};

export function buildPlaceholder(data) {
  const b = BUILDERS[data.body] || BUILDERS.octopus;
  const out = b(data.colors);
  // 大きさを data.size にそろえる
  const box3 = new THREE.Box3().setFromObject(out.root);
  const size = box3.getSize(new THREE.Vector3());
  const k = data.size / Math.max(size.x, size.y, size.z);
  out.root.scale.setScalar(k);
  out.root.position.y = -box3.min.y * k; // 足元を原点に
  const holder = new THREE.Group();
  holder.add(out.root);
  return { root: holder, wiggles: out.wiggles, hideable: out.hideable, height: size.y * k };
}
