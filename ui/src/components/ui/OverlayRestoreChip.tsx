import { FC } from 'react';
import { Minimize2, Maximize2 } from 'lucide-react';
import { ActionButton } from './ActionButton';

interface OverlayRestoreChipProps {
  title: string;
  summary: string;
  onRestore: () => void;
  className?: string;
}

export const OverlayRestoreChip: FC<OverlayRestoreChipProps> = ({
  title,
  summary,
  onRestore,
  className,
}) => {
  return (
    <div
      className={`fixed bottom-4 right-4 z-[450] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-slate-950/95 px-4 py-3 text-white shadow-2xl backdrop-blur-xl ${className ?? ''}`}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-sky-300">
          <Minimize2 size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11px] font-black uppercase tracking-[0.22em] text-white/70">
            {title}
          </div>
          <div className="truncate text-xs font-medium text-white/50">{summary}</div>
        </div>
        <ActionButton
          onClick={onRestore}
          variant="info"
          size="xs"
          shape="rounded"
          className="flex shrink-0 items-center gap-1.5 px-3 py-2"
        >
          <Maximize2 size={12} />
          <span>Restore</span>
        </ActionButton>
      </div>
    </div>
  );
};
