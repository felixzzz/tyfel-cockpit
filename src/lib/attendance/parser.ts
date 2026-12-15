import {
  convertExcelToCsv,
  normalizeDateToIso,
  normalizeTimeToHHMM,
  parseCsvLine,
} from '../excel-parser';
import type { AttendanceAnomalyType } from './types';

export function parseDurationToSeconds(raw: string): number {
  if (!raw || raw.trim() === '-') return 0;
  let total = 0;
  const jamMatch = raw.match(/(\d+)\s*Jam/i);
  const menitMatch = raw.match(/(\d+)\s*Menit/i);
  const detikMatch = raw.match(/(\d+)\s*Detik/i);
  if (jamMatch) total += parseInt(jamMatch[1], 10) * 3600;
  if (menitMatch) total += parseInt(menitMatch[1], 10) * 60;
  if (detikMatch) total += parseInt(detikMatch[1], 10);
  return total;
}

export function classifyAttendanceRow(
  clockIn: string,
  clockOut: string,
  durationSeconds: number
): { anomalyType: AttendanceAnomalyType; effectiveHours: number } {
  if (!clockOut || clockOut === '-') {
    return { anomalyType: 'missing_clock_out', effectiveHours: 0 };
  }
  if (durationSeconds > 0 && durationSeconds < 300) {
    // Closing tap in F&B ops (e.g. 7-second tap at closing): credit full 10-hour shift but flag anomaly
    return { anomalyType: 'closing_tap', effectiveHours: 10.0 };
  }
  if (durationSeconds >= 18 * 3600) {
    // Overnight rollover / forgotten tap out: cap at standard 10-hour shift
    return { anomalyType: 'overnight_rollover', effectiveHours: 10.0 };
  }
  const hours = Number((durationSeconds / 3600).toFixed(2));
  if (hours > 0 && hours < 8.5) {
    return { anomalyType: 'short_shift', effectiveHours: hours };
  }
  return { anomalyType: 'none', effectiveHours: hours };
}

export function parseMajooAttendanceCsv(
  content: string,
  sourceFileName: string
): {
  records: Array<{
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
  }>;
  minDate: string | null;
  maxDate: string | null;
} {
  const lines = content.split(/\r?\n/);
  let headerIdx = -1;
  let delim = ',';

  for (let i = 0; i < Math.min(40, lines.length); i++) {
    const lower = lines[i].toLowerCase();
    if (
      lower.includes('tanggal') &&
      (lower.includes('nama') || lower.includes('jam masuk') || lower.includes('outlet'))
    ) {
      headerIdx = i;
      delim = lines[i].includes(';') ? ';' : lines[i].includes('\t') ? '\t' : ',';
      break;
    }
  }

  const records: Array<{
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
  }> = [];

  if (headerIdx === -1) {
    return { records, minDate: null, maxDate: null };
  }

  // Parse header columns dynamically
  const headerCols = parseCsvLine(lines[headerIdx], delim).map((h) => h.toLowerCase());
  const dateColIdx = headerCols.findIndex((h) => h.includes('tanggal') || h.includes('date'));
  const nameColIdx = headerCols.findIndex(
    (h) => h.includes('nama') || h.includes('karyawan') || h.includes('staff') || h.includes('employee')
  );
  const outletColIdx = headerCols.findIndex((h) => h.includes('outlet') || h.includes('cabang'));
  const inColIdx = headerCols.findIndex(
    (h) => (h.includes('masuk') || h.includes('clock in') || h.includes('in')) && !h.includes('pulang')
  );
  const outColIdx = headerCols.findIndex(
    (h) => h.includes('pulang') || h.includes('clock out') || h.includes('out')
  );
  const durColIdx = headerCols.findIndex(
    (h) => h.includes('total jam') || h.includes('durasi') || h.includes('duration') || h.includes('aktual')
  );
  const statusColIdx = headerCols.findIndex((h) => h.includes('status'));
  const notesColIdx = headerCols.findIndex((h) => h.includes('catatan') || h.includes('note'));

  let minDate: string | null = null;
  let maxDate: string | null = null;
  const empDateCountMap = new Map<string, number>();

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine || rawLine.startsWith(',,,') || rawLine.includes('Powered by')) continue;

    const cols = parseCsvLine(lines[i], delim);
    const rawDate = cols[dateColIdx >= 0 ? dateColIdx : 0] || '';
    const empName = cols[nameColIdx >= 0 ? nameColIdx : 1] || '';

    const workDate = normalizeDateToIso(rawDate);
    if (!workDate || !empName) continue;

    const outlet = cols[outletColIdx >= 0 ? outletColIdx : 2] || 'Tyfel Coffee';
    const rawIn = cols[inColIdx >= 0 ? inColIdx : 3] || '-';
    const rawOut = cols[outColIdx >= 0 ? outColIdx : 4] || '-';
    const rawDuration = cols[durColIdx >= 0 ? durColIdx : 5] || '-';
    const status = cols[statusColIdx >= 0 ? statusColIdx : 6] || '';
    const notes = cols[notesColIdx >= 0 ? notesColIdx : 7] || '';

    const clockIn = normalizeTimeToHHMM(rawIn);
    const clockOut = normalizeTimeToHHMM(rawOut);

    const durationSeconds = parseDurationToSeconds(rawDuration);
    const { anomalyType, effectiveHours } = classifyAttendanceRow(
      clockIn,
      clockOut,
      durationSeconds
    );

    if (!minDate || workDate < minDate) minDate = workDate;
    if (!maxDate || workDate > maxDate) maxDate = workDate;

    const baseAttendanceId = `${workDate}_${empName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    const occurrence = (empDateCountMap.get(baseAttendanceId) || 0) + 1;
    empDateCountMap.set(baseAttendanceId, occurrence);
    const attendanceId = occurrence === 1 ? baseAttendanceId : `${baseAttendanceId}_shift${occurrence}`;
    records.push({
      attendance_id: attendanceId,
      work_date: workDate,
      employee_name: empName,
      outlet,
      clock_in: clockIn,
      clock_out: clockOut,
      raw_duration: rawDuration,
      duration_seconds: durationSeconds,
      effective_hours: effectiveHours,
      anomaly_type: anomalyType,
      status,
      notes,
      source_file: sourceFileName,
    });
  }

  return { records, minDate, maxDate };
}

/**
 * Parses attendance records directly from an Excel workbook (.xlsx or .xls) buffer.
 */
export function parseMajooAttendanceWorkbook(
  buffer: Buffer,
  sourceFileName: string
): {
  records: Array<{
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
  }>;
  minDate: string | null;
  maxDate: string | null;
  convertedCsv: string;
} {
  const { csv } = convertExcelToCsv(buffer);
  const result = parseMajooAttendanceCsv(csv, sourceFileName);
  return {
    ...result,
    convertedCsv: csv,
  };
}

