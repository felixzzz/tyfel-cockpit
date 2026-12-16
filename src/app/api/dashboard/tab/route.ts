import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/session';
import { resolveAuthorizedBranch } from '@/lib/permissions';
import {
  getKitchenSlaDiagnostic,
  getCanceledOrdersDiagnostic,
  getGlobalMenuEngineering,
  getHourlyLaborEfficiency,
  type QueryFilters,
} from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { user, errorResponse } = await requireAuth(request, 'overview');
  if (errorResponse) return errorResponse;

  const sp = request.nextUrl.searchParams;
  const tab = (sp.get('tab') || '').toLowerCase();
  const branchCheck = resolveAuthorizedBranch(user.allowedOutlets, sp.get('branch') || undefined, user.role);
  if (!branchCheck.allowed) {
    return NextResponse.json({ error: branchCheck.error }, { status: 403 });
  }

  const from = sp.get('from') || undefined;
  const to = sp.get('to') || undefined;
  const defaultRange = from || to ? undefined : '7d';
  const filters: QueryFilters = {
    branch: branchCheck.branch,
    range: sp.get('range') ?? defaultRange,
    from,
    to,
  };

  try {
    if (tab === 'menu_engineering') {
      const menuEngineeringReport = await getGlobalMenuEngineering(filters);
      return NextResponse.json({ menuEngineeringReport });
    }
    if (tab === 'labor_efficiency') {
      const hourlyLaborReport = await getHourlyLaborEfficiency(filters);
      return NextResponse.json({ hourlyLaborReport });
    }
    if (tab === 'sla') {
      const slaDiagnostic = await getKitchenSlaDiagnostic(filters);
      return NextResponse.json({ slaDiagnostic });
    }
    if (tab === 'cancellations') {
      const cancellationDiagnostic = await getCanceledOrdersDiagnostic(filters);
      return NextResponse.json({ cancellationDiagnostic });
    }
    if (tab === 'all') {
      const [
        slaDiagnostic,
        cancellationDiagnostic,
        menuEngineeringReport,
        hourlyLaborReport,
      ] = await Promise.all([
        getKitchenSlaDiagnostic(filters),
        getCanceledOrdersDiagnostic(filters),
        getGlobalMenuEngineering(filters),
        getHourlyLaborEfficiency(filters),
      ]);
      return NextResponse.json({
        slaDiagnostic,
        cancellationDiagnostic,
        menuEngineeringReport,
        hourlyLaborReport,
      });
    }

    return NextResponse.json({ error: 'Invalid tab parameter' }, { status: 400 });
  } catch (error) {
    console.error('[Dashboard Tab API Error]', error);
    return NextResponse.json(
      { error: 'Failed to load tab telemetry' },
      { status: 500 }
    );
  }
}
