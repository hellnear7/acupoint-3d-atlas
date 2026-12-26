// フローチャートの配置を決める。上から下へ流れ、どの線も自分だけの通り道を持つ。
//
// 箱の段と、線の言葉を置く段を交互に並べる。段をまたぐ線には、途中の段ごとに細い通り道を 1 つずつ置き、
// 箱と同じように場所を取らせる。こうすると、線が箱や言葉の上を通らず、線どうしも重ならない。
const LANE = 8, GAP = 12, BOX_MARGIN = 6;

/** 並び順と間隔を守ったまま、それぞれの望みの位置にいちばん近い位置を求める。望みがぶつかった所は、まとめて平均へ寄せる。 */
function settle(row, want) {
  const offset = [0];
  for (let i = 1; i < row.length; i++) offset[i] = offset[i - 1] + (row[i - 1].width + row[i].width) / 2 + GAP;
  const blocks = [];
  row.forEach((c, i) => {
    const w = c.lane ? 4 : 1;
    let b = { sum: (want(c) - offset[i]) * w, w, from: i };
    while (blocks.length && blocks.at(-1).sum / blocks.at(-1).w > b.sum / b.w) { const p = blocks.pop(); b = { sum: p.sum + b.sum, w: p.w + b.w, from: p.from }; }
    blocks.push(b);
  });
  blocks.forEach((b, k) => { for (let i = b.from; i < (blocks[k + 1]?.from ?? row.length); i++) row[i].x = b.sum / b.w + offset[i]; });
}

/**
 * nodes: [{ id, width, height }]。edges: [{ from, to, label: { width, height } }]。同じ 2 点を結ぶ線が 2 本以上あってもよい。
 * 返すもの: boxes（id → { x, y, width, height }）、lines（edges と同じ順。points は通る点、label は言葉の場所）、全体の幅と高さ。
 */
export function layoutFlow(nodes, edges, { gapY = 15 } = {}) {
  const into = new Map(nodes.map(n => [n.id, []]));
  for (const e of edges) into.get(e.to).push(e.from);
  // 段: 始まりからの一番長い道のり。前の手順が必ず上に来る
  const rank = new Map();
  const depth = id => {
    if (!rank.has(id)) rank.set(id, into.get(id).length ? 1 + Math.max(...into.get(id).map(depth)) : 0);
    return rank.get(id);
  };
  nodes.forEach(n => depth(n.id));

  const rows = Array.from({ length: Math.max(...rank.values()) * 2 + 1 }, () => []);
  const cell = (row, c) => { const it = { up: [], down: [], ...c }; rows[row].push(it); return it; };
  const boxes = new Map(nodes.map(n => [n.id, cell(rank.get(n.id) * 2, { width: n.width + BOX_MARGIN * 2, height: n.height, box: n })]));
  const chains = edges.map(e => {
    const a = rank.get(e.from) * 2, b = rank.get(e.to) * 2, chain = [boxes.get(e.from), cell(a + 1, { width: e.label.width, height: e.label.height })];
    for (let r = a + 2; r < b; r++) chain.push(cell(r, { width: LANE, height: 0, lane: true }));
    chain.push(boxes.get(e.to));
    chain.forEach((c, i) => { if (i) { c.up.push(chain[i - 1]); chain[i - 1].down.push(c); } });
    return chain;
  });

  // 並び順: 上と下から交互に、つながる相手の平均の位置で並べ替え、線の交わりが一番少なかった並びを使う
  const index = () => rows.forEach(r => r.forEach((c, i) => { c.i = i; }));
  const crossings = () => rows.reduce((n, r) => {
    const links = r.flatMap(c => c.down.map(d => [c.i, d.i]));
    return n + links.reduce((m, [a, b], i) => m + links.slice(i + 1).filter(([c, d]) => (a - c) * (b - d) < 0).length, 0);
  }, 0);
  index();
  let best = { n: Infinity };
  for (let pass = 0; pass < 24 && best.n > 0; pass++) {
    const near = pass % 2 ? 'down' : 'up';
    for (const r of pass % 2 ? [...rows].reverse() : rows) {
      const key = new Map(r.map(c => [c, c[near].length ? c[near].reduce((s, d) => s + d.i / Math.max(1, rows[rows.findIndex(x => x.includes(d))].length - 1), 0) / c[near].length : c.i / Math.max(1, r.length - 1)]));
      r.sort((a, b) => key.get(a) - key.get(b));
      r.forEach((c, i) => { c.i = i; });
    }
    const n = crossings();
    if (n < best.n) best = { n, order: rows.map(r => [...r]) };
  }
  best.order.forEach((r, i) => { rows[i] = r; });
  index();

  // 横の位置: つながる相手の真上・真下へ寄せる。線がなるべくまっすぐになる
  const mean = list => list.reduce((s, c) => s + c.x, 0) / list.length;
  for (const r of rows) settle(r, () => 0);
  for (let pass = 0; pass < 40; pass++) {
    const near = pass % 2 ? 'down' : 'up', last = pass > 36;
    for (const r of pass % 2 ? [...rows].reverse() : rows) settle(r, c => (last && c.up.length && c.down.length ? (mean(c.up) + mean(c.down)) / 2 : c[near].length ? mean(c[near]) : c.x));
  }
  const left = Math.min(...rows.flat().map(c => c.x - c.width / 2));
  let y = 0;
  for (const r of rows) {
    const height = Math.max(...r.map(c => c.height));
    for (const c of r) Object.assign(c, { x: c.x - left, top: y, bottom: y + height });
    y += height + gapY;
  }

  // 1 つの箱に何本もつながるときは、付く場所を横にずらす
  const port = (box, side, other) => {
    const list = [...box[side]].sort((a, b) => a.x - b.x), step = Math.min(34, box.box.width / (list.length + 1));
    return box.x + (list.indexOf(other) - (list.length - 1) / 2) * step;
  };
  const lines = chains.map(chain => {
    const a = chain[0], b = chain.at(-1), points = [[port(a, 'down', chain[1]), a.top + a.box.height], [port(a, 'down', chain[1]), a.bottom]];
    for (const c of chain.slice(1, -1)) points.push([c.x, c.top], [c.x, c.bottom]);
    points.push([port(b, 'up', chain.at(-2)), b.top]);
    const l = chain[1];
    return { points, label: { x: l.x - l.width / 2, y: l.top + (l.bottom - l.top - l.height) / 2, width: l.width, height: l.height } };
  });
  return {
    boxes: new Map([...boxes].map(([id, c]) => [id, { x: c.x - c.box.width / 2, y: c.top, width: c.box.width, height: c.box.height }])),
    lines, crossings: best.n, width: Math.max(...rows.flat().map(c => c.x + c.width / 2)), height: y - gapY,
  };
}
