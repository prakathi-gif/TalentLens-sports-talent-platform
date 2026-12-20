// Opened from the link in the coach's official email: /coach/verify-email?token=...
// Works without logging in (the secret code in the link is the proof).
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api/client";
import { ErrorMessage, Loading } from "../../components/ui";
import { useSession } from "../../context/SessionContext";

export default function CoachEmailConfirmPage() {
  const [params] = useSearchParams();
  const { session, updateUser } = useSession();
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const sent = useRef(false); // the link works only once: never send it twice

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    api
      .confirmCoachEmail(params.get("token") || "")
      .then((data) => {
        setDone(data);
        if (session?.role === "coach") updateUser({ coachStatus: data.status });
      })
      .catch(setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <ErrorMessage error={error} />
        <Link to="/coach/verify" className="btn-secondary">Back to coach verification</Link>
      </div>
    );
  }
  if (!done) return <Loading text="Checking your link..." />;

  if (done.status !== "verified") {
    return (
      <div className="card mx-auto max-w-lg space-y-3 border-sky-200 bg-sky-50">
        <p className="text-lg font-bold text-sky-900">✓ Email confirmed: {done.workEmail}</p>
        <p className="text-sm text-sky-900">
          This is a government email, so the admin will quickly check that you are a coach. You can then see athletes.
        </p>
        <Link to={session?.role === "coach" ? "/coach/verify" : "/login"} className="btn-secondary">
          {session?.role === "coach" ? "See my verification status" : "Log in"}
        </Link>
      </div>
    );
  }

  return (
    <div className="card mx-auto max-w-lg space-y-3 border-teal-200 bg-teal-50">
      <p className="text-lg font-bold text-teal-900">✓ Your coach account is verified</p>
      <p className="text-sm text-teal-900">Confirmed with your official email {done.workEmail}.</p>
      {session?.role === "coach" ? (
        <Link to="/coach/leaderboard" className="btn-primary">Go to the leaderboard</Link>
      ) : (
        <Link to="/login" className="btn-primary">Log in</Link>
      )}
    </div>
  );
}
