import { useCallback, useEffect, useState } from 'react';
import {
  fetchExamResult,
  fetchLeaderboard,
  fetchSubjects,
  resumeExam,
  startExam,
  submitExam,
} from './api';
import type {
  ActiveExamSession,
  AnswerOption,
  DifficultyLevel,
  ExamResult,
  ExamTrack,
  LeaderboardEntry,
  PublicScoreEntry,
  QuestionReviewItem,
} from './types';
import { Navbar, type AppView } from './components/Navbar';
import { HomePage } from './components/HomePage';
import { ExamPage } from './components/ExamPage';
import { ResultPage } from './components/ResultPage';
import { LeaderboardPage } from './components/LeaderboardPage';
import { LiveClassStudent } from './components/LiveClassStudent';
import { AdminDashboard } from './components/AdminDashboard';

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [subjectCounts, setSubjectCounts] = useState<Record<string, number>>({});
  const [loadingCounts, setLoadingCounts] = useState(true);

  const [activeExam, setActiveExam] = useState<ActiveExamSession | null>(null);
  const [examResult, setExamResult] = useState<{
    result: ExamResult;
    review: QuestionReviewItem[];
  } | null>(null);

  const [liveClassJoin, setLiveClassJoin] = useState<{
    name: string;
    classCode: string;
  }>({ name: '', classCode: '' });

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [allScores, setAllScores] = useState<PublicScoreEntry[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  // Admin bearer token kept strictly in React memory
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const loadSubjects = useCallback(async () => {
    setLoadingCounts(true);
    try {
      const data = await fetchSubjects();
      setSubjectCounts(data.counts);
    } catch {
      // Ignore transient error
    } finally {
      setLoadingCounts(false);
    }
  }, []);

  const loadLeaderboard = useCallback(async () => {
    setLoadingLeaderboard(true);
    try {
      const data = await fetchLeaderboard();
      setLeaderboard(data.leaderboard);
      setAllScores(data.scores || []);
    } catch {
      // Ignore
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  // Restore active exam or result slip on browser refresh via URL query params
  useEffect(() => {
    void loadSubjects();

    const params = new URLSearchParams(window.location.search);
    const examId = params.get('exam');
    const resultId = params.get('result');
    const page = params.get('view');

    if (examId) {
      resumeExam(examId)
        .then((res) => {
          if (res.submitted) {
            setExamResult({ result: res.result, review: res.review });
            setView('result');
            window.history.replaceState({}, '', `?result=${encodeURIComponent(examId)}`);
          } else {
            setActiveExam(res);
            setView('exam');
          }
        })
        .catch(() => {
          window.history.replaceState({}, '', '/');
        });
    } else if (resultId) {
      fetchExamResult(resultId)
        .then((res) => {
          setExamResult(res);
          setView('result');
        })
        .catch(() => {
          window.history.replaceState({}, '', '/');
        });
    } else if (page === 'leaderboard' || page === 'scores') {
      setView('leaderboard');
      void loadLeaderboard();
    } else if (page === 'live_class') {
      setView('live_class');
    } else if (page === 'admin') {
      setView('admin');
    }
  }, [loadSubjects, loadLeaderboard]);

  const handleNavigate = (nextView: AppView) => {
    setView(nextView);
    if (nextView === 'home') {
      window.history.replaceState({}, '', '/');
    } else if (nextView === 'leaderboard') {
      window.history.replaceState({}, '', '?view=leaderboard');
      void loadLeaderboard();
    } else if (nextView === 'live_class') {
      window.history.replaceState({}, '', '?view=live_class');
    } else if (nextView === 'admin') {
      window.history.replaceState({}, '', '?view=admin');
    }
  };

  const handleStartExam = async (payload: {
    studentName: string;
    studentPhone: string;
    examType: ExamTrack;
    level: DifficultyLevel;
    subject2: string;
    subject3: string;
    subject4: string;
  }) => {
    const session = await startExam(payload);
    setExamResult(null);
    setActiveExam(session);
    setView('exam');
    window.history.replaceState({}, '', `?exam=${encodeURIComponent(session.attemptId)}`);
  };

  const handleJoinLiveClass = (payload: { name: string; classCode: string }) => {
    setLiveClassJoin(payload);
    setView('live_class');
    window.history.replaceState({}, '', '?view=live_class');
  };

  const handleSubmitExam = useCallback(
    async (
      answers: Record<string, AnswerOption>,
      reason: 'timeout' | 'left_exam' | null = null
    ) => {
      if (!activeExam) return;
      const submitted = await submitExam(activeExam.attemptId, answers, reason);
      setExamResult(submitted);
      setActiveExam(null);
      setView('result');
      window.history.replaceState(
        {},
        '',
        `?result=${encodeURIComponent(submitted.result.resultId)}`
      );
    },
    [activeExam]
  );

  const handleTryAgain = () => {
    setExamResult(null);
    setActiveExam(null);
    setView('home');
    window.history.replaceState({}, '', '/');
  };

  return (
    <div className="min-h-screen bg-emerald-50/40 text-slate-900">
      <Navbar
        currentView={view}
        onNavigate={handleNavigate}
        examInProgress={Boolean(activeExam)}
      />

      {view === 'home' && (
        <HomePage
          subjectCounts={subjectCounts}
          loadingCounts={loadingCounts}
          onStartExam={handleStartExam}
          onJoinLiveClass={handleJoinLiveClass}
          onOpenAdminTeacher={() => handleNavigate('admin')}
        />
      )}

      {view === 'exam' && activeExam && (
        <ExamPage session={activeExam} onSubmitExam={handleSubmitExam} />
      )}

      {view === 'result' && examResult && (
        <ResultPage
          result={examResult.result}
          review={examResult.review}
          onTryAgain={handleTryAgain}
          onViewScores={() => handleNavigate('leaderboard')}
        />
      )}

      {view === 'live_class' && (
        <LiveClassStudent
          initialName={liveClassJoin.name}
          initialClassCode={liveClassJoin.classCode}
          onExit={() => handleNavigate('home')}
        />
      )}

      {view === 'leaderboard' && (
        <LeaderboardPage
          entries={leaderboard}
          allScores={allScores}
          loading={loadingLeaderboard}
          onRefresh={loadLeaderboard}
          onStartExamClick={() => handleNavigate('home')}
        />
      )}

      {view === 'admin' && (
        <AdminDashboard
          token={adminToken}
          onTokenChange={setAdminToken}
          onQuestionsUpdated={loadSubjects}
        />
      )}
    </div>
  );
}
