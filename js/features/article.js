// 検査・施術・科目の説明文を組み立てる部品。検査の入口と施術の入口で同じ見え方にする。
import { h, ruby } from '../ui/dom.js';

const GUESS = '【仮説】';

/** source は、出典の ID から { title, url, kind, read } を返す関数。 */
export function articleParts({ kana, source }) {
  const text = t => kana.split(t).map(s => (s.kana ? ruby(s.text, s.kana) : s.text));
  const name = x => (x.kana ? ruby(x.name, x.kana) : text(x.name));
  const list = items => h('ul', { class: 'dots' }, items.map(t => h('li', {}, text(t))));
  /** 1 つの文なら段落、並びなら箇条書き。 */
  const body = x => (Array.isArray(x) ? list(x) : h('p', {}, text(x)));
  const sec = (title, ...content) => h('section', {}, h('h3', {}, title), content);
  const field = (title, id, content) => sec(title, h('div', { dataset: { field: id } }, content));
  const unsure = items => items?.length > 0 && h('div', { class: 'note', dataset: { field: 'unverified' } }, h('b', {}, '未確認: '), items.join('／'));
  const sources = ids => h('ul', { class: 'sources' }, ids.map(id => { const s = source(id); return h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title), h('span', { class: 'muted' }, `（${s.kind}・${s.read === '抄録' ? '要約だけを確認' : '本文を確認'}）`)); }));
  const fold = (title, ...content) => h('details', {}, h('summary', {}, h('b', {}, title)), content);
  /** 原因と結果の段。仮説の段には印を付ける。 */
  const chain = steps => h('ol', { class: 'chain' }, steps.map(t => { const guess = t.startsWith(GUESS); return h('li', { class: guess ? 'guess' : '' }, guess && h('span', { class: 'tag' }, '仮説'), text(t.replace(GUESS, ''))); }));
  /** 手順。押すと、そのコマの動きを見せる。 */
  const steps = (items, onPick) => h('ol', { class: 'steps', dataset: { field: 'steps' } }, items.map((t, i) => h('li', {}, h(onPick ? 'button' : 'div', { ...(onPick ? { type: 'button', onclick: () => onPick(i) } : {}), class: 'step', dataset: { step: i } }, h('span', { class: 'n' }, String(i + 1)), h('span', {}, text(t))))));

  /** 体の仕組みから見た、この検査・質問で分かることと、分からないこと。 */
  function explain(item, { test = true } = {}) {
    const e = item.explain;
    if (!e) return item.why && fold('なぜ聞くか', h('p', {}, text(item.why)));
    const both = (title, x, cls) => x && h('section', { class: `says ${cls}` }, h('h4', {}, title), h('div', {}, h('b', {}, '言えること: '), text(x.shows)), h('div', {}, h('b', {}, '言えないこと: '), Array.isArray(x.limits) ? list(x.limits) : text(x.limits)));
    return h('details', { id: 'explain', dataset: { field: 'explain' } }, h('summary', {}, h('b', {}, test ? 'なぜ、この検査で分かるか' : 'なぜ、これを聞くか')),
      item.why && h('p', {}, text(item.why)), chain(e.mechanism),
      both(test ? '陽性のとき' : '当てはまるとき', e.positive, 'plus'), both(test ? '陰性のとき' : '当てはまらないとき', e.negative, 'minus'),
      e.compare?.length > 0 && h('section', {}, h('h4', {}, 'まぎらわしいもの'), h('dl', { class: 'compare' }, e.compare.map(c => [h('dt', {}, text(c.with)), h('dd', {}, text(c.difference))]))),
      e.hypotheses?.length > 0 && h('section', {}, h('h4', {}, 'まだ仮説の部分'), list(e.hypotheses)),
      unsure(e.unverified), e.sources?.length > 0 && h('details', {}, h('summary', {}, `出典（${e.sources.length} 件）`), sources(e.sources)));
  }
  return { text, name, list, body, sec, field, unsure, sources, fold, chain, steps, explain };
}
/** いまの手順に印を付ける。 */
export function markStep(root, i) { for (const b of root.querySelectorAll('[data-step]')) b.setAttribute('aria-current', String(Number(b.dataset.step) === i)); }
