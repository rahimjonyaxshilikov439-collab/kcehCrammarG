import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { UNITS } from './src/data/units.ts';
import type {
  AiStudyRecommendation,
  CheatEvent,
  ClassCode,
  DatabaseState,
  Student,
  TestAttempt,
} from './src/types/index.ts';
import {
  buildAttemptAiPrompt,
  buildStudentAiPrompt,
  parseAiRecommendationResponse,
} from './src/utils/aiRecommendation.ts';
import { buildMistakeBank } from './src/utils/scoring.ts';
import {
  CLASS_CODES,
  findExistingStudent,
  formatDisplayName,
  normalizeUzbekText,
  validateStudentNameOrder,
} from './src/utils/uzbekName.ts';

dotenv.config();

const AI_MODEL = 'gemini-4-hydrogen';

const RECOMMENDATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Oʻzbek tilida 1–2 jumlalik umumiy tahlil va xulosa.',
    },
    topicsToReview: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: {
            type: Type.STRING,
            description: 'Takrorlanishi kerak boʻlgan grammatik mavzu nomi.',
          },
          unitId: {
            type: Type.INTEGER,
            description: 'Tegishli Grammarway 3 unit raqami (1–16).',
          },
          reason: {
            type: Type.STRING,
            description: 'Oʻquvchi aynan qanday xato qilganining qisqa izohi.',
          },
          actionTip: {
            type: Type.STRING,
            description: 'Qoidani eslab qolish va mashq qilish boʻyicha amaliy maslahat.',
          },
          priority: {
            type: Type.STRING,
            description: 'Muhimlik darajasi: high, medium yoki low.',
          },
        },
        required: ['topic', 'unitId', 'reason', 'actionTip', 'priority'],
      },
    },
    practiceFocus: {
      type: Type.STRING,
      description: 'Keyingi qadam uchun aniq qisqa amaliy koʻrsatma (oʻzbek tilida).',
    },
  },
  required: ['summary', 'topicsToReview', 'practiceFocus'],
};

const AI_SYSTEM_INSTRUCTION = [
  'Siz Raymond Murphy emas, Jenny Dooley va Virginia Evans muallifligidagi "Grammarway 3 (Intermediate)" kitobi boʻyicha tajribali oʻzbek tilida dars beruvchi ingliz tili grammatikasi ustozisiz.',
  'Sizga oʻquvchining testda xato qilgan savollari va rasmiy unit mavzulari beriladi.',
  'Qatʼiy qoidalar:',
  '1) Barcha matnlar (summary, reason, actionTip, practiceFocus) sof, tushunarli oʻzbek tilida boʻlsin; grammatik atamalar inglizcha nomi bilan birga berilishi mumkin (masalan: "State Verbs (Holat feʼllari)").',
  '2) Faqat berilgan xatolar va tegishli unit mavzulari doirasida tavsiya bering, boshqa mavzularni oʻylab topmang.',
  '3) topicsToReview roʻyxatida 1 tadan 4 tagacha eng muhim takrorlanadigan mavzuni qaytaring; priority qiymati faqat "high", "medium" yoki "low" boʻlsin.',
].join('\n');

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

class AiServiceError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function generateStudyRecommendation(promptText: string): Promise<AiStudyRecommendation> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new AiServiceError(
      'AI tahlili uchun serverda GEMINI_API_KEY sozlanmagan. Iltimos, Secrets boʻlimida API kalitni kiriting.',
      503
    );
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents: promptText,
        config: {
          systemInstruction: AI_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: RECOMMENDATION_SCHEMA,
        },
      });
      const text = response.text ?? '';
      const parsed = parseAiRecommendationResponse(text, AI_MODEL);
      if (parsed) {
        return parsed;
      }
      lastError = new Error('AI javobi kutilgan formatda emas.');
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(errMsg)) {
        throw new AiServiceError(
          'GEMINI_API_KEY ruxsati yoki kaliti yaroqsiz (403). Kalitni tekshiring.',
          403
        );
      }
      if (/404|NOT_FOUND/i.test(errMsg)) {
        throw new AiServiceError('Tanlangan Gemini modeli topilmadi (404).', 404);
      }
      if (/400|INVALID_ARGUMENT/i.test(errMsg)) {
        throw new AiServiceError('AI soʻrov parametrlarida xatolik yuz berdi (400).', 400);
      }
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(errMsg) && attempt === 1) {
        throw new AiServiceError(
          'AI soʻrovlar limiti vaqtincha toʻldi (429). Birozdan soʻng qayta urinib koʻring.',
          429
        );
      }
    }
  }

  const fallbackMsg =
    lastError instanceof Error && lastError.message
      ? `AI tahlilida xatolik: ${lastError.message}`
      : 'AI tahlilini yaratib boʻlmadi. Qayta urinib koʻring.';
  throw new AiServiceError(fallbackMsg, 502);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '.data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const DEFAULT_DB: DatabaseState = {
  students: [],
  settings: {
    timerMinutes: 15,
    teacherPassword: process.env.TEACHER_DEFAULT_PASSWORD || 'Jalolova@2026',
  },
};

function ensureDb(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2), 'utf-8');
    return structuredClone(DEFAULT_DB);
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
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
            : DEFAULT_DB.settings.timerMinutes,
        teacherPassword:
          typeof parsed.settings?.teacherPassword === 'string' &&
          parsed.settings.teacherPassword.length > 0
            ? parsed.settings.teacherPassword
            : DEFAULT_DB.settings.teacherPassword,
      },
    };
  } catch {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2), 'utf-8');
    return structuredClone(DEFAULT_DB);
  }
}

function saveDb(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/bootstrap', (_req, res) => {
    const db = ensureDb();
    res.json({
      students: db.students,
      settings: {
        timerMinutes: db.settings.timerMinutes,
      },
    });
  });

  app.post('/api/students/login', (req, res) => {
    const { fullName, classCode } = req.body ?? {};
    if (
      typeof fullName !== 'string' ||
      typeof classCode !== 'string' ||
      !CLASS_CODES.includes(classCode as ClassCode)
    ) {
      res.status(400).json({ error: 'Ism-familiya va toʻgʻri sinf kiritilishi shart.' });
      return;
    }

    const db = ensureDb();
    const validation = validateStudentNameOrder(fullName, db.students);
    if (!validation.isValid) {
      res.status(400).json({
        error: validation.message,
        errorType: validation.errorType,
        suggestedFix: validation.suggestedFix,
      });
      return;
    }

    const now = new Date().toISOString();
    const existing = findExistingStudent(fullName, db.students);
    if (existing) {
      existing.lastLoginAt = now;
      existing.classCode = classCode as Student['classCode'];
      saveDb(db);
      res.json({ student: existing, isReturning: true });
      return;
    }

    const newStudent: Student = {
      id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      fullName: formatDisplayName(fullName),
      normalizedName: normalizeUzbekText(fullName),
      classCode: classCode as Student['classCode'],
      createdAt: now,
      lastLoginAt: now,
      attempts: [],
      cheatEvents: [],
    };
    db.students.push(newStudent);
    saveDb(db);
    res.json({ student: newStudent, isReturning: false });
  });

  app.post('/api/attempts', (req, res) => {
    const { studentId, attempt } = req.body ?? {};
    if (typeof studentId !== 'string' || !attempt || typeof attempt !== 'object') {
      res.status(400).json({ error: 'Notoʻgʻri urinish maʼlumoti.' });
      return;
    }

    const db = ensureDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Oʻquvchi topilmadi.' });
      return;
    }

    const typedAttempt = attempt as TestAttempt;
    if (!student.attempts.some((a) => a.id === typedAttempt.id)) {
      student.attempts.push(typedAttempt);
    }
    student.lastLoginAt = new Date().toISOString();
    saveDb(db);
    res.json({ student });
  });

  app.put('/api/students/:id/class', (req, res) => {
    const { classCode } = req.body ?? {};
    if (
      typeof classCode !== 'string' ||
      !CLASS_CODES.includes(classCode as ClassCode)
    ) {
      res.status(400).json({ error: 'Notoʻgʻri sinf kodi tanlandi.' });
      return;
    }

    const db = ensureDb();
    const student = db.students.find((s) => s.id === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Oʻquvchi topilmadi.' });
      return;
    }

    student.classCode = classCode as ClassCode;
    student.lastLoginAt = new Date().toISOString();
    saveDb(db);
    res.json({ student });
  });

  app.delete('/api/students/:id', (req, res) => {
    const password = req.headers['x-teacher-password'] ?? req.body?.password;
    const db = ensureDb();
    if (password !== db.settings.teacherPassword) {
      res.status(403).json({ error: 'Oʻqituvchi paroli notoʻgʻri.' });
      return;
    }
    const before = db.students.length;
    db.students = db.students.filter((s) => s.id !== req.params.id);
    if (db.students.length === before) {
      res.status(404).json({ error: 'Oʻquvchi topilmadi.' });
      return;
    }
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/cheat-events', (req, res) => {
    const { studentId, event } = req.body ?? {};
    if (
      typeof studentId !== 'string' ||
      !event ||
      typeof event !== 'object' ||
      typeof event.id !== 'string' ||
      typeof event.unitId !== 'number'
    ) {
      res.status(400).json({ error: 'Notoʻgʻri monitoring maʼlumoti.' });
      return;
    }

    const db = ensureDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Oʻquvchi topilmadi.' });
      return;
    }

    const typedEvent = event as CheatEvent;
    if (!Array.isArray(student.cheatEvents)) {
      student.cheatEvents = [];
    }
    const existingIdx = student.cheatEvents.findIndex((e) => e.id === typedEvent.id);
    if (existingIdx >= 0) {
      const prev = student.cheatEvents[existingIdx];
      student.cheatEvents[existingIdx] = {
        ...prev,
        type: typedEvent.type === 'tab_switch' ? 'tab_switch' : prev.type,
        awaySeconds:
          typeof typedEvent.awaySeconds === 'number'
            ? Math.max(prev.awaySeconds ?? 0, typedEvent.awaySeconds)
            : prev.awaySeconds,
      };
    } else {
      student.cheatEvents.push({
        id: typedEvent.id,
        unitId: typedEvent.unitId,
        type: typedEvent.type === 'tab_switch' ? 'tab_switch' : 'fullscreen_exit',
        timestamp: typedEvent.timestamp || new Date().toISOString(),
        awaySeconds:
          typeof typedEvent.awaySeconds === 'number' ? typedEvent.awaySeconds : undefined,
      });
    }

    student.lastLoginAt = new Date().toISOString();
    saveDb(db);
    res.json({ student });
  });

  app.post('/api/teacher/login', (req, res) => {
    const { password } = req.body ?? {};
    const db = ensureDb();
    const ok = typeof password === 'string' && password === db.settings.teacherPassword;
    if (!ok) {
      res.status(401).json({ ok: false, error: 'Parol notoʻgʻri.' });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/settings/timer', (req, res) => {
    const { password, timerMinutes } = req.body ?? {};
    const db = ensureDb();
    if (password !== db.settings.teacherPassword) {
      res.status(403).json({ error: 'Oʻqituvchi paroli notoʻgʻri.' });
      return;
    }
    const parsed = Number(timerMinutes);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 120) {
      res.status(400).json({ error: 'Taymer 1 dan 120 daqiqagacha boʻlishi kerak.' });
      return;
    }
    db.settings.timerMinutes = Math.round(parsed);
    saveDb(db);
    res.json({ timerMinutes: db.settings.timerMinutes });
  });

  app.put('/api/settings/password', (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    const db = ensureDb();
    if (currentPassword !== db.settings.teacherPassword) {
      res.status(403).json({ error: 'Joriy parol notoʻgʻri.' });
      return;
    }
    if (typeof newPassword !== 'string' || newPassword.trim().length < 4) {
      res.status(400).json({ error: 'Yangi parol kamida 4 ta belgidan iborat boʻlishi kerak.' });
      return;
    }
    db.settings.teacherPassword = newPassword.trim();
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/ai/recommend-attempt', async (req, res) => {
    const { studentId, attemptId, forceRefresh } = req.body ?? {};
    if (typeof studentId !== 'string' || typeof attemptId !== 'string') {
      res.status(400).json({ error: 'studentId va attemptId majburiy.' });
      return;
    }

    const db = ensureDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Oʻquvchi topilmadi.' });
      return;
    }

    const attempt = student.attempts.find((a) => a.id === attemptId);
    if (!attempt) {
      res.status(404).json({ error: 'Test urinishi topilmadi.' });
      return;
    }

    if (attempt.wrongAnswers.length === 0) {
      res.json({ noMistakes: true, student });
      return;
    }

    if (!forceRefresh && attempt.aiRecommendation) {
      res.json({ recommendation: attempt.aiRecommendation, student });
      return;
    }

    const unit = UNITS.find((u) => u.id === attempt.unitId) ?? UNITS[0];
    const promptText = buildAttemptAiPrompt({
      studentName: student.fullName,
      unit,
      percentage: attempt.percentage,
      wrongAnswers: attempt.wrongAnswers,
    });

    try {
      const recommendation = await generateStudyRecommendation(promptText);
      attempt.aiRecommendation = recommendation;
      saveDb(db);
      res.json({ recommendation, student });
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'AI tavsiyani shakllantirib boʻlmadi.' });
    }
  });

  app.post('/api/ai/recommend-student', async (req, res) => {
    const { studentId, forceRefresh } = req.body ?? {};
    if (typeof studentId !== 'string') {
      res.status(400).json({ error: 'studentId majburiy.' });
      return;
    }

    const db = ensureDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Oʻquvchi topilmadi.' });
      return;
    }

    const mistakes = buildMistakeBank(student.attempts);
    if (mistakes.length === 0) {
      res.json({ noMistakes: true, student });
      return;
    }

    if (!forceRefresh && student.aiProfileSummary) {
      res.json({ recommendation: student.aiProfileSummary, student });
      return;
    }

    const promptText = buildStudentAiPrompt({
      student,
      mistakes,
      units: UNITS,
    });

    try {
      const recommendation = await generateStudyRecommendation(promptText);
      student.aiProfileSummary = recommendation;
      saveDb(db);
      res.json({ recommendation, student });
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'AI tahlilini shakllantirib boʻlmadi.' });
    }
  });

  app.get('/google30119a592cd7f234.html', (_req, res) => {
    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send('google-site-verification: google30119a592cd7f234.html');
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GrammarCheck server running on http://localhost:${PORT}`);
  });
}

startServer();
