// 検査のアニメーションの進み方。3D も画面も知らず、「何コマ目の、どれだけ進んだか」から姿勢を求める。
import { mixPose, addPose, ease } from './pose.js';

export const MOVE = 1.3, HOLD = 2.6;
/** 繰り返す動きは、HOLD の間に times 往復（書かなければ 2）して、もとの形で終わる。 */
const PACE = Math.PI / HOLD;

export class Timeline {
  constructor(animation, rig) {
    this.frames = animation.frames.map(f => ({ ...f, full: merge(rig.postures[f.posture].pose, f.pose ?? {}) }));
    this.index = 0;
    this.time = 0;
    this.playing = false;
    this.frozen = false;
  }
  get frame() { return this.frames[this.index]; }
  get atEnd() { return this.index === this.frames.length - 1; }
  go(i, { settled = false } = {}) {
    this.index = Math.max(0, Math.min(this.frames.length - 1, i));
    this.time = settled ? MOVE + HOLD : 0;
    this.frozen = false;
  }
  play() { if (this.atEnd && this.time >= MOVE) this.go(0); this.playing = true; this.frozen = false; }
  /** その場で止める。動きの途中なら、途中の形のままにする。 */
  pause() { this.playing = false; this.frozen = true; }

  /** dt 秒だけ進める。コマが変わったら true。 */
  tick(dt) {
    if (this.frozen) return false;
    this.time += dt;
    if (!this.playing || this.time < MOVE + HOLD) return false;
    if (this.atEnd) { this.playing = false; return true; }
    this.go(this.index + 1);
    return true;
  }
  /** いまの体の形。from と to は姿勢の名前。 */
  state() {
    const now = this.frame, before = this.frames[this.index - 1] ?? now, t = ease(Math.min(1, this.time / MOVE));
    const pose = mixPose(before.full, now.full, t), after = this.time - MOVE;
    // swing は繰り返す動き。{ 関節: 角度 } の幅で、行って戻る
    const swung = now.swing && after > 0 ? addPose(pose, now.swing, Math.sin(Math.min(after, HOLD) * PACE * (now.times ?? 2)) ** 2) : pose;
    return { from: before.posture, to: now.posture, t, pose: swung };
  }
  /** 動きが残っているか。止まっていれば描き直さなくてよい。 */
  get moving() { return !this.frozen && (this.playing || this.time < MOVE + (this.frame.swing ? HOLD : 0)); }
}
function merge(base, extra) {
  const out = structuredClone(base);
  for (const [j, v] of Object.entries(extra)) out[j] = { ...out[j], ...v };
  return out;
}
