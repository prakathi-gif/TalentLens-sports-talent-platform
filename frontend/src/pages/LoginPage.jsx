// Log in with email + password.
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { api } from "../api/client";
import { ErrorMessage, Spinner } from "../components/ui";
import { homePath, useSession } from "../context/SessionContext";

export default function LoginPage() {
  const { session, login } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (session) return <Navigate to={homePath(session)} replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api.login(email, password);
      login(data);
      // Go back to the page that asked for a login, if there was one.
      navigate(location.state?.from || homePath(data.user), { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="page-title">Log in</h1>
      <p className="mb-5 text-sm text-slate-500">Welcome back to TalentLens.</p>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <ErrorMessage error={error} />
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input id="email" type="email" className="input" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input id="password" type="password" className="input" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />} Log in
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-600">
        New here?{" "}
        <Link to="/register" className="font-semibold text-teal-700 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
