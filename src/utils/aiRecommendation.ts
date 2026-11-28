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

const TOPIC_HINT_KEYWORDS: Array<{ match: RegExp; hints: string[]; weight?: number }> = [
  { match: /preposition|phrasal|linking/i, hints: ['prepositions:', 'preposition', 'phrasal', 'predlog', 'frazal', 'linking', 'bogʻlovchi'], weight: 6 },
  { match: /state verb|holat fe/i, hints: ['state verbs', 'state verb', 'holat fe', 'know', 'believe', 'seem', 'own', 'love', 'hate', 'want', 'smell', 'taste'], weight: 5 },
  { match: /have gone\/been/i, hints: ['have gone', 'have been', 'gone to', 'been to'], weight: 6 },
  { match: /adverbs of frequency|chastota/i, hints: ['adverbs of frequency', 'always', 'usually', 'never', 'often', 'seldom', 'rarely'], weight: 4 },
  { match: /present perfect continuous/i, hints: ['present perfect continuous', 'has been', 'have been +', 'how long'], weight: 5 },
  { match: /present perfect/i, hints: ['present perfect', 'already', 'yet', 'just', 'ever', 'since'], weight: 4 },
  { match: /present continuous/i, hints: ['present continuous', 'hozirda', 'davomiy', 'right now', 'at the moment'], weight: 4 },
  { match: /present simple/i, hints: ['present simple', 'doimiy', 'jadval', 'umumiy haqiqat'], weight: 4 },
  { match: /used to/i, hints: ['used to', 'be used to', 'get used to', 'odat'], weight: 5 },
  { match: /past continuous/i, hints: ['past continuous', 'while', 'when', 'was +', 'were +'], weight: 4 },
  { match: /past perfect/i, hints: ['past perfect', 'had +', 'by the time', 'after', 'before'], weight: 4 },
  { match: /past simple/i, hints: ['past simple', 'yesterday', 'ago', 'last', 'oʻtgan zamon'], weight: 4 },
  { match: /going to/i, hints: ['going to', 'reja'], weight: 5 },
  { match: /future continuous/i, hints: ['future continuous', 'will be'], weight: 5 },
  { match: /future perfect/i, hints: ['future perfect', 'will have'], weight: 5 },
  { match: /future simple|will \/ shall/i, hints: ['future simple', 'will', 'shall'], weight: 4 },
  { match: /too \/ enough/i, hints: ['too', 'enough'], weight: 5 },
  { match: /-ing form|gerund/i, hints: ['gerund', '-ing', 'enjoy', 'avoid', 'mind'], weight: 4 },
  { match: /infinitive/i, hints: ['to-infinitive', 'bare infinitive', 'infinitive'], weight: 4 },
  { match: /participle/i, hints: ['participle', '-ed', '-ing'], weight: 4 },
  { match: /modal|must|have to|needn|can|could|may|might|should|ought/i, hints: ['must', 'have to', 'needn', 'can', 'could', 'able to', 'may', 'might', 'should', 'ought', 'modal'] },
  { match: /passive|active/i, hints: ['passive', 'majhul', 'is said', 'was built'], weight: 4 },
  { match: /conditional|if \/ unless/i, hints: ['conditional', 'type 0', 'type 1', 'type 2', 'type 3', 'unless', 'shart'], weight: 4 },
  { match: /wish/i, hints: ['wish', 'if only', 'istak'], weight: 5 },
  { match: /had better|would rather/i, hints: ['had better', 'would rather'], weight: 5 },
  { match: /unreal past/i, hints: ['unreal past', 'high time', 'suppose', 'as if'], weight: 5 },
  { match: /relative/i, hints: ['who', 'whom', 'which', 'whose', 'where', 'nisbiy', 'relative'], weight: 4 },
  { match: /reported|say \/ tell|introductory/i, hints: ['reported', 'say', 'tell', 'asked', 'whether', 'suggested', 'oʻzlashtirma'], weight: 4 },
  { match: /causative|have \+ object|get something/i, hints: ['have something done', 'causative', 'orttirma'], weight: 5 },
  { match: /countable|uncountable/i, hints: ['countable', 'uncountable', 'sanaladigan', 'sanalmaydigan', 'news', 'luggage', 'furniture'], weight: 4 },
  { match: /article|a\/an|the/i, hints: ['artikl', 'article', 'a/an', 'one/ones'], weight: 4 },
  { match: /adjective/i, hints: ['adjective', 'sifat', 'order of adjectives'], weight: 4 },
  { match: /adverb/i, hints: ['adverb', 'ravish', 'hardly', 'nearly', 'quite', 'rather'], weight: 4 },
  { match: /compar/i, hints: ['comparative', 'superlative', 'qiyosiy', 'orttirma', 'than', 'the most'], weight: 4 },
  { match: /few|little|much|many|some|any|every|each|both|neither|either|pronoun|possessive|reflexive/i, hints: ['some', 'any', 'every', 'each', 'much', 'many', 'few', 'little', 'both', 'neither', 'either', 'myself', 'olmosh'] },
  { match: /question/i, hints: ['question tag', 'subject question', 'object question', 'indirect', 'soʻroq'], weight: 4 },
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function haystackMatches(haystack: string, needle: string): boolean {
  const clean = needle.trim().toLowerCase();
  if (!clean) return false;
  if (/^[a-z0-9\-: ]+$/.test(clean) && !clean.startsWith('-')) {
    return new RegExp(`\\b${escapeRegex(clean)}\\b`, 'i').test(haystack);
  }
  return haystack.includes(clean);
}

function matchTopicForWrongAnswer(item: WrongAnswerDetail, unit?: UnitInfo): string {
  if (!unit || unit.topics.length === 0) {
    return `Unit ${item.unitId} mavzulari`;
  }

  const haystack = `${item.question} ${item.explanation} ${item.options[item.correctIndex]}`.toLowerCase();
  let bestTopic = unit.topics[0];
  let bestScore = 0;

  for (const topic of unit.topics) {
    let score = 0;
    const topicLower = topic.toLowerCase();
    const tokens = topicLower
      .replace(/[()\/,&+]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    for (const token of tokens) {
      if (haystackMatches(haystack, token)) {
        score += 2;
      }
    }

    for (const rule of TOPIC_HINT_KEYWORDS) {
      if (rule.match.test(topicLower)) {
        for (const hint of rule.hints) {
          if (!tokens.includes(hint) && haystackMatches(haystack, hint)) {
            score += rule.weight ?? 3;
          }
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  return bestScore > 0 ? bestTopic : `${unit.title} (${unit.uzTitle})`;
}

function shortenQuestion(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 72 ? `${clean.slice(0, 69)}...` : clean;
}

export function buildAttemptLocalRecommendation(params: {
  studentName: string;
  unit: UnitInfo;
  percentage: number;
  wrongAnswers: WrongAnswerDetail[];
}): AiStudyRecommendation {
  const { studentName, unit, percentage, wrongAnswers } = params;

  const grouped = new Map<string, WrongAnswerDetail[]>();
  for (const item of wrongAnswers) {
    const topic = matchTopicForWrongAnswer(item, unit);
    const list = grouped.get(topic) ?? [];
    list.push(item);
    grouped.set(topic, list);
  }

  const sortedGroups = Array.from(grouped.entries()).sort(
    (a, b) => b[1].length - a[1].length
  );

  const topicsToReview: AiTopicRecommendation[] = sortedGroups
    .slice(0, 4)
    .map(([topic, items], idx) => {
      const first = items[0];
      const priority: RecommendationPriority =
        items.length >= 3 || idx === 0 ? 'high' : items.length === 2 ? 'medium' : 'low';
      const correctOpt = first.options[first.correctIndex];
      return {
        topic,
        unitId: unit.id,
        reason: `Ushbu mavzuda ${items.length} ta xato aniqlandi (masalan: «${shortenQuestion(
          first.question
        )}» — toʻgʻri javob: «${correctOpt}»).`,
        actionTip: first.explanation,
        priority,
      };
    });

  const topNames = topicsToReview
    .slice(0, 2)
    .map((t) => t.topic)
    .join(' va ');

  return {
    summary: `${studentName} Unit ${unit.id} (${unit.title}) testida ${percentage}% natija koʻrsatdi (${wrongAnswers.length} ta xato). Asosiy eʼtiborni ${topNames} mavzulariga qaratish tavsiya etiladi.`,
    topicsToReview,
    practiceFocus: `Grammarway 3 kitobining ${unit.pages}-betlaridagi ${topNames} qoidalarini qayta koʻrib chiqib, testni yana bir marta ishlab koʻring.`,
    generatedAt: new Date().toISOString(),
    model: 'grammarway-diagnostic',
  };
}

export function buildStudentLocalRecommendation(params: {
  student: Student;
  mistakes: WrongAnswerDetail[];
  units: UnitInfo[];
}): AiStudyRecommendation {
  const { student, mistakes, units } = params;

  const grouped = new Map<string, { unitId: number; topic: string; items: WrongAnswerDetail[] }>();
  for (const item of mistakes) {
    const unit = units.find((u) => u.id === item.unitId);
    const topic = matchTopicForWrongAnswer(item, unit);
    const key = `${item.unitId}::${topic}`;
    const entry = grouped.get(key) ?? { unitId: item.unitId, topic, items: [] };
    entry.items.push(item);
    grouped.set(key, entry);
  }

  const sorted = Array.from(grouped.values()).sort(
    (a, b) => b.items.length - a.items.length
  );

  const topicsToReview: AiTopicRecommendation[] = sorted
    .slice(0, 4)
    .map((group, idx) => {
      const first = group.items[0];
      const priority: RecommendationPriority =
        group.items.length >= 3 || idx === 0
          ? 'high'
          : group.items.length === 2
          ? 'medium'
          : 'low';
      return {
        topic: group.topic,
        unitId: group.unitId,
        reason: `Unit ${group.unitId} boʻyicha ${group.items.length} ta xato savol qayd etilgan (masalan: «${shortenQuestion(
          first.question
        )}»).`,
        actionTip: first.explanation,
        priority,
      };
    });

  const focusUnits = Array.from(new Set(topicsToReview.map((t) => `Unit ${t.unitId}`))).join(', ');

  return {
    summary: `${student.fullName}ning Xatolar bankida jami ${mistakes.length} ta takrorlanmas xato mavjud. Eng koʻp xatolar ${focusUnits} mavzulariga toʻgʻri kelmoqda.`,
    topicsToReview,
    practiceFocus: `Avvalo ${focusUnits} boʻlimlaridagi qoidalarni takrorlang va Shaxsiy profildagi «Xatolar ustida mashq» rejimida barcha xato savollarni qayta ishlang.`,
    generatedAt: new Date().toISOString(),
    model: 'grammarway-diagnostic',
  };
}

