export interface EmployeeMaster {
  employee_name: string;
  full_name: string;
  role: string;
  outlet: string;
  join_date_label: string;
  shift_start_time: string; // default HH:MM e.g. '07:30'
  basic_salary: number;
  daily_rate: number;
  half_day_rate?: number;
  has_half_day?: boolean;
  late_penalty_rate: number;
  no_late_bonus: number;
  is_active: boolean;
}

export interface PayrollAdjustment {
  period_key: string;
  employee_name: string;
  shift_start_override: string | null;
  basic_salary_override: number | null;
  daily_rate_override: number | null;
  half_day_rate_override?: number | null;
  late_penalty_override: number | null;
  no_late_bonus_override: number | null;
  daily_count_override: number | null;
  half_day_count_override?: number | null;
  late_count_override: number | null;
  bonus_qty_override: number | null;
  bonus_override: number | null;
  custom_desc: string;
  custom_qty: number;
  custom_unit_value: number;
  kasbon_qty: number;
  kasbon_unit_value: number;
  notes: string;
}

export type AttendanceAnomalyType =
  | 'none'
  | 'closing_tap'
  | 'overnight_rollover'
  | 'missing_clock_out'
  | 'short_shift';

export interface AttendanceRecord {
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
  // Computed against effective shift schedule for this period
  shift_start_time: string;
  is_late: boolean;
  late_minutes: number;
  early_minutes: number;
}

export interface EmployeePayslipSummary {
  employee: EmployeeMaster;
  period_key: string;
  year: number;
  month: number;
  start_date: string;
  end_date: string;
  has_period_override: boolean;
  // Effective rates for this specific period (after period overrides)
  effective_shift_start: string;
  effective_basic_salary: number;
  effective_daily_rate: number;
  effective_half_day_rate: number;
  has_half_day: boolean;
  effective_late_penalty_rate: number;
  effective_no_late_bonus: number;
  // Attendance telemetry
  raw_logs_count: number;
  full_shifts_count: number;
  short_shifts_count: number;
  closing_taps_count: number;
  overnight_rollovers_count: number;
  open_shifts_count: number;
  computed_daily_count: number;
  computed_half_day_count: number;
  computed_late_count: number;
  on_time_count: number;
  punctuality_rate_pct: number;
  total_effective_hours: number;
  avg_effective_hours: number;
  total_late_minutes: number;
  // Payslip lines (matching Tyfel Coffee Salary_8 template)
  basic_qty: number;
  basic_unit: number;
  basic_total: number;
  basic_is_overridden: boolean;

  daily_qty: number;
  daily_is_overridden: boolean;
  daily_unit: number;
  daily_rate_is_overridden: boolean;
  daily_total: number;

  half_day_qty: number;
  half_day_is_overridden: boolean;
  half_day_unit: number;
  half_day_rate_is_overridden: boolean;
  half_day_total: number;

  late_qty: number;
  late_is_overridden: boolean;
  late_unit: number; // positive number; rendered as negative (Rp (20,000))
  late_rate_is_overridden: boolean;
  late_total: number; // negative number e.g. -100000

  bonus_tidak_telat_qty: number;
  bonus_qty_is_overridden: boolean;
  bonus_tidak_telat_unit: number;
  bonus_tidak_telat_total: number;

  custom_desc: string;
  custom_qty: number;
  custom_unit: number;
  custom_total: number;

  grand_total: number;

  kasbon_qty: number;
  kasbon_unit: number; // positive number; rendered as negative (Rp (900,000))
  kasbon_total: number; // negative number e.g. -900000

  net_take_home_pay: number;
  notes: string;
  is_paid: boolean;
  paid_at: string | null;
  payment_note: string;

  late_logs: AttendanceRecord[];
  anomaly_logs: AttendanceRecord[];
  all_logs: AttendanceRecord[];
}

export interface PayrollCycleOption {
  period_key: string;
  year: number;
  month: number; // 1..12
  month_name: string;
  month_short: string;
  label: string;
  short_label: string;
  salary_code: string;
  start_date: string;
  end_date: string;
  badge: string;
  log_count: number;
  override_count: number;
  paid_count: number;
  active_employee_count: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  is_completed: boolean;
  is_current_running: boolean;
  is_future: boolean;
  is_selectable: boolean;
  is_editable: boolean;
  is_default?: boolean;
}

export interface AttendanceCycleReport {
  period_key: string;
  year: number;
  month: number;
  cycle_label: string;
  salary_code: string;
  start_date: string;
  end_date: string;
  latest_attendance_date?: string;
  latest_attendance_date_formatted?: string;
  is_current_running: boolean;
  is_editable: boolean;
  available_years: number[];
  available_cycles: PayrollCycleOption[];
  overall: {
    active_employees: number;
    total_attendance_logs: number;
    total_work_days_paid: number;
    total_half_days_paid: number;
    total_late_incidents: number;
    overall_punctuality_pct: number;
    zero_late_achievers: number;
    total_closing_taps: number;
    total_overnight_rollovers: number;
    avg_daily_shift_hours: number;
    total_gross_payroll: number;
    total_late_penalties: number;
    total_bonuses_paid: number;
    total_kasbon_deducted: number;
    total_net_take_home: number;
    paid_employees_count: number;
    unpaid_employees_count: number;
    total_paid_net_amount: number;
    total_unpaid_net_amount: number;
    cycle_payment_status: 'paid' | 'partial' | 'unpaid';
  };
  payslips: EmployeePayslipSummary[];
  recent_logs: AttendanceRecord[];
}

