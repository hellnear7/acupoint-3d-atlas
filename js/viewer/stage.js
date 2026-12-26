// 3D の舞台。カメラ・操作・描画の繰り返しだけを受け持ち、何が置かれているかは知らない。
import {
  Scene, PerspectiveCamera, WebGLRenderer, HemisphereLight, DirectionalLight, Vector2, Vector3, Raycaster,
  Mesh, MeshBasicMaterial, RingGeometry, DoubleSide,
} from '../../lib/three.js';

const RADIUS = { min: 0.22, max: 9 };
const PHI = { min: 0.12, max: Math.PI - 0.12 };
/** 左・右は体の左側・右側。 */
const VIEWS = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2, top: 0 };
const HOME = { target: [0, 0.02, 0], phi: 1.46 };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Stage {
  constructor(container) {
    this.container = container;
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(34, 1, 0.01, 60);
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'application');
    this.canvas.setAttribute('aria-label', '3D の人体。矢印キーで回転、プラスとマイナスで拡大・縮小');
    container.append(this.canvas);

    this.now = { target: new Vector3(...HOME.target), radius: 6, theta: 0.3, phi: HOME.phi };
    this.goal = { target: new Vector3(...HOME.target), radius: 6, theta: 0.3, phi: HOME.phi };
    this.raycaster = new Raycaster();
    this.frameListeners = new Set();
    this.tapListeners = new Set();
    this.hoverListeners = new Set();
    this.animating = new Set();
    this.dirty = true;
    this.homeView = true;

    this.#lights();
    this.#controls();
    new ResizeObserver(() => this.#resize()).observe(container);
    this.#resize();
    this.now.radius = this.goal.radius;
    let last = 0;
    const loop = ms => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, (ms - last) / 1000 || 0.016);
      last = ms;
      this.#tick(ms / 1000, dt);
    };
    requestAnimationFrame(loop);
  }

  #lights() {
    this.scene.add(new HemisphereLight(0xf4f8ff, 0x51606b, 1.9));
    const key = new DirectionalLight(0xffffff, 2.1);
    key.position.set(2.5, 4.5, 4.5);
    const back = new DirectionalLight(0xdfeaff, 1.3);
    back.position.set(-3, 2.5, -4.5);
    this.scene.add(key, back);
    const floor = new Mesh(new RingGeometry(0.62, 0.635, 96), new MeshBasicMaterial({ color: 0x8fb0c4, side: DoubleSide, transparent: true, opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.71;
    this.floor = floor;
    this.scene.add(floor);
  }

  /** 詳細の開け閉めで領域が変わった直後にも正しい距離を出せるように、寄る前にも呼ぶ。 */
  #resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h || (w === this.size?.w && h === this.size?.h)) return;
    this.size = { w, h };
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.homeView) this.goal.radius = this.#homeRadius();
    this.invalidate();
  }

  /** 全身がちょうど収まる距離。縦長でも横長でも切れないようにする。 */
  #homeRadius() {
    const t = this.halfHeight;
    return clamp(Math.max(1.78 / (t * this.#usable()), 0.72 / (t * this.camera.aspect)), RADIUS.min, RADIUS.max);
  }

  /** 上下の操作ボタンに隠れない高さの割合。 */
  #usable() { return clamp(1 - 112 / Math.max(1, this.container.clientHeight), 0.45, 1); }

  invalidate() { this.dirty = true; }

  // --- カメラ ---
  /** 距離 1 のとき、画面の縦半分に入る長さ。 */
  get halfHeight() { return Math.tan((this.camera.fov * Math.PI) / 360); }
  /** target を中心に見る。theta は正面が 0、体の左側が +90 度。 */
  flyTo({ target, radius, theta, phi }) {
    this.homeView = false;
    if (target) this.goal.target.set(...target);
    if (radius) this.goal.radius = clamp(radius, RADIUS.min, RADIUS.max);
    if (theta !== undefined) this.goal.theta = this.#nearestTurn(theta);
    if (phi !== undefined) this.goal.phi = clamp(phi, PHI.min, PHI.max);
    this.container.dataset.camera = 'moving';
    this.invalidate();
  }
  #nearestTurn(theta) {
    const turn = Math.PI * 2;
    return theta + Math.round((this.goal.theta - theta) / turn) * turn;
  }
  /** 全身を見る。 */
  home(name = 'front') {
    this.#resize();
    this.flyTo({ target: HOME.target, radius: this.#homeRadius(), theta: VIEWS[name], phi: HOME.phi });
    this.homeView = true;
  }
  /** 見ている所と距離はそのままで、向きだけを変える。 */
  view(name) {
    if (this.homeView && name !== 'top') return this.home(name);
    const { homeView } = this;
    this.flyTo({ theta: VIEWS[name], phi: name === 'top' ? 0.2 : HOME.phi });
    this.homeView = homeView;
  }
  /** 箱が収まるように寄る。 */
  frame(box, { theta, phi = 1.42, margin = 1.3, min = 0.5 } = {}) {
    this.#resize();
    const c = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const t = this.halfHeight;
    const half = Math.max(size.y / 2 / this.#usable(), Math.hypot(size.x, size.z) / 2 / Math.min(1, this.camera.aspect));
    this.flyTo({ target: c.toArray(), radius: Math.max(min, (half * margin) / t), theta, phi });
  }
  zoom(factor) {
    this.homeView = false;
    this.goal.radius = clamp(this.goal.radius * factor, RADIUS.min, RADIUS.max);
    this.invalidate();
  }
  rotate(dTheta, dPhi) {
    this.goal.theta += dTheta;
    this.goal.phi = clamp(this.goal.phi + dPhi, PHI.min, PHI.max);
    this.invalidate();
  }
  pan(dx, dy) {
    this.homeView = false;
    const k = (this.now.radius * 2 * this.halfHeight) / this.container.clientHeight;
    const right = new Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new Vector3().setFromMatrixColumn(this.camera.matrix, 1);
    this.goal.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
    this.goal.target.clampScalar(-2.2, 2.2);
    this.invalidate();
  }

  // --- 操作 ---
  #controls() {
    const c = this.canvas;
    const active = new Map();
    let mode = null, moved = false, start = null, pinch = null, hover = null;
    const middle = () => { const [a, b] = [...active.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };

    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });
      c.setPointerCapture(e.pointerId);
      if (active.size === 1) {
        moved = false;
        start = { x: e.clientX, y: e.clientY };
        mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'rotate';
      } else if (active.size === 2) {
        mode = 'pinch';
        moved = true;
        pinch = middle();
      }
      for (const f of this.hoverListeners) f(null);
    });
    c.addEventListener('pointermove', e => {
      const before = active.get(e.pointerId);
      if (!before) { hover = { x: e.clientX, y: e.clientY }; return; }
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (mode === 'pinch' && active.size === 2) {
        const m = middle();
        this.pan(m.x - pinch.x, m.y - pinch.y);
        if (m.d > 0) this.zoom(pinch.d / m.d);
        pinch = m;
        return;
      }
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < (e.pointerType === 'touch' ? 9 : 4)) return;
      moved = true;
      const dx = e.clientX - before.x, dy = e.clientY - before.y;
      if (mode === 'pan') this.pan(dx, dy);
      else if (mode === 'rotate') this.rotate(-dx * 0.008, -dy * 0.008);
    });
    const end = e => {
      if (!active.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && !moved && mode === 'rotate') for (const f of this.tapListeners) f(this.#ndc(e.clientX, e.clientY), { x: e.clientX, y: e.clientY });
      // 2 本指から 1 本指に戻ったときに、残った指で急に回転しないようにする
      mode = active.size ? 'none' : null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { hover = null; for (const f of this.hoverListeners) f(null); });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0014)); }, { passive: false });
    c.addEventListener('keydown', e => {
      const act = { ArrowLeft: () => this.rotate(-0.2, 0), ArrowRight: () => this.rotate(0.2, 0), ArrowUp: () => this.rotate(0, -0.15), ArrowDown: () => this.rotate(0, 0.15), '+': () => this.zoom(0.8), '=': () => this.zoom(0.8), '-': () => this.zoom(1.25) }[e.key];
      if (act) { e.preventDefault(); act(); }
    });
    // 重い当たり判定は 1 描画につき 1 回までにする
    this.frameListeners.add(() => {
      if (!hover) return;
      const at = hover;
      hover = null;
      for (const f of this.hoverListeners) f(this.#ndc(at.x, at.y), at);
    });
  }
  #ndc(x, y) {
    const r = this.canvas.getBoundingClientRect();
    return new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }
  onTap(f) { this.tapListeners.add(f); }
  onHover(f) { this.hoverListeners.add(f); }
  onFrame(f) { this.frameListeners.add(f); }
  cast(ndc, meshes) {
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObjects(meshes, false);
  }
  /** 画面の 1 点から、奥へ向かう線。 */
  ray(ndc) { this.raycaster.setFromCamera(ndc, this.camera); return this.raycaster.ray; }
  /** 3D の位置を画面上の位置にする。画面の外なら null。 */
  project(v) {
    const p = v.clone().project(this.camera);
    if (p.z >= 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * this.container.clientWidth, y: (-p.y * 0.5 + 0.5) * this.container.clientHeight };
  }

  /** key の動きが続いている間だけ描き続ける。止まっているときは描かず、電池を使わない。 */
  setAnimating(key, on) { on ? this.animating.add(key) : this.animating.delete(key); this.invalidate(); }

  #tick(t, dt) {
    const { now, goal } = this;
    const k = 1 - Math.exp(-dt * 6.5);
    const gap = now.target.distanceTo(goal.target) + Math.abs(now.radius - goal.radius) + Math.abs(now.theta - goal.theta) + Math.abs(now.phi - goal.phi);
    const moving = gap > 0.0015;
    now.target.lerp(goal.target, moving ? k : 1);
    for (const p of ['radius', 'theta', 'phi']) now[p] += (goal[p] - now[p]) * (moving ? k : 1);
    const state = moving ? 'moving' : 'still';
    if (this.container.dataset.camera !== state) this.container.dataset.camera = state;
    // 止まった瞬間の最後の位置も描く
    const draw = moving || this.wasMoving || this.dirty || this.animating.size > 0;
    this.wasMoving = moving;
    if (draw) {
      const s = Math.sin(now.phi);
      this.camera.position.set(
        now.target.x + now.radius * s * Math.sin(now.theta),
        now.target.y + now.radius * Math.cos(now.phi),
        now.target.z + now.radius * s * Math.cos(now.theta),
      );
      this.camera.lookAt(now.target);
      this.camera.updateMatrixWorld();
    }
    this.dirty = false;
    for (const f of this.frameListeners) f(t, dt, draw);
    if (draw) this.renderer.render(this.scene, this.camera);
  }
}
