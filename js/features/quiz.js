// クイズ: ツボ・筋肉・骨の、位置から名前（4 択）と、名前から位置（3D を押す）。進行の計算は core/quiz.js。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { focusItem } from '../ui/focus.js';
import { QuizGame, chooseRange } from '../core/quiz.js';
import { filterPoints, isFiltering } from '../core/points.js';

const SUBJECTS = { points: 'ツボ', muscle: '筋肉', bone: '骨' };
const UNIT = { points: '穴', muscle: '件', bone: '件' };

export function createQuiz(ctx) {
  const { data, shared, stage, layers, labels, markers, lines, ui } = ctx;
  const displays = { points: makeDisplay(['skin', 'nerve']), muscle: makeDisplay(['muscle', 'bone']), bone: makeDisplay(['bone']) };
  const setup = { subject: 'points', way: 'name', region: null, useFilter: true };
  /** play は出題中のクイズ。{ subject, way, game, focused } */
  let active = false, play = null;

  // ---------- 出題の範囲 ----------
  const asPoint = p => ({ id: p.code, label: p.name, near: p.region, ja: p.name, kana: p.kana, code: p.code, point: p, parts: [p.code] });
  const asItem = i => ({ id: i.key, label: i.ja, near: i.region, ja: i.ja, kana: i.kana, en: i.en, item: i, parts: i.parts });
  function range() {
    const { subject, region, useFilter } = setup;
    const all = subject === 'points' ? data.points.map(asPoint) : data.anatomy.quizItems(subject).map(asItem);
    const filtered = subject === 'points' && useFilter && isFiltering(shared.filter);
    const chosen = subject !== 'points' ? data.anatomy.quizItems(subject, region).map(asItem)
      : filtered ? filterPoints(data.points, shared.filter, { meridianById: data.meridianById, favorites: shared.favorites }).map(asPoint) : all;
    const { items, small } = chooseRange(chosen, all), unit = UNIT[subject];
    const from = filtered ? 'ツボの画面で絞り込んだ' : region ? '選んだ範囲の' : '全';
    return { items, text: small ? `選んだ範囲が ${chosen.length} ${unit}と少ないため、全 ${all.length} ${unit}から出します` : `${from} ${items.length} ${unit}から出します` };
  }

  // ---------- 始める前 ----------
  function renderSetup() {
    const seg = (label, id, options, value, set) => h('section', {}, h('h2', {}, label), h('div', { class: 'segment wide', style: { 'margin-top': '6px' } }, options.map(([v, l]) =>
      h('button', { type: 'button', dataset: { [id]: v }, 'aria-pressed': String(value === v), onclick: () => { set(v); renderSetup(); show(); } }, l))));
    const r = range();
    const regions = setup.subject === 'points' ? [] : data.anatomy.regions.filter(x => data.anatomy.quizItems(setup.subject, x.id).length);
    ui.hideDetail();
    replace(ui.panel, h('div', { class: 'panel-head' }, h('h1', {}, 'クイズ')),
      h('div', { class: 'quiz' },
        seg('何を覚える', 'subject', Object.entries(SUBJECTS), setup.subject, v => { setup.subject = v; setup.region = null; }),
        seg('答え方', 'way', [['name', '光った所の名前'], ['place', '名前の場所を押す']], setup.way, v => { setup.way = v; }),
        h('section', {}, h('h2', {}, '範囲'),
          regions.length > 0 && h('div', { class: 'chips', style: { 'margin-top': '6px' } }, [[null, 'すべて'], ...regions.map(x => [x.id, x.ja])].map(([v, l]) => h('button', { type: 'button', class: 'chip', dataset: { region: v ?? 'all' }, 'aria-pressed': String(setup.region === v), onclick: () => { setup.region = v; renderSetup(); } }, l))),
          setup.subject === 'points' && isFiltering(shared.filter) && h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'quiz-use-filter', checked: setup.useFilter, onchange: e => { setup.useFilter = e.target.checked; renderSetup(); } }), 'ツボの画面の絞り込みを使う'),
          h('p', { class: 'muted', id: 'quiz-range', style: { 'margin-top': '6px' } }, r.text)),
        h('button', { type: 'button', class: 'btn primary', id: 'btn-quiz-start', onclick: () => begin(r.items) }, 'はじめる')));
  }

  // ---------- 進行 ----------
  function begin(items, only = null) {
    const { subject, way } = play ?? setup;
    play = { subject, way, game: new QuizGame(items, { only }), focused: false };
    update();
  }
  function next() { if (play.game.next()) { play.focused = false; update(); } else end(); }
  function end() { play = null; renderSetup(); show(); }
  function decide(item) {
    play.game.decide(item);
    play.focused = false;
    update();
    document.getElementById('btn-quiz-next')?.focus();
  }
  function update() { render(); show(); }

  // ---------- 出題の画面 ----------
  const name = x => [ruby(x.ja, x.kana), x.code && h('span', { class: 'code' }, x.code)];
  function render() {
    const { game, way, subject } = play;
    ui.hideDetail();
    replace(ui.panel, h('div', { class: 'panel-head' }, h('div', { class: 'row between' }, h('h1', {}, `${SUBJECTS[subject]}のクイズ`), h('span', { class: 'score', id: 'quiz-score' }, `${game.score} / ${game.total}`))),
      h('div', { class: 'quiz' },
        h('p', { class: 'question', id: 'quiz-question' }, way === 'place' ? [name(game.answer), ' はどこ？'] : subject === 'points' ? '点滅しているツボはどれ？' : '光っている所の名前は？'),
        way === 'name' ? renderOptions(game) : !game.done && renderPicking(game),
        game.done && renderResult(game),
        h('div', { class: 'row between' },
          h('button', { type: 'button', class: 'btn quiet', id: 'btn-quiz-focus', onclick: () => look() }, way === 'name' || game.done ? '見える向きに戻す' : '全身に戻す'),
          h('button', { type: 'button', class: game.done ? 'btn primary' : 'btn', id: 'btn-quiz-next', onclick: next }, game.done ? '次の問題' : 'とばす')),
        h('div', { class: 'row' },
          game.canRetry && h('button', { type: 'button', class: 'btn', id: 'btn-quiz-retry', onclick: () => begin(game.items, [...game.wrong.keys()]) }, `まちがえた ${game.wrong.size} 問をもう一度`),
          h('button', { type: 'button', class: 'btn quiet', id: 'btn-quiz-end', onclick: end }, 'クイズをやめる'))));
    ui.panel.scrollTop = 0;
  }
  function renderOptions(game) {
    const { point } = game.answer;
    const option = o => {
      const right = game.done && o.id === game.answer.id, wrong = game.done && o.id === game.picked.id && !right;
      return h('button', { type: 'button', class: `option${right ? ' right' : wrong ? ' wrong' : ''}`, disabled: game.done, dataset: { id: o.id }, onclick: () => decide(o) }, h('span', {}, name(o)), (right || wrong) && h('span', { class: 'mark' }, right ? '正解' : '選んだ答え'));
    };
    return [!game.done && point && h('p', { class: 'muted' }, `ヒント: ${data.meridianById.get(point.meridian).short}・${point.region}・近くの筋肉は${point.muscle}`),
      h('div', { class: 'options', id: 'quiz-options' }, game.question.options.map(option))];
  }
  function renderPicking(game) {
    return h('div', { class: 'row' },
      h('p', { class: 'note', id: 'quiz-picked', style: { flex: '1 1 100%' } }, game.picked ? '色の付いた所を選んでいます。違う所を押すと選び直せます。' : '3D を回して探し、ここだと思う所を押してください。'),
      h('button', { type: 'button', class: 'btn primary', id: 'btn-quiz-decide', disabled: !game.picked, onclick: () => decide() }, 'これで答える'),
      play.subject !== 'points' && h('button', { type: 'button', class: 'btn', id: 'btn-quiz-hide', disabled: !game.picked, onclick: () => { game.hidePicked(); update(); } }, icon('hide'), '選んだ部位を隠す'));
  }
  function renderResult(game) {
    const { answer, picked, right } = game;
    return h('div', { class: `note ${right ? 'ok' : 'danger'}`, id: 'quiz-feedback', role: 'status' },
      h('b', {}, right ? '正解 ' : '残念 '), !right && play.way === 'place' && ['押したのは', name(picked), '。'], '答えは', name(answer), '。',
      answer.en && h('span', { lang: 'en' }, ` ${answer.en}`), answer.point && ` 神経: ${answer.point.nerve}`);
  }

  // ---------- 3D ----------
  function look() {
    if (!play) return;
    const { game, way } = play, { answer } = game;
    if (way === 'place' && !game.done) { stage.home(); play.focused = true; } else if (answer.point) { markers.focus(answer.id); play.focused = true; } else play.focused = focusItem(ctx, answer.item);
  }
  function show() {
    ctx.display.use(displays[play?.subject ?? setup.subject]);
    refresh3d();
    if (play && !play.focused) look();
  }
  function refresh3d() {
    if (!active) return;
    const subject = play?.subject ?? setup.subject;
    lines.update({ visible: false, flow: false, ids: new Set(), dim: new Set() });
    if (subject === 'points') { layers.highlight(null); layers.hide([]); showPoints(); } else { markers.group.visible = false; markers.setActive(null); showParts(subject); }
    for (const p of data.points) {
      const { done, answer, picked } = play?.game ?? {};
      const on = subject === 'points' && Boolean(done) && (p.code === answer.id || p.code === picked.id);
      labels.set(`point:${p.code}`, { show: on, priority: 20 });
      labels.items.get(`point:${p.code}`).el.classList.toggle('active', on && p.code === answer.id);
    }
  }
  function showPoints() {
    const { game, way } = play ?? {};
    markers.group.visible = true;
    const only = !game ? range().items : way === 'place' ? game.items : [game.answer, game.done && game.picked].filter(Boolean);
    markers.show(new Set(only.map(i => i.id)));
    markers.setActive(!game ? null : way === 'name' || game.done ? game.answer.id : game.picked?.id ?? null);
  }
  function showParts(layer) {
    const { game, way } = play ?? {};
    const main = !game ? null : way === 'name' || game.done ? game.answer : game.picked;
    const sub = game?.done && !game.right ? game.picked.parts : [];
    layers.highlight(main ? { layer, main: main.parts, sub } : null);
    layers.hide(!game || game.done ? [] : game.hidden);
  }
  layers.onLoad(() => { if (active) { refresh3d(); if (play && !play.focused) look(); } });

  return {
    enter() { active = true; if (play) render(); else renderSetup(); show(); },
    leave() {
      active = false;
      if (play) play.focused = false;
      markers.setActive(null);
      markers.group.visible = false;
      layers.highlight(null);
      layers.hide([]);
      for (const p of data.points) labels.set(`point:${p.code}`, { show: false });
    },
    route() {},
    refresh3d,
    tap(ndc) {
      if (!play || play.game.done || play.way !== 'place') return;
      const { game, subject } = play;
      const hit = subject === 'points' ? markers.pick(ndc)?.code : layers.pick(ndc, [subject])?.base;
      if (!hit) return;
      const item = game.itemAt(hit);
      if (!item) return ui.status.show('part', h('span', {}, 'そこは今回の出題に含まれていません'), 2500);
      game.pick(item);
      render();
      refresh3d();
    },
    hover() { return null; },
  };
}
