import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';
import type { AiStudyRecommendation, RecommendationPriority } from '../types';

interface AiRecommendationCardProps {
  dataTestId?: string;
  title: string;
  subtitle?: string;
  recommendation?: AiStudyRecommendation;
  hasMistakes: boolean;
  noMistakesMessage: string;
  loading: boolean;
  error: string | null;
  onGenerate: (forceRefresh?: boolean) => void;
  compact?: boolean;
}

const PRIORITY_STYLES: Record<
  RecommendationPriority,
  { label: string; badgeClass: string }
> = {
  high: {
    label: 'Muhim',
    badgeClass:
      'border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  medium: {
    label: 'Oʻrta',
    badgeClass:
      'border-amber-200 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  low: {
    label: 'Qoʻshimcha',
    badgeClass:
      'border-sky-200 dark:border-sky-500/35 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
};

export function AiRecommendationCard({
  dataTestId,
  title,
  subtitle,
  recommendation,
  hasMistakes,
  noMistakesMessage,
  loading,
  error,
  onGenerate,
  compact = false,
}: AiRecommendationCardProps) {
  return (
    <section
      data-testid={dataTestId}
      className={`rounded-2xl satin-card ${compact ? 'p-4 sm:p-5' : 'p-6 sm:p-8'} space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50 dark:bg-violet-500/12 text-violet-600 dark:text-violet-300">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {title}
              </h2>
              <span className="rounded-md border border-violet-200 dark:border-violet-500/30 bg-violet-50 dark:bg-violet-500/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                {recommendation?.model === 'grammarway-diagnostic'
                  ? 'Smart tahlil'
                  : 'AI-tavsiya'}
              </span>
            </div>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {hasMistakes && recommendation && !loading && (
          <button
            type="button"
            onClick={() => onGenerate(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D1424] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141E36] transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Qayta tahlil qilish</span>
          </button>
        )}
      </div>

      {!hasMistakes ? (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 p-4 text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="text-xs sm:text-sm font-medium leading-relaxed">
            {noMistakesMessage}
          </p>
        </div>
      ) : loading ? (
        <div className="space-y-3 rounded-xl satin-subcard p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-600 dark:text-violet-300">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            <span>AI xato savollarni va Grammarway 3 mavzularini tahlil qilmoqda...</span>
          </div>
          <div className="space-y-2 animate-pulse">
            <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-white/[0.08]" />
            <div className="h-3.5 w-1/2 rounded bg-slate-200 dark:bg-white/[0.06]" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="h-20 rounded-xl bg-slate-200/80 dark:bg-white/[0.05]" />
              <div className="h-20 rounded-xl bg-slate-200/80 dark:bg-white/[0.05]" />
            </div>
          </div>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 p-4 text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-semibold">AI tahlilini olib boʻlmadi</p>
              <p className="text-xs opacity-90 leading-relaxed">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onGenerate(false)}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Qayta urinish</span>
          </button>
        </div>
      ) : recommendation ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-violet-200/80 dark:border-violet-500/25 bg-violet-50/60 dark:bg-violet-500/[0.08] p-4">
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
              {recommendation.summary}
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <BookOpen className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
              <span>Takrorlash kerak boʻlgan mavzular ({recommendation.topicsToReview.length})</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {recommendation.topicsToReview.map((item, idx) => {
                const priorityMeta = PRIORITY_STYLES[item.priority] ?? PRIORITY_STYLES.medium;
                return (
                  <div
                    key={`${item.topic}-${idx}`}
                    className="rounded-xl satin-subcard p-4 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          {typeof item.unitId === 'number' && (
                            <span className="inline-block rounded-md border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                              Unit {item.unitId}
                            </span>
                          )}
                          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {item.topic}
                          </h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.badgeClass}`}
                        >
                          {priorityMeta.label}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.reason}
                      </p>
                    </div>

                    {item.actionTip && (
                      <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06] text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                        <strong className="font-semibold">Tavsiya: </strong>
                        {item.actionTip}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200/80 dark:border-sky-500/25 bg-sky-50/60 dark:bg-sky-500/[0.08] p-3.5 text-xs text-slate-700 dark:text-slate-200">
            <Target className="h-4 w-4 mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-slate-900 dark:text-white">
                Keyingi mashq fokus:
              </strong>{' '}
              {recommendation.practiceFocus}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl satin-subcard p-4">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Xato qilingan savollar asosida qaysi mavzularni takrorlash kerakligini AI orqali aniqlang.
          </p>
          <button
            type="button"
            onClick={() => onGenerate(false)}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors"
          >
            <Sparkles className="h-4 w-4" />
            <span>AI-tahlilni boshlash</span>
          </button>
        </div>
      )}
    </section>
  );
}
