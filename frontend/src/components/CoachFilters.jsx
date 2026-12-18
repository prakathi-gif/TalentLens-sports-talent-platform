// One row of filters (test, age group, gender and, optionally, region) shared by
// the leaderboard and analytics pages. The values live in the URL (?testType=situp&...),
// so going back to the page keeps the filters, and a filtered view can be shared as a link.
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../api/client";
import { TEST_NAMES } from "./ui";

export function useFilters(defaults) {
  const [params, setParams] = useSearchParams();
  const filters = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (params.get(key) !== null) filters[key] = params.get(key);
  }
  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  return [filters, setFilter];
}

export default function CoachFilters({ filters, setFilter, showRegion = false }) {
  const [ageGroups, setAgeGroups] = useState([]);
  const [region, setRegion] = useState(filters.region || "");

  useEffect(() => {
    api.getAgeGroups().then(setAgeGroups).catch(() => {});
  }, []);

  // Wait until the coach stops typing (400 ms) before filtering by region.
  useEffect(() => {
    if (!showRegion || region === (filters.region || "")) return;
    const timer = setTimeout(() => setFilter("region", region.trim()), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);

  return (
    <div className="flex flex-wrap gap-2">
      <select aria-label="Test" className="input w-auto" value={filters.testType} onChange={(e) => setFilter("testType", e.target.value)}>
        {Object.entries(TEST_NAMES).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <select aria-label="Age group" className="input w-auto" value={filters.ageGroup} onChange={(e) => setFilter("ageGroup", e.target.value)}>
        <option value="">All ages</option>
        {ageGroups.map((g) => (
          <option key={g.id} value={g.id}>
            Age {g.id}
          </option>
        ))}
      </select>
      <select aria-label="Gender" className="input w-auto" value={filters.gender} onChange={(e) => setFilter("gender", e.target.value)}>
        <option value="">All genders</option>
        <option value="female">Female</option>
        <option value="male">Male</option>
        <option value="other">Other</option>
      </select>
      {showRegion && (
        <input aria-label="Region" className="input w-44" placeholder="Region (e.g. Kerala)" value={region} onChange={(e) => setRegion(e.target.value)} />
      )}
    </div>
  );
}
