import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Exam, stepFromRatio, stepOf } from '../../js/core/exam.js';
import { Timeline, MOVE, HOLD } from '../../js/core/timeline.js';
import { toEuler, weightsAt, mixPose, expandPairs } from '../../js/core/pose.js';
import { layoutFlow } from '../../js/core/flow-layout.js';
import { checkSymptom, checkRig, loadContext, loadSymptoms } from '../../scripts/check-symptoms.mjs';

const context = loadContext();
const { rig, animations } = context;
const [lowBack] = loadSymptoms();
const exam = new Exam(lowBack, animations);
/** 答えを順に選んだ道。 */
const go = (...answers) => answers.reduce((path, a) => exam.answerAt(path, path.length, a), []);
const levels = path => Object.fromEntries([...exam.likelihood(path)].filter(([, r]) => r.level !== null).map(([id, r]) => [id, r.label]));

test('すべての症状のデータに、行き止まり・輪・危険なサインの抜け・欠けが無い', () => {
  for (const data of loadSymptoms()) assert.deepEqual(checkSymptom(data, context).problems, []);
  assert.deepEqual(checkRig(context), []);
});

test('検査のスクリプトは、データの間違いを見つける', () => {
  const broken = change => { const d = structuredClone(lowBack); change(d); return checkSymptom(d, context).problems.join('\n'); };
  const node = (d, id) => d.flow.nodes.find(n => n.id === id);
  const item = (d, id) => d.items.find(i => i.id === id);
  assert.match(broken(d => { delete node(d, 'slr').next.neg; }), /行き止まり/);
  assert.match(broken(d => { node(d, 'slr').next.neg = 'nowhere'; }), /行き止まり/);
  assert.match(broken(d => { node(d, 'palpation').next.neg = 'slr'; }), /輪/);
  assert.match(broken(d => { node(d, 'slump').next = { pos: 'neuro', neg: 'neuro', unclear: 'neuro' }; node(d, 'neuro').next = { ...node(d, 'neuro').next, partial: 'summary', none: 'summary' }; }), /たどり着けない/);
  assert.match(broken(d => { node(d, 'emergency').next.no = 'spread'; }), /危険なサインの確認を通らず|たどり着けない/);
  assert.match(broken(d => { node(d, 'emergency').next.yes = 'soon'; }), /受診・紹介に進まない/);
  assert.match(broken(d => { node(d, 'emergency').next.unclear = 'soon'; }), /分からないまま/);
  assert.match(broken(d => { item(d, 'slr').limits = ''; }), /slr: limits が無い/);
  assert.match(broken(d => { item(d, 'slr').sources = ['x']; }), /出典 x が無い/);
  assert.match(broken(d => { item(d, 'slr').positive = '陽性なら椎間板ヘルニアと確定する。'; }), /決めつける言い方/);
  assert.match(broken(d => { item(d, 'slr').answers[0].effects[0].candidate = 'x'; }), /候補 x が無い/);
  assert.match(broken(d => { item(d, 'slr').steps.push('動きの無い手順'); }), /手順 6 の動きが無い/);
  assert.match(broken(d => { d.disclaimer = ''; }), /断りが無い/);
});

test('尤度比から動く幅を決める。境目の値も決まっている', () => {
  for (const [lr, want] of [[10, 2], [5, 2], [4.99, 1], [2, 1], [1.99, 0], [1, 0], [0.51, 0], [0.5, -1], [0.21, -1], [0.2, -2], [0.05, -2]]) assert.equal(stepFromRatio(lr), want, `尤度比 ${lr}`);
  assert.equal(stepOf({ lr: 8, weak: '小さい研究' }), 1);
  assert.equal(stepOf({ lr: 0.1, weak: '小さい研究' }), -1);
  assert.equal(stepOf({ dir: 'up' }), 1);
  assert.equal(stepOf({ dir: 'none' }), 0);
});

test('最初の確認で危険なサインがあれば、検査を進めず受診・紹介になる', () => {
  for (const [path, want] of [[go('yes'), 'refer-now'], [go('unclear'), 'refer-check'], [go('no', 'yes'), 'refer-soon'], [go('no', 'unclear'), 'refer-check'], [go('no', 'no', 'yes'), 'refer-plan']]) {
    assert.equal(exam.walk(path).at, want);
    assert.equal(exam.walk(path).outcome.kind, 'refer');
  }
});

test('途中のどの手順からでも、危険なサインに気づいたら受診・紹介へ進める', () => {
  const path = go('no', 'no', 'no', 'below-knee', 'no', 'pos');
  for (let i = 3; i <= path.length; i++) assert.equal(exam.walk(exam.alertAt(path, i, 'refer-now')).at, 'refer-now');
  assert.equal(exam.walk(go('no', 'no', 'no', 'below-knee', 'no', 'pos', 'worse')).at, 'refer-now', '検査の結果そのものが危険なサインのとき');
});

test('検査 1 つでは「高い」にならず、支える所見が 2 つそろって初めて「高い」になる', () => {
  assert.deepEqual(levels(go('no', 'no', 'no', 'below-knee')), { root: 'やや高い' });
  assert.deepEqual(levels(go('no', 'no', 'no', 'below-knee', 'no', 'pos')), { root: '高い', stenosis: 'やや低い' });
  assert.deepEqual(levels(go('no', 'no', 'no', 'back', 'psis')), { sij: 'やや高い' });
  assert.deepEqual(levels(go('no', 'no', 'no', 'back', 'psis', 'pos')), { sij: '高い' });
});

test('上がる所見と下がる所見が打ち消し合うと「どちらとも言えない」。手がかりが無いのとは区別する', () => {
  const r = exam.likelihood(go('no', 'no', 'no', 'below-knee', 'no', 'neg')).get('root');
  assert.deepEqual([r.label, r.supports.length, r.opposes.length], ['どちらとも言えない', 1, 1]);
  assert.equal(exam.likelihood([]).get('root').label, 'まだ手がかりなし');
});

test('答える順番を変えても、可能性は同じになる', () => {
  const path = go('no', 'no', 'no', 'below-knee', 'no', 'neg', 'pos', 'match');
  const same = r => [...r].map(([id, x]) => [id, x.label, x.score]);
  assert.deepEqual(same(exam.likelihood([...path].reverse())), same(exam.likelihood(path)));
});

test('候補が残らないときは「特定できない」になり、残ったときは支える所見を示す', () => {
  const none = exam.summary(go('no', 'no', 'no', 'back', 'wide', 'same', 'neg', 'neg'));
  assert.equal(none.undetermined, true);
  assert.deepEqual(none.unlikely.map(r => r.candidate.id), ['sij']);
  const some = exam.summary(go('no', 'no', 'no', 'groin', 'pos'));
  assert.equal(some.undetermined, false);
  assert.deepEqual(some.likely.map(r => [r.candidate.id, r.supports.length]), [['hip', 2]]);
});

test('途中の答えを変えると、そこから先の答えだけが消える', () => {
  const path = go('no', 'no', 'no', 'below-knee', 'no', 'pos', 'match');
  const changed = exam.answerAt(path, 3, 'groin');
  assert.deepEqual(changed.map(s => s.answer), ['no', 'no', 'no', 'groin']);
  assert.equal(exam.walk(changed).at, 'hip-rotation');
  assert.equal(path.length, 7, 'もとの列は変えない');
});

test('直前の答えで何が動いたかを返す。動かない答えでも分かる', () => {
  const up = exam.lastChange(go('no', 'no', 'no', 'below-knee', 'no', 'pos'));
  assert.deepEqual(up.changes.map(c => [c.candidate.id, c.from, c.to]), [['root', 'やや高い', '高い']]);
  assert.deepEqual(exam.lastChange(go('no', 'no', 'no', 'back', 'wide', 'same')).changes.map(c => [c.candidate.id, c.move]), [['disc', 0]]);
  assert.equal(exam.lastChange([]), null);
});

test('データを足すだけで、別の症状を増やせる', () => {
  const data = JSON.parse(readFileSync(new URL('../fixtures/shoulder.json', import.meta.url)));
  assert.deepEqual(checkSymptom(data, context).problems, []);
  const other = new Exam(data, animations);
  const path = ['no', 'pos'].reduce((p, a) => other.answerAt(p, p.length, a), []);
  assert.equal(other.walk(path).at, 'summary');
  assert.deepEqual(other.summary(path).likely.map(r => r.candidate.id), ['example']);
});

test('フローチャート: 箱が重ならず、前の手順が必ず上にある', () => {
  const nodes = [...lowBack.flow.nodes.map(n => n.id), 'summary'];
  const edges = lowBack.flow.nodes.flatMap(n => Object.values(n.next).filter(to => nodes.includes(to)).map(to => ({ from: n.id, to })));
  const { boxes, width, height } = layoutFlow(nodes, edges);
  const list = [...boxes.values()];
  assert.equal(list.length, nodes.length);
  for (const { from, to } of edges) assert.ok(boxes.get(from).y < boxes.get(to).y, `${from} → ${to}`);
  for (const [i, a] of list.entries()) {
    assert.ok(a.x >= -0.01 && a.x + a.width <= width + 0.01 && a.y + a.height <= height + 0.01);
    for (const b of list.slice(i + 1)) assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
  }
});

test('動きの再生: 進む・止める・1 コマずつ・最後で止まる', () => {
  const line = new Timeline(animations.slr, rig);
  assert.equal(line.frames.length, 5);
  assert.equal(line.playing, false);
  line.play();
  assert.equal(line.tick(MOVE), false);
  assert.equal(line.tick(HOLD + 0.01), true);
  assert.equal(line.index, 1);
  line.pause();
  line.tick(100);
  assert.equal(line.index, 1, '止めている間は進まない');
  line.go(line.index + 1);
  assert.equal(line.index, 2);
  line.go(99);
  assert.equal(line.index, 4);
  line.play();
  line.tick(MOVE + HOLD + 1);
  assert.equal(line.playing, false, '最後のコマで止まる');
  line.play();
  assert.equal(line.index, 0, '最後まで見たあとに押すと、最初から');
});

test('SLR の 3 コマ目では、右脚だけが膝を伸ばしたまま上がっている', () => {
  const line = new Timeline(animations.slr, rig);
  line.go(2, { settled: true });
  const { pose, to } = line.state();
  assert.equal(to, 'supine');
  assert.ok(pose.hipR.flex >= 45);
  assert.ok(!pose.kneeR?.flex && !pose.hipL?.flex);
});

test('関節の曲がる向き: 股関節は前へ、膝は後ろへ、開く向きは左右で反対', () => {
  assert.ok(toEuler('hipR', { flex: 30 })[0] < 0);
  assert.ok(toEuler('kneeR', { flex: 30 })[0] > 0);
  assert.equal(toEuler('hipL', { abd: 10 })[2], -toEuler('hipR', { abd: 10 })[2]);
  assert.deepEqual(mixPose({ hipR: { flex: 0 } }, { hipR: { flex: 40 } }, 0.5), { hipR: { flex: 20 } });
  const j = expandPairs(rig.joints);
  assert.deepEqual([j.kneeL.parent, j.kneeR.parent, j.hipL.parent], ['hipL', 'hipR', 'pelvis']);
  assert.equal(j.kneeL.at[0], -j.kneeR.at[0]);
});

test('体のどの点も、付いて動く関節の重みの合計が 1 になる', () => {
  for (let x = -0.7; x <= 0.7; x += 0.05) for (let y = -1.7; y <= 1.7; y += 0.05) {
    const sum = Object.values(weightsAt(x, y)).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 0.01, `${x.toFixed(2)}, ${y.toFixed(2)}: ${sum}`);
  }
});
