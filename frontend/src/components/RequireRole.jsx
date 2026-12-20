// Page guard (a "protected route"):
// - not logged in       -> log-in page (and come back here afterwards)
// - logged in, wrong role -> your own home page
// - athlete without a profile yet -> profile page first
// - coach whose ID the admin hasn't verified yet -> verification page only
// The backend checks the same rules again; this only decides what to SHOW.
import { Navigate, Outlet, useLocation } from "react-router";
import { homePath, useSession } from "../context/SessionContext";

export default function RequireRole({ role }) {
  const { session } = useSession();
  const location = useLocation();

  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (session.role !== role) return <Navigate to={homePath(session)} replace />;

  if (role === "athlete" && !session.athleteId && location.pathname !== "/athlete/profile") {
    return <Navigate to="/athlete/profile" replace />;
  }
  if (role === "coach" && session.coachStatus !== "verified" && location.pathname !== "/coach/verify") {
    return <Navigate to="/coach/verify" replace />;
  }
  return <Outlet />;
}
