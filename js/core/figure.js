// 科目の図。データ（図の型ごとの書き方）から、図形と文字の並びを計算する。画面も SVG も知らない。
//
// どの型も、最後は同じ「部品」の並びになる。部品は線・四角・丸・文字・札などで、位置は図の中の座標（幅はいつも 360）で持つ。
// 文字の幅はここで見積もるので、はみ出しと重なりを、画面を開かずに確かめられる。

export const WIDTH = 360;
/** 一番小さい文字。幅 328px の画面（スマホの一番狭い幅）に縮めても、12px を下回らない。 */
export const MIN_TEXT = 13.5;
export const LINE = 1.32;
export const TONES = ['ink', 'gray', 'ai', 'shu', 'ok', 'ki', 'mu', 'skin', 'bone', 'nerve', 'red', 'blue'];

/** 半角の文字の、大きさ 1 あたりの幅。並べたフォントの中で一番幅のあるヒラギノ角ゴの太字で測り、切り上げた値。 */
const HALF = [[/['.,:;ilIj! ]/, 0.36], [/[*()[\]{}"t|-]/, 0.46], [/[_`fr/\\<>z]/, 0.56], [/[\^~?JscLaevxFyko]/, 0.69], [/[=+#$0-9hnuEgZbdPSTpq]/, 0.75], [/[BRYGCKVDAHNOQUX&w]/, 0.89]];
/** 文字の幅の見積もり。全角は 1。実際より狭いと、はみ出しを見落とすので、広めに見る。 */
export function textWidth(text, size) {
  let w = 0;
  for (const c of text) w += /[ -~]/.test(c) ? HALF.find(([kind]) => kind.test(c))?.[1] ?? 1.08 : 1;
  return w * size;
}
const HEAD_BAN = /^[、。，．・：；？！）」』】ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ%℃]/;
/** 幅に収まるように行を分ける。\n は、そこで必ず分ける。句読点や小さい字は、行の頭に置かない。 */
export function wrap(text, width, size) {
  return text.split('\n').flatMap(part => {
    const lines = [''];
    // 英数字のまとまりは、途中で切らない
    for (const word of part.match(/[ -~]+|[^ -~]/g) ?? []) {
      const line = lines.at(-1);
      if (line && textWidth(line + word, size) > width && !HEAD_BAN.test(word)) lines.push(word.trimStart()); else lines[lines.length - 1] = line + word;
    }
    return lines;
  });
}
const PAD = { box: [9, 7], tag: [5, 2] };
/** 箱の中の行と、箱の大きさ。text が主な文字、sub が小さい説明。 */
export function boxSize({ text, sub, w, size = 15 }) {
  const inner = w - PAD.box[0] * 2, main = wrap(text, inner, size), small = sub ? wrap(sub, inner, MIN_TEXT) : [];
  return { main, small, h: main.length * size * LINE + small.length * MIN_TEXT * LINE + PAD.box[1] * 2 };
}

/** 部品の文字が占める四角。{ x, y, w, h } の並び（左上と大きさ）。文字の無い部品は空。 */
export function textBoxes(p) {
  if (p.t === 'text' || p.t === 'tag') {
    const size = p.size ?? 14, lines = p.text.split('\n'), w = Math.max(...lines.map(l => textWidth(l, size))), h = lines.length * size * LINE;
    const [px, py] = p.t === 'tag' ? PAD.tag : [0, 0], x = p.at[0] - { start: 0, middle: w / 2, end: w }[p.anchor ?? 'middle'];
    return [{ x: x - px, y: p.at[1] - h / 2 - py, w: w + px * 2, h: h + py * 2 }];
  }
  if (p.t === 'box') { const { h } = boxSize(p); return [{ x: p.at[0] - p.w / 2, y: p.at[1] - (p.h ?? h) / 2, w: p.w, h: p.h ?? h }]; }
  return [];
}

// ---------- 型ごとの書き方を、部品の並びに直す ----------
/** 四角の縁の、dir の向きにある点。 */
function edge({ at, w, h }, [dx, dy]) {
  const k = Math.min(w / 2 / Math.max(Math.abs(dx), 1e-6), h / 2 / Math.max(Math.abs(dy), 1e-6));
  return [at[0] + dx * k, at[1] + dy * k];
}
const between = (a, b, k = 0.5) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const apart = (from, to, gap) => { const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1; return [from[0] + ((to[0] - from[0]) / d) * gap, from[1] + ((to[1] - from[1]) / d) * gap]; };
const pass = ({ id, in: inn, on, state, flow }) => ({ id, in: inn, on, state, flow });

/** 箱と矢印。箱は列と段で置き、段の高さは文字の量で決まる。side を書いた線は、箱の外側を回る。 */
function boxes({ cols = [180], gap = 34, top = 8, items, links = [] }) {
  const sized = items.map(i => ({ ...i, w: i.w ?? Math.min(150, (WIDTH / cols.length) - 16) })).map(i => ({ ...i, h: boxSize(i).h }));
  const rows = [...new Set(sized.map(i => i.row))].sort((a, b) => a - b), y = new Map();
  let at = top;
  for (const r of rows) { const h = Math.max(...sized.filter(i => i.row === r).map(i => i.h)); y.set(r, at + h / 2); at += h + gap; }
  const placed = new Map(sized.map(i => [i.id, { ...i, t: 'box', at: [typeof i.x === 'number' ? i.x : cols[i.col ?? 0], y.get(i.row)] }]));
  const lines = links.flatMap(l => {
    const a = placed.get(l.from), b = placed.get(l.to);
    let pts;
    if (l.side) {
      const s = l.side === 'left' ? -1 : 1, reach = Math.max(...[a, b].map(q => s * q.at[0] + q.w / 2)) + (l.reach ?? 16);
      pts = [[a.at[0] + (s * a.w) / 2, a.at[1] + (l.shift ?? 0)], [s * reach, a.at[1] + (l.shift ?? 0)], [s * reach, b.at[1]], [b.at[0] + s * (b.w / 2 + 3), b.at[1]]];
    } else if (a.row === b.row) { const s = Math.sign(b.at[0] - a.at[0]), dy = l.shift ?? 0; pts = [[a.at[0] + s * (a.w / 2 + 2), a.at[1] + dy], [b.at[0] - s * (b.w / 2 + 4), b.at[1] + dy]]; }
    else { const s = Math.sign(b.at[1] - a.at[1]), shift = l.shift ?? 0; pts = [[(l.straight === 'to' ? b : a).at[0] + shift, a.at[1] + s * (a.h / 2 + 2)], [(l.straight === 'from' ? a : b).at[0] + shift, b.at[1] - s * (b.h / 2 + 4)]]; }
    const mid = l.side ? between(pts[1], pts[2], l.at ?? 0.5) : between(pts[0], pts.at(-1), l.at ?? 0.5);
    // 上下をつなぐ短い線では、言葉を線の横に置く。線の上に置くと、矢印が隠れる
    const beside = !l.side && a.row !== b.row && l.dx === undefined;
    return [{ t: 'line', pts, arrow: l.arrow ?? 'end', tone: l.tone, dash: l.dash, w: l.weight, ...pass(l) },
      l.text && { t: 'tag', at: [mid[0] + (l.dx ?? (beside ? 12 : 0)), mid[1] + (l.dy ?? 0)], text: l.text, tone: l.tone, anchor: l.anchor ?? (beside ? 'start' : 'middle'), ...pass({ ...l, flow: undefined, id: undefined }) }].filter(Boolean);
  });
  return { parts: [...lines, ...placed.values()], height: at - gap + top };
}

/** 輪に並ぶ箱。隣どうしは輪に沿った矢印、離れたものどうしはまっすぐな矢印でつなぐ。 */
function ring({ center = [180, 170], r = [120, 120], start = -90, items, links = [] }) {
  const n = items.length, angle = i => ((start + (360 / n) * i) * Math.PI) / 180, on = k => [center[0] + r[0] * Math.cos(k), center[1] + r[1] * Math.sin(k)];
  const placed = new Map(items.map((i, k) => { const b = { ...i, w: i.w ?? 84, t: 'box', at: on(angle(k)), k }; return [i.id, { ...b, h: boxSize(b).h }]; }));
  const inside = (q, p, pad = 4) => Math.abs(p[0] - q.at[0]) < q.w / 2 + pad && Math.abs(p[1] - q.at[1]) < q.h / 2 + pad;
  const lines = links.flatMap(l => {
    const a = placed.get(l.from), b = placed.get(l.to), step = (((b.k - a.k) % n) + n) % n;
    let pts;
    if (!l.chord && (step === 1 || step === n - 1)) {
      const from = angle(a.k), turn = ((step === 1 ? 1 : -1) * 2 * Math.PI) / n;
      const arc = Array.from({ length: 41 }, (_, i) => on(from + (turn * i) / 40)).filter(p => !inside(a, p) && !inside(b, p, 6));
      pts = arc.filter((_, i) => i % 4 === 0 || i === arc.length - 1);
    } else { const d = [b.at[0] - a.at[0], b.at[1] - a.at[1]]; pts = [apart(edge(a, d), b.at, 3), apart(edge(b, [-d[0], -d[1]]), a.at, 5)]; }
    const mid = pts[Math.floor(pts.length / 2)];
    return [{ t: 'line', pts, smooth: pts.length > 2, arrow: l.arrow ?? 'end', tone: l.tone, dash: l.dash, w: l.weight, ...pass(l) },
      l.text && { t: 'tag', at: [(pts.length > 2 ? mid[0] : between(...pts)[0]) + (l.dx ?? 0), (pts.length > 2 ? mid[1] : between(...pts)[1]) + (l.dy ?? 0)], text: l.text, tone: l.tone, ...pass({ ...l, flow: undefined, id: undefined }) }].filter(Boolean);
  });
  return { parts: [...lines, ...placed.values()], height: Math.max(...[...placed.values()].map(q => q.at[1] + q.h / 2)) + 8 };
}

/** 横軸と縦軸のある曲線。値と図の座標の対応は、ここで決める。 */
function chart({ box: [x, y, w, h], x: ax, y: ay, bands = [], levels = [], lines = [], marks = [] }) {
  const px = v => x + ((v - ax.min) / (ax.max - ax.min)) * w, py = v => y + h - ((v - ay.min) / (ay.max - ay.min)) * h;
  const parts = [
    ...bands.map(b => ({ t: 'rect', at: [px(b.from), y], size: [px(b.to) - px(b.from), h], tone: b.tone ?? 'gray', fill: 'soft', w: 0, ...pass(b) })),
    ...bands.filter(b => b.text).map(b => ({ t: 'text', at: [(px(b.from) + px(b.to)) / 2, y + (b.dy ?? 10)], text: b.text, size: b.size ?? 13.5, tone: b.tone ?? 'ink', ...pass({ ...b, id: undefined }) })),
    ...levels.flatMap(l => [{ t: 'line', pts: [[x, py(l.y)], [x + w, py(l.y)]], dash: true, tone: l.tone ?? 'gray', w: 1.4, ...pass(l) }, l.text && { t: 'text', at: [l.x === undefined ? x + w - 3 : px(l.x), py(l.y) + (l.dy ?? -9)], anchor: l.anchor ?? 'end', text: l.text, size: 13.5, tone: l.tone ?? 'ink', ...pass({ ...l, id: undefined }) }].filter(Boolean)),
    { t: 'line', pts: [[x, y - 4], [x, y + h], [x + w + 4, y + h]], tone: 'ink', w: 1.6 },
    ...(ax.ticks ?? []).flatMap(([v, text]) => [{ t: 'line', pts: [[px(v), y + h], [px(v), y + h + 5]], w: 1.4 }, { t: 'text', at: [px(v), y + h + 15], text, size: 13.5 }]),
    ...(ay.ticks ?? []).flatMap(([v, text]) => [{ t: 'line', pts: [[x - 5, py(v)], [x, py(v)]], w: 1.4 }, { t: 'text', at: [x - 8, py(v)], anchor: 'end', text, size: 13.5 }]),
    ax.label && { t: 'text', at: [x + w / 2, y + h + (ax.ticks?.length ? 34 : 16)], text: ax.label, size: 13.5, tone: 'gray' },
    ay.label && { t: 'text', at: [ay.labelX ?? 4, y - 16], anchor: 'start', text: ay.label, size: 13.5, tone: 'gray' },
    ...lines.flatMap(l => [{ t: 'line', pts: l.points.map(([a, b]) => [px(a), py(b)]), smooth: l.smooth ?? true, tone: l.tone ?? 'ai', dash: l.dash, w: l.w ?? 2.6, arrow: l.arrow ?? null, ...pass(l) }, l.text && { t: 'tag', at: [px(l.at[0]), py(l.at[1])], text: l.text, tone: l.tone ?? 'ai', anchor: l.anchor, ...pass({ ...l, id: undefined, flow: undefined }) }].filter(Boolean)),
    ...marks.flatMap(m => [{ t: 'circle', at: [px(m.at[0]), py(m.at[1])], r: 4.5, tone: m.tone ?? 'shu', fill: 'full', ...pass(m) }, m.text && { t: 'tag', at: [px(m.at[0]) + (m.dx ?? 0), py(m.at[1]) + (m.dy ?? -16)], text: m.text, tone: m.tone ?? 'shu', anchor: m.anchor, ...pass({ ...m, id: undefined }) }].filter(Boolean)),
  ].filter(Boolean);
  return { parts, height: y + h + (ax.label ? (ax.ticks?.length ? 44 : 26) : ax.ticks?.length ? 24 : 8) };
}

/** 目盛りの付いたものさし。縦（v）は上から下、横（h）は左から右。lanes は並べて比べる列。 */
function scale({ dir = 'v', box: [x, y, w, h], from, to, ticks = [], unit = '', lanes }) {
  const v = dir === 'v', pos = n => (v ? y + ((n - from) / (to - from)) * h : x + ((n - from) / (to - from)) * w);
  const at = (n, across) => (v ? [across, pos(n)] : [pos(n), across]);
  const span = v ? w / lanes.length : h / lanes.length;
  const parts = [{ t: 'line', pts: v ? [[x, y], [x, y + h]] : [[x, y + h], [x + w, y + h]], w: 1.8 },
    ...ticks.flatMap(([n, text]) => [{ t: 'line', pts: v ? [[x - 5, pos(n)], [x, pos(n)]] : [[pos(n), y + h], [pos(n), y + h + 5]], w: 1.4 }, { t: 'text', at: v ? [x - 9, pos(n)] : [pos(n), y + h + 15], anchor: v ? 'end' : 'middle', text, size: 13.5 }]),
    unit && { t: 'text', at: v ? [x - 6, y - 15] : [x + w, y + h + 34], anchor: 'end', text: unit, size: 13.5, tone: 'gray' }].filter(Boolean);
  lanes.forEach((lane, i) => {
    const mid = (v ? x : y) + span * (i + 0.5);
    if (lane.title) parts.push({ t: 'text', at: v ? [mid, y - 16] : [x - 8, mid], anchor: v ? 'middle' : 'end', text: lane.title, bold: true });
    if (lane.line) parts.push({ t: 'line', pts: [at(lane.line[0], mid), at(lane.line[1], mid)], tone: lane.tone ?? 'gray', w: lane.lineWidth ?? 3 });
    for (const q of lane.items) {
      const tone = q.tone ?? lane.tone ?? 'ai';
      if (q.to !== undefined) {
        const a = pos(q.from), b = pos(q.to), t = q.thick ?? 20;
        parts.push({ t: 'rect', at: v ? [mid - t / 2, a] : [a, mid - t / 2], size: v ? [t, b - a] : [b - a, t], r: 4, tone, fill: q.fill ?? 'soft', ...pass(q) });
        if (q.text) parts.push({ t: 'text', at: v ? [mid + (q.dx ?? 0), (a + b) / 2 + (q.dy ?? 0)] : [(a + b) / 2 + (q.dx ?? 0), mid + (q.dy ?? 0)], text: q.text, size: q.size ?? 13.5, anchor: q.anchor, ...pass({ ...q, id: undefined }) });
      } else {
        const p = at(q.at, mid);
        parts.push({ t: 'circle', at: p, r: 5, tone, fill: 'full', ...pass(q) });
        if (q.text) parts.push({ t: 'text', at: v ? [p[0] + (q.dx ?? 10), p[1] + (q.dy ?? 0)] : [p[0] + (q.dx ?? 0), p[1] + (q.dy ?? -15)], anchor: q.anchor ?? (v ? 'start' : 'middle'), text: q.text, size: q.size ?? 13.5, ...pass({ ...q, id: undefined }) });
      }
    }
  });
  return { parts, height: y + h + (v ? 12 : unit ? 44 : ticks.length ? 26 : 8) };
}

const KINDS = { boxes, ring, chart, scale };
/** 図 1 枚を、部品の並びと大きさに直す。back は型の下、parts は上に重ねる。 */
export function layout(figure) {
  const made = Object.keys(KINDS).filter(k => figure[k]).map(k => KINDS[k](figure[k]));
  const parts = [...(figure.back ?? []), ...made.flatMap(m => m.parts), ...(figure.parts ?? [])];
  return { parts, width: WIDTH, height: figure.height ?? Math.ceil(Math.max(0, ...made.map(m => m.height))) };
}
/** その状態で見えるか・目立たせるか。 */
export const shownIn = (part, state) => !part.in || !state || part.in.includes(state.id);
export const litIn = (part, state) => Boolean(state && part.on?.includes(state.id));

/**
 * 状態の進み方。順に送る図は「全体」→ 1 段目 … 最後の段 →「全体」。
 * 順番の外の状態を見ている間は、元の段（from）を覚えておき、戻る・進むはそこから数える。
 */
export class Walk {
  constructor({ states = [], steps = false }, { from = 0, at = 0 } = {}) {
    this.states = states;
    this.whole = steps ? states[0] : null;
    this.asides = states.filter(s => s.aside);
    this.order = states.filter(s => s !== this.whole && !s.aside);
    this.first = this.whole ? 1 : 0;
    this.last = this.first + this.order.length - 1;
    this.at = this.from = 0;
    this.go(from);
    this.go(at);
  }
  get state() { return this.states[this.at] ?? null; }
  /** 順番の外を見ているか。 */
  get outside() { return this.at > this.last; }
  /** 次は「全体」に戻る所か。順番の外では、元の段で決まる。 */
  get ended() { return this.from >= this.last; }
  go(i) {
    this.at = Math.max(0, Math.min(this.states.length - 1, i));
    if (!this.outside) this.from = this.at;
  }
  back() { this.go(this.outside ? this.from : this.at - 1); }
  next() { this.go(this.ended ? 0 : this.from + 1); }
  /** 続けて見始める段を決める。途中の段なら、そこから続ける。 */
  begin() { this.go(this.from < this.first || this.ended ? this.first : this.from); }
}

// ---------- 点検 ----------
const flat = (parts, dx = 0, dy = 0, up = {}) => parts.flatMap(p => { const q = { ...p, in: p.in ?? up.in, at: p.at && [p.at[0] + dx, p.at[1] + dy], pts: p.pts?.map(([x, y]) => [x + dx, y + dy]) }; return p.t === 'group' ? flat(p.parts, dx + (p.at?.[0] ?? 0), dy + (p.at?.[1] ?? 0), q) : [q]; });
const hit = (a, b, slack = 1.5) => a.x + slack < b.x + b.w && b.x + slack < a.x + a.w && a.y + slack < b.y + b.h && b.y + slack < a.y + a.h;
/** はみ出し・小さすぎる文字・文字どうしの重なり・文字の上を通る線を見つける。 */
export function inspect(figure) {
  const { parts, width, height } = layout(figure), all = flat(parts), problems = new Set();
  for (const state of figure.states ?? [null]) {
    const seen = all.filter(p => shownIn(p, state)), where = state ? `（${state.label}）` : '';
    const words = seen.flatMap(p => textBoxes(p).map(b => ({ ...b, p })));
    for (const b of words) {
      const name = b.p.text.replace(/\n/g, '');
      if (b.x < 0 || b.y < 0 || b.x + b.w > width || b.y + b.h > height) problems.add(`「${name}」が図からはみ出す${where}: 左 ${Math.round(b.x)}・右 ${Math.round(b.x + b.w)}・上 ${Math.round(b.y)}・下 ${Math.round(b.y + b.h)}（幅 ${width}・高さ ${height}）`);
      if ((b.p.size ?? 14) < MIN_TEXT) problems.add(`「${name}」の文字が小さい`);
      if (b.p.t === 'box' && Math.max(...boxSize(b.p).main.map(l => textWidth(l, b.p.size ?? 15))) > b.p.w - 6) problems.add(`「${name}」が箱に入らない`);
    }
    words.forEach((a, i) => words.slice(i + 1).forEach(b => { if (hit(a, b)) problems.add(`「${a.p.text.replace(/\n/g, '')}」と「${b.p.text.replace(/\n/g, '')}」が重なる${where}`); }));
    for (const l of seen) if (l.t === 'line' && !l.under) {
      for (const b of words) {
        // 札は下地が付くので、線の上に置いてよい
        if (b.p.t === 'tag') continue;
        const inner = { x: b.x + 3, y: b.y + 4, w: b.w - 6, h: b.h - 8 };
        if (l.pts.slice(1).some((q, i) => Array.from({ length: 25 }, (_, k) => between(l.pts[i], q, k / 24)).some(([x, y]) => x > inner.x && x < inner.x + inner.w && y > inner.y && y < inner.y + inner.h))) problems.add(`線${l.id ? ` ${l.id}` : ''} が「${b.p.text.replace(/\n/g, '')}」の上を通る${where}`);
      }
    }
  }
  return [...problems];
}
