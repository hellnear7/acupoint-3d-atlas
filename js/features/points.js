// ツボ: 検索・絞り込み・経絡・詳細。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { tierSwitch } from '../ui/tiers.js';
import { makeDisplay } from '../ui/display.js';
import { cautionsOf, emptyFilter, filterPoints, isFiltering, isNaming, relatedEffects, TIERS, tierReason, tiersOf, inTiers } from '../core/points.js';
import { createTour } from './tour.js';

const EVIDENCE_TAG = { 臨床研究多: 'ok', '基礎・一部臨床': 'info', '伝統・経験中心': '' };
/** その経絡がよく見える向き。書いていないものは前。 */
const MERIDIAN_VIEW = { BL: 'back', SI: 'back', GV: 'back', GB: 'left', TE: 'left' };

export function createPoints(ctx) {
  const { data, shared, stage, layers, labels, markers, lines, ui, go } = ctx;
  const display = makeDisplay(['skin', 'nerve']);
  const filter = shared.filter;
  const everyMeridian = () => new Set(data.meridians.map(m => m.id));
  const pointsOf = id => data.points.filter(p => p.meridian === id);
  let active = false, tab = 'points', selected = null, meridian = null, filterOpen = false, refs = {};
  /** 詳細のボタンで一時的に変えた見え方。before に、押す前の見え方を持つ。 */
  let look = null;
  /** 「この経絡だけを出す」で選んでいる経絡。線の設定は書き換えず、その間だけ線も 1 本にする。 */
  let solo = null;
  /** 線をまとめて消す前に出していた経絡。もう一度出すときに戻す。 */
  let linesBefore = null;
  function setLines(ids) { shared.lines = new Set(ids); ctx.persistView(); if (tab === 'meridians') renderPanel(); else refresh3d(); }
  const allLines = { on: () => shared.lines.size > 0, toggle() { tour.stop(); if (allLines.on()) { linesBefore = shared.lines; setLines([]); } else setLines(linesBefore ?? everyMeridian()); } };

  for (const p of data.points) labels.add(`point:${p.code}`, h('div', {}, ruby(p.name, p.kana)), markers.byCode.get(p.code).at);

  const tour = createTour({
    order: data.tourOrder,
    onStep(id) { stage.home(MERIDIAN_VIEW[id] ?? 'front'); renderTour(); refresh3d(); },
    onEnd() { renderTour(); refresh3d(); },
  });

  const result = () => filterPoints(data.points, filter, { meridianById: data.meridianById, favorites: shared.favorites, tiers: shared.tiers });
  const isOn = p => inTiers(p, shared.tiers);
  /** 条件には合うが、分け方がオフなので出していないツボ。「無い」と取り違えないように知らせる。 */
  const hiddenByTier = () => (isFiltering(filter) && !isNaming(filter) ? filterPoints(data.points, filter, { meridianById: data.meridianById, favorites: shared.favorites }).filter(p => !isOn(p)) : []);
  const showHidden = () => { for (const p of hiddenByTier()) if (!isOn(p)) ctx.toggleTier(tiersOf(p)[0]); renderTiers(); update(); };
  const meridianOn = id => !filter.meridians || filter.meridians.has(id);

  // ---------- 一覧 ----------
  function renderPanel() {
    refs = {};
    refs.search = h('input', {
      type: 'search', id: 'search-input', placeholder: '名前・番号・症状・神経で探す', 'aria-label': 'ツボを探す', autocomplete: 'off', value: filter.search,
      oninput: e => { filter.search = e.target.value; update(); },
    });
    refs.clear = h('button', { type: 'button', 'aria-label': '検索の文字を消す', onclick: () => { filter.search = ''; refs.search.value = ''; update(); refs.search.focus(); } }, icon('close'));
    refs.body = h('div', { class: 'panel-body' });
    const tabs = [['points', 'ツボ'], ['meridians', '経絡']].map(([id, label]) =>
      h('button', { type: 'button', role: 'tab', dataset: { tab: id }, 'aria-selected': String(tab === id), onclick: () => { tour.stop(); tab = id; renderPanel(); } }, label));
    refs.head = h('div', { class: 'panel-head' }, h('h1', {}, 'ツボと経絡'), h('div', { class: 'segment wide', role: 'tablist' }, tabs),
      tab === 'points' && h('div', { class: 'search', role: 'search' }, icon('search'), refs.search, refs.clear));
    replace(ui.panel, refs.head, refs.body);
    if (tab === 'points') renderPoints(); else renderMeridians();
    update();
  }

  function renderPoints() {
    refs.count = h('p', { class: 'count', role: 'status' });
    refs.filterButton = h('button', { type: 'button', class: 'btn', id: 'btn-filter', onclick: () => openFilters(!filterOpen) });
    refs.favorites = h('button', { type: 'button', class: 'chip', id: 'btn-favorites', onclick: () => { filter.favoritesOnly = !filter.favoritesOnly; renderFilters(); update(); } });
    refs.active = h('div', { class: 'chips', id: 'active-filters' });
    refs.related = h('div');
    refs.done = h('button', { type: 'button', class: 'btn primary', id: 'btn-filter-done', onclick: () => openFilters(false) });
    refs.filters = h('div', { class: 'filters', id: 'filters' });
    refs.cross = h('div');
    refs.list = h('div', { id: 'point-list' });
    refs.head.append(h('div', { class: 'row between' }, refs.count, h('div', { class: 'row' }, refs.favorites, refs.filterButton)), refs.active, refs.related);
    refs.tiers = h('div');
    refs.more = h('div');
    replace(refs.body, refs.filters, refs.tiers, refs.more, refs.cross, refs.list, credits());
    renderTiers();
    renderFilters();
  }
  function renderTiers() { replace(refs.tiers, tierSwitch({ points: data.points, tiers: shared.tiers, onToggle: id => { ctx.toggleTier(id); renderTiers(); update(); refs.tiers.querySelector(`[data-tier="${id}"]`).focus(); } })); }

  function openFilters(on) {
    filterOpen = on;
    if (on) ui.expand(); else ui.collapse();
    renderFilters();
    ui.panel.scrollTop = 0;
  }
  const toggleIn = (set, v) => { set.has(v) ? set.delete(v) : set.add(v); renderFilters(); update(); };
  const chip = (label, on, act, content = label) => h('button', { type: 'button', class: 'chip', dataset: { chip: label }, 'aria-pressed': String(on), onclick: act }, content);
  const showAllMeridians = () => { filter.meridians = solo = null; renderPanel(); };
  function meridianChip() {
    const ids = [...filter.meridians];
    if (ids.length === 0) return 'ツボをすべて隠し中';
    return ids.length === 1 ? `${data.meridianById.get(ids[0]).short}だけ` : `経絡 ${ids.length} 本`;
  }

  function renderFilters() {
    refs.filterButton.setAttribute('aria-expanded', String(filterOpen));
    replace(refs.filterButton, filterOpen ? '絞り込みを閉じる' : '絞り込む');
    refs.favorites.setAttribute('aria-pressed', String(filter.favoritesOnly));
    refs.favorites.setAttribute('aria-label', `お気に入りだけを出す（${shared.favorites.size} 穴）`);
    replace(refs.favorites, icon('star'), String(shared.favorites.size));
    refs.filters.hidden = !filterOpen;
    const set = (title, kind, all, values, content) => h('section', { dataset: { kind } }, h('h2', {}, title), h('div', { class: 'chips' }, all.map(v => chip(v, values.has(v), () => toggleIn(values, v), content?.(v)))));
    if (filterOpen) {
      replace(refs.filters,
        h('section', { dataset: { kind: 'effect' } },
          h('div', { class: 'row between', style: { 'margin-bottom': '7px' } }, h('h2', { style: { margin: '0' } }, '症状・効果'),
            h('div', { class: 'segment', role: 'group', 'aria-label': '症状を 2 つ以上選んだとき' }, ...[['OR', 'どれかに合う'], ['AND', 'すべてに合う']].map(([v, l]) =>
              h('button', { type: 'button', dataset: { logic: v }, 'aria-pressed': String(filter.effectLogic === v), onclick: () => { filter.effectLogic = v; renderFilters(); update(); } }, l)))),
          h('div', { class: 'chips' }, data.effects.map(v => chip(v, filter.effects.has(v), () => toggleIn(filter.effects, v))))),
        set('要穴（国試の分類）', 'group', data.groups, filter.groups, g => ruby(g, data.groupKana[g])),
        set('体の部位', 'region', data.regions, filter.regions),
        set('科学的な根拠の多さ', 'evidence', data.evidence, filter.evidence),
        h('div', { class: 'sticky-actions' }, refs.related, refs.done));
    } else refs.head.append(refs.related);
    // 「すべてに合う」で絞っているときに足すと、かえって減るので出さない
    const near = filter.effectLogic === 'OR' ? relatedEffects(data.points, filter.effects) : [];
    replace(refs.related, near.length > 0 && h('div', { class: 'note', id: 'related-effects' }, h('p', {}, '近い症状もあります。足すと広く探せます'),
      h('div', { class: 'chips', style: { 'margin-top': '6px' } }, near.map(({ effect, count }) => h('button', { type: 'button', class: 'chip', onclick: () => toggleIn(filter.effects, effect) }, `${effect}（ほかに ${count} 穴）`)))));
    const on = [
      ...[filter.effects, filter.groups, filter.regions, filter.evidence].flatMap(s => [...s].map(v => [v, () => toggleIn(s, v)])),
      filter.meridians && [meridianChip(), showAllMeridians],
    ].filter(Boolean);
    replace(refs.active, on.map(([label, off]) => h('button', { type: 'button', class: 'chip', 'aria-label': `条件「${label}」を外す`, onclick: off }, label, icon('close'))),
      isFiltering(filter) && h('button', { type: 'button', class: 'btn quiet', id: 'btn-reset', onclick: reset }, 'すべて外す'));
    refs.active.hidden = !isFiltering(filter);
  }

  function reset() {
    Object.assign(filter, emptyFilter());
    solo = null;
    renderPanel();
  }

  function emptyList() {
    const say = (text, label, act) => h('div', { class: 'empty' }, h('p', {}, text), act && h('button', { type: 'button', class: 'btn', onclick: act }, label));
    if (filter.meridians?.size === 0) return say('どの経絡のツボも隠している', 'ツボをすべて出す', showAllMeridians);
    if (filter.favoritesOnly && shared.favorites.size === 0) return say('お気に入りはまだありません。ツボの詳細にある星の印で追加できます', 'すべてのツボを出す', reset);
    const off = hiddenByTier().length;
    if (off) return say(`条件に合うツボは、オフの分け方に ${off} 穴ある`, `分け方をオンにして ${off} 穴を出す`, showHidden);
    if (!isFiltering(filter)) return say('出すツボの分け方が、すべてオフになっている', '「実務でよく使う」をオンにする', () => { ctx.toggleTier('practical'); renderTiers(); update(); });
    return say('条件に合うツボがありません', '条件をすべて外す', reset);
  }
  function update() {
    if (refs.list) {
      const points = result(), off = points.filter(p => !isOn(p)).length, more = points.length ? hiddenByTier().length : 0;
      replace(refs.count, h('b', {}, String(points.length)), ` / ${data.points.length} 穴`, off > 0 && h('span', { class: 'muted', id: 'off-count' }, `（オフの分け方から ${off} 穴）`));
      replace(refs.more, more > 0 && h('button', { type: 'button', class: 'btn', id: 'btn-show-off', onclick: showHidden }, `オフの分け方に、あと ${more} 穴。分け方をオンにして出す`));
      refs.clear.hidden = !filter.search;
      refs.done.textContent = points.length || !hiddenByTier().length ? `${points.length} 穴を見る` : `0 穴（オフの分け方に ${hiddenByTier().length} 穴）を見る`;
      const hits = filter.search.trim() ? ['muscle', 'bone'].map(k => [k, data.anatomy.search(k, filter.search).length]).filter(([, n]) => n) : [];
      replace(refs.cross, hits.map(([k, n]) => h('a', { class: 'cross', href: `#/anatomy/${k}`, onclick: () => { shared.anatomySearch = filter.search; } }, `${k === 'muscle' ? '筋肉' : '骨'}にも ${n} 件あります`, icon('next'))));
      replace(refs.list, points.length ? points.map(row) : emptyList());
      if (refs.active.hidden === isFiltering(filter)) renderFilters();
    }
    refresh3d();
  }
  const row = p => h('a', { class: 'item', href: `#/points/${p.code}`, onclick: () => { shared.back = null; }, dataset: { code: p.code }, 'aria-current': String(p.code === selected), style: { '--c': data.meridianById.get(p.meridian).color } },
    h('span', { class: 'bar' }), h('span', {}, h('span', { class: 'name' }, ruby(p.name, p.kana)), h('span', { class: 'sub' }, !isOn(p) && h('span', { class: 'tag' }, 'オフ'), p.effects.join('／'))),
    h('span', { class: 'code' }, shared.favorites.has(p.code) && '★ ', p.code));

  // ---------- 経絡 ----------
  /** 数と、分け方のオンオフで 3D に出ていない数。 */
  const meridianCount = id => { const all = pointsOf(id), on = all.filter(isOn).length; return `${all.length} 穴${on < all.length && meridianOn(id) ? `（いま出ているのは ${on} 穴）` : ''}`; };
  function renderMeridians() {
    const both = (kind, set) => h('div', { class: 'row between', dataset: { all: kind } }, h('span', {}, kind === '線' ? '経絡の線' : 'ツボ'), h('span', { class: 'row' }, [[true, 'すべて出す'], [false, 'すべて隠す']].map(([on, label]) => h('button', { type: 'button', class: 'btn quiet', 'aria-label': `${kind === '線' ? '経絡の線' : 'ツボ'}を${label}`, onclick: () => { tour.stop(); set(on); } }, label))));
    const toggle = (m, label, on, act) => h('button', { type: 'button', class: 'chip', dataset: { toggle: label }, 'aria-pressed': String(on), 'aria-label': `${m.short}の${label}`, onclick: () => { tour.stop(); act(); renderPanel(); } }, label);
    refs.tour = h('div', { class: 'note' });
    replace(refs.body, refs.tour,
      h('div', { class: 'both' }, both('線', on => setLines(on ? everyMeridian() : [])), both('ツボ', on => { solo = null; filter.meridians = on ? null : new Set(); renderPanel(); })),
      h('ul', { id: 'meridian-list' }, data.meridians.map(m => h('li', { class: 'meridian', dataset: { meridian: m.id } },
        h('a', { class: 'item', href: `#/points/meridian/${m.id}`, 'aria-current': String(meridian === m.id), style: { '--c': m.color } }, h('span', { class: 'bar' }), h('span', {}, h('span', { class: 'name' }, ruby(m.short, m.shortKana)), h('span', { class: 'sub' }, meridianCount(m.id)))),
        h('span', { class: 'row' },
          toggle(m, '線', shared.lines.has(m.id), () => { const s = new Set(shared.lines); s.has(m.id) ? s.delete(m.id) : s.add(m.id); setLines(s); }),
          toggle(m, 'ツボ', meridianOn(m.id), () => {
            const s = new Set(filter.meridians ?? everyMeridian());
            s.has(m.id) ? s.delete(m.id) : s.add(m.id);
            solo = null;
            filter.meridians = s.size === data.meridians.length ? null : s;
          }))))));
    renderTour();
  }
  function toggleSolo(id) {
    if (solo === id) return showAllMeridians();
    solo = id;
    filter.meridians = new Set([id]);
    renderPanel();
  }

  function renderTour() {
    const m = tour.current && data.meridianById.get(tour.current);
    ui.status.show('tour', m && [h('span', {}, `${tour.index + 1}/${data.tourOrder.length} `, ruby(m.short, m.shortKana)), h('button', { type: 'button', id: 'btn-tour-stop', onclick: () => tour.stop() }, '止める')]);
    if (!refs.tour?.isConnected) return;
    replace(refs.tour, h('div', { class: 'row between' },
      m ? h('span', { id: 'tour-status', role: 'status' }, `${tour.index + 1}/${data.tourOrder.length} `, h('b', {}, ruby(m.name, m.kana))) : h('span', {}, ruby('流注', 'るちゅう'), `（気の巡る順）を ${data.tourOrder.length} 本続けて見る`),
      h('button', { type: 'button', class: 'btn', id: 'btn-tour', onclick: () => (tour.current ? tour.stop() : startTour()) }, icon(tour.current ? 'close' : 'play'), tour.current ? '止める' : '循環ツアー')),
    m && h('p', { style: { 'margin-top': '6px' } }, m.role));
  }
  function startTour() { shared.hinted = true; ui.status.show('hint', null); display.flow = true; tour.start(); }

  // ---------- 詳細 ----------
  const head = (tags, title, actions) => h('div', { class: 'detail-head' }, h('div', { class: 'row between' }, h('div', { class: 'row' }, tags), h('div', { class: 'row', style: { gap: '2px' } }, actions)), title);
  const closeButton = () => h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-close', 'aria-label': '閉じる', onclick: () => go('points') }, icon('close'));
  const sec = (title, ...body) => h('section', {}, h('h3', {}, title), body);
  const text = t => data.kana.split(t).map(s => (s.kana ? ruby(s.text, s.kana) : s.text));

  /** 見え方を一時的に変える。同じものをもう一度選ぶか null で、変える前に戻す。 */
  function setLook(name, change) {
    const before = look?.before ?? structuredClone(display);
    const next = look?.name === name ? null : name;
    Object.assign(display, structuredClone(before));
    look = next && { name: next, before };
    if (next) change?.(display);
    ctx.display.apply();
  }
  const LOOKS = {
    muscles: d => { d.layers.muscle.visible = true; d.layers.skin.visible = false; },
    nerves: d => { Object.assign(d.layers.skin, { visible: true, opacity: 0.14 }); d.layers.muscle.visible = false; d.layers.bone.visible = true; d.layers.nerve.visible = true; d.nerveLabels = true; },
  };
  const lookButton = (name, on, off) => h('button', { type: 'button', class: 'btn', dataset: { look: name }, 'aria-pressed': String(look?.name === name), onclick: () => { setLook(name, LOOKS[name]); showPoint(); if (look) markers.focus(selected); } }, look?.name === name ? off : on);

  function toggleFavorite(code) {
    shared.favorites.has(code) ? shared.favorites.delete(code) : shared.favorites.add(code);
    ctx.persist();
    showPoint();
    if (refs.list) renderFilters();
    update();
    document.getElementById('btn-favorite').focus();
  }

  function showPoint() {
    const p = data.pointByCode.get(selected);
    const m = data.meridianById.get(p.meridian);
    const same = pointsOf(p.meridian).filter(q => q === p || isOn(q)), at = same.indexOf(p);
    const { muscles, bone } = data.links.forPoint(p.code);
    const link = i => h('a', { class: 'chip', href: `#/anatomy/${i.key}` }, ruby(i.ja, i.kana), icon('next'));
    const neighbor = (d, ic) => { const q = same[at + d]; return q ? h('a', { class: 'btn', href: `#/points/${q.code}` }, d < 0 && icon(ic), h('span', {}, ruby(q.name, q.kana), ` ${q.code}`), d > 0 && icon(ic)) : h('span'); };
    ui.showDetail(`point:${p.code}`,
      head([h('span', { class: 'tag', dataset: { field: 'code' } }, p.code), h('a', { href: `#/points/meridian/${m.id}`, class: 'tag info' }, ruby(m.short, m.shortKana))],
        h('h2', { dataset: { field: 'title' } }, ruby(p.name, p.kana)),
        [h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-zoom', 'aria-label': 'さらに寄る', title: 'さらに寄る', onclick: () => markers.focus(p.code, true) }, icon('zoom')),
          h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-favorite', 'aria-pressed': String(shared.favorites.has(p.code)), 'aria-label': 'お気に入り', title: 'お気に入り', onclick: () => toggleFavorite(p.code) }, icon('star')), closeButton()]),
      h('div', { class: 'detail-body' },
        shared.back?.code === p.code && h('a', { class: 'btn', id: 'btn-return', href: shared.back.href }, icon('back'), shared.back.label),
        h('div', { class: 'chips', id: 'point-tiers' }, tiersOf(p).map(t => h('span', { class: 'tag info' }, TIERS.find(x => x.id === t).name)), h('span', { class: 'muted', id: 'point-tier-why' }, tierReason(p))),
        p.groups.length > 0 && h('div', { class: 'chips' }, p.groups.map(g => h('span', { class: 'tag' }, ruby(g, data.groupKana[g])))),
        sec('場所', h('p', { dataset: { field: 'location' } }, p.location), p.find && h('p', { dataset: { field: 'find' } }, h('b', {}, '取り方: '), p.find)),
        depth(p), caution(p),
        sec('すぐ下にあるもの',
          h('dl', { class: 'facts' }, h('dt', {}, '筋肉'), h('dd', { dataset: { field: 'muscle' } }, text(p.muscle)), h('dt', {}, '神経'), h('dd', { dataset: { field: 'nerve' } }, text(p.nerve)), h('dt', {}, '血管'), h('dd', { dataset: { field: 'vessel' } }, p.vessel)),
          h('div', { class: 'row' }, muscles.length > 0 && lookButton('muscles', '近くの筋肉を光らせる', '筋肉を光らせるのをやめる'), lookButton('nerves', '神経を透かして見る', '神経を透かすのをやめる')),
          (muscles.length > 0 || bone) && h('div', { class: 'chips', role: 'group', 'aria-label': '図鑑で見る' }, muscles.map(link), bone && link(bone))),
        sec('使われる症状', h('div', { class: 'chips' }, p.effects.map(e => h('span', { class: 'tag' }, e))), h('p', { style: { 'margin-top': '6px' } }, p.desc)),
        sec('西洋医学から見た働き', h('p', { style: { 'margin-bottom': '4px' } }, h('span', { class: `tag ${EVIDENCE_TAG[p.evidence]}`, dataset: { field: 'evidence' } }, p.evidence)), h('p', { dataset: { field: 'western' } }, p.western)),
        sec('学習メモ', h('textarea', { class: 'memo', id: 'memo', 'aria-label': '学習メモ', placeholder: '覚え方や気づいたこと（この端末だけに保存）', value: String(shared.notes[p.code] ?? ''), oninput: e => { shared.notes[p.code] = e.target.value; ctx.persist(); } })),
        p.unverified?.length > 0 && h('div', { class: 'note', dataset: { field: 'unverified' } }, h('b', {}, '未確認: '), p.unverified.join('／')),
        p.sources?.length > 0 && h('details', {}, h('summary', {}, `出典（${p.sources.length} 件）`), sources(p.sources)),
        h('div', { class: 'row between' }, neighbor(-1, 'back'), neighbor(1, 'next'))));
  }
  const sources = ids => h('ul', { class: 'sources' }, ids.map(id => { const s = data.pointSources.get(id); return h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title), h('span', { class: 'muted' }, `（${s.kind}・${s.read === '抄録' ? '要約だけを確認' : '本文を確認'}）`)); }));
  /** 刺す深さ。資料ごとに測り方が違うので、1 つの値にまとめない。 */
  function depth(p) {
    const body = !p.depths?.length
      ? h('p', { dataset: { field: 'depth' } }, p.depth ? `${p.depth}（出典は未確認）` : '信頼できる出典が見つからないため、載せていない。深さは、体格・姿勢・押し方で変わる。')
      : h('div', { dataset: { field: 'depth' } }, h('p', { class: 'muted' }, '深さは、体格・姿勢・押し方で変わる。「試験で使った深さ」は、安全を確かめた値ではない。'),
        [...new Set(p.depths.map(d => d.kind))].map(kind => h('div', {}, h('h4', {}, kind), h('ul', { class: 'dots' }, p.depths.filter(d => d.kind === kind).map(d => h('li', {}, d.value, d.note && h('span', { class: 'muted' }, `（${d.note}）`)))))),
        p.direction && h('p', {}, h('b', {}, '向き: '), p.direction), h('details', {}, h('summary', {}, '深さの出典'), sources([...new Set(p.depths.map(d => d.source))])));
    return sec('刺す深さ', body);
  }
  function caution(p) {
    const { list } = cautionsOf(p), cited = p.cautions ?? [];
    return list.length > 0 && h('section', { class: 'note warn', dataset: { field: 'caution' } }, h('b', {}, '注意'), h('ul', { class: 'dots' }, list.map(t => h('li', {}, t))), cited.length > 0 && h('details', {}, h('summary', {}, '注意の出典'), sources([...new Set(cited.flatMap(c => c.sources))])));
  }

  function showMeridian() {
    const m = data.meridianById.get(meridian);
    ui.showDetail(`meridian:${m.id}`,
      head([h('span', { class: 'tag' }, `五行: ${m.element}`)], h('h2', { class: 'long', dataset: { field: 'meridian' } }, ruby(m.name, m.kana)), closeButton()),
      h('div', { class: 'detail-body' },
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', id: 'btn-solo', 'aria-pressed': String(solo === m.id), onclick: () => { toggleSolo(m.id); showMeridian(); } }, solo === m.id ? 'ほかの経絡も出す' : 'この経絡だけを出す')),
        sec('始まり', h('p', { dataset: { field: 'origin' } }, m.origin)), sec('終わり', h('p', { dataset: { field: 'termination' } }, m.termination)),
        sec('働き', h('p', { dataset: { field: 'role' } }, m.role)), m.next && sec('次につながる経絡', h('p', { dataset: { field: 'next' } }, m.next)),
        sec('収録しているツボ', h('div', { class: 'chips' }, pointsOf(m.id).map(p => h('a', { class: `chip${isOn(p) ? '' : ' faint'}`, href: `#/points/${p.code}` }, ruby(p.name, p.kana)))))));
  }

  function credits() {
    const seen = new Map(Object.values(data.manifest.layers).map(l => [l.credit, l]));
    return h('div', { class: 'credits' }, h('p', {}, '学習用のアプリです。効果には個人差があり、臨床の判断は専門書と指導者を優先してください。'),
      [...seen.values()].map(l => h('p', {}, `3D モデル・座標: ${l.credit}（${l.license}） `, h('a', { href: l.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, '出典'))));
  }

  // ---------- 3D ----------
  let shown = new Set();
  function refresh3d() {
    if (!active) return;
    // ツアー中と経絡を選んでいる間は、その経絡だけを濃く出す。利用者の絞り込みは書き換えない
    const only = tour.current ?? meridian;
    const points = tour.current ? pointsOf(tour.current).filter(isOn) : result();
    shown = new Set(points.map(p => p.code));
    if (selected) shown.add(selected);
    markers.show(shown);
    markers.group.visible = true;
    markers.setActive(selected);
    const hit = new Set(points.map(p => p.meridian));
    const dim = data.meridians.map(m => m.id).filter(id => (only ? id !== only : isFiltering(filter) && !hit.has(id)));
    // 線を消していても、見ている経絡（ツアー中・選んだもの・1 本だけにしたもの）の線は出す
    const ids = new Set(tour.current ? [tour.current] : [...(solo ? [solo] : shared.lines), ...(meridian ? [meridian] : [])]);
    lines.update({ visible: ids.size > 0, flow: display.flow, ids, dim: new Set(dim) });
    ctx.display.markLines();
    const muscles = selected && look?.name === 'muscles' ? data.links.forPoint(selected).muscles : [];
    layers.highlight(muscles.length && display.layers.muscle.visible ? { layer: 'muscle', main: muscles.flatMap(i => i.parts) } : null);
    refreshLabels();
  }
  function refreshLabels() {
    const all = display.labels === 'all' || (display.labels === 'auto' && shown.size <= 20);
    for (const p of data.points) {
      const isActive = p.code === selected;
      const on = shown.has(p.code) && (isActive || (display.labels !== 'off' && (all || (meridian && p.meridian === meridian) || markers.distance(p.code) < 1.7)));
      labels.set(`point:${p.code}`, { show: on, priority: isActive ? 20 : 2 });
      labels.items.get(`point:${p.code}`).el.classList.toggle('active', isActive);
    }
  }
  let checked = 0;
  stage.onFrame((t, dt, draw) => { if (draw && active && t - checked > 0.25) { checked = t; refreshLabels(); } });
  const partAt = ndc => { const part = layers.pick(ndc, ['muscle', 'bone']); return part && data.anatomy.fromPart(part.layer, part.base); };

  return {
    enter() {
      active = true;
      ctx.display.use(display, { points: true, lines: allLines });
      renderPanel();
      if (!shared.hinted) ui.status.show('hint', h('span', {}, '点を押すか、一覧から選ぶ。なぞると回る'));
    },
    leave() {
      tour.stop();
      if (look) setLook(look.name);
      active = false;
      markers.setActive(null);
      markers.group.visible = false;
      lines.update({ visible: false, flow: false, ids: new Set(), dim: new Set() });
      layers.highlight(null);
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
    },
    route([a, b]) {
      const before = selected ?? meridian;
      meridian = a === 'meridian' && data.meridianById.has(b) ? b : null;
      selected = !meridian && data.pointByCode.has(a) ? a : null;
      const changed = before !== (selected ?? meridian);
      if (selected || meridian) { tour.stop(); shared.hinted = true; ui.status.show('hint', null); ui.status.show('part', null); }
      if (changed && look) setLook(look.name);
      if (selected) showPoint(); else if (meridian) showMeridian(); else ui.hideDetail();
      if (changed) this.refocus();
      if (tab === 'points') ui.markCurrent(refs.list, e => e.dataset.code === selected); else ui.markCurrent(refs.body, e => e.closest('[data-meridian]')?.dataset.meridian === meridian);
      refresh3d();
    },
    refocus() { if (selected) markers.focus(selected); else if (meridian) stage.home(MERIDIAN_VIEW[meridian] ?? 'front'); },
    refresh3d,
    /** 3D に触ったら、案内とツアーは役目を終える。 */
    touched() { tour.stop(); shared.hinted = true; ui.status.show('hint', null); },
    tap(ndc) {
      const p = markers.pick(ndc);
      if (p) return go(`points/${p.code}`);
      const item = partAt(ndc);
      ui.status.show('part', item && [h('span', {}, ruby(item.ja, item.kana)), h('a', { class: 'btn', href: `#/anatomy/${item.key}` }, '図鑑で見る')]);
    },
    hover(ndc) {
      const p = markers.pick(ndc);
      markers.setHovered(p?.code ?? null);
      if (p) { const x = data.pointByCode.get(p.code); return [h('b', {}, ruby(x.name, x.kana)), ` ${x.code}`, h('span', {}, x.effects.slice(0, 3).join('／'))]; }
      const item = partAt(ndc);
      return item && h('b', {}, ruby(item.ja, item.kana));
    },
    escape() { if (tour.current) tour.stop(); else if (selected || meridian) go('points'); },
  };
}
