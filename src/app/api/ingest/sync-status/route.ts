import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/session';
import { recordIngestRun } from '@/lib/ingest';

export const dynamic = 'force-dynamic';

function hasValidCronSecret(req: NextRequest): boolean {
  const configured = process.env.INGEST_CRON_SECRET;
  if (!configured || configured.length < 16) return false;
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return false;
  const token = authHeader.replace(/^Bearer\s+/i, '');
  const a = Buffer.from(token, 'utf-8');
  const b = Buffer.from(configured, 'utf-8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Allows sync-daily.mjs to report pre-upload scraper failures (e.g. AUTH_EXPIRED,
 * CAPTCHA_REQUIRED, selector timeout) into `fact_ingest_runs` so they surface in `/ingest`.
 */
export async function POST(req: NextRequest) {
  if (!hasValidCronSecret(req)) {
    const auth = await requireAuth(req, 'ingest');
    if (auth.errorResponse) return auth.errorResponse;
  }

  try {
    const body = (await req.json()) as {
      source?: string;
      status?: 'SUCCESS' | 'FAILED';
      errorMessage?: string;
      minDate?: string;
      maxDate?: string;
      outletId?: string;
      durationMs?: number;
    };

    const source = body.source || 'sync-unknown';
    const status = body.status === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
    const stamp = new Date().toISOString().slice(0, 10);

    await recordIngestRun({
      source,
      fileName: `${source}_${stamp}`,
      canonicalName: `${source}_${stamp}.log`,
      storagePath: '',
      storageBackend: 'local',
      fileType: source,
      outletId: body.outletId || 'all',
      fileSizeBytes: 0,
      rowsParsed: 0,
      rowsInserted: 0,
      duplicatesHandled: 0,
      minDate: body.minDate || null,
      maxDate: body.maxDate || null,
      status,
      errorMessage: body.errorMessage || '',
      durationMs: body.durationMs || 0,
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
