// 症状から調べる: 問診と検査を順に進め、原因の候補の可能性が動くのを見る練習。
// 答えはこの変数の中だけに置く。保存も、URL への記録もしない。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { Exam, stepFromRatio } from '../core/exam.js';
import { createExamMap } from './exam-map.js';
import { createPlayer } from './exam-player.js';

const TYPE = { check: '危険なサインの確認', question: '問診', test: '検査' };
const MOVES = { 2: '2 段階上がる', 1: '1 段階上がる', 0: '動かない', [-1]: '1 段階下がる', [-2]: '2 段階下がる' };

export function createExam(ctx) {
  const { data, stage, body, labels, ui, go, loadSymptom } = ctx;
  const display = makeDisplay([]);
  let active = false, symptom = null, exam = null, map = null;
  let path = [], view = 0, tab = 'step', confirming = null, alerting = false, current = null, message = null;

  const player = createPlayer({ stage, labels, body, rig: data.rig, bar: ui.player, onFrame: markStep });
  const text = t => data.kana.split(t).map(s => (s.kana ? ruby(s.text, s.kana) : s.text));
  const name = x => (x.kana ? ruby(x.name, x.kana) : text(x.name));

  // ---------- 症状を選ぶ ----------
  function renderChooser() {
    exam = null;
    ui.flow.hidden = true;
    player.rest();
    body.highlight([]);
    replace(ui.panel, h('div', { class: 'panel-head' }, h('h1', {}, '症状から調べる')),
      h('div', { class: 'panel-body exam' },
        h('p', {}, '問診と検査で、痛みの原因の候補を絞っていく考え方を練習する。'),
        h('p', { class: 'note warn' }, '学習用で、診断の代わりにはならない。'),
        h('h2', {}, '症状を選ぶ'),
        h('ul', {}, data.symptoms.map(s => h('li', {}, h('a', { class: 'btn primary symptom', href: `#/exam/${s.id}` }, h('span', {}, s.name), icon('next')))))));
  }

  // ---------- 進む・戻る ----------
  /** 見る手順を変える。ブラウザの「戻る」でも 1 つ前の手順に戻れるように、手順の番号だけを履歴に積む。 */
  function open(index, { push = true } = {}) {
    view = Math.max(0, Math.min(path.length, index));
    confirming = null;
    alerting = false;
    if (push) history.pushState({ exam: symptom, step: view }, '');
    render();
  }
  function choose(answer) {
    const same = path[view]?.answer === answer;
    if (same) return open(view + 1);
    if (path.length > view + 1 && confirming !== answer) { confirming = answer; return renderStep(); }
    path = exam.answerAt(path, view, answer);
    message = exam.lastChange(path);
    open(path.length);
  }
  function alertTo(outcome) { path = exam.alertAt(path, view, outcome); message = null; open(path.length); }
  function restart() { path = []; message = null; open(0); }

  // ---------- 画面 ----------
  function render() {
    current = view < path.length ? path[view].node : exam.walk(path).at;
    renderStep();
    map.render(path, view);
    renderLikelihood(ui.likelihood);
    show3d();
    ui.panel.scrollTop = 0;
  }
  function renderStep() {
    const item = exam.item(current), outcome = exam.outcomes.get(current);
    const tabs = h('div', { class: 'segment wide exam-tabs', role: 'tablist' }, [['step', '手順'], ['likelihood', '可能性'], ['map', '全体の流れ']].map(([id, l]) =>
      h('button', { type: 'button', role: 'tab', dataset: { exam: id }, 'aria-selected': String(tab === id), onclick: () => { tab = id; renderStep(); map.render(path, view); } }, l)));
    const head = h('div', { class: 'panel-head' },
      h('div', { class: 'row between' }, h('h1', {}, exam.data.name), h('span', { class: 'row', style: { gap: '2px' } },
        h('button', { type: 'button', class: 'btn quiet', id: 'btn-exam-back', disabled: view === 0, onclick: () => open(view - 1) }, icon('back'), '戻る'),
        h('button', { type: 'button', class: 'btn quiet', id: 'btn-exam-restart', disabled: path.length === 0, onclick: restart }, icon('reset'), '最初から'))), tabs);
    const main = tab === 'step' ? (outcome ? renderOutcome(outcome) : renderItem(item)) : tab === 'likelihood' ? h('div', {}) : h('div', { class: 'map-slot' });
    replace(ui.panel, head, h('div', { class: 'panel-body exam', dataset: { node: current } }, main));
    if (tab === 'likelihood') renderLikelihood(main);
    // スマホでは、フローチャートを一覧の場所に出す
    ui.flow.hidden = false;
    (tab === 'map' ? main : ui.flowMap).append(map.el);
  }

  const sec = (title, ...content) => h('section', {}, h('h3', {}, title), content);
  const list = items => h('ul', { class: 'dots' }, items.map(t => h('li', {}, text(t))));
  const sourceList = ids => h('ul', { class: 'sources' }, ids.map(id => { const s = exam.sources.get(id); return h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title), h('span', { class: 'muted' }, `（${s.kind}・${s.read === '抄録' ? '要約だけを確認' : '本文を確認'}）`)); }));

  function renderItem(item) {
    const answered = path[view]?.answer;
    return [
      view === path.length && message && renderChange(message),
      view === 0 && path.length === 0 && h('div', { class: 'note', id: 'exam-intro' }, h('p', {}, h('b', {}, '学習用で、診断の代わりにはならない。')), h('details', {}, h('summary', {}, '使い方と注意'), h('p', {}, exam.data.intro), h('p', {}, exam.data.disclaimer))),
      h('div', { class: 'step-head' }, h('span', { class: `tag ${item.type === 'check' ? 'warn' : item.type === 'test' ? 'info' : ''}` }, TYPE[item.type]), h('h2', { dataset: { field: 'title' } }, name(item)), item.aka && h('p', { class: 'en' }, item.aka)),
      item.ask && h('p', { class: 'ask' }, item.ask),
      item.list && list(item.list),
      item.purpose && sec('目的', h('p', { dataset: { field: 'purpose' } }, text(item.purpose))),
      item.steps && sec('手順', h('ol', { class: 'steps', dataset: { field: 'steps' } }, item.steps.map((t, i) => h('li', {}, h('button', { type: 'button', dataset: { step: i }, onclick: () => player.goTo(exam.animation(item).frames.findIndex(f => f.step === i)) }, h('span', { class: 'n' }, String(i + 1)), h('span', {}, text(t))))))),
      item.targets && sec('調べている所', h('p', { dataset: { field: 'targets' } }, item.targets.map((id, i) => [i > 0 && '・', name(data.rig.targets[id])]))),
      item.positive && sec('陽性の見方', h('p', { dataset: { field: 'positive' } }, text(item.positive))),
      item.cautions && sec('注意すること', h('div', { dataset: { field: 'cautions' } }, list(item.cautions))),
      renderAnswers(item, answered),
      h('button', { type: 'button', class: 'btn primary', id: 'btn-to-answers', onclick: () => document.getElementById('answers').scrollIntoView({ block: 'start', behavior: 'smooth' }) }, item.type === 'test' ? '結果を選ぶ' : '答えを選ぶ'),
      item.falsePositive && h('details', {}, h('summary', {}, h('b', {}, '間違えやすいもの')), h('p', { dataset: { field: 'falsePositive' } }, text(item.falsePositive))),
      item.why && h('details', {}, h('summary', {}, h('b', {}, 'なぜ聞くか')), h('p', {}, text(item.why))),
      renderEvidence(item),
      item.type !== 'check' && renderAlert(),
    ];
  }
  function renderAnswers(item, answered) {
    const later = path.length - view - 1;
    return h('section', { class: 'answers', id: 'answers', 'aria-label': '結果を選ぶ' }, h('h3', {}, item.type === 'test' ? '結果を選ぶ' : '答えを選ぶ'),
      item.answers.map(a => h('button', { type: 'button', class: `option${a.id === answered ? ' chosen' : ''}`, dataset: { answer: a.id }, onclick: () => choose(a.id) }, h('span', {}, a.label), a.id === answered && h('span', { class: 'mark' }, '選んだ答え'))),
      confirming && h('div', { class: 'note warn', role: 'alert', id: 'confirm-change' }, h('p', {}, `「${exam.answer(current, confirming).label}」に変えると、この先の ${later} 個の答えが消えます。`),
        h('div', { class: 'row', style: { 'margin-top': '8px' } }, h('button', { type: 'button', class: 'btn primary', id: 'btn-change', onclick: () => choose(confirming) }, '変える'), h('button', { type: 'button', class: 'btn', onclick: () => { confirming = null; renderStep(); } }, 'やめる'))));
  }
  function renderAlert() {
    if (!alerting) return h('button', { type: 'button', class: 'btn alert', id: 'btn-alert', onclick: () => { alerting = true; renderStep(); document.getElementById('alert-choices').scrollIntoView({ block: 'nearest' }); } }, '途中で危険なサインに気づいた');
    return h('div', { class: 'note danger', id: 'alert-choices' }, h('p', {}, h('b', {}, 'どちらに当てはまるか')),
      exam.data.alerts.map(a => { const item = exam.items.get(a.item); return h('div', { style: { 'margin-top': '10px' } }, list(item.list), h('button', { type: 'button', class: 'btn', dataset: { alert: a.outcome }, onclick: () => alertTo(a.outcome) }, `${item.name}がある`)); }),
      h('button', { type: 'button', class: 'btn quiet', onclick: () => { alerting = false; renderStep(); } }, '閉じる'));
  }

  /** 動くはずの答えなのに、段階が変わらなかったとき。 */
  function stay({ to, move }) {
    if (to === '高い' || to === '低い') return `${to}のまま（これより${move > 0 ? '上' : '下'}は無い）`;
    return `${to}のまま。「${move > 0 ? '高い' : '低い'}」になるには、${move > 0 ? '支える' : '反する'}所見がもう 1 つ要る`;
  }
  /** 直前の答えで、可能性がどう動いたか。 */
  function renderChange({ item, answer, changes }) {
    const line = c => h('li', {}, h('b', {}, name(c.candidate)), ': ', c.move === 0 ? `動かない（${c.to}）` : c.from === c.to ? stay(c) : [c.from, ' → ', h('b', {}, c.to)]);
    return h('div', { class: 'note change', id: 'last-change', role: 'status' }, h('p', {}, h('b', {}, text(item.name)), `「${answer.label}」`),
      changes.length ? h('ul', {}, changes.map(line)) : h('p', {}, item.type === 'check' ? '次へ進む。無いことは、病気を否定する決め手にはならない。' : answer.note ?? 'この結果だけでは、可能性は変わらない。'));
  }

  function renderEvidence(item) {
    const effects = item.answers.flatMap(a => a.effects.map(e => ({ a, e })));
    const reason = e => (e.lr !== undefined ? [`尤度比 ${e.lr}`, e.weak ? `（${e.weak}のため、1 段階まで）` : '', ` → ${MOVES[Math.sign(stepFromRatio(e.lr)) * (e.weak ? 1 : Math.abs(stepFromRatio(e.lr)))]}`, e.note && h('span', { class: 'muted' }, ` ${e.note}`)] : [h('b', {}, '精度の数値: 未確認。'), ` ${e.why}`]);
    return h('details', { id: 'evidence' }, h('summary', {}, h('b', {}, '確かさと出典')),
      item.limits && h('p', { dataset: { field: 'limits' } }, item.limits),
      effects.length > 0 && [h('p', { class: 'muted' }, '尤度比は、その結果で可能性がどれだけ動くかの数値。1 から離れるほど大きく動く。'), h('ul', { class: 'dots' }, effects.map(({ a, e }) => h('li', {}, `「${a.label}」 `, name(exam.candidates.get(e.candidate)), ': ', reason(e))))],
      item.unverified.length > 0 && h('div', { class: 'note', dataset: { field: 'unverified' } }, h('b', {}, '未確認: '), item.unverified.join('／')),
      h('div', { dataset: { field: 'sources' } }, sourceList(item.sources)));
  }

  function meter(r) {
    if (r.level === null) return h('span', { class: 'meter none' }, '手がかりなし');
    return h('span', { class: 'meter', dataset: { level: r.level } }, h('span', { class: 'bars', 'aria-hidden': 'true' }, [-2, -1, 0, 1, 2].map(i => h('i', { class: i === r.level ? 'on' : '' }))), r.label);
  }
  function renderLikelihood(el) {
    const now = exam.likelihood(path.slice(0, view === path.length ? path.length : view + 1));
    replace(el, h('h2', { class: 'side-title' }, '原因の候補の可能性'),
      h('ul', { class: 'candidates' }, [...now].map(([id, r]) => { const c = exam.candidates.get(id); return h('li', { dataset: { candidate: id, level: r.level ?? 'none' } }, h('span', { class: 'who', title: c.name }, ruby(c.short, c.shortKana)), meter(r), (r.supports.length > 0 || r.opposes.length > 0) && h('span', { class: 'muted' }, `支える所見 ${r.supports.length}・反する所見 ${r.opposes.length}`)); })),
      h('p', { class: 'muted' }, '「高い」「低い」になるのは、同じ向きの所見が 2 つ以上あるときだけ。どれも原因を決めるものではない。'));
  }

  // ---------- 終わり ----------
  function renderOutcome(o) {
    const again = h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => open(path.length - 1) }, icon('back'), '1 つ前に戻って、別の答えを試す'), h('button', { type: 'button', class: 'btn', onclick: restart }, icon('reset'), '最初から'));
    const last = path.at(-1);
    if (o.kind === 'refer') return [
      h('div', { class: `note danger outcome ${o.urgency}`, id: 'outcome', dataset: { outcome: o.id } }, h('h2', {}, o.title), h('p', {}, o.text)),
      h('p', { class: 'muted' }, last.alert ? `「${exam.item(last.node).name}」の途中で気づいた危険なサインによる。` : `「${exam.item(last.node).name}」で「${exam.answer(last.node, last.answer).label}」を選んだため。`),
      sec('すること', list(o.do)), h('details', {}, h('summary', {}, h('b', {}, '出典')), sourceList(o.sources)), again];
    const s = exam.summary(path);
    const reasons = r => [r.supports.length > 0 && h('p', {}, '支える所見: ', r.supports.map(x => `${x.item}（${x.answer}）`).join('、')), r.opposes.length > 0 && h('p', {}, '反する所見: ', r.opposes.map(x => `${x.item}（${x.answer}）`).join('、'))];
    const { undetermined, followUp } = exam.data;
    return [
      message && renderChange(message),
      h('div', { id: 'outcome', dataset: { outcome: o.id, undetermined: s.undetermined } }, h('h2', {}, s.undetermined ? 'ここまででは、原因を特定できない' : o.title)),
      s.undetermined ? [h('p', {}, undetermined.text), list(undetermined.facts)] : [h('p', {}, '次の候補を考える材料がある。原因が決まったわけではない。'),
        s.likely.map(r => h('section', { class: 'card', dataset: { likely: r.candidate.id } }, h('div', { class: 'row between' }, h('h3', {}, name(r.candidate)), meter(r)), h('p', {}, text(r.candidate.about)), reasons(r), h('p', {}, h('b', {}, '確かめるには: '), text(r.candidate.confirm))))],
      s.unlikely.length > 0 && sec('可能性が下がったもの', h('ul', { class: 'dots' }, s.unlikely.map(r => h('li', {}, r.candidate.name, `（${r.label}）`))), h('p', { class: 'muted' }, '下がっただけで、無いと決まったわけではない。')),
      s.untouched.length + s.open.length > 0 && sec('まだ分からないもの', h('div', { class: 'chips' }, [...s.untouched, ...s.open].map(({ candidate: c }) => h('span', { class: 'tag', title: c.name }, ruby(c.short, c.shortKana)))), h('p', { class: 'muted' }, 'この道では調べていないか、手がかりが打ち消し合っている。別の答えを選ぶと、別の道で調べられる。')),
      sec('次にすること', list(followUp.items)),
      h('p', { class: 'note warn', id: 'disclaimer' }, exam.data.disclaimer),
      h('details', {}, h('summary', {}, h('b', {}, '出典')), sourceList([...new Set([...(s.undetermined ? undetermined.sources : []), ...followUp.sources, ...exam.data.disclaimerSources])])),
      again];
  }

  // ---------- 3D ----------
  function markStep(i) { for (const b of ui.panel.querySelectorAll('[data-step]')) b.setAttribute('aria-current', String(Number(b.dataset.step) === i)); }
  let shown = null;
  function show3d() {
    const item = exam.item(current);
    if (shown === current) return;
    shown = current;
    const animation = item && exam.animation(item);
    const likely = exam.outcomes.get(current)?.kind === 'summary' ? exam.summary(path).likely.flatMap(r => r.candidate.targets) : [];
    body.highlight(item?.targets ?? likely, animation?.side ?? null);
    if (animation) player.start(animation); else player.rest();
  }

  addEventListener('popstate', e => { if (active && exam && e.state?.exam === symptom) open(e.state.step, { push: false }); });

  return {
    async enter() {
      active = true;
      shown = null;
      ctx.display.use(display, { exam: true });
      ui.status.show('load', h('span', {}, '3D を読み込んでいます'));
      const ok = await body.load(['skin', 'bone', 'nerve']);
      if (!active) return;
      ui.status.show('load', null);
      body.show(ok);
      shown = null;
      if (exam) show3d(); else player.rest();
    },
    leave() {
      active = false;
      player.stop();
      body.show(false);
      ui.flow.hidden = true;
      replace(ui.player);
    },
    async route([id]) {
      const known = data.symptoms.find(s => s.id === id);
      ui.hideDetail();
      if (!known) return renderChooser();
      if (symptom !== id || !exam) {
        const next = await loadSymptom(known);
        if (!active) return;
        if (!next) { ui.status.show('fail', h('span', {}, '検査のデータを読み込めませんでした。開き直してください'), 6000); return go('exam'); }
        if (symptom !== id) { path = []; view = 0; message = null; }
        symptom = id;
        exam = new Exam(next, data.animations);
        map = createExamMap(exam, { onOpen: i => open(i) });
      }
      history.replaceState({ exam: symptom, step: view }, '');
      render();
    },
    refresh3d() {},
    escape() { if (exam && view > 0) open(view - 1); },
  };
}
