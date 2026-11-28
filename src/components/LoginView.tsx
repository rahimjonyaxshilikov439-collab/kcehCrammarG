import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  GraduationCap,
  Shield,
} from 'lucide-react';
import type { ClassCode, Student } from '../types';
import { validateStudentNameOrder } from '../utils/uzbekName';
import { ClassSelector } from './ClassSelector';

interface LoginViewProps {
  existingStudents: Pick<Student, 'normalizedName'>[];
  onStudentSubmit: (fullName: string, classCode: ClassCode) => Promise<{
    ok: boolean;
    error?: string;
    suggestedFix?: string;
  }>;
  onOpenTeacherModal: () => void;
}

export function LoginView({
  existingStudents,
  onStudentSubmit,
  onOpenTeacherModal,
}: LoginViewProps) {
  const [classCode, setClassCode] = useState<ClassCode>('8-01');
  const [fullName, setFullName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestedFix, setSuggestedFix] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleNameChange = (val: string) => {
    setFullName(val);
    if (errorMsg) {
      const check = validateStudentNameOrder(val, existingStudents);
      if (check.isValid) {
        setErrorMsg(null);
        setSuggestedFix(null);
      } else if (check.errorType === 'surname_first') {
        setErrorMsg(check.message ?? null);
        setSuggestedFix(check.suggestedFix ?? null);
      }
    }
  };

  const handleApplyFix = () => {
    if (!suggestedFix) return;
    setFullName(suggestedFix);
    setErrorMsg(null);
    setSuggestedFix(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const localValidation = validateStudentNameOrder(fullName, existingStudents);
    if (!localValidation.isValid) {
      setErrorMsg(localValidation.message ?? 'Ism-familiyani toʻgʻri kiriting.');
      setSuggestedFix(localValidation.suggestedFix ?? null);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuggestedFix(null);
    try {
      const result = await onStudentSubmit(fullName, classCode);
      if (!result.ok) {
        setErrorMsg(result.error ?? 'Kirishda xatolik yuz berdi.');
        setSuggestedFix(result.suggestedFix ?? null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
        {/* Left column: Visual Showcase + Book Overview */}
        <div className="lg:col-span-7 space-y-6">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-gradient-to-br from-[#0B1426] via-[#0F1B33] to-[#112238] shadow-lg">
            <div className="aspect-[16/9] w-full overflow-hidden">
              {!heroImgFailed && (
                <img
                  src="/src/assets/images/hero_grammar_studio_1795782790363.jpg"
                  alt="GrammarCheck oʻquv studiyasi — ingliz tili grammatika darsliklari"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover object-center opacity-85"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/55 to-transparent" />
            </div>

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                <BookOpenCheck className="h-4 w-4 text-amber-300" />
                <span>Grammarway 3 · Intermediate</span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
                Ingliz tili grammatikasidan interaktiv unit testlari
              </h1>

              <p className="text-sm text-slate-200/90 leading-relaxed max-w-2xl">
                Jenny Dooley va Virginia Evansning <strong className="font-semibold text-white">Grammarway 3</strong> darsligidagi barcha 16 ta unit boʻyicha 480 ta takrorlanmas test savoli va oʻzbekcha qoida tahlillari.
              </p>
            </div>
          </div>

          {/* Color-coded Metric Strip & Key Advantages */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl satin-card p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Boʻlimlar qamrovi</div>
              <div className="mt-1 font-display text-2xl font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                16 Unit
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Toʻliq darslik</div>
            </div>
            <div className="rounded-xl satin-card p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Savollar bazasi</div>
              <div className="mt-1 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                480+
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Har unitda 30 ta</div>
            </div>
            <div className="rounded-xl satin-card p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sinf guruhlari</div>
              <div className="mt-1 font-display text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                5–10
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">01–03 guruhlar</div>
            </div>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-start gap-2.5 rounded-xl satin-subcard p-3.5">
              <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" />
              <span>Har bir xato javob uchun aniq oʻzbekcha grammatik izoh</span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl satin-subcard p-3.5">
              <CheckCircle2 className="h-4 w-4 mt-0.5 text-violet-500 dark:text-violet-400 shrink-0" />
              <span>5 bosqichli daraja tizimi va Xatolar banki mashqi</span>
            </li>
          </ul>
        </div>

        {/* Right column: Student Entry Form */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl satin-card p-6 sm:p-7 space-y-6">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/20 to-indigo-500/20 border border-sky-500/25 text-sky-600 dark:text-sky-400">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
                  Oʻquvchi maʼlumotlari
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sinfingizni tanlang va avval ismingiz, keyin familiyangizni yozing
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <ClassSelector
                value={classCode}
                onChange={setClassCode}
                disabled={submitting}
              />

              <div>
                <label
                  htmlFor="student-fullname"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Ism va familiya
                </label>
                <input
                  id="student-fullname"
                  type="text"
                  autoComplete="name"
                  placeholder="Masalan: Aziza Karimova"
                  value={fullName}
                  onChange={(e) => handleNameChange(e.target.value)}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D1A] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                    errorMsg
                      ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 dark:border-white/[0.12] focus:border-sky-500 focus:ring-sky-500/20'
                  }`}
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Tartib: <span className="font-medium text-slate-700 dark:text-slate-300">Ism Familiya</span> (masalan, Oʻgʻiloy Rustamova)
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 p-3.5 text-sm text-rose-800 dark:text-rose-200 space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span className="font-medium">{errorMsg}</span>
                  </div>
                  {suggestedFix && (
                    <button
                      type="button"
                      onClick={handleApplyFix}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                    >
                      <span>«{suggestedFix}» deb toʻgʻrilash</span>
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5B4DF7] to-indigo-600 hover:from-[#6A5DFB] hover:to-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 disabled:opacity-60 transition-all"
              >
                <span>{submitting ? 'Tekshirilmoqda...' : 'Davom etish'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Oʻqituvchi boshqaruvi va hisobotlar
              </span>
              <button
                type="button"
                onClick={onOpenTeacherModal}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Oʻqituvchi paneli</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
