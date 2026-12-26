// ツボの印。近づくほど小さくし、正確な位置と周りの組織が見えるようにする。
import { Group, SphereGeometry, Mesh, MeshStandardMaterial, MeshBasicMaterial, Color, Vector3 } from '../../lib/three.js';

export class PointMarkers {
  constructor(stage, points, colorOf) {
    this.stage = stage;
    this.group = new Group();
    stage.scene.add(this.group);
    this.byCode = new Map();
    this.active = null;
    this.hovered = null;
    const ball = new SphereGeometry(0.018, 16, 12), halo = new SphereGeometry(0.032, 14, 10), hitArea = new SphereGeometry(0.036, 8, 6);
    this.halo = [0, 1].map(() => { const m = new Mesh(halo, new MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; this.group.add(m); return m; });
    const hidden = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    for (const p of points) {
      const color = new Color(colorOf(p));
      const mat = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.35 });
      const meshes = (p.bilateral ? [1, -1] : [1]).map(side => {
        const m = new Mesh(ball, mat);
        m.position.set(p.pos[0] * side, p.pos[1], p.pos[2]);
        const hit = new Mesh(hitArea, hidden);
        hit.userData.code = p.code;
        m.add(hit);
        m.userData.hit = hit;
        this.group.add(m);
        return m;
      });
      this.byCode.set(p.code, { point: p, meshes, mat, color, at: meshes.map(m => m.position.toArray()), visible: true });
    }
    stage.onFrame((t, dt, draw) => this.#frame(t, draw));
  }

  show(codes) {
    for (const [code, e] of this.byCode) {
      e.visible = codes.has(code);
      e.meshes.forEach(m => { m.visible = e.visible; });
    }
    this.stage.invalidate();
  }
  setActive(code) { this.active = code; this.stage.setAnimating('point', Boolean(code)); }
  setHovered(code) { if (this.hovered !== code) { this.hovered = code; this.stage.invalidate(); } }
  visibleCodes() { return [...this.byCode].filter(([, e]) => e.visible).map(([c]) => c); }
  distance(code) { return Math.min(...this.byCode.get(code).meshes.map(m => m.position.distanceTo(this.stage.camera.position))); }

  pick(ndc) {
    if (!this.group.visible) return null;
    const hits = this.stage.cast(ndc, [...this.byCode.values()].flatMap(e => (e.visible ? e.meshes.map(m => m.userData.hit) : [])));
    return hits.length ? { code: hits[0].object.userData.code, distance: hits[0].distance } : null;
  }

  /** そのツボが見える向きから寄る。 */
  focus(code, close = false) {
    const [x, y, z] = this.byCode.get(code).at[0];
    const far = close ? 0.75 : 1.5;
    const top = y > 1.55;
    const n = new Vector3(x * 0.8, 0, z + 0.04);
    const theta = Math.abs(x) < 0.02 ? (z < -0.02 ? Math.PI : 0) : Math.atan2(n.x, n.z);
    this.stage.flyTo({ target: [x, y, z], radius: top ? far * 0.85 : far, theta: theta + (z < -0.04 ? -0.12 : 0.12), phi: top ? 0.4 : 1.42 });
  }

  #frame(t, draw) {
    if (!draw || !this.group.visible) return;
    const cam = this.stage.camera.position;
    const size = m => Math.max(0.14, Math.min(1.15, m.position.distanceTo(cam) * 0.2));
    this.halo.forEach(h => { h.visible = false; });
    for (const [code, e] of this.byCode) {
      if (!e.visible) continue;
      const on = code === this.active, hover = code === this.hovered;
      const k = on ? 1.3 + Math.sin(t * 5) * 0.15 : hover ? 1.3 : 1;
      e.mat.emissiveIntensity = on ? 1 + Math.sin(t * 5) * 0.25 : hover ? 0.9 : 0.55;
      e.meshes.forEach((m, i) => {
        m.scale.setScalar(size(m) * k);
        if (!on) return;
        const wave = (t * 1.2) % 1, h = this.halo[i];
        h.visible = true;
        h.position.copy(m.position);
        h.material.color.copy(e.color);
        h.material.opacity = (1 - wave) * 0.6;
        h.scale.setScalar(size(m) * (1 + wave * 1.3));
      });
    }
  }
}
