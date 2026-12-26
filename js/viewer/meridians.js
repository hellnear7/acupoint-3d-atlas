// 経絡の線と、流れる向きを示す粒と矢印。
import { Group, Vector3, CatmullRomCurve3, TubeGeometry, MeshBasicMaterial, Mesh, SphereGeometry, ConeGeometry, Color } from '../../lib/three.js';

const UP = new Vector3(0, 1, 0);

export class MeridianLines {
  constructor(stage, meridians, paths) {
    this.stage = stage;
    this.group = new Group();
    this.group.visible = false;
    stage.scene.add(this.group);
    this.byId = new Map();
    this.flow = true;
    const head = new SphereGeometry(0.02, 10, 10), tail = new SphereGeometry(0.013, 8, 8), arrow = new ConeGeometry(0.016, 0.05, 8);

    meridians.forEach((m, i) => {
      const color = new Color(m.color);
      const bright = color.clone().lerp(new Color('#ffffff'), 0.6);
      const mats = { line: new MeshBasicMaterial({ color, transparent: true, opacity: 0.6 }), head: new MeshBasicMaterial({ color: bright, transparent: true }), tail: new MeshBasicMaterial({ color, transparent: true }) };
      const lines = [], pulses = [];
      const raw = paths[m.id] ?? [];
      const segments = Array.isArray(raw[0]?.[0]) ? raw : [raw];
      for (const side of m.id === 'GV' || m.id === 'CV' ? [1] : [1, -1]) {
        segments.forEach((pts, s) => {
          if (pts.length < 2) return;
          const curve = new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x * side, y, z)));
          const line = new Mesh(new TubeGeometry(curve, Math.max(16, pts.length * 4), 0.006, 6), mats.line);
          lines.push(line);
          this.group.add(line);
          for (let p = 0; p < (segments.length === 1 ? 2 : 1); p++) {
            const pulse = { curve, offset: (i * 0.13 + s * 0.27 + p * 0.5) % 1, meshes: [new Mesh(head, mats.head), new Mesh(tail, mats.tail), new Mesh(arrow, mats.head)] };
            this.group.add(...pulse.meshes);
            pulses.push(pulse);
          }
        });
      }
      this.byId.set(m.id, { lines, pulses, mats, on: true });
    });
    stage.onFrame(t => this.#move(t));
  }

  /** ids の経絡だけを出す。dim に入るものは薄くする。 */
  update({ visible, ids, dim, flow }) {
    this.group.visible = visible;
    this.stage.container.dataset.lines = visible ? [...ids].join(' ') : '';
    this.flow = visible && flow;
    for (const [id, m] of this.byId) {
      m.on = ids.has(id);
      const k = dim.has(id) ? 0.16 : 1;
      m.mats.line.opacity = 0.6 * k;
      m.mats.head.opacity = 0.95 * k;
      m.mats.tail.opacity = 0.55 * k;
      m.lines.forEach(x => { x.visible = m.on; });
      m.pulses.forEach(p => p.meshes.forEach(x => { x.visible = m.on && this.flow; }));
    }
    this.stage.setAnimating('flow', this.flow && ids.size > 0);
  }

  #move(t) {
    if (!this.flow || !this.group.visible) return;
    const scale = Math.max(0.28, Math.min(1, this.stage.now.radius * 0.24));
    for (const m of this.byId.values()) {
      if (!m.on) continue;
      for (const { curve, offset, meshes: [head, tail, arrow] } of m.pulses) {
        const u = (t * 0.2 + offset) % 1;
        const dir = curve.getTangentAt(u);
        curve.getPointAt(u, head.position);
        curve.getPointAt((u + 0.965) % 1, tail.position);
        arrow.position.copy(head.position).addScaledVector(dir, 0.022 * scale);
        arrow.quaternion.setFromUnitVectors(UP, dir);
        const fade = Math.min(1, Math.min(u, 1 - u) * 8) * scale;
        for (const x of [head, tail, arrow]) x.scale.setScalar(Math.max(0.001, fade));
      }
    }
  }
}
