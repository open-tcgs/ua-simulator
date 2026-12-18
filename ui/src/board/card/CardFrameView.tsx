import { memo, type MouseEventHandler, type ReactNode } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import type { CardFrameMode, CardFramePresentation } from './cardFramePresentation';
import { useCardFacePresentation } from './useCardFacePresentation';

export interface CardFrameViewProps {
  mode?: CardFrameMode;
  presentation: CardFramePresentation;
  isRested?: boolean;
  inHand?: boolean;
  displayableCardsUnderCount?: number;
  tabletopStack?: boolean;
  interactionProps?: Omit<HTMLMotionProps<'div'>, 'children' | 'onContextMenu'>;
  onContextMenu?: MouseEventHandler<HTMLDivElement>;
  renderFront: (underCount: number) => ReactNode;
  renderBack: (sleeveUrl?: string) => ReactNode;
  renderStack?: () => ReactNode;
}

/** The host owns the original card content, assets, legal actions and visibility projection. */
export const CardFrameView = memo(function CardFrameView({
  mode = 'board',
  presentation,
  isRested = false,
  inHand = false,
  displayableCardsUnderCount = 0,
  tabletopStack = false,
  interactionProps,
  onContextMenu,
  renderFront,
  renderBack,
  renderStack,
}: CardFrameViewProps) {
  const isVisualProxy = mode === 'flight' || mode === 'drag';
  const reducedMotion = useReducedMotion() ?? false;
  const { faceDown, isRevealing, shouldRenderBack, backSleeveUrl, settlePresentation } =
    useCardFacePresentation(presentation, reducedMotion);

  return (
    <motion.div
      initial={{ rotate: isRested ? 90 : 0 }}
      animate={{ rotate: isRested ? 90 : 0 }}
      transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 20 }}
      className="relative h-full w-full"
      data-card-render-mode={mode}
      data-card-id={
        isVisualProxy && presentation.face === 'front' ? presentation.publicProxyId : undefined
      }
    >
      {tabletopStack &&
        !isVisualProxy &&
        !faceDown &&
        !isRevealing &&
        presentation.face === 'front' && (
          renderStack?.()
        )}
      {!tabletopStack && !isVisualProxy && displayableCardsUnderCount > 0 && (
        <div className="absolute inset-0 z-[-1] pointer-events-none">
          {Array.from({ length: Math.min(displayableCardsUnderCount, 3) }, (_, i) => (
            <motion.div
              key={i}
              initial={false}
              animate={{
                y: (i + 1) * 4,
                opacity: 1 - i * 0.25,
                scale: 1 - i * 0.01,
              }}
              className="absolute inset-0 rounded-md border border-white/10 bg-slate-800/80 shadow-lg sm:rounded-lg"
              style={{ imageRendering: 'auto' }}
            />
          ))}
        </div>
      )}
      <motion.div
        initial={{ rotateY: faceDown ? 180 : 0 }}
        animate={{ rotateY: faceDown ? 180 : 0 }}
        transition={
          reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 20 }
        }
        className="h-full w-full"
        style={{
          transformStyle: 'preserve-3d',
          willChange: isRevealing ? 'transform' : undefined,
        }}
        onAnimationComplete={settlePresentation}
        data-card-flipping={isRevealing ? 'true' : 'false'}
      >
        <motion.div
          className="h-full w-full"
          data-card-click-surface={isVisualProxy ? undefined : 'true'}
          style={{ transformStyle: 'preserve-3d' }}
          whileHover={
            !isVisualProxy && !isRested && !faceDown
              ? inHand
                ? { y: -2, scale: 1.015 }
                : { y: -5, scale: 1.05 }
              : {}
          }
          whileTap={!isVisualProxy && !isRested && !faceDown ? { scale: 0.95 } : {}}
          {...(isVisualProxy ? {} : interactionProps)}
          onContextMenu={isVisualProxy ? undefined : onContextMenu}
        >
          {presentation.face === 'front' && renderFront(tabletopStack && (faceDown || isRevealing) ? 0 : displayableCardsUnderCount)}
          {shouldRenderBack && renderBack(backSleeveUrl)}
        </motion.div>
      </motion.div>
    </motion.div>
  );
});
