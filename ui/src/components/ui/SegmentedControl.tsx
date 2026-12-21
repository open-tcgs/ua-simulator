import { ReactNode } from 'react';

export type SegmentedControlOption<T extends string> = {
  value: T;
  icon?: ReactNode;
} & (
  | { label: string; title?: string }
  | { label?: undefined; title: string }
);

export interface SegmentedControlProps<T extends string> {
  options: SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div className={`flex bg-slate-950 rounded-xl p-1 border border-white/10 ${className}`}>
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isActive}
            aria-label={option.label || option.title}
            onClick={() => onChange(option.value)}
            title={option.title || option.label}
            className={`flex items-center gap-1.5 p-2 rounded-lg transition-all cursor-pointer text-xs font-bold ${
              isActive ? 'bg-primary text-white shadow-sm' : 'text-white/40 hover:text-white'
            }`}
          >
            {option.icon}
            {option.label && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
