// Page frame: top bar with logo + navigation, then the current page.
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useSession } from "../context/SessionContext";

const ATHLETE_LINKS = [
  { to: "/athlete/tests", label: "Take a test" },
  { to: "/athlete/history", label: "History" },
  { to: "/athlete/profile", label: "Profile" },
];

const COACH_LINKS = [
  { to: "/coach/leaderboard", label: "Leaderboard" },
  { to: "/coach/shortlist", label: "Shortlist" },
  { to: "/coach/analytics", label: "Analytics" },
  { to: "/coach/reviews", label: "Review" },
];

export default function Layout() {
  const { session, logout } = useSession();
  const navigate = useNavigate();
  let links = [];
  if (session?.role === "athlete" && session.athleteId) links = ATHLETE_LINKS;
  if (session?.role === "coach" && session.coachStatus === "verified") links = COACH_LINKS;

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-teal-800">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal-700 text-white">TL</span>
            TalentLens
          </Link>

          <nav className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:ml-4 sm:w-auto">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${
                    isActive ? "bg-teal-50 text-teal-800" : "text-slate-600 hover:bg-slate-100"
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {!session && (
            <div className="ml-auto flex items-center gap-2 text-sm">
              <Link to="/login" className="rounded-lg px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100">
                Log in
              </Link>
              <Link to="/register" className="rounded-lg bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800">
                Sign up
              </Link>
            </div>
          )}

          {session && (
            <div className="ml-auto flex items-center gap-3 text-sm">
              <span className="hidden text-slate-500 sm:inline">
                {session.name} · <span className="capitalize">{session.role}</span>
                {session.role === "coach" && session.coachStatus === "verified" && (
                  <span className="ml-1 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">✓ Verified</span>
                )}
              </span>
              <button onClick={handleLogout} className="rounded-lg px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100">
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
