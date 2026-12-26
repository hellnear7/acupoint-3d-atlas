// 図を大きく見る窓。目立たせた所が見える大きさと位置に合わせる。指・スクロール・＋−でも動かせる。
import { h, icon } from './dom.js';

/** 元の図の何倍で開くか。＋−の 1 回分。いちばん大きくしたときの倍率。 */
const GROW = 1.6, STEP = 1.3, MOST = 2.2;
/** 目立たせた所のまわりに空ける幅（px）。 */
const PAD = 14;

/**
 * 図を動かして見る枠。ratio は図の幅 ÷ 高さ、base は元の画面での図の幅（px）。
 * frame に見せたい部品を渡すと、全部が見える所へ動かす。入りきらないときは、元の図の大きさまで縮め、それでも入らなければ先頭を見せる。
 * 部品は { el, shift }。shift は、これから動く幅（図の単位）で、動き終わった所で合わせるために使う。
 */
export function makePane(picture, { ratio, base, calm }) {
  let zoom = 1, latest = [];
  const pan = h('div', { class: 'fig-pan', tabIndex: 0, role: 'group', 'aria-label': '図。指やスクロールで動かせる' }, picture);
  const whole = () => Math.min(pan.clientWidth, pan.clientHeight * ratio), usual = () => Math.max(whole(), base * GROW) * zoom;
  const size = width => { picture.style.width = `${Math.max(whole(), width)}px`; };
  /** 部品を全部囲む四角。枠の左上から数える。 */
  function around(parts) {
    const k = picture.getBoundingClientRect().width / picture.viewBox.baseVal.width;
    const all = parts.map(({ el, shift: [x, y] }) => { const r = el.getBoundingClientRect(); return { empty: !r.width && !r.height, left: r.left + x * k, right: r.right + x * k, top: r.top + y * k, bottom: r.bottom + y * k }; }).filter(r => !r.empty);
    if (!all.length) return null;
    const o = pan.getBoundingClientRect(), edge = (pick, key) => pick(...all.map(r => r[key]));
    return { left: edge(Math.min, 'left') - o.left - PAD, top: edge(Math.min, 'top') - o.top - PAD, right: edge(Math.max, 'right') - o.left + PAD, bottom: edge(Math.max, 'bottom') - o.top + PAD };
  }
  function frame(parts) {
    const opening = !picture.style.width;
    latest = parts.map(({ el }) => ({ el, shift: [0, 0] }));
    if (!pan.clientWidth) return;
    const before = picture.getBoundingClientRect().width;
    size(usual());
    let box = around(parts);
    if (box) {
      const over = Math.max((box.right - box.left) / pan.clientWidth, (box.bottom - box.top) / pan.clientHeight);
      if (over > 1) { size(Math.max(base, usual() / over)); box = around(parts); }
    }
    if (opening) pan.scrollLeft = (pan.scrollWidth - pan.clientWidth) / 2;
    if (opening && box) box = around(parts);
    if (!box || (box.left >= 0 && box.top >= 0 && box.right <= pan.clientWidth && box.bottom <= pan.clientHeight)) return;
    const jump = calm || opening || Math.abs(picture.getBoundingClientRect().width - before) > 1;
    // 入るときは真ん中に、入らないときは先頭をそろえる
    const place = (from, to, room) => (to - from > room ? from : (from + to - room) / 2);
    pan.scrollTo({ left: pan.scrollLeft + place(box.left, box.right, pan.clientWidth), top: pan.scrollTop + place(box.top, box.bottom, pan.clientHeight), behavior: jump ? 'instant' : 'smooth' });
  }
  /** 真ん中に見えている所を動かさずに、大きさを変える。 */
  function resize(by) {
    const now = picture.getBoundingClientRect().width, center = [(pan.scrollLeft + pan.clientWidth / 2) / pan.scrollWidth, (pan.scrollTop + pan.clientHeight / 2) / pan.scrollHeight];
    size(Math.min(now * by, base * GROW * MOST));
    zoom = picture.getBoundingClientRect().width / (usual() / zoom);
    pan.scrollLeft = center[0] * pan.scrollWidth - pan.clientWidth / 2;
    pan.scrollTop = center[1] * pan.scrollHeight - pan.clientHeight / 2;
  }
  const button = (id, name, by) => h('button', { type: 'button', class: 'btn', dataset: { fig: id }, 'aria-label': name, onclick: () => resize(by) }, icon(id));
  // 開いたときと、画面の向きや大きさが変わったときに合わせ直す
  new ResizeObserver(() => frame(latest)).observe(pan);
  return { el: h('div', { class: 'fig-pane' }, pan), tools: [button('minus', '小さくする', 1 / STEP), button('plus', '大きくする', STEP)], frame };
}

/** 窓を開く。tools は、見出しの横に置くボタン。戻る操作では、元の画面から離れずに、窓を閉じるだけにする。 */
export function openLarge({ id, title, view, tools, onclose }) {
  const here = `figure:${id}`, close = () => box.close();
  const box = h('dialog', { class: 'fig-dialog', 'aria-label': title, onclick: e => { if (e.target === box) close(); },
    onclose: () => { removeEventListener('popstate', close); onclose(); box.remove(); if (history.state?.figure === here) history.back(); } },
  h('div', { class: 'row between' }, h('b', {}, title), h('div', { class: 'row fig-tools' }, tools, h('button', { type: 'button', class: 'btn', dataset: { fig: 'close' }, onclick: close }, icon('close'), '閉じる'))), view);
  history.pushState({ ...history.state, figure: here }, '');
  addEventListener('popstate', close);
  document.body.append(box);
  box.showModal();
}
