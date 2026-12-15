import { runQuery } from '@/db/pg-client';
import { MONTH_NAMES, MONTH_SHORTS } from './seed';
import {
  ensurePayrollPaymentStatusTable,
  sqlEsc,
  timeToMinutes,
} from './schema';
import type {
  AttendanceAnomalyType,
  AttendanceCycleReport,
  AttendanceRecord,
  EmployeeMaster,
  EmployeePayslipSummary,
  PayrollAdjustment,
  PayrollCycleOption,
} from './types';

/**
 * Generates chronological 16th-to-15th payroll periods ordered by Year and Month.
 * For (year, month):
 *   start_date = 16th of previous month (e.g. for January YYYY -> 16 Dec YYYY-1)
 *   end_date   = 15th of current month  (e.g. for January YYYY -> 15 Jan YYYY)
 * Only completed previous periods (end_date <= referenceDate) are selectable!
 */
export function buildChronologicalPayrollCycles(
  referenceDateStr: string,
  logCountsByPeriod: Map<string, number>,
  overrideCountsByPeriod: Map<string, number>,
  paidCountsByPeriod: Map<string, number> = new Map(),
  expectedEmpCountOrMap: number | Map<string, number> = 8
): { years: number[]; cycles: PayrollCycleOption[]; defaultPeriodKey: string } {
  const refYear = parseInt(referenceDateStr.slice(0, 4), 10) || 2026;
  const years = [refYear - 1, refYear]; // e.g. [2025, 2026]
  const cycles: PayrollCycleOption[] = [];

  for (const year of years) {
    for (let month = 1; month <= 12; month++) {
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonth = month === 1 ? 12 : month - 1;
      const prevMm = String(prevMonth).padStart(2, '0');
      const mm = String(month).padStart(2, '0');

      const startDate = `${prevYear}-${prevMm}-16`;
      const endDate = `${year}-${mm}-15`;

      const periodKey = `${startDate}_to_${endDate}`;
      const prevMonthShort = MONTH_SHORTS[prevMonth - 1];
      const monthName = MONTH_NAMES[month - 1];
      const monthShort = MONTH_SHORTS[month - 1];

      // A period is a completed previous period if its endDate <= referenceDateStr
      const isCompleted = endDate <= referenceDateStr;
      const isCurrentRunning =
        startDate <= referenceDateStr && endDate > referenceDateStr;
      const isFuture = startDate > referenceDateStr;

      // Completed previous periods AND the currently running in-progress period can be selected/shown,
      // but only completed previous periods are editable!
      const isSelectable = isCompleted || isCurrentRunning;
      const isEditable = isCompleted;

      const activeEmpCount =
        typeof expectedEmpCountOrMap === 'number'
          ? expectedEmpCountOrMap
          : (expectedEmpCountOrMap.get(periodKey) || 0);

      const logCount = logCountsByPeriod.get(periodKey) || 0;
      const overrideCount = overrideCountsByPeriod.get(periodKey) || 0;
      const paidCount = paidCountsByPeriod.get(periodKey) || 0;
      const paymentStatus: 'paid' | 'partial' | 'unpaid' =
        activeEmpCount > 0 && paidCount >= activeEmpCount
          ? 'paid'
          : paidCount > 0
            ? 'partial'
            : 'unpaid';

      let badge = `16 ${prevMonthShort} – 15 ${monthShort}`;
      if (isFuture) {
        badge = 'Future (Locked)';
      } else if (isCurrentRunning) {
        badge = `In Progress (Read-Only)`;
      } else if (logCount > 0) {
        badge = `${logCount} logs · 16 ${prevMonthShort}–15 ${monthShort}`;
      }

      cycles.push({
        period_key: periodKey,
        year,
        month,
        month_name: monthName,
        month_short: monthShort,
        label: `${year} · ${mm} ${monthName} (16 ${prevMonthShort} ${prevYear} – 15 ${monthShort} ${year})`,
        short_label: `${monthShort} ${year}`,
        salary_code: `Salary_${month}`,
        start_date: startDate,
        end_date: endDate,
        badge,
        log_count: logCount,
        override_count: overrideCount,
        paid_count: paidCount,
        active_employee_count: activeEmpCount,
        payment_status: paymentStatus,
        is_completed: isCompleted,
        is_current_running: isCurrentRunning,
        is_future: isFuture,
        is_selectable: isSelectable,
        is_editable: isEditable,
      });
    }
  }

  // Default is the most recent completed previous period (e.g., 2026-09: 16 Aug - 15 Sep 2026)
  const completedCycles = cycles.filter((c) => c.is_completed);
  const latestWithLogs = [...completedCycles]
    .reverse()
    .find((c) => c.log_count > 0);
  const defaultCycle =
    latestWithLogs ||
    completedCycles[completedCycles.length - 1] ||
    cycles[0];

  if (defaultCycle) {
    defaultCycle.is_default = true;
  }

  return {
    years,
    cycles,
    defaultPeriodKey: defaultCycle?.period_key || '2026-08-16_to_2026-09-15',
  };
}

export async function getAttendanceCycleReport(params?: {
  periodKey?: string;
}): Promise<AttendanceCycleReport> {
  await ensurePayrollPaymentStatusTable();

  // Inspect work_date counts in fact_attendance to anchor reference date (at least 2026-09-26)
  const [allDatesRaw, allOverridesRaw, allPaidCountsRaw, dateEmpCountsRaw] =
    await Promise.all([
      runQuery<{ work_date: string; cnt: number }>(`
        SELECT CAST(work_date AS VARCHAR) as work_date, COUNT(*) as cnt
        FROM fact_attendance
        GROUP BY work_date
      `),
      runQuery<{ period_key: string; cnt: number }>(`
        SELECT period_key, COUNT(*) as cnt
        FROM payroll_period_adjustments
        GROUP BY period_key
      `),
      runQuery<{ period_key: string; cnt: number }>(`
        SELECT period_key, COUNT(*) as cnt
        FROM payroll_payment_status
        WHERE is_paid = TRUE
        GROUP BY period_key
      `),
      runQuery<{ work_date: string; employee_name: string }>(`
        SELECT CAST(work_date AS VARCHAR) as work_date, employee_name
        FROM fact_attendance
        GROUP BY work_date, employee_name
      `),
    ]);

  let dbMaxDate = '2026-09-26';
  for (const row of allDatesRaw) {
    if (row.work_date && row.work_date > dbMaxDate) {
      dbMaxDate = row.work_date;
    }
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  const referenceDate = dbMaxDate > todayIso ? dbMaxDate : todayIso;

  // Map date counts to 16-15 period keys
  const logCountsByPeriod = new Map<string, number>();
  for (const r of allDatesRaw) {
    const d = r.work_date;
    if (!d || d.length < 10) continue;
    const y = parseInt(d.slice(0, 4), 10);
    const m = parseInt(d.slice(5, 7), 10);
    const day = parseInt(d.slice(8, 10), 10);

    let cycleYear = y;
    let cycleMonth = m;
    if (day <= 15) {
      if (m === 1) {
        cycleYear = y - 1;
        cycleMonth = 12;
      } else {
        cycleMonth = m - 1;
      }
    }
    const endYear = cycleMonth === 12 ? cycleYear + 1 : cycleYear;
    const endMonth = cycleMonth === 12 ? 1 : cycleMonth + 1;
    const pKey = `${cycleYear}-${String(cycleMonth).padStart(2, '0')}-16_to_${endYear}-${String(endMonth).padStart(2, '0')}-15`;
    logCountsByPeriod.set(
      pKey,
      (logCountsByPeriod.get(pKey) || 0) + Number(r.cnt)
    );
  }

  const empNamesByPeriod = new Map<string, Set<string>>();
  for (const r of dateEmpCountsRaw) {
    const d = r.work_date;
    if (!d || d.length < 10) continue;
    const y = parseInt(d.slice(0, 4), 10);
    const m = parseInt(d.slice(5, 7), 10);
    const day = parseInt(d.slice(8, 10), 10);

    let cycleYear = y;
    let cycleMonth = m;
    if (day <= 15) {
      if (m === 1) {
        cycleYear = y - 1;
        cycleMonth = 12;
      } else {
        cycleMonth = m - 1;
      }
    }
    const endYear = cycleMonth === 12 ? cycleYear + 1 : cycleYear;
    const endMonth = cycleMonth === 12 ? 1 : cycleMonth + 1;
    const pKey = `${cycleYear}-${String(cycleMonth).padStart(2, '0')}-16_to_${endYear}-${String(endMonth).padStart(2, '0')}-15`;
    if (!empNamesByPeriod.has(pKey)) {
      empNamesByPeriod.set(pKey, new Set<string>());
    }
    empNamesByPeriod.get(pKey)!.add(r.employee_name);
  }

  const empCountsByPeriod = new Map<string, number>();
  for (const [pKey, set] of empNamesByPeriod.entries()) {
    empCountsByPeriod.set(pKey, set.size);
  }

  const overrideCountsByPeriod = new Map<string, number>();
  for (const o of allOverridesRaw) {
    overrideCountsByPeriod.set(o.period_key, Number(o.cnt));
  }

  const paidCountsByPeriod = new Map<string, number>();
  for (const p of allPaidCountsRaw) {
    paidCountsByPeriod.set(p.period_key, Number(p.cnt));
  }

  const { years, cycles, defaultPeriodKey } = buildChronologicalPayrollCycles(
    referenceDate,
    logCountsByPeriod,
    overrideCountsByPeriod,
    paidCountsByPeriod,
    empCountsByPeriod
  );

  // Enforce only selectable previous periods; fallback to defaultPeriodKey if requested is future/invalid
  let selectedCycle = cycles.find(
    (c) => c.period_key === params?.periodKey && c.is_selectable
  );
  if (!selectedCycle) {
    selectedCycle =
      cycles.find((c) => c.period_key === defaultPeriodKey) || cycles[0];
  }

  const startDate = selectedCycle.start_date;
  const endDate = selectedCycle.end_date;
  const periodKey = selectedCycle.period_key;
  const cycleLabel = selectedCycle.label;
  const salaryCode = selectedCycle.salary_code;

  const [employeesRaw, logsRaw, adjustmentsRaw, paymentStatusesRaw] =
    await Promise.all([
      runQuery<{
        employee_name: string;
        full_name: string;
        role: string;
        outlet: string;
        join_date_label: string;
        shift_start_time: string;
        basic_salary: number;
        daily_rate: number;
        half_day_rate?: number;
        has_half_day?: boolean;
        late_penalty_rate: number;
        no_late_bonus: number;
        is_active: boolean;
      }>(`
        SELECT
          employee_name, full_name, role, outlet, join_date_label,
          shift_start_time, basic_salary, daily_rate, late_penalty_rate,
          no_late_bonus, is_active,
          COALESCE(has_half_day, FALSE) AS has_half_day,
          COALESCE(half_day_rate, 0) AS half_day_rate
        FROM dim_employees
        ORDER BY is_active DESC, employee_name ASC
      `),
      runQuery<{
        attendance_id: string;
        work_date: string;
        employee_name: string;
        outlet: string;
        clock_in: string;
        clock_out: string;
        raw_duration: string;
        duration_seconds: number;
        effective_hours: number;
        anomaly_type: AttendanceAnomalyType;
        status: string;
        notes: string;
        source_file: string;
      }>(`
        SELECT
          attendance_id,
          CAST(work_date AS VARCHAR) as work_date,
          employee_name,
          outlet,
          clock_in,
          clock_out,
          raw_duration,
          duration_seconds,
          effective_hours,
          anomaly_type,
          status,
          notes,
          source_file
        FROM fact_attendance
        WHERE work_date >= DATE '${sqlEsc(startDate)}'
          AND work_date <= DATE '${sqlEsc(endDate)}'
        ORDER BY work_date DESC, clock_in DESC
      `),
      runQuery<{
        period_key: string;
        employee_name: string;
        shift_start_override: string | null;
        basic_salary_override: number | null;
        daily_rate_override: number | null;
        half_day_rate_override: number | null;
        late_penalty_override: number | null;
        no_late_bonus_override: number | null;
        daily_count_override: number | null;
        half_day_count_override: number | null;
        late_count_override: number | null;
        bonus_qty_override: number | null;
        bonus_override: number | null;
        custom_desc: string;
        custom_qty: number;
        custom_unit_value: number;
        kasbon_qty: number;
        kasbon_unit_value: number;
        notes: string;
      }>(`
        SELECT
          period_key,
          employee_name,
          shift_start_override,
          basic_salary_override,
          daily_rate_override,
          half_day_rate_override,
          late_penalty_override,
          no_late_bonus_override,
          daily_count_override,
          half_day_count_override,
          late_count_override,
          bonus_qty_override,
          bonus_override,
          custom_desc,
          custom_qty,
          custom_unit_value,
          kasbon_qty,
          kasbon_unit_value,
          notes
        FROM payroll_period_adjustments
        WHERE period_key = '${sqlEsc(periodKey)}'
      `),
      runQuery<{
        period_key: string;
        employee_name: string;
        is_paid: boolean;
        paid_at: string | null;
        payment_note: string | null;
      }>(`
        SELECT
          period_key,
          employee_name,
          is_paid,
          paid_at,
          payment_note
        FROM payroll_payment_status
        WHERE period_key = '${sqlEsc(periodKey)}'
      `),
    ]);

  const empMap = new Map<string, EmployeeMaster>();
  for (const e of employeesRaw) {
    const isBudi = e.employee_name === 'Budi';
    empMap.set(e.employee_name, {
      ...e,
      basic_salary: Number(e.basic_salary),
      daily_rate: Number(e.daily_rate),
      has_half_day: isBudi ? true : Boolean(e.has_half_day),
      half_day_rate: isBudi
        ? (Number(e.half_day_rate) > 0 ? Number(e.half_day_rate) : Math.round(Number(e.daily_rate) / 2))
        : Number(e.half_day_rate || 0),
      late_penalty_rate: Number(e.late_penalty_rate),
      no_late_bonus: Number(e.no_late_bonus),
      is_active: Boolean(e.is_active),
    });
  }

  const adjMap = new Map<string, PayrollAdjustment>();
  for (const a of adjustmentsRaw) {
    adjMap.set(a.employee_name, {
      period_key: a.period_key,
      employee_name: a.employee_name,
      shift_start_override: a.shift_start_override || null,
      basic_salary_override:
        a.basic_salary_override !== null &&
        a.basic_salary_override !== undefined
          ? Number(a.basic_salary_override)
          : null,
      daily_rate_override:
        a.daily_rate_override !== null && a.daily_rate_override !== undefined
          ? Number(a.daily_rate_override)
          : null,
      half_day_rate_override:
        a.half_day_rate_override !== null &&
        a.half_day_rate_override !== undefined
          ? Number(a.half_day_rate_override)
          : null,
      late_penalty_override:
        a.late_penalty_override !== null &&
        a.late_penalty_override !== undefined
          ? Number(a.late_penalty_override)
          : null,
      no_late_bonus_override:
        a.no_late_bonus_override !== null &&
        a.no_late_bonus_override !== undefined
          ? Number(a.no_late_bonus_override)
          : null,
      daily_count_override:
        a.daily_count_override !== null && a.daily_count_override !== undefined
          ? Number(a.daily_count_override)
          : null,
      half_day_count_override:
        a.half_day_count_override !== null &&
        a.half_day_count_override !== undefined
          ? Number(a.half_day_count_override)
          : null,
      late_count_override:
        a.late_count_override !== null && a.late_count_override !== undefined
          ? Number(a.late_count_override)
          : null,
      bonus_qty_override:
        a.bonus_qty_override !== null && a.bonus_qty_override !== undefined
          ? Number(a.bonus_qty_override)
          : null,
      bonus_override:
        a.bonus_override !== null && a.bonus_override !== undefined
          ? Number(a.bonus_override)
          : null,
      custom_desc: a.custom_desc || '',
      custom_qty: Number(a.custom_qty || 0),
      custom_unit_value: Number(a.custom_unit_value || 0),
      kasbon_qty: Number(a.kasbon_qty || 0),
      kasbon_unit_value: Number(a.kasbon_unit_value || 0),
      notes: a.notes || '',
    });
  }

  const paymentMap = new Map<
    string,
    { is_paid: boolean; paid_at: string | null; payment_note: string }
  >();
  for (const ps of paymentStatusesRaw) {
    paymentMap.set(ps.employee_name, {
      is_paid: Boolean(ps.is_paid),
      paid_at: ps.paid_at || null,
      payment_note: ps.payment_note || '',
    });
  }

  const enrichedLogs: AttendanceRecord[] = logsRaw.map((l) => {
    const emp = empMap.get(l.employee_name);
    const adj = adjMap.get(l.employee_name);
    const cutoff =
      adj?.shift_start_override || emp?.shift_start_time || '07:30';
    const inMins = timeToMinutes(l.clock_in);
    const cutoffMins = timeToMinutes(cutoff) ?? 450;

    const isClosingTap = l.anomaly_type === 'closing_tap';
    const diffMins = inMins !== null ? inMins - cutoffMins : 0;
    const isLate = !isClosingTap && inMins !== null && diffMins > 0;
    const lateMinutes = isLate ? diffMins : 0;
    const earlyMinutes =
      !isClosingTap && inMins !== null && diffMins < 0 ? Math.abs(diffMins) : 0;

    return {
      ...l,
      duration_seconds: Number(l.duration_seconds || 0),
      effective_hours: Number(l.effective_hours || 0),
      shift_start_time: cutoff,
      is_late: isLate,
      late_minutes: lateMinutes,
      early_minutes: earlyMinutes,
    };
  });

  const payslips: EmployeePayslipSummary[] = [];

  for (const emp of empMap.values()) {
    const empLogs = enrichedLogs.filter(
      (l) => l.employee_name === emp.employee_name
    );
    const adj = adjMap.get(emp.employee_name);
    const payRec = paymentMap.get(emp.employee_name);

    // Karyawan yang tidak ada absen di periode bulan tersebut tidak usah dimunculkan
    if (empLogs.length === 0) {
      continue;
    }

    const hasHalfDay = Boolean(
      emp.has_half_day ||
      emp.employee_name === 'Budi' ||
      (adj?.half_day_count_override !== null && adj?.half_day_count_override !== undefined)
    );

    const effectiveShiftStart =
      adj?.shift_start_override || emp.shift_start_time;
    const effectiveBasicSalary =
      adj?.basic_salary_override !== null &&
      adj?.basic_salary_override !== undefined
        ? adj.basic_salary_override
        : emp.basic_salary;
    const effectiveDailyRate =
      adj?.daily_rate_override !== null &&
      adj?.daily_rate_override !== undefined
        ? adj.daily_rate_override
        : emp.daily_rate;
    const effectiveHalfDayRate =
      adj?.half_day_rate_override !== null &&
      adj?.half_day_rate_override !== undefined
        ? adj.half_day_rate_override
        : emp.half_day_rate && emp.half_day_rate > 0
          ? emp.half_day_rate
          : Math.round(effectiveDailyRate / 2);
    const effectiveLatePenaltyRate =
      adj?.late_penalty_override !== null &&
      adj?.late_penalty_override !== undefined
        ? adj.late_penalty_override
        : emp.late_penalty_rate;
    const effectiveNoLateBonus =
      adj?.no_late_bonus_override !== null &&
      adj?.no_late_bonus_override !== undefined
        ? adj.no_late_bonus_override
        : emp.no_late_bonus;

    const rawLogsCount = empLogs.length;
    const closingTapsCount = empLogs.filter(
      (l) => l.anomaly_type === 'closing_tap'
    ).length;
    const overnightRolloversCount = empLogs.filter(
      (l) => l.anomaly_type === 'overnight_rollover'
    ).length;
    const openShiftsCount = empLogs.filter(
      (l) => l.anomaly_type === 'missing_clock_out'
    ).length;
    const shortShiftsCount = empLogs.filter(
      (l) => l.anomaly_type === 'short_shift'
    ).length;
    const fullShiftsCount = Math.max(
      0,
      rawLogsCount - closingTapsCount - shortShiftsCount - openShiftsCount
    );

    const lateLogs = empLogs.filter((l) => l.is_late);
    const anomalyLogs = empLogs.filter((l) => l.anomaly_type !== 'none');

    const computedHalfDayCount = hasHalfDay ? shortShiftsCount : 0;
    const computedDailyCount = hasHalfDay
      ? Math.max(0, rawLogsCount - computedHalfDayCount)
      : rawLogsCount;
    const computedLateCount = lateLogs.length;
    const onTimeCount = Math.max(
      0,
      rawLogsCount - computedLateCount - closingTapsCount
    );
    const punctualityRatePct =
      rawLogsCount > 0
        ? Number(
            (((rawLogsCount - computedLateCount) / rawLogsCount) * 100).toFixed(
              1
            )
          )
        : 100;

    const totalEffectiveHours = Number(
      empLogs.reduce((acc, r) => acc + r.effective_hours, 0).toFixed(1)
    );
    const avgEffectiveHours =
      rawLogsCount > 0
        ? Number((totalEffectiveHours / rawLogsCount).toFixed(1))
        : 0;
    const totalLateMinutes = lateLogs.reduce(
      (acc, r) => acc + r.late_minutes,
      0
    );

    // Payslip computation with per-period overrides
    const basicIsOverridden =
      adj?.basic_salary_override !== null &&
      adj?.basic_salary_override !== undefined;
    const basicQty = effectiveBasicSalary > 0 ? 1 : 0;
    const basicUnit = effectiveBasicSalary;
    const basicTotal = basicQty * basicUnit;

    const dailyIsOverridden =
      adj?.daily_count_override !== null &&
      adj?.daily_count_override !== undefined;
    const dailyRateIsOverridden =
      adj?.daily_rate_override !== null &&
      adj?.daily_rate_override !== undefined;
    const dailyQty = dailyIsOverridden
      ? adj!.daily_count_override!
      : computedDailyCount;
    const dailyUnit = effectiveDailyRate;
    const dailyTotal = dailyQty * dailyUnit;

    const halfDayIsOverridden =
      adj?.half_day_count_override !== null &&
      adj?.half_day_count_override !== undefined;
    const halfDayRateIsOverridden =
      adj?.half_day_rate_override !== null &&
      adj?.half_day_rate_override !== undefined;
    const halfDayQty = halfDayIsOverridden
      ? adj!.half_day_count_override!
      : computedHalfDayCount;
    const halfDayUnit = effectiveHalfDayRate;
    const halfDayTotal = halfDayQty * halfDayUnit;

    const lateIsOverridden =
      adj?.late_count_override !== null &&
      adj?.late_count_override !== undefined;
    const lateRateIsOverridden =
      adj?.late_penalty_override !== null &&
      adj?.late_penalty_override !== undefined;
    const lateQty = lateIsOverridden
      ? adj!.late_count_override!
      : computedLateCount;
    const lateUnit = effectiveLatePenaltyRate;
    const lateTotal = -(lateQty * lateUnit);

    const bonusQtyIsOverridden =
      adj?.bonus_qty_override !== null && adj?.bonus_qty_override !== undefined;
    const qualifiesBonus =
      lateQty === 0 && (dailyQty + halfDayQty) >= 10 && effectiveNoLateBonus > 0;
    const bonusQty = bonusQtyIsOverridden
      ? adj!.bonus_qty_override!
      : qualifiesBonus
        ? 1
        : 0;
    const bonusUnit = effectiveNoLateBonus;
    const bonusTotal =
      adj?.bonus_override !== null && adj?.bonus_override !== undefined
        ? adj.bonus_override
        : bonusQty * bonusUnit;

    const customDesc = adj?.custom_desc || '';
    const customQty = adj?.custom_qty || 0;
    const customUnit = adj?.custom_unit_value || 0;
    const customTotal = customQty * customUnit;

    const grandTotal =
      basicTotal + dailyTotal + halfDayTotal + lateTotal + bonusTotal + customTotal;

    const kasbonQty = adj?.kasbon_qty || 0;
    const kasbonUnit = adj?.kasbon_unit_value || 0;
    const kasbonTotal = -(kasbonQty * kasbonUnit);

    const netTakeHomePay = grandTotal + kasbonTotal;

    payslips.push({
      employee: emp,
      period_key: periodKey,
      year: selectedCycle.year,
      month: selectedCycle.month,
      start_date: startDate,
      end_date: endDate,
      has_period_override: Boolean(adj),
      effective_shift_start: effectiveShiftStart,
      effective_basic_salary: effectiveBasicSalary,
      effective_daily_rate: effectiveDailyRate,
      effective_half_day_rate: effectiveHalfDayRate,
      has_half_day: hasHalfDay,
      effective_late_penalty_rate: effectiveLatePenaltyRate,
      effective_no_late_bonus: effectiveNoLateBonus,
      raw_logs_count: rawLogsCount,
      full_shifts_count: fullShiftsCount,
      short_shifts_count: shortShiftsCount,
      closing_taps_count: closingTapsCount,
      overnight_rollovers_count: overnightRolloversCount,
      open_shifts_count: openShiftsCount,
      computed_daily_count: computedDailyCount,
      computed_half_day_count: computedHalfDayCount,
      computed_late_count: computedLateCount,
      on_time_count: onTimeCount,
      punctuality_rate_pct: punctualityRatePct,
      total_effective_hours: totalEffectiveHours,
      avg_effective_hours: avgEffectiveHours,
      total_late_minutes: totalLateMinutes,
      basic_qty: basicQty,
      basic_unit: basicUnit,
      basic_total: basicTotal,
      basic_is_overridden: basicIsOverridden,
      daily_qty: dailyQty,
      daily_is_overridden: dailyIsOverridden,
      daily_unit: dailyUnit,
      daily_rate_is_overridden: dailyRateIsOverridden,
      daily_total: dailyTotal,
      half_day_qty: halfDayQty,
      half_day_is_overridden: halfDayIsOverridden,
      half_day_unit: halfDayUnit,
      half_day_rate_is_overridden: halfDayRateIsOverridden,
      half_day_total: halfDayTotal,
      late_qty: lateQty,
      late_is_overridden: lateIsOverridden,
      late_unit: lateUnit,
      late_rate_is_overridden: lateRateIsOverridden,
      late_total: lateTotal,
      bonus_tidak_telat_qty: bonusQty,
      bonus_qty_is_overridden: bonusQtyIsOverridden,
      bonus_tidak_telat_unit: bonusUnit,
      bonus_tidak_telat_total: bonusTotal,
      custom_desc: customDesc,
      custom_qty: customQty,
      custom_unit: customUnit,
      custom_total: customTotal,
      grand_total: grandTotal,
      kasbon_qty: kasbonQty,
      kasbon_unit: kasbonUnit,
      kasbon_total: kasbonTotal,
      net_take_home_pay: netTakeHomePay,
      notes: adj?.notes || '',
      is_paid: Boolean(payRec?.is_paid),
      paid_at: payRec?.paid_at || null,
      payment_note: payRec?.payment_note || '',
      late_logs: lateLogs,
      anomaly_logs: anomalyLogs,
      all_logs: empLogs,
    });
  }

  payslips.sort((a, b) => {
    if (a.employee.employee_name === 'Aji') return -1;
    if (b.employee.employee_name === 'Aji') return 1;
    return b.daily_qty - a.daily_qty;
  });

  const activePayslips = payslips.filter(
    (p) => p.raw_logs_count > 0 || p.has_period_override
  );
  const totalAttendanceLogs = enrichedLogs.length;
  const totalWorkDaysPaid = payslips.reduce((s, p) => s + p.daily_qty, 0);
  const totalHalfDaysPaid = payslips.reduce((s, p) => s + p.half_day_qty, 0);
  const totalLateIncidents = payslips.reduce((s, p) => s + p.late_qty, 0);
  const overallPunctualityPct =
    totalAttendanceLogs > 0
      ? Number(
          (
            ((totalAttendanceLogs -
              enrichedLogs.filter((l) => l.is_late).length) /
              totalAttendanceLogs) *
            100
          ).toFixed(1)
        )
      : 100;

  const zeroLateAchievers = activePayslips.filter(
    (p) => p.bonus_tidak_telat_qty > 0
  ).length;
  const totalClosingTaps = enrichedLogs.filter(
    (l) => l.anomaly_type === 'closing_tap'
  ).length;
  const totalOvernightRollovers = enrichedLogs.filter(
    (l) => l.anomaly_type === 'overnight_rollover'
  ).length;
  const avgDailyShiftHours =
    totalAttendanceLogs > 0
      ? Number(
          (
            enrichedLogs.reduce((s, l) => s + l.effective_hours, 0) /
            totalAttendanceLogs
          ).toFixed(1)
        )
      : 0;

  const totalGrossPayroll = payslips.reduce((s, p) => s + p.grand_total, 0);
  const totalLatePenalties = payslips.reduce(
    (s, p) => s + Math.abs(p.late_total),
    0
  );
  const totalBonusesPaid = payslips.reduce(
    (s, p) => s + p.bonus_tidak_telat_total,
    0
  );
  const totalKasbonDeducted = payslips.reduce(
    (s, p) => s + Math.abs(p.kasbon_total),
    0
  );
  const totalNetTakeHome = payslips.reduce(
    (s, p) => s + p.net_take_home_pay,
    0
  );

  const paidEmployeesCount = payslips.filter((p) => p.is_paid).length;
  const unpaidEmployeesCount = payslips.filter((p) => !p.is_paid).length;
  const totalPaidNetAmount = payslips
    .filter((p) => p.is_paid)
    .reduce((s, p) => s + p.net_take_home_pay, 0);
  const totalUnpaidNetAmount = payslips
    .filter((p) => !p.is_paid)
    .reduce((s, p) => s + p.net_take_home_pay, 0);
  const cyclePaymentStatus: 'paid' | 'partial' | 'unpaid' =
    payslips.length > 0 && paidEmployeesCount === payslips.length
      ? 'paid'
      : paidEmployeesCount > 0
        ? 'partial'
        : 'unpaid';

  // Keep selectedCycle in sync with exact payslips count
  selectedCycle.paid_count = paidEmployeesCount;
  selectedCycle.active_employee_count = payslips.length;
  selectedCycle.payment_status = cyclePaymentStatus;

  const formatIsoDate = (dStr: string): string => {
    try {
      const [y, m, d] = dStr.split('-');
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const mIdx = parseInt(m, 10) - 1;
      return `${parseInt(d, 10)} ${monthNames[mIdx] || m} ${y}`;
    } catch {
      return dStr;
    }
  };

  return {
    period_key: periodKey,
    year: selectedCycle.year,
    month: selectedCycle.month,
    cycle_label: cycleLabel,
    salary_code: salaryCode,
    start_date: startDate,
    end_date: endDate,
    latest_attendance_date: dbMaxDate,
    latest_attendance_date_formatted: formatIsoDate(dbMaxDate),
    is_current_running: selectedCycle.is_current_running,
    is_editable: selectedCycle.is_editable,
    available_years: years,
    available_cycles: cycles,
    overall: {
      active_employees: activePayslips.length,
      total_attendance_logs: totalAttendanceLogs,
      total_work_days_paid: totalWorkDaysPaid,
      total_half_days_paid: totalHalfDaysPaid,
      total_late_incidents: totalLateIncidents,
      overall_punctuality_pct: overallPunctualityPct,
      zero_late_achievers: zeroLateAchievers,
      total_closing_taps: totalClosingTaps,
      total_overnight_rollovers: totalOvernightRollovers,
      avg_daily_shift_hours: avgDailyShiftHours,
      total_gross_payroll: totalGrossPayroll,
      total_late_penalties: totalLatePenalties,
      total_bonuses_paid: totalBonusesPaid,
      total_kasbon_deducted: totalKasbonDeducted,
      total_net_take_home: totalNetTakeHome,
      paid_employees_count: paidEmployeesCount,
      unpaid_employees_count: unpaidEmployeesCount,
      total_paid_net_amount: totalPaidNetAmount,
      total_unpaid_net_amount: totalUnpaidNetAmount,
      cycle_payment_status: cyclePaymentStatus,
    },
    payslips,
    recent_logs: enrichedLogs,
  };
}
