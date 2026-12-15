"use client";

import React from "react";
import { Search, Download, RefreshCw, Edit2 } from "lucide-react";
import {
  formatRupiah,
  type FinanceCategoryItem,
  type FinanceTransactionItem,
} from "./types";

interface FinanceTransactionsTabProps {
  txList: FinanceTransactionItem[];
  txTotalCount: number;
  txLoading: boolean;
  txSearch: string;
  setTxSearch: (val: string) => void;
  txCategoryFilter: string;
  setTxCategoryFilter: (val: string) => void;
  txTypeFilter: string;
  setTxTypeFilter: (val: string) => void;
  txPage: number;
  setTxPage: React.Dispatch<React.SetStateAction<number>>;
  txLimit: number;
  categories: FinanceCategoryItem[];
  exportingTx: boolean;
  onExportCsv: () => void;
  onEditTx: (tx: FinanceTransactionItem) => void;
}

export function FinanceTransactionsTab({
  txList,
  txTotalCount,
  txLoading,
  txSearch,
  setTxSearch,
  txCategoryFilter,
  setTxCategoryFilter,
  txTypeFilter,
  setTxTypeFilter,
  txPage,
  setTxPage,
  txLimit,
  categories,
  exportingTx,
  onExportCsv,
  onEditTx,
}: FinanceTransactionsTabProps) {
  const exportTransactionsCsv = onExportCsv;
  const setEditingTx = onEditTx;
  return (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
              {/* Search */}
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  placeholder="Search description, recipient, category..."
                  value={txSearch}
                  onChange={(e) => {
                    setTxSearch(e.target.value);
                    setTxPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] rounded-lg outline-none text-xs text-[var(--text-main)]"
                />
              </div>

              {/* Type Filter */}
              <select
                value={txTypeFilter}
                onChange={(e) => {
                  setTxTypeFilter(e.target.value);
                  setTxPage(1);
                }}
                className="bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-main)]"
              >
                <option value="all">All Types (CR & DB)</option>
                <option value="CR">Inflow (CR) Only</option>
                <option value="DB">Outflow (DB) Only</option>
              </select>

              {/* Category Filter */}
              <select
                value={txCategoryFilter}
                onChange={(e) => {
                  setTxCategoryFilter(e.target.value);
                  setTxPage(1);
                }}
                className="bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-main)]"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={exportTransactionsCsv}
                disabled={exportingTx || txList.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-3)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] shadow-sm transition"
                title="Download filtered transactions as CSV"
              >
                <Download className={`w-3.5 h-3.5 ${exportingTx ? "animate-bounce" : "text-blue-600 dark:text-blue-400"}`} />
                <span>{exportingTx ? "Exporting..." : "Export CSV"}</span>
              </button>
              <div className="text-[var(--text-muted)] font-mono text-xs">
                Showing {txList.length} of {txTotalCount} transactions
              </div>
            </div>
          </div>

          {/* Quick Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-muted)] font-medium mr-1">Quick Presets:</span>
            <button
              type="button"
              onClick={() => {
                setTxTypeFilter("all");
                setTxCategoryFilter("all");
                setTxSearch("");
                setTxPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] transition ${
                txTypeFilter === "all" && txCategoryFilter === "all" && !txSearch
                  ? "bg-blue-600 text-white font-semibold"
                  : "bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              All Mutasi
            </button>
            <button
              type="button"
              onClick={() => {
                setTxTypeFilter("CR");
                setTxCategoryFilter("Online Delivery Settlements");
                setTxSearch("");
                setTxPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] transition ${
                txCategoryFilter === "Online Delivery Settlements"
                  ? "bg-emerald-600 text-white font-semibold"
                  : "bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              🛵 GoPay & OVO Settlements
            </button>
            <button
              type="button"
              onClick={() => {
                setTxTypeFilter("CR");
                setTxCategoryFilter("Dine-In & QRIS Settlements");
                setTxSearch("");
                setTxPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] transition ${
                txCategoryFilter === "Dine-In & QRIS Settlements"
                  ? "bg-emerald-600 text-white font-semibold"
                  : "bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              📱 QRIS & EDC Dine-In
            </button>
            <button
              type="button"
              onClick={() => {
                setTxTypeFilter("DB");
                setTxCategoryFilter("Food & Beverage Ingredients (BOM)");
                setTxSearch("");
                setTxPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] transition ${
                txCategoryFilter === "Food & Beverage Ingredients (BOM)"
                  ? "bg-rose-600 text-white font-semibold"
                  : "bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              🥩 Ingredients & COGS Suppliers
            </button>
            <button
              type="button"
              onClick={() => {
                setTxTypeFilter("DB");
                setTxCategoryFilter("Salaries & Operational Wages");
                setTxSearch("");
                setTxPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] transition ${
                txCategoryFilter === "Salaries & Operational Wages"
                  ? "bg-amber-600 text-white font-semibold"
                  : "bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              👥 Payroll & Staff
            </button>
            <button
              type="button"
              onClick={() => {
                setTxTypeFilter("CR");
                setTxCategoryFilter("Owner Transfers & Drawings");
                setTxSearch("");
                setTxPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] transition ${
                txTypeFilter === "CR" && txCategoryFilter === "Owner Transfers & Drawings"
                  ? "bg-purple-600 text-white font-semibold"
                  : "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 hover:bg-purple-500/20"
              }`}
            >
              💎 Owner Injections / DP Transfers (Non-Op)
            </button>
          </div>

          {/* Transactions Table */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-muted)] uppercase bg-[var(--bg-surface-2)]/50">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Bank</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/40">
                  {txLoading ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-500" />
                        Loading transactions...
                      </td>
                    </tr>
                  ) : txList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                        No transactions found for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    txList.map((tx) => (
                      <tr key={tx.tx_id} className="hover:bg-[var(--bg-surface-2)]/40 transition">
                        <td className="py-2.5 px-3 font-mono text-[var(--text-muted)] whitespace-nowrap">
                          {tx.tx_date}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400">
                            {tx.bank_name}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-md truncate font-medium text-[var(--text-main)]" title={tx.description}>
                          {tx.description}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono font-medium whitespace-nowrap ${tx.tx_type === "CR" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
                          {tx.tx_type === "CR" ? "+" : "-"}
                          {formatRupiah(tx.amount)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            tx.category_type === "REVENUE"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : tx.category_type === "COGS"
                              ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                              : tx.category_type === "OPEX"
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                              : "bg-purple-500/10 text-purple-600 dark:text-purple-400"
                          }`}>
                            {tx.category}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => {
                              setEditingTx(tx);
                              
                            }}
                            className="p-1 rounded hover:bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-blue-600 transition"
                            title="Recategorize"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {txTotalCount > txLimit && (
              <div className="p-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
                <button
                  disabled={txPage <= 1}
                  onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-[var(--bg-surface-2)] disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-[var(--text-muted)]">
                  Page {txPage} of {Math.ceil(txTotalCount / txLimit)}
                </span>
                <button
                  disabled={txPage >= Math.ceil(txTotalCount / txLimit)}
                  onClick={() => setTxPage((p) => p + 1)}
                  className="px-3 py-1 rounded bg-[var(--bg-surface-2)] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
  );
}
