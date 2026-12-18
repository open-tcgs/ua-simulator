import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CSSProperties, ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { presentationTiming } from '../presentation/timing';
import styles from './TableFlipLayer.module.css';

type TableFlipLayerProps = {
  trigger: number;
  children: ReactNode;
};

const flipEase = [0.22, 1, 0.36, 1] as [number, number, number, number];
const tableFlipCardSelector = '[data-card-id], [data-ap-card-item], [data-zone-card-visual]';

function hashFlightSeed(value: string): number {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function signedMagnitude(seed: number, minimum: number, maximum: number): number {
  const magnitude = minimum + (seed % (maximum - minimum + 1));
  return seed & 1 ? magnitude : -magnitude;
}

/** Wraps the playmat in a local, reversible table-flip gag. */
export function TableFlipLayer({ trigger, children }: TableFlipLayerProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [isFlipping, setIsFlipping] = useState(false);
  const lastTriggerRef = useRef(trigger);
  const [activeTrigger, setActiveTrigger] = useState<number | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (trigger === 0 || trigger === lastTriggerRef.current) return;
    lastTriggerRef.current = trigger;
    setActiveTrigger(trigger);
    setIsFlipping(true);
  }, [trigger]);

  useEffect(() => {
    if (!isFlipping || !prefersReducedMotion) return;
    const timeoutId = window.setTimeout(() => {
      setActiveTrigger(null);
      setIsFlipping(false);
    }, 160);
    return () => window.clearTimeout(timeoutId);
  }, [isFlipping, prefersReducedMotion]);

  const completeFlip = useCallback(() => {
    if (prefersReducedMotion) return;
    setActiveTrigger(null);
    setIsFlipping(false);
  }, [prefersReducedMotion]);

  useLayoutEffect(() => {
    if (!isFlipping || prefersReducedMotion) return;
    const surface = surfaceRef.current;
    if (!surface) return;

    surface.querySelectorAll<HTMLElement>(tableFlipCardSelector).forEach((card, index) => {
      const identity =
        card.dataset.cardId ??
        card.dataset.apCardItem ??
        card.dataset.zoneCardVisual ??
        `table-card-${index}`;
      const seed = hashFlightSeed(`${identity}:${index}`);
      const x = signedMagnitude(seed, 24, 72);
      const y = signedMagnitude(seed >>> 4, 10, 34);
      const z = 160 + (seed % 220);
      const rotation = signedMagnitude(seed >>> 8, 260, 720);
      const pitch = signedMagnitude(seed >>> 12, 35, 120);
      const twist = signedMagnitude(seed >>> 16, 30, 220);
      card.style.setProperty('--table-flip-x', `${x}vw`);
      card.style.setProperty('--table-flip-y', `${y}vh`);
      card.style.setProperty('--table-flip-z', `${z}px`);
      card.style.setProperty('--table-flip-half-x', `${x * 0.48}vw`);
      card.style.setProperty('--table-flip-half-y', `${y * 0.48}vh`);
      card.style.setProperty('--table-flip-half-z', `${z * 0.35}px`);
      card.style.setProperty('--table-flip-rotation', `${rotation}deg`);
      card.style.setProperty('--table-flip-early-rotation', `${rotation * 0.16}deg`);
      card.style.setProperty('--table-flip-late-rotation', `${rotation * 0.72}deg`);
      card.style.setProperty('--table-flip-pitch', `${pitch}deg`);
      card.style.setProperty('--table-flip-late-pitch', `${pitch * 0.68}deg`);
      card.style.setProperty('--table-flip-twist', `${twist}deg`);
      card.style.setProperty('--table-flip-early-twist', `${twist * 0.18}deg`);
      card.style.setProperty('--table-flip-late-twist', `${twist * 0.72}deg`);
    });
  }, [isFlipping, prefersReducedMotion]);

  const duration =
    (presentationTiming.flip +
      presentationTiming.travel +
      presentationTiming.hold +
      presentationTiming.settle) /
    1000;
  const animate =
    isFlipping && !prefersReducedMotion
      ? {
          rotateX: [0, -12, -75, -160, -185, -20, 0],
          y: [0, -10, 15, -45, -55, 6, 0],
          scale: [1, 1.01, 1.05, 1.08, 1.04, 0.99, 1],
        }
      : { rotateX: 0, y: 0, scale: 1 };

  const surfaceProps = {
    'data-testid': 'table-flip-surface',
    'data-table-flipping': isFlipping && !prefersReducedMotion ? ('true' as const) : undefined,
    className: styles.surface,
    ref: surfaceRef,
  };

  const surface =
    isFlipping && !prefersReducedMotion ? (
      <motion.div
        {...surfaceProps}
        animate={animate}
        onAnimationComplete={completeFlip}
        style={
          {
            transformOrigin: '50% 88%',
            '--table-flip-duration': `${duration}s`,
          } as CSSProperties
        }
        transition={{ duration, ease: flipEase, times: [0, 0.1, 0.32, 0.58, 0.72, 0.9, 1] }}
      >
        {children}
      </motion.div>
    ) : (
      <div {...surfaceProps}>{children}</div>
    );

  return (
    <>
      {surface}
      <AnimatePresence>
        {isFlipping && (
          <motion.div
            key={`table-flip-${activeTrigger ?? trigger}`}
            data-testid="table-flip-overlay"
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 1, 1, 0] }}
            exit={{ opacity: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0.16 : duration,
              times: [0, 0.1, 0.5, 0.85, 1],
              ease: 'easeOut',
            }}
            role="status"
            aria-live="polite"
          >
            <motion.div
              aria-hidden="true"
              className={styles.flash}
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: [0.3, 1.2, 1.25], opacity: [0, 0.9, 0] }}
              transition={{
                duration: prefersReducedMotion ? 0.16 : duration * 0.65,
                ease: 'easeOut',
              }}
            />
            <motion.div
              aria-hidden="true"
              className={styles.shockwave}
              initial={{ scale: 0.2, opacity: 0.8 }}
              animate={{ scale: [0.2, 1.5, 1.6], opacity: [0.8, 0.3, 0] }}
              transition={{
                duration: prefersReducedMotion ? 0.16 : duration * 0.7,
                ease: 'easeOut',
              }}
            />
            <motion.div
              className={styles.toast}
              initial={{ y: 28, scale: 0.75, opacity: 0 }}
              animate={{
                y: [28, -6, 0, 0, -16],
                scale: [0.75, 1.08, 1, 1, 0.92],
                opacity: [0, 1, 1, 1, 0],
              }}
              transition={{
                duration: prefersReducedMotion ? 0.16 : duration * 0.88,
                times: [0, 0.14, 0.24, 0.78, 1],
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <span aria-hidden="true" className={styles.gesture}>
                Γö╗ΓöüΓö╗ ∩╕╡πâ╜(`╨ö┬┤)∩╛ë∩╕╡ Γö╗ΓöüΓö╗
              </span>
              <span className={styles.label}>Table flipped</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
