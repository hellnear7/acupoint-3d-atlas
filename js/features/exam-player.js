// 検査の動きの再生。コマ送りの計算は core/timeline.js、体の動きは viewer/body.js。
import { h, icon, replace } from '../ui/dom.js';
import { Timeline } from '../core/timeline.js';

const D = Math.PI / 180;
/** 3D の上の札の種類。だれの動きか、何を確かめるのか。 */
const SELF = '#7fd0f7';
const WHO = { op: '施術者', self: '本人', ask: '確かめる', spot: '' };

/** 狭い画面では、手の札が体を隠すので 1 つにする。 */
const narrow = matchMedia('(max-width: 719.98px)');

let players = 0;

export function createPlayer({ stage, labels, body, rig, bar, onFrame }) {
  let line = null, steps = [], side = null, title = null;
  // 札の名前は、再生するもの（検査・施術）ごとに分ける。同じ名前だと、あとから作ったほうに置きかわり、前の札が消せずに残る
  const own = `hand:${++players}`;
  const hands = [0, 1, 2].map(i => labels.add(`${own}:${i}`, h('div', { class: 'hand' }), [[0, 0, 0]]));

  const button = (id, ic, label, act) => h('button', { type: 'button', id, 'aria-label': label, title: label, onclick: act }, icon(ic));
  const playButton = button('btn-play', 'pause', '止める', () => (line.playing ? pause() : play()));
  const count = h('span', { id: 'frame-count', role: 'status' });
  const caption = h('p', { class: 'caption', id: 'frame-caption' });
  const controls = h('div', { class: 'tools player', role: 'group', 'aria-label': '動きの操作' }, button('btn-frame-back', 'back', '1 コマ戻る', () => step(-1)), playButton, button('btn-frame-next', 'next', '1 コマ進む', () => step(1)), count, h('button', { type: 'button', id: 'btn-exam-view', onclick: home }, '向きを戻す'));

  const handsOf = frame => (frame.hands ?? []).filter((n, i) => i < (narrow.matches && n.who !== 'spot' ? 1 : hands.length));
  function sync() {
    const { playing, index, frames } = line;
    replace(playButton, icon(playing ? 'pause' : 'play'));
    playButton.setAttribute('aria-label', playing ? '止める' : '動かす');
    playButton.title = playing ? '止める' : '動かす';
    playButton.dataset.playing = String(playing);
    count.textContent = `${index + 1} / ${frames.length}`;
    const { step } = line.frame;
    replace(caption, title && h('span', { class: 'what' }, `${title}　`), h('b', {}, `${step + 1} `), steps[step], h('span', { class: 'model' }, '動きは模式'));
    onFrame(step);
  }
  function show() {
    const { view, arrows } = line.frame, notes = handsOf(line.frame);
    body.point(arrows?.map(a => ({ ...a, color: a.who === 'self' ? SELF : undefined })));
    body.focusSide(line.frame.side ?? side);
    body.drop(line.frame.plumb ?? null);
    hands.forEach((el, i) => { const n = notes[i]; el.dataset.who = n?.who ?? ''; el.dataset.aside = n?.aside ?? ''; replace(el, n && WHO[n.who] && h('b', {}, WHO[n.who]), n?.text); });
    sync();
    measure();
    look(view);
    pose();
  }
  /** コマの終わりの形での位置を中心に見る。横が狭いときは離れ、下の説明とボタンに隠れる分だけ上へ寄せる。 */
  function look({ at, turn, tilt, distance }) {
    const { full, posture, table } = line.frame, s = line.state();
    body.set(posture, posture, 1, full, { table });
    const target = body.at(at).toArray();
    body.set(s.from, s.to, s.t, s.pose, { table });
    const { clientWidth: w, clientHeight: hgt } = stage.container;
    const covered = Math.min(0.45, labels.bottom / hgt), theta = turn * D, phi = tilt * D;
    const radius = distance * Math.max(1 + covered * 0.6, 1.5 / (w / hgt)), down = radius * stage.halfHeight * covered;
    // カメラの上向きの逆へ、見る中心をずらす
    const up = [-Math.cos(phi) * Math.sin(theta), Math.sin(phi), -Math.cos(phi) * Math.cos(theta)];
    stage.flyTo({ target: target.map((v, i) => v - up[i] * down), radius, theta, phi });
  }
  /** 説明とボタンの高さだけ、札を置く場所を空ける。 */
  function measure() { labels.bottom = bar.childElementCount ? stage.container.getBoundingClientRect().bottom - bar.getBoundingClientRect().top : 0; }
  function home() { if (line) look(line.frame.view); else stage.home('front'); }
  /** 札を上に置くと、同じ所の矢印を隠すか。 */
  const covers = n => (line.frame.arrows ?? []).some(a => a.at === n.at && (a.push ? a.dir[1] < -0.3 : a.dir[1] > 0.3));
  function pose() {
    const s = line.state();
    body.set(s.from, s.to, s.t, s.pose, { table: line.frame.table });
    const notes = handsOf(line.frame);
    notes.forEach((n, i) => labels.set(`${own}:${i}`, { show: true, priority: 12 - i, below: covers(n), aside: n.aside, at: [body.at(n.at).toArray()] }));
    for (let i = notes.length; i < hands.length; i++) labels.set(`${own}:${i}`, { show: false });
  }
  /** 今のコマを、姿勢・矢印・札まで描き直す。 */
  function refresh() { if (line) { show(); animate(); } }
  function play() { const from = line.index; line.play(); if (line.index !== from) show(); else sync(); animate(); }
  function pause() { line.pause(); sync(); animate(); }
  function step(d) { goTo(line.index + d); }
  function goTo(i) { line.pause(); line.go(i); show(); animate(); }
  function animate() {
    const moving = Boolean(line?.moving);
    stage.setAnimating('exam', moving);
    stage.container.dataset.motion = moving ? 'moving' : 'still';
  }

  stage.onFrame((t, dt) => {
    if (!line?.moving) return;
    if (line.tick(dt)) show();
    pose();
    animate();
  });

  return {
    controls,
    /** 検査の動きを始める。name は、動きが一覧から離れた所に出る画面で、何の動きかを添えるとき。動きを減らす設定の人には、止めた状態で最初のコマを見せる。 */
    start(animation, texts, { title: name = null } = {}) {
      steps = texts;
      title = name;
      side = animation.side ?? null;
      line = new Timeline(animation, rig);
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (calm) line.go(0, { settled: true }); else line.playing = true;
      replace(bar, caption, controls);
      show();
      animate();
    },
    /** 動きの無い手順では、立った体を見せる。target を渡すと、その場所へ寄る。 */
    rest(target = null) {
      line = null;
      stage.setAnimating('exam', false);
      hands.forEach((el, i) => labels.set(`${own}:${i}`, { show: false }));
      body.point([]);
      body.drop(null);
      body.set('stand', 'stand', 1, {});
      replace(bar);
      measure();
      if (target?.view) {
        const { at, turn, tilt, distance } = target.view;
        stage.flyTo({ target: body.at(at).toArray(), radius: distance, theta: turn * D, phi: tilt * D });
      } else { stage.home('front'); stage.rotate(0.5, 0); }
    },
    stop() { line = null; labels.bottom = 0; stage.setAnimating('exam', false); hands.forEach((el, i) => labels.set(`${own}:${i}`, { show: false })); },
    goTo,
    home,
    refresh,
  };
}
