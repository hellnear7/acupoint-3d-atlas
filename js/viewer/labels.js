// 3D の位置に重ねる文字。毎回の描画で位置を合わせ、重なるものは優先度の低い方を消す。優先度 10 以上は消さずに下へずらす。
import { Vector3 } from '../../lib/three.js';

export class Labels {
  constructor(stage, container) {
    this.stage = stage;
    this.container = container;
    this.items = new Map();
    this.dirty = true;
    /** 下の端で、文字を置かない高さ。操作のボタンや説明が重なっているとき。 */
    this.bottom = 0;
    stage.onFrame((t, dt, drew) => { if (drew || this.dirty) this.#layout(); });
  }
  /** at は [x, y, z] の候補の配列。カメラに一番近いものに出す（左右にあるツボなど）。 */
  add(key, el, at) {
    el.classList.add('label3d');
    el.hidden = true;
    this.container.append(el);
    this.items.set(key, { el, at: at.map(p => new Vector3(...p)), show: false, priority: 0 });
    return el;
  }
  /** 札は場所の上に置く。below なら下、aside（'left'・'right'）なら横に置く。 */
  set(key, { show, priority = 0, at, below = false, aside = null }) {
    const it = this.items.get(key);
    if (!it) return;
    it.show = show;
    it.priority = priority;
    it.below = below;
    it.aside = aside;
    if (at) it.at = at.map(p => new Vector3(...p));
    this.dirty = true;
  }
  remove(key) { this.items.get(key)?.el.remove(); this.items.delete(key); }

  #layout() {
    this.dirty = false;
    const cam = this.stage.camera.position;
    const shown = [];
    for (const it of this.items.values()) {
      const near = it.show ? it.at.reduce((a, b) => (b.distanceTo(cam) < a.distanceTo(cam) ? b : a)) : null;
      const p = near && this.stage.project(near);
      if (!p) { it.el.hidden = true; continue; }
      it.el.hidden = false;
      shown.push({ it, p, d: near.distanceTo(cam) });
    }
    shown.sort((a, b) => b.it.priority - a.it.priority || a.d - b.d);
    const boxes = [];
    const { clientWidth: W, clientHeight: H } = this.container;
    const sizes = shown.map(({ it }) => [it.el.offsetWidth, it.el.offsetHeight]);
    shown.forEach(({ it, p }, i) => {
      const [w, hgt] = sizes[i];
      const x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, p.x + ({ left: -w / 2 - 16, right: w / 2 + 16 }[it.aside] ?? 0)));
      const top = Math.max(4, Math.min(H - this.bottom - hgt - 4, it.aside ? p.y - hgt / 2 : it.below ? p.y + 14 : p.y - hgt - 10));
      const box = { l: x - w / 2, r: x + w / 2, t: top, b: top + hgt };
      const over = () => boxes.find(b => box.l < b.r + 2 && box.r > b.l - 2 && box.t < b.b + 2 && box.b > b.t - 2);
      if (it.priority >= 10) for (let b = over(); b; b = over()) { box.t = b.b + 4; box.b = box.t + hgt; }
      const hit = it.priority < 10 && Boolean(over());
      it.el.style.visibility = hit ? 'hidden' : 'visible';
      if (hit) return;
      boxes.push(box);
      it.el.style.transform = `translate(${Math.round(box.l)}px, ${Math.round(box.t)}px)`;
    });
  }
}
