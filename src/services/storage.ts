import { UNITS } from '../data/units';
import type {
  AiStudyRecommendation,
  CheatEvent,
  ClassCode,
  DatabaseState,
  Student,
  TestAttempt,
} from '../types';
import {
  buildAttemptLocalRecommendation,
  buildStudentLocalRecommendation,
} from '../utils/aiRecommendation';
import { buildMistakeBank } from '../utils/scoring';
import {
  findExistingStudent,
  formatDisplayName,
  normalizeUzbekText,
  validateStudentNameOrder,
} from '../utils/uzbekName';

const DB_STORAGE_KEY = 'grammarcheck_db_v1';
const CURRENT_STUDENT_KEY = 'grammarcheck_current_student_id';
const THEME_KEY = 'grammarcheck_theme';
const LEGACY_CHEATER_LOCK_KEY = 'grammarcheck_cheater_lock';

const DEFAULT_TIMER_MINUTES = 15;
const DEFAULT_TEACHER_PASSWORD = 'Jalolova@2026';

export interface BootstrapResult {
  students: Student[];
  timerMinutes: number;
  mode: 'server' | 'local';
}

export interface StudentLoginResult {
  ok: boolean;
  student?: Student;
  isReturning?: boolean;
  error?: string;
  errorType?: 'incomplete' | 'surname_first';
  suggestedFix?: string;
}

function readLocalDb(): DatabaseState {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const initial: DatabaseState = {
        students: [],
        settings: {
          timerMinutes: DEFAULT_TIMER_MINUTES,
          teacherPassword: DEFAULT_TEACHER_PASSWORD,
        },
      };
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const rawStudents = Array.isArray(parsed.students) ? parsed.students : [];
    return {
      students: rawStudents.map((s) => ({
        ...s,
        attempts: Array.isArray(s.attempts) ? s.attempts : [],
        cheatEvents: Array.isArray(s.cheatEvents) ? s.cheatEvents : [],
      })),
      settings: {
        timerMinutes:
          typeof parsed.settings?.timerMinutes === 'number' &&
          parsed.settings.timerMinutes >= 1 &&
          parsed.settings.timerMinutes <= 120
            ? parsed.settings.timerMinutes
            : DEFAULT_TIMER_MINUTES,
        teacherPassword:
          typeof parsed.settings?.teacherPassword === 'string' &&
          parsed.settings.teacherPassword.length > 0
            ? parsed.settings.teacherPassword
            : DEFAULT_TEACHER_PASSWORD,
      },
    };
  } catch {
    return {
      students: [],
      settings: {
        timerMinutes: DEFAULT_TIMER_MINUTES,
        teacherPassword: DEFAULT_TEACHER_PASSWORD,
      },
    };
  }
}

function writeLocalDb(db: DatabaseState): void {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors cleanly
  }
}

async function fetchApiJson<T>(
  url: string,
  options?: RequestInit,
  timeoutMs = 3500
): Promise<{ ok: boolean; status: number; data?: T; networkUnavailable?: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {}),
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // Static Netlify hosting returns index.html on /api/* redirect
      return { ok: false, status: response.status, networkUnavailable: true };
    }
    const data = (await response.json()) as T;
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, networkUnavailable: true };
  }
}

export async function bootstrapData(): Promise<BootstrapResult> {
  const res = await fetchApiJson<{
    students: Student[];
    settings: { timerMinutes: number };
  }>('/api/bootstrap');

  if (res.ok && res.data) {
    // Keep a local mirror of students + timer for seamless resilience
    const local = readLocalDb();
    writeLocalDb({
      students: res.data.students,
      settings: {
        ...local.settings,
        timerMinutes: res.data.settings.timerMinutes,
      },
    });
    return {
      students: res.data.students,
      timerMinutes: res.data.settings.timerMinutes,
      mode: 'server',
    };
  }

  const local = readLocalDb();
  return {
    students: local.students,
    timerMinutes: local.settings.timerMinutes,
    mode: 'local',
  };
}

export async function loginStudent(
  fullName: string,
  classCode: ClassCode
): Promise<StudentLoginResult> {
  const res = await fetchApiJson<{
    student?: Student;
    isReturning?: boolean;
    error?: string;
    errorType?: 'incomplete' | 'surname_first';
    suggestedFix?: string;
  }>('/api/students/login', {
    method: 'POST',
    body: JSON.stringify({ fullName, classCode }),
  });

  if (!res.networkUnavailable) {
    if (res.ok && res.data?.student) {
      const local = readLocalDb();
      const idx = local.students.findIndex((s) => s.id === res.data!.student!.id);
      if (idx >= 0) {
        local.students[idx] = res.data.student;
      } else {
        local.students.push(res.data.student);
      }
      writeLocalDb(local);
      saveCurrentStudentId(res.data.student.id);
      return {
        ok: true,
        student: res.data.student,
        isReturning: Boolean(res.data.isReturning),
      };
    }
    return {
      ok: false,
      error: res.data?.error || 'Kirishda xatolik yuz berdi.',
      errorType: res.data?.errorType,
      suggestedFix: res.data?.suggestedFix,
    };
  }

  // Automatic localStorage fallback (Netlify static mode)
  const local = readLocalDb();
  const validation = validateStudentNameOrder(fullName, local.students);
  if (!validation.isValid) {
    return {
      ok: false,
      error: validation.message,
      errorType: validation.errorType,
      suggestedFix: validation.suggestedFix,
    };
  }

  const now = new Date().toISOString();
  const existing = findExistingStudent(fullName, local.students);
  if (existing) {
    existing.lastLoginAt = now;
    existing.classCode = classCode;
    writeLocalDb(local);
    saveCurrentStudentId(existing.id);
    return { ok: true, student: existing, isReturning: true };
  }

  const created: Student = {
    id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    fullName: formatDisplayName(fullName),
    normalizedName: normalizeUzbekText(fullName),
    classCode,
    createdAt: now,
    lastLoginAt: now,
    attempts: [],
    cheatEvents: [],
  };
  local.students.push(created);
  writeLocalDb(local);
  saveCurrentStudentId(created.id);
  return { ok: true, student: created, isReturning: false };
}

export async function submitTestAttempt(
  studentId: string,
  attempt: TestAttempt
): Promise<Student | null> {
  const res = await fetchApiJson<{ student: Student }>('/api/attempts', {
    method: 'POST',
    body: JSON.stringify({ studentId, attempt }),
  });

  if (res.ok && res.data?.student) {
    const local = readLocalDb();
    const idx = local.students.findIndex((s) => s.id === studentId);
    if (idx >= 0) {
      local.students[idx] = res.data.student;
    } else {
      local.students.push(res.data.student);
    }
    writeLocalDb(local);
    return res.data.student;
  }

  const local = readLocalDb();
  const student = local.students.find((s) => s.id === studentId);
  if (!student) return null;
  if (!student.attempts.some((a) => a.id === attempt.id)) {
    student.attempts.push(attempt);
  }
  student.lastLoginAt = new Date().toISOString();
  writeLocalDb(local);
  return student;
}

export async function updateStudentClassCode(
  studentId: string,
  classCode: ClassCode
): Promise<{ ok: boolean; student?: Student; error?: string }> {
  const res = await fetchApiJson<{ student?: Student; error?: string }>(
    `/api/students/${encodeURIComponent(studentId)}/class`,
    {
      method: 'PUT',
      body: JSON.stringify({ classCode }),
    }
  );

  if (!res.networkUnavailable) {
    if (res.ok && res.data?.student) {
      mirrorStudentLocally(res.data.student);
      return { ok: true, student: res.data.student };
    }
    return {
      ok: false,
      error: res.data?.error || 'Sinfni yangilab boʻlmadi.',
    };
  }

  // Static fallback
  const local = readLocalDb();
  const student = local.students.find((s) => s.id === studentId);
  if (!student) {
    return { ok: false, error: 'Oʻquvchi topilmadi.' };
  }
  student.classCode = classCode;
  student.lastLoginAt = new Date().toISOString();
  writeLocalDb(local);
  return { ok: true, student };
}

export async function recordCheatEvent(
  studentId: string,
  event: CheatEvent
): Promise<Student | null> {
  const res = await fetchApiJson<{ student: Student }>('/api/cheat-events', {
    method: 'POST',
    body: JSON.stringify({ studentId, event }),
  });

  if (res.ok && res.data?.student) {
    const local = readLocalDb();
    const idx = local.students.findIndex((s) => s.id === studentId);
    if (idx >= 0) {
      local.students[idx] = res.data.student;
    } else {
      local.students.push(res.data.student);
    }
    writeLocalDb(local);
    return res.data.student;
  }

  const local = readLocalDb();
  const student = local.students.find((s) => s.id === studentId);
  if (!student) return null;
  if (!Array.isArray(student.cheatEvents)) {
    student.cheatEvents = [];
  }
  const existingIdx = student.cheatEvents.findIndex((e) => e.id === event.id);
  if (existingIdx >= 0) {
    const prev = student.cheatEvents[existingIdx];
    student.cheatEvents[existingIdx] = {
      ...prev,
      type: event.type === 'tab_switch' ? 'tab_switch' : prev.type,
      awaySeconds:
        typeof event.awaySeconds === 'number'
          ? Math.max(prev.awaySeconds ?? 0, event.awaySeconds)
          : prev.awaySeconds,
    };
  } else {
    student.cheatEvents.push(event);
  }
  student.lastLoginAt = new Date().toISOString();
  writeLocalDb(local);
  return student;
}

export async function verifyTeacherPassword(password: string): Promise<boolean> {
  const res = await fetchApiJson<{ ok: boolean }>('/api/teacher/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  if (!res.networkUnavailable) {
    return Boolean(res.ok && res.data?.ok);
  }
  const local = readLocalDb();
  return password === local.settings.teacherPassword;
}

export async function deleteStudentRecord(
  studentId: string,
  teacherPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiJson<{ ok?: boolean; error?: string }>(
    `/api/students/${encodeURIComponent(studentId)}`,
    {
      method: 'DELETE',
      headers: { 'x-teacher-password': teacherPassword },
      body: JSON.stringify({ password: teacherPassword }),
    }
  );
  if (!res.networkUnavailable) {
    if (res.ok) {
      const local = readLocalDb();
      local.students = local.students.filter((s) => s.id !== studentId);
      writeLocalDb(local);
      return { ok: true };
    }
    return { ok: false, error: res.data?.error || 'Oʻchirib boʻlmadi.' };
  }

  const local = readLocalDb();
  if (teacherPassword !== local.settings.teacherPassword) {
    return { ok: false, error: 'Oʻqituvchi paroli notoʻgʻri.' };
  }
  local.students = local.students.filter((s) => s.id !== studentId);
  writeLocalDb(local);
  return { ok: true };
}

export async function updateTimerSetting(
  teacherPassword: string,
  timerMinutes: number
): Promise<{ ok: boolean; timerMinutes?: number; error?: string }> {
  const res = await fetchApiJson<{ timerMinutes?: number; error?: string }>(
    '/api/settings/timer',
    {
      method: 'PUT',
      body: JSON.stringify({ password: teacherPassword, timerMinutes }),
    }
  );
  if (!res.networkUnavailable) {
    if (res.ok && typeof res.data?.timerMinutes === 'number') {
      const local = readLocalDb();
      local.settings.timerMinutes = res.data.timerMinutes;
      writeLocalDb(local);
      return { ok: true, timerMinutes: res.data.timerMinutes };
    }
    return { ok: false, error: res.data?.error || 'Taymerni saqlab boʻlmadi.' };
  }

  const local = readLocalDb();
  if (teacherPassword !== local.settings.teacherPassword) {
    return { ok: false, error: 'Oʻqituvchi paroli notoʻgʻri.' };
  }
  const safeMin = Math.min(120, Math.max(1, Math.round(timerMinutes)));
  local.settings.timerMinutes = safeMin;
  writeLocalDb(local);
  return { ok: true, timerMinutes: safeMin };
}

export async function updateTeacherPasswordSetting(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiJson<{ ok?: boolean; error?: string }>(
    '/api/settings/password',
    {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }
  );
  if (!res.networkUnavailable) {
    if (res.ok) {
      const local = readLocalDb();
      local.settings.teacherPassword = newPassword.trim();
      writeLocalDb(local);
      return { ok: true };
    }
    return { ok: false, error: res.data?.error || 'Parolni yangilab boʻlmadi.' };
  }

  const local = readLocalDb();
  if (currentPassword !== local.settings.teacherPassword) {
    return { ok: false, error: 'Joriy parol notoʻgʻri.' };
  }
  if (newPassword.trim().length < 4) {
    return { ok: false, error: 'Yangi parol kamida 4 ta belgidan iborat boʻlishi kerak.' };
  }
  local.settings.teacherPassword = newPassword.trim();
  writeLocalDb(local);
  return { ok: true };
}

export interface AiRecommendationResult {
  ok: boolean;
  recommendation?: AiStudyRecommendation;
  student?: Student;
  noMistakes?: boolean;
  error?: string;
  networkUnavailable?: boolean;
}

function mirrorStudentLocally(updatedStudent: Student): void {
  const local = readLocalDb();
  const idx = local.students.findIndex((s) => s.id === updatedStudent.id);
  if (idx >= 0) {
    local.students[idx] = updatedStudent;
  } else {
    local.students.push(updatedStudent);
  }
  writeLocalDb(local);
}

export async function requestAttemptAiRecommendation(
  studentId: string,
  attemptId: string,
  forceRefresh = false
): Promise<AiRecommendationResult> {
  const localBefore = readLocalDb();
  const localStudent = localBefore.students.find((s) => s.id === studentId);
  const localAttempt = localStudent?.attempts.find((a) => a.id === attemptId);

  if (localAttempt && localAttempt.wrongAnswers.length === 0) {
    return { ok: true, noMistakes: true, student: localStudent };
  }

  if (!forceRefresh && localAttempt?.aiRecommendation) {
    return {
      ok: true,
      recommendation: localAttempt.aiRecommendation,
      student: localStudent,
    };
  }

  const res = await fetchApiJson<{
    recommendation?: AiStudyRecommendation;
    student?: Student;
    noMistakes?: boolean;
    error?: string;
  }>(
    '/api/ai/recommend-attempt',
    {
      method: 'POST',
      body: JSON.stringify({
        studentId,
        attemptId,
        forceRefresh,
        attemptPayload: localAttempt
          ? {
              studentName: localStudent?.fullName || 'Oʻquvchi',
              unitId: localAttempt.unitId,
              percentage: localAttempt.percentage,
              wrongAnswers: localAttempt.wrongAnswers,
            }
          : undefined,
      }),
    },
    25000
  );

  if (res.ok && res.data) {
    if (res.data.noMistakes) {
      return {
        ok: true,
        noMistakes: true,
        student: res.data.student ?? localStudent,
      };
    }

    if (res.data.student) {
      mirrorStudentLocally(res.data.student);
      return {
        ok: true,
        recommendation: res.data.recommendation,
        student: res.data.student,
      };
    }

    if (res.data.recommendation) {
      const local = readLocalDb();
      const stu = local.students.find((s) => s.id === studentId);
      const att = stu?.attempts.find((a) => a.id === attemptId);
      if (stu && att) {
        att.aiRecommendation = res.data.recommendation;
        writeLocalDb(local);
      }
      return {
        ok: true,
        recommendation: res.data.recommendation,
        student: stu ?? localStudent,
      };
    }
  }

  // Always-on static / offline / missing-key Grammarway diagnostic fallback
  const local = readLocalDb();
  const stu = local.students.find((s) => s.id === studentId);
  const att = stu?.attempts.find((a) => a.id === attemptId);
  if (stu && att && att.wrongAnswers.length > 0) {
    const unit = UNITS.find((u) => u.id === att.unitId) ?? UNITS[0];
    const fallbackRec = buildAttemptLocalRecommendation({
      studentName: stu.fullName,
      unit,
      percentage: att.percentage,
      wrongAnswers: att.wrongAnswers,
    });
    att.aiRecommendation = fallbackRec;
    writeLocalDb(local);
    return {
      ok: true,
      recommendation: fallbackRec,
      student: stu,
    };
  }

  return {
    ok: false,
    error: res.data?.error || 'AI tavsiyani olib boʻlmadi.',
  };
}

export async function requestStudentAiRecommendation(
  studentId: string,
  forceRefresh = false
): Promise<AiRecommendationResult> {
  const localBefore = readLocalDb();
  const localStudent = localBefore.students.find((s) => s.id === studentId);
  const localMistakes = localStudent ? buildMistakeBank(localStudent.attempts) : [];

  if (localStudent && localMistakes.length === 0) {
    return { ok: true, noMistakes: true, student: localStudent };
  }

  if (!forceRefresh && localStudent?.aiProfileSummary) {
    return {
      ok: true,
      recommendation: localStudent.aiProfileSummary,
      student: localStudent,
    };
  }

  const res = await fetchApiJson<{
    recommendation?: AiStudyRecommendation;
    student?: Student;
    noMistakes?: boolean;
    error?: string;
  }>(
    '/api/ai/recommend-student',
    {
      method: 'POST',
      body: JSON.stringify({
        studentId,
        forceRefresh,
        studentPayload: localStudent,
        mistakesPayload: localMistakes,
      }),
    },
    25000
  );

  if (res.ok && res.data) {
    if (res.data.noMistakes) {
      return {
        ok: true,
        noMistakes: true,
        student: res.data.student ?? localStudent,
      };
    }

    if (res.data.student) {
      mirrorStudentLocally(res.data.student);
      return {
        ok: true,
        recommendation: res.data.recommendation,
        student: res.data.student,
      };
    }

    if (res.data.recommendation) {
      const local = readLocalDb();
      const stu = local.students.find((s) => s.id === studentId);
      if (stu) {
        stu.aiProfileSummary = res.data.recommendation;
        writeLocalDb(local);
      }
      return {
        ok: true,
        recommendation: res.data.recommendation,
        student: stu ?? localStudent,
      };
    }
  }

  // Always-on static / offline / missing-key Grammarway diagnostic fallback
  const local = readLocalDb();
  const stu = local.students.find((s) => s.id === studentId);
  if (stu) {
    const mistakes = buildMistakeBank(stu.attempts);
    if (mistakes.length === 0) {
      return { ok: true, noMistakes: true, student: stu };
    }
    const fallbackRec = buildStudentLocalRecommendation({
      student: stu,
      mistakes,
      units: UNITS,
    });
    stu.aiProfileSummary = fallbackRec;
    writeLocalDb(local);
    return {
      ok: true,
      recommendation: fallbackRec,
      student: stu,
    };
  }

  return {
    ok: false,
    error: res.data?.error || 'Umumiy AI tahlilini olib boʻlmadi.',
  };
}

export function getSavedStudentId(): string | null {
  try {
    return localStorage.getItem(CURRENT_STUDENT_KEY);
  } catch {
    return null;
  }
}

export function saveCurrentStudentId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(CURRENT_STUDENT_KEY, id);
    } else {
      localStorage.removeItem(CURRENT_STUDENT_KEY);
    }
  } catch {
    // Ignore
  }
}

export function getSavedTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark') {
      return val;
    }
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function clearLegacyCheaterLock(): void {
  try {
    localStorage.removeItem(LEGACY_CHEATER_LOCK_KEY);
  } catch {
    // Ignore
  }
}
