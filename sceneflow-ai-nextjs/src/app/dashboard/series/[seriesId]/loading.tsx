export default function SeriesLoading() {
  return (
    <div className="min-h-[60vh] w-full flex items-center justify-center bg-slate-950">
      <div className="flex flex-col items-center gap-3 text-slate-400">
        <div className="h-10 w-10 rounded-full border-2 border-slate-800 border-t-amber-400 animate-spin" />
        <p className="text-sm">Loading Series Room…</p>
      </div>
    </div>
  )
}
