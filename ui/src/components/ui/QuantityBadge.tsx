import { FC } from 'react';

export interface QuantityBadgeProps {
  count: number;
  className?: string;
}

export const QuantityBadge: FC<QuantityBadgeProps> = ({ count, className = '' }) => {
  if (count <= 1) return null;
  return (
    <div
      className={`absolute -top-2 -right-2 bg-primary text-white text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full border-2 border-slate-900 shadow-lg z-10 ${className}`}
    >
      x{count}
    </div>
  );
};
