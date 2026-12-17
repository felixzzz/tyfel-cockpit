"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import type {
  DataFreshnessSummary,
  ExecutiveSummary,
  PrimeCostSummary,
  BrandStats,
} from "@/lib/queries";
import {
  CalendarClock,
  AlertCircle,
  ShoppingBag,
  UtensilsCrossed,
  Clock,
  Info,
  CheckCircle2,
  UploadCloud,
  Activity,
  FileText,
  Copy,
  Check,
  Download,
  Users,
  Landmark,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

export interface EodDigestContext {
  summary: ExecutiveSummary;
  primeCost?: PrimeCostSummary;
  brands?: BrandStats[];
  filterLabel?: string;
}

interface DataFreshnessBarProps {
  freshness: DataFreshnessSummary;
  compact?: boolean;
  digestContext?: EodDigestContext;
}

function formatRp(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function DataFreshnessBar({
  freshness,
  compact = false,
  digestContext,
}: DataFreshnessBarProps) {
  const { klikit, dineInPos, attendance, finance, itemCoverage } = freshness;
  const isKlikitSynced = klikit.orderCount > 0;
  const isPosSynced = dineInPos.orderCount > 0;
  const isAttendanceSynced = Boolean(attendance && attendance.orderCount > 0);
  const isFinanceSynced = Boolean(finance && finance.orderCount > 0);
  const syncedCount = [
    isKlikitSynced,
    isPosSynced,
    isAttendanceSynced,
    isFinanceSynced,
  ].filter(Boolean).length;
  const coveragePct = itemCoverage?.orderCoveragePct ?? 100;
  const orphanCount = itemCoverage?.orphanOrdersCount ?? 0;

  const [digestOpen, setDigestOpen] = useState(false);
  const [digestFormat, setDigestFormat] = useState<"whatsapp" | "markdown">("whatsapp");
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const generatedDigestText = useMemo(() => {
    if (!digestContext) return "";
    const { summary, primeCost, brands = [], filterLabel = "All Branches · Active Window" } =
      digestContext;

    // Aggregate brands across branches
    const brandMap = new Map<
      string,
      { orders: number; gmv: number; net: number; promo: number; slaBreaches: number }
    >();
    for (const b of brands) {
      const prev = brandMap.get(b.brand) || {
        orders: 0,
        gmv: 0,
        net: 0,
        promo: 0,
        slaBreaches: 0,
      };
      prev.orders += Number(b.order_count);
      prev.gmv += Number(b.gross_gmv);
      prev.net += Number(b.net_payout);
      prev.promo += Number(b.merchant_promo_burn);
      prev.slaBreaches += Number(b.sla_breaches);
      brandMap.set(b.brand, prev);
    }
    const topBrands = Array.from(brandMap.entries())
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.gmv - a.gmv);

    const gmvDeltaStr =
      summary.deltas?.gmvDeltaPct !== null && summary.deltas?.gmvDeltaPct !== undefined
        ? ` (${summary.deltas.gmvDeltaPct >= 0 ? "+" : ""}${summary.deltas.gmvDeltaPct}% ${summary.deltas.comparisonLabel})`
        : "";

    const ordersDeltaStr =
      summary.deltas?.ordersDeltaPct !== null && summary.deltas?.ordersDeltaPct !== undefined
        ? ` (${summary.deltas.ordersDeltaPct >= 0 ? "+" : ""}${summary.deltas.ordersDeltaPct}%)`
        : "";

    if (digestFormat === "whatsapp") {
      const lines: string[] = [
        `*F&B OPS EOD EXECUTIVE DIGEST*`,
        `Scope: ${filterLabel}`,
        `Data Coverage: ${freshness.overallCoverage}`,
        `• Klikit Delivery: ${klikit.orderCount.toLocaleString()} orders (Last: ${klikit.lastOrderFormatted})`,
        `• POS Majoo: ${dineInPos.orderCount.toLocaleString()} orders (Last: ${dineInPos.lastOrderFormatted})`,
        `• Absensi Majoo: ${attendance ? `${attendance.orderCount.toLocaleString()} logs (Last: ${attendance.lastOrderFormatted})` : 'N/A'}`,
        `• Finance (Bank): ${finance ? `${finance.orderCount.toLocaleString()} tx (Last: ${finance.lastOrderFormatted})` : 'N/A'}`,
        `────────────────────────`,
        `*1. PORTFOLIO REVENUE & REALIZATION*`,
        `• Gross GMV: *${formatRp(summary.total_gross_gmv)}*${gmvDeltaStr}`,
        `• Net Settlement: *${formatRp(summary.total_net_payout)}* (${summary.net_realization_rate}% realized)`,
        `• Completed Orders: *${summary.total_orders.toLocaleString()} tickets*${ordersDeltaStr} (AOV: ${formatRp(summary.avg_order_value)})`,
        `• Promo Burn: *${formatRp(summary.total_merchant_promo_burn)}* (${summary.promo_burn_rate_pct}% of GMV)`,
      ];

      if (primeCost) {
        lines.push(
          `────────────────────────`,
          `*2. STORE P&L & PRIME COST BRIDGE*`,
          `• Theoretical COGS (Food + Pkg): *${formatRp(primeCost.totalCogs)}* (${primeCost.cogsPctOfNetRevenue}% of Net)`,
          primeCost.laborIncluded
            ? `• Store Labor (${primeCost.paidShiftsCount} shifts · ${primeCost.activeStaffCount} staff): *${formatRp(primeCost.netLaborCost)}* (${primeCost.laborPctOfNetRevenue}% of Net)`
            : `• Store Labor: _Excluded for Kemang-only filter_`,
          `• Total Prime Cost: *${formatRp(primeCost.primeCost)}* (${primeCost.primeCostPctOfNetRevenue}% of Net · ${primeCost.primeCostStatus})`,
          `• Store Net Contribution Margin: *${formatRp(primeCost.netContributionMarginRp)}* (*${primeCost.netContributionMarginPct}%* of Net)`
        );
      }

      lines.push(
        `────────────────────────`,
        `*3. KITCHEN SLA & CANCELLATION HYGIENE*`,
        `• Avg Prep Time: *${summary.avg_prep_time_minutes} min*`,
        `• SLA Breaches: *${summary.sla_breach_count}* (${summary.sla_breach_rate_pct}%) · Red Alerts (>20m): *${summary.red_alert_count}*`,
        `• Cancelled Tickets: *${summary.cancelled_orders_count}* (${summary.cancellation_rate_pct}% rate · Lost GMV: ${formatRp(summary.cancelled_gross_gmv)})`
      );

      if (topBrands.length > 0) {
        lines.push(`────────────────────────`, `*4. BRAND LEADERBOARD*`);
        topBrands.forEach((b, idx) => {
          const netPct = b.gmv > 0 ? ((b.net / b.gmv) * 100).toFixed(1) : "0";
          lines.push(
            `${idx + 1}. *${b.name}*: ${formatRp(b.gmv)} GMV | ${formatRp(b.net)} Net (${netPct}%) | ${b.orders} ord`
          );
        });
      }

      return lines.join("\n");
    }

    // Markdown format
    const mdLines: string[] = [
      `# F&B Operations Cockpit — EOD Executive Digest`,
      `- **Filter Scope**: ${filterLabel}`,
      `- **Transaction Window**: ${freshness.overallCoverage}`,
      `- **Klikit Delivery**: ${klikit.orderCount.toLocaleString()} orders (${klikit.lastOrderFormatted})`,
      `- **POS Majoo**: ${dineInPos.orderCount.toLocaleString()} orders (${dineInPos.lastOrderFormatted})`,
      `- **Absensi Majoo**: ${attendance ? `${attendance.orderCount.toLocaleString()} logs (${attendance.lastOrderFormatted})` : 'N/A'}`,
      `- **Finance (Bank)**: ${finance ? `${finance.orderCount.toLocaleString()} tx (${finance.lastOrderFormatted})` : 'N/A'}`,
      ``,
      `## 1. Executive Revenue & Realization`,
      `| Metric | Value | Benchmark / Delta |`,
      `| :--- | :--- | :--- |`,
      `| **Gross GMV** | ${formatRp(summary.total_gross_gmv)} | ${gmvDeltaStr || "Baseline"} |`,
      `| **Net Settlement** | ${formatRp(summary.total_net_payout)} | ${summary.net_realization_rate}% Realization |`,
      `| **Completed Orders** | ${summary.total_orders.toLocaleString()} tickets | AOV ${formatRp(summary.avg_order_value)}${ordersDeltaStr} |`,
      `| **Merchant Promo Burn** | ${formatRp(summary.total_merchant_promo_burn)} | ${summary.promo_burn_rate_pct}% of Gross GMV |`,
      `| **Kitchen SLA Breaches** | ${summary.sla_breach_count} (${summary.sla_breach_rate_pct}%) | Avg Prep: ${summary.avg_prep_time_minutes}m · ${summary.red_alert_count} Red Alerts |`,
      `| **Cancelled Orders** | ${summary.cancelled_orders_count} (${summary.cancellation_rate_pct}%) | Lost GMV: ${formatRp(summary.cancelled_gross_gmv)} |`,
    ];

    if (primeCost) {
      mdLines.push(
        ``,
        `## 2. Store P&L & Prime Cost Bridge (${primeCost.dateSpanLabel})`,
        `| P&L Line Item | Amount (IDR) | % of Net Revenue |`,
        `| :--- | :--- | :--- |`,
        `| **Net Realized Revenue** | **${formatRp(primeCost.netRevenue)}** | **100.0%** |`,
        `| Raw Food Cost (Theoretical BOM) | (${formatRp(primeCost.rawFoodCost)}) | ${primeCost.netRevenue > 0 ? ((primeCost.rawFoodCost / primeCost.netRevenue) * 100).toFixed(1) : 0}% |`,
        `| Packaging Cost (Dine-in + Delivery) | (${formatRp(primeCost.packagingCost)}) | ${primeCost.netRevenue > 0 ? ((primeCost.packagingCost / primeCost.netRevenue) * 100).toFixed(1) : 0}% |`,
        `| **Gross Margin After COGS** | **${formatRp(primeCost.grossMarginAfterCogs)}** | **${primeCost.grossMarginAfterCogsPct}%** |`,
        `| Net Store Labor (${primeCost.paidShiftsCount} shifts, ${primeCost.activeStaffCount} staff) | (${formatRp(primeCost.netLaborCost)}) | ${primeCost.laborPctOfNetRevenue}% |`,
        `| **Total Prime Cost (COGS + Labor)** | **(${formatRp(primeCost.primeCost)})** | **${primeCost.primeCostPctOfNetRevenue}% (${primeCost.primeCostStatus})** |`,
        `| **Store Net Contribution Margin** | **${formatRp(primeCost.netContributionMarginRp)}** | **${primeCost.netContributionMarginPct}%** |`
      );
    }

    if (topBrands.length > 0) {
      mdLines.push(
        ``,
        `## 3. Brand Performance Breakdown`,
        `| Brand | Orders | Gross GMV | Net Payout | Promo Burn | SLA Breaches |`,
        `| :--- | :---: | :---: | :---: | :---: | :---: |`
      );
      for (const b of topBrands) {
        mdLines.push(
          `| **${b.name}** | ${b.orders} | ${formatRp(b.gmv)} | ${formatRp(b.net)} | ${formatRp(b.promo)} | ${b.slaBreaches} |`
        );
      }
    }

    return mdLines.join("\n");
  }, [digestContext, digestFormat, freshness.overallCoverage, klikit, dineInPos, attendance, finance]);

  const handleCopyDigest = async () => {
    if (!generatedDigestText) return;
    try {
      await navigator.clipboard.writeText(generatedDigestText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleDownloadMarkdown = () => {
    if (!generatedDigestText) return;
    const blob = new Blob([generatedDigestText], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fnb-ops-eod-digest-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const streams = [
    {
      key: "klikit",
      icon: <ShoppingBag className="w-4 h-4" />,
      isSynced: isKlikitSynced,
      isLive: true,
      statusText: isKlikitSynced ? "LIVE PIPELINE" : "AWAITING CSV",
      title: klikit.sourceName,
      subtitle: `${klikit.channelType} · ${klikit.branchCoverage}`,
      activityLabel: "Last Transaction",
      activityValue: klikit.lastOrderFormatted,
      volumeText: isKlikitSynced
        ? `${klikit.orderCount.toLocaleString()} orders`
        : "0 orders",
      importedValue: klikit.lastImportedFormatted,
      fileText: klikit.sourceFile || "klikit_orders.csv",
      compactLabel: "Klikit",
      compactVolume: `${klikit.orderCount.toLocaleString()} ord`,
      compactPendingText: "Awaiting CSV",
      compactDate: klikit.lastOrderFormatted.split(",")[0],
      tooltip: `Klikit Delivery Aggregator\nTransaksi Terakhir: ${klikit.lastOrderFormatted}\nDiimpor: ${klikit.lastImportedFormatted}\nFile: ${klikit.sourceFile || "klikit_orders.csv"}`,
      footer: digestContext ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDigestOpen(true)}
            className="h-8 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium font-mono badge-sky hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>EOD Digest</span>
          </button>
          <Link
            href="/ingest"
            className="h-8 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium surface-well hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
          >
            <UploadCloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Upload</span>
          </Link>
        </div>
      ) : (
        <Link
          href="/ingest"
          className="h-8 w-full inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium surface-well hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
        >
          <UploadCloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>Upload CSV</span>
        </Link>
      ),
    },
    {
      key: "pos",
      icon: <UtensilsCrossed className="w-4 h-4" />,
      isSynced: isPosSynced,
      isLive: false,
      statusText: isPosSynced ? "SYNCED IN DB" : "AWAITING CSV",
      title: dineInPos.sourceName,
      subtitle: `${dineInPos.channelType} · ${dineInPos.branchCoverage}`,
      activityLabel: "Last Transaction",
      activityValue: dineInPos.lastOrderFormatted,
      volumeText: isPosSynced
        ? `${dineInPos.orderCount.toLocaleString()} orders`
        : "0 orders",
      importedValue: dineInPos.lastImportedFormatted,
      fileText: dineInPos.sourceFile || "Awaiting POS CSV drop",
      compactLabel: "POS Majoo",
      compactVolume: `${dineInPos.orderCount.toLocaleString()} ord`,
      compactPendingText: "Awaiting EOD",
      compactDate: dineInPos.lastOrderFormatted.split(",")[0],
      tooltip: `POS Majoo (Greenville Flagship)\nTransaksi Terakhir: ${dineInPos.lastOrderFormatted}\nDiimpor: ${dineInPos.lastImportedFormatted}\nFile: ${dineInPos.sourceFile || "majoo_pos.csv"}`,
      footer: (
        <Link
          href="/ingest"
          className="h-8 w-full inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium surface-well hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
        >
          <UploadCloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>Upload POS</span>
        </Link>
      ),
    },
    {
      key: "attendance",
      icon: <Users className="w-4 h-4" />,
      isSynced: isAttendanceSynced,
      isLive: false,
      statusText: isAttendanceSynced ? "SYNCED IN DB" : "AWAITING FILE",
      title: attendance?.sourceName || "Absensi Karyawan (Majoo)",
      subtitle: `${attendance?.channelType || "Presensi Karyawan & Fingerprint"} · ${attendance?.branchCoverage || "Tyfel Coffee Staff"}`,
      activityLabel: "Last Recorded",
      activityValue: attendance?.lastOrderFormatted || "Belum ada data",
      volumeText: isAttendanceSynced
        ? `${attendance.orderCount.toLocaleString()} logs`
        : "0 presensi",
      importedValue: attendance?.lastImportedFormatted || "Belum ada file",
      fileText: attendance?.sourceFile || "Awaiting attendance CSV",
      compactLabel: "Absensi",
      compactVolume: `${(attendance?.orderCount || 0).toLocaleString()} logs`,
      compactPendingText: "Awaiting File",
      compactDate: (attendance?.lastOrderFormatted || "").split(",")[0],
      tooltip: `Absensi Majoo (Karyawan Tyfel Coffee)\nPresensi Terakhir: ${attendance?.lastOrderFormatted || "Belum ada data"}\nDiimpor: ${attendance?.lastImportedFormatted || "N/A"}\nFile: ${attendance?.sourceFile || "majoo_attendance.csv"}`,
      footer: (
        <div className="grid grid-cols-2 gap-2">
          <Link
            href="/attendance"
            className="h-8 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium surface-well hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Payroll</span>
          </Link>
          <Link
            href="/ingest"
            className="h-8 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium surface-well hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
          >
            <UploadCloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Upload</span>
          </Link>
        </div>
      ),
    },
    {
      key: "finance",
      icon: <Landmark className="w-4 h-4" />,
      isSynced: isFinanceSynced,
      isLive: false,
      statusText: isFinanceSynced ? "SYNCED IN DB" : "AWAITING FILE",
      title: finance?.sourceName || "Finance & Mutasi Bank",
      subtitle: `${finance?.channelType || "BCA & Panin Bank"} · ${finance?.branchCoverage || "P&L & Cashflow"}`,
      activityLabel: "Last Recorded",
      activityValue: finance?.lastOrderFormatted || "Belum ada data",
      volumeText: isFinanceSynced
        ? `${finance.orderCount.toLocaleString()} mutasi`
        : "0 mutasi",
      importedValue: finance?.lastImportedFormatted || "Belum ada file",
      fileText: finance?.sourceFile || "Awaiting bank statement",
      compactLabel: "Finance",
      compactVolume: `${(finance?.orderCount || 0).toLocaleString()} tx`,
      compactPendingText: "Awaiting Mutasi",
      compactDate: (finance?.lastOrderFormatted || "").split(",")[0],
      tooltip: `Finance & Mutasi Bank (BCA & Panin)\nTransaksi Terakhir: ${finance?.lastOrderFormatted || "Belum ada data"}\nDiimpor: ${finance?.lastImportedFormatted || "N/A"}\nFile: ${finance?.sourceFile || "bank_statement"}`,
      footer: (
        <Link
          href="/finance"
          className="h-8 w-full inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[11px] sm:text-xs font-medium surface-well hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
        >
          <Landmark className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>Finance &amp; P&amp;L</span>
        </Link>
      ),
    },
  ];

  const renderCards = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
      {streams.map((card) => (
        <div
          key={card.key}
          className={`cockpit-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between h-full relative overflow-hidden ${
            card.isSynced ? "accent-bar-emerald" : "accent-bar-amber"
          }`}
        >
          {/* Zone 1: Top Status Row */}
          <div className="flex items-center justify-between gap-2">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                card.isSynced
                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                  : "bg-amber-500/10 text-amber-500 border-amber-500/20"
              }`}
            >
              {card.icon}
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold tracking-wide whitespace-nowrap shrink-0 ${
                card.isSynced ? "badge-emerald" : "badge-amber"
              }`}
            >
              {card.isSynced ? (
                <>
                  <span
                    className={`h-1.5 w-1.5 rounded-full bg-emerald-500 ${
                      card.isLive ? "animate-pulse" : ""
                    }`}
                  />
                  <span>{card.statusText}</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span>{card.statusText}</span>
                </>
              )}
            </span>
          </div>

          {/* Zone 2: Full-Width Title & Subtitle */}
          <div className="mt-3 mb-3.5 flex-1 min-w-0">
            <h3
              className="text-sm font-bold text-[var(--text-primary)] tracking-tight leading-snug truncate"
              title={card.title}
            >
              {card.title}
            </h3>
            <p
              className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed line-clamp-2 min-h-[2.5rem]"
              title={card.subtitle}
            >
              {card.subtitle}
            </p>
          </div>

          {/* Zone 3: Unified Divided Telemetry Well */}
          <div className="surface-well rounded-xl divide-y divide-[var(--border-subtle)] text-xs min-w-0">
            <div className="p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] min-w-0">
                  <Clock
                    className={`w-3.5 h-3.5 shrink-0 ${
                      card.isSynced ? "text-sky-500" : "text-amber-500"
                    }`}
                  />
                  <span className="truncate">{card.activityLabel}</span>
                </div>
                <span
                  className={`text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                    card.isSynced
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {card.volumeText}
                </span>
              </div>
              <div
                className={`mt-1 font-mono font-semibold text-xs tabular-nums truncate ${
                  card.isSynced ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                }`}
                title={card.activityValue}
              >
                {card.activityValue}
              </div>
            </div>

            <div className="p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <CalendarClock
                  className={`w-3.5 h-3.5 shrink-0 ${
                    card.isSynced ? "text-emerald-500" : "text-amber-500"
                  }`}
                />
                <span>Last Imported</span>
              </div>
              <div
                className={`mt-1 font-mono font-semibold text-xs tabular-nums truncate ${
                  card.isSynced
                    ? "text-[var(--text-primary)]"
                    : "text-amber-600 dark:text-amber-300"
                }`}
                title={card.importedValue}
              >
                {card.importedValue}
              </div>
              <div
                className="mt-0.5 text-[11px] font-mono text-[var(--text-muted)] truncate"
                title={card.fileText}
              >
                {card.fileText}
              </div>
            </div>
          </div>

          {/* Zone 4: Dedicated Bottom Action Footer */}
          <div className="mt-3.5 pt-3 border-t border-[var(--border-subtle)]">
            {card.footer}
          </div>
        </div>
      ))}
    </div>
  );

  if (compact) {
    return (
      <>
        <div className="cockpit-panel rounded-2xl p-3 sm:p-3.5 text-xs shadow-sm">
          {/* Single-Row Header Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="font-mono uppercase text-xs tracking-wider font-semibold text-[var(--text-secondary)]">
                  Data Streams
                </span>
              </div>

              <span className="surface-well px-2 py-0.5 rounded-md text-[11px] font-mono text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                {syncedCount}/4 Synced
              </span>

              {itemCoverage && (
                <div className="inline-flex items-center gap-1.5 surface-well px-2.5 py-0.5 rounded-md text-[11px] font-mono whitespace-nowrap">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      coveragePct >= 95 ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  <span className="text-[var(--text-secondary)]">BOM Link:</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      coveragePct >= 95
                        ? "text-emerald-600 dark:text-emerald-300"
                        : "text-amber-600 dark:text-amber-300"
                    }`}
                  >
                    {coveragePct}%
                  </span>
                </div>
              )}

              {freshness.gaps && freshness.gaps.totalMissingCount > 0 && (
                <Link
                  href="/ingest#gap-detector"
                  className="inline-flex items-center gap-1.5 badge-amber px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                  title={freshness.gaps.streams
                    .filter((s) => s.missingDays.length > 0)
                    .map((s) => `${s.streamLabel}: ${s.missingDays.length} hari kosong (${s.missingDays.slice(0, 3).join(", ")}${s.missingDays.length > 3 ? "..." : ""})`)
                    .join("\n")}
                >
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span>
                    {freshness.gaps.streams.filter((s) => s.missingDays.length > 0).length} Stream Gaps
                  </span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold surface-well border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
                title={
                  isExpanded
                    ? "Sembunyikan kartu detail data streams"
                    : "Tampilkan detail lengkap 4 stream data (Klikit, POS Majoo, Absensi, Finance)"
                }
              >
                <span>{isExpanded ? "Tutup" : "Detail"}</span>
                {isExpanded ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {digestContext && (
                <button
                  type="button"
                  onClick={() => setDigestOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg badge-sky hover:opacity-90 font-mono font-semibold transition-opacity text-xs cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>EOD Digest</span>
                </button>
              )}

              <Link
                href="/ingest"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg badge-emerald hover:opacity-90 font-medium transition-opacity text-xs whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5 shrink-0" />
                <span>Drop CSV</span>
              </Link>
            </div>
          </div>

          {/* Collapsed 4-Column Telemetry Strip */}
          {!isExpanded && (
            <div className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
              {streams.map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setIsExpanded(true)}
                  title={pill.tooltip}
                  className="surface-well hover:bg-[var(--bg-hover)] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {pill.isSynced && pill.isLive ? (
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                    ) : (
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          pill.isSynced ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                    )}
                    <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                      {pill.compactLabel}
                    </span>
                  </div>

                  {pill.isSynced ? (
                    <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                        {pill.compactVolume}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        · {pill.compactDate}
                      </span>
                    </div>
                  ) : (
                    <span className="font-mono text-[10px] badge-amber px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                      {pill.compactPendingText}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {isExpanded && (
          <div className="mt-3">
            {renderCards()}
          </div>
        )}

        {digestOpen && digestContext && (
          <EodDigestModal
            onClose={() => setDigestOpen(false)}
            digestFormat={digestFormat}
            setDigestFormat={setDigestFormat}
            text={generatedDigestText}
            copied={copied}
            onCopy={handleCopyDigest}
            onDownload={handleDownloadMarkdown}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-3.5">
      {renderCards()}

      {/* Track A: Order-to-Item Coverage & Reconciliation Audit Banner */}
      {itemCoverage && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            orphanCount === 0 ? "badge-emerald" : "badge-amber"
          }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            {orphanCount === 0 ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="leading-relaxed text-[var(--text-primary)]">
              <strong className="font-semibold font-mono">
                Order-to-Item BOM Reconciliation ({coveragePct}% Coverage):
              </strong>{" "}
              <span className="font-mono font-bold">
                {itemCoverage.ordersWithItems.toLocaleString()}
              </span>{" "}
              of{" "}
              <span className="font-mono font-bold">
                {itemCoverage.totalOrders.toLocaleString()}
              </span>{" "}
              orders have full SKU line-item breakdowns (
              {itemCoverage.totalItemRows.toLocaleString()} item rows ·{" "}
              {itemCoverage.totalUnitsSold.toLocaleString()} units sold).
              {orphanCount > 0 && (
                <span className="ml-1">
                  · <strong>{orphanCount.toLocaleString()} delivery orders</strong> are awaiting
                  their matching Klikit Items CSV export.
                </span>
              )}
            </div>
          </div>

          <Link
            href="/ingest"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-[var(--text-primary)] font-mono text-[11px] font-semibold shrink-0 transition-colors self-start sm:self-auto"
          >
            <span>Reconciliation Audit</span>
            <UploadCloud className="w-3.5 h-3.5 text-emerald-500" />
          </Link>
        </div>
      )}

      {digestOpen && digestContext && (
        <EodDigestModal
          onClose={() => setDigestOpen(false)}
          digestFormat={digestFormat}
          setDigestFormat={setDigestFormat}
          text={generatedDigestText}
          copied={copied}
          onCopy={handleCopyDigest}
          onDownload={handleDownloadMarkdown}
        />
      )}
    </div>
  );
}

function EodDigestModal({
  onClose,
  digestFormat,
  setDigestFormat,
  text,
  copied,
  onCopy,
  onDownload,
}: {
  onClose: () => void;
  digestFormat: "whatsapp" | "markdown";
  setDigestFormat: (f: "whatsapp" | "markdown") => void;
  text: string;
  copied: boolean;
  onCopy: () => void;
  onDownload: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="cockpit-panel rounded-2xl border border-[var(--border-strong)] shadow-2xl w-full max-w-2xl overflow-hidden bg-[var(--bg-surface)]">
        <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between gap-3 bg-[var(--bg-elevated)]/60">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded badge-sky font-semibold">
              Track 5 · Executive Telemetry Export
            </span>
            <h3 className="text-base font-bold text-[var(--text-primary)] mt-1">
              1-Click EOD Operational &amp; P&amp;L Digest
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Ready-to-share daily flash report for WhatsApp management groups or Markdown board notes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-mono border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDigestFormat("whatsapp")}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer transition-colors ${
                  digestFormat === "whatsapp"
                    ? "badge-emerald"
                    : "surface-well text-[var(--text-secondary)]"
                }`}
              >
                WhatsApp / Telegram Brief
              </button>
              <button
                type="button"
                onClick={() => setDigestFormat("markdown")}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer transition-colors ${
                  digestFormat === "markdown"
                    ? "badge-sky"
                    : "surface-well text-[var(--text-secondary)]"
                }`}
              >
                Markdown Report (.md)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied to Clipboard!" : "Copy Digest"}</span>
              </button>
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold surface-well hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-default)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
              </button>
            </div>
          </div>

          <pre className="surface-well rounded-xl p-4 text-xs font-mono text-[var(--text-primary)] whitespace-pre-wrap overflow-y-auto max-h-[52vh] border border-[var(--border-subtle)] leading-relaxed">
            {text}
          </pre>
        </div>
      </div>
    </div>
  );
}
