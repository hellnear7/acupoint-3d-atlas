import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Exam, NO_CLUE, stepFromRatio, stepOf } from '../../js/core/exam.js';
import { Timeline, MOVE, HOLD } from '../../js/core/timeline.js';
import { turns, weightsAt, mixPose, addPose, expandPairs } from '../../js/core/pose.js';
import { layoutFlow } from '../../js/core/flow-layout.js';
import { detailLinks } from '../../js/features/exam-map.js';
import { checkSymptom, checkRig, loadContext, loadSymptoms } from '../../scripts/check-symptoms.mjs';

const context = loadContext();
const { rig, animations } = context;
const [lowBack] = loadSymptoms();
const exam = new Exam(lowBack, animations);
/** 答えを順に選んだ道。 */
const go = (...answers) => answers.reduce((path, a) => exam.answerAt(path, path.length, a), []);
/** 危険なサインの確認を、すべて「無い」で通ったあとの道。 */
const after = (...answers) => go('no', 'no', 'no', 'no', ...answers);
const levels = path => Object.fromEntries([...exam.likelihood(path)].filter(([, r]) => r.level !== null).map(([id, r]) => [id, r.label]));

test('すべての症状のデータに、行き止まり・輪・危険なサインの抜け・欠けが無い', () => {
  for (const data of loadSymptoms()) assert.deepEqual(checkSymptom(data, context).problems, []);
  assert.ok(checkSymptom(lowBack, context).fewest >= 3, '検査を 3 つ以上してから「特定できない」になる');
  assert.deepEqual(checkRig(context), []);
});

test('検査のスクリプトは、データの間違いを見つける', () => {
  const broken = change => { const d = structuredClone(lowBack); change(d); return checkSymptom(d, context).problems.join('\n'); };
  const node = (d, id) => d.flow.nodes.find(n => n.id === id);
  const item = (d, id) => d.items.find(i => i.id === id);
  assert.match(broken(d => { delete node(d, 'slr').next.neg; }), /行き止まり/);
  assert.match(broken(d => { node(d, 'slr').next.neg = 'nowhere'; }), /行き止まり/);
  assert.match(broken(d => { node(d, 'neuro').next.none.pop(); }), /どの条件にも合わないと行き止まり/);
  assert.match(broken(d => { node(d, 'neuro').next.none[0].when.answer = 'x'; }), /条件 spread \/ x が無い/);
  assert.match(broken(d => { node(d, 'palpation').next.neg = 'kemp'; }), /輪/);
  assert.match(broken(d => { node(d, 'slump').next.neg = 'neuro'; node(d, 'neuro').next.partial = node(d, 'neuro').next.none = 'place'; }), /piriformis-stretch: たどり着けない/);
  assert.match(broken(d => { node(d, 'emergency').next.no = 'soon'; }), /today: たどり着けない/);
  assert.match(broken(d => { node(d, 'walking').next.yes = 'today'; node(d, 'today').next.no = 'romberg'; node(d, 'emergency').next.no = 'soon'; }), /危険なサインの確認を通らず/);
  assert.match(broken(d => { node(d, 'emergency').next.yes = 'today'; }), /受診・紹介に進まない/);
  assert.match(broken(d => { node(d, 'inflammatory').next.unclear = 'spread'; }), /分からないまま/);
  assert.match(broken(d => { node(d, 'fnst').next.neg = [{ when: { node: 'spread', answer: 'back' }, to: 'place' }, { to: 'place' }]; node(d, 'piriformis-late').next = { pos: 'summary', neg: 'summary', unclear: [{ when: { node: 'spread', answer: 'groin' }, to: 'hip-late' }, { to: 'summary' }] }; }), /hip-late: どの答えを選んでも、たどり着けない/);
  assert.match(broken(d => { delete node(d, 'slr-late').note; }), /短い名前（label）と理由（note）が要る/);
  assert.match(broken(d => { d.flow.overview.links.pop(); }), /おおまかな図: buttock>end の線が無い/);
  assert.match(broken(d => { d.flow.overview.groups[1].nodes = []; }), /おおまかな図: spread が、どの箱にも入っていない/);
  assert.match(broken(d => { item(d, 'slr').limits = ''; }), /slr: limits が無い/);
  assert.match(broken(d => { item(d, 'slr').sources = ['x']; }), /出典 x が無い/);
  assert.match(broken(d => { item(d, 'slr').positive = '陽性なら椎間板ヘルニアと確定する。'; }), /決めつける言い方/);
  assert.match(broken(d => { item(d, 'slr').answers[0].effects[0].candidate = 'x'; }), /候補 x が無い/);
  assert.match(broken(d => { item(d, 'slr').steps.push('動きの無い手順'); }), /手順 6 の動きが無い/);
  assert.match(broken(d => { d.disclaimer = ''; }), /断りが無い/);
  assert.match(broken(d => { delete item(d, 'slr').explain; }), /slr: なぜ分かるかの解説が無い/);
  assert.match(broken(d => { delete item(d, 'slr').explain.next['slr-late'].neg; }), /slr-late: 「陰性」のあと、なぜ次へ進むかの説明が無い/);
  assert.match(broken(d => { item(d, 'slr').explain.negative.limits = ''; }), /言えないことが欠けている/);
});

test('尤度比から動く幅を決める。境目の値も決まっている', () => {
  for (const [lr, want] of [[10, 2], [5, 2], [4.99, 1], [2, 1], [1.99, 0], [1, 0], [0.51, 0], [0.5, -1], [0.21, -1], [0.2, -2], [0.05, -2]]) assert.equal(stepFromRatio(lr), want, `尤度比 ${lr}`);
  assert.equal(stepOf({ lr: 8, weak: '小さい研究' }), 1);
  assert.equal(stepOf({ lr: 0.1, weak: '小さい研究' }), -1);
  assert.equal(stepOf({ dir: 'up' }), 1);
  assert.equal(stepOf({ dir: 'none' }), 0);
});

test('最初の確認で危険なサインがあれば、検査を進めず受診・紹介になる', () => {
  for (const [path, want] of [[go('yes'), 'refer-now'], [go('unclear'), 'refer-check-today'], [go('no', 'yes'), 'refer-today'], [go('no', 'unclear'), 'refer-check-today'], [go('no', 'no', 'yes'), 'refer-soon'], [go('no', 'no', 'unclear'), 'refer-check'], [go('no', 'no', 'no', 'yes'), 'refer-plan'], [go('no', 'no', 'no', 'unclear'), 'refer-check']]) {
    assert.equal(exam.walk(path).at, want);
    assert.equal(exam.walk(path).outcome.kind, 'refer');
  }
});

test('途中のどの手順からでも、まとめからでも、危険なサインに気づいたら受診・紹介へ進める', () => {
  const path = after('below-knee', 'no', 'pos', 'match');
  assert.equal(exam.walk(path).at, 'summary');
  for (let i = 1; i <= path.length; i++) assert.equal(exam.walk(exam.alertAt(path, i, 'refer-now')).at, 'refer-now');
  assert.equal(exam.walk(after('below-knee', 'no', 'pos', 'worse')).at, 'refer-now', '検査の結果そのものが危険なサインのとき');
  assert.equal(exam.walk(after('below-knee', 'stand')).at, 'refer-vessel', '血管の病気が考えられるとき');
});

test('同じ答えでも、それまでの答えによって次の手順が変わる', () => {
  // 鼠径部の痛みから来たら、お尻の検査へは進まない
  assert.equal(exam.walk(after('below-knee', 'no', 'pos', 'none')).at, 'piriformis-stretch');
  assert.equal(exam.walk(after('groin', 'neg', 'pos', 'none')).at, 'place');
  // お尻の痛みなら、腰の検査で決め手が無かったあとに、お尻の奥と股関節を調べる
  const back = ['wide', 'same', 'neg', 'neg'];
  assert.equal(exam.walk(after('back', ...back)).at, 'summary');
  assert.equal(exam.walk(after('buttock', ...back)).at, 'piriformis-late');
  assert.equal(exam.walk(after('buttock', ...back, 'neg')).at, 'hip-late');
  assert.equal(exam.walk(after('buttock', 'wide', 'same', 'neg', 'pos')).at, 'piriformis-late', '触診が陽性でも、お尻の奥まで調べる');
  // 繰り返す動きで脚へ広がったら、神経の根元を確かめる。陰性なら、残りの検査に戻る
  assert.equal(exam.walk(after('back', 'center', 'spread')).at, 'slr-late');
  assert.equal(exam.walk(after('back', 'center', 'spread', 'neg')).at, 'kemp');
  assert.equal(exam.walk(after('below-knee', 'no', 'neg', 'neg', 'neg', 'center', 'spread')).at, 'neuro-late');
  // 仙腸関節の検査が陽性でも、反復運動で真ん中へ寄らないことを確かめてから終わる
  assert.equal(exam.walk(after('back', 'psis', 'pos')).at, 'centralization');
  assert.equal(exam.walk(after('back', 'psis', 'pos', 'same')).at, 'summary');
  assert.equal(exam.walk(after('back', 'psis', 'neg', 'same')).at, 'kemp');
  // 歩くと症状が出る人は、反射を調べないまま終わらない
  assert.equal(exam.walk(after('below-knee', 'yes', 'neg', 'neg', 'neg')).at, 'neuro');
  assert.equal(exam.walk(after('below-knee', 'no', 'neg', 'neg')).at, 'piriformis-stretch');
  // これから通れる道の一覧は、もう答えた条件で絞られる。まだ答えていなければ両方残る
  const to = path => exam.routes('palpation', path).filter(r => r.answer === 'neg').map(r => r.to);
  assert.deepEqual([to([]), to(after('buttock')), to(after('back'))], [['piriformis-late', 'summary'], ['piriformis-late'], ['summary']]);
});

test('検査 1 つでは「高い」にならず、支える所見が 2 つそろって初めて「高い」になる', () => {
  assert.deepEqual(levels(after('below-knee')), { root: 'やや高い' });
  assert.deepEqual(levels(after('below-knee', 'no', 'pos')), { root: '高い', stenosis: 'やや低い' });
  assert.deepEqual(levels(after('back', 'psis')), { sij: 'やや高い' });
  assert.deepEqual(levels(after('back', 'psis', 'pos')), { sij: '高い' });
});

test('上がる所見と下がる所見が打ち消し合うと「どちらとも言えない」。手がかりが無いのとは区別する', () => {
  const r = exam.likelihood(after('below-knee', 'no', 'neg')).get('root');
  assert.deepEqual([r.label, r.supports.length, r.opposes.length], ['どちらとも言えない', 1, 1]);
  assert.equal(exam.likelihood([]).get('root').label, NO_CLUE);
});

test('答える順番を変えても、可能性は同じになる', () => {
  const path = after('below-knee', 'no', 'neg', 'pos', 'match');
  const same = r => [...r].map(([id, x]) => [id, x.label, x.score]);
  assert.deepEqual(same(exam.likelihood([...path].reverse())), same(exam.likelihood(path)));
});

test('候補が残らないときは「特定できない」になり、残ったときは支える所見を示す', () => {
  const none = exam.summary(after('back', 'wide', 'same', 'neg', 'neg'));
  assert.equal(none.undetermined, true);
  assert.deepEqual(none.likely, []);
  const some = exam.summary(after('groin', 'pos'));
  assert.equal(some.undetermined, false);
  assert.deepEqual(some.likely.map(r => [r.candidate.id, r.supports.length]), [['hip', 2]]);
});

test('問診の答えだけで上がった候補は、検査の支えがある候補と分ける', () => {
  // 骨の出っ張りが痛むので仙腸関節が上がるが、検査では何も出なかった
  const s = exam.summary(after('back', 'psis', 'unclear', 'unclear', 'unclear', 'unclear'));
  assert.equal(s.undetermined, true);
  assert.deepEqual(s.hints.map(r => [r.candidate.id, r.level]), [['sij', 1]]);
  const tested = exam.summary(after('back', 'psis', 'pos'));
  assert.deepEqual([tested.likely.map(r => r.candidate.id), tested.hints], [['sij'], []]);
});

test('途中の答えを変えると、そこから先の答えだけが消える', () => {
  const path = after('below-knee', 'no', 'pos', 'match');
  const changed = exam.answerAt(path, 4, 'groin');
  assert.deepEqual(changed.map(s => s.answer), ['no', 'no', 'no', 'no', 'groin']);
  assert.equal(exam.walk(changed).at, 'hip-rotation');
  assert.equal(path.length, 8, 'もとの列は変えない');
});

test('直前の答えで何が動いたかを返す。動かない答えでも分かる', () => {
  const up = exam.lastChange(after('below-knee', 'no', 'pos'));
  assert.deepEqual(up.changes.map(c => [c.candidate.id, c.from, c.to]), [['root', 'やや高い', '高い']]);
  assert.deepEqual(exam.lastChange(after('back', 'wide', 'same')).changes.map(c => [c.candidate.id, c.move]), [['disc', 0]]);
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

/** 詳しい図と、おおまかな図。画面と同じ点と線を、箱と言葉の大きさだけ決め打ちにして渡す。 */
const charts = {
  詳しい図: () => { const lines = detailLinks(exam).filter(l => !l.row); return [[...exam.nodes.keys(), 'summary'], lines]; },
  おおまかな図: () => [lowBack.flow.overview.groups.map(g => g.id), lowBack.flow.overview.links],
};
for (const [name, make] of Object.entries(charts)) {
  test(`フローチャート（${name}）: 箱・言葉が重ならず、線が箱や言葉の上を通らず、前の手順が必ず上にある`, () => {
    const [ids, edges] = make();
    // 大きさがそろっていないときも確かめる
    const nodes = ids.map((id, i) => ({ id, width: 130 + (i % 4) * 30, height: 36 + (i % 3) * 22 }));
    const { boxes, lines, width, height } = layoutFlow(nodes, edges.map((l, i) => ({ from: l.from, to: l.to, label: { width: 40 + (i % 5) * 20, height: 18 + (i % 2) * 16 } })));
    const areas = [...boxes].map(([id, b]) => ({ id, ...b })).concat(lines.map((l, i) => ({ id: `線 ${edges[i].from}→${edges[i].to}`, line: i, ...l.label })));
    for (const { from, to } of edges) assert.ok(boxes.get(from).y + boxes.get(from).height < boxes.get(to).y, `${from} → ${to}`);
    for (const [i, a] of areas.entries()) {
      assert.ok(a.x >= -0.01 && a.y >= -0.01 && a.x + a.width <= width + 0.01 && a.y + a.height <= height + 0.01, `${a.id} が図の外に出ている`);
      for (const b of areas.slice(i + 1)) assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.id} と ${b.id} が重なっている`);
    }
    for (const [i, { points }] of lines.entries()) for (const [k, [x, y]] of points.slice(1).entries()) for (let t = 0; t <= 1; t += 0.1) {
      const [px, py] = points[k], at = { x: px + (x - px) * t, y: py + (y - py) * t };
      const hit = areas.find(a => a.line !== i && ![edges[i].from, edges[i].to].includes(a.id) && at.x > a.x && at.x < a.x + a.width && at.y > a.y && at.y < a.y + a.height);
      assert.ok(!hit, `${edges[i].from} → ${edges[i].to} の線が ${hit?.id} の上を通る`);
      assert.ok(at.x >= 0 && at.x <= width, '線が図の外に出ている');
    }
    // 同じ高さをまっすぐ下りる線どうしは、離れている
    const lanes = lines.flatMap(({ points }) => points.slice(1).flatMap(([x, y], k) => (Math.abs(points[k][0] - x) < 0.5 && y - points[k][1] > 1 ? [{ x, from: points[k][1], to: y }] : [])));
    for (const [i, a] of lanes.entries()) for (const b of lanes.slice(i + 1)) if (a.from < b.to - 1 && b.from < a.to - 1) assert.ok(Math.abs(a.x - b.x) > 8, `x=${a.x.toFixed()} と x=${b.x.toFixed()} の線が近すぎる`);
  });
}

test('フローチャートの言葉: 受診とまとめへの道は箱の中の行にし、条件とまとめ方が分かる', () => {
  const of = id => detailLinks(exam).filter(l => l.from === id).map(l => `${l.row ? '行' : '線'} ${l.text}${l.note} → ${l.to}`);
  assert.deepEqual(of('emergency'), ['行 ある → refer-now', '行 分からない → refer-check-today', '線 ない → today']);
  assert.deepEqual(of('kemp'), ['線 どの結果でも → palpation']);
  assert.deepEqual(of('place'), ['線 骨の出っ張り → sij-cluster', '線 それ以外 → centralization']);
  assert.deepEqual(of('palpation'), ['線 どの結果でも（お尻のとき） → piriformis-late', '行 どの結果でも（ほかのとき） → summary']);
  assert.deepEqual(of('hip-late'), ['線 どの結果でも → summary']);
  assert.ok(of('slump').some(x => /（歩くと症状が出るとき） → neuro$/.test(x)), of('slump').join(' / '));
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

test('止めるとその形のまま動かない。繰り返す動きは、何度か往復して終わる', () => {
  const line = new Timeline(animations.neuro, rig), knee = () => line.state().pose.kneeR.flex;
  line.play();
  line.tick(MOVE / 2);
  line.pause();
  assert.equal(line.moving, false);
  const held = knee();
  line.tick(5);
  assert.equal(knee(), held);
  line.go(0);
  assert.equal(line.moving, true, 'コマを選ぶと、そのコマの動きを見せる');
  line.tick(MOVE);
  const rest = knee();
  line.tick(HOLD / 4);
  assert.ok(Math.abs(knee() - rest) > 15, '膝の下をたたくと、すねが前へ出る');
  line.tick(HOLD);
  assert.ok(Math.abs(knee() - rest) < 0.01, 'もとの形で終わる');
  assert.equal(line.moving, false);
});

test('片脚のかかと上げでは体ごと上がり、親指の力の検査では親指だけが動く', () => {
  const line = new Timeline(animations.neuro, rig);
  const furthest = i => { line.go(i); line.tick(MOVE); const from = line.state().pose; line.tick(HOLD / 4); return [from, line.state().pose]; };
  const [down, up] = furthest(3);
  assert.ok(!down.body?.lift && up.body.lift > 0.08 && up.ankleR.flex < -20);
  const [, toe] = furthest(2);
  assert.ok(toe.toeR.flex > 15 && !toe.ankleR?.flex);
  assert.ok(weightsAt(0.148, -1.66, 0.2).toeL > 0.9, '左の親指');
  assert.ok(!weightsAt(0.22, -1.66, 0.2).toeL, '小指の側は動かない');
  assert.deepEqual(addPose({ hipR: { flex: 10 } }, { hipR: { flex: 20 }, kneeR: { flex: 4 } }, 0.5), { hipR: { flex: 20 }, kneeR: { flex: 2 } });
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
  const angle = (joint, pose, axis) => turns(joint, pose).filter(([a]) => a === axis).reduce((s, [, v]) => s + v, 0);
  assert.ok(angle('hipR', { flex: 30 }, 'x') < 0);
  assert.ok(angle('kneeR', { flex: 30 }, 'x') > 0);
  assert.equal(angle('hipL', { abd: 10 }, 'z'), -angle('hipR', { abd: 10 }, 'z'));
  // 腕は、骨の軸のひねり（最後に書いた回転）が先に効く
  assert.deepEqual(turns('shoulderL', { abd: 90, rot: -90 }).map(([a]) => a), ['y', 'x', 'z', 'y']);
  assert.ok(turns('shoulderL', { rot: 30 }).at(-1)[1] < 0);
  // 横へ上げた腕を前へ寄せる・手のひらを下へ向ける・手首を小指の側へ曲げる向き。左右で反対になる
  for (const [joint, pose, axis, left] of [['shoulder', { front: 30 }, 'y', -1], ['elbow', { rot: 90 }, 'y', -1], ['wrist', { dev: 20 }, 'z', -1], ['knee', { abd: 5 }, 'z', 1], ['knee', { rot: 20 }, 'y', -1]]) {
    assert.equal(Math.sign(angle(`${joint}L`, pose, axis)), left, joint);
    assert.equal(Math.sign(angle(`${joint}R`, pose, axis)), -left, joint);
  }
  assert.deepEqual(mixPose({ hipR: { flex: 0 } }, { hipR: { flex: 40 } }, 0.5), { hipR: { flex: 20 } });
  assert.deepEqual(mixPose({ kneeR: { slide: 0 } }, { kneeR: { slide: 0.04 } }, 0.5), { kneeR: { slide: 0.02 } });
  const j = expandPairs(rig.joints);
  assert.deepEqual([j.kneeL.parent, j.kneeR.parent, j.hipL.parent], ['hipL', 'hipR', 'pelvis']);
  assert.equal(j.kneeL.at[0], -j.kneeR.at[0]);
});

test('体のどの点も、付いて動く関節の重みの合計が 1 になる', () => {
  for (let x = -0.7; x <= 0.7; x += 0.05) for (let y = -1.7; y <= 1.7; y += 0.05) for (const z of [0, 0.17, 0.22]) {
    const sum = Object.values(weightsAt(x, y, z)).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 0.01, `${x.toFixed(2)}, ${y.toFixed(2)}: ${sum}`);
  }
});

test('垂らした腕と胴の境目を、皮膚のすき間で分ける', () => {
  const arm = x => Object.entries(weightsAt(x, -0.3)).filter(([j]) => /^(shoulder|elbow|wrist)/.test(j)).reduce((n, [, w]) => n + w, 0);
  assert.equal(arm(0.4), 0);
  assert.equal(arm(0.44), 1);
});

test('動きのデータに書いた関節の角度は、どれも体を動かす', () => {
  for (const [id, a] of Object.entries(animations)) for (const f of a.frames) for (const [joint, angles] of Object.entries({ ...f.pose, ...f.swing })) for (const [k, v] of Object.entries(angles)) {
    if (!v || k === 'slide' || k === 'lift') continue;
    assert.ok(turns(joint, { [k]: v }).some(([, r]) => Math.abs(r) > 1e-6), `${id}: ${joint} の ${k} は使われていない`);
  }
});
