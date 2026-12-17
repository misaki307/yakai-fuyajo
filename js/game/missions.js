// =============================================================
//  ミッション：街を泳ぐ「目あて」を、いつも1つだけ出しておく（左上の札）
//   （2026-12-17 ユーザー指示「ミッション一個だけでいい」。前は3枠同時だった）
//   達成するたびに、次の3種類を順番に出す（D.turn = 0 → 1 → 2 → 0 …）
//   0：見つける … まだ見つけていない生き物を見つける（ぜんぶ見つけたら、ある種類をじっくり観察する）
//   1：一緒に泳ぐ／エサ … ある生き物のそばを一緒に泳ぐ（エサをあげると、なついてついてくる）・エサをあげる
//   2：散歩 … あるお店・場所の中を泳ぐ（ジャンル＝歓楽街などをぐるっと、のときもある）
//  達成すると「ミッション達成！」→ 少しして次のミッション。札を押すと、そこへの光る道を出す
//  進みぐあいと達成の数は save（このブラウザ）に残る。自動観察（デモ）中は進まない
//  main.js から：update(dt, {...}) を毎フレーム、event('observe' | 'ate', creature) を観察・エサのとき
// =============================================================
import { BUDDY } from './buddy.js';
import { areaById } from '../data/areas.js';
import { GENRE_LIST } from '../world/landmarks.js';

const SWIM_GOAL = 35; // 一緒に泳ぐ距離（m）
const NEAR = 7; // 「そば」とみなす距離（m。大きい子はもっと遠くても）
const ZONE_GOAL = 120; // ジャンル（歓楽街など）を散歩する距離
const NEXT_DELAY = 3.2; // 達成してから次のミッションが出るまで（秒）
const RECENT = 8; // 同じミッションが続けて出ないように覚えておく数

const FIND_NEAR = 6; // 見つける：これより近づいたら見つけたことにする（m）
const ICON = { find: '見つける', observe: '観察', swim: '一緒に泳ぐ', feed: 'エサ', stroll: '散歩', zone: '散歩' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// 散歩の距離：店の中は短め、広い所は長め
function strollGoal(f) {
  if (f.go.kind === 'door') return 25;
  if (f.id === 'decotora') return 80;
  if (f.go.kind === 'plaza' || f.id === 'park' || f.id === 'kpark') return 50;
  return 40;
}

export function buildMissions({ el, save, creatures, facilities, stage, hud, ambience, routeToFacility, facilityOf }) {
  const D = (save.data.missions ||= { active: [], done: 0, recent: [] });
  const byId = (id) => creatures.find((c) => c.data.id === id);
  const speciesName = (sp) => creatures.find((c) => c.data.id === sp)?.data.name || sp;
  const facById = (id) => facilities.find((f) => f.id === id);
  const busy = new Set(); // いま出ているミッションの的（同じものを2つ出さない）
  // 札は最初はたたんでおく（「MISSION ＋」の小さな札だけ）。開いた・閉じたはおぼえておく
  const OPEN_KEY = 'yakai.missions.open';
  let collapsed = localStorage.getItem(OPEN_KEY) !== '1';
  let lastHtml = '';

  // ---------- ミッションを作る ----------
  const fresh = (key) => !busy.has(key) && !D.recent.includes(key);
  function make(slot) {
    busy.clear();
    for (const m of D.active) if (m) busy.add(m.key);
    if (slot === 0) {
      // まだ見つけていない子（まだ見つけていない種類を先に）
      const unseen = creatures.filter((c) => !save.isDiscovered(c.data.id) && fresh(`find:${c.data.id}`));
      const newSp = unseen.filter((c) => !creatures.some((d) => d.data.species === c.data.species && save.isDiscovered(d.data.id)));
      const c = pick(newSp.length ? newSp : unseen);
      if (c) return { kind: 'find', id: c.data.id, key: `find:${c.data.id}`, goal: 1, prog: 0 };
      const sps = [...new Set(creatures.map((c) => c.data.species))].filter((s) => fresh(`observe:${s}`));
      const s = pick(sps.length ? sps : [...new Set(creatures.map((c) => c.data.species))]);
      return { kind: 'observe', id: s, key: `observe:${s}`, goal: 1, prog: 0 };
    }
    if (slot === 1) {
      // 一緒に泳ぐ（ときどきエサ）。知っている種類を優先（名前でさがせるように）
      const all = [...new Set(creatures.filter((c) => !c.giant).map((c) => c.data.species))];
      const known = all.filter((s) => creatures.some((c) => c.data.species === s && save.isDiscovered(c.data.id)));
      const kind = Math.random() < 0.35 ? 'feed' : 'swim';
      const pool = (known.length >= 3 ? known : all).filter((s) => fresh(`${kind}:${s}`));
      const s = pick(pool.length ? pool : all);
      return { kind, id: s, key: `${kind}:${s}`, goal: kind === 'swim' ? SWIM_GOAL : 1, prog: 0 };
    }
    // 散歩：お店・場所（ときどきジャンルまるごと）
    if (Math.random() < 0.25) {
      const g = pick(GENRE_LIST.filter((x) => fresh(`zone:${x.name}`))) || pick(GENRE_LIST);
      return { kind: 'zone', id: g.name, key: `zone:${g.name}`, goal: ZONE_GOAL, prog: 0 };
    }
    const fs = facilities.filter((f) => fresh(`stroll:${f.id}`));
    const f = pick(fs.length ? fs : facilities);
    return { kind: 'stroll', id: f.id, key: `stroll:${f.id}`, goal: strollGoal(f), prog: 0 };
  }

  // ミッションは1つだけ（前の3枠のセーブが残っていたら、まだのものを1つ残す）
  D.turn ??= 0;
  const keep = D.active.find((m) => m && !m.doneAt);
  D.active = [keep || make(D.turn)];
  save.save();

  // ---------- 文 ----------
  function text(m) {
    if (m.kind === 'find') {
      const c = byId(m.id);
      const name = c ? `${c.data.name}${c.data.tag && !c.data.name.includes(c.data.tag) ? `（${c.data.tag}）` : ''}` : m.id; // 名前に個体の印（パパ・ブルーなど）が入っていなければ足す
      const a = c && areaById(c.data.area);
      return { title: `${name}を見つける`, sub: a ? `${a.name}のあたりにいるらしい` : '' };
    }
    if (m.kind === 'observe') return { title: `${speciesName(m.id)}をじっくり観察する`, sub: '近づいてクリック（タップ）' };
    if (m.kind === 'swim') return { title: `${speciesName(m.id)}と一緒に泳ぐ`, sub: 'そばを泳ぐ。エサをあげると、ついてきてくれる' };
    if (m.kind === 'feed') return { title: `${speciesName(m.id)}にエサをあげる`, sub: '好きなエサだと、もっとよろこぶ' };
    if (m.kind === 'stroll') return { title: `${facById(m.id)?.label || m.id}を泳いで散歩`, sub: 'その場所の中を泳ぎまわる' };
    return { title: `${m.id}をぐるっと散歩`, sub: '通りを泳ぎまわる' };
  }

  // ---------- 案内（札を押したとき） ----------
  function creatureOf(m) {
    if (m.kind === 'find') return byId(m.id);
    // その種類で、いちばん近い子
    let best = null;
    let bd = Infinity;
    for (const c of creatures) {
      if (c.data.species !== m.id) continue;
      const d = c.group.position.distanceTo(BUDDY.pos);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }
  function guide(i) {
    const m = D.active[i];
    if (!m || m.doneAt) return;
    if (m.kind === 'stroll') return routeToFacility(m.id);
    if (m.kind === 'zone') {
      const f = facilities.find((x) => x.genre?.name === m.id);
      return f ? routeToFacility(f.id) : null;
    }
    const c = creatureOf(m);
    const f = c && facilityOf(c);
    if (f) return routeToFacility(f.id);
    const a = c && areaById(c.data.area);
    hud.toast(a ? `${a.name}のあたりを探してみよう` : '街のどこかにいるらしい');
  }

  // ---------- 達成 ----------
  function complete(i) {
    const m = D.active[i];
    m.prog = m.goal;
    m.doneAt = Date.now();
    D.done++;
    D.recent = [m.key, ...D.recent.filter((k) => k !== m.key)].slice(0, RECENT);
    save.save();
    hud.toast(`ミッション達成！　${text(m).title}`);
    ambience?.fx?.('mission'); // ミッション達成の音
    render(true);
    el.classList.remove('ping');
    void el.offsetWidth;
    el.classList.add('ping');
    setTimeout(() => {
      if (D.active[i] !== m) return;
      D.turn = ((D.turn ?? 0) + 1) % 3; // 見つける → 一緒に泳ぐ／エサ → 散歩 → …
      D.active[i] = make(D.turn);
      D.active[i].isNew = true;
      save.save();
      render(true);
    }, NEXT_DELAY * 1000);
  }

  // 観察・エサ
  function event(type, c) {
    D.active.forEach((m, i) => {
      if (!m || m.doneAt) return;
      if (type === 'observe' && m.kind === 'find' && c.data.id === m.id) complete(i);
      else if (type === 'observe' && m.kind === 'observe' && c.data.species === m.id) complete(i);
      else if (type === 'ate' && m.kind === 'feed' && c.data.species === m.id) complete(i);
    });
  }

  // 毎フレーム：一緒に泳ぐ・散歩の距離を数える
  let saveT = 0;
  function update(dt, { active, me, inFacility, genreName }) {
    el.classList.toggle('hidden', !active);
    if (!active) return;
    const moved = BUDDY.speed > 0.4 ? BUDDY.speed * dt : 0;
    let changed = false;
    D.active.forEach((m, i) => {
      if (!m || m.doneAt) return;
      // 見つける：その子のそば（同じ場所で、姿が見えている）まで来たら達成（観察しなくてよい）
      if (m.kind === 'find') {
        const c = byId(m.id);
        if (c && c.group.visible && c.group.position.distanceTo(me) < Math.max(FIND_NEAR, (c.data.size || 1) * 2.5)) complete(i);
        return;
      }
      if (!moved) return;
      let ok = false;
      if (m.kind === 'swim') {
        for (const c of creatures) {
          if (c.data.species !== m.id || !c.group.visible) continue;
          const near = Math.max(NEAR, (c.data.size || 1) * 3);
          if (c.state === 'buddy' || c.group.position.distanceTo(me) < near) {
            ok = true;
            break;
          }
        }
      } else if (m.kind === 'stroll') ok = inFacility(facById(m.id), me);
      else if (m.kind === 'zone') ok = genreName === m.id;
      if (!ok) return;
      m.prog = Math.min(m.goal, m.prog + moved);
      changed = true;
      if (m.prog >= m.goal) complete(i);
    });
    if (changed) {
      render();
      saveT += dt;
      if (saveT > 3) {
        saveT = 0;
        save.save();
      }
    }
  }

  // ---------- 札 ----------
  function render(force) {
    const rows = D.active
      .map((m, i) => {
        if (!m) return '';
        const t = text(m);
        const pct = Math.round((m.prog / m.goal) * 100);
        const dist = m.goal > 1 ? `<span class="ms-ct">${Math.floor(m.prog)} / ${m.goal}m</span>` : '';
        const cls = `ms-row k-${m.kind}${m.doneAt ? ' done' : ''}${m.isNew ? ' new' : ''}`;
        return `<button type="button" class="${cls}" data-mi="${i}" title="${m.doneAt ? '達成！' : '押すと、光る道で案内'}">
          <span class="ms-kind">${esc(ICON[m.kind])}</span>
          <span class="ms-body"><span class="ms-title">${m.doneAt ? '✓ ' : ''}${esc(t.title)}</span>${t.sub && !m.doneAt ? `<small>${esc(t.sub)}</small>` : ''}
          ${m.goal > 1 ? `<span class="ms-bar"><i style="width:${pct}%"></i></span>` : ''}</span>${dist}
        </button>`;
      })
      .join('');
    const html = `<div class="ms-head"><button type="button" class="ms-fold" aria-expanded="${!collapsed}">MISSION<span>達成 ${D.done}</span><b>${collapsed ? '＋' : '−'}</b></button></div>${collapsed ? '' : `<div class="ms-list">${rows}</div>`}`;
    el.classList.toggle('folded', collapsed);
    if (!force && html === lastHtml) return;
    lastHtml = html;
    el.innerHTML = html;
    for (const m of D.active) if (m) delete m.isNew;
  }
  function toggle() {
    collapsed = !collapsed;
    localStorage.setItem(OPEN_KEY, collapsed ? '0' : '1');
    render(true);
  }
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('.ms-fold')) return toggle();
    const b = e.target.closest('[data-mi]');
    if (b) guide(Number(b.dataset.mi));
  });
  for (const ev of ['pointerdown', 'pointerup', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
  render(true);

  return { update, event, guide, render, toggle, get list() { return D.active; }, get done() { return D.done; } };
}
