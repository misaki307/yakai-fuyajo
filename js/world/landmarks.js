// =============================================================
//  施設の一覧と、遠くからでも見える目印（光の柱＋大きな看板）
//  ・施設 = 街に埋めこんだシーン（stage.js の EMBEDS に label があるもの）＋ドアから入る店（DOORS）＋DJの野外ステージ
//  ・それぞれ、いる生活圏（歓楽街・音楽街…）の色で、施設の上に光の柱を立て、その上に名前の看板を浮かべる
//  ・看板は遠くても読めるよう、離れるほど少し大きくする。建物のうしろに隠れると見えない（奥行きはそのまま）
//  ・地図（minimap.js）とエリアマップの一覧も、この一覧を使う
// =============================================================
import * as THREE from 'three';
import { AREAS, ZONES, areaById, zoneOf } from '../data/areas.js';
import { STAGE, EMBEDS, DOORS } from './stage.js';
import { PLAZAS } from './town.js';
import { fillSign, measureSign } from './signFont.js'; // 看板の文字は Illustrator の書体（ADSかざぐるま）で

export const FACILITIES = [];

// ---------- 入れるお店のジャンル（地図・入口のリング・音・案内の色） ----------
// エリア（areas.js）を、遊ぶ人に分かりやすい5つのまとまりに分ける
export const GENRES = {
  kanraku: { id: 'kanraku', name: '歓楽街', en: 'ENTERTAINMENT', color: '#ff5fa2', sound: 'lounge', blurb: 'キャバクラ・ホストクラブ・コンカフェ・公園' },
  ongaku: { id: 'ongaku', name: '音楽街', en: 'MUSIC', color: '#6f8cff', sound: 'club', blurb: 'クラブ・カラオケ・ライブハウス・DJステージ' },
  roji: { id: 'roji', name: '路地裏', en: 'BACK ALLEY', color: '#ffb35a', sound: 'jazz', blurb: '飲み屋の路地・バー・スナック' },
  life: { id: 'life', name: '生活エリア', en: 'DAILY LIFE', color: '#7ff0b0', sound: 'chime', blurb: 'コンビニ・住宅街の公園・部屋' },
  odori: { id: 'odori', name: '大通り', en: 'MAIN AVENUE', color: '#ffe07a', sound: 'traffic', blurb: 'タクシー乗り場・高速道路' },
};
export const GENRE_LIST = ['kanraku', 'ongaku', 'roji', 'life', 'odori'].map((k) => GENRES[k]);
const GENRE_OF_AREA = { roji: 'roji', snack: 'roji', kyaba: 'kanraku', host: 'kanraku', dj: 'ongaku', konbini: 'life', jutaku: 'life', taxi: 'odori', highway: 'odori' };
export const genreOfArea = (areaId) => GENRES[GENRE_OF_AREA[areaId]] || GENRES.odori;

// 入口の場所：シーンは「入口の前から見る位置」の手前（歩ける範囲の道側のふち）、ドアの店はドアの外
// upright：建物の入口（立てたリング）/ そうでなければ、ひらけた場所の入口（地面に置いたリング）
function entryOf(E, S) {
  const r = E.region;
  // 入口の場所を決めてあるシーン（崖沿いの夜市：掘った水路の外の岸）：シーンの中の座標 x, z と、外へ向く向き nx, nz
  if (E.entry) {
    const p = S.view.world(E.entry.x, E.entry.z);
    const q = S.view.world(E.entry.x + E.entry.nx, E.entry.z + E.entry.nz);
    return { x: p.x, z: p.z, nx: q.x - p.x, nz: q.z - p.z, upright: false, size: E.entry.size || 2.6 };
  }
  const lz = Math.min(r[3] + 0.4, E.view.z - 0.5);
  const lx = E.view.x;
  const p = S.view.world(lx, lz);
  const q = S.view.world(lx, lz + 1);
  const nx = q.x - p.x;
  const nz = q.z - p.z;
  const n = Math.hypot(nx, nz) || 1;
  return { x: p.x, z: p.z, nx: nx / n, nz: nz / n, upright: !!E.roofed, size: E.roofed ? 1.35 : Math.min(3.2, (r[2] - r[0]) / 2 - 0.5) };
}

// stage.js の読みこみが終わってから呼ぶ（シーンの座標 → 街の座標の変換を使うため）
export function buildFacilities() {
  FACILITIES.length = 0;
  for (const E of EMBEDS) {
    if (!E.label) continue;
    const S = STAGE.embeds[E.id];
    if (!S) continue;
    const area = areaById(E.area);
    const front = S.view.world(E.view.x, E.view.z);
    // 目印を立てる場所：シーンの歩ける範囲のまん中（道路のシーンは原点）
    const r = E.region;
    const mid = S.view.world((r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
    FACILITIES.push({
      id: E.id,
      label: E.label,
      icon: E.icon || '●',
      area,
      zone: zoneOf(area),
      genre: (E.genre && GENRES[E.genre]) || genreOfArea(area.id), // 店ごとのジャンル指定（Lily Drop は歓楽街）があればそれを
      entry: entryOf(E, S),
      x: mid.x,
      z: mid.z,
      go: { kind: 'embed', id: E.id, x: front.x, z: front.z, yaw: E.view.yaw + E.rot },
    });
  }
  for (const d of DOORS) {
    const area = areaById(d.area);
    FACILITIES.push({
      id: `door:${d.loc}`,
      label: d.label,
      icon: d.icon || '●',
      area,
      zone: zoneOf(area),
      genre: genreOfArea(area.id),
      entry: { x: d.out.x, z: d.out.z, nx: d.out.nx, nz: d.out.nz, upright: true, size: 1.2 },
      x: d.out.x,
      z: d.out.z,
      go: { kind: 'door', loc: d.loc },
    });
  }
  // DJの野外ステージ（音楽街のまん中の広場）
  const P = PLAZAS.find((p) => p.area.id === 'dj');
  if (P) {
    const area = areaById('dj');
    FACILITIES.push({ id: 'plaza:dj', label: 'DJ野外ステージ', icon: '♪', area, zone: zoneOf(area), genre: genreOfArea('dj'), x: P.x, z: P.z, go: { kind: 'plaza', area: 'dj' } }); // 入口は無い（リングなし）
  }
  return FACILITIES;
}

// 看板の絵（夜海不夜城の白い細線）：うすい背景に白い文字、下に細い線、左にジャンルの色の小さな丸
function signTexture(f) {
  const c = document.createElement('canvas');
  const H = 96;
  const g = c.getContext('2d');
  const font = '40px "Hiragino Sans", "Yu Gothic", sans-serif';
  g.font = font;
  const tw = Math.ceil(measureSign(g, f.label));
  c.width = tw + 80;
  c.height = H;
  g.fillStyle = 'rgba(4, 34, 44, 0.42)';
  g.fillRect(0, 8, c.width, H - 22);
  g.fillStyle = '#ffffff';
  g.fillRect(0, H - 14, c.width, 3);
  g.fillStyle = f.genre.color;
  g.beginPath();
  g.arc(30, H / 2 - 3, 11, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  g.font = font;
  fillSign(g, f.label, 56, H / 2 - 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: c.width / H };
}

export function buildLandmarks(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const items = [];
  const beamGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 6, 1, true);
  beamGeo.translate(0, 0.5, 0);
  for (const f of FACILITIES) {
    // 近く（60m以内）にある施設どうしは、看板を上へ段々に積む（重ならないように）
    const rank = items.filter((o) => Math.hypot(o.f.x - f.x, o.f.z - f.z) < 60).length;
    const y = 19;
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(f.genre.color).multiplyScalar(1.4), transparent: true, opacity: 0.32, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
    );
    beam.position.set(f.x, 0, f.z);
    beam.scale.set(1, y - 0.6, 1);
    group.add(beam);
    const { tex, aspect } = signTexture(f);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    sign.position.set(f.x, y, f.z);
    sign.center.set(0.5, 0);
    group.add(sign);
    sign.renderOrder = 10;
    items.push({ f, sign, beam, aspect, h: 2.1, y, rank });
  }
  const tmp = new THREE.Vector3();
  const FAR = 92; // カメラはこれより先を描かないので、遠い看板はこの距離まで手前に寄せて、同じ大きさに見えるように描く
  return {
    group,
    items,
    // 毎フレーム：遠いほど少し大きく（遠くからでも読める）。遠い看板は建物越しにも見える。
    // すぐ近くでは柱をうすく、300m より遠い看板は消す（空が看板だらけにならないように）
    update(camPos, t, target = null) {
      for (const it of items) {
        tmp.set(it.f.x, it.y, it.f.z);
        const k = Math.max(1, tmp.distanceTo(camPos) / 45);
        tmp.y = it.y + it.rank * it.h * k * 1.3; // 段の高さも、看板の大きさに合わせる
        it.beam.scale.y = tmp.y - 0.6;
        const d = tmp.distanceTo(camPos);
        const m = it.sign.material;
        if (d > FAR) {
          tmp.sub(camPos).multiplyScalar(FAR / d).add(camPos);
          it.sign.position.copy(tmp);
          it.sign.scale.set(it.h * it.aspect * k * (FAR / d), it.h * k * (FAR / d), 1);
        } else {
          it.sign.position.copy(tmp);
          it.sign.scale.set(it.h * it.aspect * k, it.h * k, 1);
        }
        // 文字を出しすぎない：名前は「案内中の目的地」と、近く（45m）のお店だけ。光の柱も近くと目的地だけ
        const near = Math.hypot(camPos.x - it.f.x, camPos.z - it.f.z);
        const isT = target === it.f;
        m.depthTest = d < 60 && !isT;
        m.opacity = isT ? 1 : THREE.MathUtils.clamp((45 - near) / 15, 0, 1);
        it.sign.visible = m.opacity > 0.01;
        const bo = isT ? 0.45 : THREE.MathUtils.clamp((110 - near) / 50, 0, 1) * 0.22;
        it.beam.material.opacity = (near < 14 && !isT ? 0.08 : bo) * (0.85 + 0.15 * Math.sin(t * 2 + it.f.x));
        it.beam.visible = it.beam.material.opacity > 0.005;
      }
    },
  };
}

// エリアマップの一覧用：生活圏ごとに、そこにあるエリアと施設
export function zonesWithFacilities() {
  const out = new Map(ZONES.map((z) => [z.id, { zone: z, areas: [], facilities: [] }]));
  for (const a of AREAS) {
    out.get(zoneOf(a).id).areas.push(a);
  }
  for (const f of FACILITIES) out.get(f.zone.id)?.facilities.push(f);
  return [...out.values()];
}

// 地図の一覧用：ジャンルごとに、そこにある施設
export function genresWithFacilities() {
  return GENRE_LIST.map((g) => ({ genre: g, facilities: FACILITIES.filter((f) => f.genre === g) }));
}
