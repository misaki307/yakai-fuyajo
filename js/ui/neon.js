// =============================================================
//  図鑑・行き先のネオンUI（Yakai_Neon_UI 2 の neon.js を ES モジュールにしたもの。中身はそのまま）
//  hud.js が図鑑（view: 'dex'）とエリアマップの下の行き先（view: 'map'）に使う。見た目は css/neon.css、画像は assets/yakai-ui/
// =============================================================
const escape = value => String(value ?? '').replace(/[&<>"']/g,
  char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
const all = 'すべて';

function mount(container, options) {
  const { species, destinations, onWarp, onClose, assetBase = 'assets/' } = options;
  let view = options.view === 'map' ? 'map' : 'dex';
  let filter = all;
  let selected = { dex: species.find(item => item.found)?.id, map: null };
  let status = '';
  let busy = false;
  const current = item => item.id === options.getCurrentDestinationId?.();
  function warpButton(item) {
    const here = current(item);
    return `<button type="button" class="ynu-warp-button" data-warp="${escape(item.id)}"
      aria-label="${escape(item.name + (here ? '（現在地）' : 'にワープ'))}"
      ${busy || here || !onWarp ? 'disabled' : ''}>
      ${here ? '現在地' : busy && selected.map === item.id ? '移動中…' : 'ワープ'}
      ${here ? '' : '<span aria-hidden="true">↗</span>'}
    </button>`;
  }
  const root = document.createElement('section');
  root.className = 'ynu';
  container.append(root);

  function picture(item, locked) {
    const source = item.image?.startsWith('data:') ? item.image : assetBase + item.image;
    return '<div class="ynu-picture'+(locked?' ynu-locked':'')+'">'+
      (item.image ? '<img alt="" src="'+escape(source)+'">' : '')+'</div>';
  }

  function render(focus) {
    const map = view === 'map';
    const items = map ? destinations : species;
    const categories = map ? [all, ...new Set(items.map(item => item.zone).filter(Boolean))]
      : [all,'発見済み','未発見'];
    const visible = items.filter(item => filter === all ||
      (map ? item.zone === filter : item.found === (filter === '発見済み')));
    const active = visible.find(item => item.id === selected[view]);
    const found = species.filter(item => item.found).length;
    const stats = options.getEncounterStats?.();
    const cards = visible.map(item => {
      const locked = !map && !item.found;
      const label = locked ? '未発見' : item.name;
      const card = '<button type="button" class="ynu-card'+(map?' ynu-place':'')+'" data-item="'+escape(item.id)+
        '" aria-pressed="'+(active === item)+'" aria-label="'+escape(locked ? item.number+' 未発見' : label)+'">'+
        picture(item, locked)+'<span class="ynu-marker">'+escape(map ? item.zone : item.number)+'</span>'+
        '<span class="ynu-name">'+escape(label)+'</span></button>';
      return map ? '<article class="ynu-place-tile">'+card+warpButton(item)+'</article>' : card;
    }).join('');
    root.innerHTML = `
      <header class="ynu-header"><div class="ynu-brand"><i aria-hidden="true"></i><img class="ynu-logo" src="assets/logo.svg" alt="夜海不夜城"></div>
        <nav class="ynu-nav" aria-label="画面切り替え">
          <button type="button" data-view="dex" aria-pressed="${!map}">図鑑</button>
          <button type="button" data-view="map" aria-pressed="${map}">行き先</button>
          ${onClose ? '<button type="button" class="ynu-close" data-close aria-label="閉じる">×</button>' : ''}
        </nav></header>
      <div class="ynu-hero"><div class="ynu-radar" aria-hidden="true"></div>
        <div><h1>${map?'行き先を選ぶ':'深夜生物図鑑'}</h1>
        <p>${map?'行きたい場所の「ワープ」を押す。':'気になる生き物を選ぶと、観察記録が見られる。'}</p></div>
        ${map?'':`<div class="ynu-meter"><span>${stats?'出会った住人':'発見した種類'}</span>
        <strong>${escape(stats?.found ?? found)} / ${escape(stats?.total ?? species.length)}</strong>
        <progress aria-label="発見の進み具合" value="${escape(stats?.found ?? found)}" max="${escape(Math.max(1,stats?.total ?? species.length))}"></progress></div>`}
      </div>
      <nav class="ynu-filters" aria-label="絞り込み">${categories.map(category => `<button type="button" data-filter="${escape(category)}" aria-pressed="${category===filter}">${escape(category)}</button>`).join('')}</nav>
      <div class="ynu-workspace">
        <div class="ynu-grid">${cards || '<p class="ynu-empty">対象がありません</p>'}</div>
        <aside class="ynu-detail${map?' ynu-place':''}" aria-label="選択中のカード">
          ${active ? detail(active, map) : '<div class="ynu-detail-body"><p>カードを選んでください。</p></div>'}
        </aside>
      </div>`;
    if (focus) {
      const [key,value] = focus;
      [...root.querySelectorAll('[data-'+key+']')].find(button => button.dataset[key]===value)?.focus();
    }
  }

  function individualRecords(item) {
    const records = (item.individuals ?? []).filter(record => record.found === true);
    return `<section class="ynu-individuals" aria-label="発見した個体">
      <h3>発見した個体 <span>${records.length}体</span></h3>
      ${records.length ? records.map(record => `<article class="ynu-individual">
        ${record.image ? picture(record, false) : '<div class="ynu-no-photo">画像未登録</div>'}
        <div><h4>${escape(record.name || '観察個体')}</h4>
          ${record.location ? '<small>'+escape(record.location)+'</small>' : ''}
          ${record.note ? '<p>'+escape(record.note)+'</p>' : ''}
          ${record.reference ? '<span class="ynu-reference">参考イラスト</span>' : ''}
        </div>
      </article>`).join('') : '<p>個体の観察記録はまだありません。</p>'}
    </section>`;
  }

  function detail(item,map) {
    const locked = !map && !item.found;
    const overview = item.overview || item.record;
    return picture(item, locked)+`<div class="ynu-detail-body">
      <small>${escape(map ? item.zone : item.number)}</small>
      <h2>${escape(locked ? '未発見' : item.name)}</h2>
      ${map ? `${warpButton(item)}
        <div class="ynu-status" role="status">${escape(status)}</div>` : locked
        ? '<p>見つけると観察記録が開きます。</p>'
        : (item.subtitle?'<p>'+escape(item.subtitle)+'</p>':'') +
          (overview?'<p>'+escape(overview)+'</p>':'')}
      </div>${!map && !locked ? individualRecords(item) : ''}`;
  }

  root.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || !root.contains(button) || busy) return;
    if (button.hasAttribute('data-close')) return onClose?.();
    if (button.dataset.view) {
      view = button.dataset.view;
      filter = all;
      status = '';
      render(['view',view]);
    } else if (button.dataset.filter) {
      filter = button.dataset.filter;
      status = '';
      render(['filter',filter]);
    } else if (button.dataset.item) {
      selected[view] = button.dataset.item;
      status = '';
      render(['item',selected[view]]);
      if (view === 'dex' && window.matchMedia?.('(max-width:660px)').matches) {
        root.querySelector('.ynu-detail')?.scrollIntoView({block:'start'});
      }
    } else if (button.hasAttribute('data-warp')) {
      const item = destinations.find(place => place.id === button.dataset.warp);
      if (!item || !onWarp || current(item)) return;
      selected.map = item.id;
      status = '';
      busy = true;
      render();
      try { status = await onWarp(item) || ''; }
      catch { status = '移動できませんでした。もう一度お試しください。'; }
      finally { busy = false; render(['warp',item.id]); }
    }
  };
  render();
  return { refresh: () => render(), destroy: () => root.remove() };
}
export const YakaiNeonUI = { mount };
