"use client";

import React from "react";
import {
  UploadCloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import type { FinancialStatementReport } from "@/lib/finance";
import { formatRupiah, formatShortRupiah, type FinanceUploadResult } from "./types";

interface FinanceStatementsTabProps {
  report: FinancialStatementReport | null;
  uploadBank: "auto" | "BCA" | "Panin";
  setUploadBank: (bank: "auto" | "BCA" | "Panin") => void;
  uploadFiles: File[];
  setUploadFiles: (files: File[]) => void;
  uploading: boolean;
  uploadResults: FinanceUploadResult[] | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileUpload: (e: React.FormEvent) => void;
  reseeding: boolean;
  onReseed: () => void;
}

export function FinanceStatementsTab({
  report,
  uploadBank,
  setUploadBank,
  uploadFiles,
  setUploadFiles,
  uploading,
  uploadResults,
  fileInputRef,
  onFileUpload,
  reseeding,
  onReseed,
}: FinanceStatementsTabProps) {
  const handleFileUpload = onFileUpload;
  const handleReseed = onReseed;
  return (
        <div className="space-y-6">
          {/* Bank Uploader Card */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="font-semibold text-base flex items-center gap-2">
                  <UploadCloud className="w-5 h-5 text-blue-500" />
                  <span>Upload Bank Statements (BCA & Panin)</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Directly ingest PDF e-statements or CSV exports from BCA (KlikBCA / myBCA) and Panin Bank
                </p>
              </div>

              {/* Bank selector toggle */}
              <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface-2)] rounded-lg text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setUploadBank("auto")}
                  className={`px-3 py-1 rounded-md transition ${uploadBank === "auto" ? "bg-[var(--bg-surface)] shadow text-blue-600 dark:text-blue-400 font-semibold" : "text-[var(--text-muted)]"}`}
                >
                  Auto-Detect
                </button>
                <button
                  type="button"
                  onClick={() => setUploadBank("BCA")}
                  className={`px-3 py-1 rounded-md transition ${uploadBank === "BCA" ? "bg-[var(--bg-surface)] shadow text-blue-600 dark:text-blue-400 font-semibold" : "text-[var(--text-muted)]"}`}
                >
                  BCA
                </button>
                <button
                  type="button"
                  onClick={() => setUploadBank("Panin")}
                  className={`px-3 py-1 rounded-md transition ${uploadBank === "Panin" ? "bg-[var(--bg-surface)] shadow text-blue-600 dark:text-blue-400 font-semibold" : "text-[var(--text-muted)]"}`}
                >
                  Panin Bank
                </button>
              </div>
            </div>

            <form onSubmit={handleFileUpload} className="space-y-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[var(--border-subtle)] hover:border-blue-500/50 rounded-xl p-8 text-center cursor-pointer transition bg-[var(--bg-surface-2)]/20 hover:bg-[var(--bg-surface-2)]/40 space-y-2"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.csv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) {
                      setUploadFiles(Array.from(e.target.files));
                    }
                  }}
                />
                <div className="w-12 h-12 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold">
                  Click or drag files here to upload bank statements
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  Supports BCA & Panin Bank • Formats: PDF (Rekening Koran) & CSV exports
                </div>
                {uploadFiles.length > 0 && (
                  <div className="pt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {uploadFiles.length} file(s) selected: {uploadFiles.map((f) => f.name).join(", ")}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <div className="text-xs text-[var(--text-muted)]">
                  Statements are automatically parsed, categorized, and reconciled against account balance headers.
                </div>
                <button
                  type="submit"
                  disabled={uploadFiles.length === 0 || uploading}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition"
                >
                  {uploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                  <span>{uploading ? "Parsing Statement..." : "Process & Categorize"}</span>
                </button>
              </div>
            </form>

            {/* Upload results audit */}
            {uploadResults && (
              <div className="p-4 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] space-y-2 text-xs">
                <div className="font-semibold text-sm">Upload Result:</div>
                {uploadResults.map((res, idx) => (
                  <div key={idx} className="flex items-center justify-between py-1 border-b border-[var(--border-subtle)]/40 last:border-0">
                    <div className="flex items-center gap-2">
                      {res.status === "SUCCESS" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500" />
                      )}
                      <span className="font-medium">{res.fileName}</span>
                      <span className="text-[var(--text-muted)]">({res.bankName} • {res.period})</span>
                    </div>
                    <div>
                      {res.status === "SUCCESS" ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                          {res.txCount ?? 0} transactions parsed (CR: {formatShortRupiah(res.totalCr ?? 0)} | DB: {formatShortRupiah(res.totalDb ?? 0)})
                        </span>
                      ) : (
                        <span className="text-rose-500">{res.message}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reconciled Bank Statements Summary */}
          {report && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h3 className="text-base font-semibold">Active Bank Accounts & Reconciliation Status</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Verification of Starting Balance + Credits - Debits == Ending Balance (BCA & Panin Bank)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReseed}
                  disabled={reseeding}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-3)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] shadow-sm transition"
                  title="Resync statements from data/bank_statements"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${reseeding ? "animate-spin text-blue-500" : "text-blue-500"}`} />
                  <span>{reseeding ? "Resyncing..." : "Reseed Verified Archive (July-Sept)"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.accountBalances.map((acc, i) => (
                  <div
                    key={i}
                    className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/40 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold text-xs">
                          {acc.bankName}
                        </div>
                        <div>
                          <div className="font-semibold text-sm">{acc.bankName} - {acc.accountNumber}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{acc.accountName} • Period {acc.period}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {acc.isReconciled ? (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Reconciled</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded-full">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Unbalanced</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-[var(--border-subtle)]">
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)] uppercase">Starting Balance</div>
                        <div className="font-mono font-medium">{formatRupiah(acc.startingBalance)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)] uppercase">Ending Balance</div>
                        <div className="font-mono font-medium">{formatRupiah(acc.endingBalance)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-emerald-600 uppercase">Total Inflow (CR)</div>
                        <div className="font-mono font-medium text-emerald-600">+{formatRupiah(acc.totalCr)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-rose-500 uppercase">Total Outflow (DB)</div>
                        <div className="font-mono font-medium text-rose-500">-{formatRupiah(acc.totalDb)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
  );
}
