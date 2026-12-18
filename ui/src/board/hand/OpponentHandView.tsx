import { FC, type Ref, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface OpponentHandViewProps {
  handLength: number;
  intakeRef?: Ref<HTMLDivElement>;
  registerSlot?: (index: number, element: HTMLDivElement | null) => void;
}

const handCardSize = 'h-14 w-10 sm:h-16 sm:w-12';

/** Durable opponent-Hand geometry; draw travel is owned by PresentationDirector. */
export const OpponentHandView: FC<OpponentHandViewProps> = ({ handLength, intakeRef, registerSlot }) => {
  const reduced = useReducedMotion() ?? false;

  const [gainState, setGainState] = useState({
    prevHandLength: handLength,
    recentlyAddedCount: 0,
  });

  // Track the delta synchronously so a newly mounted card receives its Motion
  // initial state on the same render as the hand-length increase.
  let visibleRecentlyAddedCount = gainState.recentlyAddedCount;
  if (handLength !== gainState.prevHandLength) {
    const addedCount = Math.max(0, handLength - gainState.prevHandLength);
    visibleRecentlyAddedCount = addedCount;
    setGainState({
      prevHandLength: handLength,
      recentlyAddedCount: addedCount,
    });
  }

  const cardRefs = useMemo(
    () =>
      Array.from(
        { length: handLength },
        (_, index) => (element: HTMLDivElement | null) =>
          registerSlot?.(index, element),
      ),
    [handLength, registerSlot],
  );

  useEffect(() => {
    if (gainState.recentlyAddedCount === 0) return;
    const timeoutId = window.setTimeout(() => {
      setGainState((current) => ({
        ...current,
        recentlyAddedCount: 0,
      }));
    }, 520);
    return () => window.clearTimeout(timeoutId);
  }, [gainState.recentlyAddedCount, handLength]);

  return (
    <div
      data-testid="opponent-hand"
      className="pointer-events-none relative flex select-none justify-center gap-1 py-2 sm:gap-2"
    >
      <div
        ref={intakeRef}
        data-testid="opponent-hand-intake"
        aria-hidden="true"
        className={`absolute left-1/2 top-2 -translate-x-1/2 ${handCardSize}`}
      />
      <AnimatePresence initial={false}>
        {Array.from({ length: handLength }).map((_, index) => {
          const isRecentlyAdded = index >= handLength - visibleRecentlyAddedCount;
          const rotate = (index - handLength / 2) * 2;
          return (
            <motion.div
              ref={cardRefs[index]}
              key={`opponent-hand-${index}`}
              data-opponent-hand-card-index={index}
              data-opponent-hand-card-recent={isRecentlyAdded ? 'true' : 'false'}
              initial={isRecentlyAdded && !reduced ? { opacity: 0, y: -20, scale: 0.5 } : false}
              animate={{ opacity: 1, y: 0, scale: 1, rotate }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -20, scale: 0.5 }}
              transition={
                reduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 260, damping: 20, delay: index * 0.05 }
              }
              className={`relative overflow-hidden rounded-md border shadow-inner ${handCardSize} ${
                isRecentlyAdded
                  ? 'border-cyan-300/60 bg-slate-700 shadow-cyan-400/30'
                  : 'border-white/10 bg-slate-800'
              }`}
              style={{ willChange: isRecentlyAdded && !reduced ? 'transform, opacity' : undefined }}
            >
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white/20 to-transparent opacity-20" />
              {isRecentlyAdded && !reduced && (
                <motion.div
                  aria-hidden="true"
                  data-testid="opponent-hand-recent-glow"
                  className="pointer-events-none absolute -inset-1 rounded-lg bg-cyan-300/35"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: [0, 0.8, 0], scale: [0.96, 1.04, 1.08] }}
                  transition={{ duration: 0.42, ease: 'easeOut' }}
                />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
      <AnimatePresence>
        {visibleRecentlyAddedCount > 0 && !reduced && (
          <motion.div
            data-testid="opponent-hand-recent-gain"
            initial={{ opacity: 0, y: -6, scale: 0.9 }}
            animate={{ opacity: 1, y: 8, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="absolute left-1/2 top-full -translate-x-1/2 rounded-full border border-cyan-300/50 bg-cyan-400 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.45)]"
          >
            +{visibleRecentlyAddedCount}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
