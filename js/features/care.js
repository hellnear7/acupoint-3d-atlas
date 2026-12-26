// 施術: 原因の候補ごとに、鍼灸・徒手・運動で何をするかを見る。鍼灸はツボを、徒手は動く体を 3D に出す。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { Care } from '../core/care.js';
import { articleParts, markStep } from './article.js';
import { firstMove, lessonView, showChosen } from './lesson.js';
import { createPlayer } from './exam-player.js';
import { cautionsOf } from '../core/points.js';

const TABS = [['needle', '鍼灸'], ['manual', '徒手'], ['exercise', '運動・助言']];
/** 根拠の区分の色。ツボの画面とそろえる。 */
const LEVEL = { 臨床研究多: 'ok', '基礎・一部臨床': 'info', '伝統・経験中心': '' };
/** ツボの札に最初から出す注意の数。「行わない」と書く注意は、これより多くても全部出す。残りは畳む。 */
const CAUTIONS = 2;
const BODY_LAYERS = ['skin', 'bone', 'nerve'];

export function createCare(ctx) {
  const { data, shared, ui, labels, markers, stage, layers, go, loadExam, loadCare, loadLessons } = ctx;
  const display = makeDisplay(['skin', 'nerve', 'bone']), moving = makeDisplay([]);
  let active = false, turn = 0, kit = null, care = null, cause = null, tab = 'needle', point = null, technique = null, player = null, bodyReady = false;
  /** lesson は運動の練習の 1 項目、move はその中で選んでいる動き。 */
  let lesson = null, move = null;
  /** 別の入口へ移ったときの場所。戻ったら、同じ所から続ける。 */
  let left = null;
  const parts = articleParts({ kana: data.kana, source: id => care?.sources.get(id) ?? kit.lessonSources.get(id) });
  const { text, name, list, sec, unsure, sources, fold, steps } = parts;
  const head = (...content) => h('div', { class: 'panel-head' }, content);
  const cite = ids => ids?.length > 0 && h('details', { class: 'cite' }, h('summary', {}, `出典（${ids.length}）`), sources(ids));

  // ---------- 選ぶ ----------
  function renderIndex() {
    cause = technique = point = lesson = shared.summary = null;
    replace(ui.panel, head(h('h1', {}, '施術')), h('div', { class: 'panel-body exam' },
      h('p', { class: 'note warn' }, '学習用で、治療の指示ではない。実際の施術は、資格を持つ人が、患者ごとに判断して行う。'),
      kit.cares.map(c => h('section', { dataset: { care: c.id } }, h('h2', {}, c.name), h('p', { class: 'muted' }, '検査で考えた原因の候補を選ぶ。'),
        c.causes.map(x => h('a', { class: 'item test', href: `#/care/${c.id}/${x.id}`, dataset: { cause: x.id } }, h('span', {}, h('span', { class: 'name' }, name(x)), h('span', { class: 'sub' }, text(x.about))), icon('next'))),
        kit.symptoms.find(s => s.id === c.id)?.background && h('a', { class: 'btn entry', dataset: { background: c.id }, href: `#/exam/${c.id}/background`, onclick: () => { shared.backgroundBack = { href: '#/care', label: '施術' }; } }, h('span', {}, '背景の要因ごとに見る'), icon('next')))),
      kit.lessons.length > 0 && h('section', { id: 'care-lessons' }, h('h2', {}, '運動の練習'), h('p', { class: 'muted' }, '運動療法の種類ごとに、なぜ行うか・量・効果の確かさ・動きを見る。'), kit.lessons.map(lessonLink))));
    ui.panel.scrollTop = 0;
    show3d();
  }

  const lessonLink = l => h('a', { class: 'item test', href: `#/care/exercise/${l.id}`, dataset: { lesson: l.id } }, h('span', {}, h('span', { class: 'name' }, name(l)), h('span', { class: 'sub' }, text(l.purpose))), icon('next'));
  function renderLesson() {
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, '運動の練習'), h('a', { class: 'btn quiet', id: 'btn-care-back', href: shared.lessonBack ?? '#/care' }, icon('back'), !shared.lessonBack ? '一覧' : shared.lessonBack.includes('/background/') ? '背景の要因に戻る' : '施術'))),
      h('div', { class: 'panel-body exam', dataset: { lesson: lesson.id } }, lessonView({ parts, lesson, move, onStep: i => player.goTo(kit.animations[move.animation].frames.findIndex(f => f.step === i)),
        onMove: m => { move = m; renderLesson(); showChosen(ui.panel); } }), h('p', { class: 'note warn' }, '学習用で、治療の指示ではない。')));
    show3d();
  }

  // ---------- 始めない場合 ----------
  function renderStop() {
    const row = s => h('li', {}, text(s.text));
    return h('div', { class: 'note outcome soon', id: 'care-stop' },
      h('p', {}, h('b', {}, '先に確かめる: '), '脚の力や感覚が落ちている、尿や便が出にくい・漏れる、赤い尿が出た、熱がある、けがのあとの痛みがあるときは、施術の前に受診をすすめる。', tab === 'exercise' && '運動の途中で痛みやしびれが強くなるときは止める。'),
      h('details', { id: 'care-flags' }, h('summary', {}, h('b', {}, '受診をすすめるサインの一覧')), care.flags.map(f => h('section', {}, h('h4', {}, f.label), f.lead && h('p', { class: 'muted' }, text(f.lead)), list(f.signs))), cite([...new Set(care.flags.flatMap(f => f.sources))])),
      tab === 'manual' && h('details', { dataset: { stop: tab } }, h('summary', {}, h('b', {}, '徒手を避ける・慎重にする状態')), h('dl', { class: 'compare' }, care.data.manualStop.map(s => [h('dt', {}, text(s.text)), h('dd', {}, text(s.action))])), cite([...new Set(care.data.manualStop.flatMap(s => s.sources))])),
      tab === 'needle' && h('details', { dataset: { stop: tab } }, h('summary', {}, h('b', {}, '鍼灸を始めない場合・やめる場合')), care.phases().map(({ phase, items }) => h('section', {}, h('h4', {}, phase), h('ul', { class: 'dots' }, items.map(row)))), cite([...new Set(care.data.stop.flatMap(s => s.sources))])));
  }
  const level = x => h('div', { class: 'note', dataset: { field: 'level' } }, h('p', {}, h('span', { class: `tag ${LEVEL[x.level]}` }, x.level), h('span', { class: 'muted' }, ' 研究の量の目安。効果の大きさではない。')), h('p', {}, text(x.levelReason)));
  const evidence = items => sec('効果の確かさ', h('div', { dataset: { field: 'evidence' } }, items.map((e, i) => h('details', { class: 'evi', open: i === 0 }, h('summary', {}, h('b', {}, `比べた相手: ${e.vs}`)), h('p', {}, text(e.result)), e.certainty && h('p', { class: 'muted' }, text(e.certainty)), cite(e.sources)))));

  // ---------- 鍼灸 ----------
  /** 注意は、ツボの画面と同じものを出す。片方にだけ出すと、注意の要らないツボに見える。 */
  function cautions(p) {
    const { list: all, must } = cautionsOf(p), shown = Math.max(CAUTIONS, must), rest = all.slice(shown);
    return all.length > 0 && h('div', { class: 'note warn', dataset: { field: 'caution' } }, h('b', {}, '注意'), list(all.slice(0, shown)), rest.length > 0 && h('details', {}, h('summary', {}, `ほかの注意 ${rest.length} 件`), list(rest)));
  }
  function renderPoint(p) {
    const known = data.pointByCode.get(p.code), open = point === p.code, deep = known.depths?.length > 0 || known.depth;
    return h('li', { class: `care-point${open ? ' open' : ''}`, dataset: { point: p.code } },
      h('button', { type: 'button', class: 'row between', 'aria-expanded': String(open), onclick: () => pick(open ? null : p.code) },
        h('span', {}, h('b', {}, ruby(known.name, known.kana)), h('span', { class: 'muted' }, ` ${p.code}`)), h('span', { class: 'row' }, h('span', { class: 'tag' }, p.area), icon('next'))),
      p.note && h('p', { class: 'muted' }, text(p.note)),
      open && h('div', { class: 'care-detail' }, h('p', {}, h('b', {}, '位置: '), known.location), cautions(known), !deep && h('p', { class: 'muted' }, '刺す深さ: 信頼できる出典が見つからないため、載せていない。'),
        h('a', { class: 'btn', href: `#/points/${p.code}`, onclick: () => { shared.back = { code: p.code, href: `#/care/${care.id}/${cause.id}`, label: '施術に戻る' }; } }, deep ? '深さと、下にあるものを見る' : '下にあるものを見る', icon('next'))),
      cite(p.sources));
  }
  /** 番号の無い所（圧痛点など）。3D には印が出ないので、押せる札とは分ける。 */
  const renderPlace = p => h('li', { class: 'care-point plain', dataset: { place: p.name } }, h('div', { class: 'row between' }, h('span', {}, h('b', {}, p.kana ? ruby(p.name, p.kana) : p.name), h('span', { class: 'muted' }, ` ${p.kind}`)), h('span', { class: 'tag' }, p.area)), p.note && h('p', { class: 'muted' }, text(p.note)), cite(p.sources));
  function renderNeedle() {
    const n = cause.needle, known = care.pointsOf(cause), places = n.points.filter(p => !known.includes(p));
    return [sec('ねらい', list(n.aim)), level(n),
      n.caution.length > 0 && h('div', { class: 'note warn' }, h('b', {}, '注意'), list(n.caution)),
      known.length > 0 && sec('使うツボ', h('p', { class: 'muted' }, '研究や教科書で使われたもの。全部を使うわけではない。押すと 3D で寄る。'), h('ul', { class: 'care-points' }, known.map(renderPoint))),
      places.length > 0 && sec('ツボの番号が無い所', h('p', { class: 'muted' }, '患者ごとに場所を探すので、3D には出ない。'), h('ul', { class: 'care-points' }, places.map(renderPlace))),
      sec('刺し方の例', h('p', { class: 'muted' }, '研究で使われた条件。深さは体格と姿勢で変わり、安全を確かめた値ではない。'), n.methods.map(m => h('details', { class: 'evi' }, h('summary', {}, h('b', {}, m.name)), h('p', {}, text(m.detail)), cite(m.sources)))),
      sec('灸', h('div', { dataset: { field: 'moxa' } }, h('p', {}, text(n.moxa.method)), n.moxa.evidence && h('p', { class: 'muted' }, text(n.moxa.evidence)), cite(n.moxa.sources))),
      evidence(n.evidence), n.guidelines.length > 0 && sec('診療ガイドラインの扱い', list(n.guidelines)),
      fold('鍼灸の安全の決まり', [...new Set(care.data.safety.map(s => s.category))].map(c => h('section', {}, h('h4', {}, c), list(care.data.safety.filter(s => s.category === c).map(s => s.text)))), cite([...new Set(care.data.safety.flatMap(s => s.sources))])),
      unsure(n.unverified), cite(n.sources)];
  }
  function pick(code) {
    point = code;
    const at = ui.panel.scrollTop;
    render();
    ui.panel.scrollTop = at;
    if (code) markers.focus(code);
  }

  // ---------- 徒手 ----------
  function renderManual() {
    const m = cause.manual;
    technique ??= m.techniques[0];
    const t = technique;
    return [h('div', { class: 'note outcome plan', id: 'care-legal' }, h('p', {}, h('b', {}, '資格の決まり: '), text(care.data.legal.summary)), h('details', {}, h('summary', {}, 'くわしく'), list(care.data.legal.items.map(i => i.text)), unsure(care.data.legal.unverified), cite([...new Set(care.data.legal.items.flatMap(i => i.sources))]))),
      sec('ねらい', list(m.aim)), level(m),
      m.techniques.length > 1 && h('div', { class: 'chips', role: 'group', 'aria-label': '手技' }, m.techniques.map(x => h('button', { type: 'button', class: 'chip', dataset: { technique: x.id }, 'aria-pressed': String(x === t), onclick: () => { technique = x; render(); } }, x.name))),
      h('section', { dataset: { technique: t.id } }, h('h2', {}, t.name), t.aka && h('p', { class: 'en' }, t.aka), sec('姿勢', h('p', {}, text(t.position))), sec('手順', steps(t.steps, i => player?.goTo(kit.animations[t.animation].frames.findIndex(f => f.step === i)))),
        sec('回数と強さ', h('p', { dataset: { field: 'dose' } }, text(t.dose))), h('div', { class: 'note warn', dataset: { field: 'stop' } }, h('b', {}, '中止する反応: '), text(t.stop)), cite(t.sources)),
      sec('しないこと・慎重にすること', h('ul', { class: 'dots', dataset: { field: 'avoid' } }, m.avoid.map(a => h('li', {}, text(a.text)))), cite([...new Set(m.avoid.flatMap(a => a.sources))])),
      evidence(m.evidence), unsure(m.unverified)];
  }
  /** 「運動の種類/動き」の形の指定から、項目と動きを引く。 */
  function movePath(path) { const [id, moveId] = path.split('/'), l = kit.lessons.find(x => x.id === id); return { lesson: l, move: l?.moves.find(m => m.id === moveId) }; }
  const renderExercise = () => [h('p', { class: 'muted' }, '患者に伝える運動と助言。痛みが強くなるときは止める。'), h('ul', { class: 'care-points' }, cause.exercise.map(x => h('li', { class: 'care-point plain' }, h('p', {}, text(x.text)), x.lessons && h('div', { class: 'chips' }, x.lessons.map(movePath).filter(m => m.move).map(({ lesson: l, move: m }) => h('a', { class: 'chip', href: `#/care/exercise/${l.id}/${m.id}`, onclick: () => { shared.lessonBack = `#/care/${care.id}/${cause.id}`; } }, icon('play'), `動きを見る: ${m.name}`))), x.noMove && h('p', { class: 'muted' }, 'この運動の、動きの見本は無い。'), cite(x.sources)))),
    h('p', { class: 'muted' }, '原因ごとの運動の効果は、まとめていない。運動の種類ごとの効果の確かさは、「動きを見る」の先にある。'), unsure(cause.exerciseUnverified)];

  function render() {
    const body = { needle: renderNeedle, manual: renderManual, exercise: renderExercise }[tab]();
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, `施術: ${care.name}`), h('span', { class: 'row' }, shared.summary && h('a', { class: 'btn quiet', id: 'btn-care-summary', href: shared.summary }, icon('back'), 'まとめ'), h('a', { class: 'btn quiet', id: 'btn-care-back', href: '#/care' }, !shared.summary && icon('back'), '一覧'))),
      h('div', { class: 'segment wide', role: 'tablist' }, TABS.map(([id, label]) => h('button', { type: 'button', role: 'tab', dataset: { care: id }, 'aria-selected': String(tab === id), onclick: () => { tab = id; point = null; render(); ui.panel.scrollTop = 0; } }, label)))),
    h('div', { class: 'panel-body exam', dataset: { cause: cause.id, tab } }, h('div', { class: 'step-head' }, h('h2', { dataset: { field: 'title' } }, name(cause)), h('p', {}, text(cause.about))), renderStop(), body,
      h('p', { class: 'note warn' }, '学習用で、治療の指示ではない。')));
    show3d();
  }

  // ---------- 3D ----------
  function show3d() {
    const t = lesson ? (move?.animation ? move : null) : tab === 'manual' && cause ? technique : null;
    ctx.display.use(t ? moving : display, { exam: Boolean(t) });
    ctx.display.watch(t ? BODY_LAYERS : []);
    kit.body.show(Boolean(t && bodyReady));
    labels.set('exam:target', { show: false });
    if (t) {
      markers.group.visible = false;
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
      kit.body.highlight(t.targets ?? [], kit.animations[t.animation].side ?? null);
      player ??= createPlayer({ stage, labels, body: kit.body, rig: kit.rig, bar: ui.player, onFrame: i => markStep(ui.panel, i) });
      player.start(kit.animations[t.animation], t.steps);
      if (!bodyReady) loadBody();
      return;
    }
    player?.stop();
    replace(ui.player);
    const codes = cause && tab === 'needle' ? care.pointsOf(cause).map(p => p.code) : [];
    markers.show(new Set(codes));
    markers.group.visible = codes.length > 0;
    markers.setActive(point);
    for (const p of data.points) labels.set(`point:${p.code}`, { show: codes.includes(p.code), priority: p.code === point ? 20 : 8 });
    if (!point) stage.home(cause ? 'back' : 'front');
  }
  async function loadBody() {
    const ok = await kit.body.load(BODY_LAYERS);
    if (!active || !ok) return;
    bodyReady = true;
    if (moves()) { kit.body.show(true); player.refresh(); }
  }
  /** いま、動く体を出しているか。 */
  const moves = () => Boolean(lesson ? move?.animation : tab === 'manual' && cause);
  ctx.layers.onLoad(() => { if (active && !bodyReady && moves()) loadBody(); });

  async function setup() {
    if (kit) return true;
    replace(ui.panel, h('div', { class: 'panel-body exam' }, h('p', { role: 'status' }, '施術のデータを読み込んでいます')));
    const [exam, files, extra] = await Promise.all([loadExam(), loadCare(), loadLessons()]);
    if (!exam || !files) return false;
    kit ??= { ...exam, cares: files.map(([symptom, c]) => new Care(symptom, c, data.pointByCode)), lessons: (extra?.lessons ?? []).filter(l => l.group === 'exercise'), lessonSources: new Map((extra?.sources ?? []).map(s => [s.id, s])) };
    return true;
  }
  function renderFailure(retry) {
    replace(ui.panel, head(h('h1', {}, '施術')), h('div', { class: 'panel-body exam' }, h('p', { class: 'note warn', role: 'alert', id: 'care-failed' }, '施術のデータを読み込めなかった。通信の状態を確かめて、もう一度読み込む。'), h('button', { type: 'button', class: 'btn primary', id: 'btn-care-reload', onclick: retry }, icon('reset'), 'もう一度読み込む')));
  }

  return {
    enter() { active = true; },
    leave() {
      active = false;
      left = cause && { cause, top: ui.panel.scrollTop };
      player?.stop();
      kit?.body.show(false);
      ctx.display.watch([]);
      replace(ui.player);
      markers.setActive(null);
      markers.group.visible = false;
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
    },
    async route([id, causeId, moveId]) {
      const mine = ++turn;
      ui.hideDetail();
      const ok = await setup();
      if (!active || mine !== turn) return;
      if (!ok) return renderFailure(() => this.route([id, causeId, moveId]));
      lesson = id === 'exercise' ? kit.lessons.find(l => l.id === causeId) ?? null : null;
      if (lesson) { cause = null; move = lesson.moves.find(m => m.id === moveId) ?? firstMove(lesson); renderLesson(); ui.panel.scrollTop = 0; return; }
      shared.lessonBack = null;
      care = kit.cares.find(c => c.id === id) ?? null;
      const next = care?.byId.get(causeId) ?? null;
      if (next !== cause) { technique = point = null; }
      cause = next;
      if (cause) { render(); ui.panel.scrollTop = left?.cause === cause ? left.top : 0; } else renderIndex();
      left = null;
    },
    refresh3d() {},
    tap(ndc) { const p = cause && tab === 'needle' && markers.pick(ndc); if (p) { pick(p.code); ui.panel.querySelector(`[data-point="${p.code}"]`)?.scrollIntoView({ block: 'center' }); } },
    home() { if (player && moves()) player.home(); else stage.home(cause ? 'back' : 'front'); },
    refocus() { if (point) markers.focus(point); },
    escape() { if (point) pick(null); else if (cause || lesson) go('care'); },
  };
}
