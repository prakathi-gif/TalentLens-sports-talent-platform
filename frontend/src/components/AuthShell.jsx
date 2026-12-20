// Frame for the log-in and sign-up pages: a colourful brand panel next to the form.
import Logo from "./Logo";

const POINTS = [
  "AI counts every rep and checks your form",
  "Fair percentiles by age group and gender",
  "Only verified coaches see athletes' data",
];

export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl md:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-ink p-8 text-white md:block">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-orange-500/25 blur-3xl" />
        <div className="relative flex h-full flex-col">
          <Logo className="h-11 w-11" />
          <h2 className="mt-8 text-3xl font-extrabold leading-tight">
            Your talent, <span className="gradient-text">measured fairly.</span>
          </h2>
          <ul className="mt-6 space-y-3 text-sm text-slate-300">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-2">
                <span className="text-emerald-400">✓</span> {p}
              </li>
            ))}
          </ul>
          <p className="mt-auto pt-10 text-xs text-slate-500">AI sports talent assessment</p>
        </div>
      </aside>

      <div className="p-6 sm:p-10">
        <h1 className="page-title">{title}</h1>
        <p className="mb-6 text-sm text-slate-500">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}
