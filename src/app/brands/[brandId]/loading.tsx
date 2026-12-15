export default function BrandDetailLoading() {
  return (
    <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1560px] mx-auto animate-pulse">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2.5">
          <div className="h-4 w-32 rounded-lg bg-[var(--bg-surface-3)]" />
          <div className="h-8 w-72 rounded-xl bg-[var(--bg-surface-3)]" />
          <div className="h-4 w-96 max-w-full rounded-lg bg-[var(--bg-surface-2)]" />
        </div>
        <div className="h-10 w-44 rounded-xl bg-[var(--bg-surface-3)]" />
      </div>

      <div className="h-16 rounded-2xl cockpit-panel bg-[var(--bg-surface-2)]" />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl cockpit-panel bg-[var(--bg-surface-2)]" />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-80 rounded-2xl cockpit-panel bg-[var(--bg-surface-2)]" />
        <div className="h-80 rounded-2xl cockpit-panel bg-[var(--bg-surface-2)]" />
      </div>
    </main>
  );
}
