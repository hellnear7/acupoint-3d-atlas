// 科目: 国家試験の科目と単元の地図、単元ごとの要点、自作の問題。体の場所に関わる単元は 3D で光らせる。進行の計算は core/study.js。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { Kana } from '../core/kana.js';
import { Drill, Study, muscleQuestions, muscleTally, pickQuestions, progress, share } from '../core/study.js';
import { loadStudy, saveStudy } from '../core/storage.js';
import { articleParts } from './article.js';
import { figureView } from '../ui/figure.js';
import { focusItem } from '../ui/focus.js';
import { Box3, Vector3 } from '../../lib/three.js';

const SMALL = 10, LARGE = 20;
/** 要点を出す前に、図を待つ時間（ミリ秒）。ふつうの通信なら、図と要点が一緒に出る。 */
const PATIENCE = 600;
const KINDS = { 覚える: 'info', 理解する: '', 手で練習する: 'good' };

export function createStudy(ctx) {
  const { data, ui, labels, markers, lines, stage, layers, loadStudyFile } = ctx;
  const { answers } = loadStudy(localStorage);
  /** 筋肉の表から作る練習。単元ではないが、解剖学の中に並べる。 */
  const MUSCLES = { id: 'muscles', name: '筋肉の起始・停止・神経' };
  let muscles = null;
  /** 解いている回。画面の場所ごとに持ち、離れて戻っても続きから始める。 */
  const runs = new Map();
  /** 戻ったときに見せる位置。一覧はすべて、単元は最後に読んだものだけを覚える。 */
  const tops = new Map();
  /** 図で共通に使う形（体の輪郭など）。 */
  let shapes = null;
  /** 図を読んでいる途中の科目。 */
  const drawing = new Set();
  let read = null, path = null, unsaved = false;
  /** 問題から要点を読みに来たときの、元の問題の場所。 */
  let from = null;
  /** 問題から「要点を読む」で来たときの、読みたい単元。図より先に要点を見せる。 */
  let aim = null;
  let study = null, active = false, turn = 0, page = null, drill = null, kana = data.kana, seen = new Set(), seenFrame = null;
  /** よみがなは、1 つの画面の中で最初に出た所だけに付ける。 */
  const parts = subject => articleParts({ kana: { split: t => kana.split(t, seen) }, source: id => (subject ? study.source(subject, id) ?? muscles?.sources.get(id) : study.sources.get(id)) });

  const head = (title, back) => h('div', { class: 'panel-head' }, h('div', { class: 'row between' }, h('h1', {}, title), back && h('a', { class: 'btn quiet', id: 'btn-study-back', href: back[0] }, icon('back'), back[1])));
  const draw = (...content) => { replace(ui.panel, content); ui.panel.scrollTop = path === null || page?.drill ? 0 : read?.path === path ? read.top : tops.get(path) ?? 0; };
  function remember() {
    if (path === null || page?.drill) return;
    if (page.unit) read = { path, top: ui.panel.scrollTop }; else tops.set(path, ui.panel.scrollTop);
  }
  const cite = (p, ids) => ids?.length > 0 && h('details', { class: 'cite' }, h('summary', {}, `出典（${ids.length}）`), p.sources(ids));
  function meter(units) {
    const { right, wrong, all } = progress(units, answers);
    return h('span', { class: 'progress' }, h('span', { class: 'gauge', 'aria-hidden': 'true' }, h('span', { style: { width: `${(right / all) * 100}%` } }), h('span', { class: 'miss', style: { width: `${(wrong / all) * 100}%` } })), h('span', { class: 'muted' }, right + wrong ? `正解 ${right}・まちがい ${wrong}（全 ${all} 問）` : `${all} 問（まだ解いていない）`));
  }
  const lost = () => unsaved && h('p', { class: 'note warn', id: 'study-unsaved' }, 'この端末に記録を保存できなかった。進み具合は、ページを閉じると消える。');
  const going = at => runs.get(at)?.run.going;
  /** 途中の回へ戻るボタン。答え終わった問題で離れていたら、次の問題か結果から始める。 */
  function resume(at, id, name, cls = 'btn primary') {
    const { run } = runs.get(at);
    return h('a', { class: cls, id, href: `#/study/${at}`, onclick: () => { if (run.done) run.next(); } }, run.finished ? `${name}の結果を見る` : `${name}を続ける（${run.resumeAt} / ${run.questions.length} 問目）`);
  }
  /** 問題を始めるボタン。途中の回があれば、続きから始める。 */
  function starter(at, id, name, label, cls = 'btn primary') {
    if (!going(at)) return h('a', { class: cls, id, href: `#/study/${at}`, onclick: () => runs.delete(at) }, label);
    return h('div', { class: 'resume' }, resume(at, id, name, cls), h('button', { type: 'button', class: 'btn', id: `${id}-new`, onclick: () => { runs.delete(at); ctx.go(`study/${at}`); } }, '新しく始める'));
  }

  // ---------- 科目の地図 ----------
  function renderIndex() {
    const { exam } = study, p = parts(null);
    draw(head('科目'), h('div', { class: 'panel-body exam study' },
      h('p', {}, 'はり師・きゅう師の国家試験の科目を、単元ごとの要点と問題で学ぶ。'),
      h('p', { class: 'note warn', id: 'study-caution' }, '問題はすべて自作で、過去問ではない。教科書との照合はしていない。教科書と違うときは、教科書のほうを確かめる。'), lost(),
      starter('drill', 'btn-drill-all', '全科目の問題', `全科目から ${LARGE} 問`),
      h('p', { class: 'muted' }, '本番の問題数の割合で出す。前にまちがえた問題と、まだ解いていない問題を優先する。記録は、この端末だけに残る。'),
      study.subjects.map(s => h('a', { class: 'item test', href: `#/study/${s.id}`, dataset: { subject: s.id } }, h('span', {}, h('span', { class: 'name' }, ruby(s.name, s.kana)), h('span', { class: 'sub' }, `本番の目安 ${s.questions} 問・${s.units.length} 単元`), meter(s.units)), icon('next'))),
      h('details', { class: 'note', id: 'study-exam' }, h('summary', {}, h('b', {}, '国家試験のあらまし')), p.list(exam.facts), p.sources(exam.sources))));
  }
  function renderSubject(s) {
    const done = muscleTally(answers);
    draw(head('科目', ['#/study', '一覧']), h('div', { class: 'panel-body exam study', dataset: { subject: s.id } },
      h('h2', {}, ruby(s.name, s.kana)), h('p', { class: 'muted' }, `本番の目安 ${s.questions} 問・${s.units.length} 単元`), meter(s.units),
      starter(`${s.id}/drill`, 'btn-drill-subject', 'この科目の問題', `この科目から ${SMALL} 問`),
      s.id === 'anatomy' && [starter('anatomy/muscles/drill', 'btn-drill-muscles', '筋肉の問題', `${MUSCLES.name}から ${SMALL} 問`, 'btn'), done.right + done.wrong > 0 && h('p', { class: 'muted', id: 'muscle-tally' }, `筋肉の問題のこれまで: 正解 ${done.right}・まちがい ${done.wrong}`)],
      s.units.map((u, i) => h('a', { class: 'item test', href: `#/study/${s.id}/${u.id}`, dataset: { unit: u.id } }, h('span', {}, h('span', { class: 'name' }, `${i + 1}. ${u.name}`), h('span', { class: 'sub' }, h('span', { class: `tag ${KINDS[u.kind]}` }, u.kind)), meter([u])), icon('next')))));
  }

  // ---------- 単元 ----------
  const shownItems = u => ['bone', 'muscle'].flatMap(kind => (u.show?.[`${kind}s`] ?? []).map(id => data.anatomy.get(kind, id)).filter(Boolean));
  const shownPoints = u => (u.show?.points ?? []).map(c => data.pointByCode.get(c)).filter(Boolean);
  /** 図の元にした要点・表の出典。用語だけが元の図は、単元の要点の出典を使う。 */
  const basis = (u, f) => { const from = [...(f.from.points ?? []).map(n => u.points[n - 1]), ...(f.from.tables ?? []).map(n => u.tables[n - 1])]; return [...new Set((from.length ? from : u.points).flatMap(x => x.sources))]; };
  /** 図の注に付ける、元の出典。ほかの単元の要点も元にした図には、その単元へのリンクを付ける。 */
  function origin(u, f, refs) {
    const others = [...new Set((f.from.also ?? []).map(x => x.unit))].map(id => { const s = study.subjects.find(s => s.units.some(x => x.id === id)); return [s, s.units.find(x => x.id === id)]; });
    return [refs({ sources: basis(u, f) }), others.length > 0 && h('span', { class: 'fig-also' }, 'ほかの単元の要点も元にした: ', others.map(([s, x], i) => [i > 0 && '、', h('a', { href: `#/study/${s.id}/${x.id}` }, s === u.subject ? x.name : `${s.name}「${x.name}」`)]))];
  }
  function renderUnit(u) {
    const p = parts(u.subject.id), { text, sec, list } = p, { before, after } = study.beside(u.subject.id, u.id), figures = study.figures(u.subject.id, u.id);
    // 出典は最後に 1 つにまとめ、要点と表には番号だけを付ける
    const ids = [...new Set([...u.points, ...(u.tables ?? []), ...u.questions].flatMap(x => x.sources))], refs = x => h('span', { class: 'refs' }, `［${x.sources.map(id => ids.indexOf(id) + 1).join('・')}］`);
    const items = shownItems(u), points = shownPoints(u), move = (x, label, id) => (x ? h('a', { class: 'btn', id, href: `#/study/${u.subject.id}/${x.id}` }, label === '前へ' && icon('back'), label, label === '次へ' && icon('next')) : h('span'));
    const of = kind => u.unverified.filter(x => x.kind === kind).map(x => x.text), doubt = (kind, title) => of(kind).length > 0 && h('div', { class: 'note', dataset: { field: kind } }, h('b', {}, title), list(of(kind)));
    draw(head('科目', [`#/study/${u.subject.id}`, u.subject.name]), h('div', { class: 'panel-body exam study', dataset: { unit: u.id } },
      h('div', { class: 'step-head' }, h('span', { class: `tag ${KINDS[u.kind]}` }, u.kind), h('h2', { dataset: { field: 'title' } }, text(u.name)), h('p', {}, text(u.about))),
      items.length + points.length > 0 && h('section', { id: 'study-show' }, h('div', { class: 'row between' }, h('h3', {}, '3D で光っている所'), h('button', { type: 'button', class: 'btn', id: 'btn-study-look', onclick: () => { ui.collapse(); look(); } }, icon('zoom'), '3D で見る')),
        h('div', { class: 'chips' }, items.map(i => h('a', { class: 'chip', href: `#/anatomy/${i.key}` }, ruby(i.ja, i.kana))), points.map(x => h('a', { class: 'chip', href: `#/points/${x.code}` }, ruby(x.name, x.kana))))),
      figures.length > 0 && h('section', { id: 'unit-figures' }, h('div', { class: 'row between' }, h('h3', {}, '図で見る'), h('button', { type: 'button', class: 'btn quiet', id: 'btn-to-points', onclick: toPoints }, '要点へ', icon('down'))), h('div', { class: 'figs' }, figures.map(f => figureView(f, { shapes: shapes.shapes, text, list, refs: origin(u, f, refs) })))),
      study.lacksFigures(u.subject.id) && (drawing.has(u.subject.id) ? h('p', { class: 'note', id: 'figures-wait', role: 'status' }, '図を読み込んでいます')
        : h('div', { class: 'note warn', id: 'figures-failed' }, h('p', { role: 'status' }, '図を読み込めなかった。要点と問題は、このまま使える。'), h('button', { type: 'button', class: 'btn', id: 'btn-figures-reload', onclick: () => { loadFigures(u.subject.id).then(() => redraw(u)); redraw(u); } }, icon('reset'), 'もう一度読み込む'))),
      sec('要点', h('ol', { class: 'keypoints', dataset: { field: 'points' } }, u.points.map(k => h('li', {}, text(k.text), refs(k))))),
      (u.tables ?? []).map(t => sec(text(t.title), h('table', { class: `grid${t.head.length > 3 ? ' wide' : ''}` }, h('thead', {}, h('tr', {}, t.head.map(x => h('th', { scope: 'col' }, text(x))))), h('tbody', {}, t.rows.map(r => h('tr', {}, r.map((x, i) => h(i ? 'td' : 'th', i ? { dataset: { label: t.head[i] } } : { scope: 'row' }, text(x))))))), h('p', {}, refs(t)))),
      sec('用語', h('dl', { class: 'compare', dataset: { field: 'terms' } }, u.terms.map(t => [h('dt', {}, ruby(t.name, t.kana)), h('dd', {}, text(t.text))]))),
      u.practice?.length > 0 && sec('自分で確かめる', list(u.practice)),
      u.links?.length > 0 && sec('アプリの中で見る', h('div', { class: 'chips' }, u.links.map(l => h('a', { class: 'chip', href: l.href }, l.text)))),
      doubt('split', '資料や人で違うこと'), doubt('omit', '確かめられなかったこと・載せていないこと（未確認）'),
      h('details', { id: 'unit-sources' }, h('summary', {}, h('b', {}, `出典（${ids.length} 件）`)), p.sources(ids), of('how').length > 0 && h('div', { class: 'muted', dataset: { field: 'how' } }, h('b', {}, '確かめ方'), list(of('how')))),
      h('div', { class: 'sticky-actions' }, from && resume(from, 'btn-drill-back', '元の問題'), starter(`${u.subject.id}/${u.id}/drill`, 'btn-drill-unit', 'この単元の問題', `この単元の問題を解く（${u.questions.length} 問）`, from ? 'btn' : 'btn primary')),
      h('div', { class: 'row between' }, move(before, '前へ', 'btn-unit-before'), move(after, '次へ', 'btn-unit-after'))));
  }

  const toPoints = () => ui.panel.querySelector('[data-field="points"]').closest('section').scrollIntoView();
  /** 図を操作している間は、下に固定したボタンを引っ込めて、図を広く見せる。一覧を動かしたら戻す。 */
  let floor = 0;
  const actions = () => ui.panel.querySelector('.sticky-actions');
  ui.panel.addEventListener('click', e => { if (e.target.closest('#unit-figures .fig-steps, #unit-figures .chips')) { floor = ui.panel.scrollTop; actions()?.toggleAttribute('data-away', true); } });
  ui.panel.addEventListener('scroll', () => { if (Math.abs(ui.panel.scrollTop - floor) > 40) actions()?.removeAttribute('data-away'); }, { passive: true });
  /** 図の読み込みが進んだときに、単元を描き直す。図より下を読んでいるときは、読んでいる所を動かさない。 */
  function redraw(u) {
    const place = ui.panel.querySelector('#figures-wait, #figures-failed');
    if (!active || !place || page?.unit !== u) return;
    const edge = ui.panel.getBoundingClientRect().top, sections = () => [...ui.panel.querySelectorAll('section:not(#unit-figures)')], spot = i => sections()[i].getBoundingClientRect().top;
    // いま読んでいる節。図より上を見ているときは無い
    const reading = place.getBoundingClientRect().bottom < edge ? sections().findIndex(e => e.getBoundingClientRect().bottom > edge) : -1, was = reading < 0 ? 0 : spot(reading);
    remember();
    fresh();
    renderUnit(u);
    if (reading >= 0) ui.panel.scrollTop += spot(reading) - was;
  }

  // ---------- 問題 ----------
  /** 単元の名前。科目をまたぐ回では、同じ名前の単元があるので科目も付ける。 */
  const unitName = u => (page.subject ? u.name : `${u.subject.name}・${u.name}`);
  function renderDrill() {
    const { run, title, back } = drill, q = run.question, p = parts(q.unit.subject.id), { text } = p;
    const option = o => { const right = run.done && o.right, wrong = run.done && o === run.picked && !o.right; return h('button', { type: 'button', class: `option${right ? ' right' : wrong ? ' wrong' : ''}`, disabled: run.done, onclick: () => settle(() => run.answer(o)) }, h('span', {}, text(o.text)), (right || wrong) && h('span', { class: 'mark' }, right ? '正解' : '選んだ答え')); };
    draw(head(title, back), h('div', { class: 'quiz', id: 'study-drill', dataset: { question: q.id } },
      h('div', { class: 'row between' }, h('span', { class: 'muted', id: 'drill-place' }, `${run.at + 1} / ${run.questions.length} 問目・${unitName(q.unit)}`), h('span', { class: 'score', id: 'drill-score' }, `正解 ${run.score} / ${run.total}`)),
      h('p', { class: 'question small' }, text(q.q)), h('div', { class: 'options', id: 'drill-options' }, run.options.map(option)),
      !run.done && h('div', {}, h('button', { type: 'button', class: 'btn', id: 'btn-drill-giveup', onclick: () => settle(() => run.giveUp()) }, '分からない（答えを見る）')),
      run.done && [lost(), h('div', { class: `note ${run.right ? 'ok' : 'danger'}`, id: 'drill-feedback', role: 'status' }, run.right ? h('b', {}, '正解 ') : [!run.picked.shown && h('b', {}, '残念 '), '答えは「', text(q.choices[0]), '」。'], text(q.why)),
        h('div', { class: 'exam study bare' }, cite(p, q.sources), q.muscle ? h('a', { class: 'btn quiet', href: `#/anatomy/muscle/${q.muscle}` }, '図鑑でこの筋肉を見る', icon('next')) : h('a', { class: 'btn quiet', id: 'btn-drill-read', href: `#/study/${q.unit.subject.id}/${q.unit.id}`, onclick: () => { aim = q.unit.id; } }, `「${q.unit.name}」の要点を読む`, icon('next'))),
        h('div', { class: 'sticky-actions' }, h('button', { type: 'button', class: 'btn primary', id: 'btn-drill-next', onclick: () => { run.next(); render(); if (run.question.muscle) show(); } }, run.left ? '次の問題' : '結果を見る'))]));
  }
  /** 答えを決める。結果を残し、解説が見える所まで動かす。 */
  function settle(act) {
    const { run } = drill;
    act();
    // 別のタブで解いた分を消さないように、いまの記録に足してから残す
    Object.assign(answers, loadStudy(localStorage).answers, { [run.question.id]: run.right ? 1 : 0 });
    const ok = saveStudy(localStorage, { answers });
    unsaved = !ok;
    ctx.keep(ok);
    render();
    document.getElementById('btn-drill-next').focus({ preventScroll: true });
    document.getElementById('drill-feedback').scrollIntoView({ block: 'nearest' });
  }
  function renderResult() {
    const { run, title, back } = drill, units = [...new Map(run.wrong.filter(q => !q.muscle).map(q => [q.unit.id, q.unit])).values()], parts = run.wrong.filter(q => q.muscle).map(q => data.anatomy.get('muscle', q.muscle));
    const { unit, subject } = page, after = unit && study.beside(subject.id, unit.id).after;
    draw(head(title, back), h('div', { class: 'quiz', id: 'drill-finish' }, h('p', { class: 'question' }, `${run.total} 問のうち ${run.score} 問正解`), lost(),
      h('div', { class: 'row' }, run.wrong.length > 0 && h('button', { type: 'button', class: 'btn primary', id: 'btn-drill-retry', onclick: () => { drill.run = new Drill(run.wrong); restart(); } }, `まちがえた ${run.wrong.length} 問をもう一度`),
        h('button', { type: 'button', class: 'btn', id: 'btn-drill-again', onclick: () => { runs.delete(path); openDrill(); restart(); } }, unit ? 'もう一度、全問を解く' : '別の問題を解く'),
        after && h('a', { class: 'btn', id: 'btn-drill-after', href: `#/study/${subject.id}/${after.id}` }, `次の単元「${after.name}」へ`, icon('next'))),
      units.length > 0 ? h('section', {}, h('h2', {}, '読み直すとよい単元'), h('ul', { class: 'chips', style: { 'margin-top': '8px' } }, units.map(u => h('li', {}, h('a', { class: 'chip', href: `#/study/${u.subject.id}/${u.id}` }, unitName(u))))))
        : parts.length > 0 ? h('section', {}, h('h2', {}, 'もう一度見たい筋肉'), h('ul', { class: 'chips', style: { 'margin-top': '8px' } }, [...new Set(parts)].map(i => h('li', {}, h('a', { class: 'chip', href: `#/anatomy/${i.key}` }, ruby(i.ja, i.kana)))))) : h('p', {}, 'まちがえた問題はありません。')));
  }
  function render() { fresh(); if (drill.run.over) renderResult(); else renderDrill(); }
  /** 筋肉の問題は、問われた筋肉を光らせ直す。 */
  function restart() { render(); if (page.table) show(); }
  /** いまの場所の回を開く。途中の回か、終わった回の結果があれば、それを出す。 */
  function openDrill() {
    drill = runs.get(path);
    if (!drill) runs.set(path, drill = newDrill(page));
  }
  function newDrill({ subject, unit, table }) {
    if (table) return { title: MUSCLES.name, back: ['#/study/anatomy', subject.name], run: new Drill(pickQuestions(muscleQuestions(muscles.list), answers, SMALL).map(q => ({ ...q, unit: { ...MUSCLES, subject } }))) };
    const limits = subject ? null : share(study.subjects, LARGE);
    const questions = unit ? pickQuestions(study.questions(subject.id, unit.id), {}, Infinity) : subject ? pickQuestions(study.questions(subject.id), answers, SMALL)
      : pickQuestions(study.subjects.flatMap(s => pickQuestions(study.questions(s.id), answers, limits.get(s.id))), {}, LARGE);
    return { title: unit ? unit.name : subject ? subject.name : '全科目の問題', back: unit ? [`#/study/${subject.id}/${unit.id}`, '要点'] : subject ? [`#/study/${subject.id}`, subject.name] : ['#/study', '科目'], run: new Drill(questions) };
  }

  // ---------- 3D ----------
  /** 3D で光らせるもの。単元のほかに、筋肉の問題では、その筋肉。 */
  const unitShown = () => (page?.table ? { show: { muscles: [drill.run.question.muscle] } } : page?.unit && !page.drill ? page.unit : null);
  function show() {
    const u = unitShown(), points = u ? shownPoints(u) : [], bones = u?.show?.bones?.length > 0, muscles = u?.show?.muscles?.length > 0, extra = u?.show?.layers ?? [];
    // 光らせるものの層を出す。ツボだけの単元は、ツボの画面と同じ皮膚と神経。layers は、臓器や神経も見せたい単元で足す
    const base = muscles ? ['muscle', 'bone'] : bones ? ['skin', 'bone'] : extra.length ? ['skin'] : points.length ? ['skin', 'nerve'] : ['skin', 'bone'];
    ctx.display.use(makeDisplay([...new Set([...base, ...extra])]));
    refresh3d();
    look(bones || muscles || points.length > 0);
  }
  function refresh3d() {
    if (!active) return;
    const u = unitShown(), items = u ? shownItems(u) : [], points = u ? shownPoints(u) : [];
    const of = kind => items.filter(i => i.kind === kind).flatMap(i => i.parts), muscle = of('muscle'), bone = of('bone');
    lines.update({ visible: false, flow: false, ids: new Set(), dim: new Set() });
    layers.hide([]);
    layers.highlight(muscle.length ? { layer: 'muscle', main: muscle, also: bone.length ? { layer: 'bone', main: bone } : null } : bone.length ? { layer: 'bone', main: bone, fade: false } : null);
    markers.group.visible = points.length > 0;
    markers.setActive(null);
    markers.show(new Set(points.map(p => p.code)));
    for (const p of data.points) labels.set(`point:${p.code}`, { show: points.includes(p), priority: 8 });
  }
  /** 光らせたものが全部入るように寄る。 */
  function look(any = true) {
    const u = unitShown(), box = new Box3();
    if (!u || !any) return stage.home('front');
    if (page.table && focusItem(ctx, shownItems(u)[0])) return;
    for (const i of shownItems(u)) { const b = layers.box(i.kind, i.parts); if (b) box.union(b); }
    for (const p of shownPoints(u)) for (const side of p.bilateral ? [1, -1] : [1]) box.expandByPoint(new Vector3(p.pos[0] * side, p.pos[1], p.pos[2]));
    if (box.isEmpty()) return stage.home('front');
    const back = shownPoints(u).length > 0 && shownPoints(u).filter(p => p.region === '背部・腰').length > shownPoints(u).length / 2;
    stage.frame(box, { theta: back ? Math.PI + 0.2 : 0.25, margin: 1.35, min: 1.2 });
  }
  layers.onLoad(() => { if (active && unitShown()) { refresh3d(); look(); } });

  // ---------- 読み込み ----------
  const fresh = () => { seen = new Set(); };
  function wait(text) { draw(head('科目'), h('div', { class: 'panel-body exam' }, h('p', { role: 'status' }, text))); }
  function failed(again) { draw(head('科目'), h('div', { class: 'panel-body exam' }, h('p', { class: 'note warn', role: 'alert', id: 'study-failed' }, '科目のデータを読み込めなかった。通信の状態を確かめて、もう一度読み込む。'), h('button', { type: 'button', class: 'btn primary', id: 'btn-study-reload', onclick: again }, icon('reset'), 'もう一度読み込む'))); }
  /** 科目の図を読む。読めなくても失敗にせず、読めるまで、単元を開くたびに試す。 */
  async function loadFigures(id) {
    if (!study.byId.has(id) || !study.lacksFigures(id) || drawing.has(id)) return;
    drawing.add(id);
    const [file, common] = await Promise.all([loadStudyFile(study.byId.get(id).figures), shapes ?? loadStudyFile('figures/shapes.json')]);
    drawing.delete(id);
    shapes ??= common;
    if (file && common) study.addFigures(id, file);
  }
  /** 要る科目のファイルだけを読む。図も一緒に読むが、遅いときは待たずに要点を出し、図は届いてから足す。 */
  async function ready(ids, withFigures) {
    if (!study) { const index = await loadStudyFile('index.json'); if (!index) return false; study ??= new Study(index); }
    const need = (ids ?? study.subjects.map(s => s.id)).filter(id => study.byId.has(id) && !study.has(id));
    const drawn = withFigures && Promise.all(ids.map(loadFigures)).then(() => page?.unit && redraw(page.unit));
    const files = await Promise.all(need.map(id => loadStudyFile(study.byId.get(id).file)));
    if (files.some(f => !f)) return false;
    need.forEach((id, i) => study.add(id, files[i]));
    if (drawn) await Promise.race([drawn, new Promise(done => { setTimeout(done, PATIENCE); })]);
    return true;
  }

  return {
    enter() { active = true; seenFrame = null; },
    leave() {
      remember();
      active = false;
      page = path = null;
      ui.app.removeAttribute('data-compact');
      layers.highlight(null);
      markers.group.visible = false;
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
    },
    async route([subjectId, unitId, last]) {
      remember();
      const came = path;
      path = null;
      const mine = ++turn, all = subjectId === 'drill', isDrill = all || unitId === 'drill' || last === 'drill';
      ui.hideDetail();
      ui.expand();
      if (!study || (subjectId && (all || !study.has(subjectId)))) wait('科目のデータを読み込んでいます');
      const ok = await ready(!subjectId ? [] : all ? null : [subjectId], Boolean(unitId) && !isDrill);
      if (!active || mine !== turn) return;
      if (!ok) return failed(() => this.route([subjectId, unitId, last]));
      const subject = study.byId.get(subjectId) ?? null, unit = subject && study.unit(subject.id, unitId);
      const table = subject?.id === 'anatomy' && unitId === MUSCLES.id;
      if (table && !muscles) {
        const file = await ctx.loadMuscles();
        if (!active || mine !== turn) return;
        if (!file) return failed(() => this.route([subjectId, unitId, last]));
        // まず覚えるもの（必修）だけから出す
        muscles = { sources: new Map(file.sources.map(s => [s.id, s])), list: file.muscles.filter(m => m.level === '必修').map(m => { const i = data.anatomy.get('muscle', m.id); return { ...m, name: i.ja, region: i.region }; }) };
      }
      page = { subject, unit, table, drill: (isDrill || table) && (all || Boolean(subject)) };
      path = [all ? 'drill' : subject?.id, !all && (table ? MUSCLES.id : unit?.id), page.drill && !all && 'drill'].filter(Boolean).join('/');
      if (!unit || page.drill) from = null; else if (came !== null || read?.path !== path) from = going(came) && came !== `${path}/drill` ? came : null;
      // 筋肉の問題は 3D を見ながら解く。スマホで選択肢が隠れないように、3D を低めにする
      ui.app.toggleAttribute('data-compact', table);
      kana = unit ? new Kana([...data.kana.terms, ...unit.terms.filter(t => t.kana).map(t => [t.name, t.kana])]) : data.kana;
      fresh();
      if (table) ui.collapse();
      if (page.drill) { openDrill(); render(); } else if (unit) renderUnit(unit); else if (subject) renderSubject(subject); else renderIndex();
      if (aim && aim === unit?.id && !page.drill) toPoints();
      aim = null;
      const key = table ? 'muscles' : unit && !isDrill ? unit.id : 'plain';
      if (table || key !== seenFrame) { seenFrame = key; show(); } else refresh3d();
    },
    refresh3d,
    tap(ndc) { const p = unitShown() && markers.group.visible && markers.pick(ndc); if (p) ctx.go(`points/${p.code}`); },
    home() { look(); },
    refocus() { if (unitShown()) { ui.collapse(); look(); } },
    escape() { if (page?.drill) ctx.go(drill.back[0].slice(2)); else if (page?.unit) ctx.go(`study/${page.subject.id}`); else if (page?.subject) ctx.go('study'); },
  };
}
