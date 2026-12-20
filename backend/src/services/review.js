// Stage 10 cheat detection: decides if a new result "needs review".
//
// Reasons come from two places:
//   - the CV service (cv.review): wrong exercise, cut video, person changed, sped-up / slowed-down video...
//   - this backend: the same video file uploaded before, a score far above the benchmarks
//
// A flagged result is NOT deleted or changed. It waits for a coach ("pending") and is
// left out of the leaderboard, analytics and badges until the coach approves it.
const config = require("../config");
const db = require("../data");
const { benchmarkValue } = require("./scoring");

const HIDDEN = ["pending", "rejected"];

// Does this result count for the leaderboard / badges? (old results have no review field)
function countsForRanking(result) {
  return !HIDDEN.includes(result.review?.status);
}

function testUnit(testType) {
  return config.tests.find((t) => t.id === testType)?.unit || "";
}

async function buildReview({ cv, job, athlete, ageGroup, score }) {
  // A video that failed the quality check isn't scored, so there's nothing to hide.
  if (cv.status !== "ok") return { status: "none", reasons: [] };

  const reasons = [...(cv.review?.reasons || [])];

  // 1. The exact same file was uploaded before (by anyone).
  const earlier = await db.listJobsWithSameVideo(job.videoHash, job.id);
  if (earlier.length) {
    const first = earlier[0];
    const who = first.athleteId === athlete.id ? "by this athlete" : "by ANOTHER athlete";
    const date = new Date(first.createdAt).toISOString().slice(0, 10);
    reasons.push({ code: "duplicate_video", message: `This exact video file was already uploaded ${who} on ${date}.` });
  }

  // 2. A score far above the top 10% for the athlete's age group and gender.
  const top10 = benchmarkValue(job.testType, athlete.gender, ageGroup, 90);
  if (score != null && top10 && score > top10 * config.review.unusualScoreFactor) {
    const unit = testUnit(job.testType);
    reasons.push({
      code: "unusual_score",
      message: `A score of ${score} ${unit} is far above the top 10% for this age group (${top10} ${unit}).`,
    });
  }

  return { status: reasons.length ? "pending" : "none", reasons };
}

module.exports = { buildReview, countsForRanking };
