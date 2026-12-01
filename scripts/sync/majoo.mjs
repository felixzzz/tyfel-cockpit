import path from 'path';
import { launchPersistentBrowser, saveDebugSnapshot } from './utils.mjs';

/**
 * Majoo Backoffice Playwright Scraper
 * Downloads:
 *  1) Penjualan / Detil Penjualan (`majoo_greenville_<start>_to_<end>.<ext>`)
 *  2) Absensi / Attendance        (`majoo_attendance_<start>_to_<end>.<ext>`)
 *
 * Note: /api/ingest accepts both `.csv` and `.xlsx`/`.xls` directly from Majoo.
 * If Majoo updates its backoffice UI, adjust the selectors below and test with:
 *   node scripts/sync-daily.mjs --source=majoo --headful --dry-run
 */
const SELECTORS = {
  emailInput: 'input[type="email"], input[name="email"], input[name="username"], input[placeholder*="email" i]',
  passwordInput: 'input[type="password"], input[name="password"]',
  loginSubmit: 'button[type="submit"], button:has-text("Masuk"), button:has-text("Login")',
  // Post-login navigation & export triggers
  salesReportNav: 'a:has-text("Penjualan"), a:has-text("Laporan Penjualan"), a[href*="penjualan" i], a[href*="sales" i]',
  attendanceNav: 'a:has-text("Absensi"), a:has-text("Kehadiran"), a[href*="absensi" i], a[href*="attendance" i]',
  exportButton: 'button:has-text("Export"), button:has-text("Unduh"), button:has-text("Download"), button:has-text("Excel"), button:has-text("CSV")',
};

async function ensureLoggedIn(page, baseUrl, email, password, headless) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  const needsLogin = await page.locator(SELECTORS.passwordInput).first().isVisible().catch(() => false);
  if (!needsLogin) {
    console.log('[Majoo] Reusing existing authenticated session.');
    return;
  }

  if (!headless) {
    console.log('[Majoo] Menunggu Anda login & menyelesaikan verifikasi di jendela browser (maks. 2 menit)...');
    if (email) await page.locator(SELECTORS.emailInput).first().fill(email).catch(() => {});
    if (password) await page.locator(SELECTORS.passwordInput).first().fill(password).catch(() => {});
    await page.waitForURL((url) => !url.pathname.includes('/auth/login'), { timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    console.log('[Majoo] Login manual berhasil! Session disimpan di .sync-profiles/majoo.');
    return;
  }

  if (!email || !password) {
    throw new Error('MAJOO_EMAIL and MAJOO_PASSWORD must be set in .env.local.');
  }

  console.log('[Majoo] Logging in...');
  await page.locator(SELECTORS.emailInput).first().fill(email);
  await page.locator(SELECTORS.passwordInput).first().fill(password);
  await page.locator(SELECTORS.loginSubmit).first().click();

  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(2000);

  const stillOnLogin = await page.locator(SELECTORS.passwordInput).first().isVisible().catch(() => false);
  if (stillOnLogin) {
    throw new Error('Majoo login did not redirect away from login page. Check credentials or CAPTCHA/2FA.');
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
      if (await salesNav.isVisible().catch(() => false)) {
        await salesNav.click();
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      }

      const salesFile = await triggerReportDownload(
        page,
        downloadsDir,
        `majoo_greenville_${startDate}_to_${endDate}`,
        () => page.locator(SELECTORS.exportButton).first().click()
      );
      downloadedFiles.push(salesFile);
    } catch (err) {
      await saveDebugSnapshot(page, 'majoo_sales_error');
      throw new Error(`Majoo Sales export failed: ${err.message}`);
    }

    // 2. Export Majoo Attendance (Absensi)
    try {
      const attNav = page.locator(SELECTORS.attendanceNav).first();
      if (await attNav.isVisible().catch(() => false)) {
        await attNav.click();
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      }

      const attFile = await triggerReportDownload(
        page,
        downloadsDir,
        `majoo_attendance_${startDate}_to_${endDate}`,
        () => page.locator(SELECTORS.exportButton).first().click()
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
