import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/session';
import { listOutlets, upsertOutlet, deleteOutlet } from '@/lib/outlets';
import { runQuery } from '@/db/pg-client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const outlets = await listOutlets();
    const includeMetrics = req.nextUrl.searchParams.get('metrics') === '1';

    let branchMetrics: Array<{
      branch: string;
      orders: number;
      gross_revenue: number;
      net_payout: number;
      sla_breaches: number;
    }> = [];

    if (includeMetrics) {
      branchMetrics = await runQuery<{
        branch: string;
        orders: number;
        gross_revenue: number;
        net_payout: number;
        sla_breaches: number;
      }>(`
        SELECT
          COALESCE(NULLIF(TRIM(branch), ''), 'Unassigned') AS branch,
          COUNT(*)::INT AS orders,
          COALESCE(SUM(gross_amount), 0)::FLOAT AS gross_revenue,
          COALESCE(SUM(net_payout), 0)::FLOAT AS net_payout,
          COUNT(CASE WHEN kpt_sla_breach = TRUE THEN 1 END)::INT AS sla_breaches
        FROM fact_orders
        WHERE status NOT ILIKE '%cancel%'
        GROUP BY 1
        ORDER BY gross_revenue DESC;
      `).catch(() => []);
    }

    return NextResponse.json({
      success: true,
      outlets,
      branchMetrics,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load outlets' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, 'user_management');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    if (!body?.name || !body?.code) {
      return NextResponse.json(
        { success: false, error: 'Outlet name and code are required.' },
        { status: 400 }
      );
    }

    const outlet = await upsertOutlet({
      outletId: body.outletId,
      name: body.name,
      code: body.code,
      address: body.address,
      isCentralKitchen: Boolean(body.isCentralKitchen),
      isActive: body.isActive !== false,
      aliases: Array.isArray(body.aliases) ? body.aliases : [],
    });

    return NextResponse.json({ success: true, outlet });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save outlet' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, 'user_management');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const outletId = req.nextUrl.searchParams.get('outletId');
    if (!outletId) {
      return NextResponse.json({ success: false, error: 'outletId is required' }, { status: 400 });
    }
    await deleteOutlet(outletId);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete outlet' },
      { status: 500 }
    );
  }
}
