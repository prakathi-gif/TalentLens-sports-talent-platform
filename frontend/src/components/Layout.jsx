// Page frame: top bar with logo + navigation, then the current page, then a footer.
// The home page ("/") uses the full width for its big sections; other pages sit in a column.
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useSession } from "../context/SessionContext";
import Logo from "./Logo";

const ATHLETE_LINKS = [
  { to: "/athlete/tests", label: "Take a test", icon: "🏃" },
  { to: "/athlete/history", label: "History", icon: "📈" },
  { to: "/athlete/profile", label: "Profile", icon: "👤" },
];

const COACH_LINKS = [
  { to: "/coach/leaderboard", label: "Leaderboard", icon: "🏆" },
  { to: "/coach/shortlist", label: "Shortlist", icon: "⭐" },
  { to: "/coach/analytics", label: "Analytics", icon: "📊" },
  { to: "/coach/reviews", label: "Review", icon: "🛡️" },
];

// "Ravi Kumar" -> "RK"
const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

export default function Layout() {
  const { session, logout } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const fullWidth = pathname === "/";
  let links = [];
  if (session?.role === "athlete" && session.athleteId) links = ATHLETE_LINKS;
  if (session?.role === "coach" && session.coachStatus === "verified") links = COACH_LINKS;

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-lg font-extrabold tracking-tight text-slate-900">
              Talent<span className="text-teal-600">Lens</span>
            </span>
          </Link>

          <nav className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto px-1 sm:order-none sm:ml-6 sm:w-auto">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <span aria-hidden="true">{link.icon}</span>
                {link.label}
              </NavLink>
            ))}
          </nav>

          {!session && (
            <div className="ml-auto flex items-center gap-2 text-sm">
              <Link to="/login" className="rounded-full px-4 py-2 font-semibold text-slate-700 hover:bg-slate-100">
                Log in
              </Link>
              <Link to="/register" className="btn-primary rounded-full! px-4! py-2! text-sm">
                Get started
              </Link>
            </div>
          )}

          {session && (
            <div className="ml-auto flex items-center gap-3 text-sm">
              <div className="hidden items-center gap-2.5 sm:flex">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-linear-to-br from-orange-400 to-rose-500 text-xs font-bold text-white">
                  {initials(session.name)}
                </span>
                <span className="leading-tight">
                  <span className="block font-semibold text-slate-800">{session.name}</span>
                  <span className="flex items-center gap-1 text-xs capitalize text-slate-500">
                    {session.role}
                    {session.role === "coach" && session.coachStatus === "verified" && (
                      <span className="rounded-full bg-emerald-100 px-1.5 py-px text-[10px] font-bold normal-case text-emerald-700">✓ Verified</span>
                    )}
                  </span>
                </span>
              </div>
              <button onClick={handleLogout} className="rounded-full border border-slate-200 px-3.5 py-1.5 font-semibold text-slate-600 hover:bg-slate-100">
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <main key={pathname} className={`fade-up flex-1 ${fullWidth ? "" : "mx-auto w-full max-w-5xl px-4 py-8"}`}>
        <Outlet />
      </main>

      <footer className="border-t border-slate-200/70 bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row">
          <span className="flex items-center gap-2">
            <Logo className="h-5 w-5" /> TalentLens · AI sports talent assessment
          </span>
          <span>Find talent, anywhere.</span>
        </div>
      </footer>
    </div>
  );
}
