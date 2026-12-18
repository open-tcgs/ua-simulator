import { FC } from 'react';
import { ArrowLeft } from 'lucide-react';

export interface BackButtonProps {
  label: string;
  onClick: () => void;
  className?: string;
}

export const BackButton: FC<BackButtonProps> = ({ label, onClick, className = '' }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/80 px-3.5 py-2 text-xs font-bold text-white/70 hover:border-purple-500/50 hover:bg-purple-500/10 hover:text-white transition shadow-sm cursor-pointer ${className}`}
    >
      <ArrowLeft className="h-4 w-4" />
      <span>{label}</span>
    </button>
  );
};
