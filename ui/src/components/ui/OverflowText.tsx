import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface OverflowTextProps {
  children: ReactNode;
  lines: number;
  className?: string;
  inlineToggle?: boolean;
  renderPreview?: (preview: ReactNode) => ReactNode;
}

export function OverflowText({
  children,
  lines,
  className,
  inlineToggle = false,
  renderPreview,
}: OverflowTextProps) {
  const id = useId();
  const previewRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;

    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(preview).lineHeight);
      setOverflows(preview.scrollHeight > Math.ceil(lines * lineHeight));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    return () => observer.disconnect();
  }, [children, expanded, lines]);

  const preview = (
    <span
      id={id}
      ref={previewRef}
      className={`min-w-0 leading-snug wrap-anywhere ${expanded ? 'block' : 'overflow-hidden [display:-webkit-box] [-webkit-box-orient:vertical]'}`}
      style={{ WebkitLineClamp: expanded ? undefined : lines }}
    >
      {children}
    </span>
  );

  return (
    <div className={className} data-overflow-expanded={expanded}>
      {renderPreview ? renderPreview(preview) : preview}
      {(overflows || expanded) && (
        <button
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          aria-label={expanded ? 'Show less' : 'Show more'}
          className={`pointer-events-auto inline-flex items-center text-cyan-200 hover:text-white ${
            inlineToggle
              ? 'min-w-9 shrink-0 justify-center self-stretch rounded-r-lg border-l border-white/20 hover:bg-white/10'
              : 'mt-1 min-h-8 gap-1 rounded px-1.5 text-xs font-semibold'
          }`}
          onClick={() => setExpanded((open) => !open)}
        >
          {!inlineToggle && (expanded ? 'Show less' : 'Show more')}
          <ChevronDown aria-hidden="true" className={`size-3.5 ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
}
