// 皮膚・筋肉・骨・神経・臓器の 3D モデル。部品は GLB の中の名前（例: "Femur.l"）で扱い、日本語名や意味は知らない。
import { GLTFLoader, DRACOLoader, Group, MeshStandardMaterial, Color, DoubleSide, Box3 } from '../../lib/three.js';

const MUSCLE_COLORS = ['#b4473d', '#c25a48', '#a13f3a', '#cc6a55', '#ab4a45', '#bb5049', '#c9705c'];
const TENDON = '#e2d8c5';
const HIGHLIGHT = '#ffb52e';
const SECONDARY = '#ff8a5c';
const hash = s => { let n = 2166136261; for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return Math.abs(n); };
export const baseName = name => name.replace(/\.[lr]$/, '');
export const sideOf = name => name.match(/\.([lr])$/)?.[1] ?? null;

export class Layers {
  /** hiddenIn: 読み込まない部品。coverIn: 下にあるものを覆い隠すため、求められたときだけ出す部品。 */
  constructor(stage, manifest, { colorOf, hiddenIn, coverIn }) {
    this.stage = stage;
    this.manifest = manifest;
    this.colorOf = colorOf;
    this.hiddenIn = hiddenIn;
    this.coverIn = coverIn;
    this.showCovers = false;
    this.listeners = new Set();
    this.loadListeners = new Set();
    this.layers = new Map();
    this.highlighted = null;
    this.hidden = new Set();
    for (const key of Object.keys(manifest.layers)) {
      const group = new Group();
      group.visible = false;
      stage.scene.add(group);
      this.layers.set(key, { key, group, status: 'idle', progress: 0, visible: false, opacity: 1, meshes: [], byBase: new Map(), materials: new Map(), promise: null });
    }
  }

  /** 見た目が変わるたびに呼ばれる。この中で highlight などを呼ぶと終わらなくなるので、呼ばないこと。 */
  onChange(f) { this.listeners.add(f); }
  /** モデルが届いたときに 1 回だけ呼ばれる。 */
  onLoad(f) { this.loadListeners.add(f); }
  #changed() { for (const f of this.listeners) f(); this.stage.invalidate(); }
  get(key) { return this.layers.get(key); }

  #loader() {
    if (!this.gltf) {
      const draco = new DRACOLoader().setDecoderPath(new URL('../../lib/draco/', import.meta.url).href);
      this.gltf = new GLTFLoader().setDRACOLoader(draco);
    }
    return this.gltf;
  }

  /** 必要になったときに 1 回だけ読む。失敗したら次の呼び出しでやり直せる。 */
  load(key) {
    const layer = this.layers.get(key);
    if (layer.promise) return layer.promise;
    layer.status = 'loading';
    this.#changed();
    layer.promise = this.#loader().loadAsync(this.manifest.layers[key].url, e => {
      const percent = e.total ? Math.min(99, Math.round((e.loaded / e.total) * 100)) : 0;
      if (percent < layer.progress + 10) return;
      layer.progress = percent;
      this.#changed();
    }).then(gltf => {
      const cfg = this.manifest.layers[key];
      const root = gltf.scene;
      root.position.set(...cfg.position);
      root.scale.set(...cfg.scale);
      root.updateMatrixWorld(true);
      const drop = [];
      root.traverse(o => {
        if (!o.isMesh) return;
        const name = o.userData.name || o.name;
        if (this.hiddenIn(key, name, o.userData)) { drop.push(o); return; }
        o.userData.part = { layer: key, name, base: baseName(name), side: sideOf(name) };
        o.userData.cover = this.coverIn(key, baseName(name));
        o.userData.tint = this.#tint(key, name, o.userData);
        layer.meshes.push(o);
        const list = layer.byBase.get(baseName(name)) ?? [];
        list.push(o);
        layer.byBase.set(baseName(name), list);
      });
      drop.forEach(o => o.removeFromParent());
      layer.group.add(root);
      layer.group.updateMatrixWorld(true);
      layer.status = 'loaded';
      this.#paint(layer);
      this.#changed();
      for (const f of this.loadListeners) f(key);
    }).catch(err => {
      layer.status = 'error';
      layer.promise = null;
      console.warn(`3D モデル（${key}）を読み込めませんでした`, err);
      this.#changed();
    });
    return layer.promise;
  }

  #tint(key, name, data) {
    if (key === 'muscle') return /tendon|aponeurosis|fascia|ligament|linea alba|tract|septum|arch|ring|tarsus|trochlea/i.test(name) ? TENDON : MUSCLE_COLORS[hash(baseName(name)) % MUSCLE_COLORS.length];
    return this.colorOf(key, name, data) ?? this.manifest.layers[key].material.color;
  }

  set(key, { visible, opacity }) {
    const layer = this.layers.get(key);
    if (visible !== undefined) layer.visible = visible;
    if (opacity !== undefined) layer.opacity = opacity;
    if (layer.visible && layer.opacity > 0.01) this.load(key);
    this.#paint(layer);
    this.#changed();
  }

  /**
   * 部品を目立たせる。main は主役、sub は関連するもの。ほかの部品は薄くする。null で解除。
   * names は左右を含む GLB の名前でも、左右を除いた名前でもよい。
   * fade を false にすると、ほかの部品は薄くせず、色だけを付ける。
   * also に { layer, main } を渡すと、別の層の部品にも色を付ける（筋肉と一緒に骨を見せるときなど）。
   */
  highlight(spec) {
    this.highlighted = spec && { layer: spec.layer, main: new Set(spec.main), sub: new Set(spec.sub ?? []), rest: spec.fade === false ? 'base' : 'ghost' };
    this.alsoLit = spec?.also ? { layer: spec.also.layer, main: new Set(), sub: new Set(spec.also.main), rest: 'base' } : null;
    // 何が光っているかを、テストから分かるようにする
    this.stage.container.dataset.highlight = spec ? spec.main.join('|') : '';
    for (const layer of this.layers.values()) this.#paint(layer);
    this.#changed();
  }
  setCovers(on) {
    if (this.showCovers === on) return;
    this.showCovers = on;
    for (const layer of this.layers.values()) this.#paint(layer);
    this.#changed();
  }
  hide(names) {
    this.hidden = new Set(names);
    for (const layer of this.layers.values()) this.#paint(layer);
    this.#changed();
  }

  #material(layer, tint, state) {
    const id = `${tint}|${state}`;
    let m = layer.materials.get(id);
    if (!m) {
      const cfg = this.manifest.layers[layer.key].material;
      m = new MeshStandardMaterial({ color: new Color(tint), roughness: cfg.roughness ?? 0.55, metalness: 0, side: DoubleSide });
      if (state === 'main') { m.color.set(HIGHLIGHT); m.emissive.set('#7a3b00'); m.emissiveIntensity = 0.55; }
      if (state === 'sub') { m.color.set(SECONDARY); m.emissive.set('#5c1c08'); m.emissiveIntensity = 0.4; }
      if (state === 'ghost') m.color.set('#8fa6b5');
      if (state === 'base' && cfg.emissive) { m.emissive.set(cfg.emissive); m.emissiveIntensity = cfg.emissiveIntensity ?? 0; }
      layer.materials.set(id, m);
    }
    const opacity = state === 'ghost' ? Math.min(0.06, layer.opacity * 0.2) : state === 'base' ? layer.opacity : 1;
    const solid = opacity > 0.985;
    if (m.transparent === solid) m.needsUpdate = true;
    m.transparent = !solid;
    m.opacity = opacity;
    m.depthWrite = opacity > (layer.key === 'skin' ? 0.82 : 0.6);
    return m;
  }

  #paint(layer) {
    layer.group.visible = layer.visible && layer.opacity > 0.01 && layer.status === 'loaded';
    if (layer.status !== 'loaded') return;
    const hl = [this.highlighted, this.alsoLit].find(x => x?.layer === layer.key) ?? null;
    for (const mesh of layer.meshes) {
      const { name, base } = mesh.userData.part;
      const has = set => set.has(name) || set.has(base);
      const state = !hl ? 'base' : has(hl.main) ? 'main' : has(hl.sub) ? 'sub' : hl.rest;
      mesh.visible = state === 'main' || state === 'sub' || (!has(this.hidden) && (!mesh.userData.cover || this.showCovers));
      mesh.material = this.#material(layer, mesh.userData.tint, state);
      mesh.userData.lit = state === 'main' && hl.rest === 'ghost';
      mesh.renderOrder = state === 'main' || state === 'sub' ? 2 : 0;
    }
  }

  meshes(key, base, side = null) {
    // side を渡さなければ左右とも
    return (this.layers.get(key).byBase.get(base) ?? []).filter(m => !side || m.userData.part.side === side);
  }
  box(key, bases, side = null) {
    const list = bases.flatMap(b => this.meshes(key, b, side));
    return list.length ? list.reduce((b, m) => b.union(this.#boxOf(m)), new Box3()) : null;
  }
  hasSides(key, bases) { return bases.some(b => this.meshes(key, b, 'l').length > 0 && this.meshes(key, b, 'r').length > 0); }

  /** 箱の近くにある部品。 */
  near(key, box, margin = 0.12) {
    const area = box.clone().expandByScalar(margin);
    return this.layers.get(key).meshes.filter(m => area.intersectsBox(this.#boxOf(m)));
  }
  #boxOf(m) { return (m.userData.box ??= new Box3().setFromObject(m)); }

  /** 指した所にある部品。光っている部品があれば、手前に薄く見えているものより優先する。 */
  pick(ndc, keys) {
    const meshes = keys.flatMap(k => { const l = this.layers.get(k); return l.group.visible ? l.meshes.filter(m => m.visible) : []; });
    const hits = this.stage.cast(ndc, meshes);
    const hit = hits.find(x => x.object.userData.lit) ?? hits[0];
    return hit ? { ...hit.object.userData.part, distance: hit.distance, point: hit.point } : null;
  }
}
