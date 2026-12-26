// ツボの分け方のオンオフ。ツボの画面とクイズで同じものを使う。
import { h } from './dom.js';
import { TIERS, inTiers, tiersOf } from '../core/points.js';

export function tierSwitch({ points, tiers, onToggle }) {
  const count = id => points.filter(p => tiersOf(p).includes(id)).length;
  return h('div', { class: 'tiers', id: 'tiers', role: 'group', 'aria-label': '出すツボ' },
    TIERS.map(({ id, name, short }) => h('button', { type: 'button', role: 'switch', class: 'tier', dataset: { tier: id }, 'aria-checked': String(tiers.has(id)), 'aria-label': `${name} ${count(id)} 穴`, onclick: () => onToggle(id) },
      h('span', { class: 'knob', 'aria-hidden': 'true' }), h('span', { class: 'long' }, name), h('span', { class: 'short' }, short), h('span', { class: 'muted' }, String(count(id))))),
    h('p', { class: 'muted note-line' }, points.some(p => inTiers(p, tiers)) ? '試験の範囲は 361 穴すべて。オンオフは順番の目安。' : 'どれかをオンにすると、ツボが出る。'));
}
