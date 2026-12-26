import { Raycaster, Vector3 } from '../../lib/three.js';

// 体の表面のある場所を、どの向きから見ると見やすいか。体や手足の中心線から外へ向かう向きを返す。
export function outward([x, y, z], { limb } = {}) {
  const side = Math.sign(x) || 1;
  const ax = Math.abs(x);
  // limb（arm か leg）を渡さないときは、場所から見当を付ける
  const arm = limb ? limb === 'arm' && ax > 0.24 : ax > 0.3 && y > -0.5;
  const leg = limb ? limb === 'leg' && y < 0.1 : ax < 0.3 && y < -0.12;
  const [cx, cz] = arm ? [0.33 + Math.max(0, Math.min(1, (1 - y) / 1)) * 0.19, y < 0.4 ? 0.0 : -0.07] : leg ? [0.165, -0.05] : [0, -0.06];
  const dx = (arm || leg ? ax - cx : ax * 0.7) * (arm ? 0.6 : 1), dz = z - cz;
  if (Math.hypot(dx, dz) < 0.012) return 0;
  // 腕と脚は、内側から見ると胴やもう一方の脚に隠れる。前か後ろに回す
  const inner = (arm || leg) && dx < 0;
  const theta = Math.atan2(inner ? 0.12 * Math.abs(dz) : dx, dz === 0 ? 0.001 : dz);
  return side * theta;
}

/** 下から見ないと見えないツボ（足の裏・会陰）。 */
const BELOW = new Set(['KI1', 'CV1']);
/** ツボが見える向き。脇腹のツボを腕のツボと取り違えないよう、手足かどうかは部位で決める。 */
export function pointView({ code, pos, region }) {
  const y = pos[1];
  const limb = region === '上肢' || (region === '手・足' && y > -0.6) ? 'arm' : region === '下肢' || region === '手・足' ? 'leg' : 'none';
  if (BELOW.has(code)) return { theta: 0, phi: 2.7 };
  const phi = y > 1.55 ? 0.4 : region === '手・足' && y < -1.55 ? 0.95 : 1.42;
  return { theta: outward(pos, { limb }), phi };
}

const cache = new WeakMap();
const ANGLES = [0, 0.5, -0.5, 1.05, -1.05, 1.6, -1.6, 2.3, -2.3, Math.PI];

/**
 * blockers に隠れにくい向きを選ぶ。候補の向きごとに、部品の表面の何点が見えるかを数える。
 * prefer に近く、水平に近い向きほど有利にし、少し隠れるくらいなら自然な向きを選ぶ。
 */
export function bestView(stage, { meshes, blockers, prefer }) {
  const phi = 1.42;
  if (!blockers.length) return { theta: prefer, phi };
  const saved = cache.get(meshes[0]);
  if (saved?.n === meshes.length) return saved;
  const spots = [];
  for (const m of meshes) {
    const p = m.geometry.attributes.position, step = Math.max(1, Math.floor((p.count * meshes.length) / 14));
    for (let i = 0; i < p.count; i += step) spots.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  }
  const ray = new Raycaster();
  let best = null;
  for (const [tilt, up] of [[1.42, 0], [0.9, 0.12], [2.15, 0.12]]) {
    for (const turn of ANGLES) {
      const theta = prefer + turn, s = Math.sin(tilt);
      const dir = new Vector3(s * Math.sin(theta), Math.cos(tilt), s * Math.cos(theta));
      let seen = 0;
      for (const v of spots) {
        // 部品の表面そのものに当たらないよう、少し浮かせた所からカメラの方へ線を延ばす
        ray.set(v.clone().addScaledVector(dir, 0.006), dir);
        ray.far = 1.5;
        if (ray.intersectObjects(blockers, false).length === 0) seen += 1;
      }
      const score = seen / spots.length - up - Math.abs(turn) * 0.09;
      if (!best || score > best.score) best = { theta, phi: tilt, score, n: meshes.length };
    }
    if (best.score > 0.8) break;
  }
  cache.set(meshes[0], best);
  return best;
}

/**
 * 部品が見える向きから寄る。blocker の層がまだ届いていないときは false を返す（届いたらもう一度呼ぶ）。
 * limb は手足の中心線を決めるために使う。
 */
export function focusParts(stage, layers, { layer, parts, side = null, limb = '', blocker = null }) {
  const meshes = parts.flatMap(base => layers.meshes(layer, base, side));
  const box = layers.box(layer, parts, side);
  if (!box) return false;
  const at = ['x', 'y', 'z'].map(k => (box.min[k] + box.max[k]) / 2);
  const out = outward(at, { limb: limb || 'none' });
  // 正面と真後ろからは奥行きが分かりにくいので、少し斜めから見る
  const prefer = Math.abs(at[0]) < 0.03 ? out + 0.35 : out;
  const cover = blocker && layers.get(blocker);
  const { theta, phi } = bestView(stage, { meshes, blockers: cover?.group.visible ? layers.near(blocker, box) : [], prefer });
  stage.frame(box, { theta, phi, margin: 1.45, min: 0.7 });
  return cover?.status !== 'loading';
}
