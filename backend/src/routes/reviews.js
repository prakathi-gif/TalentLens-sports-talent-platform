// Coach review of flagged results (Stage 10 cheat detection). Verified coaches only.
//   GET  /api/reviews?status=pending         - results waiting for a coach (also: approved / rejected)
//   POST /api/reviews/:resultId              body: { decision: "approve" | "reject", note? }
// Approve = the result counts (leaderboard, analytics, badges). Reject = it never counts.
// The athlete still sees the result either way, with the coach's decision and note.
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth, requireVerifiedCoach } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth, requireVerifiedCoach);

const STATUSES = ["pending", "approved", "rejected"];
const DECISIONS = { approve: "approved", reject: "rejected" };

router.get("/", async (req, res) => {
  const status = req.query.status || "pending";
  if (!STATUSES.includes(status)) {
    throw new AppError(400, "invalid_status", `status must be one of: ${STATUSES.join(", ")}.`);
  }
  res.json(await db.listReviews(status));
});

router.post("/:resultId", async (req, res) => {
  const { decision, note } = req.body || {};
  if (!DECISIONS[decision]) {
    throw new AppError(400, "invalid_decision", 'decision must be "approve" or "reject".');
  }
  const result = await db.getResult(req.params.resultId);
  if (!result) throw new AppError(404, "result_not_found", "No result with that id.");
  // Only flagged results can be decided (a coach can change their mind later).
  if (!STATUSES.includes(result.review?.status)) {
    throw new AppError(409, "not_flagged", "This result was not flagged for review.");
  }

  const coach = await db.getUser(req.user.id);
  const updated = await db.updateResult(result.id, {
    "review.status": DECISIONS[decision],
    "review.reviewedBy": req.user.id,
    "review.reviewedByName": coach?.name || null,
    "review.reviewedAt": new Date(),
    "review.note": typeof note === "string" ? note.trim().slice(0, 500) : "",
  });
  res.json(updated);
});

module.exports = router;
