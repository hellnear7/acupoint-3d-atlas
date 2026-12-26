// 評価の基本（可動域・筋力・反射・感覚）と運動の練習の、1 項目の画面。検査の入口と施術の入口で同じものを使う。
import { h, icon, ruby } from '../ui/dom.js';

/**
 * parts は articleParts、lesson は data/lessons.json の 1 項目、move は選んでいる動き。
 * onMove は動きを選んだとき、onStep は手順を押したときに呼ぶ。
 */
export function lessonView({ parts, lesson, move, onMove, onStep }) {
  const { text, name, list, chain, steps, unsure, sources, sec, fold } = parts;
  const BODY = { list: s => list(s.items), steps: s => steps(s.items), text: s => h('p', {}, text(s.text)), chain: s => chain(s.items),
    table: s => h('table', { class: 'grid' }, h('thead', {}, h('tr', {}, s.head.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, s.rows.map(r => h('tr', {}, r.map((x, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, text(x))))))) };
  const section = s => (s.fold ? fold(s.title, BODY[s.kind](s)) : sec(s.title, BODY[s.kind](s)));
  const groups = [...new Set(lesson.moves.map(m => m.group))];
  const chip = m => h('button', { type: 'button', class: 'chip', dataset: { move: m.id }, 'aria-pressed': String(m === move), onclick: () => onMove(m) }, m.animation && icon('play'), m.kana && m.group === '' ? ruby(m.name, m.kana) : m.name, m.value && h('b', {}, ` ${m.value}`));
  const chosen = move && h('div', { class: 'card', id: 'lesson-move', dataset: { move: move.id } }, h('h4', {}, move.group && `${move.group}の`, move.name, move.value && ` ${move.value}`),
    move.facts?.length > 0 && h('dl', { class: 'facts' }, move.facts.map(([k, v]) => [h('dt', {}, k), h('dd', {}, text(v))])),
    move.steps?.length > 0 && steps(move.steps, move.animation && onStep),
    !move.animation && h('p', { class: 'muted' }, '動きの見本は無い。'),
    move.sources?.length > 0 && h('details', { class: 'cite' }, h('summary', {}, `出典（${move.sources.length}）`), sources(move.sources)));
  return [
    h('div', { class: 'step-head' }, h('h2', { dataset: { field: 'title' } }, name(lesson)), lesson.aka && h('p', { class: 'en' }, lesson.aka), h('p', { dataset: { field: 'purpose' } }, text(lesson.purpose))),
    lesson.cautions.length > 0 && h('div', { class: 'note warn', dataset: { field: 'cautions' } }, h('b', {}, '注意'), list(lesson.cautions)),
    lesson.moves.length > 0 && h('section', { id: 'lesson-moves' }, h('h3', {}, lesson.movesTitle), h('p', { class: 'muted' }, lesson.moves.every(m => m.animation) ? '押すと、3D の体で動きを見られる。' : '印のあるものは、3D の体で動きを見られる。'),
      groups.map(g => h('div', { class: 'move-group' }, g && h('h4', {}, g), h('div', { class: 'chips' }, lesson.moves.filter(m => m.group === g).map(chip)), chosen && move.group === g && chosen))),
    lesson.sections.map(section), unsure(lesson.unverified),
    fold(`出典（${lesson.sources.length} 件）`, h('div', { dataset: { field: 'sources' } }, sources(lesson.sources))),
  ];
}
/** 押した動きと、その説明が見える位置に合わせる。説明の置き場所が変わるので、押す前の位置のままでは見失う。 */
export function showChosen(panel) {
  const chip = panel.querySelector('.chip[data-move][aria-pressed="true"]');
  if (chip) panel.scrollTop += chip.getBoundingClientRect().top - panel.getBoundingClientRect().top - panel.clientHeight * 0.3;
}
/** 最初に見せる動き。 */
export const firstMove = lesson => lesson.moves.find(m => m.animation) ?? null;
