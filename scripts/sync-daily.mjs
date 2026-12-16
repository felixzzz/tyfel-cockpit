#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import {
  ensureDir,
  getRollingDateRange,
  loadEnvLocal,
  reportSyncStatus,
  uploadFilesToIngest,
  withRetry,
} from './sync/utils.mjs';
import { syncKlikit } from './sync/klikit.mjs';
import { syncMajoo } from './sync/majoo.mjs';

loadEnvLocal();

function parseArgs(argv) {
  const opts = {
    source: 'all',
    days: 3,
    headful: false,
    dryRun: false,
    uploadDir: null,
  };
  for (const arg of argv) {
    if (arg.startsWith('--source=')) opts.source = arg.split('=')[1];
    else if (arg.startsWith('--days=')) opts.days = Number(arg.split('=')[1]) || 3;
    else if (arg === '--headful') opts.headful = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg.startsWith('--upload-dir=')) opts.uploadDir = arg.split('=')[1];
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { startDate, endDate } = getRollingDateRange(opts.days);
  const runStamp = new Date().toISOString().replace(/[:.]/g, '-');
  const downloadsDir = ensureDir(path.resolve(process.cwd(), '.sync-downloads', runStamp));

  console.log(`\n=== Tyfel Hub Daily Sync (${startDate} -> ${endDate}) ===`);
  console.log(`Source: ${opts.source} | Headless: ${!opts.headful} | Dry-run: ${opts.dryRun}`);

  const collectedFiles = [];
  const failures = [];

  if (opts.uploadDir) {
    const absDir = path.resolve(process.cwd(), opts.uploadDir);
    if (!fs.existsSync(absDir)) {
      throw new Error(`Upload directory does not exist: ${absDir}`);
    }
    for (const name of fs.readdirSync(absDir)) {
      if (/\.(csv|xlsx|xls)$/i.test(name)) {
        collectedFiles.push(path.join(absDir, name));
      }
    }
  } else {
    if (opts.source === 'all' || opts.source === 'klikit') {
      const t0 = Date.now();
      try {
        const files = await withRetry('Klikit', () =>
          syncKlikit({ startDate, endDate, downloadsDir, headless: !opts.headful })
        );
        collectedFiles.push(...files);
      } catch (err) {
        console.error(`[Klikit] Failed permanently: ${err.message}`);
        failures.push({ source: 'klikit', error: err.message });
        await reportSyncStatus({
          source: 'sync-klikit',
          status: 'FAILED',
          errorMessage: err.message,
          minDate: startDate,
          maxDate: endDate,
          durationMs: Date.now() - t0,
        });
      }
    }

    if (opts.source === 'all' || opts.source === 'majoo') {
      const t0 = Date.now();
      try {
        const files = await withRetry('Majoo', () =>
          syncMajoo({ startDate, endDate, downloadsDir, headless: !opts.headful })
        );
        collectedFiles.push(...files);
      } catch (err) {
        console.error(`[Majoo] Failed permanently: ${err.message}`);
        failures.push({ source: 'majoo', error: err.message });
        await reportSyncStatus({
          source: 'sync-majoo',
          status: 'FAILED',
          errorMessage: err.message,
          minDate: startDate,
          maxDate: endDate,
          durationMs: Date.now() - t0,
        });
      }
    }
  }

  console.log(`\n[Sync] Collected ${collectedFiles.length} file(s).`);

  if (!opts.dryRun && collectedFiles.length > 0) {
    const sourceTag = opts.source === 'all' ? 'sync-daily' : `sync-${opts.source}`;
    const result = await withRetry(
      'Upload /api/ingest',
      () => uploadFilesToIngest(collectedFiles, sourceTag),
      2
    );
    console.log(
      `[Ingest] Uploaded: ${result.successCount ?? 0} succeeded, ${result.errorCount ?? 0} failed.`
    );
    for (const s of result.summaries || []) {
      console.log(`  - ${s.fileName} (${s.fileTypeLabel}): ${s.message}`);
    }
    for (const e of result.errors || []) {
      console.error(`  ! ${e.fileName}: ${e.error}`);
      failures.push({ source: `ingest:${e.fileName}`, error: e.error });
    }
  } else if (opts.dryRun) {
    console.log('[Dry-Run] Skipping upload to /api/ingest. Files saved in:', downloadsDir);
  }

  if (failures.length > 0) {
    console.error('\n[Sync] Completed with errors:', JSON.stringify(failures, null, 2));
    process.exit(1);
  }

  console.log('\n[Sync] Completed cleanly.');
}

main().catch((err) => {
  console.error('[Sync Fatal]', err);
  process.exit(1);
});
