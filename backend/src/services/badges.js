// Gamification: badges an athlete earns from their test results.
// Every badge is returned (earned or not), so the app can show locked badges as goals.
const config = require("../config");
const { countsForRanking } = require("./review");

const ALL_TESTS = config.tests.map((t) => t.id);

// Each rule gets the athlete's SCORED results (oldest first) and returns the
// result that earned the badge, or undefined if it isn't earned yet.
const BADGES = [
  {
    id: "first_test",
    name: "First Test",
    icon: "🎯",
    description: "Complete your first scored fitness test.",
    earnedBy: (results) => results[0],
  },
  {
    id: "all_rounder",
    name: "All-Rounder",
    icon: "🏅",
    description: "Get a score in every test (sit-ups, push-ups, squats and the vertical jump).",
    earnedBy: (results) => {
      const done = new Set();
      return results.find((r) => {
        done.add(r.testType);
        return ALL_TESTS.every((t) => done.has(t));
      });
    },
  },
  {
    id: "top_25",
    name: "Top 25%",
    icon: "⭐",
    description: "Reach the 75th percentile or higher for your age group.",
    earnedBy: (results) => results.find((r) => r.percentile >= 75),
  },
  {
    id: "top_10",
    name: "Top 10%",
    icon: "🏆",
    description: "Reach the 90th percentile or higher for your age group.",
    earnedBy: (results) => results.find((r) => r.percentile >= 90),
  },
  {
    id: "perfect_form",
    name: "Perfect Form",
    icon: "✅",
    description: "Do at least 5 reps in one test, all with good form.",
    earnedBy: (results) => results.find((r) => r.repCount >= 5 && r.goodRepCount === r.repCount),
  },
  {
    id: "high_flyer",
    name: "High Flyer",
    icon: "🚀",
    description: "Jump 40 cm or higher in the vertical jump.",
    earnedBy: (results) => results.find((r) => r.testType === "jump" && r.score >= 40),
  },
  {
    id: "dedicated",
    name: "Dedicated",
    icon: "🔥",
    description: "Complete 5 scored tests.",
    earnedBy: (results) => results[4],
  },
];

function getBadges(results) {
  const scored = results
    .filter((r) => r.status === "ok" && countsForRanking(r)) // flagged results wait for a coach
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  return BADGES.map(({ earnedBy, ...badge }) => {
    const result = earnedBy(scored);
    return { ...badge, earned: Boolean(result), earnedAt: result?.createdAt || null };
  });
}

module.exports = { getBadges };
