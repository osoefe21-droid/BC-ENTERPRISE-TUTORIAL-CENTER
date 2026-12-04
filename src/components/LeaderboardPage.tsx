import { useMemo, useState } from 'react';
import { Trophy, Users, Search, RefreshCw } from 'lucide-react';
import type { LeaderboardEntry, PublicScoreEntry } from '../types';

interface LeaderboardPageProps {
  entries: LeaderboardEntry[];
  allScores: PublicScoreEntry[];
  loading: boolean;
  onRefresh: () => void;
  onStartExamClick: () => void;
}

type ScoresTab = 'all' | 'top10';
type SortOrder = 'recent' | 'highest';

export function LeaderboardPage({
  entries,
  allScores,
  loading,
  onRefresh,
  onStartExamClick,
}: LeaderboardPageProps) {
  const [activeTab, setActiveTab] = useState<ScoresTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent');

  const stats = useMemo(() => {
    if (allScores.length === 0) {
      return { total: 0, highest: 0, average: 0 };
    }
    const highest = Math.max(...allScores.map((s) => s.totalScore));
    const avg = Math.round(
      allScores.reduce((acc, s) => acc + s.totalScore, 0) / allScores.length
    );
    return { total: allScores.length, highest, average: avg };
  }, [allScores]);

  const filteredAllScores = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? allScores.filter((s) => s.studentName.toLowerCase().includes(q))
      : [...allScores];
    if (sortOrder === 'highest') {
      list.sort((a, b) => b.totalScore - a.totalScore);
    } else {
      list.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return list;
  }, [allScores, searchQuery, sortOrder]);

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 py-6 sm:py-10">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
        {/* Header Banner */}
        <div className="bg-emerald-800 text-white rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-emerald-200 text-xs font-semibold">
              <Trophy className="w-4 h-4" aria-hidden="true" />
              <span>BC ENTERPRISE SCOREBOARD</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold">
              Students’ JAMB &amp; WAEC Scores
            </h1>
            <p className="text-sm text-emerald-100">
              View all candidates’ scores, difficulty levels, percentages, and the Top 10 leaderboard.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onStartExamClick}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-bold text-sm whitespace-nowrap cursor-pointer"
            >
              Take Exam
            </button>
          </div>
        </div>

        {/* Quick Summary Strip */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-xl border border-emerald-200 p-4 text-center">
            <div className="text-xs font-semibold text-slate-500">Total Exams</div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-900 tabular-nums mt-1">
              {stats.total}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-200 p-4 text-center">
            <div className="text-xs font-semibold text-slate-500">Highest Score</div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-700 tabular-nums mt-1">
              {stats.highest}
              <span className="text-xs font-semibold text-slate-400"> / 400</span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-200 p-4 text-center">
            <div className="text-xs font-semibold text-slate-500">Average Score</div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-800 tabular-nums mt-1">
              {stats.average}
              <span className="text-xs font-semibold text-slate-400"> / 400</span>
            </div>
          </div>
        </div>

        {/* View Toggle & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-emerald-100 self-start">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-emerald-800 hover:text-emerald-950'
              }`}
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>All Scores ({allScores.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('top10')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'top10'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-emerald-800 hover:text-emerald-950'
              }`}
            >
              <Trophy className="w-4 h-4" aria-hidden="true" />
              <span>Top 10</span>
            </button>
          </div>

          {activeTab === 'all' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:flex-none">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student name..."
                  className="w-full sm:w-56 min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <select
                aria-label="Sort scores"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
              >
                <option value="recent">Most Recent</option>
                <option value="highest">Highest Score</option>
              </select>
            </div>
          )}
        </div>

        {/* Scores Card List */}
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-slate-500 text-sm">Loading scores...</div>
          ) : activeTab === 'all' ? (
            filteredAllScores.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-slate-700 font-semibold">
                  {allScores.length === 0
                    ? 'No exam scores recorded yet.'
                    : 'No student matched your search.'}
                </p>
                {allScores.length === 0 && (
                  <button
                    type="button"
                    onClick={onStartExamClick}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm cursor-pointer"
                  >
                    Start Exam Now
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredAllScores.map((item) => (
                  <div
                    key={item.resultId}
                    className="p-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-base">
                          {item.studentName}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                          {item.examType} · {item.level}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            item.totalScore >= 200
                              ? 'text-emerald-700'
                              : item.totalScore >= 150
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }`}
                        >
                          · {item.percentage}% ({item.grade})
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                        {item.subjectScores.map((s) => (
                          <span key={s.subject} className="tabular-nums">
                            {s.subject}: <strong className="text-slate-800">{s.score}/100</strong>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {new Date(item.createdAt).toLocaleString('en-NG', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                      <div className="font-mono font-extrabold text-xl text-emerald-800 tabular-nums">
                        {item.totalScore}
                        <span className="text-xs font-semibold text-slate-400"> / 400</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : entries.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-slate-700 font-semibold">No exam results recorded yet.</p>
              <button
                type="button"
                onClick={onStartExamClick}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm cursor-pointer"
              >
                Start Exam Now
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {entries.map((entry) => (
                <div
                  key={entry.resultId}
                  className="p-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-10 h-10 rounded-xl font-mono font-extrabold text-base flex items-center justify-center shrink-0 tabular-nums ${
                        entry.rank === 1
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : entry.rank <= 3
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      #{entry.rank}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-base">
                          {entry.studentName}
                        </span>
                        <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                          {entry.examType} · {entry.level} · {entry.percentage}%
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {entry.subjectScores
                          .map((s) => `${s.subject}: ${s.score}/100`)
                          .join(' · ')}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <span className="text-xs font-semibold text-slate-500">
                      {new Date(entry.createdAt).toLocaleDateString('en-NG', {
                        dateStyle: 'medium',
                      })}
                    </span>
                    <div className="font-mono font-extrabold text-xl text-emerald-800 tabular-nums">
                      {entry.totalScore}
                      <span className="text-xs font-semibold text-slate-400"> / 400</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
