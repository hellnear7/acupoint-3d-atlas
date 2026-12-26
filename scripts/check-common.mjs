// 点検のスクリプトに共通の確かめ方。どのデータでも、出典と動きは同じ決まりにする。
/** 出典に、題名・URL・種類・確かめ方がそろっているか。 */
export function checkSources(sources, bad) {
  bad(new Set(sources.map(s => s.id)).size === sources.length, '出典の ID が重なっている');
  for (const s of sources) bad(/^https?:\/\//.test(s.url) && s.title && s.kind && s.read, `出典 ${s.id}: 題名・URL・確かめ方のどれかが無い`);
}
/** どの手順にも動きがあり、コマの指定が正しいか。 */
export function checkMotion(id, steps, animation, rig, bad) {
  if (!animation) return bad(false, `${id}: 動きが無い`);
  steps.forEach((_, i) => bad(animation.frames.some(f => f.step === i), `${id}: 手順 ${i + 1} の動きが無い`));
  for (const f of animation.frames) bad(f.step < steps.length && rig.postures[f.posture], `${id}: 手順か姿勢の指定が正しくない`);
}
