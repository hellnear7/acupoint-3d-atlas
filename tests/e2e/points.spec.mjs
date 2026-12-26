// ツボ・経絡の既存機能。UI を作り替える前のアプリで通ることを確かめてから、同じテストを新しい UI にも使う。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { App } from './app.mjs';

const load = f => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const golden = JSON.parse(readFileSync(new URL('./golden-filters.json', import.meta.url)));
const POINTS = load('acupoints.json').acupoints;
const V2_KEY = 'acupoint_3d_atlas_v2';

test('検索と絞り込みの結果が、作り替える前と同じ', async ({ page }) => {
  const app = new App(page);
  await app.open();
  for (const c of golden) {
    for (const [kind, name] of c.chips || []) await app.toggle(kind, name);
    if (c.logic) await app.logic(c.logic);
    if (c.search) await app.search(c.search);
    await app.tab('list');
    expect(await app.codes(), JSON.stringify(c)).toEqual(c.codes);
    if (c.logic) await app.logic('OR');
    await app.reset();
  }
});

test('ツボの詳細に、データの内容が出る', async ({ page }) => {
  const app = new App(page);
  await app.open();
  for (const code of ['LI4', 'BL23', 'GV20']) {
    await app.pick(code);
    const p = POINTS.find(x => x.code === code);
    const d = await app.detail();
    for (const k of ['code', 'name', 'kana', 'muscle', 'nerve', 'vessel', 'western', 'evidence', 'location', 'depth']) {
      expect(d[k], `${code}.${k}`).toContain(p[k]);
    }
  }
});

test('3D のツボを押すと、そのツボの詳細が開く', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.pick('CV17');
  await app.closeDetail();
  await app.sidebar(false);
  await page.waitForTimeout(3500); // カメラの移動を待つ
  await app.tapCenter();
  await expect.poll(() => app.detailVisible()).toBe(true);
  expect((await app.detail()).code).toContain('CV17');
});

test('お気に入りとメモが、再読み込みしても残る', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.pick('ST36');
  await app.favorite();
  await app.note('膝の下、指4本');
  await page.reload();
  await app.open();
  await app.pick('ST36');
  expect(await app.isFavorite()).toBe(true);
  expect(await app.note()).toBe('膝の下、指4本');
  await app.favoritesOnly(true);
  await app.tab('list');
  expect(await app.codes()).toEqual(['ST36']);
});

for (const key of [V2_KEY, 'acupoint_3d_atlas_v1']) {
  test(`前の版で保存したお気に入りとメモを引き継ぐ（${key}）`, async ({ page }) => {
    await page.addInitScript(([k]) => {
      if (!localStorage.getItem('seeded')) {
        localStorage.setItem(k, JSON.stringify({ favorites: ['LI4', 'BL23'], notes: { LI4: '前の版のメモ' } }));
        localStorage.setItem('seeded', '1');
      }
    }, [key]);
    const app = new App(page);
    await app.open();
    await app.pick('LI4');
    expect(await app.isFavorite()).toBe(true);
    expect(await app.note()).toBe('前の版のメモ');
    await app.favoritesOnly(true);
    await app.tab('list');
    expect(await app.codes()).toEqual(['LI4', 'BL23']);
  });
}

test('メモに HTML を書いても実行されない', async ({ page }) => {
  const app = new App(page);
  await app.open();
  const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
  await app.pick('LI4');
  await app.note(evil);
  await page.reload();
  await app.open();
  await app.pick('LI4');
  expect(await app.note()).toBe(evil);
  await app.pick('ST36');
  await app.pick('LI4');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
});

test('経絡の解説・単独表示・循環ツアーが動く', async ({ page }) => {
  const app = new App(page);
  await app.open();
  const info = await app.meridianInfo('肺経');
  expect(info.name).toContain('手の太陰肺経');
  expect(info.origin).toContain('中府');
  expect(info.termination).toContain('少商');
  expect(info.next).toContain('大腸経');
  await app.soloMeridian('肺経');
  await app.tab('list');
  expect(await app.codes()).toEqual(POINTS.filter(p => p.meridian === 'LU').map(p => p.code));
  await app.reset();
  await app.tour();
  expect(await app.tourStatus()).toContain('1/12');
  await expect.poll(() => app.tourStatus(), { timeout: 15_000 }).toContain('2/12');
  await app.tour();
  expect(await app.tourStatus()).toBeNull();
});

test('ツボのクイズで、4択・正誤・点数・次の問題が動く', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.startQuiz();
  for (let n = 1; n <= 3; n++) {
    const options = await app.quizOptions();
    expect(new Set(options).size).toBe(4);
    const before = await app.quizScore();
    await app.answer(0);
    const fb = await app.quizFeedback();
    const after = await app.quizScore();
    expect(after.total).toBe(before.total + 1);
    expect(after.score).toBe(before.score + (fb.includes('残念') ? 0 : 1));
    expect(options.some(o => fb.includes(o.match(/[A-Z]{2}\d+/)[0]))).toBe(true);
    await app.nextQuiz();
  }
});
