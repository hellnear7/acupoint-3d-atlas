import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MIN_TEXT, WIDTH, Walk, inspect, layout, litIn, shownIn, textBoxes, textWidth, wrap } from '../../js/core/figure.js';
import { checkFigures, loadFigures, loadShapes, print, restamp, staleFigures, stampOf } from '../../scripts/check-figures.mjs';
import { loadStudy } from '../../scripts/check-study.mjs';

const study = loadStudy(), figures = loadFigures(study.index), shapes = loadShapes();

test('図のデータに、欠け・はみ出し・重なり・元の要点とのずれが無い', () => {
  assert.deepEqual(checkFigures(study, figures, shapes), []);
});

test('文字は幅に収まるように分け、句読点を行の頭に置かない。英数字のまとまりは切らない', () => {
  const lines = wrap('交感神経が働くと、血管が縮む。', 15 * 6, 15);
  assert.ok(lines.length > 1 && lines.every(l => !/^[、。]/.test(l)));
  assert.equal(lines.join(''), '交感神経が働くと、血管が縮む。');
  assert.deepEqual(wrap('1 行目\n2 行目', 300, 15), ['1 行目', '2 行目']);
  assert.ok(wrap('ホルモンは TSH と ACTH', 15 * 7, 15).some(l => l.includes('TSH')));
  assert.ok(textWidth('あ', 10) > textWidth('a', 10));
});

const boxes = { items: [{ id: 'a', row: 0, text: '上', w: 100 }, { id: 'b', row: 1, text: '下', w: 100 }], links: [{ from: 'a', to: 'b', text: '進む' }, { from: 'b', to: 'a', side: 'right', dash: true }] };
test('箱と矢印: 段が進むほど下へ置き、線は箱の縁から始まり、戻る線は箱の外を回る', () => {
  const { parts, width, height } = layout({ boxes }), [a, b] = ['上', '下'].map(t => parts.find(p => p.text === t)), lines = parts.filter(p => p.t === 'line');
  assert.ok(a.at[1] < b.at[1] && height > b.at[1]);
  assert.equal(width, WIDTH);
  assert.ok(lines[0].pts[0][1] > a.at[1] && lines[0].pts.at(-1)[1] < b.at[1]);
  assert.ok(Math.max(...lines[1].pts.map(p => p[0])) > a.at[0] + 50);
  assert.deepEqual(inspect({ boxes }), []);
});

test('輪: 並べた順に右回りに置く。曲線: 値が大きいほど上、時間が進むほど右', () => {
  const { parts } = layout({ ring: { items: ['一', '二', '三', '四'].map(text => ({ id: text, text, w: 40 })), links: [{ from: '一', to: '二' }] } }), at = t => parts.find(p => p.text === t).at;
  assert.ok(at('一')[1] < at('二')[1] && at('二')[0] > at('一')[0] && at('三')[1] > at('二')[1] && at('四')[0] < at('一')[0]);
  const line = layout({ chart: { box: [50, 40, 200, 100], x: { min: 0, max: 10 }, y: { min: 0, max: 5 }, lines: [{ id: 'v', points: [[0, 0], [10, 5]] }] } }).parts.find(p => p.id === 'v');
  assert.deepEqual(line.pts, [[50, 140], [250, 40]]);
});

test('ものさし: 目盛りの順に置き、幅のあるものは始まりから終わりまで伸ばす', () => {
  const { parts } = layout({ scale: { dir: 'v', box: [60, 30, 200, 100], from: 0, to: 10, lanes: [{ items: [{ id: 'bar', from: 2, to: 6, text: '帯' }, { id: 'dot', at: 9, text: '点' }] }] } });
  const bar = parts.find(p => p.id === 'bar'), dot = parts.find(p => p.id === 'dot');
  assert.deepEqual([bar.at[1], bar.size[1]], [50, 40]);
  assert.equal(dot.at[1], 120);
});

test('状態ごとに、見せる部品と目立たせる部品を決める', () => {
  const [a, b] = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual([shownIn({}, a), shownIn({ in: ['a'] }, a), shownIn({ in: ['a'] }, b)], [true, true, false]);
  assert.deepEqual([litIn({}, a), litIn({ on: ['a'] }, a), litIn({ on: ['a'] }, b)], [false, true, false]);
});

test('点検は、はみ出し・小さい文字・重なり・文字の上を通る線を、見えている状態ごとに見つける', () => {
  const at = (text, x, y, more = {}) => ({ t: 'text', at: [x, y], text, ...more });
  const find = (parts, states) => inspect({ height: 200, parts, states }).join('\n');
  assert.match(find([at('長い名前の文字', 350, 50)]), /図からはみ出す/);
  assert.match(find([at('小さい', 100, 50, { size: 10 })]), /文字が小さい/);
  assert.match(find([at('一つめ', 100, 50), at('二つめ', 110, 52)]), /「一つめ」と「二つめ」が重なる/);
  assert.match(find([at('名前', 100, 50), { t: 'line', pts: [[50, 50], [150, 50]] }]), /線 が「名前」の上を通る/);
  // 白い下地の付いた札は、線の上に置いてよい
  assert.equal(find([{ t: 'tag', at: [100, 50], text: '名前' }, { t: 'line', pts: [[50, 50], [150, 50]] }]), '');
  const states = [{ id: 'a', label: 'あ' }, { id: 'b', label: 'い' }];
  assert.equal(find([at('一つめ', 100, 50, { in: ['a'] }), at('二つめ', 110, 52, { in: ['b'] })], states), '');
  assert.match(find([{ t: 'group', at: [340, 0], parts: [at('名前の長い', 10, 50)] }]), /図からはみ出す/);
  assert.ok(textBoxes(at('字', 100, 50)).length === 1 && MIN_TEXT >= 13);
});

test('点検のスクリプトは、図のデータの間違いを見つける', () => {
  const [id] = Object.keys(figures), first = figures[id].figures[0];
  const broken = change => { const all = structuredClone(figures); change(all[id].figures[0], all[id]); return checkFigures(study, all, shapes).join('\n'); };
  assert.match(broken(f => { f.words = []; }), /言葉での説明が無い/);
  assert.match(broken(f => { f.from = {}; }), /元にした要点・表・用語の番号が正しくない/);
  assert.match(broken(f => { f.stamp = 'x'; }), /変わっている/);
  assert.match(broken(f => { f.unit = 'x'; }), /単元 x が無い/);
  assert.match(broken((f, file) => { file.figures.push(structuredClone(f)); }), /ID が重なっている/);
  assert.match(broken(f => { f.parts = [...(f.parts ?? []), { t: 'line', pts: [[0, 0], [1, 1]], on: ['無い状態'] }]; }), /状態 無い状態 が無い/);
  assert.match(broken(f => { f.parts = [...(f.parts ?? []), { t: 'line', pts: [[0, 0], [1, 1]], fil: 'soft' }]; }), /部品の項目 fil は無い/);
  assert.match(broken(f => { f.boxes = { items: [{ id: 'a', row: 0, text: '箱' }], links: [{ from: 'a', to: 'b' }] }; }), /矢印のつなぎ先 b が無い/);
  assert.match(broken(f => { f.parts = [...(f.parts ?? []), { t: 'use', shape: '無い形', at: [0, 0] }]; }), /形 無い形 が無い/);
  assert.match(broken(f => { f.notes = ['必ず治る。']; }), /言い切る言い方/);
  assert.match(broken(f => { f.overview = '全体'; }), /項目 overview は無い/);
  assert.match(broken(f => { f.key = [{ tone: 'ai', text: '凡例', in: ['無い状態'] }]; }), /凡例「凡例」の色か状態が正しくない/);
  assert.match(broken(f => { f.warns = ['']; }), /空の注意か注/);
  // 元の要点を直すと、印が変わる
  const files = structuredClone(study.files), unit = files[id].units.find(u => u.id === first.unit), { points = [], tables = [], terms = [] } = first.from, before = stampOf(first, files);
  if (points.length) unit.points[points[0] - 1].text += '。'; else if (tables.length) unit.tables[tables[0] - 1].title += '。'; else unit.terms.find(t => t.name === terms[0]).text += '。';
  assert.notEqual(stampOf(first, files), before);
  // ほかの単元を元にした図は、その単元が変わっても気づける
  const other = files[id].units.find(u => u.id !== first.unit), also = { ...first, from: { ...first.from, also: [{ unit: other.id, points: [1] }] } }, was = stampOf(also, files);
  other.points[0].text += '。';
  assert.notEqual(stampOf(also, files), was);
});

test('点検は、順に送る図が「全体」から始まり、順番の外の状態が最後にあることを確かめる', () => {
  const [id, at] = Object.entries(figures).flatMap(([id, f]) => f.figures.map((g, i) => [id, i, g])).find(([, , g]) => g.states?.some(s => s.aside));
  const broken = change => { const all = structuredClone(figures); change(all[id].figures[at]); return checkFigures(study, all, shapes).join('\n'); };
  assert.match(broken(f => { f.states.shift(); }), /「全体」（all）から始め/);
  assert.match(broken(f => { delete f.states[0].dim; }), /「全体」（all）から始め/);
  assert.match(broken(f => { f.states[1].aside = true; }), /順番の外（aside）は/);
  assert.match(broken(f => { f.steps = false; }), /順番の外（aside）は/);
});

test('印は、見直した図だけに付け直す。ほかの図は、元が変わったままなら点検で気づける', () => {
  const all = structuredClone(figures), id = Object.keys(all).find(x => all[x].figures.length > 1), [a, b] = all[id].figures;
  a.stamp = b.stamp = '古い印';
  assert.deepEqual(staleFigures(all, study.files), [a.id, b.id]);
  assert.equal(restamp(all[id], study.files, [a.id]), 1);
  assert.deepEqual(staleFigures(all, study.files), [b.id]);
});

test('図のファイルは、部品 1 つを 1 行で書いてある。印を付け直しても、ほかの行は変わらない', () => {
  for (const s of study.index.subjects.filter(s => s.figures)) {
    const text = readFileSync(new URL(`../../data/study/${s.figures}`, import.meta.url), 'utf8');
    assert.deepEqual(JSON.parse(print(figures[s.id])), figures[s.id]);
    assert.ok(text === `${print(JSON.parse(text))}\n`, `${s.figures}: node scripts/check-figures.mjs --stamp <図の ID> で書き直す`);
  }
});

test('順に送る図は「全体」→ 1 段目 … 最後の段と進み、また「全体」へ戻る', () => {
  const states = [{ id: 'all' }, { id: 'a' }, { id: 'b' }, { id: 'x', aside: true }], walk = new Walk({ steps: true, states }), seen = [walk.state.id];
  for (let i = 0; i < 3; i++) { walk.next(); seen.push(walk.state.id); }
  assert.deepEqual(seen, ['all', 'a', 'b', 'all']);
  walk.go(2);
  assert.equal(walk.ended, true);
  walk.back();
  assert.deepEqual([walk.state.id, walk.ended], ['a', false]);
});

test('順番の外を見たあとは、戻ると元の段、進むと次の段になる', () => {
  const states = [{ id: 'all' }, { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x', aside: true }, { id: 'y', aside: true }], from = (act, ...path) => { const walk = new Walk({ steps: true, states }); path.forEach(i => walk.go(i)); act(walk); return walk.state.id; };
  assert.equal(from(w => w.back(), 2, 4), 'b');
  assert.equal(from(w => w.back(), 2, 4, 5), 'b');
  assert.equal(from(w => w.next(), 2, 4), 'c');
  assert.equal(from(w => w.next(), 3, 4), 'all');
  assert.equal(from(w => w.next(), 0, 4), 'a');
  // 続けて見るときは、途中の段なら続きから、終わっていれば 1 段目から始める
  assert.equal(from(w => w.begin(), 2, 4), 'b');
  assert.equal(from(w => w.begin(), 3), 'a');
  assert.equal(from(w => w.begin(), 0), 'a');
});

test('状態の無い図と、選ぶだけの図でも使える', () => {
  assert.equal(new Walk({}).state, null);
  assert.equal(new Walk({ states: [{ id: 'a' }, { id: 'b' }] }, { at: 1 }).state.id, 'b');
});
