// ツボ: 検索・絞り込み・経絡・詳細。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { emptyFilter, filterPoints, isFiltering } from '../core/points.js';

const EVIDENCE_TAG = { 臨床研究多: 'ok', '基礎・一部臨床': 'info', '伝統・経験中心': '' };

export function createPoints(ctx) {
  const { data, shared, stage, layers, labels, markers, lines, ui, go } = ctx;
  const display = makeDisplay(['skin', 'nerve']);
  const filter = shared.filter;
  let tab = 'points', selected = null, meridian = null, filterOpen = false, tour = null, muscleOn = false;
  let refs = {};

  for (const p of data.points) labels.add(`point:${p.code}`, h('div', {}, ruby(p.name, p.kana)), markers.byCode.get(p.code).at);

  const result = () => filterPoints(data.points, filter, { meridianById: data.meridianById, favorites: shared.favorites });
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
      h('button', { type: 'button', role: 'tab', dataset: { tab: id }, 'aria-selected': String(tab === id), onclick: () => { tab = id; renderPanel(); } }, label));
    refs.head = h('div', { class: 'panel-head' }, h('h1', {}, 'ツボと経絡'), h('div', { class: 'segment wide', role: 'tablist' }, tabs),
      tab === 'points' && h('div', { class: 'search', role: 'search' }, icon('search'), refs.search, refs.clear));
    replace(ui.panel, refs.head, refs.body);
    if (tab === 'points') renderPoints(); else renderMeridians();
    update();
  }

  function renderPoints() {
    refs.count = h('p', { class: 'count', role: 'status' });
    refs.filterButton = h('button', { type: 'button', class: 'btn', id: 'btn-filter', 'aria-expanded': String(filterOpen), onclick: () => { filterOpen = !filterOpen; renderFilters(); } });
    refs.active = h('div', { class: 'chips', id: 'active-filters' });
    refs.filters = h('div', { class: 'filters', id: 'filters' });
    refs.cross = h('div');
    refs.list = h('div', { id: 'point-list' });
    refs.head.append(h('div', { class: 'row between' }, refs.count, refs.filterButton), refs.active);
    replace(refs.body, refs.filters, refs.cross, refs.list, credits());
    renderFilters();
  }

  const toggleIn = (set, v) => { set.has(v) ? set.delete(v) : set.add(v); renderFilters(); update(); };
  const chip = (label, on, act, content = label) => h('button', { type: 'button', class: 'chip', dataset: { chip: label }, 'aria-pressed': String(on), onclick: act }, content);

  function renderFilters() {
    refs.filterButton.setAttribute('aria-expanded', String(filterOpen));
    replace(refs.filterButton, filterOpen ? '絞り込みを閉じる' : '絞り込む');
    refs.filters.hidden = !filterOpen;
    const set = (title, kind, all, values, content) => h('section', { dataset: { kind } }, h('h2', {}, title), h('div', { class: 'chips' }, all.map(v => chip(v, values.has(v), () => toggleIn(values, v), content?.(v)))));
    if (filterOpen) replace(refs.filters,
      h('section', { dataset: { kind: 'effect' } },
        h('div', { class: 'row between', style: { 'margin-bottom': '7px' } }, h('h2', { style: { margin: '0' } }, '症状・効果'),
          h('div', { class: 'segment', role: 'group', 'aria-label': '複数選んだとき' }, ...[['OR', 'どれか'], ['AND', 'すべて']].map(([v, l]) =>
            h('button', { type: 'button', dataset: { logic: v }, 'aria-pressed': String(filter.effectLogic === v), onclick: () => { filter.effectLogic = v; renderFilters(); update(); } }, l)))),
        h('div', { class: 'chips' }, data.effects.map(v => chip(v, filter.effects.has(v), () => toggleIn(filter.effects, v))))),
      set('要穴（国試の分類）', 'group', data.groups, filter.groups, g => ruby(g, data.groupKana[g])),
      set('体の部位', 'region', data.regions, filter.regions),
      set('科学的な根拠の多さ', 'evidence', data.evidence, filter.evidence));
    const active = [
      ...[filter.effects, filter.groups, filter.regions, filter.evidence].flatMap(s => [...s].map(v => [v, () => toggleIn(s, v)])),
      filter.meridians && [`経絡: ${filter.meridians.size} 本`, () => { filter.meridians = null; renderFilters(); update(); }],
    ].filter(Boolean);
    const fav = h('button', { type: 'button', class: 'chip', id: 'btn-favorites', 'aria-pressed': String(filter.favoritesOnly), onclick: () => { filter.favoritesOnly = !filter.favoritesOnly; renderFilters(); update(); } }, icon('star'), `お気に入り ${shared.favorites.size}`);
    replace(refs.active, fav, active.map(([label, off]) => h('button', { type: 'button', class: 'chip', 'aria-label': `条件「${label}」を外す`, onclick: off }, label, icon('close'))),
      isFiltering(filter) && h('button', { type: 'button', class: 'btn quiet', id: 'btn-reset', onclick: reset }, 'すべて外す'));
  }

  function reset() {
    stopTour();
    Object.assign(filter, emptyFilter());
    shared.lines = new Set(data.meridians.map(m => m.id));
    renderPanel();
  }

  function update() {
    const points = result();
    if (refs.list) {
      replace(refs.count, h('b', {}, String(points.length)), ` / ${data.points.length} 穴`);
      refs.clear.hidden = !filter.search;
      const hits = filter.search.trim() ? ['muscle', 'bone'].map(k => [k, data.anatomy.search(k, filter.search).length]).filter(([, n]) => n) : [];
      replace(refs.cross, hits.map(([k, n]) => h('a', { class: 'cross', href: `#/anatomy/${k}`, onclick: () => { shared.anatomySearch = filter.search; } }, `${k === 'muscle' ? '筋肉' : '骨'}にも ${n} 件あります`, icon('next'))));
      replace(refs.list, points.length ? points.map(row) : h('div', { class: 'empty' }, h('p', {}, '条件に合うツボがありません'), h('button', { type: 'button', class: 'btn', onclick: reset }, '条件をすべて外す')));
    }
    if (refs.active && Boolean(refs.active.querySelector('#btn-reset')) !== isFiltering(filter)) renderFilters();
    refresh3d();
  }
  const row = p => h('a', { class: 'item', href: `#/points/${p.code}`, dataset: { code: p.code }, 'aria-current': String(p.code === selected), style: { '--c': data.meridianById.get(p.meridian).color } },
    h('span', { class: 'bar' }), h('span', {}, h('span', { class: 'name' }, ruby(p.name, p.kana)), h('span', { class: 'sub' }, p.effects.join('・'))),
    h('span', { class: 'code' }, shared.favorites.has(p.code) && '★ ', p.code));

  // ---------- 経絡 ----------
  function renderMeridians() {
    const all = new Set(data.meridians.map(m => m.id));
    const both = v => { stopTour(); filter.meridians = v ? null : new Set(); shared.lines = v ? new Set(all) : new Set(); renderPanel(); };
    refs.tour = h('div', { class: 'note' });
    replace(refs.body,
      refs.tour,
      h('div', { class: 'row between', style: { margin: '10px 0' } }, h('span', { class: 'muted' }, '3D に出す経絡'),
        h('span', { class: 'row' }, h('button', { type: 'button', class: 'btn quiet', onclick: () => both(true) }, 'すべて出す'), h('button', { type: 'button', class: 'btn quiet', onclick: () => both(false) }, 'すべて隠す'))),
      h('ul', { id: 'meridian-list' }, data.meridians.map(m => {
        const n = data.points.filter(p => p.meridian === m.id).length;
        const toggle = (label, on, act) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), 'aria-label': `${m.short}の${label}`, onclick: () => { stopTour(); act(); renderPanel(); } }, label);
        return h('li', { class: 'meridian', dataset: { meridian: m.id } },
          h('a', { class: 'item', href: `#/points/meridian/${m.id}`, 'aria-current': String(meridian === m.id), style: { '--c': m.color } }, h('span', { class: 'bar' }), h('span', {}, h('span', { class: 'name' }, ruby(m.short, m.shortKana)), h('span', { class: 'sub' }, `${n} 穴`))),
          h('span', { class: 'row' },
            toggle('線', shared.lines.has(m.id), () => { shared.lines.has(m.id) ? shared.lines.delete(m.id) : shared.lines.add(m.id); }),
            toggle('ツボ', meridianOn(m.id), () => {
              const s = new Set(filter.meridians ?? all);
              s.has(m.id) ? s.delete(m.id) : s.add(m.id);
              filter.meridians = s.size === all.size ? null : s;
            })));
      })));
    renderTour();
  }
  function solo(id) {
    filter.meridians = new Set([id]);
    shared.lines = new Set([id]);
    renderPanel();
  }

  // ---------- 循環ツアー ----------
  function renderTour() {
    if (!refs.tour?.isConnected) return;
    const m = tour && data.meridianById.get(data.tourOrder[tour.index]);
    replace(refs.tour, h('div', { class: 'row between' },
      m ? h('span', { id: 'tour-status', role: 'status' }, `${tour.index + 1}/12 `, h('b', {}, ruby(m.name, m.kana))) : h('span', {}, h('ruby', {}, '流注', h('rt', {}, 'るちゅう')), '（気の巡る順）を 12 本続けて見る'),
      h('button', { type: 'button', class: 'btn', id: 'btn-tour', onclick: () => (tour ? stopTour(true) : startTour()) }, icon(tour ? 'pause' : 'play'), tour ? '止める' : '循環ツアー')));
  }
  function startTour() {
    tour = { index: -1, timer: setInterval(stepTour, 4200) };
    stepTour();
  }
  function stepTour() {
    tour.index = (tour.index + 1) % data.tourOrder.length;
    const id = data.tourOrder[tour.index];
    display.lines = true;
    solo(id);
    stage.view(['BL', 'SI'].includes(id) ? 'back' : ['GB', 'TE'].includes(id) ? 'left' : 'front');
  }
  function stopTour(restore = false) {
    if (!tour) return;
    clearInterval(tour.timer);
    tour = null;
    if (restore) { filter.meridians = null; shared.lines = new Set(data.meridians.map(m => m.id)); renderPanel(); } else renderTour();
  }

  // ---------- 詳細 ----------
  const head = (tags, title, actions) => h('div', { class: 'detail-head' }, h('div', { class: 'row between' }, h('div', { class: 'row' }, tags), h('div', { class: 'row', style: { gap: '2px' } }, actions)), title);
  const closeButton = () => h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-close', 'aria-label': '閉じる', onclick: () => go('points') }, icon('close'));
  const sec = (title, ...body) => h('section', {}, h('h3', {}, title), body);

  function showPoint() {
    const p = data.pointByCode.get(selected);
    const m = data.meridianById.get(p.meridian);
    const fav = shared.favorites.has(p.code);
    const same = data.points.filter(x => x.meridian === p.meridian);
    const at = same.indexOf(p);
    const { muscles, bone } = data.links.forPoint(p.code);
    const link = i => h('a', { class: 'chip', href: `#/anatomy/${i.key}` }, ruby(i.ja, i.kana), icon('next'));
    ui.showDetail(`point:${p.code}`,
      head([h('span', { class: 'tag', dataset: { field: 'code' } }, p.code), h('a', { href: `#/points/meridian/${m.id}`, class: 'tag info' }, m.name)],
        h('h2', { dataset: { field: 'title' } }, ruby(p.name, p.kana)),
        [h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-zoom', 'aria-label': 'さらに寄る', title: 'さらに寄る', onclick: () => markers.focus(p.code, true) }, icon('zoom')),
          h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-favorite', 'aria-pressed': String(fav), 'aria-label': 'お気に入り', title: 'お気に入り', onclick: () => {
            fav ? shared.favorites.delete(p.code) : shared.favorites.add(p.code);
            ctx.persist();
            showPoint();
            if (refs.active) renderFilters();
            update();
            document.getElementById('btn-favorite').focus();
          } }, icon('star')), closeButton()]),
      h('div', { class: 'detail-body' },
        p.groups.length > 0 && h('div', { class: 'chips' }, p.groups.map(g => h('span', { class: 'tag' }, ruby(g, data.groupKana[g])))),
        sec('場所', h('p', { dataset: { field: 'location' } }, p.location)),
        p.caution && h('p', { class: 'note warn' }, h('b', {}, '注意: '), p.caution),
        sec('すぐ下にあるもの',
          h('dl', { class: 'facts' }, h('dt', {}, '筋肉'), h('dd', { dataset: { field: 'muscle' } }, p.muscle), h('dt', {}, '神経'), h('dd', { dataset: { field: 'nerve' } }, p.nerve), h('dt', {}, '血管'), h('dd', { dataset: { field: 'vessel' } }, p.vessel),
            h('dt', {}, '刺す深さ'), h('dd', { dataset: { field: 'depth' } }, p.depth)),
          h('div', { class: 'row' },
            muscles.length > 0 && h('button', { type: 'button', class: 'btn', id: 'btn-muscles', 'aria-pressed': String(muscleOn), onclick: () => { muscleOn = !muscleOn; if (muscleOn) { display.layers.muscle.visible = true; display.layers.skin.visible = false; } ctx.display.apply(); showPoint(); if (muscleOn) markers.focus(p.code); } }, muscleOn ? '筋肉の色を戻す' : '近くの筋肉を光らせる'),
            h('button', { type: 'button', class: 'btn', onclick: () => { muscleOn = false; Object.assign(display.layers.skin, { visible: true, opacity: 0.14 }); display.layers.muscle.visible = false; display.layers.bone.visible = true; display.layers.nerve.visible = true; display.nerveLabels = true; ctx.display.apply(); showPoint(); markers.focus(p.code); } }, '神経を透かして見る')),
          (muscles.length > 0 || bone) && h('div', { class: 'chips', 'aria-label': '図鑑で見る' }, muscles.map(link), bone && link(bone))),
        sec('使われる症状', h('div', { class: 'chips' }, p.effects.map(e => h('span', { class: 'tag' }, e))), h('p', { style: { 'margin-top': '6px' } }, p.desc)),
        sec('西洋医学から見た働き', h('p', { style: { 'margin-bottom': '4px' } }, h('span', { class: `tag ${EVIDENCE_TAG[p.evidence]}`, dataset: { field: 'evidence' } }, p.evidence)), h('p', { dataset: { field: 'western' } }, p.western)),
        sec('学習メモ', h('textarea', { class: 'memo', id: 'memo', 'aria-label': '学習メモ', placeholder: '覚え方や気づいたこと（この端末だけに保存）', value: String(shared.notes[p.code] ?? ''), oninput: e => { shared.notes[p.code] = e.target.value; ctx.persist(); } })),
        h('div', { class: 'row between' },
          ...[[-1, 'back'], [1, 'next']].map(([d, ic]) => { const q = same[at + d]; return q ? h('a', { class: 'btn', href: `#/points/${q.code}` }, d < 0 && icon(ic), `${q.name} ${q.code}`, d > 0 && icon(ic)) : h('span'); }))));
  }

  function showMeridian() {
    const m = data.meridianById.get(meridian);
    const points = data.points.filter(p => p.meridian === m.id);
    ui.showDetail(`meridian:${m.id}`,
      head([h('span', { class: 'tag' }, `五行: ${m.element}`)], h('h2', { class: 'long', dataset: { field: 'meridian' } }, ruby(m.name, m.kana)), closeButton()),
      h('div', { class: 'detail-body' },
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', id: 'btn-solo', onclick: () => { stopTour(); solo(m.id); } }, 'この経絡だけを出す')),
        sec('始まり', h('p', { dataset: { field: 'origin' } }, m.origin)), sec('終わり', h('p', { dataset: { field: 'termination' } }, m.termination)),
        sec('働き', h('p', { dataset: { field: 'role' } }, m.role)), m.next && sec('次につながる経絡', h('p', { dataset: { field: 'next' } }, m.next)),
        sec('収録しているツボ', h('div', { class: 'chips' }, points.map(p => h('a', { class: 'chip', href: `#/points/${p.code}` }, ruby(p.name, p.kana)))))));
  }

  function credits() {
    const seen = new Map(Object.values(data.manifest.layers).map(l => [l.credit, l]));
    return h('div', { class: 'credits' }, h('p', {}, '学習用のアプリです。効果には個人差があり、臨床の判断は専門書と指導者を優先してください。'),
      [...seen.values()].map(l => h('p', {}, `3D モデル・座標: ${l.credit}（${l.license}） `, h('a', { href: l.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, '出典'))));
  }

  // ---------- 3D ----------
  let shown = new Set();
  function refresh3d() {
    const points = result();
    shown = new Set(points.map(p => p.code));
    if (selected) shown.add(selected);
    markers.show(shown);
    markers.group.visible = true;
    markers.setActive(selected);
    const filtering = isFiltering(filter);
    const hit = new Set(points.map(p => p.meridian));
    lines.update({ visible: display.lines, flow: display.flow, ids: shared.lines, dim: new Set(filtering ? data.meridians.map(m => m.id).filter(id => !hit.has(id)) : []) });
    const muscles = selected && muscleOn ? data.links.forPoint(selected).muscles : [];
    layers.highlight(muscles.length && display.layers.muscle.visible ? { layer: 'muscle', main: muscles.flatMap(i => i.parts) } : null);
    refreshLabels();
  }
  function refreshLabels() {
    for (const p of data.points) {
      const active = p.code === selected;
      const on = shown.has(p.code) && (active || (display.labels !== 'off' && (display.labels === 'all' || shown.size <= 20 || markers.distance(p.code) < 1.7)));
      labels.set(`point:${p.code}`, { show: on, priority: active ? 20 : 2 });
      labels.items.get(`point:${p.code}`).el.classList.toggle('active', active);
    }
  }
  let near = 0;
  stage.onFrame((t, dt, draw) => { if (draw && active && t - near > 0.25) { near = t; refreshLabels(); } });
  let active = false;

  return {
    enter() { active = true; ctx.display.use(display, { points: true }); renderPanel(); },
    leave() {
      active = false;
      stopTour();
      markers.setActive(null);
      markers.group.visible = false;
      lines.update({ visible: false, flow: false, ids: new Set(), dim: new Set() });
      layers.highlight(null);
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
    },
    route([a, b]) {
      const before = selected;
      meridian = a === 'meridian' && data.meridianById.has(b) ? b : null;
      selected = !meridian && data.pointByCode.has(a) ? a : null;
      if (before !== selected) muscleOn = false;
      if (selected) { showPoint(); if (before !== selected) markers.focus(selected); } else if (meridian) showMeridian(); else ui.hideDetail();
      if (refs.list) ui.markCurrent(refs.list, e => e.dataset.code === selected);
      if (tab === 'meridians') renderPanel();
      refresh3d();
    },
    refresh3d,
    tap(ndc) {
      const p = markers.pick(ndc);
      if (p) return go(`points/${p.code}`);
      const part = layers.pick(ndc, ['muscle', 'bone']);
      const item = part && data.anatomy.fromPart(part.layer, part.base);
      ui.status.show('part', item && [h('span', {}, ruby(item.ja, item.kana)), h('a', { class: 'btn', href: `#/anatomy/${item.key}` }, '図鑑で見る')]);
    },
    hover(ndc) {
      const p = markers.pick(ndc);
      markers.setHovered(p?.code ?? null);
      if (p) { const x = data.pointByCode.get(p.code); return [h('b', {}, ruby(x.name, x.kana)), ` ${x.code}`, h('span', {}, x.effects.slice(0, 3).join('・'))]; }
      const part = layers.pick(ndc, ['muscle', 'bone']);
      const item = part && data.anatomy.fromPart(part.layer, part.base);
      return item && h('b', {}, ruby(item.ja, item.kana));
    },
    escape() { if (selected || meridian) go('points'); },
  };
}
