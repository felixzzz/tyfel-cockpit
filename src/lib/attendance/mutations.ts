import { getDbClient, runQuery } from '@/db/pg-client';
import {
  ensurePayrollPaymentStatusTable,
  formatNowWib,
  sqlEsc,
} from './schema';

export async function updatePayrollPaymentStatus(payload: {
  period_key: string;
  employee_name?: string;
  employee_names?: string[];
  is_paid: boolean;
  payment_note?: string;
}): Promise<void> {
  await ensurePayrollPaymentStatusTable();

  const targets =
    Array.isArray(payload.employee_names) && payload.employee_names.length > 0
      ? payload.employee_names
      : payload.employee_name
        ? [payload.employee_name]
        : [];

  if (targets.length === 0) {
    throw new Error('employee_name or employee_names is required');
  }

  const paidAtVal = payload.is_paid ? `'${sqlEsc(formatNowWib())}'` : 'NULL';
  const noteVal = `'${sqlEsc(payload.payment_note || '')}'`;

  const db = await getDbClient();
  const conn = await db.connect();
  try {
    const valuesSql = targets
      .map(
        (empName) => `(
          '${sqlEsc(payload.period_key)}',
          '${sqlEsc(empName)}',
          ${payload.is_paid ? 'TRUE' : 'FALSE'},
          ${paidAtVal},
          ${noteVal}
        )`
      )
      .join(',\n');

    await conn.run(`
      INSERT INTO payroll_payment_status (
        period_key,
        employee_name,
        is_paid,
        paid_at,
        payment_note
      )
      VALUES ${valuesSql}
      ON CONFLICT (period_key, employee_name) DO UPDATE SET
        is_paid = EXCLUDED.is_paid,
        paid_at = EXCLUDED.paid_at,
        payment_note = EXCLUDED.payment_note;
    `);
    await conn.run(`CHECKPOINT;`);
  } finally {
    try {
      conn.closeSync?.();
    } catch {
      // ignore
    }
  }
}

export async function updateEmployeeAndPayrollAdjustment(payload: {
  employee_name: string;
  period_key: string;
  reset_period?: boolean;
  update_master_defaults?: boolean;
  full_name?: string;
  role?: string;
  join_date_label?: string;
  shift_start_override?: string | null;
  basic_salary_override?: number | null;
  daily_rate_override?: number | null;
  half_day_rate_override?: number | null;
  late_penalty_override?: number | null;
  no_late_bonus_override?: number | null;
  daily_count_override?: number | null;
  half_day_count_override?: number | null;
  late_count_override?: number | null;
  bonus_qty_override?: number | null;
  custom_desc?: string;
  custom_qty?: number;
  custom_unit_value?: number;
  kasbon_qty?: number;
  kasbon_unit_value?: number;
  notes?: string;
  is_paid?: boolean;
}): Promise<void> {
  await ensurePayrollPaymentStatusTable();

  const maxDateRows = await runQuery<{ max_d: string | null }>(
    `SELECT CAST(MAX(work_date) AS VARCHAR) as max_d FROM fact_attendance`
  );
  const dbMaxDate = maxDateRows[0]?.max_d || '2026-09-26';
  const todayIso = new Date().toISOString().slice(0, 10);
  const referenceDate = dbMaxDate > todayIso ? dbMaxDate : todayIso;
  const endDatePart = payload.period_key.split('_to_')[1] || '';
  if (endDatePart > referenceDate) {
    throw new Error(
      'In-progress periods are read-only and cannot be edited until the period closes.'
    );
  }

  const db = await getDbClient();
  const conn = await db.connect();
  try {
    if (payload.reset_period) {
      await conn.run(`
        DELETE FROM payroll_period_adjustments
        WHERE period_key = '${sqlEsc(payload.period_key)}'
          AND employee_name = '${sqlEsc(payload.employee_name)}';
      `);
      await conn.run(`CHECKPOINT;`);
      return;
    }

    // Update employee identity metadata (and optionally master rate defaults if requested)
    const sets: string[] = [];
    if (payload.full_name !== undefined)
      sets.push(`full_name = '${sqlEsc(payload.full_name)}'`);
    if (payload.role !== undefined)
      sets.push(`role = '${sqlEsc(payload.role)}'`);
    if (payload.join_date_label !== undefined)
      sets.push(`join_date_label = '${sqlEsc(payload.join_date_label)}'`);

    if (payload.update_master_defaults) {
      if (payload.shift_start_override)
        sets.push(`shift_start_time = '${sqlEsc(payload.shift_start_override)}'`);
      if (
        payload.basic_salary_override !== null &&
        payload.basic_salary_override !== undefined
      )
        sets.push(`basic_salary = ${Number(payload.basic_salary_override)}`);
      if (
        payload.daily_rate_override !== null &&
        payload.daily_rate_override !== undefined
      )
        sets.push(`daily_rate = ${Number(payload.daily_rate_override)}`);
      if (
        payload.half_day_rate_override !== null &&
        payload.half_day_rate_override !== undefined
      )
        sets.push(`half_day_rate = ${Number(payload.half_day_rate_override)}`);
      if (
        payload.late_penalty_override !== null &&
        payload.late_penalty_override !== undefined
      )
        sets.push(
          `late_penalty_rate = ${Number(payload.late_penalty_override)}`
        );
      if (
        payload.no_late_bonus_override !== null &&
        payload.no_late_bonus_override !== undefined
      )
        sets.push(`no_late_bonus = ${Number(payload.no_late_bonus_override)}`);
    }

    if (sets.length > 0) {
      await conn.run(`
        UPDATE dim_employees
        SET ${sets.join(', ')}
        WHERE employee_name = '${sqlEsc(payload.employee_name)}';
      `);
    }

    const toSqlNumOrNull = (val: number | null | undefined) =>
      val === null || val === undefined || Number.isNaN(Number(val))
        ? 'NULL'
        : String(Number(val));
    const toSqlStrOrNull = (val: string | null | undefined) =>
      !val || val.trim() === '' ? 'NULL' : `'${sqlEsc(val.trim())}'`;

    await conn.run(`
      INSERT INTO payroll_period_adjustments (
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
      )
      VALUES (
        '${sqlEsc(payload.period_key)}',
        '${sqlEsc(payload.employee_name)}',
        ${toSqlStrOrNull(payload.shift_start_override)},
        ${toSqlNumOrNull(payload.basic_salary_override)},
        ${toSqlNumOrNull(payload.daily_rate_override)},
        ${toSqlNumOrNull(payload.half_day_rate_override)},
        ${toSqlNumOrNull(payload.late_penalty_override)},
        ${toSqlNumOrNull(payload.no_late_bonus_override)},
        ${toSqlNumOrNull(payload.daily_count_override)},
        ${toSqlNumOrNull(payload.half_day_count_override)},
        ${toSqlNumOrNull(payload.late_count_override)},
        ${toSqlNumOrNull(payload.bonus_qty_override)},
        NULL,
        '${sqlEsc(payload.custom_desc || '')}',
        ${Number(payload.custom_qty || 0)},
        ${Number(payload.custom_unit_value || 0)},
        ${Number(payload.kasbon_qty || 0)},
        ${Number(payload.kasbon_unit_value || 0)},
        '${sqlEsc(payload.notes || '')}'
      )
      ON CONFLICT (period_key, employee_name) DO UPDATE SET
        shift_start_override = EXCLUDED.shift_start_override,
        basic_salary_override = EXCLUDED.basic_salary_override,
        daily_rate_override = EXCLUDED.daily_rate_override,
        half_day_rate_override = EXCLUDED.half_day_rate_override,
        late_penalty_override = EXCLUDED.late_penalty_override,
        no_late_bonus_override = EXCLUDED.no_late_bonus_override,
        daily_count_override = EXCLUDED.daily_count_override,
        half_day_count_override = EXCLUDED.half_day_count_override,
        late_count_override = EXCLUDED.late_count_override,
        bonus_qty_override = EXCLUDED.bonus_qty_override,
        custom_desc = EXCLUDED.custom_desc,
        custom_qty = EXCLUDED.custom_qty,
        custom_unit_value = EXCLUDED.custom_unit_value,
        kasbon_qty = EXCLUDED.kasbon_qty,
        kasbon_unit_value = EXCLUDED.kasbon_unit_value,
        notes = EXCLUDED.notes;
    `);

    if (typeof payload.is_paid === 'boolean') {
      const paidAtVal = payload.is_paid ? `'${sqlEsc(formatNowWib())}'` : 'NULL';
      await conn.run(`
        INSERT INTO payroll_payment_status (
          period_key,
          employee_name,
          is_paid,
          paid_at,
          payment_note
        )
        VALUES (
          '${sqlEsc(payload.period_key)}',
          '${sqlEsc(payload.employee_name)}',
          ${payload.is_paid ? 'TRUE' : 'FALSE'},
          ${paidAtVal},
          ''
        )
        ON CONFLICT (period_key, employee_name) DO UPDATE SET
          is_paid = EXCLUDED.is_paid,
          paid_at = CASE
            WHEN EXCLUDED.is_paid = TRUE AND payroll_payment_status.is_paid = TRUE AND payroll_payment_status.paid_at IS NOT NULL
              THEN payroll_payment_status.paid_at
            ELSE EXCLUDED.paid_at
          END;
      `);
    }

    await conn.run(`CHECKPOINT;`);
  } finally {
    try {
      conn.closeSync?.();
    } catch {
      // ignore
    }
  }
}

