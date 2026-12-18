// Shows an athlete's badges. Earned badges are in colour; locked ones are grey,
// so the athlete can see what to aim for next.
import { formatDate } from "./ui";

export default function Badges({ badges, compact = false }) {
  if (!badges) return null;
  const earned = badges.filter((b) => b.earned).length;

  return (
    <div>
      <p className="mb-2 text-sm text-slate-500">
        {earned} of {badges.length} badges earned
      </p>
      <ul className={`grid gap-2 ${compact ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-2 sm:grid-cols-3"}`}>
        {badges.map((b) => (
          <li
            key={b.id}
            title={b.description}
            className={`rounded-xl border p-3 text-center ${b.earned ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50 opacity-60 grayscale"}`}
          >
            <div className="text-2xl">{b.icon}</div>
            <p className="text-sm font-semibold">{b.name}</p>
            {!compact && (
              <p className="text-xs text-slate-500">{b.earned ? `Earned ${formatDate(b.earnedAt)}` : b.description}</p>
            )}
            {compact && !b.earned && <p className="text-xs text-slate-400">Locked</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
