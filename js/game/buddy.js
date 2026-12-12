// =============================================================
//  なついた生き物：エサを食べた子が、しばらくダイバーのとなりを一緒に泳ぐ
//  ・小魚（sealife.js）・街の住人（townsfolk.js）・主役の生き物（creature.js）・ペンギン（penguins.js）・野生の生き物（wildlife.js）が使う
//  ・BUDDY：ダイバーの場所・向き（カメラの向き）・速さ。main.js が毎フレーム更新する
//  ・席：ダイバーの横〜ななめうしろ（カメラとダイバーの間には入らない＝ダイバーが隠れない）
//  ・なついたときは notify() → main.js が画面に一文（生き物はしゃべらないので、ナレーション）
//  調整：BUDDY_TIME（一緒に泳ぐ秒数）、BUDDY_LOST（これより離れると、あきらめて帰る m）
// =============================================================
import * as THREE from 'three';

export const BUDDY_TIME = [45, 75];
export const BUDDY_LOST = 35;
export const BUDDY_CALL = 60; // 食べ終わったとき、ダイバーがこれより近ければ、追いかけてきて一緒に泳ぐ（m）

export const BUDDY = {
  pos: new THREE.Vector3(),
  fwd: new THREE.Vector3(0, 0, 1), // 水平の前（カメラの向き）
  right: new THREE.Vector3(1, 0, 0),
  speed: 0, // ダイバーの速さ（m/秒）
  active: false, // 外を探検中（店の中・観察中・デモ中は false）
  listener: null,
};
const prev = new THREE.Vector3();
let has = false;

export function updateBuddy(pos, fwd, dt, active) {
  if (has && dt > 0) {
    const v = prev.distanceTo(pos) / dt;
    BUDDY.speed += ((v > 30 ? 0 : v) - BUDDY.speed) * Math.min(1, dt * 3); // ワープ（店の出入り）は数えない
  }
  prev.copy(pos);
  has = true;
  BUDDY.pos.copy(pos);
  BUDDY.fwd.set(fwd.x, 0, fwd.z);
  if (BUDDY.fwd.lengthSq() < 1e-6) BUDDY.fwd.set(0, 0, 1);
  BUDDY.fwd.normalize();
  BUDDY.right.set(BUDDY.fwd.z, 0, -BUDDY.fwd.x);
  BUDDY.active = active;
}

// 一緒に泳ぐ子それぞれの席（ang：左右どちらか ±0.9〜2.1 rad。0 = 前、π = うしろ）
export function newSeat(rand = Math.random, scale = 1) {
  return {
    ang: (rand() < 0.5 ? -1 : 1) * (0.9 + rand() * 1.2),
    dist: (1.7 + rand() * 1.9) * scale,
    up: -0.6 + rand() * 1.9,
    ph: rand() * 6.28,
  };
}
// 席の場所（ゆらゆら動く）。out に入れて返す
export function seatPos(out, seat, t, extra = 0) {
  const a = seat.ang + Math.sin(t * 0.37 + seat.ph) * 0.3 + extra;
  const d = seat.dist + Math.sin(t * 0.61 + seat.ph * 2) * 0.35;
  out.copy(BUDDY.pos).addScaledVector(BUDDY.fwd, Math.cos(a) * d).addScaledVector(BUDDY.right, Math.sin(a) * d);
  out.y += seat.up + Math.sin(t * 0.83 + seat.ph) * 0.25;
  return out;
}
// 追いつく速さ：ダイバーより少し速く、離れているほど急ぐ
export const catchUp = (dist, max = 9) => Math.min(max, 0.8 + BUDDY.speed * 1.15 + dist * 1.3);

// 一緒に泳ぐのをあきらめるか：一度追いついたら BUDDY_LOST より離れたとき。追いつくまでは（ダイバーが先へ泳いでいても）80m・25秒まで追いかける
export function lostBuddy(o, dist, dt) {
  o.chaseT = (o.chaseT || 0) + dt;
  if (dist < 6) o.caught = true;
  return o.caught ? dist > BUDDY_LOST : dist > 80 || o.chaseT > 25;
}
export function resetChase(o) {
  o.caught = false;
  o.chaseT = 0;
}

export function notify(kind, label) {
  BUDDY.listener?.(kind, label);
}
