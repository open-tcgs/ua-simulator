import { ReactNode, FC } from 'react';

export interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  variant?: 'default' | 'subtle';
}

export const GlassPanel: FC<GlassPanelProps> = ({
  children,
  className = '',
  variant = 'default',
}) => {
  const bgStyles =
    variant === 'subtle'
      ? 'bg-slate-900/40 backdrop-blur-md border-white/10'
      : 'bg-slate-900/80 backdrop-blur-xl border-white/10 shadow-2xl';

  return (
    <div className={`w-full rounded-[32px] border p-5 md:p-8 ${bgStyles} ${className}`}>
      {children}
    </div>
  );
};
