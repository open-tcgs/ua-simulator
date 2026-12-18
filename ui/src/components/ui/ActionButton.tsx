import { ButtonHTMLAttributes, FC } from 'react';

type ActionButtonVariant =
  | 'primary'
  | 'amber'
  | 'danger'
  | 'success'
  | 'info'
  | 'neutral'
  | 'ghost'
  | 'overlay';

type ActionButtonSize = 'xs' | 'sm' | 'md';
type ActionButtonShape = 'pill' | 'rounded';

type ActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ActionButtonVariant;
  size?: ActionButtonSize;
  shape?: ActionButtonShape;
  fullWidth?: boolean;
};

const sizeClasses: Record<ActionButtonSize, string> = {
  xs: 'px-2 py-1 text-[9px]',
  sm: 'px-3 py-2 text-[10px]',
  md: 'px-4 py-2 text-xs',
};

const variantClasses: Record<ActionButtonVariant, string> = {
  primary: 'bg-primary text-primary-foreground hover:brightness-110 shadow-primary/20',
  amber: 'bg-amber-500 text-black hover:brightness-110 shadow-amber-500/20',
  danger: 'bg-red-600 text-white hover:brightness-110',
  success: 'bg-emerald-500 text-black hover:bg-emerald-400',
  info: 'bg-sky-400 text-black hover:bg-sky-300',
  neutral: 'bg-slate-700 text-white hover:bg-slate-600 border border-white/10',
  ghost: 'text-white/60 hover:text-white',
  overlay: 'text-white hover:scale-[1.05] active:scale-95 ring-1 ring-white/20',
};

export const ActionButton: FC<ActionButtonProps> = ({
  variant = 'primary',
  size = 'sm',
  shape = 'pill',
  fullWidth,
  className,
  disabled,
  children,
  type = 'button',
  ...props
}) => {
  const hasWhitespaceOverride =
    className && /\bwhitespace-(normal|pre-wrap|pre-line|pre)\b/.test(className);
  const isOverlay = variant === 'overlay';
  const baseClass = isOverlay
    ? 'inline-flex items-center justify-center rounded-lg font-black uppercase tracking-wider transition-all shadow-lg relative overflow-hidden group/btn'
    : `inline-flex items-center justify-center rounded-full font-black uppercase tracking-wider transition-all ${
        variant === 'ghost' ? '' : 'shadow-lg'
      } hover:scale-105 active:scale-95 ${hasWhitespaceOverride ? '' : 'whitespace-nowrap'}`;

  return (
    <button
      {...props}
      type={type}
      disabled={disabled}
      className={[
        baseClass,
        !isOverlay
          ? sizeClasses[size]
          : 'py-1.5 sm:py-2 px-1 text-[9px] sm:text-[10px] leading-tight',
        shape === 'rounded' && !isOverlay ? 'rounded-lg' : '',
        variantClasses[variant],
        fullWidth ? 'w-full' : '',
        'disabled:opacity-50 disabled:hover:scale-100',
        className || '',
      ].join(' ')}
    >
      {isOverlay && (
        <div className="absolute inset-0 bg-gradient-to-tr from-white/10 to-transparent opacity-0 group-hover/btn:opacity-100 transition-opacity" />
      )}
      {children}
    </button>
  );
};
