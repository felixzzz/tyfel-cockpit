import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/session';
import { processUploadedFile, getRawFilesAudit, IngestSummary } from '@/lib/ingest';
import { getOrderItemCoverageAudit, getDataFreshness } from '@/lib/queries';

export const dynamic = 'force-dynamic';

/**
 * Allows machine-to-machine scheduled jobs (e.g. daily Playwright sync) to call
 * /api/ingest using `Authorization: Bearer <INGEST_CRON_SECRET>` without a user JWT.
 */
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

async function authorizeIngest(req: NextRequest): Promise<NextResponse | null> {
  if (hasValidCronSecret(req)) return null;
  const auth = await requireAuth(req, 'ingest');
  return auth.errorResponse;
}

export async function GET(req: NextRequest) {
  const errorResponse = await authorizeIngest(req);
  if (errorResponse) return errorResponse;

  try {
    const [rawFiles, coverageAudit, freshness] = await Promise.all([
      getRawFilesAudit(),
      getOrderItemCoverageAudit(),
      getDataFreshness(),
    ]);
    return NextResponse.json({ success: true, files: rawFiles, coverageAudit, freshness });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const errorResponse = await authorizeIngest(req);
  if (errorResponse) return errorResponse;

  try {
    const formData = await req.formData();
    const files = formData.getAll('files') as File[];

    if (!files || files.length === 0) {
      // Also check single file field
      const single = formData.get('file') as File | null;
      if (single) {
        files.push(single);
      } else {
        return NextResponse.json(
          { success: false, error: 'No files provided in upload request.' },
          { status: 400 }
        );
      }
    }

    const source = (formData.get('source') as string) || req.headers.get('x-ingest-source') || 'manual';
    const outletId = (formData.get('outletId') as string) || 'all';

    const summaries: IngestSummary[] = [];
    const errors: { fileName: string; error: string }[] = [];

    for (const file of files) {
      if (!file.name) continue;
      try {
        const arrayBuf = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        const summary = await processUploadedFile(file.name, buffer, { source, outletId });
        summaries.push(summary);
      } catch (err: unknown) {
        console.error(`[Ingest Error] Failed processing ${file.name}:`, err);
        const msg = err instanceof Error ? err.message : String(err);
        errors.push({ fileName: file.name, error: msg });
      }
    }

    // Bust Next.js cache so dashboard, brand drill-downs, and freshness indicators update instantly
    revalidatePath('/');
    revalidatePath('/brands/[brandId]', 'page');
    revalidatePath('/ingest');

    return NextResponse.json({
      success: summaries.length > 0,
      summaries,
      errors,
      totalFiles: files.length,
      successCount: summaries.length,
      errorCount: errors.length,
    });
  } catch (err: unknown) {
    console.error('[API /api/ingest Fatal Error]', err);
    const msg = err instanceof Error ? err.message : 'Server error during ingestion processing.';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
