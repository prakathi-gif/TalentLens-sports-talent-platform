// Copies the old JSON data (Stages 4-6, backend\storage\data\*.json) into MongoDB.
// Run:  npm run migrate
//
// - Safe to run more than once: records that are already in MongoDB are skipped
//   ("upsert" with $setOnInsert = insert only if the id doesn't exist yet).
// - Ids and dates are kept, so old result links and video files still work.
// - Migrated athletes have no login account (accounts didn't exist before). Coaches
//   still see them on the leaderboard.
// - Old shortlists are NOT copied: they belonged to made-up coach names from the
//   mock login, not to real coach accounts.
// - The JSON files are only read, never changed or deleted.
const fs = require("fs");
const path = require("path");
const config = require("../src/config");
const db = require("../src/data");
const { Athlete, Job, Result } = require("../src/data/models");

const COLLECTIONS = [
  { file: "athletes.json", model: Athlete },
  { file: "jobs.json", model: Job },
  { file: "results.json", model: Result },
];

function readJson(file) {
  const fullPath = path.join(config.dataDir, file);
  if (!fs.existsSync(fullPath)) return [];
  return JSON.parse(fs.readFileSync(fullPath, "utf8"));
}

async function main() {
  console.log(`Reading JSON data from ${config.dataDir}`);
  await db.connect();

  for (const { file, model } of COLLECTIONS) {
    const items = readJson(file);
    if (items.length === 0) {
      console.log(`${file}: nothing to copy`);
      continue;
    }
    // One "insert if missing" operation per record, sent to MongoDB in one batch.
    const operations = items.map(({ id, ...fields }) => ({
      updateOne: { filter: { _id: id }, update: { $setOnInsert: fields }, upsert: true },
    }));
    // timestamps: false keeps the original createdAt / updatedAt dates.
    const outcome = await model.bulkWrite(operations, { timestamps: false });
    console.log(`${file}: ${outcome.upsertedCount} copied, ${items.length - outcome.upsertedCount} already in MongoDB`);
  }

  const shortlists = readJson("shortlists.json");
  if (shortlists.length) console.log(`shortlists.json: ${shortlists.length} skipped (made with the old mock login)`);
  console.log("Done.");
}

main()
  .catch((err) => {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => db.disconnect());
