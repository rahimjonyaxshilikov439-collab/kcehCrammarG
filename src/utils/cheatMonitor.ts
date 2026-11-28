import type { CheatEvent, Student } from '../types';

export type AiSuspicionLevel = 'none' | 'low' | 'high';

export interface UnitCheatSummary {
  unitId: number;
  totalExits: number;
  fullscreenExits: number;
  tabSwitches: number;
  aiSuspectedCount: number;
  totalAwaySeconds: number;
  aiLevel: AiSuspicionLevel;
  lastEventAt: string;
  events: CheatEvent[];
}

export interface StudentCheatSummary {
  totalExits: number;
  fullscreenExits: number;
  tabSwitches: number;
  aiSuspectedCount: number;
  totalAwaySeconds: number;
  aiLevel: AiSuspicionLevel;
  byUnit: UnitCheatSummary[];
}

export interface MonitoredCheatRow {
  student: Student;
  unitId: number;
  totalExits: number;
  fullscreenExits: number;
  tabSwitches: number;
  aiSuspectedCount: number;
  totalAwaySeconds: number;
  aiLevel: AiSuspicionLevel;
  lastEventAt: string;
}

export function classifyAiSuspicion(events: readonly CheatEvent[]): {
  aiSuspectedCount: number;
  aiLevel: AiSuspicionLevel;
} {
  let aiSuspectedCount = 0;
  let totalAway = 0;

  for (const ev of events) {
    const away = typeof ev.awaySeconds === 'number' ? ev.awaySeconds : 0;
    totalAway += away;
    if (ev.type === 'tab_switch' || away >= 4) {
      aiSuspectedCount += 1;
    }
  }

  if (events.length === 0) {
    return { aiSuspectedCount: 0, aiLevel: 'none' };
  }

  if (aiSuspectedCount >= 1 || totalAway >= 5 || events.length >= 3) {
    return {
      aiSuspectedCount: Math.max(aiSuspectedCount, events.length >= 3 ? 1 : 0),
      aiLevel: 'high',
    };
  }

  return { aiSuspectedCount: 0, aiLevel: 'low' };
}

export function summarizeStudentCheatLogs(
  student: Pick<Student, 'cheatEvents'>,
  unitFilter?: number | 'all'
): StudentCheatSummary {
  const allEvents = Array.isArray(student.cheatEvents) ? student.cheatEvents : [];
  const filtered =
    unitFilter && unitFilter !== 'all'
      ? allEvents.filter((e) => e.unitId === unitFilter)
      : allEvents;

  const byUnitMap = new Map<number, CheatEvent[]>();
  let fullscreenExits = 0;
  let tabSwitches = 0;
  let totalAwaySeconds = 0;

  for (const ev of filtered) {
    if (ev.type === 'tab_switch') {
      tabSwitches += 1;
    } else {
      fullscreenExits += 1;
    }
    totalAwaySeconds += typeof ev.awaySeconds === 'number' ? Math.max(0, ev.awaySeconds) : 0;
    const list = byUnitMap.get(ev.unitId) ?? [];
    list.push(ev);
    byUnitMap.set(ev.unitId, list);
  }

  const byUnit: UnitCheatSummary[] = Array.from(byUnitMap.entries())
    .map(([unitId, events]) => {
      const sortedEvents = [...events].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      const unitFullscreen = events.filter((e) => e.type === 'fullscreen_exit').length;
      const unitTab = events.filter((e) => e.type === 'tab_switch').length;
      const unitAway = events.reduce(
        (sum, e) => sum + (typeof e.awaySeconds === 'number' ? Math.max(0, e.awaySeconds) : 0),
        0
      );
      const { aiSuspectedCount, aiLevel } = classifyAiSuspicion(events);
      return {
        unitId,
        totalExits: events.length,
        fullscreenExits: unitFullscreen,
        tabSwitches: unitTab,
        aiSuspectedCount,
        totalAwaySeconds: unitAway,
        aiLevel,
        lastEventAt: sortedEvents[0]?.timestamp ?? '',
        events: sortedEvents,
      };
    })
    .sort((a, b) => b.totalExits - a.totalExits || a.unitId - b.unitId);

  const { aiSuspectedCount, aiLevel } = classifyAiSuspicion(filtered);

  return {
    totalExits: filtered.length,
    fullscreenExits,
    tabSwitches,
    aiSuspectedCount,
    totalAwaySeconds,
    aiLevel,
    byUnit,
  };
}

export function getMonitoredCheatRows(
  students: readonly Student[],
  unitFilter?: number | 'all'
): MonitoredCheatRow[] {
  const rows: MonitoredCheatRow[] = [];

  for (const student of students) {
    const summary = summarizeStudentCheatLogs(student, unitFilter);
    for (const unitSummary of summary.byUnit) {
      rows.push({
        student,
        unitId: unitSummary.unitId,
        totalExits: unitSummary.totalExits,
        fullscreenExits: unitSummary.fullscreenExits,
        tabSwitches: unitSummary.tabSwitches,
        aiSuspectedCount: unitSummary.aiSuspectedCount,
        totalAwaySeconds: unitSummary.totalAwaySeconds,
        aiLevel: unitSummary.aiLevel,
        lastEventAt: unitSummary.lastEventAt,
      });
    }
  }

  return rows.sort(
    (a, b) =>
      b.aiSuspectedCount - a.aiSuspectedCount ||
      b.totalExits - a.totalExits ||
      new Date(b.lastEventAt).getTime() - new Date(a.lastEventAt).getTime()
  );
}
