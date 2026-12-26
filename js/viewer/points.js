// ツボの印。近づくほど小さくし、正確な位置と周りの組織が見えるようにする。
// 361 穴は左右で 670 個になるので、同じ色の印を 1 つにまとめて描く。押した印は、線と点の距離から計算で選ぶ。
import { Group, SphereGeometry, Mesh, InstancedMesh, MeshStandardMaterial, MeshBasicMaterial, Matrix4, Color, Vector3 } from '../../lib/three.js';
import { outward } from './aim.js';

const BALL = 0.018, HIT = 0.036;

export class PointMarkers {
  constructor(stage, points, colorOf) {
    this.stage = stage;
    this.group = new Group();
    this.group.visible = false;
    stage.scene.add(this.group);
    this.byCode = new Map();
    this.active = null;
    this.hovered = null;
    this.ball = new SphereGeometry(BALL, 16, 12);
    const halo = new SphereGeometry(0.032, 14, 10);
    this.halo = [0, 1].map(() => this.#extra(halo, new MeshBasicMaterial({ transparent: true, depthWrite: false })));
    /** 選んだ印と、指した印。まとめて描く側からは外し、大きさと明るさを変えて 1 つずつ描く。 */
    this.special = Array.from({ length: 4 }, () => this.#extra(this.ball, new MeshStandardMaterial({ roughness: 0.35 })));
    const byColor = new Map();
    for (const p of points) {
      const color = new Color(colorOf(p)), key = color.getHexString();
      const at = (p.bilateral ? [1, -1] : [1]).map(side => [p.pos[0] * side, p.pos[1], p.pos[2]]);
      const e = { code: p.code, point: p, color, at, spots: at.map(a => new Vector3(...a)), visible: true };
      this.byCode.set(p.code, e);
      byColor.set(key, [...(byColor.get(key) ?? []), e]);
    }
    this.sets = [...byColor.values()].map(entries => {
      const { color } = entries[0];
      const mesh = new InstancedMesh(this.ball, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.35 }), entries.reduce((n, e) => n + e.spots.length, 0));
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, entries };
    });
    stage.onFrame((t, dt, draw) => this.#frame(t, draw));
  }
  #extra(geometry, material) {
    const m = new Mesh(geometry, material);
    m.visible = false;
    this.group.add(m);
    return m;
  }

  show(codes) {
    for (const [code, e] of this.byCode) e.visible = codes.has(code);
    this.stage.invalidate();
  }
  setActive(code) { this.active = code; this.stage.setAnimating('point', Boolean(code)); }
  setHovered(code) { if (this.hovered !== code) { this.hovered = code; this.stage.invalidate(); } }
  distance(code) { return Math.min(...this.byCode.get(code).spots.map(s => s.distanceTo(this.stage.camera.position))); }
  /** カメラからの距離に合わせた大きさ。 */
  #size(spot) { return Math.max(0.14, Math.min(1.15, spot.distanceTo(this.stage.camera.position) * 0.2)); }

  /** 押した所の印。手前にあるものを優先し、同じくらいの奥行きなら、押した所に一番近いものを選ぶ。 */
  pick(ndc) {
    if (!this.group.visible) return null;
    const { origin, direction } = this.stage.ray(ndc), to = new Vector3(), hits = [];
    for (const e of this.byCode.values()) if (e.visible) for (const s of e.spots) {
      to.copy(s).sub(origin);
      const distance = to.dot(direction), off = Math.sqrt(Math.max(0, to.lengthSq() - distance * distance));
      if (distance > 0 && off < HIT * this.#size(s)) hits.push({ code: e.code, distance, off });
    }
    if (!hits.length) return null;
    const front = Math.min(...hits.map(h => h.distance));
    const { code, distance } = hits.filter(h => h.distance < front + 0.1).reduce((a, b) => (b.off < a.off ? b : a));
    return { code, distance };
  }

  /** そのツボが見える向きから寄る。 */
  focus(code, close = false) {
    const [x, y, z] = this.byCode.get(code).at[0];
    const far = close ? 0.75 : 1.5;
    const top = y > 1.55;
    this.stage.flyTo({ target: [x, y, z], radius: top ? far * 0.85 : far, theta: outward([x, y, z]) + 0.1, phi: top ? 0.4 : 1.42 });
  }

  #frame(t, draw) {
    if (!draw || !this.group.visible) return;
    const m = new Matrix4(), apart = [];
    for (const { mesh, entries } of this.sets) {
      let n = 0;
      for (const e of entries) {
        if (!e.visible) continue;
        if (e.code === this.active || e.code === this.hovered) { apart.push(e); continue; }
        for (const s of e.spots) { const k = this.#size(s); mesh.setMatrixAt(n, m.makeScale(k, k, k).setPosition(s)); n += 1; }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    [...this.special, ...this.halo].forEach(x => { x.visible = false; });
    let used = 0;
    for (const e of apart) {
      const on = e.code === this.active, beat = Math.sin(t * 5);
      e.spots.forEach((s, i) => {
        const ball = this.special[used++], size = this.#size(s);
        ball.visible = true;
        ball.position.copy(s);
        ball.scale.setScalar(size * (on ? 1.3 + beat * 0.15 : 1.3));
        ball.material.color.copy(e.color);
        ball.material.emissive.copy(e.color);
        ball.material.emissiveIntensity = on ? 1 + beat * 0.25 : 0.9;
        if (!on) return;
        const wave = (t * 1.2) % 1, h = this.halo[i];
        h.visible = true;
        h.position.copy(s);
        h.material.color.copy(e.color);
        h.material.opacity = (1 - wave) * 0.6;
        h.scale.setScalar(size * (1 + wave * 1.3));
      });
    }
  }
}
