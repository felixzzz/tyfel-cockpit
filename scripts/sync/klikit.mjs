import fs from 'fs';
import path from 'path';
import {
  applyDateRangeInputs,
  detectAuthOrCaptchaBlock,
  launchPersistentBrowser,
  saveDebugSnapshot,
} from './utils.mjs';

/**
 * Klikit Merchant Portal Playwright Scraper (`https://cloud.klikit.io`)
 * Navigates to Analytics -> Orders tab and downloads:
 *  1) Order Breakdown CSV (`klikit_orders_<start>_to_<end>.csv`)
 *  2) Item Breakdown CSV  (`klikit_items_<start>_to_<end>.csv`)
 */
const SELECTORS = {
  emailInput: 'input[type="email"], input[name="email"], input[name="username"]',
  passwordInput: 'input[type="password"], input[name="password"]',
  loginSubmit: 'button[type="submit"], button:has-text("Sign In"), button:has-text("Log In"), button:has-text("Login")',
  csvButton: 'button:has-text("CSV"), [role="button"]:has-text("CSV"), a:has-text("CSV")',
};

async function ensureLoggedIn(page, baseUrl, email, password) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  const needsLogin = await page.locator(SELECTORS.passwordInput).first().isVisible().catch(() => false);
  if (!needsLogin) {
    const block = await detectAuthOrCaptchaBlock(page, 'Klikit');
    if (block) throw new Error(block);
    console.log('[Klikit] Reusing existing authenticated session.');
    return;
  }

  if (!email || !password) {
    throw new Error('Klikit: AUTH_EXPIRED — KLIKIT_EMAIL and KLIKIT_PASSWORD must be set in .env.local.');
  }

  console.log('[Klikit] Logging in...');
  await page.locator(SELECTORS.emailInput).first().fill(email);
  await page.locator(SELECTORS.passwordInput).first().fill(password);
  await page.locator(SELECTORS.loginSubmit).first().click();

  await page.waitForURL((url) => !url.pathname.includes('login') && !url.pathname.includes('signin'), {
    timeout: 30_000,
  }).catch(() => {});
  await page.waitForTimeout(2000);

  const block = await detectAuthOrCaptchaBlock(page, 'Klikit');
  if (block) {
    throw new Error(block);
  }
  const stillOnLogin = await page.locator(SELECTORS.passwordInput).first().isVisible().catch(() => false);
  if (stillOnLogin) {
    throw new Error('Klikit: AUTH_EXPIRED — login did not redirect. Check credentials or run with --headful.');
  }
  console.log('[Klikit] Login successful.');
}

async function triggerCsvDownload(page, downloadsDir, targetFileName, actionFn) {
  const destPath = path.join(downloadsDir, targetFileName);
  const downloadPromise = page.waitForEvent('download', { timeout: 45_000 }).catch(() => null);
  const csvResponsePromise = page
    .waitForResponse(
      (res) =>
        res.status() === 200 &&
        ((res.headers()['content-type'] || '').includes('text/csv') ||
          (res.headers()['content-disposition'] || '').includes('.csv')),
      { timeout: 45_000 }
    )
    .catch(() => null);

  await actionFn();

  const [download, csvRes] = await Promise.all([downloadPromise, csvResponsePromise]);
  if (download) {
    await download.saveAs(destPath);
    console.log(`[Klikit] Saved ${destPath}`);
    return destPath;
  }
  if (csvRes) {
    const body = await csvRes.body();
    fs.writeFileSync(destPath, body);
    console.log(`[Klikit] Captured CSV response -> ${destPath}`);
    return destPath;
  }
  throw new Error('Timed out waiting for CSV download or CSV network response (45s)');
}

export async function syncKlikit({ startDate, endDate, downloadsDir, headless = true }) {
  const baseUrl = (process.env.KLIKIT_URL || 'https://cloud.klikit.io').replace(/\/+$/, '');
  const email = process.env.KLIKIT_EMAIL;
  const password = process.env.KLIKIT_PASSWORD;

  const context = await launchPersistentBrowser('klikit', { headless, downloadsPath: downloadsDir });
  const page = context.pages()[0] || (await context.newPage());
  const downloadedFiles = [];

  try {
    await ensureLoggedIn(page, baseUrl, email, password);

    // Navigate to Analytics -> Orders tab
    const analyticsUrl = `${baseUrl}/native-analytics?startDate=${startDate}&endDate=${endDate}`;
    await page.goto(analyticsUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    const block = await detectAuthOrCaptchaBlock(page, 'Klikit');
    if (block) throw new Error(block);

    const ordersTab = page.getByText('Orders', { exact: true }).first();
    await ordersTab.waitFor({ state: 'visible', timeout: 25_000 });
    await ordersTab.click();

    await applyDateRangeInputs(page, startDate, endDate);
    await page.locator(SELECTORS.csvButton).first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForTimeout(1000);

    // 1. Order Breakdown CSV (first CSV button)
    try {
      const ordersFile = await triggerCsvDownload(
        page,
        downloadsDir,
        `klikit_orders_${startDate}_to_${endDate}.csv`,
        () => page.locator(SELECTORS.csvButton).nth(0).click()
      );
      downloadedFiles.push(ordersFile);
    } catch (err) {
      await saveDebugSnapshot(page, 'klikit_orders_error');
      throw new Error(`Klikit Orders export failed: ${err.message}`);
    }

    // 2. Item Breakdown CSV (second CSV button)
    try {
      const csvCount = await page.locator(SELECTORS.csvButton).count();
      if (csvCount < 2) {
        throw new Error(`Expected >= 2 CSV buttons on Orders tab, found ${csvCount}`);
      }
      const itemsFile = await triggerCsvDownload(
        page,
        downloadsDir,
        `klikit_items_${startDate}_to_${endDate}.csv`,
        () => page.locator(SELECTORS.csvButton).nth(1).click()
      );
      downloadedFiles.push(itemsFile);
    } catch (err) {
      await saveDebugSnapshot(page, 'klikit_items_error');
      throw new Error(`Klikit Items export failed: ${err.message}`);
    }

    return downloadedFiles;
  } finally {
    await context.close();
  }
}
