// Adds DEMO athletes and results so the leaderboard and analytics have something to show.
// Run:  npm run seed               (add demo data)
//       npm run seed -- --remove   (delete all demo data again)
// - Every demo athlete and result is marked isDemo: true (the app shows a "Demo" tag).
// - Demo athletes have no login account, and demo results have no videos.
// - Running it twice does nothing the second time.
const db = require("../src/data");
const { Athlete, Result } = require("../src/data/models");
const config = require("../src/config");
const benchmarks = require("../src/data/benchmarks.json");
const { getAgeGroup, calculatePercentile } = require("../src/services/scoring");

const ATHLETE_COUNT = 30;

const FIRST_NAMES = {
  female: ["Priya", "Ananya", "Kavya", "Meera", "Lakshmi", "Pooja", "Sneha", "Divya", "Anjali", "Riya", "Sana", "Nandini", "Ishita", "Fatima", "Harpreet"],
  male: ["Arjun", "Rahul", "Vikram", "Karthik", "Rohan", "Aditya", "Imran", "Suresh", "Manoj", "Deepak", "Gurpreet", "Aman", "Nikhil", "Joseph", "Ravi"],
};
const LAST_NAMES = ["Sharma", "Patel", "Reddy", "Nair", "Singh", "Kumar", "Das", "Iyer", "Khan", "Yadav", "Bose", "Gupta", "Pillai", "Mehta", "Rao"];
const REGIONS = ["Tamil Nadu", "Kerala", "Punjab", "Maharashtra", "Odisha", "Manipur", "Haryana", "Assam"];
const FORM_PROBLEMS = {
  situp: ["Sit up higher - bring your chest closer to your knees."],
  pushup: ["Go lower - bend your elbows to about 90 degrees.", "Body not straight - your hips are sagging. Tighten your core."],
  squat: ["Not deep enough - lower until your thighs are parallel to the floor.", "Leaning forward too much - keep your chest up."],
};

// Small seeded random generator, so every run creates the same demo data.
let seed = 2025;
function random() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)];
const between = (min, max) => min + Math.floor(random() * (max - min + 1));

function makeReps(goodReps, badReps, testType) {
  const reps = [];
  const order = [...Array(goodReps).fill(true), ...Array(badReps).fill(false)].sort(() => random() - 0.5);
  order.forEach((good, i) => {
    reps.push({
      rep: i + 1,
      startTimeS: Number((1 + i * 2.2).toFixed(2)),
      endTimeS: Number((2.9 + i * 2.2).toFixed(2)),
      minAngle: null,
      goodForm: good,
      feedback: good ? [] : [pick(FORM_PROBLEMS[testType])],
    });
  });
  return reps;
}

async function removeDemoData() {
  const results = await Result.deleteMany({ isDemo: true });
  const athletes = await Athlete.deleteMany({ isDemo: true });
  console.log(`Removed ${athletes.deletedCount} demo athletes and ${results.deletedCount} demo results.`);
}

async function main() {
  await db.connect();
  if (process.argv.includes("--remove")) return removeDemoData();

  const existing = await db.listAthletes();
  if (existing.some((a) => a.isDemo)) {
    console.log("Demo data already exists - nothing to do.");
    return;
  }

  let resultCount = 0;
  for (let i = 0; i < ATHLETE_COUNT; i++) {
    const gender = random() < 0.5 ? "female" : "male";
    const age = between(11, 28);
    const athlete = await db.createAthlete({
      name: `${pick(FIRST_NAMES[gender])} ${pick(LAST_NAMES)}`,
      age,
      gender,
      region: pick(REGIONS),
      heightCm: gender === "female" ? between(148, 172) : between(158, 186),
      isDemo: true,
    });

    // Each demo athlete takes 1-3 different tests.
    const tests = config.tests.map((t) => t.id).sort(() => random() - 0.5).slice(0, between(1, 3));
    for (const testType of tests) {
      const ageGroup = getAgeGroup(age);
      const median = benchmarks.tests[testType][gender][ageGroup]["50"];
      const isJump = testType === "jump";
      const goodReps = isJump ? 3 : Math.max(1, Math.round(median * (0.35 + random() * 1.35))); // weak to excellent
      const badReps = isJump ? 0 : between(0, 4);
      const reps = makeReps(goodReps, badReps, testType);
      // Jump score = best height in cm (weak to excellent), the others = good reps.
      const score = isJump ? Math.round(median * (0.6 + random() * 0.8)) : goodReps;

      const summary = {};
      reps.forEach((r) => r.feedback.forEach((m) => (summary[m] = (summary[m] || 0) + 1)));

      await db.createResult({
        jobId: null,
        athleteId: athlete.id,
        testType,
        status: "ok",
        message: null,
        repCount: goodReps + badReps,
        goodRepCount: goodReps,
        score,
        scoreMetric: isJump ? "bestJumpCm" : "goodReps",
        percentile: calculatePercentile(testType, gender, ageGroup, score),
        age,
        ageGroup,
        gender,
        region: athlete.region,
        reps,
        summaryFeedback: Object.entries(summary).map(([message, repsAffected]) => ({ message, repsAffected })),
        quality: { passed: true, reasons: [], stats: {} },
        originalVideoUrl: null,
        annotatedVideoUrl: null,
        official: true, // demo results stand for properly recorded official tests
        isDemo: true,
      });
      resultCount++;
    }
  }
  console.log(`Added ${ATHLETE_COUNT} demo athletes and ${resultCount} demo results.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.disconnect());
