// フローチャート。点の置き場所は core/flow-layout.js が決め、ここは描くだけ。受診・紹介への道は、点の右に短い札で出す。
import { svg, h, replace } from '../ui/dom.js';
import { layoutFlow } from '../core/flow-layout.js';

const BOX = { width: 150, height: 44, gapX: 80, gapY: 40 };
const EXIT = { width: 70, height: 21 };

export function createExamMap(exam, { onOpen }) {
  const refer = id => exam.outcomes.get(id)?.kind === 'refer';
  const ids = exam.data.flow.nodes.map(n => n.id);
  const ends = [...exam.outcomes.values()].filter(o => o.kind !== 'refer').map(o => o.id);
  const label = id => exam.item(id)?.label ?? exam.outcomes.get(id).name;
  // 同じ 2 点を結ぶ答えは 1 本にまとめる
  const links = new Map();
  for (const n of exam.data.flow.nodes) for (const [answer, to] of Object.entries(n.next)) {
    const key = `${n.id}>${to}`;
    if (!links.has(key)) links.set(key, { from: n.id, to, answers: [] });
    links.get(key).answers.push(exam.answer(n.id, answer).short);
  }
  const all = [...links.values()], flow = all.filter(l => !refer(l.to)), exits = all.filter(l => refer(l.to));
  const place = layoutFlow([...ids, ...ends], flow, BOX);
  const pad = 62, width = place.width + pad * 2 + EXIT.width, height = place.height + pad * 2;
  const box = id => { const b = place.boxes.get(id); return { ...b, x: b.x + pad, y: b.y + pad }; };

  const el = h('div', { class: 'flow-scroll', tabindex: '0', role: 'group', 'aria-label': 'フローチャート' });

  function edgePath(l) {
    const a = box(l.from), b = box(l.to);
    const x1 = a.x + a.width / 2, y1 = a.y + a.height, x2 = b.x + b.width / 2, y2 = b.y;
    // 段を飛び越す線は、途中の箱を避けて外側を回る
    const jump = Math.round((b.y - a.y) / (BOX.height + BOX.gapY));
    if (jump <= 1) { const m = (y1 + y2) / 2; return { d: `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`, x: (x1 + x2) / 2, y: m }; }
    const blocked = [...place.boxes.keys()].map(box).filter(c => c.y > a.y + 1 && c.y < b.y - 1);
    const side = x1 + x2 >= width ? 1 : -1;
    const edge = blocked.length ? (side > 0 ? Math.max(...blocked.map(c => c.x + c.width)) : Math.min(...blocked.map(c => c.x))) : x1;
    const clear = !blocked.some(c => Math.min(x1, x2) - 8 < c.x + c.width && Math.max(x1, x2) + 8 > c.x);
    const lane = clear ? (x1 + x2) / 2 : edge + side * (12 + (ids.indexOf(l.from) % 4) * 7);
    return { d: `M${x1} ${y1}C${x1} ${y1 + 26} ${lane} ${y1 + 14} ${lane} ${y1 + 40}V${y2 - 40}C${lane} ${y2 - 14} ${x2} ${y2 - 26} ${x2} ${y2}`, x: lane, y: y1 + 40 };
  }

  /** path は答えの列、view は今見ている手順の番号。 */
  function render(path, view) {
    const { visited, at } = exam.walk(path);
    const seen = path.map((s, i) => ({ from: s.node, to: s.alert ?? exam.node(s.node).next[s.answer], i }));
    const taken = l => seen.some(s => s.from === l.from && s.to === l.to);
    // 答えを変えない限り、もう通らない点
    const ahead = new Set();
    const spread = id => { if (ahead.has(id) || !exam.node(id)) { ahead.add(id); return; } ahead.add(id); Object.values(exam.node(id).next).forEach(spread); };
    spread(at);
    const looking = view < path.length ? path[view].node : at;
    const state = id => (id === looking ? 'now' : visited.includes(id) || id === at ? 'done' : ahead.has(id) ? 'ahead' : 'off');
    const words = { now: 'いま見ている', done: '通った', ahead: 'これから', off: '選ばなかった' };

    const edges = flow.map(l => {
      const p = edgePath(l), on = taken(l);
      const cls = on ? 'done' : ahead.has(l.from) && ahead.has(l.to) ? 'ahead' : 'off';
      const show = on || l.from === looking;
      return svg('g', { class: `edge ${cls}` }, svg('path', { d: p.d, 'marker-end': `url(#arrow-${cls})` }),
        show && l.answers.length < exam.item(l.from).answers.length && svg('text', { x: p.x, y: p.y + 4, 'text-anchor': 'middle' }, l.answers.join('／')));
    });
    const nodes = [...ids, ...ends].map(id => {
      const b = box(id), s = state(id), i = path.findIndex(x => x.node === id);
      const open = i >= 0 || id === at ? () => onOpen(i >= 0 ? i : path.length) : null;
      return svg('g', { class: `node ${s} ${exam.item(id)?.type ?? 'end'}`, transform: `translate(${b.x} ${b.y})`, 'data-node': id, 'data-state': s, ...(open ? { role: 'button', tabindex: 0, 'aria-label': `${label(id)}（${words[s]}）`, onclick: open, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } } : {}) },
        svg('rect', { width: b.width, height: b.height, rx: exam.item(id) ? 9 : 23 }),
        svg('text', { x: b.width / 2, y: b.height / 2 + 5, 'text-anchor': 'middle' }, `${s === 'done' ? '✓ ' : ''}${label(id)}`));
    });
    const tags = exits.map(l => {
      const b = box(l.from), n = exits.filter(x => x.from === l.from).indexOf(l), on = taken(l);
      return svg('g', { class: `exit ${on ? 'done' : ''}`, transform: `translate(${b.x + b.width + 4} ${b.y + n * (EXIT.height + 2)})` },
        svg('rect', { width: EXIT.width, height: EXIT.height, rx: 5 }), svg('text', { x: EXIT.width / 2, y: 15, 'text-anchor': 'middle' }, exam.outcomes.get(l.to).tag));
    });
    const marker = c => svg('marker', { id: `arrow-${c}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 11, markerHeight: 11, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 10 5 0 10Z', class: `head ${c}` }));
    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'flow' }, svg('defs', {}, ['done', 'ahead', 'off'].map(marker)), edges, tags, nodes);
    replace(el, chart);
    const b = box(looking in Object.fromEntries(place.boxes) ? looking : seen.at(-1)?.from ?? ids[0]);
    requestAnimationFrame(() => el.scrollTo({ left: b.x + b.width / 2 - el.clientWidth / 2, top: b.y + b.height / 2 - el.clientHeight / 2 }));
  }
  return { el, render };
}
