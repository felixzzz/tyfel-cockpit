// Barrel re-export for Attendance & Payroll modules (decomposed from monolith)
export { isExcelFile, convertExcelToCsv } from './excel-parser';
export * from './attendance/types';
export { MASTER_EMPLOYEES } from './attendance/seed';
export {
  parseDurationToSeconds,
  classifyAttendanceRow,
  parseMajooAttendanceCsv,
  parseMajooAttendanceWorkbook,
} from './attendance/parser';
export {
  initializeAttendanceSchemaAndSeed,
  upsertAttendanceCsvToConn,
} from './attendance/schema';
export {
  buildChronologicalPayrollCycles,
  getAttendanceCycleReport,
} from './attendance/report';
export {
  updatePayrollPaymentStatus,
  updateEmployeeAndPayrollAdjustment,
} from './attendance/mutations';
