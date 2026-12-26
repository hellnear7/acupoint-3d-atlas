// 検査のアニメーションの進み方。3D も画面も知らず、「何コマ目の、どれだけ進んだか」から姿勢を求める。
import { mixPose, ease } from './pose.js';

export const MOVE = 1.3, HOLD = 2.6;

export class Timeline {
  constructor(animation, rig) {
    this.frames = animation.frames.map(f => ({ ...f, full: merge(rig.postures[f.posture].pose, f.pose ?? {}) }));
    this.index = 0;
    this.time = 0;
    this.playing = false;
  }
  get frame() { return this.frames[this.index]; }
  get atEnd() { return this.index === this.frames.length - 1; }
  go(i, { settled = false } = {}) {
    this.index = Math.max(0, Math.min(this.frames.length - 1, i));
    this.time = settled ? MOVE : 0;
  }
  play() { if (this.atEnd && this.time >= MOVE) this.go(0); this.playing = true; }
  pause() { this.playing = false; }

  /** dt 秒だけ進める。コマが変わったら true。 */
  tick(dt) {
    this.time += dt;
    if (!this.playing || this.time < MOVE + HOLD) return false;
    if (this.atEnd) { this.playing = false; return true; }
    this.go(this.index + 1);
    return true;
  }
  /** いまの体の形。from と to は姿勢の名前。 */
  state() {
    const now = this.frame, before = this.frames[this.index - 1] ?? now, t = ease(Math.min(1, this.time / MOVE));
    const pose = mixPose(before.full, now.full, t);
    const { swing } = now, after = this.time - MOVE;
    if (swing && after > 0) {
      const { joint, ...angles } = swing, k = Math.sin(after * 2.6) ** 2;
      pose[joint] = { ...pose[joint] };
      for (const [a, v] of Object.entries(angles)) pose[joint][a] = (pose[joint][a] ?? 0) + v * k;
    }
    return { from: before.posture, to: now.posture, t, pose };
  }
  /** 動きが残っているか。止まっていれば描き直さなくてよい。 */
  get moving() { return this.playing || this.time < MOVE || Boolean(this.frame.swing); }
}
function merge(base, extra) {
  const out = structuredClone(base);
  for (const [j, v] of Object.entries(extra)) out[j] = { ...out[j], ...v };
  return out;
}
