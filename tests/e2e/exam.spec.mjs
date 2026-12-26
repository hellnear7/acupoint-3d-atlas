// 症状から調べる（検査フロー）。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';
import { Exam } from '../../js/core/exam.js';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));
const data = load('data/symptoms/low-back-pain.json');
const animations = load('data/animations.json').animations;
const exam = new Exam(data, animations);
const START = ['no', 'no', 'no'];

/** その点にたどり着く、一番短い答えの並び。 */
function pathTo(node) {
  const queue = [{ at: data.flow.start, answers: [] }];
  for (const { at, answers } of queue) {
    if (at === node) return answers;
    for (const [a, to] of Object.entries(exam.node(at)?.next ?? {})) queue.push({ at: to, answers: [...answers, a] });
  }
}
class ExamApp extends App {
  async start(...answers) { await this.open('#/exam/low-back-pain'); await expect(this.$('.exam[data-node]')).toBeVisible(); await this.choose(...answers); }
  async choose(...answers) { for (const a of answers) { const before = await this.node(); await this.$(`[data-answer="${a}"]`).click(); await expect(this.$(`.exam[data-node="${before}"]`)).toHaveCount(0); } }
  /** カメラも体も動き終わるまで待つ。繰り返す動きがあるコマでは、カメラだけを待つ。 */
  async settled() { await this.cameraStill(); await this.page.waitForFunction(() => document.getElementById('view').dataset.motion === 'still', null, { timeout: 2500 }).catch(() => {}); }
  node() { return this.$('.exam').getAttribute('data-node'); }
  /** 狭い画面では、タブで切り替えて見る。 */
  async part(id) { if (await this.$('.exam-tabs').isVisible()) await this.$(`[data-exam="${id}"]`).click(); }
  async level(candidate) { await this.part('likelihood'); const v = await this.$(`[data-candidate="${candidate}"]:visible`).getAttribute('data-level'); await this.part('step'); return v; }
  async state(node) { await this.part('map'); const s = await this.$(`[data-node="${node}"][data-state]`).getAttribute('data-state'); await this.part('step'); return s; }
}

test('最初に危険なサインを確認し、当てはまれば検査を進めず受診・紹介を示す', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start();
  expect(await app.node()).toBe('emergency');
  await app.choose('yes');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-now');
  await expect(app.$('#outcome')).toContainText('119 番');
  await expect(app.$('[data-answer]')).toHaveCount(0);
  await app.$('#btn-exam-back').click();
  await app.choose('no', 'yes');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-soon');
  await app.$('#btn-exam-back').click();
  await app.choose('unclear');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-check');
});

test('答えると道が進み、可能性が上がり、まとめに支える所見が出る', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee');
  await expect(app.$('#last-change')).toContainText('手がかりなし → やや高い');
  expect(await app.level('root')).toBe('1');
  await app.choose('no', 'pos');
  await expect(app.$('#last-change')).toContainText('やや高い → 高い');
  expect(await app.level('root')).toBe('2');
  expect(await app.level('stenosis')).toBe('-1');
  expect(await app.level('hip')).toBe('none');
  expect(await app.state('slr')).toBe('done');
  expect(await app.state('neuro')).toBe('now');
  expect(await app.state('slump')).toBe('off');
  expect(await app.state('summary')).toBe('ahead');
  await app.choose('match');
  await expect(app.$('[data-likely="root"]')).toContainText('下肢伸展挙上テスト');
  await expect(app.$('#outcome')).toHaveAttribute('data-undetermined', 'false');
  await expect(app.$('.exam')).toContainText('原因が決まったわけではない');
  await expect(app.$('#disclaimer')).toContainText('診断の代わりにはならない');
});

test('陰性が続くと次の検査に進み、最後は「特定できない」と次にすることを示す', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'back', 'wide');
  expect(await app.node()).toBe('centralization');
  await app.choose('same');
  await expect(app.$('#last-change')).toContainText('動かない');
  await app.choose('neg', 'neg');
  await expect(app.$('#outcome')).toHaveAttribute('data-undetermined', 'true');
  await expect(app.$('.exam')).toContainText('間違えたわけではなく');
  await expect(app.$('.exam')).toContainText('次にすること');
});

test('ブラウザの「戻る」で 1 つ前の手順に戻る。見返すだけなら答えは消えず、変えるときは確かめる', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee', 'no', 'pos');
  await page.goBack();
  await expect(app.$('.exam[data-node="slr"]')).toBeVisible();
  await page.goBack();
  await expect(app.$('.exam[data-node="walking"]')).toBeVisible();
  await expect(app.$('[data-answer="no"]')).toContainText('選んだ答え');
  // 同じ答えなら、そのまま進める
  await app.choose('no');
  expect(await app.node()).toBe('slr');
  await app.$('#btn-exam-back').click();
  await app.$('[data-answer="yes"]').click();
  await expect(app.$('#confirm-change')).toContainText('この先の 1 個の答えが消えます');
  expect(await app.node()).toBe('walking');
  await app.$('#btn-change').click();
  await expect(app.$('.exam[data-node="romberg"]')).toBeVisible();
  expect(await app.level('root')).toBe('1');
});

test('途中で危険なサインに気づいたら、どの検査からでも受診・紹介へ進める', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'back', 'center');
  await app.$('#btn-alert').click();
  await expect(app.$('#alert-choices')).toContainText('尿や便が出にくい');
  await app.$('[data-alert="refer-now"]').click();
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-now');
  await expect(app.$('.exam')).toContainText('途中で気づいた');
});

test('別の入口へ移って戻っても答えは残る。保存も、URL への記録もしない', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open();
  const before = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
  await app.start(...START, 'groin');
  await app.section('anatomy');
  await app.section('exam');
  await app.$('.symptom').click();
  await expect(app.$('.exam[data-node="hip-rotation"]')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/exam/low-back-pain');
  expect(new URL(page.url()).search).toBe('');
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).toBe(before);
  // 自由に書き込める欄が無い
  await expect(app.$('#panel input, #panel textarea, #panel [contenteditable]')).toHaveCount(0);
  await page.reload();
  await expect(app.$('.exam[data-node="emergency"]')).toBeVisible();
});

test('学習用であることを、症状を選ぶ画面と最初の手順に示す', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open('#/exam');
  await expect(app.$('.exam')).toContainText('診断の代わりにはならない');
  await app.$('.symptom').click();
  await expect(app.$('#exam-intro')).toContainText('診断の代わりにはならない');
});

const tests = data.flow.nodes.filter(n => exam.item(n.id).type === 'test');
for (const half of [0, 1]) {
  test(`どの検査にも、目的・手順・見方・注意・部位・限界・出典と、動きがある（${half + 1}/2）`, async ({ page }) => {
    const app = new ExamApp(page);
    await app.open('#/exam/low-back-pain');
    await expect(app.$('[data-toast="load"]')).toHaveCount(0, { timeout: 20_000 });
    for (const n of tests.filter((_, i) => i % 2 === half)) {
      const item = exam.item(n.id);
      if (await app.$('#btn-exam-restart').isEnabled()) await app.$('#btn-exam-restart').click();
      await app.choose(...pathTo(n.id));
      expect(await app.node()).toBe(n.id);
      for (const f of ['purpose', 'steps', 'targets', 'positive', 'cautions']) expect((await app.examField(f)).length, `${n.id}: ${f}`).toBeGreaterThan(5);
      await app.$('#evidence summary').click();
      await expect(app.$('.exam [data-field="limits"]')).toBeVisible();
      expect(await app.$('.exam [data-field="sources"] a').count()).toBe(item.sources.length);
      expect(await app.$('.exam [data-field="unverified"]').count(), `${n.id}: 未確認の表示`).toBe(item.unverified.length ? 1 : 0);
      const frames = animations[item.animation].frames.length;
      await expect(app.$('#frame-count')).toHaveText(new RegExp(`/ ${frames}$`));
      await app.$('#btn-frame-next').click();
      await expect(app.$('#btn-play')).toHaveAttribute('data-playing', 'false');
      // 調べている所が光っている
      await app.settled();
      expect(await app.litShare({ whole: true }), `${n.id}: 光っている所`).toBeGreaterThan(0);
    }
  });
}

test('動きを再生・停止・コマ送りでき、いまの手順に印が付く', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee', 'no');
  await expect(app.$('[data-toast="load"]')).toHaveCount(0, { timeout: 20_000 });
  const play = app.$('#btn-play'), count = app.$('#frame-count'), current = app.$('.steps [aria-current="true"]');
  await expect(play).toHaveAttribute('data-playing', 'true');
  await expect(count).toHaveText('2 / 5', { timeout: 10_000 });
  await play.click();
  await expect(play).toHaveAttribute('data-playing', 'false');
  await page.waitForTimeout(4200);
  await expect(count).toHaveText('2 / 5');
  await app.$('#btn-frame-next').click();
  await expect(count).toHaveText('3 / 5');
  await expect(current).toContainText('最初に症状が出た所で止め');
  await expect(app.$('.label3d.hand:visible').first()).toBeVisible();
  await app.$('#btn-frame-back').click();
  await expect(count).toHaveText('2 / 5');
  await app.$('[data-step="4"]').click();
  await expect(count).toHaveText('5 / 5');
  await app.settled();
  const still = await app.frame();
  await page.waitForTimeout(500);
  expect(await app.changed(still, await app.frame()), '止めている間は動かない').toBeLessThan(0.0005);
  await app.$('#btn-frame-back').click();
  await app.settled();
  expect(await app.changed(still, await app.frame()), 'コマを変えると形が変わる').toBeGreaterThan(0.01);
});

test('データのファイルを足すだけで、別の症状が選べる', async ({ page }) => {
  await page.route('**/data/symptoms/index.json', r => r.fulfill({ json: { symptoms: [{ id: 'low-back-pain', name: '腰が痛い', file: 'low-back-pain.json' }, { id: 'example-shoulder', name: 'テスト用の症状', file: 'shoulder.json' }] } }));
  await page.route('**/data/symptoms/shoulder.json', r => r.fulfill({ json: load('tests/fixtures/shoulder.json') }));
  const app = new ExamApp(page);
  await app.open('#/exam');
  await app.$('.symptom').filter({ hasText: 'テスト用の症状' }).click();
  await app.choose('no', 'pos');
  await expect(app.$('[data-likely="example"]')).toBeVisible();
});

test('症状のデータが読めないときは、知らせて選ぶ画面に戻る', async ({ page }) => {
  page.allowProblems(/symptoms|症状|503|Failed to load/);
  await page.route('**/data/symptoms/low-back-pain.json', r => r.fulfill({ status: 503, body: '' }));
  const app = new ExamApp(page);
  await app.open('#/exam/low-back-pain');
  await expect(app.$('.symptom')).toBeVisible();
  await expect(app.$('[data-toast="fail"]')).toContainText('読み込めませんでした');
});

test('検査の画面でも、横にはみ出さず、文字が 12px 以上ある', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee', 'no');
  const measure = () => page.evaluate(() => {
    const small = [], wide = [];
    for (const e of document.querySelectorAll('#panel *, #flow *')) {
      const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()), s = getComputedStyle(e), box = e.getBoundingClientRect();
      if (!own || !box.width) continue;
      if (parseFloat(s.fontSize) < 12) small.push(`${e.tagName} ${s.fontSize}`);
      if (!e.closest('.flow-scroll') && box.right > innerWidth + 1) wide.push(e.textContent.slice(0, 20));
    }
    return { small: [...new Set(small)], wide };
  });
  expect(await measure()).toEqual({ small: [], wide: [] });
  for (const p of ['likelihood', 'map', 'step']) { await app.part(p); expect(await measure(), p).toEqual({ small: [], wide: [] }); }
});
