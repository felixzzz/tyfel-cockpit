import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';

/**
 * Loads `.env.local` (if present) without overwriting already-set process.env vars.
 */
export function loadEnvLocal() {
  const envLocalPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envLocalPath)) return;
  for (const rawLine of fs.readFileSync(envLocalPath, 'utf-8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

/**
 * Returns { startDate, endDate } in YYYY-MM-DD (WIB / Asia/Jakarta) for a rolling window.
 * Defaulting to 3 days catches yesterday's data plus any late-settled orders.
 */
export function getRollingDateRange(days = 3) {
  const now = new Date();
  // Format in Asia/Jakarta (UTC+7) so daily 01:00–08:00 WIB runs align with local business date
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const end = new Date(now);
  const start = new Date(now);
  start.setDate(start.getDate() - Math.max(1, days - 1));
  return {
    startDate: fmt.format(start),
    endDate: fmt.format(end),
  };
}

export function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return dirPath;
}

/**
 * Launches a persistent Chromium context so portal cookies/sessions survive across daily runs.
 */
export async function launchPersistentBrowser(profileName, { headless = true, downloadsPath }) {
  const userDataDir = ensureDir(path.resolve(process.cwd(), '.sync-profiles', profileName));
  if (downloadsPath) ensureDir(downloadsPath);

  const detectedChannel =
    process.env.PLAYWRIGHT_CHANNEL ||
    (fs.existsSync('/Applications/Google Chrome.app') ? 'chrome' : undefined);

  const context = await chromium.launchPersistentContext(userDataDir, {
    ...(detectedChannel ? { channel: detectedChannel } : {}),
    headless,
    acceptDownloads: true,
    downloadsPath,
    viewport: { width: 1440, height: 900 },
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
  });
  context.setDefaultTimeout(30_000);
  return context;
}

/**
 * Saves screenshot + HTML snapshot when a scraper step fails for quick selector debugging.
 */
export async function saveDebugSnapshot(page, label) {
  try {
    const debugDir = ensureDir(path.resolve(process.cwd(), 'logs', 'sync-debug'));
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
    const pngPath = path.join(debugDir, `${stamp}_${safeLabel}.png`);
    const htmlPath = path.join(debugDir, `${stamp}_${safeLabel}.html`);
    await page.screenshot({ path: pngPath, fullPage: true });
    fs.writeFileSync(htmlPath, await page.content(), 'utf-8');
    console.error(`[Debug Snapshot] Saved ${pngPath} & ${htmlPath}`);
  } catch (err) {
    console.error('[Debug Snapshot] Failed to capture:', err.message);
  }
}

/**
 * Retries an async operation with exponential backoff.
 */
export async function withRetry(label, fn, maxAttempts = 2) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      console.warn(`[${label}] Attempt ${attempt}/${maxAttempts} failed: ${err.message}`);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 2500 * attempt));
      }
    }
  }
  throw lastErr;
}

/**
 * Detects CAPTCHA, OTP, or expired login walls so scrapers fail fast with clear diagnostics.
 */
export async function detectAuthOrCaptchaBlock(page, sourceLabel) {
  const url = page.url().toLowerCase();
  if (url.includes('/login') || url.includes('/auth/login') || url.includes('signin')) {
    return `${sourceLabel}: AUTH_EXPIRED (redirected to login: ${page.url()})`;
  }
  const hasCaptcha = await page
    .locator('iframe[src*="recaptcha"], iframe[src*="turnstile"], iframe[src*="hcaptcha"], [class*="captcha" i]')
    .first()
    .isVisible()
    .catch(() => false);
  if (hasCaptcha) {
    return `${sourceLabel}: CAPTCHA_REQUIRED (bot/human verification challenge detected — run with --headful to refresh .sync-profiles)`;
  }
  const hasOtp = await page
    .locator('input[name*="otp" i], input[placeholder*="otp" i], input[autocomplete="one-time-code"]')
    .first()
    .isVisible()
    .catch(() => false);
  if (hasOtp) {
    return `${sourceLabel}: OTP_REQUIRED (2FA verification prompt detected — run with --headful to refresh .sync-profiles)`;
  }
  return null;
}

/**
 * Best-effort date range input filler for portals that expose standard date inputs.
 */
export async function applyDateRangeInputs(page, startDate, endDate) {
  const dateInputs = page.locator('input[type="date"], input[name*="start" i], input[name*="end" i]');
  const count = await dateInputs.count().catch(() => 0);
  if (count >= 2) {
    await dateInputs.nth(0).fill(startDate).catch(() => {});
    await dateInputs.nth(1).fill(endDate).catch(() => {});
    await dateInputs.nth(1).press('Enter').catch(() => {});
    await page.waitForTimeout(800);
    return true;
  }
  return false;
}

/**
 * Uploads downloaded CSV/XLSX files to Tyfel Hub POST /api/ingest using INGEST_CRON_SECRET.
 */
export async function uploadFilesToIngest(filePaths, source = 'sync-daily') {
  if (!filePaths.length) {
    console.log('[Ingest] No files to upload.');
    return { success: true, successCount: 0, errorCount: 0, summaries: [], errors: [] };
  }

  const baseUrl = (process.env.TYFEL_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const secret = process.env.INGEST_CRON_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('INGEST_CRON_SECRET (min 16 chars) is required in .env.local to upload to /api/ingest.');
  }

  const form = new FormData();
  form.append('source', source);
  for (const filePath of filePaths) {
    const buffer = fs.readFileSync(filePath);
    const fileName = path.basename(filePath);
    const mime = fileName.endsWith('.xlsx')
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/csv';
    form.append('files', new Blob([buffer], { type: mime }), fileName);
  }

  const res = await fetch(`${baseUrl}/api/ingest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'x-ingest-source': source,
    },
    body: form,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`POST ${baseUrl}/api/ingest failed (${res.status}): ${payload.error || res.statusText}`);
  }
  return payload;
}

/**
 * Reports sync failures/telemetry to /api/ingest/sync-status and optional SYNC_ALERT_WEBHOOK_URL.
 */
export async function reportSyncStatus({ source, status, errorMessage, minDate, maxDate, durationMs }) {
  const baseUrl = (process.env.TYFEL_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const secret = process.env.INGEST_CRON_SECRET;
  if (secret && secret.length >= 16) {
    await fetch(`${baseUrl}/api/ingest/sync-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ source, status, errorMessage, minDate, maxDate, durationMs }),
    }).catch((err) => {
      console.warn('[Sync Telemetry] Could not reach /api/ingest/sync-status:', err.message);
    });
  }

  const webhookUrl = process.env.SYNC_ALERT_WEBHOOK_URL;
  if (webhookUrl && status === 'FAILED') {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `[Tyfel Hub Sync FAILED] ${source} (${minDate || '?'} -> ${maxDate || '?'}): ${errorMessage}`,
        source,
        status,
        errorMessage,
        minDate,
        maxDate,
      }),
    }).catch(() => {});
  }
}
