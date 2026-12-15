import fs from 'fs';
import path from 'path';
import type { DuckDBConnection, DuckDBInstance } from '../duckdb';
import { getDuckDB, getRawReportsReadDirs } from '../duckdb';
import { MASTER_EMPLOYEES } from './seed';
import { parseMajooAttendanceCsv } from './parser';

export function sqlEsc(val: string): string {
  return (val || '').replace(/'/g, "''");
}


export async function initializeAttendanceSchemaAndSeed(
  db?: DuckDBInstance
): Promise<void> {
  const instance = db || (await getDuckDB());
  const conn = await instance.connect();
  try {
    await conn.run(`
      CREATE TABLE IF NOT EXISTS dim_employees (
        employee_name VARCHAR PRIMARY KEY,
        full_name VARCHAR NOT NULL,
        role VARCHAR NOT NULL,
        outlet VARCHAR NOT NULL,
        join_date_label VARCHAR NOT NULL,
        shift_start_time VARCHAR NOT NULL,
        basic_salary DOUBLE NOT NULL,
        daily_rate DOUBLE NOT NULL,
        late_penalty_rate DOUBLE NOT NULL,
        no_late_bonus DOUBLE NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        has_half_day BOOLEAN DEFAULT FALSE,
        half_day_rate DOUBLE DEFAULT 0,
        updated_at TIMESTAMP
      );
    `);

    await conn.run(`
      CREATE TABLE IF NOT EXISTS fact_attendance (
        attendance_id VARCHAR PRIMARY KEY,
        work_date DATE NOT NULL,
        employee_name VARCHAR NOT NULL,
        outlet VARCHAR NOT NULL,
        clock_in VARCHAR,
        clock_out VARCHAR,
        raw_duration VARCHAR,
        duration_seconds INTEGER,
        effective_hours DOUBLE,
        anomaly_type VARCHAR,
        status VARCHAR,
        notes VARCHAR,
        source_file VARCHAR,
        updated_at TIMESTAMP
      );
    `);

    const colCheck = await conn.run(`
      SELECT count(*) FROM information_schema.columns
      WHERE table_name = 'payroll_period_adjustments'
        AND column_name = 'half_day_count_override';
    `);
    const colCheckRows = await colCheck.getRows();
    const hasNewCols = Number(colCheckRows[0]?.[0] ?? 0) > 0;
    if (!hasNewCols) {
      try {
        await conn.run(`ALTER TABLE payroll_period_adjustments ADD COLUMN half_day_count_override INTEGER;`);
      } catch {
        // ignore
      }
      try {
        await conn.run(`ALTER TABLE payroll_period_adjustments ADD COLUMN half_day_rate_override DOUBLE;`);
      } catch {
        // ignore
      }
    }

    await conn.run(`
      CREATE TABLE IF NOT EXISTS payroll_period_adjustments (
        period_key VARCHAR NOT NULL,
        employee_name VARCHAR NOT NULL,
        shift_start_override VARCHAR,
        basic_salary_override DOUBLE,
        daily_rate_override DOUBLE,
        half_day_rate_override DOUBLE,
        late_penalty_override DOUBLE,
        no_late_bonus_override DOUBLE,
        daily_count_override INTEGER,
        half_day_count_override INTEGER,
        late_count_override INTEGER,
        bonus_qty_override INTEGER,
        bonus_override DOUBLE,
        custom_desc VARCHAR DEFAULT '',
        custom_qty INTEGER DEFAULT 0,
        custom_unit_value DOUBLE DEFAULT 0,
        kasbon_qty INTEGER DEFAULT 0,
        kasbon_unit_value DOUBLE DEFAULT 0,
        notes VARCHAR DEFAULT '',
        updated_at TIMESTAMP,
        PRIMARY KEY (period_key, employee_name)
      );
    `);

    await conn.run(`
      CREATE TABLE IF NOT EXISTS payroll_payment_status (
        period_key VARCHAR NOT NULL,
        employee_name VARCHAR NOT NULL,
        is_paid BOOLEAN DEFAULT FALSE,
        paid_at VARCHAR,
        payment_note VARCHAR DEFAULT '',
        updated_at TIMESTAMP,
        PRIMARY KEY (period_key, employee_name)
      );
    `);

    const empValues = MASTER_EMPLOYEES.map(
      (e) => `(
        '${sqlEsc(e.employee_name)}',
        '${sqlEsc(e.full_name)}',
        '${sqlEsc(e.role)}',
        '${sqlEsc(e.outlet)}',
        '${sqlEsc(e.join_date_label)}',
        '${sqlEsc(e.shift_start_time)}',
        ${e.basic_salary},
        ${e.daily_rate},
        ${e.late_penalty_rate},
        ${e.no_late_bonus},
        ${e.is_active ? 'TRUE' : 'FALSE'},
        ${e.has_half_day ? 'TRUE' : 'FALSE'},
        ${e.half_day_rate || 0}
      )`
    ).join(',\n');

    await conn.run(`
      INSERT INTO dim_employees (
        employee_name, full_name, role, outlet, join_date_label,
        shift_start_time, basic_salary, daily_rate, late_penalty_rate,
        no_late_bonus, is_active, has_half_day, half_day_rate
      )
      VALUES ${empValues}
      ON CONFLICT (employee_name) DO UPDATE SET
        has_half_day = EXCLUDED.has_half_day,
        half_day_rate = EXCLUDED.half_day_rate;
    `);

    // Seed default Salary_8 adjustment for Aji (2026-08-16_to_2026-09-15) matching reference payslip
    await conn.run(`
      INSERT INTO payroll_period_adjustments (
        period_key, employee_name, daily_count_override, late_count_override,
        bonus_override, custom_desc, custom_qty, custom_unit_value,
        kasbon_qty, kasbon_unit_value, notes
      )
      VALUES (
        '2026-08-16_to_2026-09-15', 'Aji', 27, NULL,
        NULL, '', 0, 0,
        1, 900000, 'Salary_8 reference payslip (27 full days + Rp 900,000 Kasbon)'
      )
      ON CONFLICT (period_key, employee_name) DO NOTHING;
    `);

    const countRes = await conn.run(`SELECT count(*) FROM fact_attendance`);
    const countRows = await countRes.getRows();
    const existingCount = Number(countRows[0]?.[0] ?? 0);

    if (existingCount === 0) {
      for (const rawDir of getRawReportsReadDirs()) {
        const files = fs
          .readdirSync(rawDir)
          .filter((f) => f.startsWith('majoo_attendance_') && f.endsWith('.csv'));
        for (const f of files) {
          const fullPath = path.join(rawDir, f);
          const content = fs.readFileSync(fullPath, 'utf-8');
          await upsertAttendanceCsvToConn(conn, content, f);
        }
      }
      await conn.run(`CHECKPOINT;`);
    }
  } catch (err) {
    console.warn('[Database Attendance Seed Notice]', err);
  } finally {
    try {
      conn.closeSync?.();
    } catch {
      // ignore
    }
  }
}

export async function upsertAttendanceCsvToConn(
  conn: DuckDBConnection,
  content: string,
  sourceFileName: string
): Promise<{
  totalParsed: number;
  newInserted: number;
  updatedCount: number;
  minDate: string | null;
  maxDate: string | null;
}> {
  const { records, minDate, maxDate } = parseMajooAttendanceCsv(
    content,
    sourceFileName
  );
  if (records.length === 0) {
    return {
      totalParsed: 0,
      newInserted: 0,
      updatedCount: 0,
      minDate: null,
      maxDate: null,
    };
  }

  const uniqueNames = Array.from(new Set(records.map((r) => r.employee_name)));
  for (const name of uniqueNames) {
    await conn.run(`
      INSERT INTO dim_employees (
        employee_name, full_name, role, outlet, join_date_label,
        shift_start_time, basic_salary, daily_rate, late_penalty_rate,
        no_late_bonus, is_active
      )
      VALUES (
        '${sqlEsc(name)}', '${sqlEsc(name)}', 'Staff', 'Tyfel Coffee',
        'Join 2025', '07:30', 800000, 85000, 20000, 85000, TRUE
      )
      ON CONFLICT (employee_name) DO NOTHING;
    `);
  }

  let updatedCount = 0;
  for (let i = 0; i < records.length; i += 100) {
    const idChunk = records
      .slice(i, i + 100)
      .map((r) => `'${sqlEsc(r.attendance_id)}'`)
      .join(',');
    const existingRes = await conn.run(`
      SELECT count(*) FROM fact_attendance WHERE attendance_id IN (${idChunk})
    `);
    const existingRows = await existingRes.getRows();
    updatedCount += Number(existingRows[0]?.[0] ?? 0);
  }
  const newInserted = Math.max(0, records.length - updatedCount);

  const BATCH_SIZE = 25;
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const chunk = records.slice(i, i + BATCH_SIZE);
    const valuesSql = chunk
      .map(
        (r) => `(
          '${sqlEsc(r.attendance_id)}',
          DATE '${sqlEsc(r.work_date)}',
          '${sqlEsc(r.employee_name)}',
          '${sqlEsc(r.outlet)}',
          '${sqlEsc(r.clock_in)}',
          '${sqlEsc(r.clock_out)}',
          '${sqlEsc(r.raw_duration)}',
          ${r.duration_seconds},
          ${r.effective_hours},
          '${sqlEsc(r.anomaly_type)}',
          '${sqlEsc(r.status)}',
          '${sqlEsc(r.notes)}',
          '${sqlEsc(r.source_file)}'
        )`
      )
      .join(',\n');

    await conn.run(`
      INSERT INTO fact_attendance (
        attendance_id, work_date, employee_name, outlet, clock_in, clock_out,
        raw_duration, duration_seconds, effective_hours, anomaly_type,
        status, notes, source_file
      )
      VALUES ${valuesSql}
      ON CONFLICT (attendance_id) DO UPDATE SET
        clock_in = EXCLUDED.clock_in,
        clock_out = EXCLUDED.clock_out,
        raw_duration = EXCLUDED.raw_duration,
        duration_seconds = EXCLUDED.duration_seconds,
        effective_hours = EXCLUDED.effective_hours,
        anomaly_type = EXCLUDED.anomaly_type,
        status = EXCLUDED.status,
        notes = EXCLUDED.notes,
        source_file = EXCLUDED.source_file;
    `);
  }

  return {
    totalParsed: records.length,
    newInserted,
    updatedCount,
    minDate,
    maxDate,
  };
}

export function timeToMinutes(hhmm: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [h, m] = hhmm.trim().split(':').map(Number);
  return h * 60 + m;
}

export function formatNowWib(): string {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

const globalForAttendance = globalThis as unknown as {
  __fnbPayrollPaymentStatusTableEnsured?: boolean;
};

export async function ensurePayrollPaymentStatusTable(): Promise<void> {
  if (globalForAttendance.__fnbPayrollPaymentStatusTableEnsured) return;
  const db = await getDuckDB();
  const conn = await db.connect();
  try {
    await conn.run(`
      CREATE TABLE IF NOT EXISTS payroll_payment_status (
        period_key VARCHAR NOT NULL,
        employee_name VARCHAR NOT NULL,
        is_paid BOOLEAN DEFAULT FALSE,
        paid_at VARCHAR,
        payment_note VARCHAR DEFAULT '',
        updated_at TIMESTAMP,
        PRIMARY KEY (period_key, employee_name)
      );
    `);
    try {
      await conn.run(`ALTER TABLE dim_employees ADD COLUMN has_half_day BOOLEAN DEFAULT FALSE;`);
    } catch {
      // ignore
    }
    try {
      await conn.run(`ALTER TABLE dim_employees ADD COLUMN half_day_rate DOUBLE DEFAULT 0;`);
    } catch {
      // ignore
    }
    try {
      await conn.run(`ALTER TABLE payroll_period_adjustments ADD COLUMN half_day_count_override INTEGER;`);
    } catch {
      // ignore
    }
    try {
      await conn.run(`ALTER TABLE payroll_period_adjustments ADD COLUMN half_day_rate_override DOUBLE;`);
    } catch {
      // ignore
    }
    try {
      await conn.run(`
        UPDATE dim_employees
        SET has_half_day = TRUE, half_day_rate = 42500
        WHERE employee_name = 'Budi' AND (has_half_day IS NULL OR has_half_day = FALSE OR half_day_rate IS NULL OR half_day_rate = 0);
      `);
    } catch {
      // ignore
    }
    globalForAttendance.__fnbPayrollPaymentStatusTableEnsured = true;
  } finally {
    try {
      conn.closeSync?.();
    } catch {
      // ignore
    }
  }
}

