// クイズ: ツボ・筋肉・骨の、位置から名前（4 択）と、名前から位置（3D を押す）。進行の計算は core/quiz.js。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { makeDisplay } from '../ui/display.js';
import { focusItem, defaultSide } from '../ui/focus.js';
import { QuizGame } from '../core/quiz.js';
import { filterPoints, isFiltering, inTiers } from '../core/points.js';
import { tierSwitch } from '../ui/tiers.js';

const SUBJECTS = { points: 'ツボ', muscle: '筋肉', bone: '骨' };
const UNIT = { points: '穴', muscle: '件', bone: '件' };

export function createQuiz(ctx) {
  const { data, shared, stage, layers, labels, markers, lines, ui } = ctx;
  const displays = { points: makeDisplay(['skin', 'nerve']), muscle: makeDisplay(['muscle', 'bone']), bone: makeDisplay(['bone']) };
  const setup = { subject: 'points', way: 'name', region: null, useFilter: true };
  /** play は出題中のクイズ。{ subject, way, game, focused, finished } */
  let active = false, play = null;

  for (const key of ['answer', 'picked']) labels.add(`quiz:${key}`, h('div', { class: key === 'answer' ? 'active' : '' }), [[0, 0, 0]]);

  // ---------- 出題の範囲 ----------
  const asPoint = p => ({ id: p.code, label: p.name, near: p.region, ja: p.name, kana: p.kana, code: p.code, point: p, parts: [p.code] });
  const asItem = i => ({ id: i.key, label: i.ja, near: i.region, ja: i.ja, kana: i.kana, en: i.en, item: i, parts: i.parts });
  function range() {
    const { subject, region, useFilter } = setup;
    const all = subject === 'points' ? data.points.filter(p => inTiers(p, shared.tiers)).map(asPoint) : data.anatomy.quizItems(subject).map(asItem);
    const filtered = subject === 'points' && useFilter && isFiltering(shared.filter);
    const items = subject !== 'points' ? data.anatomy.quizItems(subject, region).map(asItem)
      : filtered ? filterPoints(data.points, shared.filter, { meridianById: data.meridianById, favorites: shared.favorites, tiers: shared.tiers }).map(asPoint) : all;
    const unit = UNIT[subject];
    if (!all.length) return { items: [], others: [], text: '出すツボがすべてオフになっています。どれかをオンにしてください' };
    if (!items.length) {
      const off = filterPoints(data.points, shared.filter, { meridianById: data.meridianById, favorites: shared.favorites }).length;
      return { items: all, others: [], text: `${off ? `絞り込んだツボは、オフの分け方に ${off} 穴あります。ここでは、` : '絞り込んだツボが無いため、'}全 ${all.length} ${unit}から出します` };
    }
    const from = filtered ? 'ツボの画面で絞り込んだ' : region ? '選んだ範囲の' : '全';
    // 名指しの絞り込みでは、分け方がオフのツボも出る。スイッチが効いていないように見えないよう、数を添える
    const off = filtered ? items.filter(i => !inTiers(i.point, shared.tiers)).length : 0;
    return { items, others: all.filter(a => !items.some(i => i.id === a.id)), text: `${from} ${items.length} ${unit}から出します${off ? `（オフの分け方の ${off} 穴を含む）` : ''}` };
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
        seg('答え方', 'way', [['name', '光った所の名前を選ぶ'], ['place', '3D で場所を押す']], setup.way, v => { setup.way = v; }),
        h('section', {}, h('h2', {}, '範囲'),
          regions.length > 0 && h('div', { class: 'chips', style: { 'margin-top': '6px' } }, [[null, 'すべて'], ...regions.map(x => [x.id, x.ja])].map(([v, l]) => h('button', { type: 'button', class: 'chip', dataset: { region: v ?? 'all' }, 'aria-pressed': String(setup.region === v), onclick: () => { setup.region = v; renderSetup(); } }, l))),
          setup.subject === 'points' && tierSwitch({ points: data.points, tiers: shared.tiers, onToggle: id => { ctx.toggleTier(id); renderSetup(); show(); } }),
          setup.subject === 'points' && isFiltering(shared.filter) && h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'quiz-use-filter', checked: setup.useFilter, onchange: e => { setup.useFilter = e.target.checked; renderSetup(); } }), 'ツボの画面の絞り込みを使う')),
        h('div', { class: 'sticky-actions' }, h('p', { class: 'muted', id: 'quiz-range' }, r.text),
          h('button', { type: 'button', class: 'btn primary', id: 'btn-quiz-start', disabled: !r.items.length, onclick: () => begin(r) }, 'はじめる'))));
  }

  // ---------- 進行 ----------
  function begin({ items, others }, only = null) {
    const { subject, way } = play ?? setup;
    play = { subject, way, game: new QuizGame(items, { others, only }), focused: false, finished: false };
    update();
  }
  function next() { if (play.game.next()) { play.focused = false; update(); } else finish(); }
  /** 1 問でも答えていれば、結果を見せてから終わる。 */
  function finish() { if (play.game.total === 0) return quit(); play.finished = true; update(); }
  function quit() { play = null; renderSetup(); show(); }
  function answered() {
    play.focused = false;
    update();
    document.getElementById('btn-quiz-next')?.focus();
  }
  const decide = item => { play.game.decide(item); if (play.game.done) answered(); };
  const giveUp = () => { play.game.giveUp(); answered(); };
  const retry = () => begin(play.game, [...play.game.wrong.keys()]);
  function update() { play.finished ? renderFinish() : render(); show(); }

  // ---------- 出題の画面 ----------
  const name = x => [ruby(x.ja, x.kana), x.code && h('span', { class: 'code' }, x.code)];
  const button = (id, label, act, { primary = false, disabled = false, ic = null } = {}) => h('button', { type: 'button', class: `btn${primary ? ' primary' : ''}`, id, disabled, onclick: act }, ic && icon(ic), label);
  const head = game => h('div', { class: 'panel-head' }, h('div', { class: 'row between' }, h('h1', {}, `${SUBJECTS[play.subject]}のクイズ`),
    h('span', { class: 'row' }, !play.finished && h('span', { class: 'muted', id: 'quiz-left' }, `残り ${game.left + (game.done ? 0 : 1)} 問`), h('span', { class: 'score' }, '正解 ', h('span', { id: 'quiz-score' }, `${game.score} / ${game.total}`), ' 問'))));

  function render() {
    const { game, way, subject } = play;
    ui.hideDetail();
    replace(ui.panel, head(game),
      h('div', { class: 'quiz' },
        h('p', { class: 'question', id: 'quiz-question' }, way === 'place' ? [name(game.answer), ' はどこ？'] : subject === 'points' ? '点滅しているツボはどれ？' : '光っている所の名前は？'),
        way === 'name' ? renderOptions(game) : !game.done && renderPicking(game),
        game.done && renderResult(game),
        h('div', { class: 'row between' },
          h('button', { type: 'button', class: 'btn quiet', id: 'btn-quiz-focus', onclick: () => look() }, way === 'name' || game.done ? '見える向きに戻す' : '全身に戻す'),
          game.done ? button('btn-quiz-next', game.left === 0 ? '結果を見る' : '次の問題', next, { primary: true }) : button('btn-quiz-giveup', '分からない（答えを見る）', giveUp)),
        h('button', { type: 'button', class: 'btn quiet', id: 'btn-quiz-end', onclick: finish }, 'クイズをやめる')));
    ui.panel.scrollTop = 0;
  }
  function renderOptions(game) {
    const { point } = game.answer;
    const option = o => {
      const right = game.done && o.id === game.answer.id, wrong = game.done && o.id === game.picked?.id && !right;
      return h('button', { type: 'button', class: `option${right ? ' right' : wrong ? ' wrong' : ''}`, disabled: game.done, dataset: { id: o.id }, onclick: () => decide(o) }, h('span', {}, name(o)), (right || wrong) && h('span', { class: 'mark' }, right ? '正解' : '選んだ答え'));
    };
    return [!game.done && point && h('p', { class: 'muted' }, `ヒント: ${data.meridianById.get(point.meridian).short}・${point.region}・近くの筋肉は${point.muscle}`),
      h('div', { class: 'options', id: 'quiz-options' }, game.options.map(option))];
  }
  function renderPicking(game) {
    const { picked } = game;
    const say = !picked ? '3D を回して探し、ここだと思う所を押してください。' : picked.outside ? `そこは今回の出題に含まれていません。${play.subject === 'points' ? '' : '隠すと、下にあるものを押せます。'}` : '色の付いた所を選んでいます。違う所を押すと選び直せます。';
    return h('div', { class: 'row' }, h('p', { class: 'note', id: 'quiz-picked', style: { flex: '1 1 100%' } }, say),
      button('btn-quiz-decide', 'これで答える', () => decide(), { primary: true, disabled: !game.canDecide }),
      play.subject !== 'points' && button('btn-quiz-hide', '選んだ部位を隠す', () => { game.hidePicked(); update(); }, { disabled: !picked, ic: 'hide' }));
  }
  function renderResult(game) {
    const { answer, picked, right } = game;
    return h('div', { class: `note ${right ? 'ok' : 'danger'}`, id: 'quiz-feedback', role: 'status' },
      picked && h('b', {}, right ? '正解 ' : '残念 '), picked && !right && play.way === 'place' && ['押したのは', name(picked), '。'], '答えは', name(answer), '。',
      answer.en && h('span', { lang: 'en' }, ` ${answer.en}`), answer.point && ` 神経: ${answer.point.nerve}`,
      picked && !right && play.way === 'place' && h('div', { class: 'row', style: { 'margin-top': '8px' } }, button('btn-quiz-look-picked', '押した所を見る', () => lookAt(picked)), button('btn-quiz-look-answer', '正解の所を見る', () => lookAt(answer))));
  }
  function renderFinish() {
    const { game } = play, wrong = [...game.wrong.values()];
    ui.hideDetail();
    replace(ui.panel, head(game), h('div', { class: 'quiz', id: 'quiz-finish' },
      h('p', { class: 'question' }, `${game.total} 問のうち ${game.score} 問正解`),
      wrong.length > 0 ? h('section', {}, h('h2', {}, 'もう一度覚えたいもの'), h('ul', { class: 'chips', style: { 'margin-top': '8px' } }, wrong.map(w => h('li', {}, h('a', { class: 'chip', href: w.point ? `#/points/${w.id}` : `#/anatomy/${w.id}` }, ruby(w.ja, w.kana)))))) : h('p', {}, 'まちがえた問題はありません。'),
      h('div', { class: 'row' }, wrong.length > 0 && button('btn-quiz-retry', `まちがえた ${wrong.length} 問をもう一度`, retry, { primary: true }), button('btn-quiz-setup', '範囲を選び直す', quit))));
    ui.panel.scrollTop = 0;
  }

  // ---------- 3D ----------
  /** 選んだ答えは、押した側を見る。 */
  const sideOf = x => (x === play.game.picked && x.side) || defaultSide(layers, x.item);
  const lookAt = x => { if (x.point) { markers.focus(x.id); return true; } return focusItem(ctx, x.item, sideOf(x)); };
  function look() {
    if (!play) return;
    const { game, way } = play;
    if (way === 'place' && !game.done) { stage.home(); play.focused = true; } else play.focused = lookAt(game.answer);
  }
  function show() {
    ctx.display.use(displays[play?.subject ?? setup.subject]);
    refresh3d();
    if (play && !play.focused) look();
  }
  function refresh3d() {
    if (!active) return;
    const subject = play?.subject ?? setup.subject, game = play?.game;
    lines.update({ visible: false, flow: false, ids: new Set(), dim: new Set() });
    if (subject === 'points') { layers.highlight(null); layers.hide([]); showPoints(); } else { markers.group.visible = false; markers.setActive(null); showParts(subject); }
    for (const [key, x, word] of [['answer', game?.answer, '正解'], ['picked', game?.right ? null : game?.picked, '選んだ答え']]) nameTag(key, game?.done ? x : null, word);
    // 部位を隠したまま正解を探し続けないように、隠した数と戻す操作を出しておく
    ui.status.show('hidden', Boolean(game && !game.done && game.hidden.length) && [h('span', {}, game.hidden.length === 1 ? `${game.hidden[0].ja}を隠しています` : `${game.hidden.length} 件を隠しています`), h('button', { type: 'button', id: 'btn-unhide', onclick: () => { game.unhide(); update(); } }, 'すべて戻す')]);
    ui.status.show('decide', Boolean(game && play.way === 'place' && game.canDecide) && h('button', { type: 'button', onclick: () => decide() }, 'これで答える'));
  }
  function nameTag(key, x, word) {
    if (!x) return labels.set(`quiz:${key}`, { show: false });
    let at;
    if (x.point) at = markers.byCode.get(x.id).at;
    else {
      const box = layers.box(x.item.kind, x.parts, sideOf(x));
      if (!box) return labels.set(`quiz:${key}`, { show: false });
      at = [[(box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2]];
    }
    replace(labels.items.get(`quiz:${key}`).el, `${word} `, ruby(x.ja, x.kana));
    labels.set(`quiz:${key}`, { show: true, priority: key === 'answer' ? 20 : 19, at });
  }
  function showPoints() {
    const { game, way } = play ?? {};
    markers.group.visible = true;
    const only = !game ? range().items : way === 'place' && !game.done ? [...game.items, ...game.others] : [game.answer, game.picked].filter(Boolean);
    markers.show(new Set(only.map(i => i.id)));
    markers.setActive(!game ? null : way === 'name' || game.done ? game.answer.id : game.picked?.id ?? null);
  }
  function showParts(layer) {
    const { game, way } = play ?? {};
    const main = !game ? null : way === 'name' || game.done ? game.answer : game.picked;
    const sub = game?.done && game.picked && !game.right ? game.picked.parts : [];
    // 仮に押しただけのときは、選び直せるように、まわりを薄くしない
    layers.highlight(main ? { layer, main: main.parts, sub, fade: way === 'name' || game.done } : null);
    layers.hide(!game || game.done ? [] : game.hiddenParts);
  }
  layers.onLoad(() => { if (active) { refresh3d(); if (play && !play.focused) look(); } });

  return {
    enter() { active = true; if (!play) renderSetup(); else if (play.finished) renderFinish(); else render(); show(); },
    leave() {
      active = false;
      if (play) play.focused = false;
      markers.setActive(null);
      markers.group.visible = false;
      layers.highlight(null);
      layers.hide([]);
      for (const key of ['answer', 'picked']) labels.set(`quiz:${key}`, { show: false });
      for (const key of ['hidden', 'decide']) ui.status.show(key, null);
    },
    route() {},
    refresh3d,
    tap(ndc) {
      if (!play || play.finished || play.game.done || play.way !== 'place') return;
      const { game, subject } = play;
      const part = subject === 'points' ? null : layers.pick(ndc, [subject]);
      const hit = part?.base ?? (subject === 'points' ? markers.pick(ndc)?.code : null);
      if (!hit) return;
      const outside = () => (subject === 'points' ? asPoint(data.pointByCode.get(hit)) : asItem(data.anatomy.fromPart(subject, hit)));
      const inside = game.itemAt(hit);
      game.pick({ ...(inside ?? outside()), side: part?.side ?? null, outside: !inside });
      render();
      refresh3d();
    },
    hover() { return null; },
  };
}
