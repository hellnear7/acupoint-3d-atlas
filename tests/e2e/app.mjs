// 画面の操作をまとめたもの。UI を作り替えたら、テスト本体ではなくこのファイルだけを直す。
import { expect } from '@playwright/test';

const byText = (page, wrap, name) => page.locator(`${wrap} button`).filter({ hasText: name });

export class App {
  constructor(page) {
    this.page = page;
    this.errors = [];
    page.on('console', m => { if (m.type() === 'error') this.errors.push(m.text()); });
    page.on('pageerror', e => this.errors.push(String(e)));
  }
  get isPhone() { return this.page.viewportSize().width <= 900; }

  async open() {
    await this.page.goto('/');
    await expect(this.page.locator('#boot-overlay')).toBeHidden({ timeout: 45_000 });
  }
  async sidebar(open) {
    if (!this.isPhone) return;
    const isOpen = await this.page.locator('#sidebar').evaluate(e => e.classList.contains('open'));
    if (isOpen !== open) await this.page.locator('#btn-toggle-sidebar').dispatchEvent('click');
  }
  async tab(name) { await this.sidebar(true); await this.page.locator(`[data-tab="${name}"]`).click(); }

  // --- ツボの検索・絞り込み ---
  async search(q) { await this.sidebar(true); await this.page.locator('#search-input').fill(q); }
  async codes() {
    return this.page.locator('#point-list button').evaluateAll(els =>
      els.map(e => e.textContent.match(/\b(?:LU|LI|ST|SP|HT|SI|BL|KI|PC|TE|GB|LR|CV|GV)\d+\b/)[0]));
  }
  async toggle(kind, name) {
    await this.tab('filter');
    await byText(this.page, { effect: '#effect-chips', group: '#group-chips', region: '#region-chips', evidence: '#evidence-chips' }[kind], name).first().click();
  }
  async logic(mode) { await this.tab('filter'); await this.page.locator(`#btn-logic-${mode.toLowerCase()}`).click(); }
  async favoritesOnly(on) { await this.sidebar(true); await this.page.locator('#chk-favorites-only').setChecked(on); }
  async reset() { await this.sidebar(true); await this.page.locator('#btn-reset-filters').click(); }
  async pick(code) {
    await this.tab('list');
    await this.page.locator('#point-list button').filter({ hasText: new RegExp(`${code}(?!\\d)`) }).click();
  }

  // --- ツボの詳細 ---
  async detail() {
    const t = id => this.page.locator(`#detail-${id}`).textContent();
    return { code: await t('code'), name: await t('name'), kana: (await t('kana')).replace('よみ：', ''), muscle: await t('muscle'), nerve: await t('nerve'), vessel: await t('vessel'), western: await t('western'), evidence: await t('evidence-badge'), location: await t('location'), depth: await t('depth') };
  }
  async closeDetail() { await this.page.locator('#btn-detail-close').click(); }
  async detailVisible() { return this.page.locator('#detail-panel').isVisible(); }
  async favorite() { await this.page.locator('#btn-detail-fav').click(); }
  async isFavorite() { return (await this.page.locator('#btn-detail-fav').textContent()).includes('★'); }
  async note(text) {
    const box = this.page.locator('#detail-note');
    if (text === undefined) return box.inputValue();
    await box.fill(text);
  }
  async tapCenter() {
    const box = await this.page.locator('#canvas-container canvas').boundingBox();
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  // --- 経絡 ---
  async meridianInfo(shortName) {
    await this.tab('meridians');
    await this.page.locator('#meridian-list > div').filter({ hasText: shortName }).locator('.info-btn').click();
    const t = id => this.page.locator(`#mi-${id}`).textContent();
    return { name: await t('name'), origin: await t('origin'), termination: await t('term'), role: await t('role'), next: await t('next') };
  }
  async soloMeridian(shortName) {
    await this.tab('meridians');
    await this.page.locator('#meridian-list > div').filter({ hasText: shortName }).locator('.solo-btn').click();
  }
  async tour() { await this.tab('meridians'); await this.page.locator('#btn-flow-tour').click(); }
  async tourStatus() { const s = this.page.locator('#flow-tour-status'); return (await s.isVisible()) ? s.textContent() : null; }

  // --- ツボのクイズ ---
  async startQuiz() { await this.sidebar(false); await this.page.locator('#btn-mode-quiz').click(); }
  async quizOptions() { return this.page.locator('#quiz-options button').allTextContents(); }
  async answer(i) { await this.page.locator('#quiz-options button').nth(i).click(); }
  async quizFeedback() { return this.page.locator('#quiz-feedback').textContent(); }
  async quizScore() { return { score: Number(await this.page.locator('#quiz-score').textContent()), total: Number(await this.page.locator('#quiz-total').textContent()) }; }
  async nextQuiz() { await this.page.locator('#btn-quiz-next').click(); }
}
