// 画面の操作をまとめたもの。UI を作り替えたら、テスト本体ではなくこのファイルだけを直す。
import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));

// どのテストでも、コンソールのエラーと警告が 1 件も無いことを最後に確かめる。
export const test = base.extend({
  /** 最初の版の 67 穴のデータで動かし、分け方は全部オンにする。作り替える前と結果を比べるテストで使う。 */
  first67: [false, { option: true }],
  page: async ({ page, first67 }, use) => {
    if (first67) {
      await page.route('**/data/acupoints.json', r => r.fulfill({ json: load('tests/fixtures/acupoints-67.json') }));
      await page.addInitScript(() => { localStorage.acupoint_3d_atlas_view ??= JSON.stringify({ tiers: ['practical', 'study', 'rest'] }); });
    }
    const problems = [];
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
    page.on('pageerror', e => problems.push(String(e)));
    page.allowProblems = re => { page.allowed = re; };
    await use(page);
    expect(problems.filter(p => !page.allowed?.test(p)), 'コンソールのエラー').toEqual([]);
  },
});
export { expect };

/** よみがな（rt）を除いた文字。当てはまるもの全部を、並びで返す。 */
export const plainTexts = locator => locator.evaluateAll(list => list.map(e => { const c = e.cloneNode(true); c.querySelectorAll('rt').forEach(r => r.remove()); return c.textContent; }));

export class App {
  constructor(page) {
    this.page = page;
    this.$ = s => page.locator(s);
  }

  async open(path = '') {
    await this.page.goto(`/${path}`);
    await expect(this.$('#boot')).toBeHidden({ timeout: 30_000 });
  }
  examField(name) { return this.$(`.exam [data-field="${name}"]`).textContent(); }
  field(name) { return this.$(`#detail [data-field="${name}"]`); }
  /** 入口を移り、切り替わり終わるまで待つ。待たないと、前の画面を読んでしまう。 */
  async section(id) {
    await this.$(`#nav [data-section="${id}"]`).click();
    await expect(this.$(`#app[data-section="${id}"]`)).toBeAttached();
  }
  /** 狭い画面では詳細が一覧に重なるので、先に閉じる。 */
  async list() {
    if (await this.$('#panel').isVisible()) return;
    await this.$('#btn-close').click();
    await expect(this.$('#panel')).toBeVisible();
  }
  async cameraStill() { await this.page.waitForTimeout(120); await expect(this.$('#view[data-camera="still"]')).toBeAttached({ timeout: 10_000 }); }
  async loaded() { await expect(this.$('[data-toast="load"]')).toHaveCount(0, { timeout: 20_000 }); }

  // --- ツボの検索・絞り込み ---
  async tab(name) {
    await this.list();
    const id = name === 'meridians' ? 'meridians' : 'points';
    const t = this.$(`#panel [data-tab="${id}"]`);
    if ((await t.getAttribute('aria-selected')) !== 'true') await t.click();
    if (name === 'filter' && (await this.$('#btn-filter').getAttribute('aria-expanded')) !== 'true') await this.$('#btn-filter').click();
  }
  async search(q) { await this.tab('points'); await this.$('#search-input').fill(q); }
  async codes() { return this.$('#point-list .item').evaluateAll(els => els.map(e => e.dataset.code)); }
  async toggle(kind, name) { await this.tab('filter'); await this.$(`#filters [data-kind="${kind}"] [data-chip="${name}"]`).click(); }
  async logic(mode) { await this.tab('filter'); await this.$(`[data-logic="${mode}"]`).click(); }
  async favoritesOnly(on) {
    await this.tab('points');
    if (((await this.$('#btn-favorites').getAttribute('aria-pressed')) === 'true') !== on) await this.$('#btn-favorites').click();
  }
  async reset() { await this.tab('points'); if (await this.$('#btn-reset').isVisible()) await this.$('#btn-reset').click(); }
  async count() { return (await this.$('#panel .count').textContent()).replace(/\s/g, ''); }
  async pick(code) { await this.tab('points'); await this.$(`#point-list [data-code="${code}"]`).click(); await expect(this.field('code')).toHaveText(code); }

  // --- ツボの詳細 ---
  async detail() {
    const t = async n => { await expect(this.field(n)).toHaveCount(1); return (await plainTexts(this.field(n)))[0]; };
    const kana = await this.field('title').locator('rt').textContent();
    return { code: await t('code'), name: await t('title'), kana, muscle: await t('muscle'), nerve: await t('nerve'), vessel: await t('vessel'), western: await t('western'), evidence: await t('evidence'), location: await t('location'), depth: await t('depth') };
  }
  async closeDetail() { await this.$('#btn-close').click(); await expect(this.$('#detail')).toBeHidden(); }
  async detailVisible() { return this.$('#detail').isVisible(); }
  async favorite() { await this.$('#btn-favorite').click(); }
  async isFavorite() { return (await this.$('#btn-favorite').getAttribute('aria-pressed')) === 'true'; }
  async note(text) { if (text === undefined) return this.$('#memo').inputValue(); await this.$('#memo').fill(text); }
  layersOn() { return this.$('[data-layer][aria-pressed="true"]').evaluateAll(b => b.map(x => x.dataset.layer)); }
  async tapCenter() {
    await this.cameraStill();
    const box = await this.$('#view canvas').boundingBox();
    await this.tapAt(box.x + box.width / 2, box.y + box.height / 2);
  }
  async tapAt(x, y) { if (test.info().project.use.hasTouch) await this.page.touchscreen.tap(x, y); else await this.page.mouse.click(x, y); }
  /** 全身を前から見ているときに、体の [x, y] が画面のどこにあるか。体の右側は x がマイナス。 */
  async screenAt([x, y]) {
    const b = await this.$('#view canvas').boundingBox();
    const t = Math.tan((17 * Math.PI) / 180), aspect = b.width / b.height;
    const r = Math.max(1.78 / (t * Math.max(0.45, 1 - 112 / b.height)), 0.72 / (t * aspect));
    return [b.x + (b.width / 2) * (1 + x / (r * t * aspect)), b.y + (b.height / 2) * (1 - (y - 0.02) / (r * t))];
  }
  /** 体に当たらない、3D の左下の隅。 */
  async corner() { const b = await this.$('#view canvas').boundingBox(); return [b.x + 12, b.y + b.height * 0.6]; }
  /** 3D の中を順に押し、until が true を返したら止まる。 */
  async tapUntil(until, { step = 0.09 } = {}) {
    await this.cameraStill();
    const b = await this.$('#view canvas').boundingBox();
    const spots = [];
    for (let v = 0.2; v < 0.84; v += step) for (let u = 0.2; u < 0.84; u += step) spots.push([u, v]);
    spots.sort((p, q) => Math.hypot(p[0] - 0.5, p[1] - 0.5) - Math.hypot(q[0] - 0.5, q[1] - 0.5));
    for (const [u, v] of spots) {
      await this.tapAt(b.x + b.width * u, b.y + b.height * v);
      if (await until()) return true;
    }
    return false;
  }
  /** カーソルを中央の近くで動かし、その名前が吹き出しに出たら true。 */
  async hoverUntil(name) {
    await this.cameraStill();
    const b = await this.$('#view canvas').boundingBox();
    for (const [u, v] of [[0.5, 0.5], [0.46, 0.5], [0.54, 0.5], [0.5, 0.46], [0.5, 0.54], [0.4, 0.55], [0.6, 0.45], [0.6, 0.55], [0.4, 0.45]]) {
      await this.page.mouse.move(b.x + b.width * u, b.y + b.height * v);
      await this.page.waitForTimeout(60);
      if ((await this.$('#tooltip').isVisible()) && (await this.$('#tooltip').textContent()).includes(name)) return true;
    }
    return false;
  }
  frame() { return this.$('#view canvas').screenshot(); }
  /** 2 枚の画面の、はっきり違う所の割合。描くたびに 1 段階ほど色が揺れる画素は数えない。 */
  async changed(a, b) {
    return this.page.evaluate(async list => {
      const [x, y] = await Promise.all(list.map(async data => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = img.width; c.height = img.height;
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      }));
      let n = 0;
      for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) n += 1;
      return n / (x.length / 4);
    }, [a, b].map(s => s.toString('base64')));
  }
  /** 画面の中央（whole なら全体）に、光っている色がどれくらいの割合であるか。 */
  async litShare({ whole = false } = {}) {
    const png = (await this.$('#view canvas').screenshot()).toString('base64');
    return this.page.evaluate(async ([data, all]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      const w = (c.width = img.width), h = (c.height = img.height), g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = (all ? g.getImageData(0, 0, w, h) : g.getImageData(w / 4, h / 4, w / 2, h / 2)).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i] - d[i + 2] > 90 && d[i + 1] > 90) n += 1;
      return n / (d.length / 4);
    }, [png, whole]);
  }
  highlight() { return this.$('#view').getAttribute('data-highlight'); }

  // --- 経絡 ---
  /** いま 3D に線が出ている経絡。 */
  async linesOn() { return ((await this.$('#view').getAttribute('data-lines')) ?? '').split(' ').filter(Boolean); }
  async meridianInfo(shortName) {
    await this.tab('meridians');
    await this.$('#meridian-list .meridian').filter({ hasText: shortName }).locator('.item').click();
    const t = n => this.field(n).textContent();
    return { name: await t('meridian'), origin: await t('origin'), termination: await t('termination'), role: await t('role'), next: await t('next') };
  }
  async soloMeridian(shortName) { await this.meridianInfo(shortName); await this.$('#btn-solo').click(); }
  async tour() { await this.tab('meridians'); await this.$('#btn-tour').click(); }
  async tourStatus() { const s = this.$('#tour-status'); return (await s.isVisible()) ? s.textContent() : null; }

  // --- 骨・筋肉の図鑑 ---
  async anatomy(kind, q) {
    await this.section('anatomy');
    await this.list();
    await this.$(`#panel [data-kind="${kind}"]`).click();
    if (q !== undefined) await this.$('#anatomy-search').fill(q);
  }
  async anatomyRows() { return this.$('#anatomy-list .item').evaluateAll(els => els.map(e => e.dataset.key)); }
  async pickPart(key) { await this.list(); await this.$(`#anatomy-list [data-key="${key}"]`).click(); await expect(this.$(`#detail[data-key="anatomy:${key}"]`)).toBeVisible(); }

  // --- クイズ ---
  async startQuiz({ subject = 'points', way = 'name', region } = {}) {
    await this.section('quiz');
    await this.$(`[data-subject="${subject}"]`).click();
    await this.$(`[data-way="${way}"]`).click();
    if (region) await this.$(`#panel [data-region="${region}"]`).click();
    await this.$('#btn-quiz-start').click();
  }
  async quizOptions() { return this.$('#quiz-options button').allTextContents(); }
  async answer(i) { await this.$('#quiz-options button').nth(i).click(); }
  async quizFeedback() { return this.$('#quiz-feedback').textContent(); }
  async giveUp() { await this.$('#btn-quiz-giveup').click(); }
  async quizScore() { const [score, total] = (await this.$('#quiz-score').textContent()).split('/').map(Number); return { score, total }; }
  async nextQuiz() { await this.$('#btn-quiz-next').click(); }
}
