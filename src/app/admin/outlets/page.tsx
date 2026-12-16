'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Plus,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Warehouse,
  Tag,
} from 'lucide-react';

interface OutletRecord {
  outletId: string;
  name: string;
  code: string;
  address: string;
  isCentralKitchen: boolean;
  isActive: boolean;
  aliases: string[];
}

interface BranchMetric {
  branch: string;
  orders: number;
  gross_revenue: number;
  net_payout: number;
  sla_breaches: number;
}

export default function AdminOutletsPage() {
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [metrics, setMetrics] = useState<BranchMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [aliasesInput, setAliasesInput] = useState('');
  const [isCentralKitchen, setIsCentralKitchen] = useState(false);
  const [saving, setSaving] = useState(false);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/outlets?metrics=1');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load outlets');
      setOutlets(data.outlets || []);
      setMetrics(data.branchMetrics || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load outlets');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const aliases = aliasesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/admin/outlets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code, address, isCentralKitchen, aliases }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save outlet');
      setStatusMsg(`Saved outlet "${data.outlet.name}" (${data.outlet.outletId}).`);
      setName('');
      setCode('');
      setAddress('');
      setAliasesInput('');
      setIsCentralKitchen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(outletId: string) {
    if (!confirm(`Delete outlet ${outletId}?`)) return;
    const res = await fetch(`/api/admin/outlets?outletId=${encodeURIComponent(outletId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadData();
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] p-6 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/users"
              className="p-2 rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-default)] hover:border-[var(--accent-primary)] transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-xl font-bold flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[var(--accent-primary)]" />
                Multi-Outlet Governance
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Canonical outlet registry, POS/aggregator alias mapping, and branch telemetry
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--bg-surface-1)] border border-[var(--border-default)] hover:border-[var(--accent-primary)]"
          >
            Back to Cockpit
          </Link>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSave}
            className="p-5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-default)] space-y-4 h-fit"
          >
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
              Register / Update Outlet
            </h2>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Outlet Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Kemang"
                required
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-default)] text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Short Code</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. KMG"
                required
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-default)] text-xs uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Address / Zone</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jakarta Selatan"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-default)] text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                Raw Source Aliases (comma-separated)
              </label>
              <input
                value={aliasesInput}
                onChange={(e) => setAliasesInput(e.target.value)}
                placeholder="Herbox Kemang, Tyfel Kemang"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-default)] text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={isCentralKitchen}
                onChange={(e) => setIsCentralKitchen(e.target.checked)}
              />
              Central Kitchen / Commissary
            </label>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Outlet'}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-4">
            <div className="p-5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-default)]">
              <h2 className="text-sm font-semibold mb-3">Registered Outlets ({outlets.length})</h2>
              {loading ? (
                <p className="text-xs text-[var(--text-muted)]">Loading outlets...</p>
              ) : (
                <div className="space-y-3">
                  {outlets.map((o) => (
                    <div
                      key={o.outletId}
                      className="p-4 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-default)] flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold">{o.name}</span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[var(--bg-surface-1)] border border-[var(--border-default)]">
                            {o.code} · {o.outletId}
                          </span>
                          {o.isCentralKitchen && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] bg-amber-500/15 text-amber-300 flex items-center gap-1">
                              <Warehouse className="w-3 h-3" /> Central Kitchen
                            </span>
                          )}
                        </div>
                        {o.address && <p className="text-xs text-[var(--text-muted)]">{o.address}</p>}
                        {o.aliases.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            <Tag className="w-3 h-3 text-[var(--text-muted)]" />
                            {o.aliases.map((a) => (
                              <span
                                key={a}
                                className="px-2 py-0.5 rounded-md text-[10px] bg-[var(--bg-surface-1)] text-[var(--text-secondary)]"
                              >
                                {a}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => handleDelete(o.outletId)}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10"
                        title="Delete outlet"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {metrics.length > 0 && (
              <div className="p-5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-default)]">
                <h2 className="text-sm font-semibold mb-3">Outlet Revenue & SLA Benchmark</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-default)]">
                        <th className="pb-2">Branch (Raw)</th>
                        <th className="pb-2 text-right">Orders</th>
                        <th className="pb-2 text-right">Gross Revenue</th>
                        <th className="pb-2 text-right">Net Payout</th>
                        <th className="pb-2 text-right">SLA Breaches</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-default)]">
                      {metrics.map((m) => (
                        <tr key={m.branch}>
                          <td className="py-2 font-medium">{m.branch}</td>
                          <td className="py-2 text-right">{m.orders.toLocaleString('id-ID')}</td>
                          <td className="py-2 text-right">
                            Rp {Math.round(m.gross_revenue).toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 text-right">
                            Rp {Math.round(m.net_payout).toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 text-right">{m.sla_breaches}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
