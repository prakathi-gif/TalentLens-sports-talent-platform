// Coach: prove you are a real coach. Until the admin checks the ID, no athlete data is shown.
//   not sent / rejected -> form (organisation, position, ID number, photo or PDF of the ID)
//   pending             -> "waiting for the admin" + Check again
//   verified            -> straight on to the leaderboard
import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router";
import { api } from "../../api/client";
import { ErrorMessage, Loading, Spinner, formatDate } from "../../components/ui";
import { useSession } from "../../context/SessionContext";

const MAX_MB = 5; // same as the backend

export default function CoachVerifyPage() {
  const { updateUser } = useSession();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);

  // Ask the server for the latest status (the admin may have approved meanwhile).
  const refresh = useCallback(async () => {
    setError(null);
    try {
      const data = await api.getCoachVerification();
      setInfo(data);
      updateUser({ coachStatus: data.status });
    } catch (err) {
      setError(err);
    }
  }, [updateUser]);

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!info) return error ? <ErrorMessage error={error} /> : <Loading />;
  if (info.status === "verified") return <Navigate to="/coach/leaderboard" replace />;

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div>
        <h1 className="page-title">Verify your coach account</h1>
        <p className="text-sm text-slate-500">
          Athletes' details and videos are private (many athletes are children). Only coaches whose ID the TalentLens admin has checked
          can see them.
        </p>
      </div>
      <ErrorMessage error={error} />

      {info.status === "pending" ? (
        <div className="card space-y-3 border-sky-200 bg-sky-50">
          <p className="font-semibold text-sky-900">⏳ Thank you! The admin is checking your ID.</p>
          <ul className="space-y-1 text-sm text-sky-900">
            <li>Organisation: {info.organisation}</li>
            <li>Position: {info.position}</li>
            <li>ID number: {info.idNumber}</li>
            <li>
              ID file: {info.documentName} · sent {formatDate(info.submittedAt)}
            </li>
          </ul>
          <button type="button" className="btn-secondary" onClick={refresh}>
            Check again
          </button>
        </div>
      ) : (
        <>
          {info.status === "rejected" && (
            <div className="card border-rose-200 bg-rose-50 text-sm text-rose-900">
              <p className="font-semibold">The admin could not verify your ID.</p>
              {info.note && <p>Reason: {info.note}</p>}
              <p>Please check your details and send them again.</p>
            </div>
          )}
          <VerifyForm previous={info} onSent={setInfo} />
        </>
      )}
    </div>
  );
}

function VerifyForm({ previous, onSent }) {
  const [form, setForm] = useState({
    organisation: previous.organisation || "",
    position: previous.position || "",
    idNumber: previous.idNumber || "",
  });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    if (file && file.size > MAX_MB * 1024 * 1024) return setError(new Error(`The ID file must be smaller than ${MAX_MB} MB.`));
    setBusy(true);
    setError(null);
    try {
      const data = new FormData();
      Object.entries(form).forEach(([key, value]) => data.append(key, value));
      data.append("document", file);
      onSent(await api.sendCoachVerification(data));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-4">
      <ErrorMessage error={error} />
      <div>
        <label className="label" htmlFor="organisation">
          Organisation
        </label>
        <input id="organisation" className="input" required minLength={2} maxLength={150} placeholder="e.g. SAI Training Centre, Chennai"
          value={form.organisation} onChange={update("organisation")} />
      </div>
      <div>
        <label className="label" htmlFor="position">
          Your position
        </label>
        <input id="position" className="input" required minLength={2} maxLength={100} placeholder="e.g. Athletics coach"
          value={form.position} onChange={update("position")} />
      </div>
      <div>
        <label className="label" htmlFor="idNumber">
          Coach ID / certificate number
        </label>
        <input id="idNumber" className="input" required minLength={3} maxLength={50} placeholder="The number printed on your ID or certificate"
          value={form.idNumber} onChange={update("idNumber")} />
      </div>
      <div>
        <label className="label" htmlFor="document">
          Photo or PDF of your coach ID card or certificate
        </label>
        <input id="document" type="file" required accept=".jpg,.jpeg,.png,.webp,.pdf" className="input"
          onChange={(e) => setFile(e.target.files[0] || null)} />
        <p className="mt-1 text-xs text-slate-500">
          JPG, PNG, WEBP or PDF, up to {MAX_MB} MB. Only the admin can see this file. The number must be readable.
        </p>
      </div>
      <button className="btn-primary w-full" disabled={busy}>
        {busy && <Spinner className="h-4 w-4" />} Send for checking
      </button>
    </form>
  );
}
