// =============================================================
//  画面のUI（DOM）
// =============================================================
import { AREAS, areaById, zoneOf } from '../data/areas.js';
import { genresWithFacilities, GENRE_LIST, genreOfArea } from '../world/landmarks.js';
import { createToolbar, makeButton, icon } from './yk-buttons.mjs';
import { RESIDENTS } from '../data/residents.js';

import { TownMap, MAP_ASPECT } from './minimap.js';
import { isStandalone } from './phoneLayout.js';
import { YakaiNeonUI } from './neon.js';

// ネオンUIの画像（assets/yakai-ui/）：生き物の種類 → イラスト、施設 → 背景
const NEON_ASSETS = 'assets/yakai-ui/';
const SPECIES_IMG = {
  kyaba_umiushi: 'nudibranch', konbini_yadokari: 'hermit', dj_shiomaneki: 'crab', bodyguard_shako: 'mantis',
  host_kouika: 'cuttlefish', yopparai_tako: 'octopus', snack_coelacanth: 'coelacanth', karaoke_kujira: 'whale',
  taxi_kame: 'turtle', mama_tatsu: 'seahorse', penguin_bandman: 'penguin', maguro_dekotora: 'tuna',
  haishin_rakko: 'otter', maid_kaeru: 'frog', bartender_ashika: 'seal', nautilus_gakusei: 'nautilus',
};
const PLACE_IMG = {
  alley: 'alley', taxi: 'taxi', hostclub: 'host', konbini: 'store', karaoke: 'karaoke', abyss: 'dj', undertow: 'live',
  rouge: 'cabaret', kpark: 'park', nocturne: 'bar', park: 'park', studentroom: 'atelier', decotora: 'road', concafe: 'cafe',
  'door:snack': 'snack', 'door:streamer': 'stream',
};
// ネオンUIは押すたびに描き直すので、画像をたくさん読みなおす。たまに読みそこねた画像は、2回まで読みなおす
function retryNeonImages(el) {
  if (el.dataset.retry) return;
  el.dataset.retry = '1';
  el.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (img.tagName !== 'IMG') return;
      const n = Number(img.dataset.retry || 0);
      if (n >= 2) return;
      img.dataset.retry = String(n + 1);
      setTimeout(() => (img.src = img.src.replace(/[?#].*$/, '') + `?r${n + 1}`), 300);
    },
    true,
  );
}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class Hud {
  constructor(h, { touch }) {
    this.h = h; // ハンドラー
    this.touch = touch;
    this.bubbleTimer = 0;
    this.bubbleCreature = null;

    // 操作の説明はタイトル画面だけ（遊んでいる間は文字を出しすぎない）
    $('title-hint').textContent = touch
      ? '左下のスティックで移動（ふちの▲▼で上下）・スワイプで見回す・生き物をタップで観察'
      : 'WASDで泳ぐ・Space/Qで上下・ドラッグで見回す・生き物をクリックで観察';
    $('obs-hint').textContent = touch
      ? '指でなでる／「餌をあげる」でエサを選ぶ／ピンチで拡大'
      : '生き物の上をドラッグでなでる／「餌をあげる」でエサを選ぶ／ホイールで拡大';

    $('btn-start').addEventListener('click', (e) => {
      e.stopPropagation();
      h.onStart();
    });
    $('title').addEventListener('click', () => h.onStart());
    // 左下：探索のボタン（夜海不夜城のボタン素材。白い細線と線画アイコン）
    this.toolbar = createToolbar($('hud-explore'), {
      show: ['areas', 'map', 'book', 'home', 'help', 'sound', 'fullscreen'],
      handlers: {
        areas: () => h.onOpenMap('list'),
        map: () => h.onOpenMap('map'),
        book: () => h.onOpenZukan(),
        home: () => h.onHub(),
        help: () => h.onGuide?.(),
        sound: () => h.onSound(),
        fullscreen: () => toggleFullscreen(),
      },
    });
    if (!document.fullscreenEnabled || isStandalone()) this.toolbar.buttons.get('fullscreen')?.remove(); // 全画面にできない／ホーム画面から開いて、もう全画面
    // エサ：押すとエサを選ぶパネル（food-picker.js）が開く。選んだら画面の好きな場所をクリックして投げる（G キーで、さっきのエサを前へ）
    {
      const fb = makeButton('feed', { label: 'エサ', sub: 'FEED', key: 'G', kind: 'plain', onClick: (e) => {
        e.stopPropagation();
        h.onFeed();
      } });
      fb.setAttribute('aria-pressed', 'false');
      this.toolbar.buttons.get('book')?.after(fb);
      this.feedBtn = fb;
      $('aim-cancel').addEventListener('click', (e) => {
        e.stopPropagation();
        h.onCancelAim();
      });
    }
    $('map-hub').addEventListener('click', () => {
      this.closeModals();
      h.onHub();
    });

    $('nav-clear').addEventListener('click', (e) => {
      e.stopPropagation();
      h.onClearRoute();
    });
    $('door-prompt').addEventListener('click', (e) => {
      e.stopPropagation();
      h.onDoor();
    });
    // 街の住人のパネル
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.closeModals()));
    document.querySelectorAll('.modal').forEach((m) =>
      m.addEventListener('click', (e) => {
        if (e.target === m) this.closeModals();
      }),
    );
    // UIを触っても「操作した」と数える（展示の自動モード解除用）
    document.addEventListener('pointerdown', () => h.onAny(), true);


    $('movepad').classList.remove('hidden');

    this.buildActions();

    // 右上のミニマップ（クリックでエリアマップ）と、エリアマップの大きな地図（クリックでそのエリアへ）
    this.minimap = new TownMap($('minimap'), { radar: true });
    this.bigmap = new TownMap($('map-big'), { labels: true });
    const fitMini = () => this.minimap.resize(document.body.classList.contains('phone-land') ? 88 : innerWidth <= 640 ? 104 : 150); // スマホの横画面は小さく
    fitMini();
    addEventListener('resize', fitMini);
    // フォントが後から読めたら地名を描き直す
    document.fonts?.ready.then(() => {
      this.minimap.w = 0;
      fitMini();
    });
    $('minimap').addEventListener('click', (e) => {
      e.stopPropagation();
      h.onOpenMap();
    });
    $('map-big').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const d = this.bigmap.districtAtPx(e.clientX - r.left, e.clientY - r.top);
      this.closeModals();
      if (d.facility) h.onRouteTo(d.facility); // お店：光る道で案内
      else h.onGoArea(d.area.id);
    });
  }

  // 毎フレーム：地図の自分の位置・向き・見つけた生き物
  drawMaps(state) {
    this.minimap.draw(state);
    if (!$('map-modal').classList.contains('hidden')) this.bigmap.draw(state);
  }

  // ---------- 観察パネル・住人のパネルのボタン ----------
  //  はじめて見つけた子だけ「発見する」（押すと図鑑に登録）。その下に「餌をあげる」「撮影」「もどる」
  buildActions() {
    const h = this.h;
    const mk = (row, list) => {
      const el = $(row);
      el.innerHTML = '';
      const out = {};
      for (const [name, opts] of list) {
        const b = makeButton(name, { ...opts, onClick: (e) => {
          e.stopPropagation();
          opts.onClick();
        } });
        b.classList.add(`act-${name}`);
        el.appendChild(b);
        out[name] = b;
      }
      return out;
    };
    this.obsBtns = mk('obs-actions', [
      ['discover', { onClick: () => h.onDiscover() }],
      ['feed', { key: 'X', onClick: () => h.onFeedObserve() }],
      ['photo', { onClick: () => h.onPhoto() }],
      ['back', { label: 'もどる', key: 'Esc', onClick: () => h.onBack() }],
    ]);
    this.rsBtns = mk('rs-actions', [
      ['discover', { onClick: () => h.onDiscoverResident() }],
      ['feed', { key: 'X', onClick: () => h.onFeedResident() }],
      ['photo', { onClick: () => h.onPhotoResident() }],
      ['back', { label: 'もどる', key: 'Esc', onClick: () => h.onResBack() }],
    ]);
    this.setDiscover('obs', false);
    this.setDiscover('rs', false);
  }
  // 「発見する」ボタンを出す・消す（which：'obs' 観察パネル ／ 'rs' 住人のパネル）
  setDiscover(which, on) {
    const b = (which === 'obs' ? this.obsBtns : this.rsBtns)?.discover;
    if (b) b.hidden = !on;
    // 発見する前は、名前は「？？？」
    if (which === 'obs' && this.observing) $('obs-name').textContent = on ? '？？？' : this.observing.data.name;
    if (which === 'rs' && this.rsRes) $('rs-name').textContent = on ? '？？？' : this.rsRes.name;
    $(which === 'obs' ? 'observe' : 'resident').classList.toggle('undiscovered', !!on);
  }

  // 下のバーの「エサ」ボタン：パネルが開いているあいだ押された見た目に
  setFeedPressed(v) {
    this.feedBtn?.setAttribute('aria-pressed', String(!!v));
  }
  // 投げる場所えらびの案内（null で消す）
  setAim(text) {
    const el = $('aim-hint');
    el.classList.toggle('hidden', !text);
    if (text) $('aim-text').textContent = text;
  }

  start() {
    $('title').classList.add('hidden');
  }
  showTitle() {
    $('title').classList.remove('hidden');
  }
  loaded() {
    $('loading').classList.add('hidden');
  }

  // 画面左上：「生活圏 ｜ エリア」（例：歓楽街 ｜ 路地裏）。色は生活圏の色
  setArea(area) {
    const g = genreOfArea(area.id);
    document.documentElement.style.setProperty('--area', g.color);
    const chip = $('area-chip');
    chip.querySelector('.num').textContent = String(GENRE_LIST.indexOf(g) + 1).padStart(2, '0');
    chip.querySelector('.name').textContent = g.name;
    chip.querySelector('.en').textContent = `${area.name}　/　${g.en}`;
  }

  areaBanner(area) {
    document.querySelectorAll('.toast.area').forEach((t) => t.remove()); // 前のエリア名は消す
    const g = genreOfArea(area.id);
    const t = document.createElement('div');
    t.className = 'toast area';
    t.innerHTML = `${esc(g.name)}<small>${esc(area.name)}　/　${esc(g.en)}</small>`;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2900);
  }

  // 道中のできごとの一文（ナレーション。生き物のセリフではない）
  scene(text) {
    document.querySelectorAll('.toast.scene').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast scene';
    t.textContent = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 5200);
  }

  toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2900);
  }

  setClock(hour) {
    const h = Math.floor(hour);
    const m = Math.floor((hour - h) * 60);
    $('clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // 発見：種類ごとの点（見つけた種類は白く塗る）と、見つけた個体の数（データの値のまま）
  setFound(n, total) {
    const el = $('found');
    el.querySelector('.ct').textContent = `${n} / ${total}`;
    const sp = this.h.speciesState ? this.h.speciesState() : [];
    const dots = el.querySelector('.dots');
    if (dots.children.length !== sp.length) dots.innerHTML = sp.map(() => '<i></i>').join('');
    sp.forEach((on, i) => dots.children[i].classList.toggle('on', !!on));
    el.title = `見つけた種類 ${sp.filter(Boolean).length} / ${sp.length}　・　個体 ${n} / ${total}`;
  }

  // 右下の案内：近づいたときだけ。ctx = { title, sub, label, action: 'observe' | 'enter' | 'map' | null }
  setContext(ctx) {
    const key = ctx ? `${ctx.title}|${ctx.sub}|${ctx.action}|${ctx.label}` : '';
    if (this.ctxKey === key) return;
    this.ctxKey = key;
    const el = $('context');
    el.classList.toggle('hidden', !ctx);
    if (!ctx) return;
    el.querySelector('.ctx-title').textContent = ctx.title || '';
    el.querySelector('.ctx-sub').textContent = ctx.sub || '';
    el.querySelector('.ctx-info').classList.toggle('hidden', !ctx.title);
    el.querySelector('.ctx-label').textContent = ctx.label || '';
    el.querySelector('.ctx-label').classList.toggle('hidden', !ctx.label);
    const bar = el.querySelector('.ctx-actions');
    bar.innerHTML = '';
    if (ctx.action) {
      const name = ctx.action === 'map' ? 'map' : ctx.action;
      const b = makeButton(name, { kind: 'primary', key: 'E', label: ctx.action === 'map' ? '行き先を選ぶ' : undefined, onClick: (e) => {
        e.stopPropagation();
        this.h.onContext();
      } });
      bar.append(b);
    }
  }

  // ---------- 観察パネル ----------
  showObserve(c) {
    $('hud-explore').classList.add('hidden');
    $('movepad').classList.add('hidden');
    $('observe').classList.remove('hidden');
    this.observing = c;
    this.hideBubble();
    $('obs-say').classList.add('hidden');
    $('obs-name').textContent = c.data.name;
    $('obs-sub').textContent = `${c.data.base} × ${c.data.human}　${c.data.sex || ''}`;
    this.updateObserve(c);
  }

  hideObserve() {
    $('observe').classList.add('hidden');
    this.observing = null;
    $('hud-explore').classList.remove('hidden');
    $('movepad').classList.remove('hidden');
    this.hideBubble();
  }

  updateObserve(c) {
    const full = Math.round(c.affinity);
    let s = '';
    for (let i = 0; i < 5; i++) s += i < Math.ceil(full / 2) ? '♥' : '<span class="off">♥</span>';
    $('obs-hearts').innerHTML = `親密度 ${s}`;
    const label = {
      idle: 'ぼんやりしている',
      wander: 'うろうろしている',
      seek: 'エサに気づいた！',
      eat: '食べている',
      sleep: '眠っている',
      doze: 'うとうと居眠りしている',
      goHang: 'お気に入りの場所へ向かっている',
      hang: c.data.hangout?.label || 'くつろいでいる',
      react: { happy: 'うれしそう', angry: '怒っている', hide: '隠れてしまった', refuse: 'そっぽを向いた' }[c.react] || '',
    }[c.state];
    $('obs-state').textContent = label || '';
    // お腹と眠気のメーター
    const food = 1 - (c.hunger ?? 0.5);
    const sl = c.state === 'sleep' ? 1 : c.sleepiness ?? 0;
    const foodWord = food < 0.2 ? 'ぺこぺこ' : food < 0.35 ? 'お腹が空いた' : food > 0.85 ? 'まんぷく' : 'ふつう';
    const sleepWord = c.state === 'sleep' ? '眠っている' : c.state === 'doze' ? '居眠り中' : sl > 0.85 ? 'うとうと' : sl > 0.6 ? 'ねむそう' : sl < 0.25 ? 'ぱっちり' : 'ふつう';
    $('obs-needs').innerHTML = `<span class="need">おなか<span class="bar food"><i style="width:${Math.round(food * 100)}%"></i></span><span class="word${food < 0.35 ? ' alert' : ''}">${foodWord}</span></span>
      <span class="need">ねむけ<span class="bar sleep"><i style="width:${Math.round(sl * 100)}%"></i></span><span class="word${sl > 0.6 ? ' alert' : ''}">${sleepWord}</span></span>`;
  }

  // ---------- 吹き出し ----------
  // 生き物は喋らない：セリフの吹き出しは出さない
  say() {}

  // 1文字ずつ出す
  typeInto(el, text, unhide = false) {
    if (unhide) el.classList.remove('hidden');
    const chars = [...text];
    let i = 0;
    el.textContent = '';
    clearInterval(this.typeTimer);
    this.typeTimer = setInterval(() => {
      el.textContent = chars.slice(0, ++i).join('');
      if (i >= chars.length) clearInterval(this.typeTimer);
    }, 45);
  }

  hideBubble() {
    $('bubble').classList.add('hidden');
    this.bubbleCreature = null;
  }

  // 生き物の頭の上に吹き出しを追従させる
  updateBubble(dt, project) {
    if (!this.bubbleCreature) return;
    this.bubbleTimer -= dt;
    if (this.bubbleTimer <= 0) return this.hideBubble();
    const p = project(this.bubbleCreature);
    const b = $('bubble');
    if (!p) {
      b.style.visibility = 'hidden';
      return;
    }
    b.style.visibility = '';
    const w = b.offsetWidth;
    const x = Math.min(window.innerWidth - 16 - w / 2, Math.max(16 + w / 2, p.x));
    const y = Math.max(b.offsetHeight + 70, p.y - 16);
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
  }

  // 店のドアの案内（null で隠す）
  setDoorPrompt() {
    // 入店の案内は、右下の「入る」（setContext）にまとめた
  }

  setHover(text, x, y) {
    const l = $('label');
    if (!text) return l.classList.add('hidden');
    l.textContent = text;
    l.style.left = `${x}px`;
    l.style.top = `${y}px`;
    l.classList.remove('hidden');
  }

  setDemoCaption(text) {
    const d = $('demo-caption');
    if (!text) return d.classList.add('hidden');
    d.textContent = text;
    d.classList.remove('hidden');
  }

  setExploreVisible(v) {
    $('hud-explore').classList.toggle('hidden', !v);
    if (!v) this.setContext(null);
    $('movepad').classList.toggle('hidden', !v);
  }

  // ---------- エリアマップ ----------
  // counts：エリアごとの見つけた数 / facCounts：お店ごとの、まだ見つけていない生き物の数
  openMap(currentId, counts, facCounts = {}, mode = 'map') {
    $('map-modal').classList.remove('hidden');
    requestAnimationFrame(() => (mode === 'list' ? $('map-list') : $('map-big')).scrollIntoView({ block: 'start' }));
    const box = $('map-modal').querySelector('.modal-box');
    // スマホの横画面：地図は左に、画面の高さいっぱいで（右に行き先の一覧。css/phone-land.css）
    if (document.body.classList.contains('phone-land')) this.bigmap.resize(Math.round(Math.min(box.clientWidth * 0.56, (innerHeight - 28) * MAP_ASPECT)));
    else this.bigmap.resize(Math.min(768, box.clientWidth - 32));
    // 地図の下：行き先（ネオンUI）。カードを選んで「ワープ」ですぐ行く。地図のお店を押すと、今までどおり光る道で案内
    const destinations = genresWithFacilities().flatMap(({ genre, facilities }) =>
      facilities.map((f) => {
        const n = facCounts[f.id] || 0;
        return { id: f.id, name: `${f.label}${n ? `　？${n}` : ''}`, zone: genre.name, image: PLACE_IMG[f.id] ? `p-${PLACE_IMG[f.id]}.webp` : '' };
      }),
    );
    this.neonMap?.destroy();
    retryNeonImages($('map-list'));
    this.neonMap = YakaiNeonUI.mount($('map-list'), {
      view: 'map',
      assetBase: NEON_ASSETS,
      species: [],
      destinations,
      onWarp: (place) => {
        this.closeModals();
        this.h.onGoFacility(place.id);
        return '';
      },
      onClose: () => this.closeModals(),
    });
    // 行き先の中の「図鑑」：図鑑を開く
    $('map-list').querySelector('.ynu')?.addEventListener('click', (e) => {
      if (!e.target.closest('[data-view="dex"]')) return;
      e.stopImmediatePropagation();
      this.closeModals();
      this.h.onOpenZukan();
    }, true);
    $('map-modal').classList.remove('hidden');
  }

  setNearCard() {
    // お店の案内は、右下（setContext）にまとめた
  }

  // 道案内中の表示（null で隠す）
  setNavChip(f) {
    const id = f ? f.id : '';
    if (this.navId === id) return;
    this.navId = id;
    const el = $('nav-chip');
    el.classList.toggle('hidden', !f);
    if (!f) return;
    el.style.setProperty('--gc', f.genre.color);
    el.querySelector('.nv-text').textContent = f.label;
  }

  setSound(on) {
    const b = this.toolbar.buttons.get('sound');
    if (!b) return;
    b.querySelector('.yk-icon').replaceWith(icon(on ? 'sound' : 'muted'));
    b.querySelector('.yk-label').textContent = on ? '音量' : '消音';
    b.title = on ? '音を消す' : '音を出す';
  }

  // ---------- 街の住人の個体情報 ----------
  // info = { res, met, aff, knowFood }
  showResident(info) {
    $('observe').classList.add('hidden');
    $('resident').classList.remove('hidden');
    $('hud-explore').classList.add('hidden');
    $('movepad').classList.add('hidden'); // 移動パッドがパネルに重ならないように
    this.setContext(null);
    $('rs-say').classList.add('hidden');
    this.updateResident(info);
  }

  updateResident({ res, aff, knowFood }) {
    const sp = res.species;
    this.rsRes = res;
    if (!$('resident').classList.contains('undiscovered')) $('rs-name').textContent = `${res.name}`;
    $('rs-sub').textContent = `${sp.name}　・　${res.trait.label}`;
    const rar = $('rs-rarity');
    rar.textContent = res.rarity.id === 'common' ? '' : `${res.rarity.mark} ${res.rareKind ? res.rareKind.label : res.rarity.label}`;
    rar.className = `rs-rarity r-${res.rarity.id}`;
    $('rs-hearts').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < aff ? 'on' : ''}">♥</i>`).join('');
    const cm = Math.round(sp.size * 0.82 * res.scale * 100);
    const facts = [
      ['性別', res.sex],
      ['年齢', res.age.label],
      ['大きさ', cm >= 100 ? `${(cm / 100).toFixed(1)} m` : `${cm} cm`],
      ['体つき', res.build.label],
      ['色', `<span class="sw" style="background:${res.color}"></span>${esc(res.colorLabel)}`],
      ['好物', knowFood ? esc(res.food.name) : '？？？（エサをあげるとわかる）'],
      ['よくいる所', esc(res.homeLabel)],
    ];
    $('rs-facts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }

  sayResident(text) {
    const el = $('rs-say');
    el.classList.remove('hidden');
    this.typeInto(el, text);
  }

  hideResident() {
    $('resident').classList.add('hidden');
    $('hud-explore').classList.remove('hidden');
    $('movepad').classList.remove('hidden');
  }

  // ---------- 図鑑（ネオンUI） ----------
  // 種類ごとに1枚。くわしい欄の「発見した個体」には、見つけた主役の個体（色ちがい・ひなも）と、出会った街の住人が並ぶ
  openZukan(creatures, save) {
    const list = creatures.filter((d) => d.species === d.id);
    const species = list.map((sp, i) => {
      const members = creatures.filter((d) => d.species === sp.id);
      const img = SPECIES_IMG[sp.id] ? `c-${SPECIES_IMG[sp.id]}.webp` : '';
      const found = members.filter((m) => save.isDiscovered(m.id));
      const res = RESIDENTS[sp.id] || [];
      const individuals = [
        ...found.map((m) => ({
          id: m.id,
          name: m.tag ? `${sp.name}（${m.tag}）` : sp.name,
          found: true,
          location: [...new Set([m.area].map((a) => areaById(a)?.name || ''))].join(''),
          note: [m.sex, m.desc, m.personality !== sp.personality ? m.personality : ''].filter(Boolean).join('　'),
          image: img,
          reference: true,
        })),
        ...res
          .filter((r) => save.isMet(r.id))
          .map((r) => ({
            id: r.id,
            name: `${r.name}${r.rarity.mark ? ` ${r.rarity.mark}` : ''}`,
            found: true,
            location: r.homeLabel ? `街の住人・${r.homeLabel}` : '街の住人',
            note: `${r.age.label}・${r.trait.label}・${r.colorLabel}${save.getResAff(r.id) ? `・${'♥'.repeat(save.getResAff(r.id))}` : ''}`,
            image: img,
            reference: true,
          })),
      ];
      return {
        id: sp.id,
        name: sp.name,
        number: `No.${String(i + 1).padStart(3, '0')}`,
        found: found.length > 0,
        image: img,
        subtitle: `${sp.base} × ${sp.human}　／　${areaById(sp.area)?.name || ''}・${sp.active[0]}:00〜${fmtH(sp.active[1])}`,
        overview: sp.personality,
        individuals,
      };
    });
    this.neonDex?.destroy();
    retryNeonImages($('zukan-neon'));
    this.neonDex = YakaiNeonUI.mount($('zukan-neon'), {
      view: 'dex',
      assetBase: NEON_ASSETS,
      species,
      destinations: [],
      onClose: () => this.closeModals(),
    });
    // 図鑑の中の「行き先」：エリアマップの行き先へ
    this.neonDex.root = $('zukan-neon').querySelector('.ynu');
    this.neonDex.root?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view="map"]');
      if (!b) return;
      e.stopImmediatePropagation();
      this.closeModals();
      this.h.onOpenMap('list');
    }, true);
    $('zukan-modal').classList.remove('hidden');
  }

  closeModals() {
    document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
  }

  get modalOpen() {
    return [...document.querySelectorAll('.modal')].some((m) => !m.classList.contains('hidden'));
  }
}

function fmtH(h) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${hh}:${String(mm).padStart(2, '0')}`;
}

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  } catch (e) {
    /* 対応していないブラウザ */
  }
}

export { toggleFullscreen };
