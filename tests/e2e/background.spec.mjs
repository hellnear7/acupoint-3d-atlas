// 背景の要因: 手がかりから要因を探し、根拠の強さ・調べ方・することを見る。
import { readFileSync } from 'node:fs';
import { test, expect, App, plainTexts } from './app.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));
const data = load('data/background/low-back-pain.json'), HOME = '#/exam/low-back-pain/background';
const START = ['no', 'no', 'no', 'no'];
const clues = data.clues.flatMap(g => g.items);

class BackgroundApp extends App {
  async home() { await this.open(HOME); await expect(this.$('.exam[data-background]')).toBeVisible({ timeout: 15_000 }); }
  async factor(id) { await this.open(`${HOME}/${id}`); await expect(this.$(`.exam[data-factor="${id}"]`)).toBeVisible({ timeout: 15_000 }); }
  /** 手がかりの札。別の並びにあれば、先にその並びを開く。 */
  async clue(id) { await this.$(`[data-kind="${data.clues.findIndex(g => g.items.some(c => c.id === id))}"]`).click(); return this.$(`[data-clue="${id}"]`); }
  async answer(...answers) { for (const a of answers) { const before = await this.$('.exam').getAttribute('data-node'); await this.$(`[data-answer="${a}"]`).click(); await expect(this.$(`.exam[data-node="${before}"]`)).toHaveCount(0); } }
}

test('検査のまとめから背景の要因へ進み、まとめに戻る。受診・紹介になったときは、道を出さない', async ({ page }) => {
  const app = new BackgroundApp(page);
  await app.open('#/exam/low-back-pain');
  await expect(app.$('.exam[data-node]')).toBeVisible();
  await app.answer('yes');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-now');
  await expect(app.$('#btn-background')).toHaveCount(0);
  await app.$('#btn-exam-back').click();
  await app.answer(...START, 'back', 'wide', 'same', 'neg', 'neg');
  await app.$('#btn-background').click();
  await expect(app.$('.exam[data-background="low-back-pain"]')).toBeVisible();
  await expect(app.$('#flow')).toBeHidden();
  await app.$('#btn-background-home').click();
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'summary');
});

test('手がかりを選ぶと、確かめる要因が出て、消すと戻る。URL にも端末にも残さない', async ({ page }) => {
  const app = new BackgroundApp(page);
  await app.home();
  const [a, b] = clues.filter(c => c.factors.length && !c.refer), before = await page.evaluate(() => JSON.stringify(localStorage));
  await (await app.clue(a.id)).click();
  await expect(await app.clue(a.id)).toHaveAttribute('aria-pressed', 'true');
  for (const f of a.factors) await expect(app.$(`#clue-result [data-factor="${f}"]`)).toContainText(a.label);
  await (await app.clue(b.id)).click();
  await expect(app.$('#clue-result [data-factor]')).toHaveCount(new Set([...a.factors, ...b.factors]).size);
  // 要因を開いて戻っても、選んだものは残る
  await app.$(`#clue-result [data-factor="${a.factors[0]}"]`).click();
  await expect(app.$(`.exam[data-factor="${a.factors[0]}"]`)).toBeVisible();
  await app.$('#btn-background-back').click();
  await expect(await app.clue(a.id)).toHaveAttribute('aria-pressed', 'true');
  await (await app.clue(a.id)).click();
  await (await app.clue(b.id)).click();
  await expect(app.$('#clue-result [data-factor]')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before);
  expect(new URL(page.url()).hash).toBe(HOME);
});

test('選んだ手がかりは、まとめて消せる。検査を最初からやり直しても消え、次の患者に持ち越さない', async ({ page }) => {
  const app = new BackgroundApp(page), c = clues.find(x => x.factors.length);
  await app.open('#/exam/low-back-pain');
  await expect(app.$('.exam[data-node]')).toBeVisible();
  await app.answer(...START, 'back', 'wide', 'same', 'neg', 'neg');
  await app.$('#btn-background').click();
  await (await app.clue(c.id)).click();
  await app.$('#btn-clear-clues').click();
  await expect(app.$('[data-clue][aria-pressed="true"]')).toHaveCount(0);
  await (await app.clue(c.id)).click();
  await app.$('#btn-background-home').click();
  await app.$('#btn-exam-restart').click();
  await app.$('#btn-restart-yes').click();
  await page.evaluate(h => { location.hash = h; }, HOME);
  await expect(app.$('.exam[data-background]')).toBeVisible();
  await expect(await app.clue(c.id)).toHaveAttribute('aria-pressed', 'false');
});

test('受診をすすめる手がかりを選ぶと、要因より先に受診の案内が出る', async ({ page }) => {
  const app = new BackgroundApp(page), c = clues.find(x => x.refer);
  await app.home();
  await (await app.clue(c.id)).click();
  await expect(app.$(`#clue-result > :first-child[data-refer="${c.id}"]`)).toContainText(c.refer.title);
});

test('急ぐ受診をすすめたら、次の要因へ進ませない。急がないものだけなら進める', async ({ page }) => {
  const app = new BackgroundApp(page), urgent = clues.find(x => x.refer?.urgency === 'now' && x.factors.length), later = clues.find(x => x.refer?.urgency === 'plan' && x.factors.length);
  await app.home();
  await (await app.clue(later.id)).click();
  await expect(app.$('#clue-next')).toHaveCount(1);
  await (await app.clue(urgent.id)).click();
  await expect(app.$('#clue-next')).toHaveCount(0);
  await expect(app.$('#clue-wait')).toContainText('受診のあと');
  // 急ぐほうの案内が先。下のボタンも、いちばん急ぐものを言う
  await expect(app.$('#clue-result > [data-refer]').first()).toHaveAttribute('data-refer', urgent.id);
  await expect(app.$('#btn-to-result')).toContainText(urgent.refer.title);
});

test('受診をすすめるサインの全部を、先頭で見られる。手がかりの並びには、一部だけだと書く', async ({ page }) => {
  const app = new BackgroundApp(page), signs = load('data/symptoms/low-back-pain.json').items.filter(i => i.type === 'check').flatMap(i => i.list);
  await app.home();
  await app.$('#background-flags summary').click();
  await expect(app.$('#background-flags li')).toHaveCount(signs.length);
  await expect(app.$('#clue-partial')).toBeVisible();
  await app.$('#background-flags a').click();
  await expect(app.$('.exam[data-node="emergency"]')).toBeVisible();
});

test('運動を見に行って戻ると、読んでいた位置に戻る。前の検査の札は残らない', async ({ page }) => {
  const app = new BackgroundApp(page), moving = e => e.lessons?.find(l => l.path.includes('/')), f = data.factors.find(x => x.checks.length && x.care.exercise?.some(moving)), to = f.care.exercise.map(moving).find(Boolean).path;
  await app.factor(f.id);
  await expect(app.$('.label3d.hand:visible').first()).toBeVisible({ timeout: 20_000 });
  const before = await app.$('.label3d.hand:visible').allTextContents(), link = app.$(`#factor-care a[href="#/care/exercise/${to}"]`).first();
  await link.scrollIntoViewIfNeeded();
  const top = await app.$('#panel').evaluate(e => e.scrollTop);
  await link.click();
  await expect(app.$('#btn-care-back')).toContainText('背景の要因に戻る');
  await expect(app.$('.label3d.hand:visible').first()).toBeVisible({ timeout: 20_000 });
  const now = await app.$('.label3d.hand:visible').allTextContents();
  for (const text of before) expect(now).not.toContain(text);
  await app.$('#btn-care-back').click();
  await expect(app.$(`.exam[data-factor="${f.id}"]`)).toBeVisible();
  expect(Math.abs((await app.$('#panel').evaluate(e => e.scrollTop)) - top)).toBeLessThan(40);
});

test('施術から来たら施術へ戻る。要因の終わりから、試して変化を見る手順へ進める', async ({ page }) => {
  const app = new BackgroundApp(page);
  await app.open('#/care');
  await app.$('[data-background="low-back-pain"]').click();
  await expect(app.$('#btn-background-home')).toContainText('施術');
  await app.$(`[data-group] [data-factor="${data.factors[0].id}"]`).click();
  await app.$('#btn-to-retest').click();
  await expect(app.$('#retest h3')).toBeInViewport();
  await app.$('#btn-background-home').click();
  await expect(app.$('#app[data-section="care"]')).toBeAttached();
});

test('どの要因も、言えること・言えないこと・根拠の強さ 4 つ・することを出す', async ({ page }) => {
  const app = new BackgroundApp(page);
  await app.home();
  await expect(app.$('[data-group] [data-factor]')).toHaveCount(data.factors.length);
  for (const f of data.factors) {
    await page.evaluate(h => { location.hash = h; }, `${HOME}/${f.id}`);
    await expect(app.$(`.exam[data-factor="${f.id}"]`)).toBeVisible();
    await expect(app.$('[data-field="can"]')).toHaveCount(1);
    await expect(app.$('[data-field="cannot"]')).toHaveCount(1);
    await expect(app.$('.strength [data-mark]')).toHaveCount(4);
    await expect(app.$('#factor-care li').first()).toBeAttached();
    expect((await plainTexts(app.$('.strength td p'))).every(t => t.length > 5)).toBe(true);
    // 横にはみ出さない
    expect(await app.$('#panel').evaluate(e => e.scrollWidth - e.clientWidth), f.id).toBeLessThanOrEqual(1);
    // 表の文字が、1 字ずつの縦書きのようにつぶれない
    expect(await app.$('.exam table').evaluateAll(list => Math.min(999, ...list.flatMap(t => [...t.querySelectorAll('td')].map(c => c.clientWidth)))), `${f.id} の表の幅`).toBeGreaterThan(54);
  }
});

test('姿勢の型の見本が 3D で動き、手順を押すとその姿勢になる', async ({ page }) => {
  const app = new BackgroundApp(page);
  await app.factor('posture-type');
  await expect(app.$('#frame-count')).toBeVisible({ timeout: 20_000 });
  await app.loaded();
  const steps = app.$('#checks [data-step]');
  await steps.nth(1).click();
  await expect(app.$('#frame-count')).toHaveText(/^2 \//);
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'true');
  await app.cameraStill();
  const sway = await app.frame();
  await steps.nth(2).click();
  await expect(app.$('#frame-count')).toHaveText(/^3 \//);
  await page.waitForTimeout(1600);
  expect(await app.changed(sway, await app.frame())).toBeGreaterThan(0.005);
});

test('ツボを見に行って戻ると、同じ要因に戻る', async ({ page }) => {
  const app = new BackgroundApp(page), f = data.factors.find(x => x.care.needle?.some(n => n.points?.length));
  await app.factor(f.id);
  await app.$('#factor-care a[data-point]').first().click();
  await expect(app.$('#btn-return')).toBeVisible();
  await app.$('#btn-return').click();
  await expect(app.$(`.exam[data-factor="${f.id}"]`)).toBeVisible();
});

test('読み込めないときは、もう一度読み込むボタンを出す', async ({ page }) => {
  const app = new BackgroundApp(page);
  page.allowProblems(/background|Failed to load|読み込め/);
  let fail = true;
  await page.route('**/data/background/*.json', r => (fail ? r.abort() : r.continue()));
  await app.open(HOME);
  await expect(app.$('#background-failed')).toBeVisible();
  fail = false;
  await app.$('#btn-background-reload').click();
  await expect(app.$('.exam[data-background]')).toBeVisible({ timeout: 15_000 });
});
