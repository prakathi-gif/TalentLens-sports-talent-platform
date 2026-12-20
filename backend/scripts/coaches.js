// Admin command: check coaches' IDs and approve or reject them.
//
//   npm run coaches                                  coaches waiting for a check (with their ID file)
//   npm run coaches -- all                           every coach and their status
//   npm run coaches -- approve coach@example.com     let this coach see athlete data
//   npm run coaches -- reject coach@example.com "ID number doesn't match the card"
//
// "reject" also works on a verified coach, to switch their access off again.
// Needs MongoDB running; uses MONGODB_URI from backend/.env like the server.
const db = require("../src/data");
const { decideCoach, documentPath, emailLevel } = require("../src/services/coachVerification");

function show(user) {
  const v = user.coachVerification || {};
  console.log(`\n  ${user.name} <${user.email}>   status: ${(v.status || "unsubmitted").toUpperCase()}`);
  if (v.organisation) console.log(`    Organisation: ${v.organisation}`);
  if (v.position) console.log(`    Position:     ${v.position}`);
  if (v.idNumber) console.log(`    ID number:    ${v.idNumber}`);
  if (v.documentFile) console.log(`    ID file:      ${documentPath(user)}   (sent as "${v.documentName}")`);
  if (v.submittedAt) console.log(`    Sent:         ${new Date(v.submittedAt).toLocaleString()}`);
  if (v.note) console.log(`    Note:         ${v.note}`);
  if (v.emailConfirmedAt) {
    const level = emailLevel(v.workEmail) === "official" ? "sports organisation" : "government - check they are a coach";
    console.log(`    Email:        ${v.workEmail}  CONFIRMED (${level})`);
  }
  if (v.method === "official_email") console.log(`    Verified by:  sports organisation email (automatic)`);
  else if (v.method === "government_email") console.log(`    Verified by:  government email + admin`);
  else if (v.method === "id_document") console.log(`    Verified by:  ID check (admin)`);
}

async function main() {
  const [command = "pending", email, ...noteWords] = process.argv.slice(2);
  await db.connect();

  if (command === "approve" || command === "reject") {
    if (!email) throw new Error(`Usage: npm run coaches -- ${command} <email>${command === "reject" ? ' "reason"' : ""}`);
    const user = await decideCoach(email, command, noteWords.join(" "));
    console.log(command === "approve" ? `Approved: ${email} can now see athlete data.` : `Rejected: ${email} cannot see athlete data.`);
    show(user);
    return;
  }

  if (command !== "pending" && command !== "all") {
    throw new Error('Unknown command. Use: npm run coaches  |  -- all  |  -- approve <email>  |  -- reject <email> "reason"');
  }
  const coaches = await db.listCoaches(command === "all" ? undefined : "pending");
  console.log(command === "all" ? `${coaches.length} coach account(s):` : `${coaches.length} coach(es) waiting for an ID check:`);
  coaches.forEach(show);
  if (command === "pending" && coaches.length) {
    console.log('\nOpen the ID file (or check the confirmed government email), then run:\n  npm run coaches -- approve <email>\n  npm run coaches -- reject <email> "reason"');
  }
}

main()
  .catch((err) => {
    console.error("Error:", err.message);
    process.exitCode = 1;
  })
  .finally(() => db.disconnect());
