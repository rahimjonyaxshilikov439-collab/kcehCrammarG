import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  Flag,
  LayoutGrid,
  Maximize2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  CheatEvent,
  CheatEventType,
  ShuffledQuestion,
  Student,
  TestAttempt,
  UnitInfo,
} from '../types';
import { getQuestionsForUnit, QUESTION_MAP } from '../data/questions';
import {
  formatDurationUz,
  gradeShuffledQuiz,
  prepareShuffledQuiz,
} from '../utils/quizEngine';
import { recordCheatEvent } from '../services/storage';

interface TestRunnerProps {
  student: Student;
  unit: UnitInfo;
  timerMinutes: number;
  onFinishAttempt: (attempt: TestAttempt) => Promise<void>;
  onCheatRecorded: (updatedStudent: Student) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export function TestRunner({
  student,
  unit,
  timerMinutes,
  onFinishAttempt,
  onCheatRecorded,
}: TestRunnerProps) {
  const totalTimeSeconds = timerMinutes * 60;

  const [questions] = useState<ShuffledQuestion[]>(() =>
    prepareShuffledQuiz(getQuestionsForUnit(unit.id))
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [timeLeft, setTimeLeft] = useState(totalTimeSeconds);
  const [showMap, setShowMap] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Passwordless Screen Hide ("Yangi Cheater Menu") & live monitoring state
  const [isScreenHidden, setIsScreenHidden] = useState(false);
  const [hideReason, setHideReason] = useState<CheatEventType>('fullscreen_exit');
  const [sessionFullscreenExits, setSessionFullscreenExits] = useState(0);
  const [sessionTabSwitches, setSessionTabSwitches] = useState(0);
  const [resumingFullscreen, setResumingFullscreen] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
  const finishedRef = useRef<boolean>(false);
  const wasFullscreenActiveRef = useRef<boolean>(
    typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const activeCheatRef = useRef<{
    event: CheatEvent;
    startedAtMs: number;
  } | null>(null);
  const sessionFullscreenExitsRef = useRef(0);
  const sessionTabSwitchesRef = useRef(0);

  const persistEvent = useCallback(
    async (event: CheatEvent) => {
      const updated = await recordCheatEvent(student.id, event);
      if (updated) {
        onCheatRecorded(updated);
      }
    },
    [onCheatRecorded, student.id]
  );

  const triggerScreenHide = useCallback(
    (type: CheatEventType) => {
      if (finishedRef.current) return;

      setShowMap(false);
      setConfirmFinish(false);
      setIsScreenHidden(true);
      setHideReason((prev) => (prev === 'tab_switch' ? 'tab_switch' : type));

      const current = activeCheatRef.current;
      if (current) {
        // Upgrade fullscreen_exit -> tab_switch if student also switched away from the app/tab
        if (current.event.type !== 'tab_switch' && type === 'tab_switch') {
          current.event = { ...current.event, type: 'tab_switch' };
          sessionTabSwitchesRef.current += 1;
          setSessionTabSwitches(sessionTabSwitchesRef.current);
          void persistEvent(current.event);
        }
        return;
      }

      const newEvent: CheatEvent = {
        id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        unitId: unit.id,
        type,
        timestamp: new Date().toISOString(),
      };
      activeCheatRef.current = {
        event: newEvent,
        startedAtMs: Date.now(),
      };

      if (type === 'tab_switch') {
        sessionTabSwitchesRef.current += 1;
        setSessionTabSwitches(sessionTabSwitchesRef.current);
      } else {
        sessionFullscreenExitsRef.current += 1;
        setSessionFullscreenExits(sessionFullscreenExitsRef.current);
      }

      void persistEvent(newEvent);
    },
    [persistEvent, unit.id]
  );

  const finalizeScreenHide = useCallback(() => {
    const active = activeCheatRef.current;
    if (active) {
      const awaySeconds = Math.max(
        1,
        Math.round((Date.now() - active.startedAtMs) / 1000)
      );
      const updatedEvent: CheatEvent = {
        ...active.event,
        awaySeconds,
      };
      activeCheatRef.current = null;
      void persistEvent(updatedEvent);
    }
    setIsScreenHidden(false);
  }, [persistEvent]);

  // Monitor fullscreen exits, tab switches (visibilitychange), and window blur
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      wasFullscreenActiveRef.current = true;
    }

    const handleFullscreenChange = () => {
      if (document.fullscreenElement) {
        wasFullscreenActiveRef.current = true;
        if (activeCheatRef.current && document.visibilityState === 'visible') {
          finalizeScreenHide();
        }
      } else if (wasFullscreenActiveRef.current && !finishedRef.current) {
        triggerScreenHide('fullscreen_exit');
      }
    };

    const handleVisibilityChange = () => {
      if (finishedRef.current) return;
      if (document.visibilityState === 'hidden') {
        triggerScreenHide('tab_switch');
      }
    };

    const handleWindowBlur = () => {
      if (finishedRef.current) return;
      triggerScreenHide('tab_switch');
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [finalizeScreenHide, triggerScreenHide]);

  const handleReturnToFullscreen = async () => {
    if (resumingFullscreen) return;
    setResumingFullscreen(true);
    try {
      if (
        typeof document !== 'undefined' &&
        document.documentElement.requestFullscreen &&
        !document.fullscreenElement
      ) {
        try {
          await document.documentElement.requestFullscreen();
          wasFullscreenActiveRef.current = true;
          finalizeScreenHide();
          return;
        } catch {
          // If fullscreen was previously supported, keep screen hidden unless granted;
          // if browser/iframe blocks fullscreen entirely, allow continuing after monitoring log.
          if (!wasFullscreenActiveRef.current) {
            finalizeScreenHide();
          }
          return;
        }
      }
      finalizeScreenHide();
    } finally {
      setResumingFullscreen(false);
    }
  };

  const handleSubmitTest = useCallback(async () => {
    if (finishedRef.current || submitting) return;
    finishedRef.current = true;
    setSubmitting(true);

    const graded = gradeShuffledQuiz(questions, answers, QUESTION_MAP);
    const elapsedSeconds = Math.min(
      totalTimeSeconds,
      Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
    );

    const attempt: TestAttempt = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      studentId: student.id,
      unitId: unit.id,
      score: graded.score,
      correctCount: graded.correctCount,
      totalQuestions: graded.totalQuestions,
      percentage: graded.percentage,
      durationSeconds: elapsedSeconds,
      createdAt: new Date().toISOString(),
      wrongAnswers: graded.wrongAnswers,
      cheatExits:
        sessionFullscreenExitsRef.current + sessionTabSwitchesRef.current,
      aiSuspectedCount: sessionTabSwitchesRef.current,
    };

    if (typeof document !== 'undefined' && document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore fullscreen exit errors
      }
    }

    await onFinishAttempt(attempt);
  }, [
    answers,
    onFinishAttempt,
    questions,
    student.id,
    submitting,
    totalTimeSeconds,
    unit.id,
  ]);

  // Countdown timer keeps ticking even when Screen Hide is active so students cannot pause to search AI
  useEffect(() => {
    if (submitting) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          void handleSubmitTest();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [handleSubmitTest, submitting]);

  const currentQuestion = questions[currentIndex];
  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  const selectOption = useCallback(
    (optionIndex: number) => {
      if (!currentQuestion || isScreenHidden) return;
      setAnswers((prev) => ({
        ...prev,
        [currentQuestion.originalId]: optionIndex,
      }));
    },
    [currentQuestion, isScreenHidden]
  );

  const toggleFlag = useCallback(() => {
    if (!currentQuestion || isScreenHidden) return;
    setFlagged((prev) => ({
      ...prev,
      [currentQuestion.originalId]: !prev[currentQuestion.originalId],
    }));
  }, [currentQuestion, isScreenHidden]);

  // Keyboard shortcuts: A-D / 1-4, Left/Right arrows, F
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isScreenHidden || showMap || confirmFinish) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'a' || key === '1') {
        selectOption(0);
      } else if (key === 'b' || key === '2') {
        selectOption(1);
      } else if (key === 'c' || key === '3') {
        selectOption(2);
      } else if (key === 'd' || key === '4') {
        selectOption(3);
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex((idx) => Math.min(questions.length - 1, idx + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((idx) => Math.max(0, idx - 1));
      } else if (key === 'f') {
        toggleFlag();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmFinish, isScreenHidden, questions.length, selectOption, showMap, toggleFlag]);

  if (!currentQuestion) {
    return null;
  }

  const selectedOpt = answers[currentQuestion.originalId] ?? null;
  const isFlagged = Boolean(flagged[currentQuestion.originalId]);
  const isDangerTime = timeLeft <= 60;
  const progressPct = Math.round((answeredCount / questions.length) * 100);
  const totalSessionExits = sessionFullscreenExits + sessionTabSwitches;

  return (
    <div className="min-h-screen app-canvas flex flex-col relative">
      {/* Test UI — blurred & non-interactive whenever Screen Hide is active */}
      <div
        aria-hidden={isScreenHidden}
        className={`flex-1 flex flex-col transition-all duration-200 ${
          isScreenHidden ? 'blur-xl opacity-15 pointer-events-none select-none' : ''
        }`}
      >
        {/* Minimal Distraction-Free Top Bar */}
        <div className="sticky top-0 z-20 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-[#090E1A]/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                Unit {unit.id} · {student.fullName}
              </p>
              <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {unit.title}
              </h1>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <div
                data-testid="test-timer"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-sm font-bold tabular-nums ${
                  isDangerTime
                    ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300'
                    : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D1424] text-slate-900 dark:text-slate-100'
                }`}
              >
                <Clock className="h-4 w-4" />
                <span>{formatDurationUz(timeLeft)}</span>
              </div>

              <button
                type="button"
                onClick={() => setShowMap(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D1424] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141E36] transition-colors"
              >
                <LayoutGrid className="h-4 w-4" />
                <span className="hidden sm:inline">Savollar xaritasi</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmFinish(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Yakunlash</span>
              </button>
            </div>
          </div>

          {/* Thin Progress Track */}
          <div className="h-1 w-full bg-slate-100 dark:bg-white/[0.06]">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Main Centered Question Canvas */}
        <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 flex flex-col justify-between gap-6">
          <div className="rounded-2xl satin-card p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 tabular-nums">
                Savol {currentIndex + 1} / {questions.length} · Javob berilgan: {answeredCount}
              </span>

              <button
                type="button"
                onClick={toggleFlag}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  isFlagged
                    ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{isFlagged ? 'Belgilangan' : 'Keyinga belgilash (F)'}</span>
              </button>
            </div>

            <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-50 leading-relaxed">
              {currentQuestion.question}
            </h2>

            <div className="space-y-3" role="radiogroup" aria-label="Javob variantlari">
              {currentQuestion.shuffledOptions.map((optText, idx) => {
                const isSelected = selectedOpt === idx;
                return (
                  <button
                    key={`${currentQuestion.originalId}-${idx}`}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => selectOption(idx)}
                    className={`w-full text-left flex items-start gap-3.5 rounded-xl border p-4 transition-all ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50/90 dark:border-sky-400/70 dark:bg-sky-500/12 ring-1 ring-sky-600 dark:ring-sky-400/50'
                        : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#080D1A] hover:border-slate-300 dark:hover:border-white/[0.18] hover:bg-slate-50 dark:hover:bg-[#10182C]'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                        isSelected
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {LETTERS[idx]}
                    </span>
                    <span className="pt-0.5 text-sm sm:text-base text-slate-900 dark:text-slate-100">
                      {optText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Navigation Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D1424] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141E36] disabled:opacity-40 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Oldingi</span>
            </button>

            <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-500">
              Klaviatura: A–D / 1–4 javob · ← → oʻtish · F belgilash
            </span>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-600 dark:hover:bg-sky-500 transition-colors"
              >
                <span>Keyingi</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmFinish(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
              >
                <Send className="h-4 w-4" />
                <span>Testni yakunlash</span>
              </button>
            )}
          </div>
        </main>
      </div>

      {/* Yangi Cheater Menu — Screen Hide Overlay (Passwordless Monitoring) */}
      {isScreenHidden && (
        <div
          data-testid="cheater-screen-hide"
          role="dialog"
          aria-modal="true"
          aria-label="Yangi Cheater Menu — Fullscreen ogohlantirishi"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/94 backdrop-blur-lg p-4 text-white"
        >
          <div className="w-full max-w-lg rounded-3xl border border-rose-500/35 bg-gradient-to-b from-[#101627] via-[#0C1220] to-[#080C17] p-6 sm:p-8 shadow-2xl shadow-rose-950/35 space-y-6">
            {/* Top Status Strip */}
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300">
                <Activity className="h-3.5 w-3.5 text-rose-400" />
                <span>Yangi Cheater Menu · Screen Hide</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131B2E] px-2.5 py-1 font-mono text-xs font-bold text-slate-200 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                <span>{formatDurationUz(timeLeft)}</span>
              </span>
            </div>

            {/* Central Cheater Title & Icon */}
            <div className="text-center space-y-3">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
                <EyeOff className="h-8 w-8" />
              </div>

              <div className="space-y-1">
                <div className="font-display text-4xl sm:text-5xl font-black tracking-tight bg-gradient-to-r from-rose-400 via-amber-300 to-rose-400 bg-clip-text text-transparent">
                  Cheater
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Iltimos, fullscreen rejimiga oʻting
                </h2>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
                {hideReason === 'tab_switch'
                  ? 'Test vaqtida ilovadan chiqish yoki boshqa oyna/AI vositasiga oʻtish aniqlandi. Xavfsizlik uchun savollar yashirildi.'
                  : 'Test vaqtida toʻliq ekran (fullscreen) rejimidan chiqilgani aniqlandi. Savollarni koʻrish uchun fullscreen rejimiga qayting.'}
              </p>
            </div>

            {/* Live Monitoring Cards */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl border border-white/[0.08] bg-[#080C17] p-3">
                <p className="text-[11px] font-medium text-slate-400">Chiqishlar</p>
                <p className="mt-1 font-display text-lg font-bold text-rose-400 tabular-nums">
                  {totalSessionExits} marta
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#080C17] p-3">
                <p className="text-[11px] font-medium text-slate-400">AI / Tab nazorati</p>
                <p className="mt-1 font-display text-lg font-bold text-amber-300 tabular-nums">
                  {sessionTabSwitches > 0 ? `${sessionTabSwitches} gumon` : 'Faol'}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#080C17] p-3">
                <p className="text-[11px] font-medium text-slate-400">Unit</p>
                <p className="mt-1 font-display text-lg font-bold text-sky-400 tabular-nums">
                  Unit {unit.id}
                </p>
              </div>
            </div>

            {/* Additional Info Notice */}
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-left text-xs text-amber-100/90 leading-relaxed">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <p>
                Ushbu chiqish va tashqariga oʻtish holatlari <strong>Oʻqituvchi panelida</strong> akkauntingiz va{' '}
                <strong>Unit {unit.id}</strong> testi boʻyicha avtomatik qayd etildi. Parol shart emas — davom etish uchun tugmani bosing.
              </p>
            </div>

            {/* Passwordless Return Button */}
            <button
              type="button"
              disabled={resumingFullscreen}
              onClick={() => void handleReturnToFullscreen()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 px-5 py-3.5 text-sm sm:text-base font-bold text-white shadow-lg shadow-sky-950/50 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-60 transition-all"
            >
              <Maximize2 className="h-5 w-5" />
              <span>
                {resumingFullscreen
                  ? 'Fullscreen ochilmoqda...'
                  : 'Fullscreen rejimiga qaytish'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Question Map Modal */}
      {showMap && !isScreenHidden && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Savollar xaritasi"
        >
          <div className="w-full max-w-lg rounded-2xl satin-card p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Savollar xaritasi
              </h3>
              <button
                type="button"
                onClick={() => setShowMap(false)}
                aria-label="Yopish"
                className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-6 gap-2">
              {questions.map((q, idx) => {
                const isAnswered = answers[q.originalId] !== undefined;
                const isQFlagged = Boolean(flagged[q.originalId]);
                const isCurrent = idx === currentIndex;

                return (
                  <button
                    key={q.originalId}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowMap(false);
                    }}
                    className={`relative h-10 rounded-xl text-xs font-bold tabular-nums transition-colors border ${
                      isCurrent
                        ? 'border-sky-500 bg-sky-600 text-white'
                        : isAnswered
                        ? 'border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#080D1A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#131C30]'
                    }`}
                  >
                    {idx + 1}
                    {isQFlagged && (
                      <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#0D1424]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
              <span>Javob berilgan: {answeredCount}</span>
              <span>Qoldirilgan: {questions.length - answeredCount}</span>
              <span>Belgilangan: {Object.values(flagged).filter(Boolean).length}</span>
            </div>
          </div>
        </div>
      )}

      {/* Finish Confirmation Modal */}
      {confirmFinish && !isScreenHidden && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Testni yakunlash"
        >
          <div className="w-full max-w-md rounded-2xl satin-card p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
                <AlertOctagon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Testni yakunlaysizmi?
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Siz <strong className="tabular-nums">{questions.length}</strong> ta savoldan{' '}
                  <strong className="tabular-nums">{answeredCount}</strong> tasiga javob berdingiz.
                  {questions.length - answeredCount > 0 &&
                    ` Javob berilmagan ${questions.length - answeredCount} ta savol xato hisoblanadi.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmFinish(false)}
                className="rounded-xl border border-slate-200 dark:border-white/[0.1] px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Testga qaytish
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitTest()}
                className="rounded-xl bg-sky-600 hover:bg-sky-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Saqlanmoqda...' : 'Ha, yakunlash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
