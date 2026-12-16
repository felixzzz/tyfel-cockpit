import path from 'path';
import {
  applyDateRangeInputs,
  detectAuthOrCaptchaBlock,
  launchPersistentBrowser,
  saveDebugSnapshot,
} from './utils.mjs';

/**
 * Majoo Backoffice Playwright Scraper
 * Downloads:
 *  1) Penjualan / Detil Penjualan (`majoo_greenville_<start>_to_<end>.<ext>`)
 *  2) Absensi / Attendance        (`majoo_attendance_<start>_to_<end>.<ext>`)
 */
const SELECTORS = {
  emailInput: 'input[type="email"], input[name="email"], input[name="username"], input[placeholder*="email" i]',
  passwordInput: 'input[type="password"], input[name="password"]',
  loginSubmit: 'button[type="submit"], button:has-text("Masuk"), button:has-text("Login")',
  salesReportNav: 'a:has-text("Penjualan"), a:has-text("Laporan Penjualan"), a[href*="penjualan" i], a[href*="sales" i]',
  attendanceNav: 'a:has-text("Absensi"), a:has-text("Kehadiran"), a[href*="absensi" i], a[href*="attendance" i]',
  exportButton: 'button:has-text("Export"), button:has-text("Unduh"), button:has-text("Download"), button:has-text("Excel"), button:has-text("CSV")',
};

async function ensureLoggedIn(page, baseUrl, email, password, headless) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  const needsLogin = await page.locator(SELECTORS.passwordInput).first().isVisible().catch(() => false);
  if (!needsLogin) {
    const block = await detectAuthOrCaptchaBlock(page, 'Majoo');
    if (block) throw new Error(block);
    console.log('[Majoo] Reusing existing authenticated session.');
    return;
  }

  if (!headless) {
    console.log('[Majoo] Menunggu Anda login & menyelesaikan verifikasi di jendela browser (maks. 2 menit)...');
    if (email) await page.locator(SELECTORS.emailInput).first().fill(email).catch(() => {});
    if (password) await page.locator(SELECTORS.passwordInput).first().fill(password).catch(() => {});
    await page.waitForURL((url) => !url.pathname.includes('/auth/login'), { timeout: 120_000 });
    await page.waitForTimeout(2000);
    console.log('[Majoo] Login manual berhasil! Session disimpan di .sync-profiles/majoo.');
    return;
  }

  if (!email || !password) {
    throw new Error('Majoo: AUTH_EXPIRED — MAJOO_EMAIL and MAJOO_PASSWORD must be set in .env.local.');
  }

  console.log('[Majoo] Logging in...');
  await page.locator(SELECTORS.emailInput).first().fill(email);
  await page.locator(SELECTORS.passwordInput).first().fill(password);
  await page.locator(SELECTORS.loginSubmit).first().click();

  await page.waitForURL((url) => !url.pathname.includes('/auth/login'), { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(2000);

  const block = await detectAuthOrCaptchaBlock(page, 'Majoo');
  if (block) throw new Error(block);

  const stillOnLogin = await page.locator(SELECTORS.passwordInput).first().isVisible().catch(() => false);
  if (stillOnLogin) {
    throw new Error('Majoo: AUTH_EXPIRED — login did not redirect. Run with --headful to refresh session.');
  }
  console.log('[Majoo] Login successful.');
}

async function triggerReportDownload(page, downloadsDir, baseName, clickFn) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 45_000 }),
    clickFn(),
  ]);
  const suggested = download.suggestedFilename() || `${baseName}.csv`;
  const ext = path.extname(suggested) || '.csv';
  const destPath = path.join(downloadsDir, `${baseName}${ext}`);
  await download.saveAs(destPath);
  console.log(`[Majoo] Saved ${destPath}`);
  return destPath;
}

export async function syncMajoo({ startDate, endDate, downloadsDir, headless = true }) {
  const baseUrl = (process.env.MAJOO_URL || 'https://dashboard.majoo.id').replace(/\/+$/, '');
  const email = process.env.MAJOO_EMAIL;
  const password = process.env.MAJOO_PASSWORD;

  const context = await launchPersistentBrowser('majoo', { headless, downloadsPath: downloadsDir });
  const page = context.pages()[0] || (await context.newPage());
  const downloadedFiles = [];

  try {
    await ensureLoggedIn(page, baseUrl, email, password, headless);

    // 1. Export Majoo Sales (Detil Penjualan)
    try {
      const salesNav = page.locator(SELECTORS.salesReportNav).first();
      await salesNav.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
      if (await salesNav.isVisible().catch(() => false)) {
        await salesNav.click();
        await page.waitForTimeout(2000);
      }
      await applyDateRangeInputs(page, startDate, endDate);
      const exportBtn = page.locator(SELECTORS.exportButton).first();
      await exportBtn.waitFor({ state: 'visible', timeout: 25_000 });

      const salesFile = await triggerReportDownload(
        page,
        downloadsDir,
        `majoo_greenville_${startDate}_to_${endDate}`,
        () => exportBtn.click()
      );
      downloadedFiles.push(salesFile);
    } catch (err) {
      await saveDebugSnapshot(page, 'majoo_sales_error');
      throw new Error(`Majoo Sales export failed: ${err.message}`);
    }

    // 2. Export Majoo Attendance (Absensi)
    try {
      const attNav = page.locator(SELECTORS.attendanceNav).first();
      await attNav.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
      if (await attNav.isVisible().catch(() => false)) {
        await attNav.click();
        await page.waitForTimeout(2000);
      }
      await applyDateRangeInputs(page, startDate, endDate);
      const exportBtn = page.locator(SELECTORS.exportButton).first();
      await exportBtn.waitFor({ state: 'visible', timeout: 25_000 });

      const attFile = await triggerReportDownload(
        page,
        downloadsDir,
        `majoo_attendance_${startDate}_to_${endDate}`,
        () => exportBtn.click()
      );
      downloadedFiles.push(attFile);
    } catch (err) {
      await saveDebugSnapshot(page, 'majoo_attendance_error');
      throw new Error(`Majoo Attendance export failed: ${err.message}`);
    }

    return downloadedFiles;
  } finally {
    await context.close();
  }
}
