// 関節で動く体。検査の姿勢と動きを見せるために、皮膚・骨・神経（と必要な筋肉）を 1 つの骨組みで一緒に動かす。
import {
  Group, Bone, Skeleton, SkinnedMesh, BufferGeometry, BufferAttribute, Uint16BufferAttribute, Float32BufferAttribute, Matrix4, Vector3, Quaternion, Euler,
  MeshStandardMaterial, MeshBasicMaterial, Mesh, SphereGeometry, BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide,
} from '../../lib/three.js';
import { expandPairs, turns, weightsAt } from '../core/pose.js';

const COLORS = { skin: '#c9b8a8', bone: '#e7dfd0', nerve: '#e8d36a' };
const LIT = '#ffb52e', ARROW = '#ff6a45', PLUMB = '#7fe3c4';
const D = Math.PI / 180;
const UP = new Vector3(0, 1, 0), AXES = { x: new Vector3(1, 0, 0), y: UP, z: new Vector3(0, 0, 1) };

export class Body {
  constructor(stage, layers, rig) {
    Object.assign(this, { stage, layers, rig });
    this.root = new Group();
    this.root.visible = false;
    stage.scene.add(this.root);
    const joints = expandPairs(rig.joints);
    this.spots = expandPairs(rig.spots, 'joint');
    this.names = Object.keys(joints);
    this.bones = new Map(this.names.map(n => [n, Object.assign(new Bone(), { name: n })]));
    this.rest = new Map(this.names.map(n => [n, new Vector3(...joints[n].at)]));
    for (const n of this.names) {
      const { parent } = joints[n], b = this.bones.get(n);
      b.position.copy(this.rest.get(n)).sub(parent ? this.rest.get(parent) : new Vector3());
      (parent ? this.bones.get(parent) : this.root).add(b);
    }
    /** 立った姿勢での、親の関節から見た位置。 */
    this.home = new Map(this.names.map(n => [n, this.bones.get(n).position.clone()]));
    this.root.updateMatrixWorld(true);
    this.skeleton = new Skeleton(this.names.map(n => this.bones.get(n)));
    this.meshes = new Map();
    this.lit = [];
    this.materials = this.#materials();
    this.#furniture();
    this.glow = Array.from({ length: 4 }, () => this.#marker(new SphereGeometry(0.026, 20, 14), new MeshBasicMaterial({ color: LIT, transparent: true, opacity: 0.95, depthTest: false })));
    this.arrows = Array.from({ length: 3 }, () => this.#arrow());
    this.plumb = this.#marker(new CylinderGeometry(0.006, 0.006, 3.7, 8), new MeshBasicMaterial({ color: PLUMB, transparent: true, opacity: 0.9, depthTest: false }));
  }

  #materials() {
    const make = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.6, side: DoubleSide, ...extra });
    return {
      skin: make(COLORS.skin, { transparent: true, opacity: 0.26, depthWrite: false }), bone: make(COLORS.bone),
      nerve: make(COLORS.nerve, { transparent: true, opacity: 0.35, depthWrite: false }),
      lit: make(LIT, { emissive: '#7a3b00', emissiveIntensity: 0.6 }),
      // 神経は細く、骨の陰に入るので、手前にあるものを透かして見せる
      litNerve: make(LIT, { emissive: '#b35a00', emissiveIntensity: 0.8, depthTest: false, transparent: true, opacity: 0.95 }),
    };
  }
  #marker(geometry, material) {
    const m = new Mesh(geometry, material);
    m.renderOrder = 5;
    m.visible = false;
    this.stage.scene.add(m);
    return m;
  }
  #arrow() {
    const mat = new MeshBasicMaterial({ color: ARROW, depthTest: false, transparent: true, opacity: 0.95 });
    const g = new Group();
    const shaft = new Mesh(new CylinderGeometry(0.011, 0.011, 0.2, 12), mat), tip = new Mesh(new ConeGeometry(0.034, 0.08, 16), mat);
    shaft.position.y = 0.1;
    tip.position.y = 0.23;
    shaft.renderOrder = tip.renderOrder = 6;
    g.add(shaft, tip);
    g.visible = false;
    this.stage.scene.add(g);
    return g;
  }
  #furniture() {
    const mat = new MeshStandardMaterial({ color: '#4b6576', roughness: 0.85 });
    this.table = new Mesh(new BoxGeometry(1.15, 0.1, 3.7), mat);
    this.seat = new Mesh(new BoxGeometry(1.1, 0.1, 0.75), mat);
    for (const m of [this.table, this.seat]) { m.visible = false; this.stage.scene.add(m); }
  }

  /**
   * 必要な層を読み、骨組みに付ける。2 回目からは何もしない。
   * 骨と神経は合わせて 800 個を超える部品があり、別々に描くと重いので、層ごとに 1 つにまとめる。
   */
  async load(keys) {
    await Promise.all(keys.map(async key => {
      await this.layers.load(key);
      const layer = this.layers.get(key);
      if (layer.status !== 'loaded' || this.meshes.has(key)) return;
      // 頭の中の神経は腰の検査に使わない。筋肉は、光らせるものだけを後から付ける
      const parts = key === 'nerve' ? layer.meshes.filter(m => this.#middle(m).y < 1.3) : layer.meshes;
      this.meshes.set(key, key === 'muscle' ? null : this.#attach(key, parts, this.materials[key]));
    }));
    this.stage.invalidate();
    return keys.every(k => this.meshes.has(k));
  }
  #middle(mesh) { mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox(); return mesh.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(mesh.matrixWorld); }

  /** 部品を 1 つにまとめ、骨組みに付けた写しを作る。骨は曲がらないので、部品ごとに 1 つの関節だけに付ける。thicker は、細いものを目立たせるために太らせる幅。 */
  #attach(key, sources, material, thicker = 0) {
    const total = sources.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    const position = new Float32Array(total * 3), joint = new Uint16Array(total * 4), weight = new Float32Array(total * 4), faces = [];
    const v = new Vector3();
    const strongest = (x, y, z) => Object.entries(weightsAt(x, y, z)).sort((a, b) => b[1] - a[1]);
    let at = 0;
    for (const m of sources) {
      const p = m.geometry.attributes.position, middle = this.#middle(m);
      const rigid = key === 'bone' ? [[strongest(middle.x, middle.y, middle.z)[0][0], 1]] : null;
      for (let i = 0; i < p.count; i++) {
        const o = at + i;
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(position, o * 3);
        const w = rigid ?? strongest(v.x, v.y, v.z).slice(0, 4), sum = w.reduce((s, [, x]) => s + x, 0);
        w.forEach(([name, x], j) => { joint[o * 4 + j] = this.names.indexOf(name); weight[o * 4 + j] = x / sum; });
      }
      const index = m.geometry.index;
      for (let i = 0; i < (index ? index.count : p.count); i++) faces.push(at + (index ? index.getX(i) : i));
      at += p.count;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(joint, 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4));
    g.setIndex(new BufferAttribute(new Uint32Array(faces), 1));
    g.computeVertexNormals();
    if (thicker) { const n = g.attributes.normal.array; for (let i = 0; i < position.length; i++) position[i] += n[i] * thicker; }
    const mesh = new SkinnedMesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = key === 'skin' ? 2 : 0;
    mesh.bind(this.skeleton, new Matrix4());
    this.root.add(mesh);
    return mesh;
  }

  show(on) {
    this.root.visible = on;
    if (!on) { for (const m of [this.table, this.seat, this.plumb, ...this.glow, ...this.arrows]) m.visible = false; }
    this.stage.floor.visible = !on || Boolean(this.floor);
    this.stage.invalidate();
  }

  // ---------- 姿勢 ----------
  /** from から to の姿勢（postures の名前）へ、t（0〜1）だけ進んだ体にする。table は、台を体の左へずらす量（片脚を台の外へ出すとき）。[左へ, 足のほうへ] と書くと、足のほうへもずらす（足を台の端から出すときは、マイナス）。 */
  set(from, to, t, pose, { table = 0 } = {}) {
    const a = this.rig.postures[from], b = this.rig.postures[to];
    const q = p => new Quaternion().setFromEuler(new Euler(...p.root.map(x => x * D)));
    this.root.quaternion.slerpQuaternions(q(a), q(b), t);
    this.root.position.y = pose.body?.lift ?? 0;
    const one = new Quaternion();
    for (const n of this.names) {
      const { quaternion, position } = this.bones.get(n), slide = pose[n]?.slide;
      position.copy(this.home.get(n));
      quaternion.identity();
      for (const [axis, angle] of turns(n, pose[n])) if (angle) quaternion.multiply(one.setFromAxisAngle(AXES[axis], angle));
      // ずらす向きは、曲げたあとの骨の前後。曲げる前の向きに足すと、膝を曲げた姿勢で、すねの長さの方向へ動いてしまう
      if (slide) position.add(new Vector3(0, 0, slide).applyQuaternion(quaternion));
    }
    this.root.updateMatrixWorld(true);
    const settled = t > 0.5 ? b : a;
    this.table.visible = this.root.visible && Boolean(settled.table);
    if (settled.table) { const [x, z = 0] = [table].flat(); this.table.position.set(x, -settled.table - 0.05, z); }
    this.seat.visible = this.root.visible && Boolean(settled.seat);
    this.seat.position.set(0, -0.19, 0.08);
    this.floor = settled.floor;
    this.stage.floor.visible = Boolean(settled.floor);
    this.#follow();
    this.stage.invalidate();
  }

  /** 体に付いた場所の、今の 3D の位置。spots の名前か関節の名前で指す。 */
  at(name) {
    const s = this.spots[name], joint = s?.joint ?? name;
    const v = s ? new Vector3(...s.at).sub(this.rest.get(joint)) : new Vector3();
    return this.bones.get(joint).localToWorld(v);
  }

  // ---------- 強調 ----------
  /** 名前は rig.json の targets。side を渡すと、場所の印はその側だけに出す。光らせる部品は、もとの上に重ねて描く。 */
  async highlight(ids, side = null) {
    const targets = ids.map(id => this.rig.targets[id]), request = (this.request = Symbol('highlight'));
    this.marks = [...new Set(targets.flatMap(t => t.spots ?? []))];
    this.focusSide(side);
    for (const m of this.lit) { m.geometry.dispose(); m.removeFromParent(); }
    this.lit = [];
    const wanted = targets.flatMap(t => Object.entries(t.parts ?? {}).flatMap(([layer, bases]) => bases.map(base => [layer, base])));
    await Promise.all([...new Set(wanted.map(([layer]) => layer))].map(l => this.layers.load(l)));
    // 読んでいる間に別の手順へ進んでいたら、古い方は捨てる
    if (request !== this.request) return;
    for (const nerve of [false, true]) {
      const meshes = wanted.filter(([layer]) => (layer === 'nerve') === nerve).flatMap(([layer, base]) => this.layers.meshes(layer, base));
      if (!meshes.length) continue;
      const mesh = this.#attach('lit', meshes, nerve ? this.materials.litNerve : this.materials.lit, nerve ? 0.0035 : 0);
      mesh.renderOrder = nerve ? 4 : 3;
      this.lit.push(mesh);
    }
    this.stage.invalidate();
  }

  /** 場所の印を、片側（'L'・'R'）だけにする。null なら両側。 */
  focusSide(side) {
    this.glowing = (this.marks ?? []).filter(s => !side || !/[LR]$/.test(s) || s.endsWith(side)).slice(0, this.glow.length);
    this.#follow();
    this.stage.invalidate();
  }

  /** 矢印を出す。at は場所の名前、dir は 3D の向き。push は体を押す矢印で、動く向きの矢印より太くする。size は大きさ（指など、小さい所では縮める）、color は色。 */
  point(arrows) { this.pointing = arrows; this.#follow(); }
  /** 立った姿勢を見るための、まっすぐ上へ伸びる線を出す。spot は線が通る場所の名前。null なら消す。 */
  drop(spot) { this.dropped = spot; this.#follow(); }
  #follow() {
    this.glow.forEach((m, i) => {
      const spot = this.glowing?.[i];
      m.visible = this.root.visible && Boolean(spot);
      if (spot) m.position.copy(this.at(spot));
    });
    this.plumb.visible = this.root.visible && Boolean(this.dropped);
    if (this.dropped) { const { x, z } = this.at(this.dropped); this.plumb.position.set(x, 0.1, z); }
    this.arrows.forEach((g, i) => {
      const a = this.pointing?.[i];
      g.visible = this.root.visible && Boolean(a);
      if (!a) return;
      const dir = new Vector3(...a.dir).normalize();
      const size = a.size ?? 1, thick = size * (a.push ? 1.9 : 1);
      g.scale.set(thick, size, thick);
      g.children[0].material.color.set(a.color ?? ARROW);
      // 押す矢印は、先が体に触れる所で終わる
      g.quaternion.setFromUnitVectors(UP, dir);
      g.position.copy(this.at(a.at)).addScaledVector(dir, a.push ? -0.28 * size - 0.01 : 0.03);
    });
  }
}
