// Unit tests: small functions, no database or server needed.
const { getAgeGroup, calculatePercentile, benchmarkValue } = require("../src/services/scoring");
const { getBadges } = require("../src/services/badges");
const { countsForRanking } = require("../src/services/review");
const { emailLevel, hashToken } = require("../src/services/coachVerification");
const { createToken, verifyToken, publicUser } = require("../src/services/auth");
const { validateRegistration, validateAthlete, validateTestType } = require("../src/utils/validation");

describe("scoring", () => {
  test("age groups", () => {
    expect(getAgeGroup(16)).toBe("14-17");
    expect(getAgeGroup(200)).toBeNull();
  });

  test("the median score gives the 50th percentile", () => {
    const median = benchmarkValue("situp", "female", "14-17", 50);
    expect(calculatePercentile("situp", "female", "14-17", median)).toBe(50);
  });

  test("percentile always stays between 1 and 99", () => {
    expect(calculatePercentile("situp", "male", "14-17", 0)).toBe(1);
    expect(calculatePercentile("situp", "male", "14-17", 10000)).toBe(99);
  });

  test("a higher score never gives a lower percentile", () => {
    const scores = [0, 5, 10, 20, 30, 40, 60];
    const percentiles = scores.map((s) => calculatePercentile("squat", "female", "18-25", s));
    expect([...percentiles].sort((a, b) => a - b)).toEqual(percentiles);
  });

  test("unknown test -> no percentile", () => {
    expect(calculatePercentile("burpee", "male", "14-17", 10)).toBeNull();
  });
});

describe("badges", () => {
  const result = (extra) => ({ status: "ok", testType: "situp", repCount: 5, goodRepCount: 5,
    percentile: 50, score: 5, createdAt: "2026-01-01", ...extra });
  const earned = (results) => getBadges(results).filter((b) => b.earned).map((b) => b.id);

  test("no results -> no badges, but every badge is listed as a goal", () => {
    expect(earned([])).toEqual([]);
    expect(getBadges([]).length).toBeGreaterThan(5);
  });

  test("first test + perfect form", () => {
    expect(earned([result()])).toEqual(["first_test", "perfect_form"]);
  });

  test("results waiting for a coach review don't count", () => {
    const pending = result({ percentile: 95, review: { status: "pending" } });
    expect(countsForRanking(pending)).toBe(false);
    expect(earned([pending])).toEqual([]);
  });
});

describe("coach email levels", () => {
  test.each([
    ["ravi@sai.gov.in", "official"],
    ["coach@lnipe.edu.in", "official"],
    ["ravi@gov.in", "government"],
    ["ravi@sports.tn.gov.in", "government"],   // sub-domains count too
    ["ravi@gmail.com", null],
    ["ravi@fakegov.in", null],                 // must be ".gov.in", not just ending in "gov.in"
  ])("%s -> %s", (email, level) => {
    expect(emailLevel(email)).toBe(level);
  });

  test("only a hash of the link code is stored", () => {
    expect(hashToken("abc")).toHaveLength(64);
    expect(hashToken("abc")).not.toContain("abc");
  });
});

describe("login tokens", () => {
  const user = { id: "u1", email: "a@b.com", name: "A", role: "athlete", passwordHash: "secret-hash" };

  test("a token can be read back", () => {
    expect(verifyToken(createToken(user))).toMatchObject({ sub: "u1", role: "athlete" });
  });

  test("a changed token is refused", () => {
    expect(() => verifyToken(createToken(user).slice(0, -2) + "xx")).toThrow();
  });

  test("the password hash is never sent to the browser", () => {
    expect(publicUser(user)).not.toHaveProperty("passwordHash");
  });
});

describe("input checks", () => {
  test("sign-up lists every problem", () => {
    try {
      validateRegistration({ name: "", email: "nope", password: "1", role: "admin" });
      throw new Error("should have failed");
    } catch (err) {
      expect(err.status).toBe(400);
      expect(err.details).toHaveLength(4);
    }
  });

  test("email is cleaned up", () => {
    const value = validateRegistration({ name: " Ravi ", email: " Ravi@Example.COM ", password: "long-enough-1", role: "coach" });
    expect(value).toMatchObject({ name: "Ravi", email: "ravi@example.com" });
  });

  test("athlete profile and test type", () => {
    expect(() => validateAthlete({ name: "A", age: 2, gender: "x", region: "", heightCm: 5 })).toThrow();
    expect(validateAthlete({ age: "17" }, { partial: true })).toEqual({ age: 17 });
    expect(() => validateTestType("burpee")).toThrow();
  });
});
