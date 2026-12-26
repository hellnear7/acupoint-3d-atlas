// 施術: 原因の候補ごとの鍼灸・徒手・運動。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));
const care = load('data/care/low-back-pain.json'), points = new Map(load('data/acupoints.json').acupoints.map(p => [p.code, p]));
/** 危険なサインの一覧。文言を直しても、テストは中身を見る。 */
const SIGNS = Object.fromEntries(load('data/symptoms/low-back-pain.json').items.filter(i => i.type === 'check').map(i => [i.id, i.list]));
const START = ['no', 'no', 'no', 'no'];

class CareApp extends App {
  async cause(id) { await this.open(`#/care/low-back-pain/${id}`); await expect(this.$(`.exam[data-cause="${id}"]`)).toBeVisible(); }
  tab(id) { return this.$(`.segment [data-care="${id}"]`); }
  async answer(...answers) { for (const a of answers) { const before = await this.$('.exam').getAttribute('data-node'); await this.$(`[data-answer="${a}"]`).click(); await expect(this.$(`.exam[data-node="${before}"]`)).toHaveCount(0); } }
}

test('検査のまとめから、その候補の施術へ移り、戻るとまとめに戻る', async ({ page }) => {
  const app = new CareApp(page);
  await app.open('#/exam/low-back-pain');
  await expect(app.$('.exam[data-node]')).toBeVisible();
  await app.answer(...START, 'below-knee', 'no', 'pos', 'match');
  await app.$('[data-likely="root"] [data-care="root"]').click();
  await expect(app.$('.exam[data-cause="root"] [data-field="title"]')).toContainText('神経の根元');
  await page.goBack();
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'summary');
});

test('受診・紹介になったときは、施術への道を出さない。特定できないときは、特定できない腰痛の施術へ進める', async ({ page }) => {
  const app = new CareApp(page);
  await app.open('#/exam/low-back-pain');
  await expect(app.$('.exam[data-node]')).toBeVisible();
  await app.answer('yes');
  await expect(app.$('#outcome')).toHaveAttribute('data-outcome', 'refer-now');
  await expect(app.$('.exam a[href^="#/care"]')).toHaveCount(0);
  await app.$('#btn-exam-back').click();
  await app.answer(...START, 'back', 'wide', 'same', 'neg', 'neg');
  await app.$('[data-care="general"]').click();
  await expect(app.$('.exam[data-cause="general"]')).toBeVisible();
});

test('使うツボが 3D に出て、押すと位置と注意が読め、ツボの詳細へ移れる', async ({ page }) => {
  const app = new CareApp(page);
  await app.cause('muscle');
  await app.loaded();
  await app.cameraStill();
  const before = await app.frame();
  await app.$('[data-point="BL23"] button').click();
  await app.cameraStill();
  expect(await app.changed(before, await app.frame()), 'そのツボへ寄る').toBeGreaterThan(0.02);
  await expect(app.$('[data-point="BL23"] .care-detail')).toContainText(points.get('BL23').location);
  // 注意は、ツボの画面と同じだけ出す
  const cautions = [points.get('BL23').caution, ...points.get('BL23').cautions.map(c => c.text)].filter(Boolean);
  await expect(app.$('[data-point="BL23"] [data-field="caution"] li')).toHaveCount(cautions.length);
  // 「行わない」と書く注意は、畳まずに先頭に出す
  await expect(app.$('[data-point="BL23"] [data-field="caution"] > ul > li').first()).toContainText('妊婦の腰仙部への刺鍼は行わない');
  await app.$('[data-point="BL23"] a.btn').click();
  await expect(app.$('#detail [data-field="title"]')).toContainText('腎兪');
  await app.$('#btn-return').click();
  await expect(app.$('.exam[data-cause="muscle"]')).toBeVisible();
  // 戻ると、開いていた札が見えている
  await expect(app.$('[data-point="BL23"] .care-detail')).toBeInViewport();
});

test('徒手の手順が 3D で動き、止めてコマ送りできる。資格の決まりと、中止する反応が出る', async ({ page }) => {
  const app = new CareApp(page);
  await app.cause('disc');
  await app.tab('manual').click();
  await expect(app.$('#care-legal')).toContainText('マッサージ');
  await expect(app.$('[data-field="stop"]')).not.toBeEmpty();
  await expect(app.$('#frame-count')).toHaveText(/\/ 5$/);
  await app.$('[data-step="2"]').click();
  await expect(app.$('#frame-count')).toHaveText('3 / 5');
  await expect(app.$('#btn-play')).toHaveAttribute('data-playing', 'false');
  await app.$('.chip[data-technique="disc-pa"]').click();
  await expect(app.$('section[data-technique="disc-pa"]')).toBeVisible();
  // ほかの見出しへ移ると、動きは残らない
  await app.tab('exercise').click();
  await expect(app.$('#stage-player')).toBeEmpty();
});

test('どの候補にも、始めない場合・効果の確かさ・出典があり、横にはみ出さない', async ({ page }) => {
  const app = new CareApp(page);
  await app.open('#/care');
  for (const id of Object.keys(care.causes)) {
    await app.$(`[data-cause="${id}"]`).click();
    // 見出し（鍼灸・徒手・運動）は、候補を変えても同じものを開く。見比べやすくするため
    await app.tab('needle').click();
    await expect(app.$('#care-stop')).toBeVisible();
    await expect(app.$('[data-field="level"]')).toContainText('効果の大きさではない');
    await expect(app.$('[data-field="evidence"] > details')).toHaveCount(care.causes[id].needle.evidence.length);
    await expect(app.$('.care-points > li')).toHaveCount(care.causes[id].needle.points.length);
    await expect(app.$('.care-points > li[data-point]')).toHaveCount(care.causes[id].needle.points.filter(p => p.code).length);
    await expect(app.$('#care-stop')).toContainText('施術の前に受診をすすめる');
    await app.tab('manual').click();
    await expect(app.$('section[data-technique] .steps li')).toHaveCount(care.causes[id].manual.techniques[0].steps.length);
    expect(await page.evaluate(() => [...document.querySelectorAll('#panel *')].filter(e => e.getBoundingClientRect().width && e.getBoundingClientRect().right > innerWidth + 1).length), id).toBe(0);
    await app.$('#btn-care-back').click();
  }
});

test('施術のデータが読めないときは知らせ、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/施術のデータ|503|Failed to load/);
  let broken = true;
  await page.route('**/data/care/index.json', r => (broken ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const app = new CareApp(page);
  await app.open('#/care');
  await expect(app.$('#care-failed')).toBeVisible();
  broken = false;
  await app.$('#btn-care-reload').click();
  await expect(app.$('[data-cause="root"]')).toBeVisible();
});

test('3D の印を押すと、そのツボの札が開く。受診をすすめるサインをその場で見られる', async ({ page }) => {
  const app = new CareApp(page);
  await app.cause('muscle');
  await app.loaded();
  await app.cameraStill();
  // 候補を開いた直後は、全身を後ろから見ている。左右が、前から見たときと逆になる
  const [x, y] = points.get('BL23').pos;
  await app.tapAt(...await app.screenAt([-x, y]));
  await expect(app.$('.care-point.open')).toHaveAttribute('data-point', 'BL23');
  await app.$('#care-flags > summary').click();
  await expect(app.$('#care-flags')).toContainText(SIGNS.emergency[0]);
});

test('運動と助言から、その運動の練習へ移り、動きを見て戻れる', async ({ page }) => {
  const app = new CareApp(page);
  await app.cause('sij');
  await app.tab('exercise').click();
  await app.$('a[href="#/care/exercise/trunk-stability/bridge"]').click();
  await expect(app.$('.chip[data-move="bridge"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(app.$('#frame-count')).toHaveText(/\/ 4$/);
  await expect(app.$('#lesson-move')).toContainText('量');
  await app.$('#btn-care-back').click();
  await expect(app.$('.exam[data-cause="sij"]')).toBeVisible();
  await expect(app.$('#stage-player')).toBeEmpty();
  // 施術の入口からも選べる
  await app.open('#/care');
  await app.$('#care-lessons [data-lesson="stretching"]').click();
  await expect(app.$('.exam[data-lesson="stretching"] [data-field="title"]')).toContainText('ストレッチ');
});
