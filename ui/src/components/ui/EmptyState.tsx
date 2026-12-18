import { FC } from 'react';

export interface EmptyStateProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: FC<EmptyStateProps> = ({
  message,
  actionLabel,
  onAction,
  className = '',
}) => {
  return (
    <div className={`py-12 text-center text-white/40 ${className}`}>
      <p>{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white hover:brightness-110 transition cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
