// Create or edit the athlete's profile.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../api/client";
import { ErrorMessage, Loading } from "../../components/ui";
import { useSession } from "../../context/SessionContext";

// Suggestions for the region box (the athlete can still type anything).
const REGIONS = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

const EMPTY = { name: "", age: "", gender: "", region: "", heightCm: "" };

export default function ProfilePage() {
  const { session, login } = useSession();
  const navigate = useNavigate();
  const isNew = !session.athleteId;

  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  // Editing an existing profile: load it.
  useEffect(() => {
    if (isNew) return;
    api
      .getAthlete(session.athleteId)
      .then((a) => setForm({ name: a.name, age: a.age, gender: a.gender, region: a.region, heightCm: a.heightCm }))
      .catch(setError)
      .finally(() => setLoading(false));
  }, [isNew, session.athleteId]);

  function update(field) {
    return (e) => {
      setForm({ ...form, [field]: e.target.value });
      setSaved(false);
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const data = { ...form, age: Number(form.age), heightCm: Number(form.heightCm) };
    try {
      if (isNew) {
        const athlete = await api.createAthlete(data);
        login({ role: "athlete", athleteId: athlete.id, name: athlete.name });
        navigate("/athlete/tests");
      } else {
        const athlete = await api.updateAthlete(session.athleteId, data);
        login({ ...session, name: athlete.name });
        setSaved(true);
      }
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="page-title">{isNew ? "Create your profile" : "Your profile"}</h1>
      <p className="mb-5 text-sm text-slate-500">
        Your age and gender are used to compare your score with athletes like you. Height is used for the jump test.
      </p>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <div>
          <label className="label" htmlFor="name">Full name</label>
          <input id="name" className="input" value={form.name} onChange={update("name")} required maxLength={100} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="age">Age</label>
            <input id="age" type="number" className="input" value={form.age} onChange={update("age")} required min={8} max={60} />
          </div>
          <div>
            <label className="label" htmlFor="gender">Gender</label>
            <select id="gender" className="input" value={form.gender} onChange={update("gender")} required>
              <option value="">Select...</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="region">State / region</label>
            <input id="region" className="input" list="regions" value={form.region} onChange={update("region")} required maxLength={100} />
            <datalist id="regions">
              {REGIONS.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="label" htmlFor="height">Height (cm)</label>
            <input id="height" type="number" className="input" value={form.heightCm} onChange={update("heightCm")} required min={100} max={250} />
          </div>
        </div>

        <ErrorMessage error={error} />
        {saved && <p className="text-sm font-medium text-teal-700">Profile saved.</p>}

        <button className="btn-primary w-full" disabled={saving}>
          {saving ? "Saving..." : isNew ? "Create profile" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
