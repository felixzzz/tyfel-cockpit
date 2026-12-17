import { describe, it, expect } from 'vitest';
import { buildDateAndBranchFilterClause, buildIngestionGapReport } from '../queries';

describe('SQL Date & Branch Filter Sanitization', () => {
  it('allows safe branch names and normalizes to lowercase', () => {
    const clause = buildDateAndBranchFilterClause({ branch: 'Greenville' });
    expect(clause).toContain("LOWER(branch) = 'greenville'");
  });

  it('strips dangerous injection characters from branch input', () => {
    const maliciousBranch = "Greenville'; DROP TABLE fact_orders; --";
    const clause = buildDateAndBranchFilterClause({ branch: maliciousBranch });
    // Quotes, semicolons, and comment dashes must be completely stripped
    expect(clause).not.toContain("';");
    expect(clause).not.toContain('DROP TABLE');
    expect(clause).toContain("LOWER(branch) = 'greenville drop table fact_orders'");
  });

  it('validates strictly formatted ISO dates and ignores invalid/malformed dates', () => {
    const safeDates = buildDateAndBranchFilterClause({ from: '2026-10-01', to: '2026-10-07' });
    expect(safeDates).toContain("created_at >= '2026-10-01'::date");
    expect(safeDates).toContain("created_at < ('2026-10-07'::date + INTERVAL '1 day')");

    const maliciousFrom = buildDateAndBranchFilterClause({
      from: "2026-10-01' OR 1=1; --",
      to: '2026-10-07',
    });
    // Malicious 'from' should fail DATE_REGEX and be ignored, while valid 'to' is preserved
    expect(maliciousFrom).not.toContain("OR 1=1");
    expect(maliciousFrom).toContain("created_at < ('2026-10-07'::date + INTERVAL '1 day')");
  });

  it('supports standard range keywords', () => {
    const todayClause = buildDateAndBranchFilterClause({ range: 'today' });
    expect(todayClause).toContain('COALESCE(MAX(created_at)');

    const weekClause = buildDateAndBranchFilterClause({ range: '7d' });
    expect(weekClause).toContain("INTERVAL '6 days'");
  });
});

describe('Ingestion Gap Detector Report', () => {
  it('identifies missing calendar days per stream in descending order', () => {
    const windowDaysDesc = ['2026-12-16', '2026-12-15', '2026-12-14'];
    const report = buildIngestionGapReport(windowDaysDesc, {
      klikit: new Set(['2026-12-16', '2026-12-15', '2026-12-14']),
      dine_in_pos: new Set(['2026-12-16', '2026-12-14']),
      attendance: new Set(['2026-12-15']),
      finance: new Set(),
    });

    expect(report.lookbackDays).toBe(3);
    expect(report.windowStart).toBe('2026-12-14');
    expect(report.windowEnd).toBe('2026-12-16');
    expect(report.totalMissingCount).toBe(6);

    const klikit = report.streams.find((s) => s.streamKey === 'klikit');
    const pos = report.streams.find((s) => s.streamKey === 'dine_in_pos');
    const attendance = report.streams.find((s) => s.streamKey === 'attendance');
    const finance = report.streams.find((s) => s.streamKey === 'finance');

    expect(klikit?.missingDays).toEqual([]);
    expect(klikit?.coveredDays).toBe(3);
    expect(pos?.missingDays).toEqual(['2026-12-15']);
    expect(attendance?.missingDays).toEqual(['2026-12-16', '2026-12-14']);
    expect(finance?.missingDays).toEqual(['2026-12-16', '2026-12-15', '2026-12-14']);
  });
});
