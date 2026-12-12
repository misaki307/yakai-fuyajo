// =============================================================
//  ペンギン（models/penguins/ ＝ Yakai_Penguins.blend を tools/penguins_to_glb.py で書き出したもの）
//  8種類：コウテイ・キング・ジェンツー・アデリー・ヒゲ・フンボルト・イワトビ・コガタ。歩く形と泳ぐ形（骨の動きのループつき）
//  ・泳ぐ群れ：同じ種類の 3〜5 羽が、通りの上を道にそってすいすい泳ぐ。いくつかの群れは自分の近くにいる（遠くなると、見えないところで近くへ）
//  ・海底のコロニー：同じ種類の 3〜6 羽が、ひらけた海底でよちよち歩いたり、立ち止まったり
//  ・エサ：近く（泳ぐ子 32m・歩く子 22m）の 2〜3 羽が気づいて、泳いで食べにくる（歩いていた子も泳ぎだす）。
//    食べたら、なついてしばらくダイバーのとなりを泳ぐ（buddy.js）。ときどきダイバーのまわりをくるっと1周。
//    時間がたつと、群れ・コロニーへ帰る（歩く子は、着いたらまた歩く）
//  外だけ。読みこみは潜ったあと、裏で（最初の読みこみを重くしない）。遠い子は描かない・動かさない
//  調整：SPECIES（名前・数の重み）、GROUPS / COLONIES（群れ・コロニーの数）、SCALE（大きさ）
//  ためすとき：YAKAI.penguins.come()（いちばん近い群れを自分のそばへ）
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { embedAt } from './stage.js';
import { loadGLTF } from './glbCache.js';
import { toRetroMaterial } from '../creatures/creature.js';
import { rng } from './textures.js';
import { BUDDY, BUDDY_TIME, BUDDY_CALL, newSeat, seatPos, catchUp, notify, lostBuddy, resetChase } from '../game/buddy.js';

export const SPECIES = [
  { id: 'emperor', name: 'コウテイペンギン', w: 1 },
  { id: 'king', name: 'キングペンギン', w: 1 },
  { id: 'gentoo', name: 'ジェンツーペンギン', w: 1.2 },
  { id: 'adelie', name: 'アデリーペンギン', w: 1.2 },
  { id: 'chinstrap', name: 'ヒゲペンギン', w: 1 },
  { id: 'humboldt', name: 'フンボルトペンギン', w: 1 },
  { id: 'rockhopper', name: 'イワトビペンギン', w: 1 },
  { id: 'little', name: 'コガタペンギン', w: 0.8 },
];
const GROUPS = [9, 4]; // 泳ぐ群れ [PC, スマホ]（うち NEAR 個は自分の近く）
const NEAR = 3;
const COLONIES = [5, 3]; // 海底のコロニー
const SCALE = 1.25; // 本物の大きさ × これ（小さい種類も水の中で見えるように）
const VIEW = 90; // これより遠い子は描かない
const NOTICE = { swim: 32, walk: 22 };

// 骨つきのモデルを複製する（形・材質は共有、骨は新しく）。three の SkeletonUtils.clone と同じこと（同梱していないので）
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
    const bones = a.skeleton.bones.map((bn) => pairs.get(bn));
    b.bind(new THREE.Skeleton(bones, a.skeleton.boneInverses), a.bindMatrix);
  }
  return clone;
}

const groundY = (x, z) => (TOWN.isInPlaza(x, z) ? 0.25 : TOWN.seabedY(x, z));

export function buildPenguins(scene, { mobile = false } = {}) {
  const r = rng(3113);
  const rand = (a, b) => a + r() * (b - a);
  const M = mobile ? 1 : 0;
  const group = new THREE.Group();
  group.name = 'penguins';
  scene.add(group);
  const birds = [];
  const groups = [];
  const colonies = [];
  let ready = false;
  const src = {}; // `${種類}_${walk|swim}` → { scene, clip }

  const pickSpecies = () => {
    const tot = SPECIES.reduce((s, x) => s + x.w, 0);
    let k = r() * tot;
    for (const s of SPECIES) if ((k -= s.w) <= 0) return s;
    return SPECIES[0];
  };
  const district = (x, z) => TOWN.DISTRICTS.reduce((a, b) => (Math.hypot(b.cx - x, b.cz - z) < Math.hypot(a.cx - x, a.cz - z) ? b : a));
  const openSpot = (x, z, wall) => TOWN.heightAt(x, z) === 0 && TOWN.distAt(x, z) > wall && !embedAt(x, z, 3) && !TOWN.isInPlaza(x, z) && (!TOWN.HUB.ready || Math.hypot(x - TOWN.HUB.x, z - TOWN.HUB.z) > TOWN.HUB.r + 4);

  // ---------- 1羽を組み立てる（形は読みこみのあと） ----------
  function makeModel(sp, kind) {
    const S = src[`${sp.id}_${kind}`];
    const obj = cloneSkinned(S.scene);
    obj.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false; // 骨で動くので、元の箱では切らない（遠い子は holder ごと隠す）
      }
    });
    const inner = new THREE.Group();
    inner.add(obj);
    if (kind === 'swim') inner.rotation.y = -Math.PI / 2; // 頭（+x）を +z へ
    inner.scale.setScalar(SCALE);
    const mixer = new THREE.AnimationMixer(obj);
    const act = mixer.clipAction(S.clip);
    act.play();
    act.time = r() * S.clip.duration;
    return { inner, mixer, act };
  }
  function setSwim(b, on) {
    if (b.swim === on && (on ? b.sw : b.wk)) return;
    b.swim = on;
    if (on && !b.sw) {
      b.sw = makeModel(b.sp, 'swim');
      b.holder.add(b.sw.inner);
    }
    if (b.sw) b.sw.inner.visible = on;
    if (b.wk) b.wk.inner.visible = !on;
  }
  function addBird(sp, x, y, z, walker) {
    const holder = new THREE.Group();
    holder.rotation.order = 'YXZ';
    holder.position.set(x, y, z);
    group.add(holder);
    const b = { sp, holder, pos: holder.position, vel: new THREE.Vector3(), yaw: r() * 6.28, pitch: 0, swim: !walker, walker, mode: walker ? 'colony' : 'group', ph: r() * 6.28, off: new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)), wait: rand(0, 4), goal: null };
    if (walker) {
      b.wk = makeModel(sp, 'walk');
      holder.add(b.wk.inner);
    } else {
      b.sw = makeModel(sp, 'swim');
      holder.add(b.sw.inner);
    }
    birds.push(b);
    return b;
  }

  // ---------- 置く ----------
  function place() {
    // 泳ぐ群れ
    for (let g = 0; g < GROUPS[M]; g++) {
      const near = g < NEAR;
      const d = near ? district(TOWN.START.x, TOWN.START.z) : TOWN.DISTRICTS[Math.floor(r() * TOWN.DISTRICTS.length)];
      const p = TOWN.randomRoadPoint(d, r);
      const G = { pos: new THREE.Vector3(p.x, rand(3, 7), p.z), route: [], speed: rand(2.6, 3.6), near, members: [], d, y: rand(3, 7) };
      const sp = pickSpecies();
      const n = 3 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const b = addBird(sp, G.pos.x + rand(-2, 2), G.pos.y + rand(-0.5, 0.5), G.pos.z + rand(-2, 2), false);
        b.G = G;
        b.off.set(rand(-2.2, 2.2), rand(-0.8, 0.8), rand(-2.2, 2.2));
        G.members.push(b);
      }
      groups.push(G);
    }
    // 海底のコロニー（1つはスタート地点の近く）
    for (let c = 0; c < COLONIES[M]; c++) {
      let x = 0, z = 0, ok = false;
      for (let t = 0; t < 200 && !ok; t++) {
        if (c === 0) {
          const a = r() * 6.28, s = rand(25, 60);
          x = TOWN.START.x + Math.cos(a) * s;
          z = TOWN.START.z + Math.sin(a) * s;
        } else {
          const p = TOWN.randomTownPoint(r);
          x = p.x + rand(-6, 6);
          z = p.z + rand(-6, 6);
        }
        ok = openSpot(x, z, 6);
      }
      if (!ok) continue;
      const C = { x, z, r: rand(2.5, 4.5), members: [] };
      const sp = pickSpecies();
      const n = 3 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const a = r() * 6.28, s = Math.sqrt(r()) * C.r;
        const px = x + Math.cos(a) * s, pz = z + Math.sin(a) * s;
        const b = addBird(sp, px, groundY(px, pz), pz, true);
        b.C = C;
        C.members.push(b);
      }
      colonies.push(C);
    }
    console.info(`[penguins] 泳ぐ群れ ${groups.length}・海底のコロニー ${colonies.length}、ぜんぶで ${birds.length} 羽`);
  }

  // ---------- 読みこみ（裏で） ----------
  const loading = Promise.all(
    SPECIES.flatMap((sp) =>
      ['walk', 'swim'].map((kind) =>
        loadGLTF(`models/penguins/${sp.id}_${kind}.glb`).then((g) => {
          g.scene.traverse((o) => {
            if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(toRetroMaterial) : toRetroMaterial(o.material);
          });
          src[`${sp.id}_${kind}`] = { scene: g.scene, clip: g.animations[0] };
        }),
      ),
    ),
  )
    .then(() => {
      place();
      ready = true;
    })
    .catch((e) => console.warn('[penguins] 読みこめませんでした', e));

  // ---------- 動き ----------
  const tv = new THREE.Vector3();
  const dv = new THREE.Vector3();
  let routeBudget = 1;
  // to へ向かって泳ぐ（速さ spd）。建物の中には入らない（上へよける）
  function swimTo(b, to, spd, dt, stiff = 2.5) {
    dv.copy(to).sub(b.pos);
    const d = dv.length();
    if (d > 1e-4) dv.multiplyScalar(Math.min(spd, d * 2) / d);
    b.vel.lerp(dv, 1 - Math.exp(-dt * stiff));
    b.pos.addScaledVector(b.vel, dt);
    const top = TOWN.heightAt(b.pos.x, b.pos.z);
    if (top > 0 && b.pos.y < top + 0.6) b.pos.y += Math.min(top + 0.6 - b.pos.y, 6 * dt);
    b.pos.y = Math.max(b.pos.y, groundY(b.pos.x, b.pos.z) + 0.4);
    return d;
  }
  function startBuddy(b) {
    b.mode = 'buddy';
    b.buddyT = rand(BUDDY_TIME[0], BUDDY_TIME[1]);
    b.seat = newSeat(r, 1.15);
    resetChase(b);
    b.loopT = 0;
    b.loopIn = rand(6, 12);
  }
  function goHome(b) {
    b.mode = 'return';
    b.food = null;
    b.eating = false;
  }
  function updateGroup(G, dt, cam) {
    // 自分の近くの群れ：遠く（霧の向こう）へ離れたら、見えないところで自分の近くへ
    if (G.near && cam && Math.hypot(G.pos.x - cam.x, G.pos.z - cam.z) > 160 && G.members.every((b) => b.mode === 'group')) {
      const d = district(cam.x, cam.z);
      for (let t = 0; t < 10; t++) {
        const p = TOWN.randomRoadPoint(d, r);
        const dd = Math.hypot(p.x - cam.x, p.z - cam.z);
        if (dd > 70 && dd < 120) {
          dv.set(p.x - G.pos.x, 0, p.z - G.pos.z);
          G.pos.add(dv);
          for (const b of G.members) b.pos.add(dv);
          G.route.length = 0;
          break;
        }
      }
    }
    if (!G.route.length) {
      if (routeBudget > 0) {
        routeBudget--;
        const d = G.near && cam ? district(cam.x, cam.z) : r() < 0.3 ? TOWN.DISTRICTS[Math.floor(r() * TOWN.DISTRICTS.length)] : G.d;
        G.d = d;
        G.route = TOWN.roadRoute(G.pos, TOWN.randomRoadPoint(d, r)).slice(0, 10);
        G.y = rand(2.5, 8);
      }
      return;
    }
    const g = G.route[0];
    dv.set(g.x - G.pos.x, 0, g.z - G.pos.z);
    const d = dv.length();
    if (d < 1) G.route.shift();
    else G.pos.addScaledVector(dv, Math.min(d, G.speed * dt) / d);
    G.pos.y += (Math.max(G.y, groundY(G.pos.x, G.pos.z) + 1.5) - G.pos.y) * Math.min(1, dt * 0.6);
  }

  function updateBird(b, t, dt, cam) {
    switch (b.mode) {
      case 'group': {
        const G = b.G;
        const a = t * 0.25 + b.ph;
        tv.set(G.pos.x + b.off.x * Math.cos(a) - b.off.z * Math.sin(a), G.pos.y + b.off.y + Math.sin(t * 1.4 + b.ph) * 0.45, G.pos.z + b.off.x * Math.sin(a) + b.off.z * Math.cos(a));
        swimTo(b, tv, G.speed * 1.6 + 1, dt, 2);
        break;
      }
      case 'colony': {
        // よちよち：ときどき近くへ歩いて、立ち止まる
        const C = b.C;
        if (b.wait > 0) {
          b.wait -= dt;
          b.vel.multiplyScalar(Math.exp(-dt * 6));
          if (b.wait <= 0) {
            const a = r() * 6.28, s = Math.sqrt(r()) * C.r;
            b.goal = { x: C.x + Math.cos(a) * s, z: C.z + Math.sin(a) * s };
          }
        } else if (b.goal) {
          dv.set(b.goal.x - b.pos.x, 0, b.goal.z - b.pos.z);
          const d = dv.length();
          if (d < 0.15) {
            b.goal = null;
            b.wait = rand(2, 7);
          } else b.vel.copy(dv).multiplyScalar(Math.min(0.38 * SCALE, d) / d);
        } else b.wait = rand(1, 3);
        b.pos.x += b.vel.x * dt;
        b.pos.z += b.vel.z * dt;
        b.pos.y = groundY(b.pos.x, b.pos.z);
        break;
      }
      case 'food': {
        const f = b.food;
        if (!f || f.removed || f.eaten || b.foodT > 30) {
          if (b.ate > 0.8 && BUDDY.active && cam && b.pos.distanceTo(BUDDY.pos) < BUDDY_CALL) {
            startBuddy(b);
            if (!f?.penguinNoted) {
              if (f) f.penguinNoted = true;
              notify('penguin', b.sp.name);
            }
          } else goHome(b);
          break;
        }
        b.foodT += dt;
        const fp = f.mesh.position;
        const a = t * 2.2 * b.dir + b.ph;
        const rr = 0.55 + 0.2 * Math.sin(t * 3 + b.ph);
        tv.set(fp.x + Math.cos(a) * rr, fp.y + 0.15 + Math.sin(t * 4 + b.ph) * 0.1, fp.z + Math.sin(a) * rr);
        swimTo(b, tv, b.eating ? 2 : 7, dt, b.eating ? 5 : 3);
        const d = b.pos.distanceTo(fp);
        b.eating = d < 1.1;
        if (b.eating) b.ate += dt;
        break;
      }
      case 'buddy': {
        b.buddyT -= dt;
        if (b.buddyT <= 0 || !BUDDY.active || lostBuddy(b, b.pos.distanceTo(BUDDY.pos), dt)) {
          goHome(b);
          break;
        }
        // ときどき、ダイバーのまわりをくるっと1周
        let extra = 0;
        b.loopIn -= dt;
        if (b.loopIn <= 0 && b.loopT <= 0) {
          b.loopT = 2.4;
          b.loopIn = rand(9, 16);
        }
        if (b.loopT > 0) {
          b.loopT -= dt;
          extra = (1 - Math.max(0, b.loopT) / 2.4) * Math.PI * 2 * Math.sign(b.seat.ang);
        }
        seatPos(tv, b.seat, t, extra);
        if (TOWN.heightAt(tv.x, tv.z) > tv.y - 0.5) tv.lerp(BUDDY.pos, 0.8);
        swimTo(b, tv, catchUp(b.pos.distanceTo(tv), b.caught ? 11 : 15) + (b.loopT > 0 ? 3 : 0), dt, 3);
        break;
      }
      case 'return': {
        if (b.walker) {
          const C = b.C;
          tv.set(C.x + b.off.x, groundY(C.x, C.z) + 0.3, C.z + b.off.z);
          const d = swimTo(b, tv, 4, dt);
          if (d < 1.2) {
            setSwim(b, false);
            b.mode = 'colony';
            b.vel.set(0, 0, 0);
            b.wait = rand(1, 3);
            b.pitch = 0;
          }
        } else {
          const G = b.G;
          tv.copy(G.pos).add(b.off);
          const d = swimTo(b, tv, Math.max(5, G.speed * 2), dt);
          if (d < 3) b.mode = 'group';
        }
        break;
      }
    }
    // 向き：進む向きへ。泳ぐ子は上下にも
    const vh = Math.hypot(b.vel.x, b.vel.z);
    if (vh > 0.05) {
      let dy = Math.atan2(b.vel.x, b.vel.z) - b.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      b.yaw += dy * Math.min(1, dt * (b.swim ? 5 : 4));
    } else if (b.mode === 'buddy') {
      let dy = Math.atan2(BUDDY.fwd.x, BUDDY.fwd.z) - b.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      b.yaw += dy * Math.min(1, dt * 2);
    }
    const wantP = b.swim ? THREE.MathUtils.clamp(Math.atan2(b.vel.y, vh + 0.3), -0.7, 0.7) : 0;
    b.pitch += (wantP - b.pitch) * Math.min(1, dt * 4);
    b.holder.rotation.set(-b.pitch, b.yaw, b.swim ? Math.sin(t * 1.3 + b.ph) * 0.12 : 0);
    // 骨の動き：泳ぐ速さ・歩いているかで速さを変える
    const sp = b.vel.length();
    if (b.swim && b.sw) b.sw.act.timeScale = 0.7 + Math.min(1.6, sp * 0.22);
    if (!b.swim && b.wk) b.wk.act.timeScale = sp > 0.05 ? 1 : 0;
  }

  return {
    group,
    birds,
    get ready() {
      return ready;
    },
    loading,
    src, // 読みこんだモデル（店のお客さん patrons.js も使う）
    // エサ：近くの 2〜3 羽が食べにくる
    callToFood(food, at = null) {
      if (!ready) return [];
      const p = at || food.mesh.position;
      const cand = birds
        .filter((b) => ['group', 'colony', 'buddy', 'return'].includes(b.mode))
        .map((b) => ({ b, d: b.pos.distanceTo(p) }))
        .filter(({ b, d }) => d < (b.walker && b.mode === 'colony' ? NOTICE.walk : NOTICE.swim))
        .sort((x, y) => x.d - y.d);
      const n = 2 + (r() < 0.5 ? 1 : 0);
      const out = [];
      for (const { b } of cand.slice(0, n)) {
        b.mode = 'food';
        b.food = food;
        b.foodT = 0;
        b.ate = 0;
        b.eating = false;
        b.dir = r() < 0.5 ? -1 : 1;
        if (b.walker) {
          setSwim(b, true);
          b.pos.y += 0.3;
        }
        out.push(b);
      }
      return out;
    },
    // エサのそばで食べているペンギンの数
    eatersOf(food) {
      let n = 0;
      for (const b of birds) if (b.food === food && b.eating) n++;
      return n;
    },
    // ためす用：いちばん近い群れを、自分のそばへ
    come() {
      if (!ready || !groups.length) return null;
      const G = groups.reduce((a, b) => (a.pos.distanceTo(BUDDY.pos) < b.pos.distanceTo(BUDDY.pos) ? a : b));
      dv.copy(BUDDY.pos).addScaledVector(BUDDY.fwd, 8).sub(G.pos);
      dv.y = BUDDY.pos.y + 1 - G.pos.y;
      G.pos.add(dv);
      for (const b of G.members) b.pos.add(dv);
      G.route.length = 0;
      return G.members[0].sp.name;
    },
    update(t, dt, cam, visible) {
      group.visible = visible && ready;
      if (!ready || !visible) {
        // 外にいないあいだは、一緒に泳いでいた子も帰る
        for (const b of birds) if (b.mode === 'buddy' || b.mode === 'food') goHome(b);
        return;
      }
      dt = Math.min(dt, 0.05);
      routeBudget = 1;
      for (const G of groups) updateGroup(G, dt, cam);
      for (const b of birds) {
        const near = b.mode !== 'group' && b.mode !== 'colony';
        const d = Math.hypot(b.pos.x - cam.x, b.pos.z - cam.z);
        b.holder.visible = d < VIEW;
        if (!b.holder.visible && !near) {
          // 遠い子：群れについていくだけ（形は動かさない）
          if (b.mode === 'group') b.pos.copy(b.G.pos).add(b.off);
          continue;
        }
        updateBird(b, t, dt, cam);
        if (b.holder.visible) (b.swim ? b.sw : b.wk)?.mixer.update(dt);
      }
    },
  };
}
