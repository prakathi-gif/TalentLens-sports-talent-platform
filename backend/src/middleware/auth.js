// Route guards.
//   requireAuth          - the request must have a valid login token
//   requireRole("coach") - ...and the user must have this role
//   requireVerifiedCoach - a coach whose ID the admin has checked (athlete data is private)
//   assertCanViewAthlete - verified coaches see every athlete; an athlete only sees themself
const db = require("../data");
const AppError = require("../utils/AppError");
const { verifyToken, publicUser } = require("../services/auth");

// The browser sends:  Authorization: Bearer <token>
async function requireAuth(req, res, next) {
  const [type, token] = (req.headers.authorization || "").split(" ");
  if (type !== "Bearer" || !token) throw new AppError(401, "not_logged_in", "Please log in first.");

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new AppError(401, "invalid_token", "Your login has expired. Please log in again.");
  }

  // Load the user fresh from the database, so changes (like a newly created
  // athlete profile) are seen straight away, and deleted users are locked out.
  const user = await db.getUser(payload.sub);
  if (!user) throw new AppError(401, "invalid_token", "This account no longer exists. Please log in again.");
  req.user = publicUser(user);
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) throw new AppError(403, "forbidden", `Only ${role}s can do this.`);
    next();
  };
}

function notVerifiedError() {
  return new AppError(403, "coach_not_verified",
    "Your coach account is not verified yet. Send your coach ID for checking first.");
}

function requireVerifiedCoach(req, res, next) {
  if (req.user?.role !== "coach") throw new AppError(403, "forbidden", "Only coaches can do this.");
  if (req.user.coachStatus !== "verified") throw notVerifiedError();
  next();
}

function assertCanViewAthlete(user, athleteId) {
  if (user.role === "athlete" && user.athleteId === athleteId) return;
  if (user.role === "coach") {
    if (user.coachStatus === "verified") return;
    throw notVerifiedError();
  }
  throw new AppError(403, "forbidden", "You can only view your own data.");
}

module.exports = { requireAuth, requireRole, requireVerifiedCoach, assertCanViewAthlete };
