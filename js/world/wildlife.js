// =============================================================
//  野生の生き物（models/wild/ ＝ Yakai_Base_Animals-2.blend を tools/base_animals_to_glb.py で書き出したもの）
//  主役たちの「衣装なしの、ふつうの姿」14種類。街の主役・住人とは別に、海の生き物として暮らしている
//  ・回遊（cruise）：マグロの群れ・アシカのペア・ウミガメ・シーラカンス・ザトウクジラ（高いところ）が、通りの上を道にそって泳ぐ。
//    いくつかの群れは自分の近くにいる（遠くなると、見えないところで近くへ）
//  ・ラッコ（kelp）：背の高い昆布の林のてっぺんで、あおむけにぷかぷか浮かぶ（1〜3びき。林といっしょに流れでゆれる）
//  ・ただよう（hover）：コウイカ・タツノオトシゴ・オウムガイが、ひらけた海底の少し上で、ふわふわ
//  ・はう（crawl）：タコ・ヤドカリ・シオマネキ・シャコ・ウミウシが、海底をちょこちょこ歩いて、立ち止まる
//  ・エサ：近くの子が気づいて食べにくる（クジラは来ない）。食べたら、なついてしばらくダイバーのとなりを泳ぐ（buddy.js）。
//    はう子は、ダイバーの足もとをちょこちょこついてくる。時間がたつと、もとの場所へ帰る
//  外だけ。読みこみは潜ったあと、裏で（最初の読みこみを重くしない）。遠い子は描かない・動かさない
//  調整：SPECIES（大きさ size＝いちばん長いところ m、数 n、高さ y、速さ speed）
//  ためすとき：YAKAI.wildlife.come('tuna')（その種類のいちばん近い子を自分のそばへ。種類を省くと、いちばん近い子）
// =============================================================
import * as THREE from 'three';
import * as TOWN from './town.js';
import { embedAt, STAGE } from './stage.js';
import { loadGLTF } from './glbCache.js';
import { toRetroMaterial } from '../creatures/creature.js';
import { rng } from './textures.js';
import { BUDDY, BUDDY_TIME, BUDDY_CALL, newSeat, seatPos, catchUp, notify, lostBuddy, resetChase } from '../game/buddy.js';

// kind：cruise（道にそって回遊）/ hover（海底の少し上でただよう）/ crawl（海底をはう）
// homes / groups：[PC, スマホ] の数。n：1か所（1群れ）の数 [最小, 最大]。near：自分の近くにいる群れの数
// 2026-12-16「広々した場所に生き物を何匹か・ヤドカリやその他の生き物が全然いない、いろんなとこに配置して」→ すみかの数を約 2 倍に。
//   さらに、広々した空き地（TOWN.openGrounds）ごとに、2種類のすみか（近所。NEIGHBORS の重みで選ぶ）
export const SPECIES = [
  { id: 'whale', name: 'ザトウクジラ', kind: 'cruise', size: 9, groups: [2, 1], n: [1, 1], y: [16, 26], speed: 2.4, view: 190, giant: true },
  { id: 'tuna', name: 'マグロ', kind: 'cruise', size: 2.0, groups: [3, 2], n: [4, 6], y: [4, 10], speed: 4.6, near: 1, view: 120 },
  { id: 'seal', name: 'アシカ', kind: 'cruise', size: 1.9, groups: [2, 1], n: [2, 2], y: [3, 8], speed: 3.6, near: 1, view: 110, loop: true },
  { id: 'turtle', name: 'ウミガメ', kind: 'cruise', size: 1.4, groups: [3, 2], n: [1, 2], y: [3, 9], speed: 1.8, near: 1, view: 110 },
  { id: 'coelacanth', name: 'シーラカンス', kind: 'cruise', size: 1.8, groups: [2, 1], n: [1, 1], y: [1.2, 2.5], speed: 1.2, view: 100 },
  { id: 'otter', name: 'ラッコ', kind: 'kelp', size: 1.3, homes: [7, 3], n: [1, 3], speed: 0.4, view: 110, loop: true, swimModel: 'otter_swim' }, // 泳ぐときはうつぶせの形（tools/otter_swim_to_glb.py）
  { id: 'cuttlefish', name: 'コウイカ', kind: 'hover', size: 0.75, homes: [3, 2], n: [3, 4], y: [1, 3.5], speed: 0.9, view: 75 },
  { id: 'seahorse', name: 'タツノオトシゴ', kind: 'hover', size: 0.5, homes: [4, 2], n: [2, 2], y: [0.6, 2], speed: 0.3, view: 60, upright: true },
  { id: 'nautilus', name: 'オウムガイ', kind: 'hover', size: 0.55, homes: [3, 2], n: [1, 3], y: [0.8, 3], speed: 0.5, view: 65 },
  { id: 'octopus', name: 'タコ', kind: 'crawl', size: 1.2, homes: [4, 2], n: [1, 1], speed: 0.45, view: 70 },
  { id: 'hermit', name: 'ヤドカリ', kind: 'crawl', size: 0.6, homes: [7, 3], n: [3, 4], speed: 0.35, view: 60 },
  { id: 'fiddler', name: 'シオマネキ', kind: 'crawl', size: 0.5, homes: [5, 3], n: [4, 6], speed: 0.5, view: 55 },
  { id: 'mantis', name: 'シャコ', kind: 'crawl', size: 0.6, homes: [4, 2], n: [1, 1], speed: 0.7, view: 55 },
  { id: 'nudibranch', name: 'ウミウシ', kind: 'crawl', size: 0.45, homes: [5, 3], n: [3, 4], speed: 0.12, view: 50 },
  // 2026-12-18「（海の生き物 30 種の .blend の）シーラカンスとか、今このゲームで見つからない子を追加」「小魚・エビ・小さい子をもっと泳がせて。大きい魚は今のまま」
  //  → tools/sea_life_to_glb.py で書き出した 23 種（ゲームにもういる種類は書き出していない）。小さい子は少し大きめ（見つけやすく）・数を多めに
  { id: 'coela', name: 'シーラカンス', kind: 'cruise', size: 1.7, groups: [5, 2], n: [1, 2], y: [1.5, 4], speed: 1.0, near: 2, view: 100 },
  { id: 'whitetip', name: 'ヨゴレ', kind: 'cruise', size: 2.6, groups: [2, 1], n: [1, 1], y: [9, 16], speed: 3.0, view: 140 },
  { id: 'marlin', name: 'カジキ', kind: 'cruise', size: 2.8, groups: [2, 1], n: [1, 2], y: [7, 14], speed: 4.4, view: 140 },
  { id: 'eagle_ray', name: 'マダラトビエイ', kind: 'cruise', size: 2.0, groups: [3, 2], n: [1, 3], y: [4, 10], speed: 1.8, near: 1, view: 120 },
  { id: 'sunfish', name: 'マンボウ', kind: 'cruise', size: 2.2, groups: [2, 1], n: [1, 1], y: [6, 12], speed: 0.8, view: 120 },
  { id: 'barracuda', name: 'オニカマス', kind: 'cruise', size: 1.3, groups: [3, 2], n: [5, 8], y: [3, 8], speed: 3.0, near: 1, view: 110 },
  { id: 'pilot', name: 'ブリモドキ', kind: 'cruise', size: 0.5, groups: [5, 3], n: [6, 9], y: [2, 6], speed: 2.2, near: 2, view: 80 },
  { id: 'clown', name: 'カクレクマノミ', kind: 'hover', size: 0.34, homes: [12, 6], n: [3, 5], y: [0.6, 2.2], speed: 0.5, view: 55 },
  { id: 'tang', name: 'ナンヨウハギ', kind: 'hover', size: 0.42, homes: [9, 4], n: [3, 5], y: [0.8, 2.8], speed: 0.6, view: 60 },
  { id: 'butterfly', name: 'チョウチョウウオ', kind: 'hover', size: 0.36, homes: [9, 4], n: [2, 4], y: [0.8, 2.6], speed: 0.5, view: 55 },
  { id: 'boxfish', name: 'ハコフグ', kind: 'hover', size: 0.36, homes: [6, 3], n: [1, 3], y: [0.6, 2], speed: 0.35, view: 55 },
  { id: 'goldfish', name: 'キンギョ', kind: 'hover', size: 0.32, homes: [4, 2], n: [2, 4], y: [0.6, 2], speed: 0.4, view: 50 },
  { id: 'parrot', name: 'ブダイ', kind: 'hover', size: 0.6, homes: [6, 3], n: [1, 3], y: [0.8, 3], speed: 0.6, view: 65 },
  { id: 'dancer', name: 'ミカドウミウシ', kind: 'hover', size: 0.45, homes: [4, 2], n: [1, 2], y: [0.5, 1.6], speed: 0.25, view: 55 },
  { id: 'blue_octo', name: 'ヒョウモンダコ', kind: 'crawl', size: 0.38, homes: [5, 3], n: [1, 1], speed: 0.3, view: 50 },
  { id: 'nudi_blue', name: 'アオウミウシ', kind: 'crawl', size: 0.32, homes: [6, 3], n: [2, 3], speed: 0.1, view: 45 },
  { id: 'nudi_orange', name: 'オレンジウミウシ', kind: 'crawl', size: 0.32, homes: [6, 3], n: [2, 3], speed: 0.1, view: 45 },
  { id: 'nudi_mint', name: 'ミントウミウシ', kind: 'crawl', size: 0.32, homes: [6, 3], n: [2, 3], speed: 0.1, view: 45 },
  { id: 'red_crab', name: 'アカガニ', kind: 'crawl', size: 0.42, homes: [8, 4], n: [2, 4], speed: 0.45, view: 50 },
  { id: 'lobster', name: 'イセエビ', kind: 'crawl', size: 0.6, homes: [5, 3], n: [1, 2], speed: 0.35, view: 55 },
  { id: 'shrimp', name: 'エビ', kind: 'crawl', size: 0.32, homes: [12, 6], n: [4, 7], speed: 0.4, view: 45 },
  { id: 'peacock', name: 'モンハナシャコ', kind: 'crawl', size: 0.38, homes: [5, 3], n: [1, 1], speed: 0.6, view: 50 },
  { id: 'bee_shrimp', name: 'ビーシュリンプ', kind: 'crawl', size: 0.28, homes: [8, 4], n: [4, 7], speed: 0.35, view: 45 },
];
// 決まった場所に住む子（embed：stage.js のシーンの id、x・z：シーンの中の座標、n：数、r：動きまわる広さ）
// 2026-12-17「（夜海公園に）タツノオトシゴ置いて」：入口の小道のあたりと、すべり台・ブランコのまわり
const FIXED = [
  { id: 'seahorse', embed: 'kpark', x: 0, z: -2.5, n: 3, r: 2.5 },
  { id: 'seahorse', embed: 'kpark', x: -4, z: -8, n: 2, r: 2 },
  { id: 'seahorse', embed: 'kpark', x: 4.5, z: -7, n: 2, r: 2 },
];
const NOTICE = { cruise: 32, hover: 22, crawl: 14, kelp: 26 };
const KELP_MIN = 10; // ラッコが浮かぶ林の高さ（てっぺん）の下限 m // エサに気づく距離
const CRAWL_FOLLOW = 25; // はう子は、ダイバーがこれより近いときだけ、ついてくる
const CRAWL_MAX = 4.5; // はう子が追いかける、いちばん速い速さ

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

export function buildWildlife(scene, { mobile = false, seabed = null } = {}) {
  const r = rng(5821);
  const rand = (a, b) => a + r() * (b - a);
  const M = mobile ? 1 : 0;
  const group = new THREE.Group();
  group.name = 'wildlife';
  scene.add(group);
  const all = [];
  const groups = [];
  const homes = [];
  let ready = false;
  const src = {}; // 種類 → { scene, clip, H }
  let dims = {};

  const district = (x, z) => TOWN.DISTRICTS.reduce((a, b) => (Math.hypot(b.cx - x, b.cz - z) < Math.hypot(a.cx - x, a.cz - z) ? b : a));
  const openSpot = (x, z, wall) => TOWN.heightAt(x, z) === 0 && TOWN.distAt(x, z) > wall && !embedAt(x, z, 3) && !TOWN.isInPlaza(x, z) && (!TOWN.HUB.ready || Math.hypot(x - TOWN.HUB.x, z - TOWN.HUB.z) > TOWN.HUB.r + 4);

  // ---------- 1ぴきを組み立てる ----------
  // 形を 1 つ組み立てる（key：models/wild/ のファイル名）
  function makeModel(sp, key, k) {
    const S = src[key];
    const obj = cloneSkinned(S.scene);
    obj.traverse((o) => {
      if (o.isMesh) o.frustumCulled = false; // 骨で動くので、元の箱では切らない（遠い子は holder ごと隠す）
    });
    const inner = new THREE.Group();
    inner.add(obj);
    inner.rotation.y = -Math.PI / 2; // 頭（+x）を +z へ
    inner.scale.setScalar(k);
    if (sp.kind !== 'crawl') inner.position.y = -S.H * k * 0.5; // 泳ぐ子は体のまん中が位置
    const mixer = new THREE.AnimationMixer(obj);
    const act = S.clip ? mixer.clipAction(S.clip) : null;
    if (act) {
      act.play();
      act.time = r() * S.clip.duration;
    }
    return { inner, mixer, act };
  }
  function addAnimal(sp, x, y, z) {
    const holder = new THREE.Group();
    holder.rotation.order = 'YXZ';
    holder.position.set(x, y, z);
    const k = sp.size * rand(0.85, 1.15);
    const rest = makeModel(sp, sp.id, k);
    holder.add(rest.inner);
    group.add(holder);
    const a = { sp, holder, pos: holder.position, vel: new THREE.Vector3(), yaw: r() * 6.28, pitch: 0, mode: 'home', ph: r() * 6.28, off: new THREE.Vector3(), wait: rand(0, 4), goal: null, rest, swimM: null, mixer: rest.mixer, act: rest.act, k };
    all.push(a);
    return a;
  }

  // ---------- 置く ----------
  // すみかを 1 つ作る（hover / crawl）。nMax：1 か所の数の上限
  function addHome(sp, x, z, nMax = 99, nFix = 0, rad = 0) {
    const H = { sp, x, z, r: rad || (sp.kind === 'crawl' ? rand(1.5, 3) : rand(2.5, 4.5)), members: [] };
    let n = nFix || Math.min(nMax, sp.n[0] + Math.floor(r() * (sp.n[1] - sp.n[0] + 1)));
    if (mobile) n = Math.ceil(n / 2); // スマホはメモリが少ないので半分（2026-12-19、iPhone で読みこみ中に落ちる）
    for (let k = 0; k < n; k++) {
      const an = r() * 6.28, s = Math.sqrt(r()) * H.r;
      const px = x + Math.cos(an) * s, pz = z + Math.sin(an) * s;
      const a = addAnimal(sp, px, groundY(px, pz) + (sp.kind === 'hover' ? rand(sp.y[0], sp.y[1]) : 0), pz);
      a.H = H;
      a.hy = sp.kind === 'hover' ? rand(sp.y[0], sp.y[1]) : 0;
      H.members.push(a);
    }
    homes.push(H);
  }
  // 広々した空き地の「近所」：空き地ごとに 2 種類（重み。ヤドカリ・シオマネキ・ウミウシなど、はう子を多めに）
  const NEIGHBORS = { hermit: 5, fiddler: 4, nudibranch: 4, octopus: 2, mantis: 2, seahorse: 2, cuttlefish: 2, nautilus: 2, clown: 4, tang: 3, butterfly: 3, boxfish: 2, parrot: 2, shrimp: 5, bee_shrimp: 4, red_crab: 4, lobster: 2, nudi_blue: 2, nudi_orange: 2, nudi_mint: 2, blue_octo: 1, peacock: 2, dancer: 1, goldfish: 1 };
  function placeNeighbors() {
    const wide = TOWN.openGrounds(8, 30).slice().sort(() => r() - 0.5).slice(0, mobile ? 15 : 120);
    const pool = SPECIES.filter((sp) => NEIGHBORS[sp.id] && src[sp.id]);
    const tot = pool.reduce((t, sp) => t + NEIGHBORS[sp.id], 0);
    const pick = () => {
      let k = r() * tot;
      for (const sp of pool) if ((k -= NEIGHBORS[sp.id]) <= 0) return sp;
      return pool[0];
    };
    let n = 0;
    for (const w of wide) {
      const used = new Set();
      for (let h = 0; h < 2 && pool.length; h++) {
        let sp = pick();
        for (let t = 0; t < 6 && used.has(sp.id); t++) sp = pick();
        used.add(sp.id);
        for (let t = 0; t < 30; t++) {
          const an = r() * 6.28, s = rand(1, Math.max(2, Math.min(8, w.d - 4)));
          const x = w.x + Math.cos(an) * s, z = w.z + Math.sin(an) * s;
          if (!openSpot(x, z, sp.kind === 'crawl' ? 3 : 4) || homes.some((q) => Math.hypot(q.x - x, q.z - z) < 4)) continue;
          addHome(sp, x, z, 3);
          n++;
          break;
        }
      }
    }
    return n;
  }
  // 2026-12-17 ユーザー「エビやウミウシなどモブの生き物を、この広場や、いろんなエリアにいてほしい」
  // → 空き地だけでなく、中央広場（案内所）・各エリアの広場・各エリアの通りのはし（歩道ぎわ）にも、はう子・ただよう子のすみかを置く
  //   （openSpot は広場と案内所をよけるので、ここは別の判定：建物の外・シーンの外・壁から離れている）
  const STREET_KIND = { hermit: 5, fiddler: 4, nudibranch: 5, mantis: 2, octopus: 1, seahorse: 2, cuttlefish: 1, nautilus: 1, clown: 5, tang: 3, butterfly: 3, boxfish: 2, shrimp: 6, bee_shrimp: 4, red_crab: 4, lobster: 2, nudi_blue: 2, nudi_orange: 2, nudi_mint: 2, peacock: 1, blue_octo: 1 };
  function placeTownCritters() {
    const pool = SPECIES.filter((sp) => STREET_KIND[sp.id] && src[sp.id]);
    if (!pool.length) return 0;
    const tot = pool.reduce((t, sp) => t + STREET_KIND[sp.id], 0);
    const pick = () => {
      let k = r() * tot;
      for (const sp of pool) if ((k -= STREET_KIND[sp.id]) <= 0) return sp;
      return pool[0];
    };
    const free = (x, z, wall) => TOWN.heightAt(x, z) === 0 && TOWN.distAt(x, z) > wall && !embedAt(x, z, 2) && !homes.some((q) => Math.hypot(q.x - x, q.z - z) < 3.5);
    let n = 0;
    // 1) 広場と案内所：まわりに 3〜4 か所（まん中の塔・目印はよける）
    const centers = TOWN.PLAZAS.map((P) => ({ x: P.x, z: P.z, r0: 4, r1: P.size / 2 - 1.5 }));
    if (TOWN.HUB.ready) centers.push({ x: TOWN.HUB.x, z: TOWN.HUB.z, r0: Math.min(4, TOWN.HUB.r * 0.5), r1: TOWN.HUB.r + 5 });
    for (const C of centers) {
      const want = mobile ? 1 : 4;
      const used = new Set();
      for (let h = 0, t = 0; h < want && t < 80; t++) {
        let sp = pick();
        if (used.has(sp.id) && t < 40) continue;
        const an = r() * 6.28, s = rand(C.r0, C.r1);
        const x = C.x + Math.cos(an) * s, z = C.z + Math.sin(an) * s;
        if (!free(x, z, 2.5)) continue;
        used.add(sp.id);
        addHome(sp, x, z, 3, 0, rand(1.2, 2));
        h++;
        n++;
      }
    }
    // 2) エリアごとの通り：歩道ぎわ（建物から 2.5〜9m）に、1 エリア 6 か所（スマホ 3）
    for (const d of TOWN.DISTRICTS) {
      const want = mobile ? 3 : 12;
      for (let h = 0, t = 0; h < want && t < 300; t++) {
        const p = TOWN.randomRoadPoint(d, r);
        const dd = TOWN.distAt(p.x, p.z);
        if (dd < 2.5 || dd > 9 || !free(p.x, p.z, 2.2) || TOWN.inEmbed(p.x, p.z, 2)) continue;
        addHome(pick(), p.x, p.z, 3, 0, Math.min(dd - 1.2, rand(1.2, 2.2)));
        h++;
        n++;
      }
    }
    return n;
  }
  function place() {
    for (const sp of SPECIES) {
      if (!src[sp.id]) continue;
      if (sp.kind === 'cruise') {
        for (let g = 0; g < sp.groups[M]; g++) {
          const near = g < (sp.near || 0);
          const d = near ? district(TOWN.START.x, TOWN.START.z) : TOWN.DISTRICTS[Math.floor(r() * TOWN.DISTRICTS.length)];
          const p = TOWN.randomRoadPoint(d, r);
          const y0 = rand(sp.y[0], sp.y[1]);
          const G = { sp, pos: new THREE.Vector3(p.x, y0, p.z), route: [], speed: sp.speed * rand(0.85, 1.15), near, members: [], d, y: y0 };
          let n = sp.n[0] + Math.floor(r() * (sp.n[1] - sp.n[0] + 1));
          if (mobile) n = Math.ceil(n / 2); // スマホは半分
          const spread = Math.min(4, sp.size * 1.4);
          for (let k = 0; k < n; k++) {
            const a = addAnimal(sp, G.pos.x, G.pos.y, G.pos.z);
            a.G = G;
            if (n > 1) a.off.set(rand(-spread, spread), rand(-0.5, 0.5) * spread * 0.5, rand(-spread, spread));
            a.pos.add(a.off);
            G.members.push(a);
          }
          groups.push(G);
        }
        continue;
      }
      if (sp.kind === 'kelp') {
        // ラッコ：背の高い昆布の林のてっぺん（1つはスタート地点にいちばん近い林）
        const tall = (seabed?.groves || []).filter((g) => !g.inScene && g.top - g.y >= KELP_MIN);
        const picks = [];
        if (tall.length) picks.push(tall.reduce((a, b) => (Math.hypot(a.x - TOWN.START.x, a.z - TOWN.START.z) < Math.hypot(b.x - TOWN.START.x, b.z - TOWN.START.z) ? a : b)));
        for (let t = 0; t < 400 && picks.length < sp.homes[M] && tall.length; t++) {
          const g = tall[Math.floor(r() * tall.length)];
          if (!picks.some((p) => Math.hypot(p.x - g.x, p.z - g.z) < 40)) picks.push(g);
        }
        for (const g of picks) {
          const H = { sp, x: g.x, z: g.z, r: Math.min(2.5, g.rad * 0.5), grove: g, members: [] };
          const n = sp.n[0] + Math.floor(r() * (sp.n[1] - sp.n[0] + 1));
          for (let k = 0; k < n; k++) {
            const tip = g.tips[k % g.tips.length];
            const a = addAnimal(sp, tip.x, tip.y + tip.h + 0.3, tip.z);
            a.H = H;
            a.tip = tip;
            if (k >= g.tips.length) a.off.set(rand(-0.6, 0.6), 0, rand(-0.6, 0.6)); // 同じ昆布に 2 ひき目：少しずらす
            a.hy = g.top - groundY(g.x, g.z) + 0.3;
            H.members.push(a);
          }
          homes.push(H);
        }
        continue;
      }
      // hover / crawl：ひらけた海底の「すみか」（1つはスタート地点の近く。半分くらいは広々した空き地）
      for (let c = 0; c < sp.homes[M]; c++) {
        let x = 0, z = 0, ok = false;
        for (let t = 0; t < 200 && !ok; t++) {
          if (c === 0) {
            const an = r() * 6.28, s = rand(18, 70);
            x = TOWN.START.x + Math.cos(an) * s;
            z = TOWN.START.z + Math.sin(an) * s;
          } else {
            const p = TOWN.randomTownPoint(r);
            x = p.x + rand(-6, 6);
            z = p.z + rand(-6, 6);
          }
          ok = openSpot(x, z, sp.kind === 'crawl' ? 3 : 4) && !homes.some((h) => Math.hypot(h.x - x, h.z - z) < 6);
        }
        if (!ok) continue;
        addHome(sp, x, z);
      }
    }
    const nb = placeNeighbors();
    const nt = placeTownCritters();
    // 決まった場所のすみか（シーンの中の座標）
    for (const F of FIXED) {
      const sp = SPECIES.find((q) => q.id === F.id);
      const E = STAGE.embeds?.[F.embed];
      if (!sp || !src[sp.id] || !E) continue;
      const w = E.view.world(F.x, F.z);
      addHome(sp, w.x, w.z, 99, F.n, F.r);
    }
    console.info(`[wildlife] 回遊 ${groups.length}・すみか ${homes.length}（うち広い空き地 ${nb}・広場と通り ${nt}）、ぜんぶで ${all.length} ひき`);
  }

  // ---------- 読みこみ（裏で） ----------
  const loading = fetch('models/wild/wild.json')
    .then((res) => res.json())
    .then((j) => {
      dims = j;
      return Promise.all(
        SPECIES.map((sp) =>
          loadGLTF(`models/wild/${sp.id}.glb`)
            .then((g) => {
              g.scene.traverse((o) => {
                if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(toRetroMaterial) : toRetroMaterial(o.material);
              });
              src[sp.id] = { scene: g.scene, clip: g.animations[0], H: dims[sp.id]?.H ?? 0.5 };
            })
            .catch((e) => console.warn(`[wildlife] ${sp.id} を読みこめませんでした`, e)),
        ).concat(
          SPECIES.filter((sp) => sp.swimModel).map((sp) =>
            loadGLTF(`models/wild/${sp.swimModel}.glb`)
              .then((g) => {
                g.scene.traverse((o) => {
                  if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(toRetroMaterial) : toRetroMaterial(o.material);
                });
                src[sp.swimModel] = { scene: g.scene, clip: g.animations[0], H: dims[sp.swimModel]?.H ?? 0.5 };
              })
              .catch((e) => console.warn(`[wildlife] ${sp.swimModel} を読みこめませんでした`, e)),
          ),
        ),
      );
    })
    .then(() => {
      place();
      ready = true;
    })
    .catch((e) => console.warn('[wildlife] 読みこめませんでした', e));

  // 泳ぐ形（swimModel）があれば、すみか以外（エサへ・一緒に泳ぐ・帰る）はその形に（はじめて泳ぐときに作る）
  function setSwim(a, on) {
    if (!a.sp.swimModel || !src[a.sp.swimModel] || !!a.swimming === on) return;
    a.swimming = on;
    if (on && !a.swimM) {
      a.swimM = makeModel(a.sp, a.sp.swimModel, a.k);
      a.holder.add(a.swimM.inner);
    }
    if (a.swimM) a.swimM.inner.visible = on;
    a.rest.inner.visible = !on;
    const m = on ? a.swimM : a.rest;
    a.mixer = m.mixer;
    a.act = m.act;
  }

  // ---------- 動き ----------
  const tv = new THREE.Vector3();
  const dv = new THREE.Vector3();
  let routeBudget = 1;
  // 泳ぐ子：to へ向かって（速さ spd）。建物の中には入らない（上へよける）
  function swimTo(a, to, spd, dt, stiff = 2.5) {
    dv.copy(to).sub(a.pos);
    const d = dv.length();
    if (d > 1e-4) dv.multiplyScalar(Math.min(spd, d * 2) / d);
    a.vel.lerp(dv, 1 - Math.exp(-dt * stiff));
    a.pos.addScaledVector(a.vel, dt);
    const half = src[a.sp.id].H * a.k * 0.5;
    const top = TOWN.heightAt(a.pos.x, a.pos.z);
    if (top > 0 && a.pos.y < top + half + 0.4) a.pos.y += Math.min(top + half + 0.4 - a.pos.y, 6 * dt);
    a.pos.y = Math.max(a.pos.y, groundY(a.pos.x, a.pos.z) + half + 0.2);
    return d;
  }
  // ラッコの居場所：いちばん高い昆布の先（流れでなびく葉の上）に、あおむけで乗る
  function kelpTop(out, a, t) {
    seabed.kelpTip(out, a.tip, t);
    const C = seabed.CURRENT;
    // 先の葉は流れの下手へなびくので、少し下手。体の厚みの分だけ上
    out.x += C.x * 0.5 + a.off.x + Math.sin(t * 0.21 + a.ph) * 0.15;
    out.z += C.y * 0.5 + a.off.z + Math.cos(t * 0.17 + a.ph * 2) * 0.15;
    out.y += 0.15 + src.otter.H * a.k * 0.5 + Math.sin(t * 0.7 + a.ph) * 0.08;
    return out;
  }
  // はう子：地面の上を、to（x,z）へ。建物には入らない
  function crawlTo(a, x, z, spd, dt) {
    dv.set(x - a.pos.x, 0, z - a.pos.z);
    const d = dv.length();
    if (d > 1e-4) dv.multiplyScalar(Math.min(spd, d * 3) / d);
    a.vel.lerp(dv, 1 - Math.exp(-dt * 5));
    const nx = a.pos.x + a.vel.x * dt, nz = a.pos.z + a.vel.z * dt;
    if (TOWN.heightAt(nx, nz) === 0 && !embedAt(nx, nz, 0.5)) {
      a.pos.x = nx;
      a.pos.z = nz;
    } else a.vel.multiplyScalar(0.5);
    a.pos.y = groundY(a.pos.x, a.pos.z);
    return d;
  }
  function startBuddy(a) {
    a.mode = 'buddy';
    a.food = null;
    a.eating = false;
    a.buddyT = rand(BUDDY_TIME[0], BUDDY_TIME[1]);
    a.seat = newSeat(r, Math.max(1, a.sp.size * 0.8));
    if (a.sp.kind === 'crawl') a.seat.up = 0;
    resetChase(a);
    a.loopT = 0;
    a.loopIn = rand(6, 12);
  }
  function goHome(a) {
    a.mode = 'return';
    a.food = null;
    a.eating = false;
  }
  function updateGroup(G, dt, cam) {
    // 自分の近くの群れ：遠く（霧の向こう）へ離れたら、見えないところで自分の近くへ
    if (G.near && cam && Math.hypot(G.pos.x - cam.x, G.pos.z - cam.z) > 160 && G.members.every((a) => a.mode === 'home')) {
      const d = district(cam.x, cam.z);
      for (let t = 0; t < 10; t++) {
        const p = TOWN.randomRoadPoint(d, r);
        const dd = Math.hypot(p.x - cam.x, p.z - cam.z);
        if (dd > 70 && dd < 120) {
          dv.set(p.x - G.pos.x, 0, p.z - G.pos.z);
          G.pos.add(dv);
          for (const a of G.members) a.pos.add(dv);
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
        G.y = rand(G.sp.y[0], G.sp.y[1]);
      }
      return;
    }
    const g = G.route[0];
    dv.set(g.x - G.pos.x, 0, g.z - G.pos.z);
    const d = dv.length();
    if (d < 1) G.route.shift();
    else G.pos.addScaledVector(dv, Math.min(d, G.speed * dt) / d);
    G.pos.y += (Math.max(G.y, groundY(G.pos.x, G.pos.z) + 1.5) - G.pos.y) * Math.min(1, dt * 0.5);
  }

  function updateHome(a, t, dt) {
    const sp = a.sp;
    if (sp.kind === 'cruise') {
      const G = a.G;
      const an = t * 0.2 + a.ph;
      tv.set(G.pos.x + a.off.x * Math.cos(an) - a.off.z * Math.sin(an), G.pos.y + a.off.y + Math.sin(t * 0.9 + a.ph) * Math.min(0.8, sp.size * 0.2), G.pos.z + a.off.x * Math.sin(an) + a.off.z * Math.cos(an));
      swimTo(a, tv, G.speed * 1.5 + 0.6, dt, sp.giant ? 0.8 : 2);
      return;
    }
    const H = a.H;
    if (sp.kind === 'kelp') {
      // 林のてっぺんで、あおむけにぷかぷか（林といっしょに流れでゆれて、ゆっくり回る）
      kelpTop(a.pos, a, t); // 葉の上にぴったり（昆布といっしょにゆれる）
      a.vel.set(0, 0, 0); // 向きは流れにまかせて、ゆっくり回る
      a.yaw += Math.sin(t * 0.13 + a.ph) * 0.12 * dt;
      return;
    }
    // hover・crawl：すみかの中で、ときどき近くへ動いて、立ち止まる
    if (a.wait > 0) {
      a.wait -= dt;
      a.vel.multiplyScalar(Math.exp(-dt * 3));
      if (a.wait <= 0) {
        const an = r() * 6.28, s = Math.sqrt(r()) * H.r;
        a.goal = { x: H.x + Math.cos(an) * s, z: H.z + Math.sin(an) * s };
        if (sp.kind === 'hover') a.hy = rand(sp.y[0], sp.y[1]);
      }
    } else if (!a.goal) a.wait = rand(1, 3);
    if (sp.kind === 'hover') {
      const g = a.goal || a.pos;
      tv.set(g.x, groundY(g.x, g.z) + a.hy + Math.sin(t * 0.8 + a.ph) * 0.25, g.z);
      const d = swimTo(a, tv, sp.speed, dt, 1.2);
      if (a.goal && d < 0.3) {
        a.goal = null;
        a.wait = rand(2, 6);
      }
      if (!a.goal) {
        a.pos.x += Math.sin(t * 0.5 + a.ph) * 0.03 * dt;
        a.pos.y += Math.sin(t * 0.9 + a.ph) * 0.12 * dt;
      }
    } else {
      if (a.goal) {
        const d = crawlTo(a, a.goal.x, a.goal.z, sp.speed * a.k / sp.size, dt);
        if (d < 0.12) {
          a.goal = null;
          a.wait = rand(2, 8);
        }
      } else {
        a.vel.multiplyScalar(Math.exp(-dt * 6));
        a.pos.y = groundY(a.pos.x, a.pos.z);
      }
    }
  }

  function updateAnimal(a, t, dt) {
    const sp = a.sp;
    const crawl = sp.kind === 'crawl';
    switch (a.mode) {
      case 'home':
        updateHome(a, t, dt);
        break;
      case 'food': {
        const f = a.food;
        if (!f || f.removed || f.eaten || a.foodT > 40) {
          const reach = crawl ? CRAWL_FOLLOW : BUDDY_CALL;
          if (a.ate > 0.8 && BUDDY.active && a.pos.distanceTo(BUDDY.pos) < reach) {
            startBuddy(a);
            if (!f?.wildNoted?.[sp.id]) {
              if (f) (f.wildNoted ||= {})[sp.id] = true;
              notify(crawl ? 'wildcrawl' : 'wild', sp.name);
            }
          } else goHome(a);
          break;
        }
        a.foodT += dt;
        const fp = f.mesh.position;
        if (crawl) {
          const an = a.ph + a.dir * 1.2;
          const rr = 0.35 + sp.size * 0.35;
          crawlTo(a, fp.x + Math.cos(an) * rr, fp.z + Math.sin(an) * rr, a.eating ? 0.2 : Math.max(1.2, sp.speed * 5), dt);
          a.eating = Math.hypot(fp.x - a.pos.x, fp.z - a.pos.z) < rr + 0.4 && fp.y - a.pos.y < 1.4;
        } else {
          const an = t * 1.6 * a.dir + a.ph;
          const rr = 0.45 + sp.size * 0.4 + 0.15 * Math.sin(t * 3 + a.ph);
          tv.set(fp.x + Math.cos(an) * rr, fp.y + 0.1 + Math.sin(t * 3 + a.ph) * 0.1, fp.z + Math.sin(an) * rr);
          swimTo(a, tv, a.eating ? 1.6 : Math.max(2.5, sp.speed * 1.8), dt, a.eating ? 4 : 2.5);
          a.eating = a.pos.distanceTo(fp) < rr + 0.6;
        }
        if (a.eating) a.ate += dt;
        break;
      }
      case 'buddy': {
        a.buddyT -= dt;
        const dist = a.pos.distanceTo(BUDDY.pos);
        if (a.buddyT <= 0 || !BUDDY.active || lostBuddy(a, crawl ? Math.min(dist, Math.hypot(a.pos.x - BUDDY.pos.x, a.pos.z - BUDDY.pos.z) + 4) : dist, dt) || (crawl && dist > CRAWL_FOLLOW + 10)) {
          goHome(a);
          break;
        }
        let extra = 0;
        if (sp.loop) {
          // アシカ・ラッコ：ときどき、ダイバーのまわりをくるっと1周
          a.loopIn -= dt;
          if (a.loopIn <= 0 && a.loopT <= 0) {
            a.loopT = 2.6;
            a.loopIn = rand(9, 16);
          }
          if (a.loopT > 0) {
            a.loopT -= dt;
            extra = (1 - Math.max(0, a.loopT) / 2.6) * Math.PI * 2 * Math.sign(a.seat.ang);
          }
        }
        seatPos(tv, a.seat, t, extra);
        if (crawl) {
          crawlTo(a, tv.x, tv.z, Math.min(CRAWL_MAX, catchUp(Math.hypot(tv.x - a.pos.x, tv.z - a.pos.z), CRAWL_MAX)), dt);
        } else {
          if (TOWN.heightAt(tv.x, tv.z) > tv.y - 0.5) tv.lerp(BUDDY.pos, 0.8);
          swimTo(a, tv, catchUp(a.pos.distanceTo(tv), a.caught ? 10 : 13) + (a.loopT > 0 ? 3 : 0), dt, 3);
        }
        break;
      }
      case 'return': {
        if (sp.kind === 'cruise') {
          tv.copy(a.G.pos).add(a.off);
          if (swimTo(a, tv, Math.max(4, a.G.speed * 2), dt) < 2.5) a.mode = 'home';
        } else if (crawl) {
          if (crawlTo(a, a.H.x, a.H.z, 2.2, dt) < a.H.r) {
            a.mode = 'home';
            a.wait = rand(1, 3);
          }
        } else if (sp.kind === 'kelp') {
          if (swimTo(a, kelpTop(tv, a, t), 3.5, dt) < 1) a.mode = 'home';
        } else {
          tv.set(a.H.x, groundY(a.H.x, a.H.z) + a.hy, a.H.z);
          if (swimTo(a, tv, 3, dt) < a.H.r) {
            a.mode = 'home';
            a.goal = null;
            a.wait = rand(1, 3);
          }
        }
        break;
      }
    }
    // 向き：進む向きへ。泳ぐ子は上下にも
    const vh = Math.hypot(a.vel.x, a.vel.z);
    if (vh > (crawl ? 0.03 : 0.08)) {
      let dy = Math.atan2(a.vel.x, a.vel.z) - a.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw += dy * Math.min(1, dt * (sp.giant ? 0.8 : crawl ? 3 : 4));
    } else if (a.mode === 'buddy') {
      let dy = Math.atan2(BUDDY.fwd.x, BUDDY.fwd.z) - a.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw += dy * Math.min(1, dt * 2);
    }
    const lim = sp.giant ? 0.3 : 0.6;
    const still = sp.kind === 'kelp' && a.mode === 'home';
    const wantP = crawl || sp.upright || still ? 0 : THREE.MathUtils.clamp(Math.atan2(a.vel.y, vh + 0.3), -lim, lim);
    a.pitch += (wantP - a.pitch) * Math.min(1, dt * 3);
    const roll = crawl || sp.upright ? 0 : still ? Math.sin(t * 0.7 + a.ph) * 0.08 : Math.sin(t * 0.9 + a.ph) * (sp.giant ? 0.04 : 0.1);
    a.holder.rotation.set(-a.pitch, a.yaw, roll);
    // 骨の動き：泳ぐ速さ・歩いているかで速さを変える（止まっていても、少しは動く）
    if (a.act) {
      const s = a.vel.length() / Math.max(0.1, sp.speed);
      a.act.timeScale = crawl ? (s > 0.15 ? 1 : 0.25) : 0.6 + Math.min(1.4, s * 0.4);
    }
  }

  // エサ（f）のそばで食べている子の数
  const eatersOf = (food) => {
    let n = 0;
    for (const a of all) if (a.food === food && a.eating) n++;
    return n;
  };

  return {
    group,
    animals: all,
    get ready() {
      return ready;
    },
    loading,
    // エサ：近くの子が食べにくる（回遊・ただよう子は 2〜3 びき、はう子はすみかの 1〜2 ひき。クジラは来ない）
    callToFood(food, at = null) {
      if (!ready) return [];
      const p = at || food.mesh.position;
      const cand = all
        .filter((a) => !a.sp.giant && a.mode !== 'food')
        .map((a) => ({ a, d: a.pos.distanceTo(p) }))
        .filter(({ a, d }) => d < NOTICE[a.sp.kind])
        .sort((x, y) => x.d - y.d);
      const out = [];
      let swim = 2 + (r() < 0.5 ? 1 : 0);
      let crawl = 1 + (r() < 0.5 ? 1 : 0);
      for (const { a } of cand) {
        if (a.sp.kind === 'crawl' ? crawl-- <= 0 : swim-- <= 0) continue;
        a.mode = 'food';
        a.food = food;
        a.foodT = 0;
        a.ate = 0;
        a.eating = false;
        a.dir = r() < 0.5 ? -1 : 1;
        a.goal = null;
        out.push(a);
      }
      return out;
    },
    eatersOf,
    // ためす用：その種類（省くと、どれでも）のいちばん近い子（群れ・すみかごと）を自分のそばへ
    come(id = null) {
      if (!ready) return null;
      const list = all.filter((a) => (!id || a.sp.id === id) && a.mode === 'home');
      if (!list.length) return null;
      const a = list.reduce((x, y) => (x.pos.distanceTo(BUDDY.pos) < y.pos.distanceTo(BUDDY.pos) ? x : y));
      if (a.G) {
        const G = a.G;
        dv.copy(BUDDY.pos).addScaledVector(BUDDY.fwd, 6 + a.sp.size * 2).sub(G.pos);
        dv.y = BUDDY.pos.y + 1 - G.pos.y;
        G.pos.add(dv);
        G.y = G.pos.y;
        for (const m of G.members) m.pos.add(dv);
        G.route.length = 0;
      } else if (a.sp.kind === 'kelp') {
        // ラッコは林ごと動かせないので、林の場所を返す（YAKAI.rig.teleport でそこへ）
        const g = a.H.grove;
        return { name: a.sp.name, x: g.x, z: g.z, y: g.top };
      } else {
        // すみかごと、自分の前のひらけた場所へ
        const H = a.H;
        for (let k = 0; k < 40; k++) {
          const s = 4 + k * 0.5, an = r() * 6.28;
          const x = BUDDY.pos.x + BUDDY.fwd.x * s + Math.cos(an) * k * 0.3;
          const z = BUDDY.pos.z + BUDDY.fwd.z * s + Math.sin(an) * k * 0.3;
          if (!openSpot(x, z, 1.5)) continue;
          for (const m of H.members) {
            m.pos.x += x - H.x;
            m.pos.z += z - H.z;
            m.pos.y = groundY(m.pos.x, m.pos.z) + (m.hy || 0);
            m.goal = null;
          }
          H.x = x;
          H.z = z;
          break;
        }
      }
      return a.sp.name;
    },
    update(t, dt, cam, visible) {
      group.visible = visible && ready;
      if (!ready || !visible) {
        // 外にいないあいだは、一緒に泳いでいた子も帰る
        for (const a of all) if (a.mode === 'buddy' || a.mode === 'food') goHome(a);
        return;
      }
      dt = Math.min(dt, 0.05);
      routeBudget = 1;
      for (const G of groups) updateGroup(G, dt, cam);
      for (const a of all) {
        const busy = a.mode !== 'home';
        const d = Math.hypot(a.pos.x - cam.x, a.pos.z - cam.z);
        a.holder.visible = d < a.sp.view;
        if (!a.holder.visible && !busy) {
          // 遠い子：群れについていくだけ（形は動かさない）
          if (a.G) a.pos.copy(a.G.pos).add(a.off);
          continue;
        }
        updateAnimal(a, t, dt);
        setSwim(a, a.mode !== 'home');
        if (a.holder.visible) a.mixer.update(dt);
      }
    },
  };
}
