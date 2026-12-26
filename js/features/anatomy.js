// 骨・筋肉の図鑑: 検索・一覧・詳細。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { focusItem, defaultSide } from '../ui/focus.js';
import { inTiers } from '../core/points.js';
import { articleParts } from './article.js';

const KINDS = { muscle: '筋肉', bone: '骨' };
const CATEGORY = { connective: '腱・筋膜', tooth: '歯', cavity: '空洞' };
const COLOR = { muscle: '#c25a48', bone: '#cbbf9f', connective: '#b9b09a', tooth: '#a9b6bd', cavity: '#8fa6b5' };

export function createAnatomy(ctx) {
  const { data, shared, stage, layers, labels, markers, ui, go } = ctx;
  const { anatomy, links } = data;
  const displays = { muscle: makeDisplay(['muscle', 'bone']), bone: makeDisplay(['bone']) };
  const query = { muscle: '', bone: '' }, region = { muscle: null, bone: null };
  /** 隠したもの。鍵は表示に使う名前、値は部品の名前。 */
  const hidden = { muscle: new Map(), bone: new Map() };
  /** entering は、入口に入ってから最初の route まで。種類が決まる前に出すと、使わないモデルまで読んでしまう。 */
  let entering = false;
  let active = false, kind = 'muscle', selected = null, showPoints = false, refs = {};
  /** 一覧とは違う種類のものを 3D で押したか。押しただけなら、一覧と出ている層は変えない。 */
  let crossing = false;
  /** 押して種類をまたいだもの。ブラウザの「戻る」で戻ったときも、同じ見え方にする。 */
  const crossed = new Set();
  /** side は詳細で選んだ側、tapped は 3D で押した側。 */
  let side = null, tapped = null, focused = null;
  const viewSide = () => (layers.hasSides(selected.kind, selected.parts) ? side ?? tapped ?? defaultSide(layers, selected) : null);

  /** 起始・停止などの表。初めて図鑑を開いたときに読む。読めなくても、名前と場所は見られる。 */
  let muscles = null;
  const parts = articleParts({ kana: data.kana, source: id => muscles.sources.get(id) });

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
    replace(refs.regions, [{ id: null, ja: 'すべて' }, ...usable].map(r => h('button', { type: 'button', class: 'chip', dataset: { region: r.id ?? 'all' }, 'aria-pressed': String(region[kind] === r.id), onclick: () => { region[kind] = r.id; renderList(); } }, r.ja)));
    refs.clear.hidden = !query[kind];
    const groups = anatomy.tree(kind, query[kind], region[kind]);
    const n = anatomy.search(kind, query[kind], region[kind]).length;
    replace(refs.count, h('b', {}, String(n)), ' 件', !query[kind] && !region[kind] && h('span', { class: 'muted' }, '　3D を押しても名前が分かります'));
    const other = kind === 'muscle' ? 'bone' : 'muscle';
    const m = query[kind].trim() ? anatomy.search(other, query[kind]).length : 0;
    replace(refs.list,
      m > 0 && h('button', { type: 'button', class: 'cross', onclick: () => { query[other] = query[kind]; region[other] = null; go(`anatomy/${other}`); } }, `${KINDS[other]}にも ${m} 件あります`, icon('next')),
      groups.length ? groups.map(g => [h('h2', { class: 'group-head' }, g.region.ja), h('ul', {}, g.rows.map(r => [row(r.item), r.children.map(c => row(c, true))]))])
        : h('div', { class: 'empty' }, h('p', {}, `収録している${KINDS[kind]}の中に、合うものがありません`), h('button', { type: 'button', class: 'btn', onclick: () => { query[kind] = ''; region[kind] = null; renderPanel(); } }, '条件を外す')));
  }
  const row = (i, child = false) => h('li', {}, h('a', { class: `item${child ? ' child' : ''}`, href: `#/anatomy/${i.key}`, dataset: { key: i.key }, onclick: () => { tapped = null; crossing = false; }, 'aria-current': String(i === selected), style: { '--c': COLOR[i.category] } },
    h('span', { class: 'bar' }), h('span', {}, h('span', { class: 'name' }, ruby(i.ja, i.kana)), h('span', { class: 'sub', lang: 'en' }, i.en)),
    h('span', { class: 'code' }, i.type === 'family' ? `${i.parts.length} 部位` : CATEGORY[i.category])));

  const sources = () => h('div', { class: 'credits' }, h('p', {}, '名前の出典'),
    data.sources.map(s => h('p', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title), s.license && `（${s.license}）`)),
    h('p', {}, '滑液包・腱鞘・支帯は、筋肉の境目を見やすくするため載せていません。'));

  // ---------- 詳細 ----------
  function showItem() {
    const i = selected;
    ui.showDetail(`anatomy:${i.key}`,
      h('div', { class: 'detail-head' },
        h('div', { class: 'row between' }, h('div', { class: 'row' }, h('span', { class: 'tag info' }, anatomy.region(i.region).ja), CATEGORY[i.category] && h('span', { class: 'tag' }, CATEGORY[i.category])),
          h('div', { class: 'row', style: { gap: '2px' } },
            h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-zoom', 'aria-label': 'もう一度寄る', title: 'もう一度寄る', onclick: () => focusItem(ctx, i, viewSide()) }, icon('zoom')),
            h('button', { type: 'button', class: 'btn quiet icon-only', id: 'btn-close', 'aria-label': '閉じる', onclick: () => go(`anatomy/${kind}`) }, icon('close')))),
        h('h2', { class: i.ja.length > 11 ? 'long' : '', dataset: { field: 'title' } }, ruby(i.ja, i.kana)),
        h('p', { class: 'en', lang: 'en', dataset: { field: 'en' } }, i.en)),
      h('div', { class: 'detail-body' },
        i.how === 'none' && h('p', { class: 'note warn', dataset: { field: 'unverified' } }, '名前の出典: 未確認。一般に使われる名前を載せています。'),
        h('div', { class: 'row' },
          h('div', { class: 'segment', id: 'sides', hidden: !layers.hasSides(i.kind, i.parts), role: 'group', 'aria-label': '光らせる側' }, [[null, '両側'], ['l', '左'], ['r', '右']].map(([v, l]) =>
            h('button', { type: 'button', dataset: { side: v ?? 'both' }, 'aria-pressed': String(side === v), onclick: () => { side = v; showItem(); refresh3d(); focusItem(ctx, i, viewSide()); } }, l))),
          h('button', { type: 'button', class: 'btn', id: 'btn-hide', onclick: () => hide(i) }, icon('hide'), side ? `${side === 'l' ? '左' : '右'}だけ隠す` : 'この部位を隠す')),
        i.type === 'family' && section('含まれる部位', i.members.map(id => chip(anatomy.get(i.kind, id)))),
        attachments(i), related(i), nearPoints(i), source(i)));
  }
  function hide(i) {
    hidden[i.kind].set(`${side ? (side === 'l' ? '左の' : '右の') : ''}${i.ja}`, side ? i.parts.map(p => `${p}.${side}`) : i.parts);
    go(`anatomy/${kind}`);
  }
  const section = (title, chips) => h('section', {}, h('h3', {}, title), h('div', { class: 'chips' }, chips));
  const chip = i => h('a', { class: 'chip', href: `#/anatomy/${i.key}`, onclick: () => { crossing = i.kind !== kind; } }, ruby(i.ja, i.kana));
  /** 起始・停止・支配神経・作用。部品だけの項目では、その部品を含むまとまりの表を出す。 */
  function attachments(i) {
    if (i.kind !== 'muscle' || !muscles) return null;
    // 部品を含むまとまりがいくつもあるときは、一番小さいもの（脊柱起立筋より、腸肋筋）の表を出す
    const own = muscles.byId.get(i.id), parent = own ? null : anatomy.items.filter(f => f.type === 'family' && f.kind === 'muscle' && muscles.byId.has(f.id) && i.parts.every(p => f.parts.includes(p))).sort((a, b) => a.parts.length - b.parts.length)[0];
    const m = own ?? (parent && muscles.byId.get(parent.id));
    if (!m) return null;
    const row = (name, value) => value && [h('dt', {}, name), h('dd', {}, parts.text(value))];
    return h('section', { dataset: { field: 'attachments' } }, h('h3', {}, parent ? `${parent.ja}の起始・停止・神経・作用` : '起始・停止・神経・作用', h('span', { class: `tag ${m.level === '必修' ? 'info' : ''}`, style: { 'margin-left': '8px' } }, m.level)),
      h('dl', { class: 'facts' }, row('起始', m.origin), row('停止', m.insertion), row('神経', m.roots ? `${m.nerve}（${m.roots}）` : m.nerve), row('作用', m.action), row('確かめ方', m.test), row('覚書', m.note)),
      parts.unsure(m.unverified), h('details', { class: 'cite' }, h('summary', {}, `出典（${m.sources.length}）`), parts.sources(m.sources)));
  }
  function related(i) {
    const parents = anatomy.items.filter(f => f.type === 'family' && f.kind === i.kind && f !== i && i.members.every(m => f.members.includes(m)));
    return parents.length > 0 && section('まとまり', parents.map(chip));
  }
  function nearPoints(i) {
    const all = links.forItem(i), near = all.filter(p => inTiers(p, shared.tiers)), off = all.length - near.length;
    return h('section', {}, h('h3', {}, '近くのツボ', h('span', { class: 'muted' }, off > 0 ? `（ほかに、オフの分け方のツボが ${off} 穴）` : '')),
      near.length ? [h('div', { class: 'chips' }, near.map(p => h('a', { class: 'chip', href: `#/points/${p.code}` }, ruby(p.name, p.kana), h('span', { class: 'muted' }, p.code)))),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', id: 'btn-points', 'aria-pressed': String(showPoints), onclick: () => { showPoints = !showPoints; showItem(); refresh3d(); } }, showPoints ? '3D のツボを消す' : '3D にツボを重ねる'))]
        : h('p', { class: 'muted' }, off > 0 ? 'オンにしている分け方の中には、ありません。' : 'ありません。'));
  }
  function source(i) {
    if (i.how === 'none') return null;
    return h('p', { class: 'muted' }, '名前の出典: ', h('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer' }, data.sources.find(s => i.url.startsWith(s.match))?.title ?? '確かめたページ'),
      i.how === 'direct' && i.ta98 && ` ${i.ta98}`, i.how === 'composed' && '（親の名前と部分の名前、または番号を組み合わせた）');
  }

  // ---------- 3D ----------
  function refresh3d() {
    if (!active) return;
    layers.highlight(selected ? { layer: selected.kind, main: side ? selected.parts.map(p => `${p}.${side}`) : selected.parts } : null);
    const names = [...hidden.muscle.keys(), ...hidden.bone.keys()];
    layers.hide([...hidden.muscle.values(), ...hidden.bone.values()].flat());
    ui.status.show('hidden', names.length > 0 && [h('span', {}, names.length === 1 ? `${names[0]}を隠しています` : `${names.length} 件を隠しています`), h('button', { type: 'button', id: 'btn-unhide', onclick: () => { hidden.muscle.clear(); hidden.bone.clear(); refresh3d(); } }, names.length === 1 ? '戻す' : 'すべて戻す')]);
    const near = selected && showPoints ? links.forItem(selected).filter(p => inTiers(p, shared.tiers)) : [];
    markers.group.visible = near.length > 0;
    markers.show(new Set(near.map(p => p.code)));
    for (const p of data.points) labels.set(`point:${p.code}`, { show: near.includes(p), priority: 5 });
    const box = selected && displays[kind].layers[selected.kind].visible && layers.box(selected.kind, selected.parts, viewSide());
    if (!box) return labels.set('anatomy', { show: false });
    replace(labels.items.get('anatomy').el, ruby(selected.ja, selected.kana));
    labels.set('anatomy', { show: true, priority: 20, at: [[(box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2]] });
  }
  /** 選んだときと、モデルが後から届いたときに寄る。 */
  function focusOnce() { if (selected && focused !== selected && focusItem(ctx, selected, viewSide())) focused = selected; }
  layers.onLoad(() => { if (active && selected) { showItem(); refresh3d(); focusOnce(); } });

  const picked = ndc => { const p = layers.pick(ndc, ['muscle', 'bone']); return p && { item: anatomy.fromPart(p.layer, p.base), side: p.side }; };
  return {
    enter() {
      active = true;
      if (shared.anatomySearch) { query.muscle = query.bone = shared.anatomySearch; region.muscle = region.bone = null; shared.anatomySearch = null; }
      entering = true;
      muscles || ctx.loadMuscles().then(d => { if (!d) return; muscles = { byId: new Map(d.muscles.map(m => [m.id, m])), sources: new Map(d.sources.map(s => [s.id, s])) }; if (active && selected) showItem(); });
    },
    leave() {
      active = false;
      layers.highlight(null);
      layers.hide([]);
      markers.group.visible = false;
      labels.set('anatomy', { show: false });
      ui.status.show('hidden', null);
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
      selected = focused = null;
      crossing = false;
      crossed.clear();
    },
    route([k, id]) {
      const want = Object.hasOwn(KINDS, k) ? k : kind;
      const item = id ? anatomy.get(want, id) : null;
      if (!item) crossing = false;
      else if (item.kind === kind) crossing = false;
      else if (crossing) crossed.add(item.key);
      else crossing = crossed.has(item.key);
      const next = crossing ? kind : want;
      if (item !== selected) { focused = null; side = null; showPoints = false; }
      if (!item) tapped = null;
      selected = item;
      if (entering || next !== kind) { entering = false; kind = next; ctx.display.use(displays[kind]); renderPanel(); }
      // 選んだ部位の層が消えていたら出す。選んだ後に消すのは、利用者の自由
      if (selected && focused !== selected && !displays[kind].layers[selected.kind].visible) ctx.display.setLayer(selected.kind, { visible: true });
      ui.markCurrent(refs.list, e => e.dataset.key === selected?.key);
      if (selected) showItem(); else ui.hideDetail();
      refresh3d();
      focusOnce();
    },
    refocus() { if (selected) focusItem(ctx, selected, viewSide()); },
    refresh3d,
    tap(ndc) {
      const p = markers.pick(ndc);
      if (p) return go(`points/${p.code}`);
      const hit = picked(ndc);
      if (!hit) return;
      tapped = hit.side;
      crossing = hit.item.kind !== kind;
      go(`anatomy/${hit.item.key}`);
    },
    hover(ndc) {
      const hit = picked(ndc);
      return hit && [h('b', {}, ruby(hit.item.ja, hit.item.kana)), h('span', { lang: 'en' }, hit.item.en)];
    },
    escape() { if (selected) go(`anatomy/${kind}`); },
  };
}
