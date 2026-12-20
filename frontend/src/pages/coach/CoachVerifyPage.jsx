// Coach: prove you are a real coach. Until then, no athlete data is shown. Two ways:
//   1. sports-only email (e.g. @lnipe.edu.in) -> click the link in the email -> verified at once
//   2. government email (e.g. @gov.in)        -> click the link -> the admin approves
//   3. any other email                        -> ID photo -> the admin checks it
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

      <OfficialEmailBox info={info} onSent={setInfo} />

      {info.status === "pending" ? (
        <div className="card space-y-3 border-sky-200 bg-sky-50">
          <p className="font-semibold text-sky-900">
            ⏳ Thank you! The admin is checking your {info.documentName ? "ID" : "details"}.
          </p>
          <p className="text-sm text-sky-900">This is done by a person, so it can take a while.</p>
          <ul className="space-y-1 text-sm text-sky-900">
            {info.confirmedEmail && <li>✓ Government email confirmed: {info.confirmedEmail}</li>}
            {info.organisation && <li>Organisation: {info.organisation}</li>}
            {info.position && <li>Position: {info.position}</li>}
            {info.idNumber && <li>ID number: {info.idNumber}</li>}
            {info.documentName && (
              <li>
                ID file: {info.documentName} · sent {formatDate(info.submittedAt)}
              </li>
            )}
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
          <h2 className="pt-2 font-bold">Or send your coach ID to the admin</h2>
          <VerifyForm previous={info} onSent={setInfo} />
        </>
      )}
    </div>
  );
}

// 1. Automatic check: we email a one-time link to an official address.
function OfficialEmailBox({ info, onSent }) {
  const [workEmail, setWorkEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const endings = (list) => list.map((d) => "@" + d).join(", ");

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSent(await api.sendCoachEmailLink(workEmail));
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-3 border-teal-200 bg-teal-50">
      <div>
        <h2 className="font-bold text-teal-900">⚡ Fastest: verify with your official email</h2>
        <p className="text-sm text-teal-900">We send a link to it. Click the link to prove the email is yours.</p>
        <ul className="mt-1 list-disc pl-5 text-sm text-teal-900">
          <li>
            Sports organisation email ({endings(info.officialDomains)}): <b>verified at once</b>.
          </li>
          <li>
            Government email ({endings(info.governmentDomains)}, including state ones like @tn.gov.in): the admin then approves
            quickly, because not every government employee is a coach.
          </li>
        </ul>
      </div>
      <ErrorMessage error={error} />
      {info.emailLinkSentTo && (
        <p className="rounded bg-white p-2 text-sm text-teal-900">
          📧 Link sent to <b>{info.emailLinkSentTo}</b>. Open that inbox and click the link (it works for 30 minutes).
        </p>
      )}
      <div className="flex gap-2">
        <input type="email" className="input" required placeholder="name@gov.in"
          value={workEmail} onChange={(e) => setWorkEmail(e.target.value)} aria-label="Official email" />
        <button className="btn-primary shrink-0" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />} {info.emailLinkSentTo ? "Send again" : "Send link"}
        </button>
      </div>
    </form>
  );
}

// 2. By hand: details + ID photo, checked by the admin.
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
