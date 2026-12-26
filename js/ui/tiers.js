// ツボの分け方のオンオフ。ツボの画面とクイズで同じものを使う。
import { h } from './dom.js';
import { TIERS, inTiers, tiersOf } from '../core/points.js';

export function tierSwitch({ points, tiers, onToggle }) {
  const count = id => points.filter(p => tiersOf(p).includes(id)).length;
  return h('div', { class: 'tiers', id: 'tiers', role: 'group', 'aria-label': '出すツボ' },
    TIERS.map(({ id, name }) => h('button', { type: 'button', role: 'switch', class: 'tier', dataset: { tier: id }, 'aria-checked': String(tiers.has(id)), onclick: () => onToggle(id) },
      h('span', { class: 'knob', 'aria-hidden': 'true' }), h('span', {}, name), h('span', { class: 'muted' }, String(count(id))))),
    !points.some(p => inTiers(p, tiers)) && h('p', { class: 'muted' }, 'どれかをオンにすると、ツボが出る。'));
}
