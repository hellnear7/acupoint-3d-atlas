// 検査の動きの再生。コマ送りの計算は core/timeline.js、体の動きは viewer/body.js。
import { h, icon, replace } from '../ui/dom.js';
import { Timeline } from '../core/timeline.js';

const D = Math.PI / 180;

export function createPlayer({ stage, labels, body, rig, bar, onFrame }) {
  let line = null, side = null, lastText = null;
  const hands = [0, 1, 2].map(i => labels.add(`hand:${i}`, h('div', { class: 'hand' }), [[0, 0, 0]]));

  const button = (id, ic, label, act) => h('button', { type: 'button', id, 'aria-label': label, title: label, onclick: act }, icon(ic));
  const playButton = button('btn-play', 'pause', '止める', () => (line.playing ? pause() : play()));
  const count = h('span', { id: 'frame-count', role: 'status' });
  const controls = h('div', { class: 'tools player', role: 'group', 'aria-label': '動きの操作' }, button('btn-frame-back', 'back', '1 コマ戻る', () => step(-1)), playButton, button('btn-frame-next', 'next', '1 コマ進む', () => step(1)), count);

  function sync() {
    const { playing, index, frames } = line;
    replace(playButton, icon(playing ? 'pause' : 'play'));
    playButton.setAttribute('aria-label', playing ? '止める' : '動かす');
    playButton.title = playing ? '止める' : '動かす';
    playButton.dataset.playing = String(playing);
    count.textContent = `${index + 1} / ${frames.length}`;
    onFrame(line.frame.step);
  }
  function show(settled = false) {
    const { view, arrows, hands: notes = [] } = line.frame;
    body.point(arrows);
    hands.forEach((el, i) => { el.textContent = notes[i]?.text ?? ''; });
    look(view);
    sync();
    pose(settled);
  }
  /** コマの終わりの形での位置を中心に見る。狭い画面では、横が切れないように離れる。 */
  function look({ at, turn, tilt, distance }) {
    const { full, posture, table } = line.frame, s = line.state();
    body.set(posture, posture, 1, full, { table });
    const target = body.at(at).toArray();
    body.set(s.from, s.to, s.t, s.pose, { table });
    const { clientWidth: w, clientHeight: hgt } = stage.container;
    stage.flyTo({ target, radius: distance * Math.max(1, 1.5 / (w / hgt)), theta: turn * D, phi: tilt * D });
  }
  function pose() {
    const s = line.state();
    body.set(s.from, s.to, s.t, s.pose, { table: line.frame.table });
    (line.frame.hands ?? []).forEach((n, i) => labels.set(`hand:${i}`, { show: true, priority: 12 - i, at: [body.at(n.at).toArray()] }));
    for (let i = (line.frame.hands ?? []).length; i < hands.length; i++) labels.set(`hand:${i}`, { show: false });
  }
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
    /** 検査の動きを始める。動きを減らす設定の人には、止めた状態で最初のコマを見せる。 */
    start(animation) {
      line = new Timeline(animation, rig);
      side = animation.side;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (calm) line.go(0, { settled: true }); else line.playing = true;
      replace(bar, controls);
      show();
      animate();
    },
    /** 動きの無い手順では、立った体を見せる。 */
    rest() {
      line = null;
      stage.setAnimating('exam', false);
      hands.forEach((el, i) => labels.set(`hand:${i}`, { show: false }));
      body.point([]);
      body.set('stand', 'stand', 1, {});
      replace(bar);
      stage.home('front');
      stage.rotate(0.5, 0);
    },
    stop() { line = null; stage.setAnimating('exam', false); hands.forEach((el, i) => labels.set(`hand:${i}`, { show: false })); },
    goTo, get active() { return Boolean(line); }, get side() { return side; },
  };
}
