// 姿勢の計算。関節の角度は「曲げる・開く・回す」で書き、3D の回転に直すのはここだけにする。
const D = Math.PI / 180;

/** pair の付いた定義を、左（L）と右（R）に分ける。体の左が x のプラス。 */
export function expandPairs(defs, link = 'parent') {
  const paired = new Set(Object.entries(defs).filter(([, d]) => d.pair).map(([k]) => k));
  const out = {};
  for (const [name, d] of Object.entries(defs)) {
    if (!d.pair) { out[name] = { ...d }; continue; }
    for (const [side, sign] of [['L', 1], ['R', -1]]) out[name + side] = { ...d, at: [d.at[0] * sign, d.at[1], d.at[2]], [link]: d[link] && (paired.has(d[link]) || PAIRED_JOINTS.has(d[link]) ? d[link] + side : d[link]) };
  }
  return out;
}
const PAIRED_JOINTS = new Set(['hip', 'knee', 'ankle', 'toe', 'shoulder', 'elbow', 'wrist']);

/**
 * 関節の角度（度）を、x・y・z の回転（ラジアン）にする。
 * flex: 曲げる（腰・首は前へ、股関節・肩はももや腕を前へ、膝は後ろへ、足首・足の親指は反らせる）。abd: 外へ開く。rot: 内へ回す。side: 体の右へ倒す。twist: 体の右へ回す。
 * 関節ではない body だけは lift を持ち、体全体を上へ動かす（つま先立ちなど）。
 */
export function toEuler(joint, { flex = 0, abd = 0, rot = 0, side = 0, twist = 0 } = {}) {
  const left = joint.endsWith('L') ? 1 : -1;
  const base = joint.replace(/[LR]$/, '');
  if (base === 'hip' || base === 'shoulder') return [-flex * D, -left * rot * D, left * abd * D];
  if (base === 'knee') return [flex * D, 0, left * abd * D];
  if (base === 'elbow') return [-flex * D, 0, 0];
  if (base === 'ankle' || base === 'toe') return [-flex * D, 0, 0];
  if (base === 'wrist') return [-flex * D, 0, 0];
  return [flex * D, -twist * D, side * D];
}

const KEYS = ['flex', 'abd', 'rot', 'side', 'twist', 'lift'];
/** 2 つの姿勢の間。t は 0〜1。 */
export function mixPose(a, b, t) {
  const out = {};
  for (const j of new Set([...Object.keys(a), ...Object.keys(b)])) {
    out[j] = {};
    for (const k of KEYS) {
      const from = a[j]?.[k] ?? 0, to = b[j]?.[k] ?? 0;
      if (from || to) out[j][k] = from + (to - from) * t;
    }
  }
  return out;
}
export const ease = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 姿勢に、別の動きを k 倍して足す。 */
export function addPose(pose, extra, k) {
  const out = { ...pose };
  for (const [j, angles] of Object.entries(extra)) {
    out[j] = { ...out[j] };
    for (const [a, v] of Object.entries(angles)) out[j][a] = (out[j][a] ?? 0) + v * k;
  }
  return out;
}

/**
 * 体の表面や骨の 1 点が、どの関節にどれだけ付いて動くか。{ 関節の名前: 重み } で、合計は 1。
 * 境目をまたぐ所は 2 つ以上の関節に分け、曲げたときに皮膚がちぎれないようにする。
 */
export function weightsAt(x, y, z = 0) {
  const s = x >= 0 ? 'L' : 'R', ax = Math.abs(x), w = {};
  const add = (j, v) => { if (v > 0.001) w[j] = (w[j] ?? 0) + v; };
  let arm = y > 0.4 ? smooth(0.29, 0.36, ax) : smooth(0.33, 0.4, ax);
  if (y > 1.12 || y < -0.45) arm = 0;
  if (arm > 0) {
    const elbow = smooth(0.56, 0.42, y), wrist = smooth(0.05, -0.03, y);
    add(`shoulder${s}`, arm * (1 - elbow)); add(`elbow${s}`, arm * elbow * (1 - wrist)); add(`wrist${s}`, arm * elbow * wrist);
  }
  const body = 1 - arm;
  if (body <= 0.001) return w;
  // 脚は、鼠径部の斜めの線より下
  const crease = 0.02 + (ax - 0.165) * 0.55;
  const leg = smooth(crease + 0.1, crease - 0.12, y) * smooth(-0.01, 0.03, ax + (y < -0.2 ? 0.03 : 0));
  if (leg > 0) {
    const knee = smooth(-0.76, -0.93, y), ankle = smooth(-1.5, -1.6, y);
    add(`hip${s}`, body * leg * (1 - knee)); add(`knee${s}`, body * leg * knee * (1 - ankle)); 
    // 足の親指だけは、力を調べる検査で別に動かす
    const toe = smooth(0.158, 0.184, z) * smooth(0.187, 0.174, ax);
    add(`ankle${s}`, body * leg * knee * ankle * (1 - toe)); add(`toe${s}`, body * leg * knee * ankle * toe);
  }
  const trunk = body * (1 - leg);
  if (trunk > 0.001) {
    const lumbar = smooth(0.18, 0.34, y), thorax = smooth(0.46, 0.66, y), neck = smooth(1.12, 1.24, y), head = smooth(1.3, 1.42, y);
    add('pelvis', trunk * (1 - lumbar)); add('lumbar', trunk * lumbar * (1 - thorax)); add('thorax', trunk * thorax * (1 - neck)); add('neck', trunk * neck * (1 - head)); add('head', trunk * head);
  }
  return w;
}
