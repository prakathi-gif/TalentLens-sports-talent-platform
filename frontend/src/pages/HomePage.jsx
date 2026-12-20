// Start page for visitors: what TalentLens is, how it works, and sign-up / log-in buttons.
import { Link, Navigate } from "react-router";
import { homePath, useSession } from "../context/SessionContext";

const STEPS = [
  { icon: "📱", title: "Record", text: "Prop your phone up and record a one-minute test. No tripod or gym needed." },
  { icon: "🤖", title: "AI analyses", text: "The AI tracks 33 body points, counts every rep and checks your form." },
  { icon: "📊", title: "Get ranked", text: "See your score and percentile against athletes of your age and gender." },
  { icon: "🔎", title: "Get scouted", text: "Verified coaches find top performers on the leaderboard." },
];

const TESTS = [
  { icon: "🧘", name: "Sit-ups", measures: "Core strength", color: "from-sky-500 to-indigo-500" },
  { icon: "💪", name: "Push-ups", measures: "Upper-body strength", color: "from-orange-500 to-rose-500" },
  { icon: "🏋️", name: "Squats", measures: "Leg strength", color: "from-teal-500 to-emerald-500" },
  { icon: "🦘", name: "Vertical jump", measures: "Explosive power (cm)", color: "from-violet-500 to-fuchsia-500" },
];

const FEATURES = [
  { icon: "🎯", title: "Form feedback", text: "Tips on every rep: \"go lower\", \"keep your back straight\". Only good reps count." },
  { icon: "🏅", title: "Official live tests", text: "A random start command (\"clap 2 times\") proves the video was recorded live." },
  { icon: "🛡️", title: "Cheat detection", text: "Sped-up, cut, copied or impossible videos are flagged for a coach to check." },
  { icon: "✅", title: "Verified coaches only", text: "Athletes' data is private. Coaches prove who they are with an official email or ID." },
  { icon: "⚖️", title: "Fair comparison", text: "Scores become percentiles by age group and gender, so every athlete is judged fairly." },
  { icon: "🏆", title: "Badges & progress", text: "Earn badges, track your history and watch yourself improve." },
];

export default function HomePage() {
  const { session } = useSession();
  // Already logged in? Go straight to your own home page.
  if (session) return <Navigate to={homePath(session)} replace />;

  return (
    <div>
      {/* ---------- Hero ---------- */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-teal-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 -left-32 h-[28rem] w-[28rem] rounded-full bg-orange-500/20 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-size-[48px_48px]" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-bold uppercase tracking-wider text-teal-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> AI-powered fitness tests
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
              Find India's next champion <span className="gradient-text">with just a phone.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-slate-300">
              Athletes record a fitness test anywhere. TalentLens's AI counts the reps, checks the form and ranks the score,
              so coaches can spot talent from every village and town.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register?role=athlete" className="btn-primary px-6! py-3! text-base">
                Start as an athlete →
              </Link>
              <Link to="/register?role=coach"
                className="inline-flex items-center rounded-xl border border-white/20 bg-white/5 px-6 py-3 font-semibold text-white transition hover:bg-white/10">
                I'm a coach
              </Link>
            </div>
            <p className="mt-4 text-sm text-slate-400">
              Already have an account?{" "}
              <Link to="/login" className="font-semibold text-teal-300 hover:underline">Log in</Link>
            </p>
          </div>

          <HeroCard />
        </div>
      </section>

      {/* ---------- Numbers strip ---------- */}
      <section className="border-b border-slate-200/70 bg-white">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 text-center md:grid-cols-4">
          {[
            ["4", "fitness tests"],
            ["33", "body points tracked"],
            ["≈1 min", "per test"],
            ["0 ₹", "equipment needed"],
          ].map(([value, label]) => (
            <div key={label}>
              <p className="text-3xl font-extrabold text-slate-900">{value}</p>
              <p className="text-sm text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-20 px-4 py-16">
        {/* ---------- How it works ---------- */}
        <section>
          <SectionTitle eyebrow="How it works" title="From phone video to scouting list in 4 steps" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <div key={step.title} className="card card-hover relative">
                <span className="absolute right-4 top-4 text-5xl font-extrabold text-slate-100">{i + 1}</span>
                <div className="relative">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-2xl">{step.icon}</div>
                  <h3 className="mt-4 text-lg font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{step.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Tests ---------- */}
        <section>
          <SectionTitle eyebrow="The tests" title="Four simple tests, measured by AI" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TESTS.map((test) => (
              <div key={test.name} className={`relative overflow-hidden rounded-2xl bg-linear-to-br ${test.color} p-5 text-white shadow-lg`}>
                <span className="absolute -bottom-4 -right-2 text-8xl opacity-20" aria-hidden="true">{test.icon}</span>
                <span className="text-4xl" aria-hidden="true">{test.icon}</span>
                <h3 className="mt-6 text-xl font-extrabold">{test.name}</h3>
                <p className="text-sm text-white/85">{test.measures}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Features ---------- */}
        <section>
          <SectionTitle eyebrow="Why TalentLens" title="Fair, honest and built for real conditions" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card card-hover flex gap-4">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-xl">{f.icon}</div>
                <div>
                  <h3 className="font-bold text-slate-900">{f.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Choose your role ---------- */}
        <section className="grid gap-5 md:grid-cols-2">
          <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-teal-600 to-emerald-500 p-8 text-white shadow-xl">
            <span className="absolute -right-6 -top-6 text-9xl opacity-15" aria-hidden="true">🏃</span>
            <h2 className="text-2xl font-extrabold">I'm an athlete</h2>
            <p className="mt-2 max-w-sm text-white/90">Take fitness tests, see how you rank, earn badges and get noticed by coaches.</p>
            <Link to="/register?role=athlete" className="mt-6 inline-flex rounded-xl bg-white px-5 py-2.5 font-bold text-teal-700 shadow hover:bg-teal-50">
              Sign up as an athlete
            </Link>
          </div>
          <div className="relative overflow-hidden rounded-3xl bg-ink p-8 text-white shadow-xl">
            <span className="absolute -right-6 -top-6 text-9xl opacity-15" aria-hidden="true">📋</span>
            <h2 className="text-2xl font-extrabold">I'm a coach / official</h2>
            <p className="mt-2 max-w-sm text-slate-300">
              Leaderboards, analytics and a shortlist. Verify instantly with your official email (e.g. @gov.in) or send your ID.
            </p>
            <Link to="/register?role=coach" className="mt-6 inline-flex rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-5 py-2.5 font-bold text-white shadow hover:opacity-90">
              Sign up as a coach
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

function SectionTitle({ eyebrow, title }) {
  return (
    <div className="mb-8 text-center">
      <span className="eyebrow">{eyebrow}</span>
      <h2 className="mx-auto mt-3 max-w-2xl text-3xl font-extrabold tracking-tight text-slate-900">{title}</h2>
    </div>
  );
}

// The picture on the right of the hero: what a result looks like (made with HTML, no image file).
function HeroCard() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="absolute -inset-4 rounded-[2rem] bg-linear-to-br from-teal-400/30 to-orange-400/20 blur-2xl" />
      <div className="relative rounded-3xl border border-white/10 bg-white/10 p-5 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-200">🏋️ Squats · Official 🏅</span>
          <span className="rounded-full bg-emerald-400/20 px-2.5 py-1 text-xs font-bold text-emerald-300">Recorded live</span>
        </div>

        {/* A simple stick figure doing a squat */}
        <svg viewBox="0 0 200 150" className="my-4 w-full rounded-2xl bg-ink/60">
          <g stroke="#5eead4" strokeWidth="5" strokeLinecap="round" fill="none">
            <line x1="100" y1="40" x2="92" y2="80" />
            <line x1="92" y1="80" x2="125" y2="95" />
            <line x1="125" y1="95" x2="110" y2="130" />
            <line x1="100" y1="50" x2="140" y2="58" />
          </g>
          <circle cx="102" cy="28" r="10" fill="#5eead4" />
          {[[100, 40], [92, 80], [125, 95], [110, 130], [140, 58]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="#fdba74" />
          ))}
          <path d="M 107 88 A 18 18 0 0 1 118 78" stroke="#fdba74" strokeWidth="2" fill="none" />
          <text x="124" y="76" fill="#fdba74" fontSize="11" fontWeight="700">88°</text>
        </svg>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat value="18" label="good reps" />
          <Stat value="2" label="to fix" />
          <Stat value="94th" label="percentile" accent />
        </div>
        <p className="mt-4 rounded-xl bg-white/5 p-3 text-xs text-slate-300">💡 Great depth! Keep your chest up on the way down.</p>
      </div>
    </div>
  );
}

function Stat({ value, label, accent = false }) {
  return (
    <div className={`rounded-xl p-2.5 ${accent ? "bg-linear-to-br from-orange-500 to-rose-500" : "bg-white/10"}`}>
      <p className="text-xl font-extrabold">{value}</p>
      <p className="text-[11px] text-white/75">{label}</p>
    </div>
  );
}
