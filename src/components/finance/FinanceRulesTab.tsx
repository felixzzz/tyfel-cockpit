"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import type { FinanceCategoryItem } from "./types";

interface FinanceRulesTabProps {
  categories: FinanceCategoryItem[];
}

export function FinanceRulesTab({ categories }: FinanceRulesTabProps) {
  return (
    <div className="space-y-4">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 shadow-sm space-y-3">
        <h3 className="text-base font-semibold flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-500" />
          <span>Automated Categorization Rules Dictionary</span>
        </h3>
        <p className="text-xs text-[var(--text-muted)]">
          When bank statements are parsed, transactions are automatically categorized based on these keyword patterns.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/30 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-main)]">{cat.name}</span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    cat.type === "REVENUE"
                      ? "bg-emerald-500/15 text-emerald-600"
                      : cat.type === "COGS"
                      ? "bg-rose-500/15 text-rose-600"
                      : cat.type === "OPEX"
                      ? "bg-amber-500/15 text-amber-600"
                      : "bg-purple-500/15 text-purple-600"
                  }`}
                >
                  {cat.type}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{cat.description}</p>
              <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]/40">
                <div className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">
                  Subcategories:
                </div>
                <div className="flex flex-wrap gap-1">
                  {cat.subcategories.map((sub: string, sIdx: number) => (
                    <span
                      key={sIdx}
                      className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[10px] border border-[var(--border-subtle)]/50"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
