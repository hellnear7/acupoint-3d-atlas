// 3D の上の操作: 向き・レイヤー・表示の設定。設定は入口ごとに別々に持つ。
import { h, icon, replace } from './dom.js';

export const LAYERS = [
  ['skin', '皮膚', '#c7b6a6'], ['muscle', '筋肉', '#d6604f'], ['bone', '骨', '#efe7d6'], ['nerve', '神経', '#fde047'], ['organ', '臓器', '#f29ab0'],
];
const base = () => ({
  layers: { skin: { visible: false, opacity: 0.3 }, muscle: { visible: false, opacity: 1 }, bone: { visible: false, opacity: 1 }, nerve: { visible: false, opacity: 1 }, organ: { visible: false, opacity: 0.9 } },
  labels: 'auto', covers: false, nerveLabels: false, organLabels: false, flow: !matchMedia('(prefers-reduced-motion: reduce)').matches,
});
export const makeDisplay = visible => {
  const d = base();
  for (const k of visible) d.layers[k].visible = true;
  return d;
};

export class DisplayControls {
  constructor({ top, bottom, status, stage, layers, onChange }) {
    this.layers = layers;
    this.onChange = onChange;
    this.status = status;
    this.state = makeDisplay([]);
    this.options = {};
    /** 層のボタンとは別に使っている層（検査の体など）。読み込みと失敗の知らせに含める。 */
    this.watched = new Set();
    this.toggles = new Map();

    const views = h('div', { class: 'tools', role: 'group', 'aria-label': '見る向き' },
      ...[['front', '前'], ['back', '後'], ['left', '左', '体の左側から見る'], ['right', '右', '体の右側から見る'], ['top', '上']].map(([id, label, title]) =>
        h('button', { type: 'button', dataset: { view: id }, title: title ?? `${label}から見る`, 'aria-label': title ?? `${label}から見る`, onclick: () => stage.view(id) }, label)),
      h('button', { type: 'button', id: 'btn-home', title: '全身を前から見る', onclick: () => stage.home() }, '全身'));
    this.menu = h('div', { class: 'popover', hidden: true, id: 'display-menu' });
    this.menuButton = h('button', { type: 'button', id: 'btn-display', 'aria-expanded': 'false', 'aria-controls': 'display-menu', onclick: () => this.toggleMenu() }, icon('layers'), '表示');
    replace(top, views, h('div', { class: 'tools', style: { position: 'relative' } }, this.menuButton, this.menu));

    this.bar = h('div', { class: 'tools', role: 'group', 'aria-label': '見る層' }, ...LAYERS.map(([key, label, color]) => {
      const b = h('button', { type: 'button', dataset: { layer: key }, onclick: () => this.setLayer(key, { visible: !this.state.layers[key].visible }) },
        h('span', { class: 'dot', style: { '--c': color } }), label);
      this.toggles.set(key, b);
      return b;
    }));
    // 経絡の線は、ツボの画面でだけ出す。線を出すかは、経絡ごとに画面の側が持つ
    this.linesButton = h('button', { type: 'button', id: 'btn-lines', class: 'apart', 'aria-label': '経絡の線', title: '経絡の線', onclick: () => this.options.lines.toggle() },
      h('span', { class: 'dot', style: { '--c': '#7fd1c7' } }), h('span', { class: 'long' }, '経絡の線'), h('span', { class: 'short' }, '線'));
    this.bar.append(this.linesButton);
    replace(bottom, this.bar);
    document.addEventListener('pointerdown', e => { if (!this.menu.hidden && !this.menu.parentElement.contains(e.target)) this.toggleMenu(false); });
    layers.onChange(() => this.#progress());
  }

  /** options.points: ツボ・経絡に関する設定も出すか。options.lines: 経絡の線の { on(), toggle() }。 */
  use(state, options = {}) {
    this.state = state;
    this.options = options;
    this.apply();
    this.toggleMenu(false);
  }
  apply() {
    this.layers.setCovers(this.state.covers);
    this.markLines();
    for (const [key] of LAYERS) {
      this.layers.set(key, this.state.layers[key]);
      this.toggles.get(key).setAttribute('aria-pressed', String(this.state.layers[key].visible));
    }
    this.onChange();
  }
  /** 経絡の線のボタンを、いまの状態に合わせる。 */
  markLines() {
    const { lines } = this.options;
    this.linesButton.hidden = !lines;
    if (!lines) return;
    this.linesButton.setAttribute('aria-pressed', String(lines.on()));
    if (this.linesCheck) this.linesCheck.checked = lines.on();
  }
  watch(keys) { this.watched = new Set(keys); this.#progress(); }
  setLayer(key, change) {
    if (this.options.exam) return;
    Object.assign(this.state.layers[key], change);
    this.apply();
    if (!this.menu.hidden) this.#renderMenu();
  }
  set(change) { Object.assign(this.state, change); this.layers.setCovers(this.state.covers); this.onChange(); if (!this.menu.hidden) this.#renderMenu(); }
  cycleLabels() { const o = ['auto', 'all', 'off']; this.set({ labels: o[(o.indexOf(this.state.labels) + 1) % 3] }); }

  toggleMenu(open = this.menu.hidden) {
    if (open) this.#renderMenu();
    this.menu.hidden = !open;
    this.menuButton.setAttribute('aria-expanded', String(open));
  }
  #renderMenu() {
    const s = this.state;
    const check = (label, key) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s[key], onchange: e => this.set({ [key]: e.target.checked }) }), label);
    replace(this.menu,
      h('h2', {}, '濃さ'),
      ...LAYERS.map(([key, label]) => {
        const { visible, opacity } = s.layers[key];
        const out = h('span', { class: 'muted' }, visible ? `${Math.round(opacity * 100)}%` : '非表示');
        return h('label', { class: visible ? '' : 'off' }, label, out, h('input', {
          type: 'range', min: '5', max: '100', value: String(Math.round(s.layers[key].opacity * 100)), 'aria-label': `${label}の濃さ`,
          oninput: e => {
            const opacity = Number(e.target.value) / 100;
            out.textContent = `${e.target.value}%`;
            Object.assign(s.layers[key], { opacity, visible: true });
            e.target.parentElement.classList.remove('off');
            this.apply();
          },
        }));
      }),
      h('h2', {}, '筋肉'), check('筋膜（表面を覆う膜）も出す', 'covers'),
      this.options.points && [
        h('h2', {}, 'ツボの名前'),
        h('div', { class: 'segment wide' }, ...[['auto', '自動'], ['all', 'すべて'], ['off', 'なし']].map(([v, l]) =>
          h('button', { type: 'button', 'aria-pressed': String(s.labels === v), dataset: { labels: v }, onclick: () => this.set({ labels: v }) }, l))),
        h('h2', {}, '経絡'), h('label', { class: 'check' }, this.linesCheck = h('input', { type: 'checkbox', checked: this.options.lines.on(), onchange: () => this.options.lines.toggle() }), '経絡の線'), check('線に、気の流れる向きを出す', 'flow'),
      ],
      h('h2', {}, 'そのほかの名前'), check('神経の名前', 'nerveLabels'), check('臓器の名前', 'organLabels'));
  }

  #progress() {
    const jp = Object.fromEntries(LAYERS.map(([k, l]) => [k, l]));
    const using = l => l.visible || this.watched.has(l.key);
    const loading = LAYERS.map(([k]) => this.layers.get(k)).filter(l => l.status === 'loading' && using(l)).map(l => `${jp[l.key]}${l.progress ? ` ${l.progress}%` : ''}`), failed = LAYERS.map(([k]) => this.layers.get(k)).filter(l => l.status === 'error' && using(l));
    this.status.show('load', loading.length > 0 && h('span', {}, `${loading.join('・')}の 3D を読み込んでいます`));
    this.status.show('fail', failed.length > 0 && [h('span', {}, `${failed.map(l => jp[l.key]).join('・')}の 3D を読み込めませんでした`),
      h('button', { type: 'button', onclick: () => failed.forEach(l => this.layers.load(l.key)) }, 'もう一度読み込む')]);
  }
}

/** 3D の上に出す短い知らせ。種類ごとに 1 つだけ出す。 */
export class Status {
  constructor(el) { this.el = el; this.items = new Map(); }
  show(key, content, ms = 0) {
    this.items.get(key)?.remove();
    this.items.delete(key);
    if (!content) return;
    const t = h('div', { class: 'toast', dataset: { toast: key } }, content);
    this.items.set(key, t);
    this.el.append(t);
    if (ms) setTimeout(() => { if (this.items.get(key) === t) this.show(key, null); }, ms);
  }
}
