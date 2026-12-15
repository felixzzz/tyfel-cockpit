"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Landmark,
  TrendingUp,
  Receipt,
  FileSpreadsheet,
  UploadCloud,
  RefreshCw,
  ShieldCheck,
  Building2,
  Calendar,
  Sparkles,
  FileDown,
  Download,
  Clock,
} from "lucide-react";
import type { FinancialStatementReport } from "@/lib/finance";
import { SmartReconciliationWorkbench } from "@/components/SmartReconciliationWorkbench";
import { FinancePnlTab } from "@/components/finance/FinancePnlTab";
import { FinanceCashflowTab } from "@/components/finance/FinanceCashflowTab";
import { FinanceStatementsTab } from "@/components/finance/FinanceStatementsTab";
import { FinanceTransactionsTab } from "@/components/finance/FinanceTransactionsTab";
import { FinanceRulesTab } from "@/components/finance/FinanceRulesTab";
import { FinanceEditCategoryModal } from "@/components/finance/FinanceEditCategoryModal";
import type {
  FinanceCategoryItem,
  FinanceTab,
  FinanceTransactionItem,
  FinanceUploadResult,
} from "@/components/finance/types";

export default function FinancePage() {
  const [activeTab, setActiveTab] = useState<FinanceTab>("pnl");
  const [bankFilter, setBankFilter] = useState<string>("all");
  const [periodFilter, setPeriodFilter] = useState<string>("all");
  const [loading, setLoading] = useState<boolean>(true);
  const [report, setReport] = useState<FinancialStatementReport | null>(null);
  const [categories, setCategories] = useState<FinanceCategoryItem[]>([]);

  // Transactions tab state
  const [txList, setTxList] = useState<FinanceTransactionItem[]>([]);
  const [txTotalCount, setTxTotalCount] = useState<number>(0);
  const [txLoading, setTxLoading] = useState<boolean>(false);
  const [txSearch, setTxSearch] = useState<string>("");
  const [txCategoryFilter, setTxCategoryFilter] = useState<string>("all");
  const [txTypeFilter, setTxTypeFilter] = useState<string>("all");
  const [txPage, setTxPage] = useState<number>(1);
  const txLimit = 50;

  // Edit category modal state
  const [editingTx, setEditingTx] = useState<FinanceTransactionItem | null>(null);
  const [selectedCat, setSelectedCat] = useState<string>("");
  const [selectedSub, setSelectedSub] = useState<string>("");
  const [applyToSimilar, setApplyToSimilar] = useState<boolean>(true);
  const [savingCategory, setSavingCategory] = useState<boolean>(false);

  // Upload state
  const [uploadBank, setUploadBank] = useState<"auto" | "BCA" | "Panin">("auto");
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadResults, setUploadResults] = useState<FinanceUploadResult[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Expanded sections in P&L
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    revenue: true,
    cogs: true,
    opex: true,
    nonOp: false,
  });

  const toggleSection = (key: string) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Fetch Report Data
  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (bankFilter !== "all") q.set("bank", bankFilter);
      if (periodFilter !== "all") q.set("period", periodFilter);
      const res = await fetch(`/api/finance?${q.toString()}`);
      const data = await res.json();
      if (data.success) {
        setReport(data.report);
        setCategories(data.categories || []);
      }
    } catch (err) {
      console.error("Failed to fetch financial report", err);
    } finally {
      setLoading(false);
    }
  }, [bankFilter, periodFilter]);

  // Fetch Transactions List
  const fetchTransactions = useCallback(async () => {
    setTxLoading(true);
    try {
      const q = new URLSearchParams();
      q.set("view", "transactions");
      q.set("limit", String(txLimit));
      q.set("offset", String((txPage - 1) * txLimit));
      if (bankFilter !== "all") q.set("bank", bankFilter);
      if (periodFilter !== "all") q.set("period", periodFilter);
      if (txCategoryFilter !== "all") q.set("category", txCategoryFilter);
      if (txTypeFilter !== "all") q.set("txType", txTypeFilter);
      if (txSearch) q.set("search", txSearch);

      const res = await fetch(`/api/finance?${q.toString()}`);
      const data = await res.json();
      if (data.success) {
        setTxList(data.transactions || []);
        setTxTotalCount(data.totalCount || 0);
      }
    } catch (err) {
      console.error("Failed to fetch transactions", err);
    } finally {
      setTxLoading(false);
    }
  }, [bankFilter, periodFilter, txCategoryFilter, txTypeFilter, txSearch, txLimit, txPage]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  useEffect(() => {
    if (activeTab === "transactions") {
      fetchTransactions();
    }
  }, [activeTab, fetchTransactions]);

  // Handle Category Save
  const handleSaveCategory = async () => {
    if (!editingTx || !selectedCat) return;
    setSavingCategory(true);
    try {
      const res = await fetch("/api/finance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txId: editingTx.tx_id,
          category: selectedCat,
          subcategory: selectedSub,
          applyToSimilar,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setEditingTx(null);
        fetchTransactions();
        fetchReport();
      }
    } catch (err) {
      console.error("Failed to save category", err);
    } finally {
      setSavingCategory(false);
    }
  };

  // Handle Statement Upload
  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadFiles.length === 0) return;
    setUploading(true);
    setUploadResults(null);

    try {
      const formData = new FormData();
      uploadFiles.forEach((f) => formData.append("files", f));
      if (uploadBank !== "auto") formData.append("bank", uploadBank);

      const res = await fetch("/api/finance/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.results) {
        setUploadResults(data.results);
        setUploadFiles([]);
        if (fileInputRef.current) fileInputRef.current.value = "";
        fetchReport();
      }
    } catch (err) {
      console.error("Upload error", err);
    } finally {
      setUploading(false);
    }
  };

  // Available periods from monthly trend or statements
  const availablePeriods = useMemo(() => {
    if (!report?.accountBalances) return [];
    const set = new Set<string>();
    report.accountBalances.forEach((a) => set.add(a.period));
    report.monthlyTrend.forEach((m) => set.add(m.period));
    return Array.from(set).sort().reverse();
  }, [report]);

  // COGS & OPEX Pie Chart Data
  const expensePieData = useMemo(() => {
    if (!report) return [];
    const items = [
      ...report.cogsBreakdown.map((c) => ({ name: c.category, value: c.totalAmount, type: "COGS" })),
      ...report.opexBreakdown.map((o) => ({ name: o.category, value: o.totalAmount, type: "OPEX" })),
    ];
    return items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  }, [report]);

  // Reseed Bank Statements from Verified Archive
  const [reseeding, setReseeding] = useState(false);
  const handleReseed = async () => {
    if (!confirm("Resync and reseed verified bank statements (July, August, September 2026)? This will refresh all statement balances and mutasi records.")) return;
    setReseeding(true);
    try {
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reseed" }),
      });
      const data = await res.json();
      if (data.success) {
        alert(data.message || "Statements reseeded successfully!");
        await fetchReport();
        if (activeTab === "transactions") await fetchTransactions();
      } else {
        alert(data.error || "Failed to reseed statements");
      }
    } catch (err) {
      console.error("Reseed error", err);
      alert("Failed to reseed bank statements. Please check server logs.");
    } finally {
      setReseeding(false);
    }
  };

  // Export P&L to CSV
  const exportPnlCsv = () => {
    if (!report) return;
    const lines: string[] = [];
    lines.push(`Tyfel Hub - Financial Statement (Profit & Loss)`);
    lines.push(`Report Period,${report.period},Bank Filter,${bankFilter}`);
    lines.push(`Generated At,${new Date().toISOString()}`);
    lines.push(``);
    lines.push(`Line Item,Category,Subcategory,Amount (IDR),% of Revenue`);
    lines.push(`REVENUE`);
    for (const r of report.revenueBreakdown) {
      lines.push(`Revenue,"${r.category}","${r.subcategories.map((s) => s.subcategory).join("; ")}",${r.totalAmount},${r.pctOfRevenue.toFixed(1)}%`);
    }
    lines.push(`Total Gross Operating Revenue,,,${report.summary.grossRevenue},100.0%`);
    lines.push(``);
    lines.push(`COST OF GOODS SOLD (COGS)`);
    for (const c of report.cogsBreakdown) {
      lines.push(`COGS,"${c.category}","${c.subcategories.map((s) => s.subcategory).join("; ")}",${c.totalAmount},${c.pctOfRevenue.toFixed(1)}%`);
    }
    lines.push(`Total COGS,,,${report.summary.totalCogs},${((report.summary.totalCogs / (report.summary.grossRevenue || 1)) * 100).toFixed(1)}%`);
    lines.push(`GROSS PROFIT,,,${report.summary.grossProfit},${report.summary.grossMarginPct.toFixed(1)}%`);
    lines.push(``);
    lines.push(`OPERATING EXPENSES (OPEX)`);
    for (const o of report.opexBreakdown) {
      lines.push(`OPEX,"${o.category}","${o.subcategories.map((s) => s.subcategory).join("; ")}",${o.totalAmount},${o.pctOfRevenue.toFixed(1)}%`);
    }
    lines.push(`Total OPEX,,,${report.summary.totalOpex},${((report.summary.totalOpex / (report.summary.grossRevenue || 1)) * 100).toFixed(1)}%`);
    lines.push(`OPERATING PROFIT (EBITDA),,,${report.summary.operatingProfit},${report.summary.operatingMarginPct.toFixed(1)}%`);
    lines.push(``);
    lines.push(`NON-OPERATING & CAPITAL MOVEMENTS`);
    for (const n of report.nonOpBreakdown) {
      lines.push(`Non-Operating,"${n.category}","${n.subcategories.map((s) => s.subcategory).join("; ")}",${n.totalAmount},N/A`);
    }
    lines.push(`Total Bank Credits (Mutasi Masuk),,,${report.summary.totalBankCredits || report.summary.grossRevenue},N/A`);
    lines.push(`Total Bank Debits (Mutasi Keluar),,,${report.summary.totalBankDebits || (report.summary.totalCogs + report.summary.totalOpex)},N/A`);
    lines.push(`Net Cash Movement,,,${report.summary.netCashMovement},N/A`);

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Tyfel_PnL_${report.period}_${bankFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export Mutasi Transactions to CSV
  const [exportingTx, setExportingTx] = useState(false);
  const exportTransactionsCsv = async () => {
    setExportingTx(true);
    try {
      const q = new URLSearchParams();
      q.set("view", "transactions");
      q.set("limit", "5000");
      q.set("offset", "0");
      if (bankFilter !== "all") q.set("bank", bankFilter);
      if (periodFilter !== "all") q.set("period", periodFilter);
      if (txCategoryFilter !== "all") q.set("category", txCategoryFilter);
      if (txTypeFilter !== "all") q.set("txType", txTypeFilter);
      if (txSearch) q.set("search", txSearch);

      const res = await fetch(`/api/finance?${q.toString()}`);
      const data = await res.json();
      if (!data.success || !data.transactions) return;

      const lines: string[] = [
        "Tx Date,Bank,Account,Type,Amount (IDR),Balance (IDR),Category,Subcategory,Description",
      ];
      for (const t of data.transactions) {
        const cleanDesc = (t.description || "").replace(/"/g, '""');
        lines.push(
          `"${t.tx_date}","${t.bank_name}","${t.account_number}","${t.tx_type}",${t.amount},${t.balance},"${t.category}","${t.subcategory || ""}","${cleanDesc}"`
        );
      }

      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Tyfel_Mutasi_${periodFilter}_${bankFilter}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Export tx error", err);
    } finally {
      setExportingTx(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] p-4 sm:p-6 lg:p-8 space-y-6">
      {/* ─── Top Header & Controls ─── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                  Financial Statements & Intelligence
                </h1>
                {report?.latestTxDateFormatted && (
                  <span
                    className="surface-well text-[11px] font-mono text-emerald-600 dark:text-emerald-300 px-2.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1.5"
                    title={`Transaksi mutasi bank terakhir: ${report.latestTxDate}\nDiunggah: ${report.lastUploadedFormatted || "N/A"}\nFile: ${report.latestStatementFile || "N/A"}`}
                  >
                    <Clock className="w-3 h-3 text-emerald-500" />
                    Last Updated: {report.latestTxDateFormatted}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                Multi-bank statement reconciliation (BCA & Panin), F&B COGS & automated P&L reporting
              </p>
            </div>
          </div>
        </div>

        {/* Global Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs shadow-sm">
            <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <select
              value={bankFilter}
              onChange={(e) => setBankFilter(e.target.value)}
              className="bg-transparent text-[var(--text-main)] outline-none cursor-pointer font-medium"
            >
              <option value="all">All Accounts (BCA & Panin)</option>
              <option value="BCA">BCA (4080067271)</option>
              <option value="Panin">Panin Bank (1002036756)</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs shadow-sm">
            <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="bg-transparent text-[var(--text-main)] outline-none cursor-pointer font-medium"
            >
              <option value="all">All Time (YTD 2026)</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  Periode {p}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => {
              fetchReport();
              if (activeTab === "transactions") fetchTransactions();
            }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] transition shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          {activeTab === "pnl" && (
            <button
              onClick={exportPnlCsv}
              disabled={!report}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] transition shadow-sm text-[var(--text-main)]"
              title="Download Profit & Loss statement as CSV"
            >
              <FileDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Export P&L</span>
            </button>
          )}

          {activeTab === "transactions" && (
            <button
              onClick={exportTransactionsCsv}
              disabled={exportingTx || txList.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] transition shadow-sm text-[var(--text-main)]"
              title="Export filtered transactions to CSV"
            >
              <Download className={`w-3.5 h-3.5 ${exportingTx ? "animate-bounce" : "text-blue-600 dark:text-blue-400"}`} />
              <span>{exportingTx ? "Exporting..." : "Export CSV"}</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab("statements")}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Upload Statement</span>
          </button>
        </div>
      </div>

      {/* ─── Navigation Tabs ─── */}
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] overflow-x-auto text-sm pb-1">
        <button
          onClick={() => setActiveTab("pnl")}
          className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium transition whitespace-nowrap ${
            activeTab === "pnl"
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Profit & Loss (Laba Rugi)</span>
        </button>

        <button
          onClick={() => setActiveTab("cashflow")}
          className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium transition whitespace-nowrap ${
            activeTab === "cashflow"
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Cash Flow (Arus Kas)</span>
        </button>

        <button
          onClick={() => setActiveTab("reconciliation")}
          className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium transition whitespace-nowrap ${
            activeTab === "reconciliation"
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Smart Reconciliation (Bank &amp; POS)</span>
        </button>

        <button
          onClick={() => setActiveTab("statements")}
          className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium transition whitespace-nowrap ${
            activeTab === "statements"
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          <UploadCloud className="w-4 h-4" />
          <span>Bank Statements & Ingest</span>
          {report?.accountBalances && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono">
              {report.accountBalances.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("transactions")}
          className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium transition whitespace-nowrap ${
            activeTab === "transactions"
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Mutasi & Categorization</span>
        </button>

        <button
          onClick={() => setActiveTab("rules")}
          className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium transition whitespace-nowrap ${
            activeTab === "rules"
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Category Rules</span>
        </button>
      </div>

      {activeTab === "pnl" && (
        <FinancePnlTab
          report={report}
          expensePieData={expensePieData}
          expandedSections={expandedSections}
          toggleSection={toggleSection}
          onExportPnlCsv={exportPnlCsv}
        />
      )}

      {activeTab === "cashflow" && report && <FinanceCashflowTab report={report} />}

      {activeTab === "reconciliation" && (
        <SmartReconciliationWorkbench bankFilter={bankFilter} periodFilter={periodFilter} />
      )}

      {activeTab === "statements" && (
        <FinanceStatementsTab
          report={report}
          uploadBank={uploadBank}
          setUploadBank={setUploadBank}
          uploadFiles={uploadFiles}
          setUploadFiles={setUploadFiles}
          uploading={uploading}
          uploadResults={uploadResults}
          fileInputRef={fileInputRef}
          onFileUpload={handleFileUpload}
          reseeding={reseeding}
          onReseed={handleReseed}
        />
      )}

      {activeTab === "transactions" && (
        <FinanceTransactionsTab
          txList={txList}
          txTotalCount={txTotalCount}
          txLoading={txLoading}
          txSearch={txSearch}
          setTxSearch={setTxSearch}
          txCategoryFilter={txCategoryFilter}
          setTxCategoryFilter={setTxCategoryFilter}
          txTypeFilter={txTypeFilter}
          setTxTypeFilter={setTxTypeFilter}
          txPage={txPage}
          setTxPage={setTxPage}
          txLimit={txLimit}
          categories={categories}
          exportingTx={exportingTx}
          onExportCsv={exportTransactionsCsv}
          onEditTx={(tx) => {
            setEditingTx(tx);
            setSelectedCat(tx.category);
            setSelectedSub(tx.subcategory || "");
          }}
        />
      )}

      {activeTab === "rules" && <FinanceRulesTab categories={categories} />}

      <FinanceEditCategoryModal
        editingTx={editingTx}
        categories={categories}
        selectedCat={selectedCat}
        selectedSub={selectedSub}
        applyToSimilar={applyToSimilar}
        savingCategory={savingCategory}
        onClose={() => setEditingTx(null)}
        onSelectCat={setSelectedCat}
        onSelectSub={setSelectedSub}
        onToggleApplyToSimilar={setApplyToSimilar}
        onSave={handleSaveCategory}
      />
    </div>
  );
}
