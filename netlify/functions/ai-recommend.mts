import { GoogleGenAI, Type } from '@google/genai';
import { UNITS } from '../../src/data/units.ts';
import type { Student, WrongAnswerDetail } from '../../src/types/index.ts';
import {
  buildAttemptAiPrompt,
  buildStudentAiPrompt,
  parseAiRecommendationResponse,
} from '../../src/utils/aiRecommendation.ts';

const AI_MODEL = 'gemini-4-hydrogen';

const RECOMMENDATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    topicsToReview: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          unitId: { type: Type.INTEGER },
          reason: { type: Type.STRING },
          actionTip: { type: Type.STRING },
          priority: { type: Type.STRING },
        },
        required: ['topic', 'unitId', 'reason', 'actionTip', 'priority'],
      },
    },
    practiceFocus: { type: Type.STRING },
  },
  required: ['summary', 'topicsToReview', 'practiceFocus'],
};

const AI_SYSTEM_INSTRUCTION = [
  'Siz Jenny Dooley va Virginia Evans muallifligidagi "Grammarway 3 (Intermediate)" kitobi boʻyicha oʻzbek tilida dars beruvchi ingliz tili grammatikasi ustozisiz.',
  'Barcha matnlar (summary, reason, actionTip, practiceFocus) tushunarli oʻzbek tilida boʻlsin.',
  'Faqat berilgan xatolar va tegishli unit mavzulari doirasida 1 tadan 4 tagacha takrorlanadigan mavzu tavsiya qiling.',
].join('\n');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return jsonResponse(
      { code: 'MISSING_API_KEY', error: 'GEMINI_API_KEY not configured.' },
      503
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const url = new URL(req.url);
  const isStudentMode =
    url.pathname.endsWith('recommend-student') || payload.mode === 'student';

  let promptText = '';
  if (isStudentMode) {
    const student = payload.studentPayload as Student | undefined;
    const mistakes = Array.isArray(payload.mistakesPayload)
      ? (payload.mistakesPayload as WrongAnswerDetail[])
      : [];
    if (!student || mistakes.length === 0) {
      return jsonResponse({ noMistakes: true });
    }
    promptText = buildStudentAiPrompt({ student, mistakes, units: UNITS });
  } else {
    const attemptPayload = payload.attemptPayload as
      | {
          studentName?: string;
          unitId?: number;
          percentage?: number;
          wrongAnswers?: WrongAnswerDetail[];
        }
      | undefined;
    const wrongAnswers = Array.isArray(attemptPayload?.wrongAnswers)
      ? attemptPayload.wrongAnswers
      : [];
    if (!attemptPayload || wrongAnswers.length === 0) {
      return jsonResponse({ noMistakes: true });
    }
    const unit =
      UNITS.find((u) => u.id === attemptPayload.unitId) ?? UNITS[0];
    promptText = buildAttemptAiPrompt({
      studentName: attemptPayload.studentName || 'Oʻquvchi',
      unit,
      percentage:
        typeof attemptPayload.percentage === 'number'
          ? attemptPayload.percentage
          : 0,
      wrongAnswers,
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: promptText,
      config: {
        systemInstruction: AI_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: RECOMMENDATION_SCHEMA,
      },
    });
    const parsed = parseAiRecommendationResponse(response.text ?? '', AI_MODEL);
    if (!parsed) {
      return jsonResponse({ error: 'Invalid AI response format' }, 502);
    }
    return jsonResponse({ recommendation: parsed });
  } catch {
    return jsonResponse({ error: 'Gemini request failed' }, 502);
  }
}
