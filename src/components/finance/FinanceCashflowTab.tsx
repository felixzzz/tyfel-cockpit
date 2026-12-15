"use client";

import React from "react";
import type { FinancialStatementReport } from "@/lib/finance";
import { formatRupiah } from "./types";

interface FinanceCashflowTabProps {
  report: FinancialStatementReport;
}

export function FinanceCashflowTab({ report }: FinanceCashflowTabProps) {
  return (
        <div className="space-y-6">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-semibold">Cash Flow Statement (Laporan Arus Kas)</h3>
              <p className="text-xs text-[var(--text-muted)]">Reconciliation of bank cash inflows, outflows and liquidity</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                    <th className="py-2.5 px-3">Flow Item</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">Inflow (CR)</th>
                    <th className="py-2.5 px-3 text-right">Outflow (DB)</th>
                    <th className="py-2.5 px-3 text-right">Net Flow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/40 text-xs">
                  {/* Operating Cash Inflows */}
                  <tr className="bg-emerald-500/5 font-semibold">
                    <td colSpan={2} className="py-2 px-3 text-emerald-600 dark:text-emerald-400">
                      Operating Inflows (Revenue & Settlements)
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-emerald-600">
                      {formatRupiah(report.summary.grossRevenue)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono text-emerald-600">
                      +{formatRupiah(report.summary.grossRevenue)}
                    </td>
                  </tr>

                  {/* COGS Outflows */}
                  <tr>
                    <td className="py-2 px-3 pl-6 text-[var(--text-main)]">Cost of Goods Sold (Ingredients & Packaging)</td>
                    <td className="py-2 px-3 text-[var(--text-muted)]">COGS</td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono text-rose-500">
                      {formatRupiah(report.summary.totalCogs)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-rose-500">
                      -{formatRupiah(report.summary.totalCogs)}
                    </td>
                  </tr>

                  {/* OPEX Outflows */}
                  <tr>
                    <td className="py-2 px-3 pl-6 text-[var(--text-main)]">Operating Expenses (Payroll, Rent, Utilities, Logistics)</td>
                    <td className="py-2 px-3 text-[var(--text-muted)]">OPEX</td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono text-amber-500">
                      {formatRupiah(report.summary.totalOpex)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-amber-500">
                      -{formatRupiah(report.summary.totalOpex)}
                    </td>
                  </tr>

                  {/* Net Operating Cash Flow */}
                  <tr className="font-semibold bg-[var(--bg-surface-2)]">
                    <td colSpan={4} className="py-2.5 px-3">
                      Net Cash Flow from Operations
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono ${report.summary.operatingProfit >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                      {formatRupiah(report.summary.operatingProfit)}
                    </td>
                  </tr>

                  {/* Financing & Capex */}
                  <tr>
                    <td className="py-2 px-3 pl-6 text-[var(--text-main)]">Capex, Equipment & Owner Transfers</td>
                    <td className="py-2 px-3 text-[var(--text-muted)]">Non-Operating</td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono">
                      {formatRupiah(Math.abs(report.summary.nonOperatingNet))}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {formatRupiah(report.summary.nonOperatingNet)}
                    </td>
                  </tr>

                  {/* Net Cash Movement */}
                  <tr className="font-bold text-sm bg-blue-500/10">
                    <td colSpan={4} className="py-3 px-3 text-blue-700 dark:text-blue-300">
                      Net Cash Inflow / (Outflow) for Period
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-blue-700 dark:text-blue-300">
                      {formatRupiah(report.summary.netCashMovement)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
  );
}
