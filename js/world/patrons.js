// =============================================================
//  店のお客さん：いろいろな種類のペンギン（penguins.js と同じモデル）が、店ごとに楽しんでいる
//  ・ライブハウス UNDERTOW：ステージの前にぎっしり。ビートに合わせてぴょんぴょん跳ねる（mosh）
//  ・クラブ ABYSS：ダンスフロアで体をゆらして踊る（dance）
//  ・カラオケ：個室で、歌う子を囲んでノリノリ（cheer）
//  ・ホストクラブ・CLUB ROUGE・スナック・バー・コンカフェ：席に座って、となりや店の子のほうを向いておしゃべり（chat / sit）
//  ・コンビニ：棚を見たり、レジに並んだり（browse）
//  座っているときは歩くアニメを止めて、ゆらゆら・きょろきょろ。店の近く（外は 35m）にいるときだけ見せて動かす
//  席は店のシーンの中の座標（stage.js の SPOTS と同じ書き方）。y は床からの高さ（ソファ・スツールの座面）
//  調整：SHOPS（席・人数・動き）、SCALE（大きさ）
// =============================================================
import * as THREE from 'three';
import { STAGE } from './stage.js';
import { SPECIES } from './penguins.js';
import { rng } from './textures.js';

const SCALE = 0.95; // 本物の大きさ × これ（外の群れは 1.25。店の中なので少し小さめ）
const NEAR = 35; // 外の店：これより遠いと見せない（m）

// 席（シーンの中の座標）。face：向く点。act：動き
//  crowd：rect [x0, z0, x1, z1] の中に n 羽 [PC, スマホ]、gap m 以上はなして並べる
const SHOPS = [
  // ライブハウス：半地下のホール。ステージ（z -10 より奥）を向いて
  { where: 'undertow', crowd: { rect: [-3.4, -8.6, 3.4, -4.4], n: [16, 8], gap: 0.8 }, face: { x: 0, z: -12 }, act: 'mosh' },
  // クラブ：DJ卓（z -12.5）の前のダンスフロア
  { where: 'abyss', crowd: { rect: [-2.6, -10.4, 2.6, -6.4], n: [11, 6], gap: 0.85 }, face: { x: 0, z: -12.5 }, act: 'dance' },
  // カラオケの個室：歌う子（画面の前）を囲んで
  {
    where: 'karaoke',
    act: 'cheer',
    seats: [
      { x: -1.25, z: -15.2, face: { x: 0, z: -17.5 } },
      { x: 2.4, z: -15.8, face: { x: 0, z: -17.5 } },
      { x: 2.5, z: -13.6, face: { x: 0, z: -17.5 } },
    ],
  },
  // ホストクラブ：丸いボックス席の、ソファ（外側の弧）に座る。テーブルのまん中を向く
  {
    where: 'hostclub',
    act: 'chat',
    y: 0.42,
    seats: [
      ...arc(-2.75, -3.45, 1.3, [160, 205]),
      ...arc(-2.75, 0.3, 1.3, [185]),
      ...arc(2.6, -3.45, 1.3, [-10]),
      ...arc(2.6, 0.2, 1.3, [20, -25]),
    ],
  },
  // CLUB ROUGE：壁ぎわのソファに座って、テーブル（とキャストの子）のほうを向く
  {
    where: 'rouge',
    act: 'chat',
    y: 0.42,
    seats: [
      { x: -3.15, z: -3.0, face: { x: 0, z: -3.0 } },
      { x: -3.15, z: 1.3, face: { x: 0, z: 1.0 } },
      { x: 3.15, z: -2.4, face: { x: 0, z: -2.4 } },
      { x: 3.15, z: 0.6, face: { x: 0, z: 0.6 } },
      { x: 3.15, z: 1.6, face: { x: 0, z: 1.2 } },
    ],
  },
  // バー Nocturne：カウンターのスツール（まん中はバーテンダーの子の席なので、両はし）
  {
    where: 'nocturne',
    act: 'sit',
    y: 0.68,
    seats: [
      { x: -3.15, z: 1.0, face: { x: -3.15, z: -2 } },
      { x: -1.95, z: 1.0, face: { x: -1.6, z: -2 } },
      { x: 2.9, z: 1.0, face: { x: 2.6, z: -2 } },
    ],
  },
  // コンカフェ：左の丸テーブルの椅子と、右のカウンターのスツール
  {
    where: 'concafe',
    act: 'chat',
    seats: [
      { x: -1.95, z: -6.7, y: 0.45, face: { x: -2.7, z: -6.6 } },
      { x: -1.95, z: -4.25, y: 0.45, face: { x: -2.7, z: -4.6 } },
      { x: 1.5, z: -6.0, y: 0.62, face: { x: 3, z: -6.0 } },
      { x: 1.5, z: -3.95, y: 0.62, face: { x: 3, z: -3.95 } },
    ],
  },
  // コンビニ：棚の前と、レジの前
  {
    where: 'konbini',
    act: 'browse',
    seats: [
      { x: -1.45, z: -1.6, face: { x: -3, z: -1.6 } },
      { x: 1.45, z: 0.3, face: { x: 3, z: 0.3 } },
      { x: 0.35, z: 2.45, face: { x: 2, z: 2.45 } },
    ],
  },
  // スナック花月（店の中）：カウンターのスツールと、右のボックス席のソファ
  {
    where: 'snack',
    act: 'chat',
    seats: [
      { x: -0.82, z: -2.0, y: 0.6, face: { x: -2.4, z: -1.8 } },
      { x: -0.82, z: 0.0, y: 0.6, face: { x: -2.4, z: -0.2 } },
      { x: 2.35, z: -1.2, y: 0.42, face: { x: 1.1, z: -1.2 } },
      { x: 2.35, z: 1.4, y: 0.42, face: { x: 1.1, z: 1.4 } },
    ],
  },
];

// 丸いボックス席のソファの席（テーブルのまん中 cx, cz・半径 r、角度は度。0 = +x、90 = +z）
function arc(cx, cz, r, degs) {
  return degs.map((d) => {
    const a = (d * Math.PI) / 180;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, face: { x: cx, z: cz } };
  });
}

// 動きごとの決まり：anim 歩くアニメの速さ（0 = 止める）、hop 跳ねる高さ、bps 1秒に何回、sway 左右のゆれ、look きょろきょろ
const ACTS = {
  mosh: { anim: 1.5, hop: 0.22, bps: 2.1, sway: 0.08, look: 0.15 },
  dance: { anim: 1.1, hop: 0.07, bps: 2.07, sway: 0.16, look: 0.6, turn: true },
  cheer: { anim: 0.9, hop: 0.08, bps: 1.6, sway: 0.12, look: 0.3 },
  chat: { anim: 0, hop: 0, bps: 0, sway: 0.05, look: 0.55 },
  sit: { anim: 0, hop: 0, bps: 0, sway: 0.04, look: 0.4 },
  browse: { anim: 0, hop: 0, bps: 0, sway: 0.03, look: 0.35, lean: 0.12 },
};

// 骨つきのモデルを複製する（penguins.js と同じ）
function cloneSkinned(source) {
  const clone = source.clone(true);
  const pairs = new Map();
  const walk = (a, b) => {
    pairs.set(a, b);
    for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]);
  };
  walk(source, clone);
  for (const [a, b] of pairs) {
    if (!a.isSkinnedMesh) continue;
    b.bind(new THREE.Skeleton(a.skeleton.bones.map((bn) => pairs.get(bn)), a.skeleton.boneInverses), a.bindMatrix);
  }
  return clone;
}

export function buildPatrons(scene, { mobile = false, penguins } = {}) {
  const r = rng(5150);
  const rand = (a, b) => a + r() * (b - a);
  const M = mobile ? 1 : 0;
  const group = new THREE.Group();
  group.name = 'patrons';
  scene.add(group);
  const shops = []; // { S, view, loc, members: [...] }
  let ready = false;

  // crowd の席：rect の中の歩ける所に、gap 以上はなして
  function crowdSeats(S, view, nav) {
    const [x0, z0, x1, z1] = S.crowd.rect;
    const n = S.crowd.n[M];
    const out = [];
    for (let t = 0; t < 600 && out.length < n; t++) {
      const x = rand(x0, x1);
      const z = rand(z0, z1);
      if (nav && nav.sdAt(x, z) < 0.3) continue;
      if (out.some((q) => Math.hypot(q.x - x, q.z - z) < S.crowd.gap)) continue;
      out.push({ x, z, face: S.face });
    }
    return out;
  }

  function place(src) {
    for (const S of SHOPS) {
      const E = STAGE.embeds[S.where];
      const L = STAGE.locs[S.where];
      const view = E?.view || L?.view;
      if (!view) continue;
      const nav = view.nav;
      const seats = S.seats || crowdSeats(S, view, nav);
      const shop = { S, view, indoor: !E, center: view.world(0, 0), members: [] };
      for (const st of seats) {
        const sp = SPECIES[Math.floor(r() * SPECIES.length)];
        const P = src[`${sp.id}_walk`];
        if (!P) continue;
        const holder = new THREE.Group();
        holder.rotation.order = 'YXZ';
        const w = view.world(st.x, st.z);
        const f = view.world(st.face.x, st.face.z);
        // 座面の高さ：歩ける範囲の地図にソファの座面が床として入っていればそれ、入っていなければ部屋の床 + y
        const here = view.floorAt(w.x, w.z);
        let room = here;
        for (let a = 0; a < 8; a++) {
          const q = view.world(st.x + Math.cos(a * 0.785) * 1.1, st.z + Math.sin(a * 0.785) * 1.1);
          room = Math.min(room, view.floorAt(q.x, q.z));
        }
        const y = Math.max(here, room + (st.y ?? S.y ?? 0));
        holder.position.set(w.x, y, w.z);
        const obj = cloneSkinned(P.scene);
        obj.traverse((o) => {
          if (o.isMesh) o.frustumCulled = false;
        });
        obj.scale.setScalar(SCALE * rand(0.92, 1.06));
        holder.add(obj);
        group.add(holder);
        const mixer = new THREE.AnimationMixer(obj);
        const act = mixer.clipAction(P.clip);
        act.play();
        act.time = r() * P.clip.duration;
        const A = ACTS[S.act];
        act.timeScale = A.anim * rand(0.9, 1.1);
        mixer.update(0);
        shop.members.push({
          holder,
          mixer,
          act,
          A,
          y,
          yaw: Math.atan2(f.x - w.x, f.z - w.z),
          ph: r() * 6.28,
          bps: A.bps * (S.act === 'mosh' ? 1 : rand(0.97, 1.03)),
          look: 0,
          lookTo: 0,
          lookT: rand(1, 5),
        });
      }
      holderVisible(shop, false);
      shops.push(shop);
    }
    console.info(`[patrons] お客さん ${shops.reduce((s, x) => s + x.members.length, 0)} 羽（${shops.length} 店）`);
  }
  function holderVisible(shop, v) {
    shop.visible = v;
    for (const m of shop.members) m.holder.visible = v;
  }

  // ペンギンのモデルは penguins.js が読みこんだものを使う（同じファイルを2回読まない）
  const loading = (penguins?.loading || Promise.resolve())
    .then(() => {
      if (!penguins?.src) return;
      place(penguins.src);
      ready = true;
    })
    .catch((e) => console.warn('[patrons] お客さんを置けませんでした', e));

  return {
    group,
    get ready() {
      return ready;
    },
    loading,
    shops,
    // 毎フレーム：近くの店のお客さんだけ見せて動かす
    update(t, dt, cam, active) {
      if (!ready) return;
      for (const shop of shops) {
        const on = shop.indoor ? active === shop.S.where : active === 'outdoor' && Math.hypot(cam.x - shop.center.x, cam.z - shop.center.z) < NEAR;
        if (on !== shop.visible) holderVisible(shop, on);
        if (!on) continue;
        for (const m of shop.members) {
          const A = m.A;
          if (A.anim) m.mixer.update(dt);
          // 跳ねる：ビートの山で床を離れる（mosh はみんなほぼ同じビートで、少しずつずれる）
          const beat = A.bps ? Math.abs(Math.sin(Math.PI * m.bps * t + m.ph * (shop.S.act === 'mosh' ? 0.15 : 1))) : 0;
          m.holder.position.y = m.y + A.hop * Math.pow(beat, 1.5);
          // きょろきょろ：ときどき、向きを少し変える
          m.lookT -= dt;
          if (m.lookT <= 0) {
            m.lookTo = (r() * 2 - 1) * A.look;
            m.lookT = rand(1.5, 5);
          }
          m.look += (m.lookTo - m.look) * Math.min(1, dt * 2.5);
          const turn = A.turn ? Math.sin(t * 0.9 + m.ph) * 0.5 : 0;
          m.holder.rotation.set(A.lean || 0, m.yaw + m.look + turn, Math.sin(t * (A.bps ? m.bps * Math.PI * 0.5 : 0.8) + m.ph) * A.sway);
        }
      }
    },
  };
}
