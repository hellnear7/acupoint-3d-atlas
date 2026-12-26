// 検査を部位から選んで、1 つずつ覚える画面。検査の入口（exam.js）の中で使う。
import { h, icon, replace } from '../ui/dom.js';
import { TestLibrary } from '../core/tests.js';
import { articleParts } from './article.js';
import { firstMove, lessonView } from './lesson.js';

export function createTestList({ data, ui, labels, player, body, animations, symptoms, rig, loadTests, loadLessons, stage }) {
  let library = null, region = null, current = null, active = false, turn = 0, listTop = 0, lessons = [], lesson = null, move = null;
  let lessonSources = new Map();
  const parts = articleParts({ kana: data.kana, source: id => library.sources.get(id) ?? lessonSources.get(id) });
  const { text, name, field, list, unsure, sources, steps, explain, fold } = parts;

  const head = (...content) => h('div', { class: 'panel-head' }, content);
  const frameOf = (test, i) => animations[test.animation].frames.findIndex(f => f.step === i);

  function renderList() {
    current = lesson = null;
    player.rest();
    body.highlight([]);
    const chip = (id, label) => h('button', { type: 'button', class: 'chip', dataset: { region: id ?? 'all' }, 'aria-pressed': String(region === id), onclick: () => { region = id; listTop = 0; renderList(); } }, label);
    const groups = library.regions.filter(r => (!region || r.id === region) && library.in(r.id).length);
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, '検査の一覧'), h('a', { class: 'btn quiet', href: '#/exam', id: 'btn-tests-home' }, icon('back'), '検査')),
      h('div', { class: 'chips', id: 'test-regions' }, chip(null, 'すべて'), library.regions.filter(r => library.in(r.id).length).map(r => chip(r.id, r.name)))),
    h('div', { class: 'panel-body exam' }, h('p', { class: 'note warn' }, '学習用で、診断の代わりにはならない。1 つの検査だけで原因は決まらない。'),
      !region && lessons.length > 0 && h('section', { dataset: { group: 'basics' } }, h('h2', {}, '評価の基本'), lessons.map(l => h('a', { class: 'item test', href: `#/exam/tests/${l.id}`, dataset: { test: l.id }, onclick: () => { listTop = ui.panel.scrollTop; } }, h('span', {}, h('span', { class: 'name' }, name(l)), h('span', { class: 'sub' }, text(l.purpose))), icon('next')))),
      groups.map(r => h('section', { dataset: { group: r.id } }, h('h2', {}, r.name), library.in(r.id).map(t => h('a', { class: 'item test', href: `#/exam/tests/${t.id}`, dataset: { test: t.id }, onclick: () => { listTop = ui.panel.scrollTop; } }, h('span', {}, h('span', { class: 'name' }, name(t)), h('span', { class: 'sub' }, text(t.purpose))), icon('next')))))));
    ui.panel.scrollTop = listTop;
    listTop = 0;
  }

  function flags(test) {
    const found = library.flagsFor(test.region);
    return found.length > 0 && h('details', { class: 'note warn', id: 'test-flags' }, h('summary', {}, h('b', {}, '検査より先に、受診をすすめるサイン')),
      h('dl', { class: 'compare' }, found.map(f => [h('dt', {}, f.label, f.urgency && h('span', { class: 'muted' }, `（${f.urgency}）`)), h('dd', {}, f.lead && h('p', {}, text(f.lead)), list(f.signs), f.unverified.length > 0 && h('p', { class: 'muted' }, `未確認: ${f.unverified.join('／')}`))])),
      h('details', {}, h('summary', {}, '出典'), sources([...new Set(found.flatMap(f => f.sources))])));
  }
  function renderTest(test) {
    const { before, after } = library.beside(test.id);
    const move = (t, label, id) => (t ? h('a', { class: 'btn', id, href: `#/exam/tests/${t.id}` }, label === '前へ' && icon('back'), label, label === '次へ' && icon('next')) : h('span'));
    const r = library.regions.find(x => x.id === test.region) ?? { name: '検査' };
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, '検査の一覧'), h('a', { class: 'btn quiet', id: 'btn-tests-back', href: '#/exam/tests' }, icon('back'), '一覧'))),
      h('div', { class: 'panel-body exam', dataset: { test: test.id } },
        h('div', { class: 'step-head' }, h('span', { class: 'tag info' }, r.name), h('h2', { dataset: { field: 'title' } }, name(test)), test.aka && h('p', { class: 'en' }, test.aka)),
        flags(test),
        field('目的', 'purpose', h('p', {}, text(test.purpose))),
        explain(test),
        test.position && field('姿勢', 'position', h('p', {}, text(test.position))),
        h('section', {}, h('h3', {}, '手順'), steps(test.steps, test.animation && (i => player.goTo(frameOf(test, i))))),
        field('調べている所', 'targets', h('p', {}, test.targets.map((id, i) => [i > 0 && '・', name(rig.targets[id])]))),
        field('陽性の見方', 'positive', h('p', {}, text(test.positive))),
        test.falsePositive && field('間違えやすいもの', 'falsePositive', h('p', {}, text(test.falsePositive))),
        field('注意すること', 'cautions', list(test.cautions)),
        field('確かさ', 'limits', h('p', {}, text(test.limits))),
        unsure(test.unverified),
        fold(`出典（${test.sources.length} 件）`, h('div', { dataset: { field: 'sources' } }, sources(test.sources))),
        test.symptom && h('a', { class: 'btn', href: `#/exam/${test.symptom.id}` }, `「${test.symptom.name}」の流れの中で使う`, icon('next')),
        h('div', { class: 'row between' }, move(before, '前へ', 'btn-test-before'), move(after, '次へ', 'btn-test-after'))));
    ui.panel.scrollTop = 0;
    show3d();
  }
  // ---------- 評価の基本 ----------
  function renderLesson() {
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, '評価の基本'), h('a', { class: 'btn quiet', id: 'btn-tests-back', href: '#/exam/tests' }, icon('back'), '一覧'))),
      h('div', { class: 'panel-body exam', dataset: { lesson: lesson.id } }, lessonView({ parts, lesson, move, onStep: i => player.goTo(animations[move.animation].frames.findIndex(f => f.step === i)),
        onMove: m => { const at = ui.panel.scrollTop; move = m; renderLesson(); ui.panel.scrollTop = at; showMove(); } }), h('p', { class: 'note warn' }, '学習用で、診断の代わりにはならない。')));
  }
  function showMove({ again = false } = {}) {
    body.highlight([]);
    const animation = move && animations[move.animation];
    if (animation && again) player.refresh(); else if (animation) player.start(animation, move.steps); else player.rest();
  }
  /** again は、体のモデルが後から届いたとき。動きは最初からにせず、いまのコマのまま出す。 */
  function show3d({ again = false } = {}) {
    const test = current, animation = animations[test.animation] ?? null;
    body.highlight(test.targets, animation?.side ?? null);
    if (animation && again) player.refresh(); else if (animation) player.start(animation, test.steps); else player.rest(rig.targets[test.targets[0]]);
  }

  return {
    async route(id) {
      active = true;
      const mine = ++turn;
      delete ui.app.dataset.stage;
      labels.set('exam:target', { show: false });
      if (!library) {
        replace(ui.panel, h('div', { class: 'panel-body exam' }, h('p', { role: 'status' }, '検査の一覧を読み込んでいます')));
        const [files, extra] = await Promise.all([loadTests(symptoms), loadLessons()]);
        if (!active || mine !== turn) return;
        if (!files) {
          replace(ui.panel, head(h('h1', {}, '検査の一覧')), h('div', { class: 'panel-body exam' }, h('p', { class: 'note warn', role: 'alert', id: 'tests-failed' }, '検査の一覧を読み込めなかった。通信の状態を確かめて、もう一度読み込む。'), h('button', { type: 'button', class: 'btn primary', id: 'btn-tests-reload', onclick: () => this.route(id) }, icon('reset'), 'もう一度読み込む')));
          return;
        }
        library = new TestLibrary(...files);
        // 評価の基本が読めなくても、検査の一覧は使える
        lessons = (extra?.lessons ?? []).filter(l => l.group === 'basics');
        lessonSources = new Map((extra?.sources ?? []).map(s => [s.id, s]));
      }
      current = library.byId.get(id) ?? null;
      lesson = lessons.find(l => l.id === id) ?? null;
      if (current) renderTest(current); else if (lesson) { move = firstMove(lesson); renderLesson(); ui.panel.scrollTop = 0; showMove(); } else renderList();
    },
    leave() { active = false; current = lesson = null; },
    /** 体のモデルが後から届いたとき。 */
    refresh() { if (current) show3d({ again: true }); else if (lesson) showMove({ again: true }); else player.rest(); },
    escape() { if (current || lesson) location.hash = '#/exam/tests'; else stage.home('front'); },
  };
}
