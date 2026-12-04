import { GraduationCap } from 'lucide-react';

export type AppView = 'home' | 'exam' | 'result' | 'leaderboard' | 'live_class' | 'admin';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  examInProgress?: boolean;
}

export function Navbar({ currentView, onNavigate, examInProgress }: NavbarProps) {
  if (examInProgress && currentView === 'exam') {
    return null;
  }

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-emerald-200 no-print">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-700 rounded-md cursor-pointer"
        >
          <span className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className="text-sm sm:text-lg font-extrabold tracking-tight text-emerald-950">
            BC Enterprise
          </span>
        </button>

        <nav className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-semibold text-slate-600 overflow-x-auto">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`py-2 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              currentView === 'home'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent hover:text-emerald-700'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('live_class')}
            className={`py-2 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              currentView === 'live_class'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent hover:text-emerald-700'
            }`}
          >
            Live Class
          </button>
          <button
            type="button"
            onClick={() => onNavigate('leaderboard')}
            className={`py-2 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              currentView === 'leaderboard'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent hover:text-emerald-700'
            }`}
          >
            Scores
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`py-2 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              currentView === 'admin'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent hover:text-emerald-700'
            }`}
          >
            Admin / Teacher
          </button>
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-4 py-2.5 min-h-[42px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start CBT
          </button>
        </div>
      </div>
    </header>
  );
}
