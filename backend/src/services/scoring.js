// Percentile scoring against age-group / gender benchmarks (src/data/benchmarks.json).
const benchmarks = require("../data/benchmarks.json");

const AGE_GROUP_IDS = benchmarks.ageGroups.map((g) => g.id);

// e.g. 16 -> "14-17"
function getAgeGroup(age) {
  const group = benchmarks.ageGroups.find((g) => age >= g.minAge && age <= g.maxAge);
  return group ? group.id : null;
}

// "other" (or anything without its own table) uses the combined "all" table.
function benchmarkGender(gender) {
  return gender === "male" || gender === "female" ? gender : "all";
}

/**
 * Percentile (1-99) of a score within its age group and gender.
 * The benchmark table gives the score needed for percentiles 10, 25, 50, 75, 90.
 * We draw straight lines between those points (linear interpolation).
 *   e.g. table {10:13, 25:22, 50:32, 75:42, 90:51}, score 27 -> halfway between 25 and 50 -> 37.5 -> 38
 */
function calculatePercentile(testType, gender, ageGroup, score) {
  const table = benchmarks.tests[testType]?.[benchmarkGender(gender)]?.[ageGroup];
  if (!table) return null;

  // [[10, 13], [25, 22], ...] sorted by percentile
  const points = Object.entries(table)
    .map(([p, value]) => [Number(p), value])
    .sort((a, b) => a[0] - b[0]);

  const [lowP, lowV] = points[0];
  const [highP, highV] = points[points.length - 1];
  let percentile;

  if (score <= lowV) {
    // Below the lowest point: scale from 1 up to the lowest percentile.
    percentile = (score / lowV) * lowP;
  } else if (score >= highV) {
    // Above the highest point: keep climbing at the same rate as the last segment, max 99.
    const [prevP, prevV] = points[points.length - 2];
    percentile = highP + ((score - highV) / (highV - prevV)) * (highP - prevP);
  } else {
    // Between two points: straight line between them.
    for (let i = 0; i < points.length - 1; i++) {
      const [p1, v1] = points[i];
      const [p2, v2] = points[i + 1];
      if (score >= v1 && score <= v2) {
        percentile = p1 + ((score - v1) / (v2 - v1)) * (p2 - p1);
        break;
      }
    }
  }

  return Math.min(99, Math.max(1, Math.round(percentile)));
}

// The score needed for a percentile, e.g. benchmarkValue("situp", "female", "14-17", 90) -> 41
function benchmarkValue(testType, gender, ageGroup, percentile) {
  return benchmarks.tests[testType]?.[benchmarkGender(gender)]?.[ageGroup]?.[String(percentile)] ?? null;
}

module.exports = { getAgeGroup, calculatePercentile, benchmarkValue, AGE_GROUP_IDS };
