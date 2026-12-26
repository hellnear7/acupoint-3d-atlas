// フローチャートの配置を決める。上から下へ流れ、線の交わりが少なくなるように同じ段の中を並べ替える。
export function layoutFlow(nodes, edges, { width = 190, height = 64, gapX = 26, gapY = 56 } = {}) {
  const out = new Map(nodes.map(n => [n, []])), into = new Map(nodes.map(n => [n, []]));
  for (const { from, to } of edges) {
    if (!out.get(from).includes(to)) out.get(from).push(to);
    if (!into.get(to).includes(from)) into.get(to).push(from);
  }
  // 段: 始まりからの一番長い道のり。前の手順が必ず上に来る
  const rank = new Map();
  const depth = n => {
    if (!rank.has(n)) rank.set(n, into.get(n).length ? 1 + Math.max(...into.get(n).map(depth)) : 0);
    return rank.get(n);
  };
  nodes.forEach(depth);
  const rows = [];
  for (const n of nodes) (rows[rank.get(n)] ??= []).push(n);
  const pos = new Map();
  const index = () => rows.forEach(r => r.forEach((n, i) => pos.set(n, i - (r.length - 1) / 2)));
  index();
  const mean = (n, near) => { const l = near.get(n); return l.length ? l.reduce((s, m) => s + pos.get(m), 0) / l.length : pos.get(n); };
  for (let pass = 0; pass < 12; pass++) {
    const down = pass % 2 === 0;
    for (const r of down ? rows : [...rows].reverse()) {
      const key = new Map(r.map(n => [n, mean(n, down ? into : out)]));
      r.sort((a, b) => key.get(a) - key.get(b));
      r.forEach((n, i) => pos.set(n, i - (r.length - 1) / 2));
    }
  }
  const columns = Math.max(...rows.map(r => r.length));
  const total = columns * width + (columns - 1) * gapX;
  const boxes = new Map();
  rows.forEach((r, y) => r.forEach(n => boxes.set(n, { x: total / 2 + pos.get(n) * (width + gapX) - width / 2, y: y * (height + gapY), width, height })));
  return { boxes, width: total, height: rows.length * height + (rows.length - 1) * gapY };
}
