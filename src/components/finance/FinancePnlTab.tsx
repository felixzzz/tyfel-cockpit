"use client";

import React from "react";
import {
  Info,
  HelpCircle,
  BarChart3,
  PieChart as PieIcon,
  ChevronDown,
  ChevronRight,
  FileDown,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import type { FinancialStatementReport } from "@/lib/finance";
import { formatRupiah, formatShortRupiah, PALETTE } from "./types";

interface FinancePnlTabProps {
  report: FinancialStatementReport | null;
  expensePieData: Array<{ name: string; value: number; type: string }>;
  expandedSections: Record<string, boolean>;
  toggleSection: (key: string) => void;
  onExportPnlCsv: () => void;
}

export function FinancePnlTab({
  report,
  expensePieData,
  expandedSections,
  toggleSection,
  onExportPnlCsv,
}: FinancePnlTabProps) {
  const exportPnlCsv = onExportPnlCsv;
  return (
        <div className="space-y-6">
          {/* Revenue & Bank Credits Reconciliation Audit Callout */}
          {report && (
            <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/5 to-purple-500/10 border border-blue-500/20 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-blue-500/20 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5">
                  <Info className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold tracking-wide uppercase text-blue-700 dark:text-blue-300">
                      Bank Telemetry & Revenue Categorization Audit
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold">
                      {report.period === "all" ? "All Periods (YTD 2026)" : `Periode ${report.period}`}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-3xl">
                    <strong className="text-[var(--text-main)]">Gross Operating Revenue: {formatRupiah(report.summary.grossRevenue)}</strong>
                    {" "}(reflects food & beverage sales from GoPay, OVO/Visionet, QRIS Tyfel, EDC Kartu Kredit, and Catering orders).
                    Total Bank Credits (Mutasi Masuk) for this period is <strong className="text-[var(--text-main)]">{formatRupiah(report.summary.totalBankCredits || report.summary.grossRevenue)}</strong>.
                  </p>
                  {report.summary.nonOpInflow > 0 && (
                    <div className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 font-medium bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-lg mt-1">
                      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Note: <strong>{formatRupiah(report.summary.nonOpInflow)}</strong> was identified as Non-Operating Inflows (Owner Capital Injections / DP Transfers) and excluded from Operating Sales to preserve authentic F&B profit margins.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full md:w-auto">
                <button
                  onClick={exportPnlCsv}
                  className="w-full md:w-auto flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-main)] shadow-sm transition"
                >
                  <FileDown className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Download P&L (CSV)</span>
                </button>
              </div>
            </div>
          )}

          {/* F&B Operating Health & Benchmark Scorecard */}
          {report && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* Food Cost (COGS) % */}
              {(() => {
                const cogsRatio = report.summary.grossRevenue > 0
                  ? (report.summary.totalCogs / report.summary.grossRevenue) * 100
                  : 0;
                const isHealthy = cogsRatio > 0 && cogsRatio <= 32;
                const isWarning = cogsRatio > 32 && cogsRatio <= 35;
                return (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                        Food Cost Ratio
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isHealthy
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : isWarning
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      }`}>
                        {isHealthy ? "Optimal (28-32%)" : isWarning ? "Elevated (32-35%)" : "High (>35%)"}
                      </span>
                    </div>
                    <div className="text-xl font-bold font-mono text-[var(--text-main)]">
                      {cogsRatio.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                      <span>Target: 28% – 32%</span>
                      <span>{formatShortRupiah(report.summary.totalCogs)} COGS</span>
                    </div>
                  </div>
                );
              })()}

              {/* Gross Margin % */}
              {(() => {
                const gm = report.summary.grossMarginPct;
                const isStrong = gm >= 68;
                const isAcceptable = gm >= 60 && gm < 68;
                return (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                        Gross Margin
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isStrong
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : isAcceptable
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      }`}>
                        {isStrong ? "Prime (>=68%)" : isAcceptable ? "Average (60-68%)" : "Narrow (<60%)"}
                      </span>
                    </div>
                    <div className={`text-xl font-bold font-mono ${gm >= 65 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                      {gm.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                      <span>Target: &gt;= 68%</span>
                      <span>{formatShortRupiah(report.summary.grossProfit)} Gross Profit</span>
                    </div>
                  </div>
                );
              })()}

              {/* Operating EBITDA % */}
              {(() => {
                const opm = report.summary.operatingMarginPct;
                const isProfitable = opm >= 15;
                const isLow = opm >= 0 && opm < 15;
                return (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                        Operating Margin
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isProfitable
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : isLow
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      }`}>
                        {isProfitable ? "Healthy (15-25%)" : isLow ? "Slim (0-15%)" : "Operating Loss"}
                      </span>
                    </div>
                    <div className={`text-xl font-bold font-mono ${opm >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                      {opm.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                      <span>Target: 15% – 25%</span>
                      <span>{formatShortRupiah(report.summary.operatingProfit)} EBITDA</span>
                    </div>
                  </div>
                );
              })()}

              {/* Total Bank Cash Flow */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                    Total Bank Credits
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                    All Inflows
                  </span>
                </div>
                <div className="text-xl font-bold font-mono text-blue-600 dark:text-blue-400">
                  {formatShortRupiah(report.summary.totalBankCredits || report.summary.grossRevenue)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                  <span>Mutasi Masuk</span>
                  <span className={report.summary.netCashMovement >= 0 ? "text-emerald-600" : "text-amber-600"}>
                    Net: {formatShortRupiah(report.summary.netCashMovement)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Executive KPI Cards */}
          {report && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
              {/* Gross Revenue */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  Gross Revenue
                </div>
                <div className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400">
                  {formatShortRupiah(report.summary.grossRevenue)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">Settlements & Catering</div>
              </div>

              {/* COGS */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  Total COGS
                </div>
                <div className="text-lg sm:text-xl font-bold text-rose-600 dark:text-rose-400">
                  {formatShortRupiah(report.summary.totalCogs)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {report.summary.grossRevenue > 0
                    ? `${((report.summary.totalCogs / report.summary.grossRevenue) * 100).toFixed(1)}% of Revenue`
                    : "Ingredients & Pkg"}
                </div>
              </div>

              {/* Gross Profit */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  Gross Profit
                </div>
                <div className={`text-lg sm:text-xl font-bold ${report.summary.grossProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {formatShortRupiah(report.summary.grossProfit)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Margin: {report.summary.grossMarginPct.toFixed(1)}%
                </div>
              </div>

              {/* OPEX */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  Operating Expenses
                </div>
                <div className="text-lg sm:text-xl font-bold text-amber-600 dark:text-amber-400">
                  {formatShortRupiah(report.summary.totalOpex)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">Payroll, Rent & Utilities</div>
              </div>

              {/* Operating Profit */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  EBITDA (Operating)
                </div>
                <div className={`text-lg sm:text-xl font-bold ${report.summary.operatingProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {formatShortRupiah(report.summary.operatingProfit)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Op Margin: {report.summary.operatingMarginPct.toFixed(1)}%
                </div>
              </div>

              {/* Net Cash Movement */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  Net Movement
                </div>
                <div className={`text-lg sm:text-xl font-bold ${report.summary.netCashMovement >= 0 ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}`}>
                  {formatShortRupiah(report.summary.netCashMovement)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">All Cash In vs Out</div>
              </div>
            </div>
          )}

          {/* Charts Row */}
          {report && report.monthlyTrend.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Monthly Trend Chart */}
              <div className="lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-blue-500" />
                    <h3 className="text-sm font-semibold">Monthly Revenue vs Expenses Trend</h3>
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">By Bank Reconciliation</div>
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.monthlyTrend}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis dataKey="period" stroke="var(--text-muted)" fontSize={11} />
                      <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} />
                      <Tooltip
                        formatter={(val: any) => formatRupiah(Number(val) || 0)}
                        contentStyle={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="revenue" name="Revenue" fill="#10b981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="cogs" name="COGS" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="opex" name="OPEX" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Expense Distribution Pie */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PieIcon className="w-4 h-4 text-purple-500" />
                    <h3 className="text-sm font-semibold">Top Expense Categories</h3>
                  </div>
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={expensePieData.slice(0, 6)}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {expensePieData.slice(0, 6).map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: any) => formatRupiah(Number(val) || 0)}
                        contentStyle={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                          borderRadius: "8px",
                          fontSize: "11px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "10px" }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Interactive Financial Statement Table */}
          {report && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-base">Statement of Profit & Loss (Laporan Laba Rugi)</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Calculated from actual bank settlement records and categorized mutasi
                  </p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium">
                  Verified Statement
                </span>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] text-sm">
                {/* ── SECTION: REVENUE ── */}
                <div className="bg-[var(--bg-surface)]">
                  <button
                    onClick={() => toggleSection("revenue")}
                    className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between hover:bg-[var(--bg-surface-2)] transition"
                  >
                    <div className="flex items-center gap-2.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      {expandedSections.revenue ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      <span>1. REVENUE (PENDAPATAN USAHA)</span>
                    </div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatRupiah(report.summary.grossRevenue)}
                    </div>
                  </button>

                  {expandedSections.revenue && (
                    <div className="px-6 sm:px-12 py-2 space-y-2 border-t border-[var(--border-subtle)]/50 bg-[var(--bg-surface-2)]/30">
                      {report.revenueBreakdown.map((item, i) => (
                        <div key={i} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border-subtle)]/30 last:border-0">
                          <div>
                            <span className="font-medium text-[var(--text-main)]">{item.category}</span>
                            <span className="text-[var(--text-muted)] ml-2">({item.itemCount} transactions)</span>
                          </div>
                          <div className="font-mono font-medium">{formatRupiah(item.totalAmount)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── SECTION: COGS ── */}
                <div className="bg-[var(--bg-surface)]">
                  <button
                    onClick={() => toggleSection("cogs")}
                    className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between hover:bg-[var(--bg-surface-2)] transition"
                  >
                    <div className="flex items-center gap-2.5 font-semibold text-rose-600 dark:text-rose-400">
                      {expandedSections.cogs ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      <span>2. COST OF GOODS SOLD (HARGA POKOK PENJUALAN)</span>
                    </div>
                    <div className="font-bold text-rose-600 dark:text-rose-400">
                      ({formatRupiah(report.summary.totalCogs)})
                    </div>
                  </button>

                  {expandedSections.cogs && (
                    <div className="px-6 sm:px-12 py-2 space-y-2 border-t border-[var(--border-subtle)]/50 bg-[var(--bg-surface-2)]/30">
                      {report.cogsBreakdown.map((item, i) => (
                        <div key={i} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border-subtle)]/30 last:border-0">
                          <div>
                            <span className="font-medium text-[var(--text-main)]">{item.category}</span>
                            <span className="text-[var(--text-muted)] ml-2">({item.itemCount} txs • {item.pctOfRevenue.toFixed(1)}% rev)</span>
                          </div>
                          <div className="font-mono font-medium text-rose-500">
                            {formatRupiah(item.totalAmount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── SUB-TOTAL: GROSS PROFIT ── */}
                <div className="px-4 sm:px-6 py-3.5 flex items-center justify-between bg-blue-500/5 font-bold border-y border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2">
                    <span className="text-blue-600 dark:text-blue-400">GROSS PROFIT (LABA KOTOR)</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 font-normal">
                      Margin: {report.summary.grossMarginPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className={`font-mono text-base ${report.summary.grossProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                    {formatRupiah(report.summary.grossProfit)}
                  </div>
                </div>

                {/* ── SECTION: OPEX ── */}
                <div className="bg-[var(--bg-surface)]">
                  <button
                    onClick={() => toggleSection("opex")}
                    className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between hover:bg-[var(--bg-surface-2)] transition"
                  >
                    <div className="flex items-center gap-2.5 font-semibold text-amber-600 dark:text-amber-400">
                      {expandedSections.opex ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      <span>3. OPERATING EXPENSES (BEBAN OPERASIONAL)</span>
                    </div>
                    <div className="font-bold text-amber-600 dark:text-amber-400">
                      ({formatRupiah(report.summary.totalOpex)})
                    </div>
                  </button>

                  {expandedSections.opex && (
                    <div className="px-6 sm:px-12 py-2 space-y-2 border-t border-[var(--border-subtle)]/50 bg-[var(--bg-surface-2)]/30">
                      {report.opexBreakdown.map((item, i) => (
                        <div key={i} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border-subtle)]/30 last:border-0">
                          <div>
                            <span className="font-medium text-[var(--text-main)]">{item.category}</span>
                            <span className="text-[var(--text-muted)] ml-2">({item.itemCount} txs • {item.pctOfRevenue.toFixed(1)}% rev)</span>
                          </div>
                          <div className="font-mono font-medium text-amber-500">
                            {formatRupiah(item.totalAmount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── SUB-TOTAL: OPERATING PROFIT (EBITDA) ── */}
                <div className="px-4 sm:px-6 py-3.5 flex items-center justify-between bg-[var(--bg-surface-2)] font-bold border-y border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2">
                    <span>OPERATING PROFIT / EBITDA (LABA OPERASIONAL)</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] font-normal">
                      Margin: {report.summary.operatingMarginPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className={`font-mono text-base ${report.summary.operatingProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                    {formatRupiah(report.summary.operatingProfit)}
                  </div>
                </div>

                {/* ── SECTION: NON-OPERATING / CAPEX / OWNER TRANSFERS ── */}
                <div className="bg-[var(--bg-surface)]">
                  <button
                    onClick={() => toggleSection("nonOp")}
                    className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between hover:bg-[var(--bg-surface-2)] transition"
                  >
                    <div className="flex items-center gap-2.5 font-semibold text-purple-600 dark:text-purple-400">
                      {expandedSections.nonOp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      <span>4. NON-OPERATING, CAPEX & TRANSFERS</span>
                    </div>
                    <div className="font-bold text-purple-600 dark:text-purple-400">
                      {formatRupiah(report.summary.nonOperatingNet)}
                    </div>
                  </button>

                  {expandedSections.nonOp && (
                    <div className="px-6 sm:px-12 py-2 space-y-2 border-t border-[var(--border-subtle)]/50 bg-[var(--bg-surface-2)]/30">
                      {report.nonOpBreakdown.map((item, i) => (
                        <div key={i} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border-subtle)]/30 last:border-0">
                          <div>
                            <span className="font-medium text-[var(--text-main)]">{item.category}</span>
                            <span className="text-[var(--text-muted)] ml-2">({item.itemCount} txs)</span>
                          </div>
                          <div className="font-mono font-medium">
                            {formatRupiah(item.totalAmount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── FINAL NET RESULT ── */}
                <div className="px-4 sm:px-6 py-4 flex items-center justify-between bg-emerald-500/10 font-bold text-base">
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-700 dark:text-emerald-300">NET CASH MOVEMENT / RESULT</span>
                  </div>
                  <div className={`font-mono text-lg ${report.summary.netCashMovement >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                    {formatRupiah(report.summary.netCashMovement)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
  );
}
