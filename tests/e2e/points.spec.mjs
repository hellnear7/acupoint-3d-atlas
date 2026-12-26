// ツボ・経絡の既存機能。UI を作り替える前のアプリで通ることを確かめてから、同じテストを新しい UI にも使う。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';

const load = f => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url)));
const golden = JSON.parse(readFileSync(new URL('./golden-filters.json', import.meta.url)));
const POINTS = load('tests/fixtures/acupoints-67.json').acupoints;
const V2_KEY = 'acupoint_3d_atlas_v2';


test.use({ first67: true });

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

test('循環ツアーは、利用者の絞り込みを変えない', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.soloMeridian('肝経');
  await app.tab('points');
  expect(await app.count()).toBe('3/67穴');
  await app.tour();
  expect(await app.tourStatus()).toContain('肺経');
  await app.tour();
  await app.tab('points');
  expect(await app.count()).toBe('3/67穴');
  await app.reset();
  await app.tour();
  await app.section('anatomy');
  await app.section('points');
  await app.tab('points');
  expect(await app.count()).toBe('67/67穴');
  await expect(app.$('[data-toast="tour"]')).toHaveCount(0);
});

test('ツアー中にツボを選ぶか、3D に触ると止まる', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.tour();
  await expect(app.$('[data-toast="tour"]')).toContainText('1/12');
  await app.tapAt(...(await app.corner()));
  await expect(app.$('[data-toast="tour"]')).toHaveCount(0);
  await app.tour();
  await app.$(test.info().project.use.hasTouch ? '#btn-tour' : '#btn-tour-stop').click();
  expect(await app.tourStatus()).toBeNull();
});

test('経絡ごとに線とツボを切り替えられ、一覧の条件に名前で出る', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.tab('meridians');
  const toggle = app.$('[data-meridian="LU"] [data-toggle="ツボ"]');
  await toggle.click();
  await app.tab('points');
  expect(await app.count()).toBe('61/67穴');
  await app.tab('meridians');
  await toggle.click();
  await app.tab('points');
  expect(await app.count()).toBe('67/67穴');
  await expect(app.$('#btn-reset')).toHaveCount(0);
  await app.soloMeridian('膀胱経');
  await app.tab('points');
  await app.$('#active-filters').getByText('膀胱経だけ').click();
  expect(await app.count()).toBe('67/67穴');
});

test('経絡の線とツボは、別々に消したり出したりできる', async ({ page }) => {
  const app = new App(page), ids = load('data/meridians.json').meridians.map(m => m.id);
  await app.open();
  const all = await app.count();
  // 最初は、ツボだけを出す
  await expect.poll(() => app.linesOn()).toEqual([]);
  await expect(app.$('#btn-lines')).toHaveAttribute('aria-pressed', 'false');
  await app.$('#btn-lines').click();
  expect((await app.linesOn()).sort()).toEqual([...ids].sort());
  expect(await app.count()).toBe(all);
  // ツボを全部隠しても線は残り、線を全部隠してもツボは残る
  await app.tab('meridians');
  await app.$('[data-all="ツボ"]').getByText('すべて隠す').click();
  expect((await app.linesOn()).length).toBe(ids.length);
  await app.tab('points');
  expect(await app.count()).toMatch(/^0\//);
  await app.tab('meridians');
  await app.$('[data-all="ツボ"]').getByText('すべて出す').click();
  await app.$('[data-all="線"]').getByText('すべて隠す').click();
  await expect.poll(() => app.linesOn()).toEqual([]);
  await expect(app.$('#btn-lines')).toHaveAttribute('aria-pressed', 'false');
  // 1 本だけ出すと、ほかの線は出ない。消して、もう一度出すと、その 1 本に戻る
  await app.$('[data-meridian="LU"] [data-toggle="線"]').click();
  await expect.poll(() => app.linesOn()).toEqual(['LU']);
  await app.$('#btn-lines').click();
  await expect.poll(() => app.linesOn()).toEqual([]);
  await app.$('#btn-lines').click();
  await expect.poll(() => app.linesOn()).toEqual(['LU']);
  await app.tab('points');
  expect(await app.count()).toBe(all);
  // 設定は、開き直しても残る
  await page.reload();
  await app.open();
  await expect.poll(() => app.linesOn()).toEqual(['LU']);
});

test('線を消していても、選んだ経絡とツアー中の経絡だけは線が出て、終わると消える', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.soloMeridian('膀胱経');
  await expect.poll(() => app.linesOn()).toEqual(['BL']);
  await app.$('#btn-solo').click();
  await app.$('#btn-close').click();
  await expect.poll(() => app.linesOn()).toEqual([]);
  await app.tour();
  expect((await app.linesOn()).length).toBe(1);
  await app.tour();
  await expect.poll(() => app.linesOn()).toEqual([]);
  // ほかの入口に、線とボタンは出ない
  await app.$('#btn-lines').click();
  await app.section('quiz');
  await expect.poll(() => app.linesOn()).toEqual([]);
  await expect(app.$('#btn-lines')).toBeHidden();
});

test('光らせた筋肉と透かした神経は、もう一度押すと元の見え方に戻る', async ({ page }) => {
  const app = new App(page);
  await app.open('#/points/GB30');
  const before = await app.layersOn();
  for (const look of ['muscles', 'nerves']) {
    await app.$(`[data-look="${look}"]`).click();
    expect(await app.layersOn(), look).not.toEqual(before);
    await app.$(`[data-look="${look}"]`).click();
    expect(await app.layersOn(), look).toEqual(before);
  }
  // 押したまま別のツボに移っても、見え方は引き継がない
  await app.$('[data-look="muscles"]').click();
  await app.pick('LI4');
  expect(await app.layersOn()).toEqual(before);
});

test('近い症状があることを知らせ、足すと広く探せる', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.toggle('effect', 'しびれ');
  expect(await app.count()).toBe('3/67穴');
  await app.$('#related-effects').getByText('めまい・しびれ').click();
  expect(await app.count()).toBe('13/67穴');
});

test('キーで層と閉じる操作ができる', async ({ page }) => {
  test.skip(Boolean(test.info().project.use.hasTouch), 'キーボードのある端末だけ');
  const app = new App(page);
  await app.open('#/points/LI4');
  await app.$('#view canvas').focus();
  for (const k of ['m', 'b', 's', 'n']) await page.keyboard.press(k);
  expect(await app.layersOn()).toEqual(['muscle', 'bone']);
  await app.$('#btn-display').click();
  await page.keyboard.press('Escape');
  await expect(app.$('#display-menu')).toBeHidden();
  expect(await app.detailVisible()).toBe(true);
  await page.keyboard.press('Escape');
  await expect(app.$('#detail')).toBeHidden();
});

test('つまみで一覧の高さを変えられ、閉じると元の高さに戻る', async ({ page }) => {
  test.skip(!test.info().project.use.hasTouch, 'スマホ幅だけ');
  const app = new App(page);
  await app.open();
  const sheet = () => app.$('#app').getAttribute('data-sheet');
  for (const want of ['high', 'low', 'mid']) { await app.$('#sheet-handle').click(); expect(await sheet()).toBe(want); }
  const b = await app.$('#sheet-handle').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + 16);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y - 50, { steps: 5 });
  await page.mouse.up();
  expect(await sheet()).toBe('high');
  await app.pick('LI4');
  await expect(app.$('#app')).toHaveAttribute('data-sheet', 'mid');
  await app.closeDetail();
  await expect(app.$('#app')).toHaveAttribute('data-sheet', 'high');
});

test('高さの低いスマホでも、開いてすぐ一覧が見える', async ({ page }) => {
  test.skip(!test.info().project.use.hasTouch, 'スマホ幅だけ');
  await page.setViewportSize({ width: 390, height: 664 });
  const app = new App(page);
  await app.open();
  const nav = await app.$('#nav').boundingBox();
  const second = await app.$('#point-list .item').nth(1).boundingBox();
  expect(second.y).toBeLessThan(nav.y - 20);
});

test('データが届かないときは知らせ、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/acupoints|503|Failed to load/);
  let fail = true;
  await page.route('**/data/acupoints.json', r => (fail ? r.fulfill({ status: 503, body: '' }) : r.fallback()));
  await page.goto('/');
  const app = new App(page);
  await expect(app.$('#boot-title')).toHaveText('データを読み込めませんでした');
  fail = false;
  await app.$('#boot-retry').click();
  await expect(app.$('#boot')).toBeHidden();
  expect(await app.codes()).toHaveLength(67);
  await expect(app.$('#view canvas')).toHaveCount(1);
});

test('アプリの部品を読み損ねたときも知らせ、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/Failed to load/);
  let fail = true;
  await page.route('**/js/core/kana.js', r => (fail ? r.abort('connectionreset') : r.continue()));
  await page.goto('/');
  const app = new App(page);
  await expect(app.$('#boot-title')).toHaveText('アプリを読み込めませんでした');
  fail = false;
  await app.$('#boot-retry').click();
  await expect(app.$('#boot')).toBeHidden();
  expect(await app.codes()).toHaveLength(67);
});

test('壊れた URL で開いても、最初の画面が出る', async ({ page }) => {
  const app = new App(page);
  await app.open('#/points/%E0');
  expect(await app.codes()).toHaveLength(67);
});

test('スマホの絞り込みは広く開き、「○ 穴を見る」や入口の移動で元の高さに戻る', async ({ page }) => {
  test.skip(!test.info().project.use.hasTouch, 'スマホ幅だけ');
  await page.setViewportSize({ width: 390, height: 664 });
  const app = new App(page);
  await app.open();
  const sheet = want => expect(app.$('#app')).toHaveAttribute('data-sheet', want);
  await app.toggle('effect', 'しびれ');
  await sheet('high');
  // 選んだ直後に、近い症状の知らせと、見る件数が画面の中にある
  await expect(app.$('#related-effects')).toBeInViewport();
  await expect(app.$('#btn-filter-done')).toHaveText('3 穴を見る');
  await expect(app.$('#btn-filter-done')).toBeInViewport();
  await app.$('#btn-filter-done').click();
  await sheet('mid');
  await expect(app.$('#filters')).toBeHidden();
  await app.$('#btn-filter').click();
  await sheet('high');
  await app.section('quiz');
  await sheet('mid');
});
