import type { ClassCode } from '../types';

const GRADES = ['5', '6', '7', '8', '9', '10'] as const;
const GROUPS = ['01', '02', '03'] as const;

interface ClassSelectorProps {
  value: ClassCode;
  onChange: (nextCode: ClassCode) => void;
  disabled?: boolean;
  label?: string;
}

export function ClassSelector({
  value,
  onChange,
  disabled = false,
  label = 'Sinfni tanlang',
}: ClassSelectorProps) {
  const [selectedGrade, selectedGroup] = value.split('-') as [
    (typeof GRADES)[number],
    (typeof GROUPS)[number],
  ];

  const handleSelectGrade = (grade: (typeof GRADES)[number]) => {
    if (disabled) return;
    const nextCode = `${grade}-${selectedGroup}` as ClassCode;
    onChange(nextCode);
  };

  const handleSelectGroup = (group: (typeof GROUPS)[number]) => {
    if (disabled) return;
    const nextCode = `${selectedGrade}-${group}` as ClassCode;
    onChange(nextCode);
  };

  return (
    <div data-testid="class-selector" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
          {label}
        </span>
        <span
          data-testid="class-selector-selected"
          className="font-mono text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums"
        >
          Tanlangan: {value}
        </span>
      </div>

      {/* Row 1: Grades 5..10 */}
      <div
        role="group"
        aria-label="Sinf raqami"
        className="grid grid-cols-6 gap-2"
      >
        {GRADES.map((grade) => {
          const isActive = grade === selectedGrade;
          return (
            <button
              key={grade}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              onClick={() => handleSelectGrade(grade)}
              className={`rounded-xl border py-2.5 text-sm font-semibold tabular-nums transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:opacity-60 ${
                isActive
                  ? 'border-[#6D62FB] bg-[#5B4DF7] text-white shadow-md shadow-indigo-600/25'
                  : 'border-slate-200 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#11172B] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#18203B]'
              }`}
            >
              {grade}
            </button>
          );
        })}
      </div>

      {/* Row 2: Groups 01..03 for selected grade */}
      <div
        role="group"
        aria-label="Sinf guruhi"
        className="grid grid-cols-3 gap-2"
      >
        {GROUPS.map((group) => {
          const code = `${selectedGrade}-${group}` as ClassCode;
          const isActive = code === value;
          return (
            <button
              key={code}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              onClick={() => handleSelectGroup(group)}
              className={`rounded-xl py-2.5 text-sm font-semibold tabular-nums transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:opacity-60 ${
                isActive
                  ? 'border-2 border-[#5B4DF7] bg-indigo-50 dark:bg-[#151C36] text-indigo-700 dark:text-white shadow-sm'
                  : 'border border-slate-200 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#11172B] text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-[#18203B]'
              }`}
            >
              {code}
            </button>
          );
        })}
      </div>
    </div>
  );
}
