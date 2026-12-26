// 症状から調べる: 問診と検査を順に進め、原因の候補の可能性が動くのを見る練習。
// 答えはこの変数の中だけに置く。保存も、URL への記録もしない。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { Exam, stepFromRatio } from '../core/exam.js';
import { createExamMap } from './exam-map.js';
import { createPlayer } from './exam-player.js';
import { createTestList } from './exam-tests.js';
import { createBackground } from './exam-background.js';
import { articleParts, markStep } from './article.js';

const TYPE = { check: '危険なサインの確認', question: '問診', test: '検査' };
const BODY_LAYERS = ['skin', 'bone', 'nerve'];
const MOVES = { 2: '2 段階上がる', 1: '1 段階上がる', 0: '動かない', [-1]: '1 段階下がる', [-2]: '2 段階下がる' };

export function createExam(ctx) {
  const { data, labels, ui, go, loadSymptom, loadExam, stage } = ctx;
  const display = makeDisplay([]);
  // 検査だけで使うもの。この入口を初めて開いたときに読む
  let rig = null, animations = null, symptoms = null, body = null, player = null, tests = null, background = null;
  let active = false, symptom = null, exam = null, map = null, shown = null;
  let path = [], view = 0, tab = 'step', confirming = null, alerting = false, restarting = false, entering = false, current = null, message = null, before = null, shownAt = 0, turn = 0;

  /** 検査で使うファイルを読む。読めなければ false。 */
  async function setup() {
    if (player) return true;
    replace(ui.panel, h('div', { class: 'panel-body exam' }, h('p', { role: 'status' }, '検査のデータを読み込んでいます')));
    const files = await loadExam();
    if (!files) return false;
    if (player) return true;
    ({ rig, animations, symptoms, body } = files);
    player = createPlayer({ stage, labels, body, rig, bar: ui.player, onFrame: i => (side?.mark ? side.mark(i) : markStep(ui.panel, i)) });
    tests = createTestList({ ...ctx, rig, animations, symptoms, body, player });
    background = createBackground({ ...ctx, rig, animations, symptoms, body, player });
    return true;
  }
  function renderFailure(retry) {
    ui.flow.hidden = true;
    replace(ui.panel, h('div', { class: 'panel-head' }, h('h1', {}, '症状から調べる')), h('div', { class: 'panel-body exam' },
      h('p', { class: 'note warn', role: 'alert', id: 'exam-failed' }, '検査のデータを読み込めなかった。通信の状態を確かめて、もう一度読み込む。ツボ・骨と筋肉・クイズは、このまま使える。'),
      h('button', { type: 'button', class: 'btn primary', id: 'btn-exam-reload', onclick: retry }, icon('reset'), 'もう一度読み込む')));
  }
  const { text, name, list, sec, unsure, sources: sourceList, steps: stepList, explain: renderExplain } = articleParts({ kana: data.kana, source: id => exam.sources.get(id) });

  // ---------- 症状を選ぶ ----------
  function renderChooser() {
    ui.flow.hidden = true;
    current = null;
    shown = null;
    stageSize(false);
    player.rest();
    body.highlight([]);
    const resume = s => exam && s.id === symptom && path.length > 0;
    replace(ui.panel, h('div', { class: 'panel-head' }, h('h1', {}, '検査')),
      h('div', { class: 'panel-body exam' },
        h('p', { class: 'note warn' }, '学習用で、診断の代わりにはならない。'),
        h('h2', {}, '症状から調べる'),
        h('ul', {}, symptoms.map(s => h('li', {}, h('a', { class: 'btn primary entry symptom', href: `#/exam/${s.id}` }, h('span', {}, s.name, resume(s) && `（続きから: ${path.length} 個まで答えた）`), icon('next'))))),
        h('p', { class: 'muted' }, '患者を想定して答えを選び、原因の候補を絞っていく。別の答えも試して、道の違いを見比べる。'),
        symptoms.filter(s => s.background).length > 0 && [h('h2', {}, '背景の要因を調べる'), h('ul', {}, symptoms.filter(s => s.background).map(s => h('li', {}, h('a', { class: 'btn entry', href: `#/exam/${s.id}/background`, dataset: { background: s.id }, onclick: () => { ctx.shared.backgroundBack = null; } }, h('span', {}, `「${s.name}」に関わるもの`), icon('next'))))), h('p', { class: 'muted' }, '姿勢・脚の硬さ・離れた筋肉・お腹・生活などが、どこまで関わると言えるかと、調べ方を見る。')],
        h('h2', {}, '検査を 1 つずつ覚える'),
        h('a', { class: 'btn entry', id: 'btn-tests', href: '#/exam/tests' }, h('span', {}, '部位から検査を選ぶ'), icon('next')),
        h('p', { class: 'muted' }, '首・肩・腰・膝などの検査の、手順と動き、なぜ分かるかを見る。')));
  }

  // ---------- 進む・戻る ----------
  // 履歴に積むのは手順の番号だけ。trail は積んだ番号の並びで、depth はそのうち今いる所。
  // 画面の「戻る」は、1 つ前の履歴が 1 つ前の手順ならブラウザの「戻る」と同じにする。混ぜて使っても、行ったり来たりにならない。
  // 選ぶ画面から入り直すと並びは別のものになるので、run で見分ける。知らない並びなら、履歴には頼らない。
  let trail = [], depth = 0, run = 0, waiting = false;
  const entry = () => ({ exam: symptom, step: view, depth, run });
  /** 履歴の 1 つに入ったとき、今いる所をそれに合わせる。 */
  function adopt(past) {
    if (past.run !== run) trail = [];
    ({ depth, run } = past);
  }

  /** 見る手順を変える。 */
  function open(index, { push = true, step = false } = {}) {
    if (step) tab = 'step';
    restarting = false;
    // 途中で気づいた受診から戻るときは、そのときの答えの列に戻す
    if (path.at(-1)?.alert && index < path.length) { path = before; message = exam.lastChange(path); }
    view = Math.max(0, Math.min(path.length, index));
    confirming = null;
    alerting = false;
    if (push) { depth += 1; trail.length = depth; trail[depth] = view; history.pushState(entry(), ''); }
    render();
  }
  function back() {
    if (waiting) return;
    if (depth > 0 && trail[depth - 1] === view - 1) { waiting = true; history.back(); } else open(view - 1);
  }
  /** 2 回続けて押したとき、次の手順の同じ場所にある答えまで選ばないようにする。 */
  const twice = e => {
    const touch = e.pointerType ? e.pointerType === 'touch' : e.detail > 0 && matchMedia('(pointer: coarse)').matches;
    return e.detail > 1 || (touch && performance.now() - shownAt < 350);
  };
  function choose(answer) {
    const same = path[view]?.answer === answer;
    if (same) return open(view + 1);
    if (path.length > view + 1 && confirming !== answer) { confirming = answer; renderStep(); return document.getElementById('confirm-change').scrollIntoView({ block: 'nearest' }); }
    path = exam.answerAt(path, view, answer);
    message = exam.lastChange(path);
    open(path.length);
  }
  function alertTo(outcome) { before = path; path = exam.alertAt(path, view, outcome); message = null; open(path.length); }
  /** 答えが 2 つ以上あるときは、消してよいかを確かめる。「最初から」を続けて押しても消えないように、消すのは枠の中のボタンだけにする。 */
  function askRestart() {
    if (path.length < 2) return restart();
    restarting = true;
    tab = 'step';
    renderStep();
    ui.panel.scrollTop = 0;
  }
  function restart() {
    background.clear();
    path = [];
    message = null;
    tab = 'step';
    if (depth > 0 && !waiting) { waiting = true; history.go(-depth); } else open(0, { push: false });
  }

  // ---------- 画面 ----------
  /** スマホで、動きの無い手順では 3D を低くし、一覧と答えを広く見せる。 */
  const stageSize = small => { if (small) ui.app.dataset.stage = 'small'; else delete ui.app.dataset.stage; };
  function render() {
    current = view < path.length ? path[view].node : exam.walk(path).at;
    renderStep();
    map.render(path, view);
    renderLikelihood(ui.likelihood);
    stageSize(!exam.item(current)?.animation && !(exam.outcomes.get(current)?.kind === 'summary' && !exam.summary(path).undetermined));
    show3d();
    ui.panel.scrollTop = 0;
    shownAt = performance.now();
  }
  function renderStep() {
    const item = exam.item(current), outcome = exam.outcomes.get(current);
    const tabs = h('div', { class: 'segment wide exam-tabs', role: 'tablist' }, [['step', '手順'], ['likelihood', '可能性'], ['map', '全体の流れ']].map(([id, l]) =>
      h('button', { type: 'button', role: 'tab', dataset: { exam: id }, 'aria-selected': String(tab === id), onclick: () => { tab = id; renderStep(); map.render(path, view); } }, l)));
    const head = h('div', { class: 'panel-head' },
      h('div', { class: 'row between' }, h('h1', {}, exam.data.name), h('span', { class: 'row', style: { gap: '2px' } },
        h('button', { type: 'button', class: 'btn quiet', id: 'btn-exam-back', disabled: view === 0, onclick: back }, icon('back'), '戻る'),
        h('button', { type: 'button', class: 'btn quiet', id: 'btn-exam-restart', disabled: path.length === 0, onclick: askRestart }, icon('reset'), '最初から'))), tabs);
    const main = tab === 'step' ? (outcome ? renderOutcome(outcome) : renderItem(item)) : tab === 'likelihood' ? h('div', {}) : h('div', { class: 'map-slot' });
    const later = view < path.length;
    const notices = [
      restarting && h('div', { class: 'note warn', role: 'alert', id: 'confirm-restart' }, h('p', {}, `${path.length} 個の答えがすべて消える。`), h('div', { class: 'row', style: { 'margin-top': '8px' } }, h('button', { type: 'button', class: 'btn primary', id: 'btn-restart-yes', onclick: restart }, '最初からにする'), h('button', { type: 'button', class: 'btn', onclick: () => { restarting = false; renderStep(); } }, 'やめる'))),
      later && h('div', { class: 'note row between', id: 'looking-back' }, h('span', {}, `手順 ${view + 1} を見返し中。可能性もこの時点のもの`), h('button', { type: 'button', class: 'btn', id: 'btn-latest', onclick: () => open(path.length) }, 'いまの手順へ戻る')),
    ];
    replace(ui.panel, head, h('div', { class: `panel-body exam${tab === 'map' ? ' with-map' : ''}`, dataset: { node: current } }, tab !== 'map' && notices, main));
    watchAnswers();
    if (tab === 'likelihood') renderLikelihood(main);
    // スマホでは、フローチャートを一覧の場所に出す
    ui.flow.hidden = false;
    // 同じ場所に入れ直すと、図の見ている位置が最初に戻るので、変わるときだけ移す
    const slot = tab === 'map' ? main : ui.flowMap;
    if (map.el.parentElement !== slot) slot.append(map.el);
  }

  function renderItem(item) {
    const answered = path[view]?.answer;
    return [
      view === path.length && message && renderChange(message),
      view === 0 && path.length === 0 && h('div', { class: 'note', id: 'exam-intro' }, h('p', {}, h('b', {}, '学習用で、診断の代わりにはならない。')), h('details', {}, h('summary', {}, '使い方と注意'), h('p', {}, exam.data.intro), h('p', {}, exam.data.disclaimer))),
      exam.node(current).note && h('p', { class: 'note', id: 'node-note' }, exam.node(current).note),
      h('div', { class: 'step-head' }, h('span', { class: `tag ${item.type === 'check' ? 'warn' : item.type === 'test' ? 'info' : ''}` }, item.badge ?? TYPE[item.type]), h('h2', { dataset: { field: 'title' } }, name(item)), item.aka && h('p', { class: 'en' }, item.aka)),
      item.ask && h('p', { class: 'ask' }, item.ask),
      item.list && list(item.list),
      item.purpose && sec('目的', h('p', { dataset: { field: 'purpose' } }, text(item.purpose))),
      item.type === 'test' && renderExplain(item),
      item.steps && sec('手順', stepList(item.steps, i => player.goTo(exam.animation(item).frames.findIndex(f => f.step === i)))),
      item.targets && sec('調べている所', h('p', { dataset: { field: 'targets' } }, item.targets.map((id, i) => [i > 0 && '・', name(rig.targets[id])]))),
      item.positive && sec('陽性の見方', h('p', { dataset: { field: 'positive' } }, text(item.positive))),
      item.cautions && sec('注意すること', h('div', { dataset: { field: 'cautions' } }, list(item.cautions))),
      renderAnswers(item, answered),
      item.type === 'test' && h('button', { type: 'button', class: 'btn primary', id: 'btn-to-answers', onclick: () => document.getElementById('answers').scrollIntoView({ block: 'start' }) }, '結果の欄へ', icon('next')),
      item.falsePositive && h('details', {}, h('summary', {}, h('b', {}, '間違えやすいもの')), h('p', { dataset: { field: 'falsePositive' } }, text(item.falsePositive))),
      item.type !== 'test' && renderExplain(item, { test: false }),
      renderEvidence(item),
    ];
  }
  function renderAnswers(item, answered) {
    const later = path.length - view - 1;
    return h('section', { class: 'answers', id: 'answers', 'aria-label': '結果を選ぶ' }, h('h3', {}, item.type === 'test' ? '結果を選ぶ' : '答えを選ぶ'),
      item.answers.map(a => h('button', { type: 'button', class: `option${a.id === answered ? ' chosen' : ''}`, dataset: { answer: a.id }, onclick: e => { if (!twice(e)) choose(a.id); } }, h('span', {}, a.label), a.id === answered && h('span', { class: 'mark' }, '選んだ答え'))),
      confirming && h('div', { class: 'note warn', role: 'alert', id: 'confirm-change' }, h('p', {}, `「${exam.answer(current, confirming).label}」に変えると、この先の ${later} 個の答えが消える。`),
        h('div', { class: 'row', style: { 'margin-top': '8px' } }, h('button', { type: 'button', class: 'btn primary', id: 'btn-change', onclick: () => choose(confirming) }, '変える'), h('button', { type: 'button', class: 'btn', onclick: () => { confirming = null; renderStep(); } }, 'やめる'))),
      renderAlert());
  }
  /** 一度「無い」と答えたサインに、あとから気づいたときの出口。 */
  function renderAlert() {
    const passed = exam.data.alerts.filter(a => path.slice(0, view).some(s => exam.node(s.node)?.item === a.item));
    if (!passed.length) return null;
    if (!alerting) return h('button', { type: 'button', class: 'btn alert', id: 'btn-alert', onclick: () => { alerting = true; renderStep(); document.getElementById('alert-choices').scrollIntoView({ block: 'nearest' }); } }, '途中で危険なサインに気づいた');
    // 見出しを先に全部見せ、開いた 1 つだけ中身を出す。全部開くと、2 つ目から下が欄の外に隠れる
    return h('div', { class: 'alert-choices', id: 'alert-choices' },
      h('div', { class: 'row between' }, h('b', {}, 'どれに当てはまるか'), h('button', { type: 'button', class: 'btn quiet', onclick: () => { alerting = false; renderStep(); } }, '閉じる')),
      passed.map(a => { const item = exam.items.get(a.item), o = exam.outcomes.get(a.outcome); return h('details', { class: `note outcome ${o.urgency}`, name: 'alert', open: passed.length === 1 }, h('summary', {}, h('b', {}, item.name)), list(item.list), h('button', { type: 'button', class: 'btn', dataset: { alert: a.outcome }, onclick: () => alertTo(a.outcome) }, `この中にある → ${o.name}`)); }));
  }

  /** 動くはずの答えなのに、段階が変わらなかったとき。 */
  function stay({ to, move }) {
    if (to === (move > 0 ? '高い' : '低い')) return `${to}のまま（これより${move > 0 ? '上' : '下'}は無い）`;
    if (to === '高い' || to === '低い') return `${to}のまま。${move > 0 ? '支える' : '反する'}所見が 1 つ加わった`;
    return `${to}のまま。「${move > 0 ? '高い' : '低い'}」になるには、${move > 0 ? '支える' : '反する'}所見がもう 1 つ要る`;
  }
  /** 直前の答えで、可能性がどう動いたか。 */
  function renderChange({ item, answer, changes }) {
    const last = path.at(-1), why = item.explain?.next[last.node]?.[last.answer];
    const line = c => h('li', {}, h('b', {}, name(c.candidate)), ': ', c.move === 0 ? [`動かない（${c.to}）`, c.effect.why && h('span', { class: 'why' }, c.effect.why)] : c.from === c.to ? stay(c) : [c.from, ' → ', h('b', {}, c.to)]);
    return h('div', { class: 'note change', id: 'last-change', role: 'status' }, h('p', {}, h('b', {}, text(item.name)), `「${answer.label}」`),
      changes.length ? h('ul', {}, changes.map(line)) : h('p', {}, answer.note ?? (item.type === 'check' ? '次へ進む。無いことは、病気を否定する決め手にはならない。' : 'この結果だけでは、可能性は変わらない。')),
      why && h('p', { class: 'next-why' }, h('b', {}, 'なぜ次へ進むか: '), text(why)));
  }

  function renderEvidence(item) {
    const effects = item.answers.flatMap(a => a.effects.map(e => ({ a, e })));
    const reason = e => (e.lr !== undefined ? [`尤度比 ${e.lr}`, e.weak ? `（${e.weak}のため、1 段階まで）` : '', ` → ${MOVES[Math.sign(stepFromRatio(e.lr)) * (e.weak ? 1 : Math.abs(stepFromRatio(e.lr)))]}`, e.note && h('span', { class: 'muted' }, ` ${e.note}`)] : [e.dir !== 'none' && h('b', {}, '精度の数値: 未確認。 '), e.why]);
    return h('details', { id: 'evidence' }, h('summary', {}, h('b', {}, '確かさと出典')),
      item.limits && h('p', { dataset: { field: 'limits' } }, item.limits),
      effects.length > 0 && [h('p', { class: 'muted' }, '尤度比は、その結果で可能性がどれだけ動くかの数値。1 から離れるほど大きく動く。'), h('ul', { class: 'dots' }, effects.map(({ a, e }) => h('li', {}, `「${a.label}」 `, name(exam.candidates.get(e.candidate)), ': ', reason(e))))],
      unsure(item.unverified),
      h('div', { dataset: { field: 'sources' } }, sourceList(item.sources)));
  }

  function meter(r) {
    if (r.level === null) return h('span', { class: 'meter none' }, '手がかりなし');
    return h('span', { class: 'meter', dataset: { level: r.level } }, h('span', { class: 'bars', 'aria-hidden': 'true' }, [-2, -1, 0, 1, 2].map(i => h('i', { class: i === r.level ? 'on' : '' }))), r.label);
  }
  function renderLikelihood(el) {
    const now = exam.likelihood(path.slice(0, view === path.length ? path.length : view + 1));
    replace(el, h('h2', { class: 'side-title' }, '原因の候補の可能性'),
      h('ul', { class: 'candidates' }, [...now].map(([id, r]) => { const c = exam.candidates.get(id); return h('li', { dataset: { candidate: id, level: r.level ?? 'none' } }, h('span', { class: 'who', title: c.name }, ruby(c.short, c.shortKana)), meter(r), r.level !== null && h('span', { class: 'muted' }, r.supports.length + r.opposes.length > 0 ? `支える所見 ${r.supports.length}・反する所見 ${r.opposes.length}` : '調べたが、動かす所見は無い')); })),
      h('p', { class: 'muted' }, '「高い」「低い」になるのは、同じ向きの所見が 2 つ以上あるときだけ。どれも原因を決めるものではない。'));
  }

  // ---------- 終わり ----------
  const tags = list => h('div', { class: 'chips' }, list.map(({ candidate: c }) => h('span', { class: 'tag', title: c.name }, ruby(c.short, c.shortKana))));
  /** 施術への道。受診・紹介になったときは出さない。 */
  const careLink = (cause, label) => exam.data.care && h('a', { class: 'btn', dataset: { care: cause }, href: `#/care/${exam.data.care.id}/${cause}`, onclick: () => { ctx.shared.summary = location.hash; } }, label, icon('next'));
  function renderOutcome(o) {
    const again = h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: back }, icon('back'), '1 つ前に戻って、別の答えを試す'), h('button', { type: 'button', class: 'btn', onclick: askRestart }, icon('reset'), '最初から'));
    const last = path.at(-1);
    if (o.kind === 'refer') return [
      h('div', { class: `note outcome ${o.urgency}`, id: 'outcome', dataset: { outcome: o.id } }, h('h2', {}, o.title), h('p', {}, o.text)),
      h('p', { class: 'muted' }, last.alert ? `「${exam.item(last.node)?.name ?? exam.label(last.node)}」で気づいた危険なサインによる。` : `「${exam.item(last.node).name}」で「${exam.answer(last.node, last.answer).label}」を選んだため。`),
      sec('すること', list(o.do)), unsure(o.unverified), h('p', { class: 'note warn' }, '学習用で、診断の代わりにはならない。本当に困っている人がいるときは、このアプリで判断せず、医療機関に相談する。'),
      o.sources.length > 0 && h('details', {}, h('summary', {}, h('b', {}, '出典')), sourceList(o.sources)), again];
    const s = exam.summary(path);
    const reasons = r => [r.supports.length > 0 && h('p', {}, '支える所見: ', r.supports.map(x => `${x.item}（${x.answer}）`).join('、')), r.opposes.length > 0 && h('p', {}, '反する所見: ', r.opposes.map(x => `${x.item}（${x.answer}）`).join('、'))];
    const { undetermined, followUp } = exam.data;
    return [
      message && renderChange(message),
      h('div', { id: 'outcome', dataset: { outcome: o.id, undetermined: s.undetermined } }, h('h2', {}, s.undetermined ? 'ここまででは、原因を特定できない' : o.title)),
      s.undetermined ? [h('p', {}, undetermined.text), list(undetermined.facts)] : [h('p', {}, '次の候補を考える材料がある。原因が決まったわけではない。'),
        s.likely.map(r => h('section', { class: 'card', dataset: { likely: r.candidate.id } }, h('div', { class: 'row between' }, h('h3', {}, name(r.candidate)), meter(r)), h('p', {}, text(r.candidate.about)), reasons(r), h('p', {}, h('b', {}, '確かめるには: '), text(r.candidate.confirm)), unsure(r.candidate.unverified), careLink(r.candidate.id, 'この候補の施術を見る')))],
      s.hints.length > 0 && h('section', { id: 'hints' }, h('h3', {}, '問診では手がかりがあったもの'), h('ul', { class: 'dots' }, s.hints.map(r => h('li', { dataset: { hint: r.candidate.id } }, h('b', {}, name(r.candidate)), `: ${r.supports.map(x => `${x.item}「${x.answer}」`).join('、')}`))), h('p', { class: 'muted' }, '問診の答えだけで上がった可能性で、検査の支えは無い。')),
      s.unlikely.length > 0 && sec('可能性が下がったもの', h('ul', { class: 'dots' }, s.unlikely.map(r => h('li', {}, r.candidate.name, `（${r.label}）`))), h('p', { class: 'muted' }, '下がっただけで、無いと決まったわけではない。')),
      s.open.length > 0 && sec('調べたが、どちらとも言えないもの', h('ul', { class: 'dots' }, s.open.map(r => h('li', { dataset: { open: r.candidate.id } }, h('b', {}, name(r.candidate)), ': ', text(r.candidate.confirm), r.candidate.unverified.length > 0 && h('span', { class: 'muted', dataset: { field: 'unverified' } }, ` 未確認: ${r.candidate.unverified.join('／')}`)))), h('p', { class: 'muted' }, '結果が可能性を動かさなかったか、支える所見と反する所見が打ち消し合った。')),
      s.untouched.length > 0 && sec('この道では手がかりが無かったもの', tags(s.untouched), h('p', { class: 'muted' }, '調べていないか、結果がはっきりしなかった。前に戻って別の答えを選ぶと、別の道で調べられる。')),
      s.undetermined && careLink(exam.data.care?.undetermined, '原因を特定できない腰痛の施術を見る'),
      symptoms.find(x => x.id === symptom)?.background && h('section', { id: 'to-background' }, h('h3', {}, '背景の要因も調べる'), h('p', {}, 'ここまでは、痛みの元になっている組織を考えた。姿勢・離れた筋肉・お腹・生活など、痛みに関わっているかもしれないことは、別に調べる。'),
        h('a', { class: 'btn', id: 'btn-background', href: `#/exam/${symptom}/background`, onclick: () => { ctx.shared.backgroundBack = { href: location.hash, label: 'まとめ' }; } }, '背景の要因を調べる', icon('next'))),
      sec('次にすること', list(followUp.items)),
      h('p', { class: 'note warn', id: 'disclaimer' }, exam.data.disclaimer),
      h('details', {}, h('summary', {}, h('b', {}, '出典')), sourceList([...new Set([...(s.undetermined ? undetermined.sources : []), ...s.open.flatMap(r => r.candidate.sources), ...followUp.sources, ...s.likely.flatMap(r => r.candidate.sources), ...exam.data.disclaimerSources])])),
      renderAlert(),
      again];
  }

  // ---------- 3D ----------
  /** again は、体が後から届いたときの描き直し。動きは最初からにせず、いまのコマのまま出す。 */
  function show3d({ again = false } = {}) {
    const item = exam.item(current);
    if (shown === current && !again) return;
    const same = shown === current;
    shown = current;
    const animation = item && exam.animation(item);
    const likely = exam.outcomes.get(current)?.kind === 'summary' ? exam.summary(path).likely.flatMap(r => r.candidate.targets) : [];
    body.highlight(item?.targets ?? likely, animation?.side ?? null);
    if (animation && same) player.refresh(); else if (animation) player.start(animation, item.steps); else player.rest(rig.targets[likely[0]]);
    labels.set('exam:target', { show: false });
    const target = rig.targets[likely[0]];
    if (target?.view) { replace(labels.items.get('exam:target').el, name(target)); labels.set('exam:target', { show: true, priority: 20, at: [body.at(target.view.at).toArray()] }); }
  }
  labels.add('exam:target', h('div', { class: 'active' }), [[0, 0, 0]]);
  /** 結果の欄が見えている間は、そこへ移るボタンを消す。残すと、決めるボタンに見える。 */
  let watcher = null;
  function watchAnswers() {
    watcher?.disconnect();
    const button = document.getElementById('btn-to-answers'), answers = document.getElementById('answers');
    if (!button || !answers) return;
    watcher = new IntersectionObserver(([e]) => { button.hidden = e.isIntersecting; }, { root: ui.panel, threshold: 0.15 });
    watcher.observe(answers);
  }

  /** 必要なモデルが届いたら体を出す。失敗して読み直したときも、ここを通る。 */
  async function prepare() {
    if (!body) return;
    const ok = await body.load(BODY_LAYERS);
    if (!active || !ok || ready) return;
    ready = true;
    body.show(true);
    if (side) side.refresh(); else if (current) show3d({ again: true }); else player.rest();
  }
  /** side は、症状の流れの外の画面（検査の一覧・背景の要因）。流れの中では null。 */
  let ready = false, side = null;
  ctx.layers.onLoad(() => { if (active && !ready) prepare(); });

  addEventListener('popstate', e => {
    waiting = false;
    if (!active || !exam || e.state?.exam !== symptom) return;
    adopt(e.state);
    open(e.state.step, { push: false });
  });

  async function route([id, sub, item]) {
    const mine = ++turn;
    ui.hideDetail();
    const ok = await setup();
    if (!active || mine !== turn) return;
    if (!ok) return renderFailure(() => route([id, sub, item]));
    if (!ready) prepare();
    const known = symptoms.find(s => s.id === id), next = id === 'tests' ? tests : sub === 'background' && known?.background ? background : null;
    if (side !== next) side?.leave();
    side = next;
    if (side) { entering = false; current = null; shown = null; ui.flow.hidden = true; return side === tests ? tests.route(sub) : background.route(known, item); }
    // ほかの入口から戻ったときは、途中の手順を開く
    const resume = entering && !known && exam && path.length > 0;
    entering = false;
    if (resume) return go(`exam/${symptom}`, { replace: true });
    if (!known) return renderChooser();
    if (symptom !== id || !exam) {
      const found = await loadSymptom(known);
      if (!active || mine !== turn) return;
      if (!found) { ui.status.show('symptom', h('span', {}, '検査のデータを読み込めませんでした。開き直してください'), 6000); return go('exam'); }
      if (symptom !== id) { path = []; view = 0; message = null; }
      symptom = id;
      exam = new Exam(found, animations);
      map = createExamMap(exam, { onOpen: i => open(i, { step: true }) });
    }
    const past = history.state;
    if (past?.exam === symptom) { adopt(past); view = Math.min(past.step, path.length); } else { depth = 0; run = Date.now(); trail = []; }
    trail[depth] = view;
    history.replaceState(entry(), '');
    render();
  }

  return {
    enter() {
      active = true;
      entering = true;
      ready = false;
      ctx.display.use(display, { exam: true });
      ctx.display.watch(BODY_LAYERS);
      BODY_LAYERS.forEach(k => ctx.layers.load(k));
    },
    leave() {
      active = false;
      side?.leave();
      side = null;
      shown = null;
      ctx.display.watch([]);
      stageSize(false);
      labels.set('exam:target', { show: false });
      player?.stop();
      body?.show(false);
      ui.flow.hidden = true;
      replace(ui.player);
    },
    route,
    refresh3d() {},
    /** キーボードの R。寝た姿勢では全身を前から見ても分からないので、この手順の向きに戻す。 */
    home() { player?.home(); },
    escape() { if (side) side.escape(); else if (exam && current && view > 0) back(); },
  };
}
