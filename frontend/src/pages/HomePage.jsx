// Start page for visitors: what TalentLens is, and sign-up / log-in buttons.
import { Link, Navigate } from "react-router";
import { homePath, useSession } from "../context/SessionContext";

export default function HomePage() {
  const { session } = useSession();
  // Already logged in? Go straight to your own home page.
  if (session) return <Navigate to={homePath(session)} replace />;

  return (
    <div className="space-y-6">
      <section className="py-4 text-center">
        <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl">Find sporting talent, anywhere.</h1>
        <p className="mx-auto mt-3 max-w-2xl text-slate-600">
          Record a fitness test on your phone. TalentLens uses AI to count your reps, check your form and compare
          your score with athletes of your age, so coaches can spot talent from every corner of India.
        </p>
        <p className="mt-2 text-xs text-slate-400">Based on Smart India Hackathon 2025 problem statement SIH25073</p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-bold">I'm an athlete</h2>
            <p className="text-sm text-slate-500">Take fitness tests, see your score and earn badges.</p>
          </div>
          <Link to="/register?role=athlete" className="btn-primary mt-auto">
            Sign up as an athlete
          </Link>
        </div>

        <div className="card flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-bold">I'm a coach / official</h2>
            <p className="text-sm text-slate-500">View the leaderboard and analytics, and shortlist athletes. Needs an invite code.</p>
          </div>
          <Link to="/register?role=coach" className="btn-secondary mt-auto">
            Sign up as a coach
          </Link>
        </div>
      </div>

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-teal-700 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
