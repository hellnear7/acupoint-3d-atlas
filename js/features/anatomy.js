// 骨・筋肉の図鑑: 検索・一覧・詳細。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { outward, bestView } from '../viewer/aim.js';

const KINDS = { muscle: '筋肉', bone: '骨' };
const CATEGORY = { muscle: null, bone: null, connective: '腱・筋膜', tooth: '歯', cavity: '空洞' };
const COLOR = { muscle: '#c25a48', bone: '#cbbf9f', connective: '#b9b09a', tooth: '#a9b6bd', cavity: '#8fa6b5' };

/** 部位が見える向きから寄る。クイズからも使う。モデルが揃っていないときは false を返し、揃ったらもう一度呼んでもらう。 */
export function focusItem({ stage, layers }, item, side = null) {
  const list = item.parts.flatMap(base => layers.meshes(item.kind, base, side));
  const box = item.parts.reduce((b, base) => { const x = layers.box(item.kind, base, side); return x ? (b ? b.union(x) : x) : b; }, null);
  if (!list.length || !box) return false;
  const at = ['x', 'y', 'z'].map(k => (box.min[k] + box.max[k]) / 2);
  const out = outward(at, { region: item.region });
  // 正面と真後ろからは奥行きが分かりにくいので、少し斜めから見る
  const prefer = Math.abs(at[0]) < 0.03 ? out + 0.35 : out;
  const bone = layers.get('bone');
  const { theta, phi } = bestView(stage, { meshes: list, blockers: item.kind === 'muscle' && bone.group.visible ? layers.near('bone', box) : [], prefer });
  stage.frame(box, { theta, phi, margin: 1.45, min: 0.7 });
  return !(item.kind === 'muscle' && bone.status === 'loading');
}
export const hasSides = (layers, item) => item.parts.some(b => layers.meshes(item.kind, b, 'l').length && layers.meshes(item.kind, b, 'r').length);

export function createAnatomy(ctx) {
  const { data, shared, stage, layers, labels, markers, ui, go } = ctx;
  const { anatomy, links } = data;
  const displays = { muscle: makeDisplay(['muscle', 'bone']), bone: makeDisplay(['bone']) };
  const query = { muscle: '', bone: '' }, region = { muscle: null, bone: null };
  const hidden = new Map();
  let kind = null, selected = null, side = null, tappedSide = null, showPoints = false, refs = {}, active = false, focused = null;

  labels.add('anatomy', h('div', { class: 'active' }), [[0, 0, 0]]);

  // ---------- 一覧 ----------
  function renderPanel() {
    refs = {};
    refs.search = h('input', { type: 'search', id: 'anatomy-search', autocomplete: 'off', value: query[kind], placeholder: kind === 'muscle' ? '例: 大腿、だいたい、femoris' : '例: 仙骨、せんこつ、sacrum', 'aria-label': `${KINDS[kind]}を探す`, oninput: e => { query[kind] = e.target.value; renderList(); } });
    refs.clear = h('button', { type: 'button', 'aria-label': '検索の文字を消す', onclick: () => { query[kind] = ''; refs.search.value = ''; renderList(); refs.search.focus(); } }, icon('close'));
    refs.count = h('p', { class: 'count', role: 'status' });
    refs.regions = h('div', { class: 'chips', id: 'anatomy-regions' });
    refs.list = h('div', { id: 'anatomy-list' });
    replace(ui.panel,
      h('div', { class: 'panel-head' }, h('h1', {}, '骨・筋肉の図鑑'),
        h('div', { class: 'segment wide', role: 'tablist' }, Object.entries(KINDS).map(([k, l]) => h('button', { type: 'button', role: 'tab', dataset: { kind: k }, 'aria-selected': String(k === kind), onclick: () => go(`anatomy/${k}`) }, l))),
        h('div', { class: 'search', role: 'search' }, icon('search'), refs.search, refs.clear), refs.count),
      h('div', { class: 'panel-body' }, refs.regions, refs.list, sources()));
    renderList();
  }
  function renderList() {
    const usable = anatomy.regions.filter(r => anatomy.search(kind, '', r.id).length);
    replace(refs.regions, usable.map(r => h('button', { type: 'button', class: 'chip', dataset: { region: r.id }, 'aria-pressed': String(region[kind] === r.id), onclick: () => { region[kind] = region[kind] === r.id ? null : r.id; renderList(); } }, r.ja)));
    refs.clear.hidden = !query[kind];
    const groups = anatomy.tree(kind, query[kind], region[kind]);
    const n = anatomy.search(kind, query[kind], region[kind]).length;
    replace(refs.count, h('b', {}, String(n)), ' 件', !query[kind] && !region[kind] && h('span', { class: 'muted' }, '　3D を押しても名前が分かります'));
    const other = kind === 'muscle' ? 'bone' : 'muscle';
    const m = query[kind].trim() ? anatomy.search(other, query[kind]).length : 0;
    replace(refs.list,
      m > 0 && h('button', { type: 'button', class: 'cross', onclick: () => { query[other] = query[kind]; region[other] = null; go(`anatomy/${other}`); } }, `${KINDS[other]}にも ${m} 件あります`, icon('next')),
      groups.length ? groups.map(g => [h('h2', { class: 'group-head' }, g.region.ja), h('ul', {}, g.rows.map(r => [li(r.item), r.children.map(c => li(c, true))]))])
        : h('div', { class: 'empty' }, h('p', {}, `収録している${KINDS[kind]}の中に、合うものがありません`), h('button', { type: 'button', class: 'btn', onclick: () => { query[kind] = ''; region[kind] = null; renderPanel(); } }, '条件を外す')));
  }
  const li = (i, child = false) => h('li', {}, h('a', { class: `item${child ? ' child' : ''}`, href: `#/anatomy/${i.key}`, dataset: { key: i.key }, onclick: () => { tappedSide = null; }, 'aria-current': String(i === selected), style: { '--c': COLOR[i.category] } },
    h('span', { class: 'bar' }), h('span', {}, h('span', { class: 'name' }, ruby(i.ja, i.kana)), h('span', { class: 'sub', lang: 'en' }, i.en)),
    h('span', { class: 'code' }, i.type === 'family' ? `${i.parts.length} 部位` : CATEGORY[i.category])));

  const sources = () => h('div', { class: 'credits' }, h('p', {}, '名前の出典'),
    data.sources.map(s => h('p', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title), s.license && `（${s.license}）`)),
    h('p', {}, '滑液包・腱鞘・支帯は、筋肉の境目を見やすくするため載せていません。'));

  // ---------- 詳細 ----------
  function showItem() {
    const i = selected;
    const near = links.forItem(i);
    const parents = anatomy.items.filter(f => f.type === 'family' && f.kind === i.kind && f !== i && i.members.every(m => f.members.includes(m)));
    const list = hidden.get(kind) ?? [];
    const long = i.ja.length > 11;
    ui.showDetail(`anatomy:${i.key}`,
      h('div', { class: 'detail-head' },
        h('div', { class: 'row between' }, h('div', { class: 'row' }, h('span', { class: 'tag info' }, anatomy.regions.find(r => r.id === i.region).ja), CATEGORY[i.category] && h('span', { class: 'tag' }, CATEGORY[i.category])),
          h('div', { class: 'row', style: { gap: '2px' } },
            h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-zoom', 'aria-label': 'もう一度寄る', title: 'もう一度寄る', onclick: () => focusItem(ctx, i, side ?? (hasSides(layers, i) ? 'l' : null)) }, icon('zoom')),
            h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-close', 'aria-label': '閉じる', onclick: () => go(`anatomy/${kind}`) }, icon('close')))),
        h('h2', { class: long ? 'long' : '', dataset: { field: 'title' } }, ruby(i.ja, i.kana)),
        h('p', { class: 'en', lang: 'en', dataset: { field: 'en' } }, i.en)),
      h('div', { class: 'detail-body' },
        i.how === 'none' && h('p', { class: 'note warn', dataset: { field: 'unverified' } }, '名前の出典: 未確認。一般に使われる名前を載せています。'),
        h('div', { class: 'row' },
          h('div', { class: 'segment', id: 'sides', hidden: !hasSides(layers, i), role: 'group', 'aria-label': '光らせる側' }, [[null, '両側'], ['l', '左'], ['r', '右']].map(([v, l]) =>
            h('button', { type: 'button', dataset: { side: v ?? 'both' }, 'aria-pressed': String(side === v), onclick: () => { side = v; showItem(); refresh3d(); focusItem(ctx, i, v ?? 'l'); } }, l))),
          h('button', { type: 'button', class: 'btn', id: 'btn-hide', onclick: () => { hidden.set(kind, [...list, ...i.parts]); go(`anatomy/${kind}`); } }, icon('hide'), 'この部位を隠す')),
        i.type === 'family' && section('含まれる部位', i.members.map(id => chip(anatomy.get(kind, id)))),
        parents.length > 0 && section('まとまり', parents.map(chip)),
        h('section', {}, h('h3', {}, '近くのツボ', h('span', { class: 'muted' }, `（収録 ${data.points.length} 穴から）`)),
          near.length ? [h('div', { class: 'chips' }, near.map(p => h('a', { class: 'chip', href: `#/points/${p.code}` }, ruby(p.name, p.kana), h('span', { class: 'muted' }, p.code)))),
            h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', id: 'btn-points', 'aria-pressed': String(showPoints), onclick: () => { showPoints = !showPoints; showItem(); refresh3d(); } }, showPoints ? '3D のツボを消す' : '3D にツボを重ねる'))]
            : h('p', { class: 'muted' }, '収録しているツボの中には、ありません。')),
        i.how !== 'none' && h('p', { class: 'muted' }, '名前の出典: ', i.url ? h('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer' }, data.sources.find(s => i.url.startsWith(s.match))?.title ?? '出典') : '—', i.how === 'direct' && i.ta98 && ` ${i.ta98}`, i.how === 'composed' && '（親の名前と部分の名前、または番号を組み合わせた）')));
  }
  const section = (title, chips) => h('section', {}, h('h3', {}, title), h('div', { class: 'chips' }, chips));
  const chip = i => h('a', { class: 'chip', href: `#/anatomy/${i.key}` }, ruby(i.ja, i.kana));

  // ---------- 3D ----------
  function refresh3d() {
    if (!active) return;
    const d = displays[kind];
    if (selected && !d.layers[kind].visible) { d.layers[kind].visible = true; ctx.display.apply(); return; }
    const pick = i => (side ? i.parts.map(p => `${p}.${side}`) : i.parts);
    layers.highlight(selected ? { layer: kind, main: pick(selected) } : null);
    const list = hidden.get(kind) ?? [];
    layers.hide(list);
    ui.status.show('hidden', list.length > 0 && [h('span', {}, `${list.length} 部位を隠しています`), h('button', { type: 'button', id: 'btn-unhide', onclick: () => { hidden.delete(kind); refresh3d(); } }, 'すべて戻す')]);
    const near = selected && showPoints ? links.forItem(selected) : [];
    markers.group.visible = near.length > 0;
    markers.show(new Set(near.map(p => p.code)));
    for (const p of data.points) labels.set(`point:${p.code}`, { show: near.includes(p), priority: 5 });
    const box = selected && selected.parts.reduce((b, p) => b ?? layers.box(kind, p, side ?? (hasSides(layers, selected) ? 'l' : null)), null);
    if (box) {
      replace(labels.items.get('anatomy').el, ruby(selected.ja, selected.kana));
      labels.set('anatomy', { show: true, priority: 20, at: [[(box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2]] });
    } else labels.set('anatomy', { show: false });
    if (selected && focused !== selected.key && box) { if (focusItem(ctx, selected, side ?? tappedSide ?? (hasSides(layers, selected) ? 'l' : null))) focused = selected.key; }
  }
  // モデルが後から届いたとき、選んである部位を光らせて寄る
  layers.onLoad(() => { if (active && selected) { showItem(); refresh3d(); } });

  const picked = ndc => { const p = layers.pick(ndc, ['muscle', 'bone']); return p && { item: anatomy.fromPart(p.layer, p.base), side: p.side }; };
  return {
    enter() {
      active = true;
      if (shared.anatomySearch) { query.muscle = query.bone = shared.anatomySearch; region.muscle = region.bone = null; shared.anatomySearch = null; }
    },
    leave() {
      active = false;
      layers.highlight(null);
      layers.hide([]);
      markers.group.visible = false;
      labels.set('anatomy', { show: false });
      ui.status.show('hidden', null);
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
      kind = null;
      selected = null;
    },
    route([k, id]) {
      const next = k in KINDS ? k : kind ?? 'muscle';
      const item = id ? anatomy.get(next, id) : null;
      if (item !== selected) { focused = null; side = null; showPoints = false; }
      if (!item) tappedSide = null;
      selected = item;
      if (next !== kind) { kind = next; ctx.display.use(displays[kind]); renderPanel(); }
      ui.markCurrent(refs.list, e => e.dataset.key === selected?.key);
      if (selected) showItem(); else ui.hideDetail();
      refresh3d();
    },
    refresh3d,
    tap(ndc) {
      const p = markers.pick(ndc);
      if (p) return go(`points/${p.code}`);
      const hit = picked(ndc);
      if (!hit) return;
      tappedSide = hit.side;
      go(`anatomy/${hit.item.key}`);
    },
    hover(ndc) {
      const hit = picked(ndc);
      return hit && [h('b', {}, ruby(hit.item.ja, hit.item.kana)), h('span', { lang: 'en' }, hit.item.en)];
    },
    escape() { if (selected) go(`anatomy/${kind}`); },
  };
}
