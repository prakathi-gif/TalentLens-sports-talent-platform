// Only show the child pages if the user picked this role; otherwise go to the start page.
// An athlete without a profile yet is sent to the profile page first.
import { Navigate, Outlet, useLocation } from "react-router";
import { useSession } from "../context/SessionContext";

export default function RequireRole({ role }) {
  const { session } = useSession();
  const location = useLocation();

  if (!session || session.role !== role) return <Navigate to="/" replace />;

  if (role === "athlete" && !session.athleteId && location.pathname !== "/athlete/profile") {
    return <Navigate to="/athlete/profile" replace />;
  }
  return <Outlet />;
}
