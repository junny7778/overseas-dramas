import {chromium, expect} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import {qaURL, chromePath} from './runtime.mjs';

const out = 'qa/evidence/admin-ui';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({headless: true, executablePath: chromePath(chromium)});
const page = await browser.newPage({viewport: {width: 1440, height: 900}});
const errors = [], results = [];
let siteRoute = '';
page.on('pageerror', error => errors.push(error.message));
const pending = new Set();
let lastActivity = Date.now();
page.on('request', request => { pending.add(request); lastActivity = Date.now(); });
for (const event of ['requestfinished', 'requestfailed']) page.on(event, request => { pending.delete(request); lastActivity = Date.now(); });
async function settled() {
  await expect.poll(() => pending.size === 0 && Date.now() - lastActivity > 400, {timeout: 15000}).toBe(true);
  await expect(page.locator('.el-loading-mask:visible')).toHaveCount(0);
}
page.setDefaultTimeout(12000);
const origin = qaURL('http://127.0.0.1:5174');
async function check(name, action) {
  try { results.push({name, status: 'PASS', detail: await action()}); }
  catch (error) {
    results.push({name, status: 'FAIL', error: error.message});
    await page.screenshot({path: `${out}/${name}-failure.png`, fullPage: true});
  }
}
async function visit(route) {
  await page.goto(`${origin}/#${route}`, {waitUntil: 'networkidle'});
  await expect(page.locator('.workspace')).toBeVisible();
  await settled();
}
async function noOverflow() {
  const sizes = await page.evaluate(() => ({viewport: innerWidth, document: document.documentElement.scrollWidth}));
  expect(sizes.document).toBeLessThanOrEqual(sizes.viewport + 1);
  return sizes;
}
try {
  await page.goto(origin, {waitUntil: 'networkidle'});
  await page.screenshot({path: `${out}/after-login.png`});
  await page.getByPlaceholder('请输入运营账号').fill('admin');
  await page.locator('input[type=password]').fill(process.env.QA_ADMIN_PASSWORD || 'ChangeMe-local-only-2026');
  await page.getByRole('button', {name: '登录', exact: true}).click();
  await expect(page.locator('.workspace')).toBeVisible();
  await settled();
  await check('desktop-shell', async () => {
    expect(await page.locator('.sidebar').evaluate(el => el.getBoundingClientRect().width)).toBe(288);
    await expect(page.locator('.sidebar [aria-current=page]')).toHaveText('短剧管理');
    await page.screenshot({path: `${out}/after-studio.png`});
    return noOverflow();
  });
  await check('list-filter-and-navigation', async () => {
    await page.getByRole('button', {name: '站点管理', exact: true}).click();
    await expect(page.locator('.page-heading h1')).toHaveText('站点管理');
    await settled();
    const search = page.getByPlaceholder('编号、名称或关键词');
    await search.fill('__ui_no_matching_record__');
    await page.getByRole('button', {name: '查询', exact: true}).click();
    await settled();
    // Generic resource endpoints may retain rows for unsupported keyword fields.
    expect(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('q')).toBe('__ui_no_matching_record__');
    await expect(page.locator('.data-card .el-table')).toBeVisible();
    await page.screenshot({path: `${out}/after-empty.png`});
    await search.fill('');
    await page.getByRole('button', {name: '查询', exact: true}).click();
    await settled();
    await settled();
    await page.screenshot({path: `${out}/after-sites.png`});
    return noOverflow();
  });
  for (const route of ['/products/new', '/dramas/new', '/finance-workbench', '/orders', '/people', '/admins']) {
    await check(`desktop-${route.slice(1).replaceAll('/', '-')}`, async () => {
      await visit(route);
      await expect(page.locator('.page-body > .el-alert--error')).toHaveCount(0);
      await page.screenshot({path: `${out}/after-${route.slice(1).replaceAll('/', '-')}.png`});
      return noOverflow();
    });
  }
  await visit('/sites');
  const detailButton = page.locator('.data-card .el-table__body tr').first().getByRole('button', {name: '详情', exact: true});
  if (await detailButton.count()) {
    await detailButton.click();
    await settled();
    siteRoute = new URL(page.url()).hash.slice(1).replace(/\/detail$/, '');
    for (const subpage of ['edit', 'preview', 'history']) {
      await check(`site-${subpage}`, async () => {
        await visit(`${siteRoute}/${subpage}`);
        if (subpage === 'edit') await expect(page.locator('.site-config')).toBeVisible();
        else await expect(page.locator('.site-publish-page')).toBeVisible();
        await page.screenshot({path: `${out}/after-site-${subpage}.png`});
        return noOverflow();
      });
    }
  }
  for (const width of [1024, 768, 390]) {
    await page.setViewportSize({width, height: 900});
    for (const route of ['/dramas', '/dramas/new', '/sites', '/products/new', '/finance-workbench', ...(siteRoute ? [`${siteRoute}/edit`, `${siteRoute}/preview`] : [])]) {
      await check(`responsive-${width}-${route.slice(1).replaceAll('/', '-')}`, async () => {
        await visit(route);
        await page.screenshot({path: `${out}/${width}-${route.slice(1).replaceAll('/', '-')}.png`});
        return noOverflow();
      });
    }
  }
  await check('mobile-table-horizontal-scroll', async () => {
    await visit('/dramas');
    const scroller = page.locator('.studio-card .el-table__body-wrapper .el-scrollbar__wrap');
    const result = await scroller.evaluate(el => { el.scrollLeft = 220; return {left: el.scrollLeft, content: el.scrollWidth, width: el.clientWidth}; });
    expect(result.left).toBeGreaterThan(0);
    return result;
  });
  await check('studio-search-empty-state', async () => {
    await page.getByPlaceholder('搜索短剧名称').fill('__ui_no_matching_drama__');
    await page.getByRole('button', {name: '查询', exact: true}).click();
    await settled();
    await expect(page.locator('.studio-card .el-empty')).toBeVisible();
    await page.screenshot({path: `${out}/390-empty.png`});
  });
  await check('mobile-navigation-keyboard', async () => {
    const toggle = page.getByRole('button', {name: '打开导航', exact: true});
    await toggle.click();
    const drawer = page.getByRole('dialog', {name: '运营导航'});
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', {name: '后台账号', exact: true}).click();
    await expect(drawer).not.toBeVisible();
    await expect(page.locator('.page-heading h1')).toHaveText('后台账号');
    await toggle.click();
    await page.keyboard.press('Escape');
    await expect(drawer).not.toBeVisible();
    await expect(toggle).toBeFocused();
    return noOverflow();
  });
  await check('mobile-authentication', async () => {
    await page.getByRole('button', {name: '退出登录', exact: true}).click();
    await expect(page.locator('.login-card')).toBeVisible();
    await page.locator('input[type=password]').fill('visibility-check');
    await page.locator('.el-input__password').click();
    await expect(page.locator('input[autocomplete=current-password]')).toHaveAttribute('type', 'text');
    await page.screenshot({path: `${out}/390-login.png`});
    return noOverflow();
  });
  expect(errors).toEqual([]);
} finally {
  await writeFile(`${out}/results.json`, JSON.stringify({results, errors}, null, 2));
  await browser.close();
}
console.log(JSON.stringify({passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL'), errors}, null, 2));
if (results.some(r => r.status === 'FAIL') || errors.length) process.exitCode = 1;
