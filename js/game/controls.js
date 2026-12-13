// =============================================================
//  操作とカメラ
//  自分はダイバー。カメラはダイバーのうしろ少し上からついていく（三人称）
//  PC   ：WASD/矢印で移動、Space/E・Shift/Q で上下、ドラッグで視点、ホイールでカメラを寄せる・引く、クリックで観察
//  ゲームコントローラー：左スティックで、右スティックで向いた方へ泳ぐ（上下・斜めも）。R/ZR・L/ZL でも上下（js/game/gamepad.js・main.js の gamepadFrame）
//  画面の移動パッド（PC・スマホ）：左下のスティックで前後と曲がる、▲▼ボタンで上下。スワイプ/ドラッグで視点、ピンチでカメラを寄せる・引く、タップで観察
//  上下左右どこへでも：見上げて前へ進むと上へ、見下ろして進むと下へ泳ぐ（カメラの向き＝泳ぐ向き）
//  酔わないように、カメラそのものは揺らさない・傾けない（揺れるのはダイバーの体とひれだけ）
//  観察モード：ドラッグで回り込み、ホイール/ピンチで拡大縮小
// =============================================================
import * as THREE from 'three';
import { DOORS, locAt, collideWorld, heightRange, moveSpeed, embedAt } from '../world/stage.js';
import { START, roadRoute, randomTownPoint } from '../world/town.js';

// ---------- 指・マウスの入力をまとめる ----------
export class Input {
  constructor(el, h) {
    this.el = el;
    this.h = h; // { down, move, up, pinch, wheel, hover, any }
    this.pointers = new Map();
    this.keys = new Set();
    this.joy = new THREE.Vector2();
    this.pad = new THREE.Vector3(); // ゲームコントローラー（gamepad.js → main.js の gamepadFrame で毎フレーム入れる）
    this.pinchDist = 0;

    el.addEventListener('pointerdown', (e) => this._down(e));
    el.addEventListener('pointermove', (e) => this._move(e));
    el.addEventListener('pointerup', (e) => this._up(e));
    el.addEventListener('pointercancel', (e) => this._up(e, true));
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') h.hover?.(null, null);
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        h.any?.();
        h.wheel?.(Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 60));
      },
      { passive: false },
    );
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      h.any?.();
      h.key?.(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  _down(e) {
    this.h.any?.();
    this.el.setPointerCapture?.(e.pointerId);
    const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, mode: null };
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      // 2本指になったらピンチ。1本目の操作は打ち切り
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      if (a.mode) this.h.up?.(a.mode, a.x, a.y, false);
      a.mode = 'pinch';
      b.mode = 'pinch';
      return;
    }
    p.mode = this.h.down?.(e.clientX, e.clientY, e) || 'look';
  }

  _move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') this.h.hover?.(e.clientX, e.clientY);
      return;
    }
    this.h.any?.();
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved += Math.hypot(dx, dy);
    if (p.mode === 'pinch') {
      const [a, b] = [...this.pointers.values()];
      if (!a || !b) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.h.pinch?.((d - this.pinchDist) / 40);
      this.pinchDist = d;
      return;
    }
    this.h.move?.(p.mode, dx, dy, e.clientX, e.clientY);
  }

  _up(e, cancel = false) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (p.mode === 'pinch') {
      for (const q of this.pointers.values()) q.mode = null; // 残った指は何もしない
      return;
    }
    const tap = !cancel && p.moved < 8 && performance.now() - p.t < 450;
    this.h.up?.(p.mode, e.clientX, e.clientY, tap);
  }

  // キーボード＋スティックから移動ベクトル（x=横, y=前, z=上下）
  moveVector() {
    const k = this.keys;
    const v = new THREE.Vector3(
      (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
      (k.has('Space') || k.has('KeyE') ? 1 : 0) - (k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyQ') ? 1 : 0),
    );
    v.x += this.joy.x;
    v.y += this.joy.y;
    v.z += this.vert || 0; // スマホのスティックのふち ▲▼
    v.add(this.pad);
    return v;
  }
}

// ---------- 画面の移動パッド（PC・スマホどちらでも） ----------
//  スティック：上へたおすと前へ、下へたおすとうしろへ、左右にたおすとその向きへ曲がる（1本の指・マウスだけで、どこへでも行ける）
//  ▲▼ボタン：押しているあいだ、上・下へ泳ぐ（ビルの上へも、海底すれすれへも）
//  指は別々に：片方の指でスティック、もう片方で ▲▼ を押すと、進みながら上下できる
export function bindMovePad(pad, input, onAny) {
  const el = pad.querySelector('.joystick');
  const knob = el.querySelector('.knob');
  let stickId = null;
  let cx = 0;
  let cy = 0;
  let R = 44;
  const upd = (e) => {
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // まんなか近くは止まる（少しの指ブレで動かない）
    const dead = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
    input.joy.set(0, dead(-dy / R));
    input.joyTurn = dead(dx / R);
  };
  el.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    R = r.width * 0.4;
    stickId = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 捕まえられない指は、そのまま */
    }
    el.classList.add('on');
    onAny?.();
    upd(e);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    upd(e);
    onAny?.();
  });
  const end = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    el.classList.remove('on');
    knob.style.transform = '';
    input.joy.set(0, 0);
    input.joyTurn = 0;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);

  // ▲▼：押しているあいだだけ
  const vert = new Map(); // 指 → 1（上）/ -1（下）
  const show = () => {
    const vals = [...vert.values()];
    input.vert = vals.length ? vals[vals.length - 1] : 0;
  };
  for (const b of pad.querySelectorAll('[data-vert]')) {
    const v = Number(b.dataset.vert);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* そのまま */
      }
      vert.set(e.pointerId, v);
      b.setAttribute('aria-pressed', 'true');
      onAny?.();
      show();
    });
    const off = (e) => {
      if (!vert.delete(e.pointerId)) return;
      if (![...vert.values()].includes(v)) b.setAttribute('aria-pressed', 'false');
      show();
    };
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // 画面の外へ出た・タブを切りかえた：全部はなす
  window.addEventListener('blur', () => {
    vert.clear();
    show();
    for (const b of pad.querySelectorAll('[data-vert]')) b.setAttribute('aria-pressed', 'false');
  });
}

// ---------- カメラ ----------
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'explore';
    this.ex = { pos: new THREE.Vector3(START.x, START.y, START.z), yaw: 0, pitch: -0.12 }; // pos = ダイバーのいる場所
    this.heading = 0; // ダイバーの向き（進む向き。止まるとそのまま）
    this.follow = 4.2; // カメラとダイバーの距離（ホイール・ピンチで変える）
    this.camDist = 4.2; // 壁にさえぎられたときに縮めた、いまの距離
    this.ob = { creature: null, theta: 0, phi: 0.25, dist: 5 };
    this.look = new THREE.Vector3(0, 3, 0);
    this.smooth = 3; // 小さいほどゆっくり追いかける
    this.camera.position.copy(this.ex.pos);
    this.demoRoute = null; // 自動観察で歩いている道順（点の列）
    // 水の中を泳ぐ感じ：速さに慣性（じわっと進んで、すーっと止まる）・視点の遅れ・体のゆれと傾き
    this.vel = new THREE.Vector3(); // いまの泳ぐ速さ（m/秒）
    this.lookBuf = { yaw: 0, pitch: 0 }; // ドラッグした分のうち、まだ回っていない分（少しずつ回す）
    this.stroke = 0; // ひれのひとかきの位相（泡を出すタイミング）
  }

  // 泳ぐ向き：カメラの角度から。少し見下ろしているくらい（±0.2）は水平のまま（ふつうに前へ進むと沈んでいかないように）
  //  free（コントローラーのスティック）：見ている向きへそのまま。ふだんの見下ろし(-0.12)を水平にして、上を向くほど急に上がり、いちばん上を向けば真上へ
  swimDir(free = false) {
    const p = this.ex.pitch;
    const sp = free
      ? THREE.MathUtils.clamp(Math.sign(p + 0.12) * Math.max(0, Math.abs(p + 0.12) - 0.04) * 1.45, -Math.PI / 2, Math.PI / 2)
      : Math.sign(p) * Math.max(0, Math.abs(p) - 0.2) * 1.3;
    const yaw = this.ex.yaw;
    return new THREE.Vector3(-Math.sin(yaw) * Math.cos(sp), Math.sin(sp), -Math.cos(yaw) * Math.cos(sp));
  }

  forward() {
    const { yaw, pitch } = this.ex;
    return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }

  // ドラッグで視点（つかんで動かす感覚）。すぐには回さず、水の抵抗があるように少し遅れて追いつく
  dragLook(dx, dy) {
    this.lookBuf.yaw += dx * 0.004;
    this.lookBuf.pitch += dy * 0.003;
  }

  dragOrbit(dx, dy) {
    this.ob.theta -= dx * 0.008;
    this.ob.phi = THREE.MathUtils.clamp(this.ob.phi + dy * 0.005, -0.2, 1.35);
  }

  zoom(d) {
    if (this.mode === 'observe') {
      const s = this.ob.creature.data.size;
      this.ob.dist = THREE.MathUtils.clamp(this.ob.dist + d * 0.3 * Math.max(1, s / 3), Math.max(0.6, s * 1.1), Math.max(4, s * 5));
    } else {
      // ホイール・ピンチ：カメラをダイバーに寄せる・引く
      this.follow = THREE.MathUtils.clamp(this.follow + d * 0.35, 1.8, 8);
    }
  }

  // 高さの範囲（床から天井まで）と、壁・机・ビルで止まる判定（屋上より上なら越えられる）
  clampExplore() {
    const p = this.ex.pos;
    collideWorld(p, 0.9);
    const [lo, hi] = heightRange(p.x, p.z, p.y);
    p.y = THREE.MathUtils.clamp(p.y, lo, hi);
  }

  enterObserve(creature) {
    this.mode = 'observe';
    this.ob.creature = creature;
    this.ob.theta = creature.yaw + 0.5; // 斜め前から
    this.ob.phi = 0.28;
    this.ob.dist = Math.max(0.9, creature.data.size * 2.6); // 小さな子は近くから、巨大な子（クジラ）は遠くから
    // 屋根のある店・シーンの中：壁の外へ出ないよう、近めに・正面寄りから
    const p = creature.group.position;
    if (creature.loc?.indoor || embedAt(p.x, p.z, 0)?.roofed) {
      this.ob.dist = Math.min(this.ob.dist, 4.2);
      this.ob.theta = creature.yaw + 0.2;
    }
    this.smooth = 2.5;
  }

  exitObserve() {
    // ダイバーはいまいる場所（生き物のそば）から。カメラは観察していた向きのまま、うしろへ回る
    const cam = this.camera;
    this.clampExplore();
    const dir = new THREE.Vector3().copy(this.look).sub(cam.position).normalize();
    this.ex.yaw = Math.atan2(-dir.x, -dir.z);
    this.ex.pitch = -0.12;
    this.mode = 'explore';
    this.ob.creature = null;
    this.vel.set(0, 0, 0);
    this.smooth = 3;
  }

  // その場所へ一瞬で移る（ドアをくぐったとき・エリアマップから飛んだとき）
  teleport(x, z, yaw, y = 1.6) {
    this.ex.pos.set(x, y, z);
    this.ex.yaw = yaw;
    this.ex.pitch = -0.12;
    this.heading = yaw;
    this.clampExplore();
    this.demoRoute = null;
    this.demoCount = 0;
    this.vel.set(0, 0, 0);
    this.lookBuf.yaw = this.lookBuf.pitch = 0;
    this._placeCamera(1, 0, true);
  }

  // カメラの置き場所：ダイバーのうしろ少し上。あいだに壁・天井があれば、その手前まで寄る
  // （寄るのはすぐ、離れるのはゆっくり → ガクッと跳ばない）。
  // うしろが狭い（店の中でドアを背にしたとき など）は、上へ回りこんで見下ろす
  _freeBehind(pivot, back, want) {
    const q = new THREE.Vector3();
    const r = new THREE.Vector3();
    const room = locAt(pivot.x, pivot.z);
    for (let s = 0.4; s <= want + 1e-6; s += 0.2) {
      q.copy(pivot).addScaledVector(back, s);
      // 店の中：部屋の外（壁の向こうの何もない所）へは出ない
      if (room.indoor && (locAt(q.x, q.z) !== room || !room.view.contains(q.x, q.z, 0.1) || room.view.sdAt(q.x, q.z) < 0)) return Math.max(0.4, s - 0.2);
      r.copy(q);
      collideWorld(r, 0.25);
      const [lo, hi] = heightRange(q.x, q.z, q.y);
      if (Math.hypot(r.x - q.x, r.z - q.z) > 0.04 || q.y > hi + 0.25 || q.y < lo - 0.6) return Math.max(0.4, s - 0.2);
    }
    return want;
  }

  _placeCamera(k, dt, snap = false) {
    const cam = this.camera;
    const pivot = this.ex.pos.clone().add(new THREE.Vector3(0, 0.6, 0));
    const L = locAt(pivot.x, pivot.z);
    const tight = L.indoor || (embedAt(pivot.x, pivot.z, 0) && pivot.y < 5);
    const want = this.follow * (L.indoor ? 0.6 : tight ? 0.8 : 1);
    const backOf = (pitch) =>
      new THREE.Vector3(Math.sin(this.ex.yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(this.ex.yaw) * Math.cos(pitch));
    // 自分で決めた角度で入らなければ、上からの角度も試して、いちばん引ける角度にする
    let bestP = this.ex.pitch;
    let best = this._freeBehind(pivot, backOf(bestP), want);
    if (best < want * 0.75) {
      // 外では真上からにならないよう、少し見下ろす程度まで。店・シーンの中はもっと上からも
      for (const p of tight ? [-0.6, -0.95] : [-0.45, -0.7]) {
        if (p >= this.ex.pitch) continue;
        const f = this._freeBehind(pivot, backOf(p), want);
        if (f > best + 0.3) {
          best = f;
          bestP = p;
        }
      }
    }
    if (this.camPitch == null || snap) this.camPitch = bestP;
    else this.camPitch += (bestP - this.camPitch) * (1 - Math.exp(-dt * 2.5));
    // 角度を変えている途中も、壁を抜けないように測り直す
    const back = backOf(this.camPitch);
    const free = this._freeBehind(pivot, back, want);
    if (snap || free < this.camDist) this.camDist = free;
    else this.camDist += (free - this.camDist) * (1 - Math.exp(-dt * 1.5));
    // うしろにほとんど余裕がない（狭い店の中など）ときは、ダイバーの目線に切りかえる（ダイバーは消す）
    if (this.camDist < 1.1) this.eyeView = true;
    else if (this.camDist > 1.5) this.eyeView = false;
    const wantPos = this.eyeView ? this.ex.pos.clone().add(new THREE.Vector3(0, 0.25, 0)) : pivot.clone().addScaledVector(back, this.camDist);
    // 下から見上げるときも、カメラは床（地面）より下へもぐらない
    if (!this.eyeView) wantPos.y = Math.max(wantPos.y, heightRange(wantPos.x, wantPos.z, wantPos.y)[0] - 0.4);
    // ダイバーより少し先を見る（ダイバーは画面のまん中より少し下）。見下ろすときはダイバーのほうを見る
    const fl = this.swimDir(); // 泳ぐ向き（見上げているときは上、見下ろしているときは下）
    const down = THREE.MathUtils.clamp((this.ex.pitch - this.camPitch) / 0.8, 0, 1);
    const wantLook = pivot.clone().addScaledVector(fl, 2.5 * (1 - down * 0.6)).add(new THREE.Vector3(0, 0.55 * (1 - down), 0));
    if (this.eyeView) wantLook.copy(this.ex.pos).add(this.forward().multiplyScalar(4)).add(new THREE.Vector3(0, 0.25, 0));
    if (snap) {
      cam.position.copy(wantPos);
      this.look.copy(wantLook);
    } else {
      cam.position.lerp(wantPos, k);
      this.look.lerp(wantLook, Math.min(1, k * 1.4));
    }
    cam.lookAt(this.look);
    // それでもダイバーにくっつくほど近いときは、ダイバーを消す（頭の中が映らないように）
    this.tooClose = this.eyeView || cam.position.distanceTo(this.ex.pos) < 0.95;
  }

  // 自動観察：外では街の道をのんびり歩き、ときどき店に入る。店の中では少し歩いたら外へ出る。
  // 引っかかって進めないときは、別の行き先を選び直す
  _demoWalk(dt, t) {
    const p = this.ex.pos;
    const L = locAt(p.x, p.z);
    if (!this.demoRoute || !this.demoRoute.length || this.demoStuck > 4) {
      this.demoStuck = 0;
      this.demoCount = (this.demoCount || 0) + 1;
      if (L.indoor) {
        let goal = L.view.randomPoint(null, 0.6);
        if (this.demoCount > 4) {
          // 出口（ドアの外側）へ
          const d = DOORS.find((d) => d.loc === L.id);
          goal = { x: d.insideWorld.x, z: d.insideWorld.z + 0.8 };
        }
        this.demoRoute = L.view.route(p, goal, 0.35);
      } else if (this.demoCount > 2 && Math.random() < 0.35) {
        // 店のドアへ（道を通って近くまで → まっすぐドアへ）
        const d = DOORS[Math.floor(Math.random() * DOORS.length)];
        const front = { x: d.out.x + d.out.nx * 2.5, z: d.out.z + d.out.nz * 2.5 };
        const E = embedAt(front.x, front.z, 0);
        this.demoRoute = (E ? E.view.route(p, front, 0.35) : roadRoute(p, front)).concat([{ x: d.out.x + d.out.nx * 0.2, z: d.out.z + d.out.nz * 0.2 }]);
        if (E && !E.view.contains(p.x, p.z, 1)) this.demoRoute = roadRoute(p, front).concat([{ x: d.out.x + d.out.nx * 0.2, z: d.out.z + d.out.nz * 0.2 }]);
      } else {
        this.demoRoute = roadRoute(p, randomTownPoint());
      }
      if (!this.demoRoute.length) this.demoRoute = [{ x: p.x, z: p.z }];
    }
    const T = this.demoRoute[0];
    const dx = T.x - p.x;
    const dz = T.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < (L.indoor || embedAt(p.x, p.z, 0) ? 0.4 : 1.5)) {
      this.demoRoute.shift();
      return;
    }
    const slow = L.indoor || embedAt(p.x, p.z, 0);
    const sp = Math.min((L.indoor ? 0.9 : slow ? 1.4 : 2.2) * dt, dist);
    const bx = p.x;
    const bz = p.z;
    p.x += (dx / dist) * sp;
    p.z += (dz / dist) * sp;
    p.y = (L.indoor ? 1.45 : slow ? 1.8 : 3.2) + Math.sin(t * 0.13) * (slow ? 0.25 : 1.0);
    collideWorld(p, 0.9);
    // 進めていなければ数える
    if (Math.hypot(p.x - bx, p.z - bz) < sp * 0.2) this.demoStuck = (this.demoStuck || 0) + dt;
    else this.demoStuck = 0;
    const wantYaw = Math.atan2(-dx, -dz) + Math.sin(t * 0.07) * 0.3;
    let dy = wantYaw - this.ex.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.ex.yaw += dy * dt * 1.2;
    this.ex.pitch += (-0.04 - this.ex.pitch) * dt;
  }

  update(dt, input, { demo = false, t = 0 } = {}) {
    const cam = this.camera;
    this.smooth = Math.min(9, this.smooth + dt * 2.5); // 遷移直後だけゆっくり

    if (this.mode === 'observe' && this.ob.creature) {
      const cr = this.ob.creature;
      const c = cr.worldCenter;
      if (demo) this.ob.theta += dt * 0.25;
      const { theta, phi, dist } = this.ob;
      const wantPos = new THREE.Vector3(
        c.x + Math.cos(phi) * Math.sin(theta) * dist,
        Math.max(0.4, c.y + Math.sin(phi) * dist),
        c.z + Math.cos(phi) * Math.cos(theta) * dist,
      );
      // 少し下を見る → 生き物が画面の上寄りに映り、下の観察パネルとかぶらない
      const wantLook = c.clone().setY(c.y - dist * 0.22);
      // 回り込んだ先が壁の中なら、壁の手前まで寄せる。天井より上にも行かない
      if (wantPos.y < 100) collideWorld(wantPos, 0.5);
      wantPos.y = Math.min(wantPos.y, heightRange(wantPos.x, wantPos.z, c.y)[1] + 0.3);
      const k = 1 - Math.exp(-dt * Math.min(this.smooth, 6));
      cam.position.lerp(wantPos, k);
      this.look.lerp(wantLook, Math.min(1, k * 1.2));
      cam.lookAt(this.look);
      // ダイバーは生き物のそば（カメラから見て横）まで泳いでいき、生き物のほうを向く
      const s = cr.data.size || 1;
      const a = theta + 1.35; // 生き物の真横（カメラから見て右）→ 生き物とダイバーが並んで映る
      const rad = Math.max(1.0, s * 0.8 + 0.6);
      const goal = new THREE.Vector3(c.x + Math.sin(a) * rad, c.y + 0.1, c.z + Math.cos(a) * rad);
      const p = this.ex.pos;
      const to = goal.sub(p);
      const len = to.length();
      const sp = Math.min(len, moveSpeed(p) * 0.7 * dt);
      const before = p.clone();
      if (len > 0.05) p.addScaledVector(to, sp / len);
      this.clampExplore();
      this.vel.copy(p).sub(before).divideScalar(Math.max(dt, 1e-3));
      if (len > 0.6) this.heading = Math.atan2(-to.x, -to.z);
      else this.heading = Math.atan2(-(c.x - p.x), -(c.z - p.z));
      this.stroke += dt * (len > 0.6 ? 3.2 : 0.9);
      this.swimAmount = Math.min(1, this.vel.length() / 2.5);
      return;
    }

    // ドラッグした分の視点を、少しずつ回す（水の中でゆっくり振り向く感じ）
    const lk = 1 - Math.exp(-dt * 6);
    const dyaw = this.lookBuf.yaw * lk;
    const dpitch = this.lookBuf.pitch * lk;
    this.lookBuf.yaw -= dyaw;
    this.lookBuf.pitch -= dpitch;
    this.ex.yaw += dyaw;
    this.ex.pitch = THREE.MathUtils.clamp(this.ex.pitch + dpitch, -1.25, 1.25);
    if (demo) {
      const before = this.ex.pos.clone();
      this._demoWalk(dt, t);
      this.vel.copy(this.ex.pos).sub(before).divideScalar(Math.max(dt, 1e-3));
      this.heading = this.ex.yaw;
      this.stroke += dt * 2.4;
    } else {
      this.demoRoute = null;
      const mv = input.moveVector();
      const yaw = this.ex.yaw;
      const fwd = this.swimDir(!!input.padFree); // 見ている向き（上下も）へ泳ぐ
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const speed = moveSpeed(this.ex.pos); // 店の中・シーンの中はゆっくり、街の上は速く
      const moving = mv.lengthSq() > 0.001;
      // ひとかき：けった瞬間に少しだけ進み、あとはすーっと伸びる（カメラが揺れない程度に控えめ）
      this.stroke += dt * (moving ? 3.2 : 0.9);
      const surge = moving ? 0.95 + 0.15 * Math.max(0, Math.sin(this.stroke)) : 1;
      const want = new THREE.Vector3()
        .addScaledVector(fwd, mv.y * speed * surge)
        .addScaledVector(right, mv.x * speed * 0.8 * surge);
      want.y += mv.z * speed * 0.6;
      // 押しているあいだはじわっと加速、離すとすーっと流れて止まる
      this.vel.lerp(want, 1 - Math.exp(-dt * (moving ? 1.8 : 0.9)));
      if (!moving) this.vel.y *= Math.exp(-dt * 1.6); // 上下の流れは早めに止まる（離したあと、ふわふわ上がり続けないように）
      // 矢印の左右・画面のスティックの左右は、向きを変える。じわっと回りはじめる
      const turnIn = (input.keys.has('ArrowLeft') ? 1 : 0) - (input.keys.has('ArrowRight') ? 1 : 0) - (input.joyTurn || 0);
      this.turnVel = (this.turnVel || 0) + (turnIn * 1.5 - (this.turnVel || 0)) * (1 - Math.exp(-dt * 3));
      this.ex.yaw += this.turnVel * dt;
      if (this.vel.lengthSq() > 1e-5) {
        const before = this.ex.pos.clone();
        this.ex.pos.addScaledVector(this.vel, dt);
        this.clampExplore();
        // 壁にぶつかったら、その向きの勢いは消える（押し出された分で、逆に速くなることはない）
        if (dt > 0) {
          const real = this.ex.pos.clone().sub(before).divideScalar(dt);
          const v = this.vel.length();
          if (real.length() > v) real.setLength(v);
          this.vel.lerp(real, 0.5);
        }
      }
      // ダイバーは泳ぐ向きを向く（横・うしろへ泳ぐときは、カメラの向きに少し寄せて、くるっと回りすぎないように）
      const flat = Math.hypot(this.vel.x, this.vel.z);
      if (flat > 0.25) {
        let h = Math.atan2(-this.vel.x, -this.vel.z);
        let dh = Math.atan2(Math.sin(h - yaw), Math.cos(h - yaw));
        if (Math.abs(dh) > Math.PI * 0.6) dh = 0; // うしろへ下がるときは向きを変えない（後ろ泳ぎ）
        this.heading = yaw + dh * 0.85;
      } else if (moving || Math.abs(this.turnVel) > 0.05) this.heading = yaw;
    }
    this.swimAmount = demo ? 0.6 : Math.min(1, this.vel.length() / 2.5);

    // カメラ：ダイバーのうしろからついていく。揺らさない・傾けない
    const k = 1 - Math.exp(-dt * Math.min(this.smooth, 5));
    this._placeCamera(k, dt);
  }
}
