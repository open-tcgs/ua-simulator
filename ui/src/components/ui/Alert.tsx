import { ReactNode, ComponentType, FC } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertVariant = 'error' | 'warning' | 'info' | 'success';

interface AlertProps {
  title?: string;
  message: string | ReactNode;
  variant?: AlertVariant;
  className?: string;
  footer?: ReactNode;
  plain?: boolean;
}

const variantStyles: Record<
  AlertVariant,
  {
    container: string;
    iconColor: string;
    titleColor: string;
    messageColor: string;
    Icon: ComponentType<{ className?: string }>;
  }
> = {
  error: {
    container: 'border-rose-500/20 bg-rose-500/10 shadow-[0_0_15px_rgba(244,63,94,0.05)]',
    iconColor: 'text-rose-400',
    titleColor: 'text-rose-300',
    messageColor: 'text-rose-100/90',
    Icon: AlertCircle,
  },
  warning: {
    container: 'border-amber-500/20 bg-amber-500/10 shadow-[0_0_15px_rgba(245,158,11,0.05)]',
    iconColor: 'text-amber-400',
    titleColor: 'text-amber-300',
    messageColor: 'text-amber-100/90',
    Icon: AlertTriangle,
  },
  info: {
    container: 'border-cyan-500/20 bg-cyan-500/10 shadow-[0_0_15px_rgba(6,182,212,0.05)]',
    iconColor: 'text-cyan-400',
    titleColor: 'text-cyan-300',
    messageColor: 'text-cyan-100/90',
    Icon: Info,
  },
  success: {
    container: 'border-emerald-500/20 bg-emerald-500/10 shadow-[0_0_15px_rgba(16,185,129,0.05)]',
    iconColor: 'text-emerald-400',
    titleColor: 'text-emerald-300',
    messageColor: 'text-emerald-100/90',
    Icon: CheckCircle2,
  },
};

export const Alert: FC<AlertProps> = ({
  title,
  message,
  variant = 'error',
  className = '',
  footer,
  plain = false,
}) => {
  const styles = variantStyles[variant];
  const { Icon } = styles;

  return (
    <div
      className={`flex items-start gap-3 rounded-xl transition-all duration-300 ${
        plain ? 'p-0' : `border p-4 animate-in fade-in slide-in-from-top-1 ${styles.container}`
      } ${className}`}
    >
      <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${styles.iconColor}`} />
      <div className="flex-1">
        {title && (
          <p className={`text-xs font-bold uppercase tracking-wider ${styles.titleColor}`}>
            {title}
          </p>
        )}
        <div className={`text-sm leading-relaxed ${title ? 'mt-1' : ''} ${styles.messageColor}`}>
          {message}
        </div>

        {footer && (
          <div className="mt-4 flex justify-end gap-3 border-t border-white/5 pt-3">{footer}</div>
        )}
      </div>
    </div>
  );
};
