// =============================================================
//  スマホの向き（2026-12-18）
//  ・スマホを横にしたとき：body に phone-land を付ける → css/phone-land.css が横画面用に並べかえる
//      左下：移動スティック・上下　／　右下：探索のボタン（アイコンだけの1列）
//  ・スマホを縦にしたとき：「横にして遊んでください」を出す（「このまま遊ぶ」で閉じられる）
//  ・Android など全画面にできるブラウザは、「潜る」で全画面にして横に固定する
//  タブレット・パソコンは今までどおり（短い辺が 600px より大きければスマホとみなさない）
// =============================================================
const PHONE_MAX = 600;

// ホーム画面のアイコンから開いたとき（ブラウザの枠がない＝もう全画面）
export function isStandalone() {
  return matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
}

export function isPhone() {
  return Math.min(innerWidth, innerHeight) <= PHONE_MAX;
}

export function setupPhoneLayout(touch) {
  if (!touch) return;
  const body = document.body;
  const rot = document.createElement('div');
  rot.id = 'rotate-hint';
  rot.className = 'rotate-hint hidden';
  rot.setAttribute('role', 'dialog');
  rot.setAttribute('aria-label', 'スマホを横にしてください');
  rot.innerHTML = `<div class="rh-in">
    <img class="rh-logo" src="assets/logo.svg" alt="夜海不夜城">
    <svg class="rh-phone" viewBox="0 0 48 48" aria-hidden="true"><rect x="15" y="6" width="18" height="36" rx="3"/><path d="M22 37h4"/></svg>
    <p>スマホを横にして遊んでください</p>
    <small>横にならないときは、画面の向きのロックを外してください</small>
    <button type="button" class="rh-skip">このまま縦で遊ぶ</button>
  </div>`;
  body.appendChild(rot);
  let skipped = false;
  rot.querySelector('.rh-skip').addEventListener('click', (e) => {
    e.stopPropagation();
    skipped = true;
    update();
  });
  // タイトル画面への「タップで始まる」に届かないように
  rot.addEventListener('click', (e) => e.stopPropagation());
  function update() {
    const phone = isPhone();
    const land = phone && innerWidth > innerHeight;
    body.classList.toggle('phone-land', land);
    rot.classList.toggle('hidden', !phone || land || skipped);
  }
  update();
  addEventListener('resize', update);
  addEventListener('orientationchange', update);
}

// 「潜る」を押したとき（指で押したときにしか全画面にできない）：全画面 → 横に固定。できないブラウザ（iPhone の Safari など）では何もしない
export function enterLandscape() {
  if (!isPhone()) return;
  // ホーム画面から開いたときは、もう全画面。横に固定だけ（できる端末だけ）
  if (isStandalone()) {
    screen.orientation?.lock?.('landscape')?.catch?.(() => {});
    return;
  }
  if (!document.fullscreenEnabled || document.fullscreenElement) return;
  try {
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => screen.orientation?.lock?.('landscape'))
      .catch(() => {});
  } catch {
    /* 対応していないブラウザ */
  }
}
