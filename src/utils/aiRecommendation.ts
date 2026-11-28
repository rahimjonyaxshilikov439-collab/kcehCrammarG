import type {
  AiStudyRecommendation,
  AiTopicRecommendation,
  RecommendationPriority,
  Student,
  TestAttempt,
  UnitInfo,
  WrongAnswerDetail,
} from '../types';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

function formatWrongItem(item: WrongAnswerDetail, idx: number): string {
  const chosen =
    item.selectedIndex !== null && item.options[item.selectedIndex]
      ? `${LETTERS[item.selectedIndex]}. ${item.options[item.selectedIndex]}`
      : 'Belgilanmagan';
  const correct = `${LETTERS[item.correctIndex]}. ${item.options[item.correctIndex]}`;
  return [
    `${idx + 1}. [Unit ${item.unitId}] Savol: ${item.question}`,
    `   Oʻquvchi javobi: ${chosen}`,
    `   Toʻgʻri javob: ${correct}`,
    `   Qoida izohi: ${item.explanation}`,
  ].join('\n');
}

export function buildAttemptAiPrompt(params: {
  studentName: string;
  unit: UnitInfo;
  percentage: number;
  wrongAnswers: WrongAnswerDetail[];
}): string {
  const { studentName, unit, percentage, wrongAnswers } = params;
  const sampleWrong = wrongAnswers.slice(0, 15).map(formatWrongItem).join('\n\n');

  return [
    `Oʻquvchi: ${studentName}`,
    `Kitob: Grammarway 3 (Intermediate) — Unit ${unit.id}: ${unit.title} (${unit.uzTitle})`,
    `Unitdagi rasmiy mavzular: ${unit.topics.join(', ')}`,
    `Natija: ${percentage}% (${wrongAnswers.length} ta xato savol)`,
    '',
    'Xato qilingan savollar:',
    sampleWrong,
    '',
    'Vazifa:',
    '1. Yuqoridagi xato savollarni grammatik mavzu boʻyicha tahlil qiling (faqat shu unitning rasmiy mavzulariga tayaning).',
    '2. Oʻquvchiga aynan qaysi mavzularni qayta takrorlash kerakligini oʻzbek tilida aniq va tushunarli tavsiya sifatida bering.',
    '3. Har bir takrorlanadigan mavzu uchun qisqa sabab va amaliy maslahat yozing.',
  ].join('\n');
}

export function buildStudentAiPrompt(params: {
  student: Student;
  mistakes: WrongAnswerDetail[];
  units: UnitInfo[];
}): string {
  const { student, mistakes, units } = params;
  const unitIds = Array.from(new Set(mistakes.map((m) => m.unitId))).sort((a, b) => a - b);
  const unitContext = unitIds
    .map((id) => {
      const u = units.find((item) => item.id === id);
      return u ? `Unit ${u.id} (${u.title}): ${u.topics.join(', ')}` : `Unit ${id}`;
    })
    .join('\n');

  const sampleMistakes = mistakes.slice(0, 20).map(formatWrongItem).join('\n\n');

  return [
    `Oʻquvchi: ${student.fullName} (${student.classCode}-sinf)`,
    `Xatolar bankidagi jami takrorlanmas xato savollar soni: ${mistakes.length}`,
    'Qamrab olingan unitlar va mavzular:',
    unitContext,
    '',
    'Xato qilingan savollar namunasi:',
    sampleMistakes,
    '',
    'Vazifa:',
    'Oʻquvchi va uning oʻqituvchisi uchun barcha testlar kesimidagi umumiy zaif grammatik mavzularni tahlil qiling.',
    'Qaysi unit va mavzularni birinchi navbatda takrorlash kerakligini oʻzbek tilida aniq reja shaklida bering.',
  ].join('\n');
}

function normalizePriority(val: unknown): RecommendationPriority {
  if (val === 'high' || val === 'medium' || val === 'low') {
    return val;
  }
  return 'medium';
}

export function parseAiRecommendationResponse(
  rawText: string,
  model: string
): AiStudyRecommendation | null {
  try {
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    const practiceFocus =
      typeof parsed.practiceFocus === 'string' ? parsed.practiceFocus.trim() : '';
    const rawTopics = Array.isArray(parsed.topicsToReview) ? parsed.topicsToReview : [];

    const topicsToReview: AiTopicRecommendation[] = rawTopics
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => {
        const topic = typeof item.topic === 'string' ? item.topic.trim() : '';
        const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
        const actionTip = typeof item.actionTip === 'string' ? item.actionTip.trim() : '';
        const unitId =
          typeof item.unitId === 'number' && Number.isInteger(item.unitId) && item.unitId > 0
            ? item.unitId
            : undefined;
        return {
          topic,
          unitId,
          reason,
          actionTip,
          priority: normalizePriority(item.priority),
        };
      })
      .filter((t) => t.topic.length > 0 && t.reason.length > 0);

    if (!summary || topicsToReview.length === 0) {
      return null;
    }

    return {
      summary,
      topicsToReview: topicsToReview.slice(0, 5),
      practiceFocus:
        practiceFocus ||
        'Tavsiya etilgan mavzular qoidalarini qayta oʻqib, testni yana bir bor ishlab koʻring.',
      generatedAt: new Date().toISOString(),
      model,
    };
  } catch {
    return null;
  }
}

export function collectSavedAttemptRecommendations(student: Student): Array<{
  attempt: TestAttempt;
  recommendation: AiStudyRecommendation;
}> {
  return [...student.attempts]
    .filter((att): att is TestAttempt & { aiRecommendation: AiStudyRecommendation } =>
      Boolean(att.aiRecommendation)
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((attempt) => ({
      attempt,
      recommendation: attempt.aiRecommendation,
    }));
}
