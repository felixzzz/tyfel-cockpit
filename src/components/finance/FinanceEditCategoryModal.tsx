"use client";

import React from "react";
import { RefreshCw, X } from "lucide-react";
import { formatRupiah, type FinanceCategoryItem, type FinanceTransactionItem } from "./types";

interface FinanceEditCategoryModalProps {
  editingTx: FinanceTransactionItem | null;
  categories: FinanceCategoryItem[];
  selectedCat: string;
  selectedSub: string;
  applyToSimilar: boolean;
  savingCategory: boolean;
  onClose: () => void;
  onSelectCat: (cat: string) => void;
  onSelectSub: (sub: string) => void;
  onToggleApplyToSimilar: (val: boolean) => void;
  onSave: () => void;
}

export function FinanceEditCategoryModal({
  editingTx,
  categories,
  selectedCat,
  selectedSub,
  applyToSimilar,
  savingCategory,
  onClose,
  onSelectCat,
  onSelectSub,
  onToggleApplyToSimilar,
  onSave,
}: FinanceEditCategoryModalProps) {
  if (!editingTx) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl max-w-lg w-full p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <h3 className="font-semibold text-sm">Recategorize Transaction</h3>
          <button
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-lg bg-[var(--bg-surface-2)] space-y-1">
            <div className="text-[11px] text-[var(--text-muted)]">
              {editingTx.tx_date} • {editingTx.bank_name}
            </div>
            <div className="font-semibold text-[var(--text-main)]">{editingTx.description}</div>
            <div className="font-mono text-sm font-bold text-blue-600">
              {formatRupiah(editingTx.amount)} ({editingTx.tx_type})
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
              Accounting Category
            </label>
            <select
              value={selectedCat}
              onChange={(e) => {
                onSelectCat(e.target.value);
                const def = categories.find((c) => c.name === e.target.value);
                onSelectSub(def?.subcategories?.[0] || "");
              }}
              className="w-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] rounded-lg p-2 text-xs"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.type}: {c.name}
                </option>
              ))}
            </select>
          </div>

          {selectedCat && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                Subcategory
              </label>
              <select
                value={selectedSub}
                onChange={(e) => onSelectSub(e.target.value)}
                className="w-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] rounded-lg p-2 text-xs"
              >
                {categories
                  .find((c) => c.name === selectedCat)
                  ?.subcategories.map((s: string, idx: number) => (
                    <option key={idx} value={s}>
                      {s}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={applyToSimilar}
              onChange={(e) => onToggleApplyToSimilar(e.target.checked)}
              className="rounded text-blue-600"
            />
            <span className="text-[11px] text-[var(--text-muted)]">
              Apply to all similar existing and future transactions (creates auto-rule)
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-2)] transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={savingCategory}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            {savingCategory && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Category</span>
          </button>
        </div>
      </div>
    </div>
  );
}
