// 症状から調べる（検査フロー）。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';
import { Exam } from '../../js/core/exam.js';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));
const data = load('data/symptoms/low-back-pain.json');
const animations = load('data/animations.json').animations;
const exam = new Exam(data, animations);
/** 危険なサインの確認を、すべて「無い」で通る答え。 */
/** 危険なサインの一覧。文言を直しても、テストは中身を見る。 */
const SIGNS = Object.fromEntries(load('data/symptoms/low-back-pain.json').items.filter(i => i.type === 'check').map(i => [i.id, i.list]));
const START = ['no', 'no', 'no', 'no'];

/** その点にたどり着く、一番短い答えの並び。 */
function pathTo(node) {
  const queue = [[]];
  for (const path of queue) {
    const { at } = exam.walk(path);
    if (at === node) return path.map(s => s.answer);
    for (const a of exam.item(at)?.answers ?? []) queue.push([...path, { node: at, answer: a.id }]);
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
  async state(node, chart = 'full') { await this.part('map'); await this.$(`button[data-flow="${chart}"]`).click(); const s = await this.$(`.flow [data-node="${node}"]`).getAttribute('data-state'); await this.part('step'); return s; }
  /** 最初の手順に戻す。答えが 2 つ以上あれば、確かめる枠が出る。 */
  async restart() {
    await this.$('#btn-exam-restart').click();
    if (await this.$('#btn-restart-yes').isVisible()) await this.$('#btn-restart-yes').click();
    await expect(this.$(`.exam[data-node="${data.flow.start}"]`)).toBeVisible();
  }
  outcome() { return this.$('#outcome').getAttribute('data-outcome'); }
}

test('最初に危険なサインを確認し、当てはまれば検査を進めず受診・紹介を示す', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start();
  expect(await app.node()).toBe('emergency');
  await app.choose('yes');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-now');
  await expect(app.$('#outcome')).toContainText('119 番');
  await expect(app.$('.exam')).toContainText('診断の代わりにはならない');
  await expect(app.$('[data-answer]')).toHaveCount(0);
  // 1 つ前に戻って答え直せる。どの段階でも、あるときと分からないときは検査に進まない
  await app.$('#btn-exam-back').click();
  for (const [answers, want] of [[['unclear'], 'refer-check-today'], [['no', 'yes'], 'refer-today'], [['no', 'yes'], 'refer-soon'], [['no', 'yes'], 'refer-plan']]) {
    await app.choose(...answers);
    expect(await app.outcome()).toBe(want);
    await expect(app.$('.exam')).toContainText('すること');
    await app.$('#btn-exam-back').click();
    await expect(app.$('#outcome')).toHaveCount(0);
  }
  await app.choose('no');
  expect(await app.node()).toBe('spread');
});

test('答えると道が進み、可能性が上がり、まとめに支える所見が出る', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee');
  await expect(app.$('#last-change')).toContainText('手がかりなし → やや高い');
  expect(await app.state('nerve', 'rough')).toBe('now');
  // 選ばなかった道は、おおまかな図でも「これから」に見せない
  await app.part('map');
  await app.$('button[data-flow="rough"]').click();
  await expect(app.$('.flow g.edge.off').filter({ hasText: 'お尻・腰だけ' })).toHaveCount(1);
  await app.part('step');
  expect(await app.level('root')).toBe('1');
  await app.choose('no', 'pos');
  await expect(app.$('#last-change')).toContainText('やや高い → 高い');
  await expect(app.$('#last-change')).toContainText('なぜ次へ進むか');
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
  await app.start(...START, 'back', 'psis');
  expect(await app.node()).toBe('sij-cluster');
  await app.choose('unclear', 'same');
  await expect(app.$('#last-change')).toContainText('動かない');
  await app.choose('neg', 'neg');
  await expect(app.$('#outcome')).toHaveAttribute('data-undetermined', 'true');
  await expect(app.$('.exam')).toContainText('間違えたわけではなく');
  await expect(app.$('.exam')).toContainText('次にすること');
  // 問診だけの手がかりは、検査で支えられた候補とは分けて出す
  await expect(app.$('[data-likely]')).toHaveCount(0);
  await expect(app.$('#hints [data-hint="sij"]')).toBeVisible();
});

test('神経のはたらきで、感覚が無い・両脚の力が入りにくいと分かったら、救急へ進む', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee', 'no', 'pos');
  await expect(app.$('[data-answer="worse"]')).toContainText('感覚が無い');
  await expect(app.$('[data-answer="worse"]')).toContainText('両脚にしびれか力の入りにくさがある');
  await app.choose('worse');
  expect(await app.outcome()).toBe('refer-now');
});

test('陽性でも可能性が動かない検査では、その理由と、確かめる方法を示す', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'back', 'side', 'same', 'pos');
  await expect(app.$('#last-change')).toContainText('この検査では見分けられない');
  await app.choose('neg');
  await expect(app.$('[data-open="facet"]')).toContainText('局所麻酔の注射');
  // 出典で確かめていない内容には、どこに出しても「未確認」を付ける
  await expect(app.$('[data-open="disc"]')).toContainText('未確認: 日常の診療での扱い');
  await expect(app.$('[data-open="facet"]')).not.toContainText('未確認');
});

test('お尻の痛みでは、腰の検査のあとに、お尻の奥と股関節まで調べる', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'buttock', 'wide', 'same', 'neg', 'neg');
  expect(await app.node()).toBe('piriformis-late');
  await expect(app.$('#node-note')).toContainText('お尻の痛みなので');
  await app.choose('neg');
  expect(await app.node()).toBe('hip-late');
  await app.choose('pos');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'summary');
  await expect(app.$('[data-likely="hip"]')).toBeVisible();
});

test('画面の「戻る」とブラウザの「戻る」を混ぜても 1 つ前の手順に戻る。見返すだけなら答えは消えず、変えるときは確かめる', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee', 'no', 'pos');
  const at = node => expect(app.$(`.exam[data-node="${node}"]`)).toBeVisible();
  await page.goBack();
  await at('slr');
  await expect(app.$('#looking-back')).toBeVisible();
  await app.$('#btn-exam-back').click();
  await at('walking');
  await page.goBack();
  await at('spread');
  await page.goForward();
  await at('walking');
  await expect(app.$('[data-answer="no"]')).toContainText('選んだ答え');
  // 同じ答えなら、そのまま進める
  await app.choose('no');
  expect(await app.node()).toBe('slr');
  await app.$('#btn-exam-back').click();
  await at('walking');
  await app.$('[data-answer="yes"]').click();
  await expect(app.$('#confirm-change')).toContainText('この先の 1 個の答えが消える');
  await expect(app.$('#confirm-change')).toBeInViewport();
  expect(await app.node()).toBe('walking');
  await app.$('#btn-change').click();
  await at('romberg');
  expect(await app.level('root')).toBe('1');
  // 「いまの手順へ戻る」で、見返しを終える
  await app.$('#btn-exam-back').click();
  await app.$('#btn-latest').click();
  await at('romberg');
});

test('選ぶ画面から入り直したあとで前の履歴に戻っても、「戻る」は 1 つ前の手順に戻る', async ({ page }) => {
  const app = new ExamApp(page);
  const at = node => expect(app.$(`.exam[data-node="${node}"]`)).toBeVisible();
  /** 1 つ目の手順まで一気に戻る。 */
  const first = async () => { await app.part('map'); await app.$('button[data-flow="full"]').click(); await app.$('.flow [data-node="emergency"]').click(); await at('emergency'); };
  // 手順を 0・1・2・0・2 の順に見る
  await app.start('no', 'no');
  await first();
  await app.$('#btn-latest').click();
  await at('soon');
  // 選ぶ画面から入り直して、2・0・0・1 の順に見る
  await app.$('#nav [data-section="exam"]').click();
  await app.$('.symptom').click();
  await at('soon');
  await first();
  await first();
  await app.choose('no');
  await at('today');
  for (const node of ['emergency', 'emergency', 'soon', null, 'soon']) { await page.goBack(); if (node) await at(node); else await expect(app.$('.symptom')).toBeVisible(); }
  await app.$('#btn-exam-back').click();
  await at('today');
});

test('「最初から」は確かめてから消す。そのあとブラウザの「戻る」を押しても、消した答えは戻らない', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee');
  // 「全体の流れ」を見ているときや、続けて押したときも、確かめる枠が出るだけで消えない
  await app.part('map');
  await app.$('#btn-exam-restart').dblclick();
  await expect(app.$('#confirm-restart')).toBeInViewport();
  await app.$('#confirm-restart').getByText('やめる').click();
  expect(await app.node()).toBe('walking');
  await app.restart();
  await expect(app.$('#btn-exam-back')).toBeDisabled();
  expect(await app.level('root')).toBe('none');
  await page.goForward();
  await expect(app.$('.exam[data-node="emergency"]')).toBeVisible();
});

test('続けて 2 回押しても、次の手順の答えまでは選ばない', async ({ page, isMobile }) => {
  const app = new ExamApp(page);
  await app.start();
  await app.$('[data-answer="no"]').dblclick();
  await expect(app.$('.exam[data-node="today"]')).toBeVisible();
  if (isMobile) {
    await app.$('[data-answer="no"]').evaluate(e => e.scrollIntoView({ block: 'center' }));
    const box = await app.$('[data-answer="no"]').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.waitForTimeout(400);
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  }
  await page.waitForTimeout(200);
  expect(await app.node()).toBe(isMobile ? 'soon' : 'today');
});

test('途中で危険なサインに気づいたら、どの検査からでも受診・紹介へ進める。戻ると、元の答えのまま続けられる', async ({ page, isMobile }) => {
  const app = new ExamApp(page);
  await app.start();
  await expect(app.$('#btn-alert')).toHaveCount(0);
  await app.choose(...START, 'back', 'center', 'same');
  // 前の手順を見返しているときに気づいた場合
  await app.$('#btn-exam-back').click();
  await expect(app.$('.exam[data-node="centralization"]')).toBeVisible();
  await app.$('#btn-alert').click();
  if (!isMobile) await expect(app.$('.flow [data-node="centralization"]'), '図の見ている位置が変わらない').toBeInViewport();
  // 見出しは全部見えていて、開いた 1 つだけ中身が出る
  await expect(app.$('#alert-choices summary')).toHaveCount(3);
  for (const s of await app.$('#alert-choices summary').all()) await expect(s).toBeInViewport();
  await app.$('#alert-choices summary').first().click();
  await expect(app.$('#alert-choices [open]')).toContainText(SIGNS.emergency[0]);
  await app.$('[data-alert="refer-now"]').click();
  expect(await app.outcome()).toBe('refer-now');
  await expect(app.$('.exam')).toContainText('気づいた危険なサイン');
  await app.$('#btn-exam-back').click();
  await expect(app.$('.exam[data-node="centralization"]')).toBeVisible();
  await expect(app.$('[data-answer="same"]')).toContainText('選んだ答え');
  await app.$('#btn-latest').click();
  expect(await app.node()).toBe('kemp');
  // まとめまで進んだあとに気づいた場合
  await app.choose('neg', 'neg');
  await app.$('#btn-alert').click();
  await app.$('#alert-choices summary').nth(1).click();
  await app.$('[data-alert="refer-today"]').click();
  expect(await app.outcome()).toBe('refer-today');
  await app.$('#btn-exam-back').click();
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'summary');
});

test('おおまかな図の箱を押すと、詳しい図のその場所が開く。答えた手順は、図からも開ける', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start();
  await app.part('map');
  await expect(app.$('.flow-wrap')).toHaveAttribute('data-flow', 'rough');
  await app.$('.flow [data-node="back"]').click();
  await expect(app.$('.flow-wrap')).toHaveAttribute('data-flow', 'full');
  await expect(app.$('.flow [data-node="sij-cluster"]')).toBeInViewport();
  await app.part('step');
  await app.choose(...START, 'back');
  await app.part('map');
  await app.$('.flow [data-node="spread"]').click();
  await expect(app.$('.exam[data-node="spread"]')).toBeVisible();
});

test('別の入口へ移って戻っても答えは残る。保存も、URL への記録もしない', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open();
  const before = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
  await app.start(...START, 'groin');
  await app.section('anatomy');
  await app.section('exam');
  await expect(app.$('.exam[data-node="hip-rotation"]')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/exam/low-back-pain');
  expect(new URL(page.url()).search).toBe('');
  // 検査から別の入口へ移ると、検査の体は残らない
  await app.section('points');
  await expect(app.$('#stage-player')).toBeEmpty();
  await expect(app.$('#flow')).toBeHidden();
  await expect(app.$('.label3d.hand:visible')).toHaveCount(0);
  await app.section('exam');
  await expect(app.$('.exam[data-node="hip-rotation"]')).toBeVisible();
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

/** 同じ検査を 2 回使う所は、最初の点だけを見る。 */
const tests = data.flow.nodes.filter((n, i) => exam.item(n.id).type === 'test' && data.flow.nodes.findIndex(m => m.item === n.item) === i);
const paths = new Map(tests.map(n => [n.id, pathTo(n.id)]));
for (const part of [0, 1, 2, 3]) {
  test(`どの検査にも、目的・手順・見方・注意・部位・限界・出典と、動きがある（${part + 1}/4）`, async ({ page }) => {
    const app = new ExamApp(page);
    await app.open('#/exam/low-back-pain');
    await expect(app.$('[data-toast="load"]')).toHaveCount(0, { timeout: 20_000 });
    for (const n of tests.filter((_, i) => i % 4 === part)) {
      const item = exam.item(n.id);
      if (await app.$('#btn-exam-restart').isEnabled()) await app.restart();
      await app.choose(...paths.get(n.id));
      expect(await app.node()).toBe(n.id);
      // なぜ分かるかの解説: 仕組みの段・言えること・言えないこと
      await expect(app.$('#explain .chain li')).toHaveCount(item.explain.mechanism.length);
      await expect(app.$('#explain .says')).toHaveCount(2);
      for (const f of ['purpose', 'steps', 'targets', 'positive', 'cautions']) expect((await app.examField(f)).length, `${n.id}: ${f}`).toBeGreaterThan(5);
      await app.$('#evidence summary').click();
      await expect(app.$('.exam [data-field="limits"]')).toBeVisible();
      expect(await app.$('.exam [data-field="sources"] a').count()).toBe(item.sources.length);
      expect(await app.$('#evidence [data-field="unverified"]').count(), `${n.id}: 未確認の表示`).toBe(item.unverified.length ? 1 : 0);
      expect(await app.$('#explain [data-field="unverified"]').count(), `${n.id}: 解説の未確認の表示`).toBe(item.explain.unverified.length ? 1 : 0);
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

test('検査のファイルが読めなくても、ほかの入口は使える。検査は、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/検査のデータ|503|Failed to load/);
  let broken = true;
  await page.route('**/data/animations.json', r => (broken ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const app = new ExamApp(page);
  await app.open('#/points/LU7');
  await expect(app.$('#detail')).toContainText('LU7');
  await app.section('exam');
  await expect(app.$('#exam-failed')).toBeVisible();
  await app.section('anatomy');
  await expect(app.$('#panel .item').first()).toBeVisible();
  await app.section('exam');
  await expect(app.$('#exam-failed')).toBeVisible();
  broken = false;
  await app.$('#btn-exam-reload').click();
  await expect(app.$('.symptom')).toBeVisible();
});

test('検査の間は、ほかの入口のキー操作で体の表示が変わらない', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee', 'no');
  await app.loaded();
  await app.$('[data-step="0"]').click();
  await app.settled();
  const before = await app.frame();
  for (const key of ['m', 'b', 'o', 's', 'n', 'l', 'r']) await page.keyboard.press(key);
  await app.settled();
  expect(await app.changed(before, await app.frame())).toBeLessThan(0.001);
  await page.keyboard.press('Escape');
  await expect(app.$('.exam[data-node="walking"]')).toBeVisible();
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
  await expect(app.$('[data-toast="symptom"]')).toContainText('読み込めませんでした');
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

test('検査を部位から選び、手順・動き・なぜ分かるかを見て、次の検査へ進める', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open('#/exam');
  await app.$('#btn-tests').click();
  await expect(app.$('.item.test')).not.toHaveCount(0);
  await app.$('[data-region="shoulder"]').click();
  await expect(app.$('[data-group]')).toHaveCount(1);
  await app.$('[data-test="hawkins"]').click();
  await expect(app.$('.exam[data-test="hawkins"] [data-field="title"]')).toContainText('ホーキンス');
  await expect(app.$('#test-flags')).toBeVisible();
  await expect(app.$('#explain .chain li')).not.toHaveCount(0);
  await app.loaded();
  await app.$('[data-step="2"]').click();
  await expect(app.$('#frame-count')).toHaveText('3 / 5');
  await app.settled();
  expect(await app.litShare({ whole: true })).toBeGreaterThan(0);
  await app.$('#btn-test-after').click();
  await expect(app.$('.exam[data-test="hawkins"]')).toHaveCount(0);
  await page.goBack();
  await expect(app.$('.exam[data-test="hawkins"]')).toBeVisible();
  // 症状の流れにある検査からは、その流れへ移れる
  await app.open('#/exam/tests/slr');
  await app.$('a[href="#/exam/low-back-pain"]').click();
  await expect(app.$('.exam[data-node="emergency"]')).toBeVisible();
});

test('検査の一覧が読めないときは知らせ、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/検査の一覧|503|Failed to load/);
  let broken = true;
  await page.route('**/data/tests/index.json', r => (broken ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const app = new ExamApp(page);
  await app.open('#/exam/tests');
  await expect(app.$('#tests-failed')).toBeVisible();
  broken = false;
  await app.$('#btn-tests-reload').click();
  await expect(app.$('.item.test')).not.toHaveCount(0);
});

test('検査の一覧で、体のモデルが後から届いても、選んだコマのまま止まっている', async ({ page }) => {
  let deliver;
  const held = new Promise(r => { deliver = r; });
  await page.route('**/models/skin.glb', async r => { await held; await r.continue(); });
  const app = new ExamApp(page);
  await app.open('#/exam/tests/hawkins');
  await app.$('[data-step="2"]').click();
  await expect(app.$('#frame-count')).toHaveText(/^3 \//);
  deliver();
  await expect(app.$('[data-toast="load"]')).toHaveCount(0, { timeout: 20_000 });
  await expect(app.$('#frame-count')).toHaveText(/^3 \//);
  await expect(app.$('#btn-play')).toHaveAttribute('data-playing', 'false');
});

test('腰の検査にも、先に見る受診のサインが出る', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open('#/exam/tests/slr');
  await app.$('#test-flags summary').first().click();
  await expect(app.$('#test-flags')).toContainText('すぐ救急のサイン');
});

test('評価の基本: 関節の動きを選ぶと、軸と参考の角度が出て、体がその角度まで動く', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open('#/exam/tests');
  await app.$('[data-group="basics"] [data-test="rom"]').click();
  await expect(app.$('.exam[data-lesson="rom"] [data-field="title"]')).toContainText('関節可動域');
  await app.$('[data-move="knee-flex"]').first().click();
  await expect(app.$('#lesson-move')).toContainText('130°');
  await expect(app.$('#lesson-move')).toContainText('大腿骨');
  await expect(app.$('[data-toast="load"]')).toHaveCount(0, { timeout: 20_000 });
  await app.$('#lesson-move [data-step="0"]').click();
  await app.settled();
  const before = await app.frame();
  await app.$('#lesson-move [data-step="1"]').click();
  await app.settled();
  expect(await app.changed(before, await app.frame()), '膝が曲がる').toBeGreaterThan(0.003);
  await expect(app.$('.label3d.hand:visible').first()).toContainText('屈曲 130°');
  await app.$('#btn-tests-back').click();
  await expect(app.$('#test-regions')).toBeVisible();
});

test('引き出しテストのすねと、足首の引き出しのかかとは、矢印の向きへ動く', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open();
  const off = await page.evaluate(async () => {
    const { Body } = await import('/js/viewer/body.js'), { Stage } = await import('/js/viewer/stage.js'), { Layers } = await import('/js/viewer/layers.js'), { Vector3 } = await import('/lib/three.js');
    const get = async u => (await fetch(u)).json(), rig = await get('/data/rig.json'), { animations } = await get('/data/animations.json');
    const stage = new Stage(document.createElement('div')), body = new Body(stage, new Layers(stage, await get('/models/manifest.json'), { colorOf: () => null, hiddenIn: () => false, coverIn: () => false }), rig), out = [];
    for (const [id, a] of Object.entries(animations)) for (const f of a.frames) for (const [joint, swing] of Object.entries(f.swing ?? {})) {
      if (!swing.slide) continue;
      const pose = { ...rig.postures[f.posture].pose, ...f.pose }, [arrow] = f.arrows;
      body.set(f.posture, f.posture, 1, pose);
      const from = body.at(arrow.at).clone();
      body.set(f.posture, f.posture, 1, { ...pose, [joint]: { ...pose[joint], slide: swing.slide } });
      const angle = body.at(arrow.at).sub(from).angleTo(new Vector3(...arrow.dir)) * 180 / Math.PI;
      out.push([id, Math.round(angle)]);
    }
    return out;
  });
  expect(off.length).toBeGreaterThanOrEqual(4);
  expect(off.filter(([, angle]) => angle > 30)).toEqual([]);
});

test('可動域の見本で、手のひらと手の向きが、動きの名前と合っている', async ({ page }) => {
  const app = new ExamApp(page);
  await app.open();
  const seen = await page.evaluate(async () => {
    const { Body } = await import('/js/viewer/body.js'), { Stage } = await import('/js/viewer/stage.js'), { Layers } = await import('/js/viewer/layers.js');
    const get = async u => (await fetch(u)).json(), rig = await get('/data/rig.json'), { animations } = await get('/data/animations.json');
    const stage = new Stage(document.createElement('div')), body = new Body(stage, new Layers(stage, await get('/models/manifest.json'), { colorOf: () => null, hiddenIn: () => false, coverIn: () => false }), rig);
    const big = v => { const [, word] = [[v.x, '左', '右'], [v.y, '上', '下'], [v.z, '前', '後']].map(([n, a, b]) => [Math.abs(n), n > 0 ? a : b]).sort((a, b) => b[0] - a[0])[0]; return word; };
    return Object.fromEntries(['rom-forearm-pro', 'rom-forearm-sup', 'rom-wrist-flex', 'rom-wrist-ext', 'rom-wrist-rad', 'rom-wrist-uln'].map(id => [id, animations[id].frames.map(f => {
      body.set(f.posture, f.posture, 1, f.pose);
      const at = n => body.at(`${n}R`).clone(), fingers = at('middle-finger').sub(at('wrist')).normalize(), flat = v => v.addScaledVector(fingers, -v.dot(fingers));
      return { palm: big(flat(at('wrist-palm').sub(at('hand-back')))), thumb: big(flat(at('thumb').sub(at('wrist')))), side: fingers.x };
    })]));
  });
  // 右手で見る。体の内側は左
  expect(seen['rom-forearm-pro'].map(f => [f.palm, f.thumb])).toEqual([['左', '上'], ['下', '左']]);
  expect(seen['rom-forearm-sup'].map(f => [f.palm, f.thumb])).toEqual([['左', '上'], ['上', '右']]);
  const shift = id => seen[id][1].side - seen[id][0].side;
  expect(shift('rom-wrist-flex'), '手のひらの側（内）へ').toBeGreaterThan(0.5);
  expect(shift('rom-wrist-ext'), '手の甲の側（外）へ').toBeLessThan(-0.5);
  // 手のひらを下へ向けているので、親指の側が内、小指の側が外
  expect(shift('rom-wrist-rad'), '親指の側へ').toBeGreaterThan(0.2);
  expect(shift('rom-wrist-uln'), '小指の側へ').toBeLessThan(-0.5);
});

test('可能性の段階が、棒でも見える', async ({ page }) => {
  const app = new ExamApp(page);
  await app.start(...START, 'below-knee');
  await app.part('likelihood');
  const bar = app.$('[data-candidate="root"]:visible .bars i').first();
  await expect(bar).toBeVisible();
  expect((await bar.boundingBox()).height).toBeGreaterThan(4);
});
