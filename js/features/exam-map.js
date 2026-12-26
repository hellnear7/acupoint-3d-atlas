// フローチャート。おおまかな図と詳しい図の 2 つがある。置き場所は core/flow-layout.js が決め、ここは描くだけ。
// 受診・紹介とまとめへの道は数が多いので、線を引かずに「答え → 行き先」の行として箱の中に書く。
import { svg, h, replace } from '../ui/dom.js';
import { layoutFlow } from '../core/flow-layout.js';

const PAD = 14, TITLE = 30, ROW = 21, LINE = 16;
/** 急ぐ順。 */
const URGENT = ['now', 'today', 'soon', 'plan', 'check'];
const WORDS = { now: 'いま見ている', next: 'まだ答えていない', done: '通った', ahead: 'これから', off: '通らない' };
/** 文字の幅の見積もり。全角と半角を分けて数える。 */
const textWidth = (t, size = 12.5) => [...t].reduce((w, c) => w + (/[ -~｡-ﾟ]/.test(c) ? 0.58 : 1), 0) * size;

/** 詳しい図の線と行。同じ 2 点を結ぶ答えは 1 つにまとめる。 */
export function detailLinks(exam) {
  const links = new Map();
  for (const { id } of exam.data.flow.nodes) {
    const routes = exam.routes(id), refer = to => exam.outcomes.get(to)?.kind === 'refer';
    const inside = routes.filter(r => !refer(r.to));
    for (const r of routes) {
      const key = [id, r.to, r.when ? `${r.when.node}=${r.when.answer}` : r.rest].join('>');
      if (!links.has(key)) links.set(key, { key, from: id, to: r.to, answers: [], when: r.when, say: r.say, rest: r.rest, sole: !refer(r.to) && inside.every(x => x.to === r.to), end: exam.outcomes.has(r.to) });
      links.get(key).answers.push(r.answer);
    }
  }
  const all = [...links.values()];
  for (const l of all) {
    const others = all.filter(x => x.from === l.from && x !== l && !refersOnly(exam, x));
    const words = l.answers.map(a => exam.answer(l.from, a).short);
    l.text = l.answers.length === exam.item(l.from).answers.length ? 'どの結果でも' : words.length > 2 && others.length ? 'それ以外' : words.join('／');
    l.note = l.say ? `（${l.say}）` : l.when ? `（${exam.answer(l.when.node, l.when.answer).short}のとき）` : l.rest ? '（ほかのとき）' : '';
    // 終わりへの道は箱の中の行にする。ほかに進む先が無い手順だけは、線でつなぐ
    l.row = l.end && (refersOnly(exam, l) || !l.sole);
  }
  return all;
}
const refersOnly = (exam, l) => exam.outcomes.get(l.to)?.kind === 'refer';

export function createExamMap(exam, { onOpen }) {
  const { overview } = exam.data.flow;
  const links = detailLinks(exam);
  const ends = [...exam.outcomes.values()].filter(o => o.kind !== 'refer').map(o => o.id);
  const ids = [...exam.data.flow.nodes.map(n => n.id), ...ends];
  const groupOf = new Map((overview?.groups ?? []).flatMap(g => g.nodes.map(n => [n, g])));
  /** 利用者が選んだ図。選ぶまでは、最初の確認の間だけおおまかな図にする。 */
  let chosen = null, last = null, focus = null;

  const scroller = h('div', { class: 'flow-scroll', tabindex: '0', role: 'group', 'aria-label': 'フローチャート' });
  const tab = (id, label) => h('button', { type: 'button', dataset: { flow: id }, onclick: () => { chosen = id; focus = null; render(...last); } }, label);
  const tabs = overview ? [tab('rough', 'おおまか'), tab('full', '詳しく')] : [];
  const legend = h('p', { class: 'flow-legend' }, [['now', 'いま見ている'], ['done', '通った'], ['ahead', 'これから'], ['off', '通らない'], ['ask', '問診'], ['end', 'まとめ']].map(([c, t]) => h('span', {}, h('i', { class: c, 'aria-hidden': 'true' }), t)));
  const el = h('div', { class: 'flow-wrap' }, h('div', { class: 'flow-bar' }, tabs.length > 0 && h('div', { class: 'segment', role: 'group', 'aria-label': '図の細かさ' }, tabs), legend), scroller);

  /** boxes: [{ id, title, rows: [{ text, on, urgency }], state, type, end, open }]、lines: [{ from, to, text, note, state }] */
  function draw(boxes, lines, center) {
    const sized = boxes.map(b => ({ ...b, width: Math.max(128, textWidth(b.title, 13.5) + 34, ...b.rows.map(r => textWidth(r.text) + 28)), height: TITLE + (b.rows.length ? b.rows.length * ROW + 5 : 6) }));
    const place = layoutFlow(sized, lines.map(l => ({ from: l.from, to: l.to, label: { width: Math.max(textWidth(l.text, 12), textWidth(l.note ?? '', 12)) + 10, height: LINE * (l.note ? 2 : 1) + 2 } })));
    const path = points => points.slice(1).reduce((d, [x, y], i) => { const [a, b] = points[i], m = (b + y) / 2; return d + (Math.abs(a - x) < 0.5 ? `V${y}` : `C${a} ${m} ${x} ${m} ${x} ${y}`); }, `M${points[0]}`);
    // 通った線を一番上に描く
    const order = lines.map((l, i) => ({ ...l, ...place.lines[i] })).sort((a, b) => (a.state === 'done') - (b.state === 'done'));
    const edges = order.map(l => svg('g', { class: `edge ${l.state}` }, svg('path', { d: path(l.points), 'marker-end': `url(#arrow-${l.state})` })));
    const texts = order.map(l => svg('g', { class: `edge ${l.state}`, transform: `translate(${l.label.x} ${l.label.y})` },
      svg('rect', { class: 'back', width: l.label.width, height: l.label.height, rx: 4 }),
      [l.text, l.note].filter(Boolean).map((t, i) => svg('text', { x: l.label.width / 2, y: 13 + i * LINE, 'text-anchor': 'middle' }, t))));
    const nodes = sized.map(b => {
      const p = place.boxes.get(b.id), said = [`${b.title}（${WORDS[b.state]}）`, ...b.rows.map(r => r.text)].join('。');
      return svg('g', { class: `node ${b.state} t-${b.type}`, transform: `translate(${p.x} ${p.y})`, 'data-node': b.id, 'data-state': b.state, ...(b.open ? { role: 'button', tabindex: 0, 'aria-label': said, onclick: b.open, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.open(); } } } : {}) },
        svg('rect', { class: 'box', width: p.width, height: p.height, rx: b.type === 'question' ? 15 : 8 }),
        b.type === 'end' && svg('rect', { class: 'inner', x: 4, y: 4, width: p.width - 8, height: p.height - 8, rx: 5 }),
        svg('text', { class: 'title', x: p.width / 2, y: b.type === 'end' ? 23 : 21, 'text-anchor': 'middle' }, `${b.state === 'done' ? '✓ ' : ''}${b.title}`),
        b.rows.map((r, i) => svg('g', { class: `row ${r.urgency ?? ''} ${r.on ? 'on' : ''}`, transform: `translate(6 ${TITLE + i * ROW})` },
          svg('rect', { width: p.width - 12, height: ROW - 2, rx: 4 }), svg('text', { x: (p.width - 12) / 2, y: 14, 'text-anchor': 'middle' }, r.text))));
    });
    const marker = c => svg('marker', { id: `arrow-${c}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 11, markerHeight: 11, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 10 5 0 10Z', class: `head ${c}` }));
    const width = place.width + PAD * 2, height = place.height + PAD * 2;
    replace(scroller, svg('svg', { viewBox: `${-PAD} ${-PAD} ${width} ${height}`, width, height, class: 'flow' }, svg('defs', {}, ['done', 'ahead', 'off'].map(marker)), edges, nodes, texts));
    const b = place.boxes.get(center);
    requestAnimationFrame(() => { if (b) scroller.scrollTo({ left: b.x + b.width / 2 + PAD - scroller.clientWidth / 2, top: b.y + b.height / 2 + PAD - scroller.clientHeight / 2 }); });
  }

  /** path は答えの列、view は今見ている手順の番号。 */
  function render(path, view) {
    last = [path, view];
    const { visited, at } = exam.walk(path);
    const looking = view < path.length ? path[view].node : at;
    // 今の答えのままなら、これから通ることがある点
    const ahead = new Set();
    const spread = id => { if (!ahead.has(id)) { ahead.add(id); exam.routes(id, path).forEach(r => spread(r.to)); } };
    spread(at);
    const stateOf = id => (id === looking ? 'now' : visited.includes(id) ? 'done' : id === at ? 'next' : ahead.has(id) ? 'ahead' : 'off');
    const steps = path.map((s, i) => ({ from: s.node, to: visited[i + 1] ?? at, answer: s.answer, alert: s.alert }));
    const alert = steps.find(s => s.alert);
    const mode = !overview ? 'full' : chosen ?? (exam.item(looking)?.type === 'check' ? 'rough' : 'full');
    tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.flow === mode)));
    el.dataset.flow = mode;

    if (mode === 'full') {
      const taken = l => steps.some(s => s.from === l.from && s.to === l.to && l.answers.includes(s.answer));
      const can = l => ahead.has(l.from) && exam.routes(l.from, path).some(r => r.to === l.to && l.answers.includes(r.answer));
      const rows = id => {
        const own = links.filter(l => l.from === id && l.row).map(l => ({ text: `${l.text}${l.note} → ${exam.outcomes.get(l.to).tag ?? exam.outcomes.get(l.to).name}`, on: taken(l), urgency: exam.outcomes.get(l.to).urgency }));
        return alert?.from === id ? [...own, { text: `途中で気づいた → ${exam.outcomes.get(alert.to).tag}`, on: true, urgency: exam.outcomes.get(alert.to).urgency }] : own;
      };
      const boxes = ids.map(id => {
        const i = path.findIndex(s => s.node === id);
        return { id, title: exam.label(id), rows: rows(id), state: stateOf(id), type: exam.item(id)?.type ?? 'end', open: i >= 0 || id === at ? () => onOpen(i >= 0 ? i : path.length) : null };
      });
      // まとめへは、通ったときだけ線も引く。どこから来たかが分かるように
      const arrived = l => l.row && !refersOnly(exam, l) && taken(l);
      const lines = links.filter(l => !l.row || arrived(l)).map(l => ({ ...l, state: taken(l) ? 'done' : can(l) ? 'ahead' : 'off' }));
      const referred = exam.outcomes.get(looking)?.kind === 'refer' ? path.at(-1).node : looking;
      draw(boxes, lines, focus ?? referred);
      return;
    }
    const rank = ['now', 'next', 'done', 'ahead', 'off'];
    const here = groupOf.get(looking) ?? groupOf.get(path.at(-1)?.node);
    const state = new Map(overview.groups.map(g => [g.id, g === here ? 'now' : g.nodes.map(stateOf).sort((a, b) => rank.indexOf(a) - rank.indexOf(b))[0]]));
    // これから通ることがある線。箱の状態ではなく、実際に通れる道で決める
    const can = l => [...ahead].some(n => groupOf.get(n)?.id === l.from && exam.routes(n, path).some(r => groupOf.get(r.to)?.id === l.to));
    const crossed = l => steps.some(s => groupOf.get(s.from)?.id === l.from && groupOf.get(s.to)?.id === l.to);
    const isEnd = id => overview.groups.find(g => g.id === id).nodes.every(n => exam.outcomes.has(n));
    const asRow = l => isEnd(l.to) && overview.links.some(x => x.from === l.from && x !== l);
    const refers = g => {
      const found = links.filter(l => g.nodes.includes(l.from) && refersOnly(exam, l));
      // 言葉を 1 つだけ出すときは、一番急ぐものを選ぶ
      found.sort((a, b) => URGENT.indexOf(exam.outcomes.get(a.to).urgency) - URGENT.indexOf(exam.outcomes.get(b.to).urgency));
      const words = [...new Set(found.flatMap(l => l.answers.map(a => exam.answer(l.from, a).short)))];
      const on = steps.some(s => g.nodes.includes(s.from) && exam.outcomes.get(s.to)?.kind === 'refer');
      return found.length || on ? [{ text: `${words.length ? (words.length > 2 ? `${words[0]} など` : words.join('／')) : '途中で気づいた'} → 受診・紹介`, on, urgency: found.length ? exam.outcomes.get(found[0].to).urgency : 'now' }] : [];
    };
    const boxes = overview.groups.map(g => ({
      id: g.id, title: g.label, state: state.get(g.id), type: isEnd(g.id) ? 'end' : 'group',
      rows: [...g.sub.map(text => ({ text, urgency: 'plain' })), ...overview.links.filter(l => l.from === g.id && asRow(l)).map(l => ({ text: `${l.label} → ${overview.groups.find(x => x.id === l.to).label}`, on: crossed(l) })), ...refers(g)],
      // 押すと、詳しい図のその場所を開く
      open: () => { chosen = 'full'; focus = g.nodes.find(n => stateOf(n) === 'now') ?? g.nodes[0]; render(...last); focus = null; },
    }));
    const lines = overview.links.filter(l => !asRow(l) || crossed(l)).map(l => ({ from: l.from, to: l.to, text: l.label, state: crossed(l) ? 'done' : can(l) ? 'ahead' : 'off' }));
    draw(boxes, lines, here?.id ?? overview.groups[0].id);
  }
  return { el, render };
}
