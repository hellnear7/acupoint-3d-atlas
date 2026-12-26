// 科目の図を描く。配置の計算は core/figure.js。ここは、部品を SVG に直し、状態の切り替えと動きを付ける。
import { h, icon, replace, svg } from './dom.js';
import { makePane, openLarge } from './figure-large.js';
import { LINE, MIN_TEXT, Walk, boxSize, layout, litIn, shownIn, textBoxes } from '../core/figure.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let count = 0;

/** 点の並びを線にする。smooth は、点を通るなめらかな曲線。 */
function trace(pts, smooth) {
  const f = v => Math.round(v * 10) / 10, at = p => `${f(p[0])} ${f(p[1])}`;
  if (!smooth || pts.length < 3) return `M${pts.map(at).join('L')}`;
  let d = `M${at(pts[0])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, e] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${at(c)}`;
  }
  return d;
}
const words = (lines, x, y, size, attrs) => lines.map((l, i) => svg('text', { x, y: y + (i - (lines.length - 1) / 2) * size * LINE, 'font-size': size, 'text-anchor': 'middle', 'dominant-baseline': 'central', ...attrs }, l));

/** 部品 1 つを SVG にする。shapes は、体の輪郭など共通の形。 */
function draw(p, shapes, uid, made) {
  const line = { 'stroke-width': p.w ?? 1.8, class: 'ln' }, dash = p.dash && '6 5';
  switch (p.t) {
    case 'use': { const s = shapes[p.shape], k = p.scale ?? 1; return svg('path', { d: s.d, transform: `translate(${p.at[0]} ${p.at[1]}) scale(${p.flip ? -k : k} ${k})${p.flip ? ` translate(${-s.w} 0)` : ''}`, class: `sh ${p.fill ?? 'soft'}`, 'stroke-width': 1.6 / k }); }
    case 'path': return svg('path', { d: p.d, ...line, class: `sh ${p.fill ?? 'none'}`, 'stroke-dasharray': dash, 'marker-end': p.arrow && `url(#${uid}-${p.tone ?? 'ink'})` });
    case 'line': {
      const d = trace(p.pts, p.smooth), el = svg('path', { d, ...line, 'stroke-dasharray': dash, 'marker-end': p.arrow && `url(#${uid}-${p.tone ?? 'ink'})`, 'marker-start': p.arrow === 'both' && `url(#${uid}-${p.tone ?? 'ink'})` });
      // 流れる向きは、線の上を動く白い粒で見せる。線そのものを点線にすると、点線の意味と混ざる
      // 両向きの矢印では流さない。粒は片側へしか流れず、一方向に見えてしまう
      return p.flow && p.arrow !== 'both' ? svg('g', { class: 'flowing' }, el, svg('path', { d, class: 'flow', 'stroke-width': (p.w ?? 1.8) * 0.55 })) : el;
    }
    case 'rect': return svg('rect', { x: p.at[0], y: p.at[1], width: p.size[0], height: p.size[1], rx: p.r ?? 0, 'stroke-width': p.w ?? 1.6, class: `sh ${p.fill ?? 'none'}`, 'stroke-dasharray': dash });
    case 'circle': { const [rx, ry] = [p.r].flat(); return svg('ellipse', { cx: p.at[0], cy: p.at[1], rx, ry: ry ?? rx, 'stroke-width': p.w ?? 1.6, class: `sh ${p.fill ?? 'none'}`, 'stroke-dasharray': dash }); }
    // 境目がはっきりしないもの（感覚の範囲など）。縁をぼかして塗る
    case 'glow': { const [rx, ry] = [p.r].flat(); return svg('ellipse', { cx: p.at[0], cy: p.at[1], rx, ry: ry ?? rx, class: 'glow', filter: `url(#${uid}-blur)` }); }
    case 'text': return svg('g', { class: `tx${p.bold ? ' bold' : ''}` }, words(p.text.split('\n'), p.at[0], p.at[1], p.size ?? 14, { 'text-anchor': p.anchor ?? 'middle' }));
    case 'tag': { const [b] = textBoxes(p); return svg('g', { class: 'tx tag' }, svg('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 4 }), words(p.text.split('\n'), p.at[0], p.at[1], p.size ?? 14, { 'text-anchor': p.anchor ?? 'middle' })); }
    case 'box': {
      const { main, small, h: need } = boxSize(p), size = p.size ?? 15, tall = p.h ?? need, first = p.at[1] - (main.length * size + small.length * MIN_TEXT) * LINE / 2;
      return svg('g', { class: 'bx' }, svg('rect', { x: p.at[0] - p.w / 2, y: p.at[1] - tall / 2, width: p.w, height: tall, rx: p.pill ? tall / 2 : 8, class: `sh ${p.fill ?? 'soft'}`, 'stroke-width': 1.8, 'stroke-dasharray': dash }),
        svg('g', { class: 'tx bold' }, words(main, p.at[0], first + (main.length * size * LINE) / 2, size)), svg('g', { class: 'tx' }, words(small, p.at[0], first + main.length * size * LINE + (small.length * MIN_TEXT * LINE) / 2, MIN_TEXT)));
    }
    case 'group': return svg('g', { transform: p.at && `translate(${p.at[0]} ${p.at[1]})` }, p.parts.map(q => shape(q, shapes, uid, made)));
    default: throw new Error(`図の部品 ${p.t} は無い`);
  }
}
/** 選んだときに、数回だけ動かして止める。to は動く幅、rot は回す角度、back は行って戻るか（書かなければ戻る）、hold は両端で留める時間の割合（0〜0.45）。 */
function shake(el, { to: [x, y] = [0, 0], rot = 0, times = 4, ms = 450, back = true, hold = 0 }) {
  const near = { transform: 'none' }, far = { transform: `translate(${x}px, ${y}px) rotate(${rot}deg)` };
  el.animate([{ ...near, offset: 0 }, { ...near, offset: hold }, { ...far, offset: 1 - hold }, { ...far, offset: 1 }], { duration: ms, iterations: back ? times * 2 : times, direction: back ? 'alternate' : 'normal', easing: back ? 'ease-in-out' : 'linear' });
}
/** made には、まとまり（group）の中の部品も含めて、状態で変わるものを全部入れる。 */
function shape(p, shapes, uid, made) {
  const el = draw(p, shapes, uid, made);
  el.classList.add(`c-${p.tone ?? 'ink'}`);
  if (p.id) el.dataset.part = p.id;
  // 動かす部品は、外側で包んで動かす。部品そのものの transform（位置と大きさ）を消さないため
  const shaker = p.play ? svg('g', { class: 'mover' }, el) : null, mover = p.move ? svg('g', { class: 'mover' }, shaker ?? el) : null;
  made.push({ p, el, mover, shaker });
  return mover ?? shaker ?? el;
}

/** 説明を読む時間。文の長さで変える。 */
const readTime = text => 1800 + text.length * 110;
/** 流れる粒を出しておく時間。動き続けると、読むじゃまになる。 */
const FLOW = 5000;

/**
 * 図 1 枚。shapes は共通の形、text はよみがなを付ける関数、refs は注の後ろに付ける出典。
 * 状態（states）があれば、選んで切り替えるか、steps なら順に送る。
 * steps の図は、どこも薄くしない「全体」（id が all の状態）から始める。aside の付いた状態は、順番の外として別に置く。
 * start は { from, at }。large は、大きく見る窓の中の図で、元の図の幅（px）を渡す。
 */
export function figureView(figure, { shapes, text, list, refs = null, start = {}, large = null }) {
  const uid = `fig${++count}`, { parts, width, height } = layout(figure), states = figure.states ?? [];
  const walk = new Walk(figure, start), { whole, order, asides } = walk;
  let timer = null, flowing = null;
  const drawn = [], tops = parts.map(p => shape(p, shapes, uid, drawn));
  const tones = [...new Set(drawn.map(d => d.p).filter(p => p.arrow).map(p => p.tone ?? 'ink'))];
  const picture = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'fig-svg', role: 'img', 'aria-labelledby': `${uid}-t` },
    svg('defs', {}, tones.map(t => svg('marker', { id: `${uid}-${t}`, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 11, markerHeight: 11, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse', class: `c-${t}` }, svg('path', { d: 'M0 0.500 10 5 0 9.500Z', class: 'tip' }))),
      drawn.some(d => d.p.t === 'glow') && svg('filter', { id: `${uid}-blur`, x: '-40%', y: '-40%', width: '180%', height: '180%' }, svg('feGaussianBlur', { stdDeviation: 5 }))),
    tops);
  // 説明は先に全部作って重ねておく。切り替えても高さが変わらず、下の絵が動かない
  const says = states.map(s => h('p', { class: 'fig-say' }, figure.steps && s !== whole && h('b', {}, `${s.aside ? '' : `${order.indexOf(s) + 1}. `}${s.label}　`), text(s.text)));
  const spoken = h('span', { class: 'visually-hidden', role: 'status' });
  const chips = (figure.steps ? asides : states).map(s => h('button', { type: 'button', class: 'chip', dataset: { state: s.id }, onclick: () => { stop(); walk.go(states.indexOf(s)); show(); } }, s.label));
  const button = (id, act, ...content) => h('button', { type: 'button', class: 'btn', dataset: { fig: id }, onclick: act }, content);
  const place = h('span', { class: 'fig-place' }), play = button('play', () => (timer ? stop() : run()));
  const back = button('back', () => { stop(); walk.back(); show(); }, icon('back')), next = button('next', () => { stop(); walk.next(); show(); });
  back.setAttribute('aria-label', '1 つ前の段');

  const keys = (figure.key ?? []).map(k => [k, h('li', {}, svg('svg', { viewBox: '0 0 30 14', 'aria-hidden': 'true', class: `c-${k.tone}` }, k.line ? svg('path', { d: 'M2 7H28', class: 'ln', 'stroke-width': 3, 'stroke-dasharray': k.dash && '6 4' }) : svg('rect', { x: 3, y: 1, width: 24, height: 12, rx: 3, class: `sh ${k.fill ?? 'soft'}`, 'stroke-width': 1.6 })), k.text)]);

  const pane = large && makePane(picture, { ratio: width / height, base: large, calm: calm.matches });

  function show({ move = true } = {}) {
    const { state } = walk, any = drawn.some(({ p }) => litIn(p, state));
    /** 大きく見る窓で、見える所に入れる部品。目立たせたものと、動くもの。 */
    const main = [];
    for (const { p, el, mover, shaker } of drawn) {
      const lit = litIn(p, state);
      el.classList.toggle('off', !shownIn(p, state));
      el.classList.toggle('lit', lit);
      el.classList.toggle('dim', Boolean(state?.dim !== false && any && p.on && !lit));
      const [x, y, k = 1] = p.move?.[state?.id] ?? [0, 0], [wasX, wasY] = mover?.at ?? [x, y];
      if (p.move) { mover.style.transform = `translate(${x}px, ${y}px) scale(${k})`; mover.at = [x, y]; }
      if ((lit || x || y) && shownIn(p, state)) main.push({ el, shift: move && !calm.matches ? [x - wasX, y - wasY] : [0, 0] });
      if (shaker) { shaker.getAnimations().forEach(a => a.cancel()); if (move && p.play[state?.id] && !calm.matches) shake(shaker, p.play[state.id]); }
    }
    for (const [k, el] of keys) el.toggleAttribute('data-off', !shownIn(k, state));
    // 初めの「全体」では、図の上から見せる
    pane?.frame(state?.dim === false && walk.at === 0 ? [] : main);
    if (move) flow();
    if (!state) return;
    says.forEach((s, i) => { s.toggleAttribute('data-off', i !== walk.at); s.setAttribute('aria-hidden', String(i !== walk.at)); });
    if (move) spoken.textContent = `${state.label}。${state.text}`;
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.state === state.id));
    place.textContent = state === whole ? `全 ${order.length} 段` : state.aside ? 'ほか' : `${order.indexOf(state) + 1} / ${order.length}`;
    back.disabled = walk.at === 0;
    replace(next, walk.ended ? ['全体へ', icon('reset')] : ['次の段', icon('next')]);
  }
  /** 線の上の粒を、しばらくだけ流す。 */
  function flow() {
    clearTimeout(flowing);
    picture.classList.add('run');
    flowing = setTimeout(() => picture.classList.remove('run'), FLOW);
  }
  const face = () => { replace(play, icon(timer ? 'pause' : 'play'), timer ? '止める' : '順に見る'); play.dataset.playing = String(Boolean(timer)); };
  function stop() { clearTimeout(timer); timer = null; face(); }
  function run() {
    walk.begin();
    show();
    const wait = () => { timer = setTimeout(step, readTime(walk.state.text)); };
    const step = () => { if (!picture.isConnected || walk.ended) return stop(); walk.next(); show(); wait(); };
    wait();
    face();
  }
  face();
  show({ move: false });
  // 初めて見えたときに、流れる向きを見せる
  const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); flow(); } }, { threshold: 0.4 });
  if (drawn.some(d => d.p.flow)) seen.observe(picture);

  /** 大きく見る。閉じると、見ていた段を元の図に引き継ぐ。 */
  function enlarge() {
    stop();
    const r = picture.getBoundingClientRect(), view = figureView(figure, { shapes, text, list, start: walk, large: Math.min(r.width, (r.height * width) / height) });
    openLarge({ id: figure.id, title: figure.title, view, tools: view.tools, onclose: () => { walk.go(view.walk.from); walk.go(view.walk.at); show({ move: false }); } });
  }
  const controls = [figure.steps && h('div', { class: 'row fig-steps' }, back, place, next, play),
    chips.length > 0 && h('div', { class: 'chips', role: 'group', 'aria-label': figure.steps ? 'あわせて見る' : figure.pick ?? '見るもの' }, figure.steps && h('span', { class: 'fig-aside' }, 'あわせて見る'), chips),
    states.length > 0 && h('div', { class: 'fig-says' }, says, spoken)];
  const key = keys.length > 0 && h('ul', { class: 'fig-key' }, keys.map(([, el]) => el));
  const warn = figure.warns?.length > 0 && h('div', { class: 'note warn fig-warn' }, list(figure.warns));
  const dataset = { figure: figure.id, motion: calm.matches ? 'calm' : 'on' };
  const el = large ? h('figure', { class: 'fig large', dataset }, h('span', { id: `${uid}-t`, class: 'visually-hidden' }, figure.title), h('div', { class: 'fig-side' }, controls, warn, key), pane.el)
    : h('figure', { class: 'fig', dataset },
      h('figcaption', { id: `${uid}-t` }, h('div', { class: 'row between' }, h('b', { class: 'fig-title' }, figure.title), h('button', { type: 'button', class: 'btn quiet', dataset: { fig: 'large' }, onclick: enlarge }, icon('zoom'), '大きく')), h('p', {}, text(figure.lead))),
      controls, picture, key,
      warn,
      (figure.notes?.length > 0 || refs) && h('p', { class: 'muted fig-note' }, (figure.notes ?? []).map((n, i) => [i > 0 && ' ', text(n)]), refs),
      h('details', { class: 'fig-words' }, h('summary', {}, '図の中身を言葉で読む'), list(figure.words)));
  el.walk = walk;
  el.tools = pane?.tools;
  return el;
}
