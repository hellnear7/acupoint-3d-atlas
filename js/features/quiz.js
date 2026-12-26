// クイズ: ツボ・筋肉・骨の、位置から名前（4 択）と、名前から位置（3D を押す）。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { makeQuestion } from '../core/quiz.js';
import { filterPoints, isFiltering } from '../core/points.js';
import { focusItem, hasSides } from './anatomy.js';

const SUBJECTS = { points: 'ツボ', muscle: '筋肉', bone: '骨' };

export function createQuiz(ctx) {
  const { data, shared, stage, layers, labels, markers, lines, ui } = ctx;
  const displays = { points: makeDisplay(['skin', 'nerve']), muscle: makeDisplay(['muscle', 'bone']), bone: makeDisplay(['bone']) };
  const setup = { subject: 'points', way: 'name', region: null, useFilter: true };
  let game = null, active = false;

  // ---------- 出題の範囲 ----------
  const asPoint = p => ({ id: p.code, label: p.name, near: p.region, ja: p.name, kana: p.kana, code: p.code, point: p });
  const asItem = i => ({ id: i.key, label: i.ja, near: i.region, ja: i.ja, kana: i.kana, en: i.en, item: i });
  const filtered = () => filterPoints(data.points, shared.filter, { meridianById: data.meridianById, favorites: shared.favorites });
  function pool() {
    if (setup.subject === 'points') {
      const some = filtered();
      const usable = setup.useFilter && isFiltering(shared.filter);
      if (usable && some.length >= 4) return { items: some.map(asPoint), text: `ツボの画面で絞り込んだ ${some.length} 穴から出します` };
      return { items: data.points.map(asPoint), text: usable ? `絞り込んだツボが ${some.length} 穴と少ないため、全 ${data.points.length} 穴から出します` : `全 ${data.points.length} 穴から出します` };
    }
    const items = data.anatomy.quizItems(setup.subject, setup.region).map(asItem);
    const all = data.anatomy.quizItems(setup.subject).map(asItem);
    return items.length >= 4 ? { items, text: `${items.length} 件から出します` } : { items: all, text: `選んだ範囲が ${items.length} 件と少ないため、全 ${all.length} 件から出します` };
  }

  // ---------- 始める前 ----------
  function renderSetup() {
    const seg = (label, id, options, value, set) => h('section', {}, h('h2', {}, label), h('div', { class: 'segment wide', style: { 'margin-top': '6px' } }, options.map(([v, l]) =>
      h('button', { type: 'button', dataset: { [id]: v }, 'aria-pressed': String(value === v), onclick: () => { set(v); renderSetup(); show(); } }, l))));
    const p = pool();
    const usable = data.anatomy.regions.filter(r => setup.subject !== 'points' && data.anatomy.quizItems(setup.subject, r.id).length);
    ui.hideDetail();
    replace(ui.panel, h('div', { class: 'panel-head' }, h('h1', {}, 'クイズ')),
      h('div', { class: 'quiz' },
        seg('何を覚える', 'subject', Object.entries(SUBJECTS), setup.subject, v => { setup.subject = v; setup.region = null; }),
        seg('答え方', 'way', [['name', '光った所の名前'], ['place', '名前の場所を押す']], setup.way, v => { setup.way = v; }),
        h('section', {}, h('h2', {}, '範囲'),
          setup.subject === 'points'
            ? isFiltering(shared.filter) && h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'quiz-use-filter', checked: setup.useFilter, onchange: e => { setup.useFilter = e.target.checked; renderSetup(); } }), 'ツボの画面の絞り込みを使う')
            : h('div', { class: 'chips', style: { 'margin-top': '6px' } }, [[null, 'すべて'], ...usable.map(r => [r.id, r.ja])].map(([v, l]) => h('button', { type: 'button', class: 'chip', dataset: { region: v ?? 'all' }, 'aria-pressed': String(setup.region === v), onclick: () => { setup.region = v; renderSetup(); } }, l))),
          h('p', { class: 'muted', id: 'quiz-range', style: { 'margin-top': '6px' } }, p.text)),
        h('button', { type: 'button', class: 'btn primary', id: 'btn-quiz-start', onclick: () => begin(p.items) }, 'はじめる')));
  }

  // ---------- 出題 ----------
  function begin(items, only = null) {
    game = { subject: setup.subject, way: setup.way, items, queue: only, score: 0, total: 0, wrong: new Map(), q: null, chosen: null, done: false, hidden: [] };
    next();
  }
  function next() {
    let q;
    if (game.queue) {
      const id = game.queue.shift();
      if (!id) { game = null; renderSetup(); show(); return; }
      q = makeQuestion(game.items, { answerId: id });
    } else q = makeQuestion(game.items, { exclude: game.q?.answer.id });
    Object.assign(game, { q, chosen: null, done: false, hidden: [], focused: false });
    render();
    show();
  }
  function decide(id) {
    if (game.done) return;
    const { answer } = game.q;
    const right = id === answer.id;
    Object.assign(game, { chosen: id, done: true });
    game.total += 1;
    if (right) { game.score += 1; game.wrong.delete(answer.id); } else game.wrong.set(answer.id, answer);
    render();
    show();
    document.getElementById('btn-quiz-next')?.focus();
  }

  function render() {
    const { q, way, subject, done, chosen } = game;
    const a = q.answer;
    const name = x => [ruby(x.ja, x.kana), x.code && h('span', { class: 'code' }, x.code)];
    const picked = chosen && game.items.find(i => i.id === chosen);
    ui.hideDetail();
    replace(ui.panel, h('div', { class: 'panel-head' }, h('div', { class: 'row between' }, h('h1', {}, `${SUBJECTS[subject]}のクイズ`), h('span', { class: 'score', id: 'quiz-score' }, `${game.score} / ${game.total}`))),
      h('div', { class: 'quiz' },
        h('p', { class: 'question', id: 'quiz-question', dataset: { answer: done ? a.id : '' } }, way === 'name' ? (subject === 'points' ? '点滅しているツボはどれ？' : '光っている所の名前は？') : [name(a), ' はどこ？']),
        way === 'name' && !done && subject === 'points' && h('p', { class: 'muted' }, `ヒント: ${data.meridianById.get(a.point.meridian).short}・${a.point.region}・近くの筋肉は${a.point.muscle}`),
        way === 'name'
          ? h('div', { class: 'options', id: 'quiz-options' }, q.options.map(o => {
            const right = done && o.id === a.id, wrong = done && o.id === chosen && !right;
            return h('button', { type: 'button', class: `option${right ? ' right' : wrong ? ' wrong' : ''}`, disabled: done, dataset: { id: o.id }, onclick: () => decide(o.id) }, h('span', {}, name(o)), (right || wrong) && h('span', { class: 'mark' }, right ? '正解' : '選んだ答え'));
          }))
          : !done && h('div', { class: 'row' },
            h('p', { class: 'note', id: 'quiz-picked', style: { flex: '1 1 100%' } }, chosen ? '色の付いた所を選んでいます。違う所を押すと選び直せます。' : '3D を回して探し、ここだと思う所を押してください。'),
            h('button', { type: 'button', class: 'btn primary', id: 'btn-quiz-decide', disabled: !chosen, onclick: () => decide(chosen) }, 'これで答える'),
            subject !== 'points' && h('button', { type: 'button', class: 'btn', id: 'btn-quiz-hide', disabled: !chosen, onclick: () => { game.hidden.push(...picked.item.parts); game.chosen = null; render(); show(); } }, icon('hide'), '選んだ部位を隠す')),
        done && h('div', { class: `note ${chosen === a.id ? 'ok' : 'danger'}`, id: 'quiz-feedback', role: 'status' },
          h('b', {}, chosen === a.id ? '正解 ' : '残念 '), chosen !== a.id && way === 'place' && picked && [`押したのは`, name(picked), '。'], '答えは', name(a), '。',
          a.en && h('span', { lang: 'en' }, ` ${a.en}`), a.point && ` 神経: ${a.point.nerve}`),
        h('div', { class: 'row between' },
          h('button', { type: 'button', class: 'btn quiet', id: 'btn-quiz-focus', onclick: () => look(true) }, way === 'name' || done ? '見える向きに戻す' : '全身に戻す'),
          h('button', { type: 'button', class: done ? 'btn primary' : 'btn', id: 'btn-quiz-next', onclick: next }, done ? '次の問題' : 'とばす')),
        h('div', { class: 'row' },
          game.wrong.size > 0 && done && h('button', { type: 'button', class: 'btn', id: 'btn-quiz-retry', onclick: () => begin(game.items, [...game.wrong.keys()]) }, `まちがえた ${game.wrong.size} 問をもう一度`),
          h('button', { type: 'button', class: 'btn quiet', id: 'btn-quiz-end', onclick: () => { game = null; renderSetup(); show(); } }, 'クイズをやめる'))));
    ui.panel.scrollTop = 0;
  }

  // ---------- 3D ----------
  function look(force = false) {
    if (!game) return;
    if (game.focused && !force) return;
    const { answer } = game.q;
    if (game.way === 'place' && !game.done) { stage.view('front'); game.focused = true; return; }
    if (answer.point) { markers.focus(answer.id); game.focused = true; } else game.focused = focusItem(ctx, answer.item, hasSides(layers, answer.item) ? 'l' : null);
  }
  function show() {
    const subject = game?.subject ?? setup.subject;
    ctx.display.use(displays[subject]);
    if (game?.done) game.focused = false;
    refresh3d();
    look();
  }
  function refresh3d() {
    if (!active) return;
    const subject = game?.subject ?? setup.subject;
    const points = subject === 'points';
    const { q, way, done, chosen } = game ?? {};
    markers.group.visible = points;
    if (points) {
      const only = game && way === 'name' ? new Set(done && chosen ? [q.answer.id, chosen] : [q.answer.id]) : new Set((game ? game.items : pool().items).map(i => i.id));
      markers.show(only);
      markers.setActive(game ? (done || way === 'name' ? q.answer.id : chosen) : null);
    } else markers.setActive(null);
    for (const p of data.points) {
      const on = points && Boolean(done) && (p.code === q.answer.id || p.code === chosen);
      labels.set(`point:${p.code}`, { show: on, priority: 20 });
      labels.items.get(`point:${p.code}`).el.classList.toggle('active', on && p.code === q.answer.id);
    }
    lines.update({ visible: false, flow: false, ids: new Set(), dim: new Set() });
    const parts = id => (id ? game.items.find(i => i.id === id).item.parts : []);
    if (!points && game) {
      const main = way === 'name' || done ? q.answer.item.parts : parts(chosen);
      const sub = done && chosen !== q.answer.id ? parts(chosen) : [];
      layers.highlight(main.length ? { layer: subject, main, sub } : null);
      layers.hide(done ? [] : game.hidden);
    } else { layers.highlight(null); layers.hide([]); }
  }
  layers.onLoad(() => { if (active) { refresh3d(); look(); } });

  return {
    enter() { active = true; if (game) render(); else renderSetup(); show(); },
    leave() {
      active = false;
      markers.setActive(null);
      markers.group.visible = false;
      layers.highlight(null);
      layers.hide([]);
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
    },
    route() {},
    refresh3d,
    tap(ndc) {
      if (!game || game.done || game.way !== 'place') return;
      if (game.subject === 'points') { const p = markers.pick(ndc); if (p) { game.chosen = p.code; render(); refresh3d(); } return; }
      const hit = layers.pick(ndc, [game.subject]);
      if (!hit) return;
      // まとまりで出題しているものは、含まれる部品のどれを押してもよい
      const { answer } = game.q;
      const choice = answer.item.parts.includes(hit.base) ? answer : game.items.find(i => i.item.parts.includes(hit.base));
      if (!choice) { ui.status.show('part', h('span', {}, 'そこは今回の出題に含まれていません'), 2500); return; }
      game.chosen = choice.id;
      render();
      refresh3d();
    },
    hover() { return null; },
  };
}
