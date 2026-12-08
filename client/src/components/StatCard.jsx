export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'blue',
}) {
  const accentStyles = {
    blue: 'from-blue-600 to-indigo-600 text-white',
    navy: 'from-slate-800 to-slate-900 text-white',
    violet: 'from-indigo-600 to-violet-600 text-white',
    emerald: 'from-emerald-600 to-teal-600 text-white',
  }[accent] || 'from-blue-600 to-indigo-600 text-white';

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-blue-200 hover:shadow-md">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            {title}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
          )}
        </div>
        {Icon && (
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${accentStyles} shadow-sm`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
