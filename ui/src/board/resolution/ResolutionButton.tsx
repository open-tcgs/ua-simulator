import { ComponentProps } from 'react';
import { ActionButton } from '../../components/ui/ActionButton';

type ResolutionButtonTone = 'primary' | 'secondary' | 'quiet';

type ResolutionButtonProps = Omit<ComponentProps<typeof ActionButton>, 'shape' | 'variant'> & {
  tone?: ResolutionButtonTone;
};

const toneClasses: Record<ResolutionButtonTone, string> = {
  primary: 'border-white/25 bg-white/15 text-white hover:border-white/40 hover:bg-white/20',
  secondary: 'border-white/10 bg-white/5 text-white/90 hover:border-white/25 hover:bg-white/10',
  quiet: 'text-white/60 hover:text-white',
};

/** Keeps resolution emphasis in contrast and borders, not arbitrary action colors. */
export function ResolutionButton({
  tone = 'secondary',
  className = '',
  ...props
}: ResolutionButtonProps) {
  return (
    <ActionButton
      {...props}
      variant={tone === 'quiet' ? 'ghost' : 'neutral'}
      shape="rounded"
      className={`shadow-none hover:scale-[1.02] active:scale-[0.99] ${toneClasses[tone]} ${className}`}
    />
  );
}
