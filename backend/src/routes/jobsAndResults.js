// GET /api/jobs/:id     - status of an upload job (queued / processing / done / failed)
// GET /api/results/:id  - one test result
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");

const jobsRouter = express.Router();
const resultsRouter = express.Router();

jobsRouter.get("/:id", async (req, res) => {
  const job = await db.getJob(req.params.id);
  if (!job) throw new AppError(404, "job_not_found", "No job with that id.");
  res.json(job);
});

resultsRouter.get("/:id", async (req, res) => {
  const result = await db.getResult(req.params.id);
  if (!result) throw new AppError(404, "result_not_found", "No result with that id.");
  const athlete = await db.getAthlete(result.athleteId);
  res.json({ ...result, athlete: athlete ? { id: athlete.id, name: athlete.name } : null });
});

module.exports = { jobsRouter, resultsRouter };
