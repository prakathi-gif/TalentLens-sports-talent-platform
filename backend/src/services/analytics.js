// Numbers for the coach analytics dashboard. Built from each athlete's BEST result
// (the same data as the leaderboard), so one athlete counts once.
const db = require("../data");

const DISTRIBUTION_BUCKETS = 8; // number of bars in the score histogram

async function getAnalytics({ testType, ageGroup, gender }) {
  const athletes = await db.getLeaderboard({ testType, ageGroup, gender, limit: Infinity });
  const counts = await db.countResults({ testType, ageGroup, gender });

  // --- Summary numbers ---
  const percentiles = athletes.map((a) => a.percentile);
  const summary = {
    athletesTested: athletes.length,
    testsTaken: counts.total,
    testsRejected: counts.rejected,
    testsNeedingReview: counts.needsReview, // Stage 10: not counted below until a coach approves
    averagePercentile: percentiles.length ? Math.round(average(percentiles)) : null,
    top10Count: percentiles.filter((p) => p >= 90).length,
  };

  // --- By region: how strong each region's athletes are, and its best athlete ---
  const groups = new Map();
  for (const a of athletes) {
    if (!groups.has(a.region)) groups.set(a.region, []);
    groups.get(a.region).push(a);
  }
  const byRegion = [...groups.entries()]
    .map(([region, list]) => {
      const best = list.reduce((x, y) => (y.percentile > x.percentile ? y : x));
      return {
        region,
        athletes: list.length,
        averagePercentile: Math.round(average(list.map((a) => a.percentile))),
        topAthlete: { athleteId: best.athleteId, name: best.name, percentile: best.percentile, score: best.score },
      };
    })
    .sort((a, b) => b.averagePercentile - a.averagePercentile || b.athletes - a.athletes);

  // --- Score distribution: how many athletes scored in each range ---
  const scores = athletes.map((a) => a.score);
  const maxScore = scores.length ? Math.max(...scores) : 0;
  const width = Math.max(1, Math.ceil((maxScore + 1) / DISTRIBUTION_BUCKETS)); // reps per bar
  const distribution = [];
  for (let start = 0; start <= maxScore; start += width) {
    const end = start + width - 1;
    distribution.push({
      range: width === 1 ? `${start}` : `${start}–${end}`,
      min: start,
      max: end,
      athletes: scores.filter((s) => s >= start && s < start + width).length, // "<" so 35.5 cm isn't lost between bars
    });
  }

  return { filters: { testType, ageGroup: ageGroup || null, gender: gender || null }, summary, byRegion, distribution };
}

function average(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

module.exports = { getAnalytics };
