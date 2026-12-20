// All pages and their URLs.
import { Navigate, Route, Routes } from "react-router";
import Layout from "./components/Layout";
import RequireRole from "./components/RequireRole";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ProfilePage from "./pages/athlete/ProfilePage";
import TestsPage from "./pages/athlete/TestsPage";
import TakeTestPage from "./pages/athlete/TakeTestPage";
import JobProgressPage from "./pages/athlete/JobProgressPage";
import ResultPage from "./pages/athlete/ResultPage";
import HistoryPage from "./pages/athlete/HistoryPage";
import LeaderboardPage from "./pages/coach/LeaderboardPage";
import AthleteDetailPage from "./pages/coach/AthleteDetailPage";
import ShortlistPage from "./pages/coach/ShortlistPage";
import AnalyticsPage from "./pages/coach/AnalyticsPage";
import ReviewsPage from "./pages/coach/ReviewsPage";
import CoachVerifyPage from "./pages/coach/CoachVerifyPage";
import CoachEmailConfirmPage from "./pages/coach/CoachEmailConfirmPage";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        {/* The link in the coach's official email (works without logging in) */}
        <Route path="/coach/verify-email" element={<CoachEmailConfirmPage />} />

        {/* Athlete pages */}
        <Route element={<RequireRole role="athlete" />}>
          <Route path="/athlete/profile" element={<ProfilePage />} />
          <Route path="/athlete/tests" element={<TestsPage />} />
          <Route path="/athlete/tests/:testId" element={<TakeTestPage />} />
          <Route path="/athlete/jobs/:jobId" element={<JobProgressPage />} />
          <Route path="/athlete/results/:resultId" element={<ResultPage />} />
          <Route path="/athlete/history" element={<HistoryPage />} />
        </Route>

        {/* Coach pages */}
        <Route element={<RequireRole role="coach" />}>
          <Route path="/coach" element={<Navigate to="/coach/leaderboard" replace />} />
          <Route path="/coach/verify" element={<CoachVerifyPage />} />
          <Route path="/coach/leaderboard" element={<LeaderboardPage />} />
          <Route path="/coach/athletes/:athleteId" element={<AthleteDetailPage />} />
          <Route path="/coach/results/:resultId" element={<ResultPage viewer="coach" />} />
          <Route path="/coach/shortlist" element={<ShortlistPage />} />
          <Route path="/coach/analytics" element={<AnalyticsPage />} />
          <Route path="/coach/reviews" element={<ReviewsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
