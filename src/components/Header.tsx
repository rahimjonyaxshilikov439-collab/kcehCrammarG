import { BookOpen, LogOut, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import type { AppView, Student } from '../types';

interface HeaderProps {
  currentView: AppView;
  student: Student | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (view: AppView) => void;
  onLogoutStudent: () => void;
  onOpenTeacherModal: () => void;
}

export function Header({
  currentView,
  student,
  theme,
  onToggleTheme,
  onNavigate,
  onLogoutStudent,
  onOpenTeacherModal,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#090E1A]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate(student ? 'units' : 'login')}
          className="flex items-center gap-2 text-left focus:outline-none group shrink-0"
        >
          <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-600 text-white shadow-sm ring-1 ring-white/15 group-hover:from-sky-400 group-hover:to-indigo-500 transition-colors">
            <BookOpen className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-sm sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
              GrammarCheck
            </span>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
              Grammarway 3 · Intermediate
            </span>
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Asosiy navigatsiya" className="flex items-center gap-0.5 sm:gap-1.5 min-w-0">
          {student && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('units')}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  currentView === 'units'
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-1 dark:ring-sky-400/25'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                Unitlar
              </button>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                aria-label="Shaxsiy profil"
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  currentView === 'profile'
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-1 dark:ring-sky-400/25'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <User className="h-4 w-4 hidden sm:inline" />
                <span className="sm:hidden">Profil</span>
                <span className="hidden sm:inline">Shaxsiy profil</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              if (currentView === 'teacher') return;
              onOpenTeacherModal();
            }}
            className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              currentView === 'teacher'
                ? 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-1 dark:ring-violet-400/25'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="h-4 w-4 hidden sm:inline" />
            <span>Oʻqituvchi</span>
          </button>
        </nav>

        {/* Zone 3: Theme toggle + active student exit */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Kunduzgi rejimga oʻtish' : 'Tun rejimiga oʻtish'}
            title={theme === 'dark' ? 'Kunduzgi rejim' : 'Tun rejimi'}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#10182B] text-slate-700 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-[#152038] transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4 text-indigo-600" />}
          </button>

          {student && (
            <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 border-l border-slate-200 dark:border-white/[0.08]">
              <span className="hidden md:flex flex-col text-right leading-tight">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[140px]">
                  {student.fullName}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {student.classCode}-sinf
                </span>
              </span>
              <button
                type="button"
                onClick={onLogoutStudent}
                aria-label="Chiqish"
                title="Boshqa oʻquvchi sifatida kirish"
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#10182B] px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#152038] transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Chiqish</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
