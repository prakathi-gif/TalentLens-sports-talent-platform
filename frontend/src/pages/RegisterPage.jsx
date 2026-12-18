// Sign up as an athlete or a coach. /register?role=coach opens with "coach" chosen.
import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { api } from "../api/client";
import { ErrorMessage, Spinner } from "../components/ui";
import { homePath, useSession } from "../context/SessionContext";

const MIN_PASSWORD = 8; // same rule as the backend

export default function RegisterPage() {
  const { session, login } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({
    role: params.get("role") === "coach" ? "coach" : "athlete",
    name: "",
    email: "",
    password: "",
    inviteCode: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (session) return <Navigate to={homePath(session)} replace />;

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const isCoach = form.role === "coach";

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api.register(isCoach ? form : { ...form, inviteCode: undefined });
      login(data);
      navigate(homePath(data.user), { replace: true }); // athletes go on to create their profile
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="page-title">Create an account</h1>
      <p className="mb-5 text-sm text-slate-500">It takes less than a minute.</p>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <ErrorMessage error={error} />

        <fieldset>
          <legend className="label">I am...</legend>
          <div className="grid grid-cols-2 gap-2">
            {["athlete", "coach"].map((role) => (
              <label
                key={role}
                className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center font-medium has-focus-visible:ring-2 has-focus-visible:ring-teal-300 ${
                  form.role === role ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <input type="radio" name="role" value={role} checked={form.role === role} onChange={update("role")} className="sr-only" />
                {role === "athlete" ? "an athlete" : "a coach"}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label className="label" htmlFor="name">
            Full name
          </label>
          <input id="name" className="input" autoComplete="name" required maxLength={100} value={form.name} onChange={update("name")} />
        </div>
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input id="email" type="email" className="input" autoComplete="email" required value={form.email} onChange={update("email")} />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="input"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD}
            maxLength={72}
            value={form.password}
            onChange={update("password")}
          />
          <p className="mt-1 text-xs text-slate-500">At least {MIN_PASSWORD} characters.</p>
        </div>

        {isCoach && (
          <div>
            <label className="label" htmlFor="inviteCode">
              Coach invite code
            </label>
            <input id="inviteCode" className="input" required value={form.inviteCode} onChange={update("inviteCode")} />
            <p className="mt-1 text-xs text-slate-500">Coaches can see every athlete's results, so you need a code from the TalentLens admin.</p>
          </div>
        )}

        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />} Sign up
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-teal-700 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
