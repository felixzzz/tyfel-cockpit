export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortRupiah(amount: number): string {
  if (Math.abs(amount) >= 1_000_000_000) {
    return `Rp ${(amount / 1_000_000_000).toFixed(2)}B`;
  }
  if (Math.abs(amount) >= 1_000_000) {
    return `Rp ${(amount / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(amount) >= 1_000) {
    return `Rp ${(amount / 1_000).toFixed(0)}k`;
  }
  return formatRupiah(amount);
}

export const PALETTE = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#f97316",
  "#06b6d4",
  "#6366f1",
];

export type FinanceTab =
  | "pnl"
  | "cashflow"
  | "reconciliation"
  | "statements"
  | "transactions"
  | "rules";

export interface FinanceCategoryItem {
  id: string;
  name: string;
  type: string;
  description: string;
  subcategories: string[];
}

export interface FinanceTransactionItem {
  tx_id: string;
  tx_date: string;
  bank_name: string;
  account_number: string;
  tx_type: string;
  amount: number;
  balance: number;
  category: string;
  subcategory?: string;
  description: string;
  is_manual_override?: boolean;
  rule_matched?: string;
  [key: string]: unknown;
}

export interface FinanceUploadResult {
  status: string;
  fileName: string;
  bankName?: string;
  period?: string;
  txCount?: number;
  totalCr?: number;
  totalDb?: number;
  message?: string;
}
