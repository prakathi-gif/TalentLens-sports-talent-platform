// GET /api/jobs/:id     - status of an upload job (queued / processing / done / failed)
// GET /api/results/:id  - one test result
// Login required: athletes see their own, verified coaches see all.
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth, assertCanViewAthlete } = require("../middleware/auth");

const jobsRouter = express.Router();
const resultsRouter = express.Router();
jobsRouter.use(requireAuth);
resultsRouter.use(requireAuth);

jobsRouter.get("/:id", async (req, res) => {
  const job = await db.getJob(req.params.id);
  if (!job) throw new AppError(404, "job_not_found", "No job with that id.");
  assertCanViewAthlete(req.user, job.athleteId);
  res.json(job);
});

resultsRouter.get("/:id", async (req, res) => {
  const result = await db.getResult(req.params.id);
  if (!result) throw new AppError(404, "result_not_found", "No result with that id.");
  assertCanViewAthlete(req.user, result.athleteId);
  const athlete = await db.getAthlete(result.athleteId);
  res.json({ ...result, athlete: athlete ? { id: athlete.id, name: athlete.name } : null });
});

module.exports = { jobsRouter, resultsRouter };
