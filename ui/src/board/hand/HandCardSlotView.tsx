import type { CSSProperties, ReactNode, Ref } from "react";
import { motion } from "motion/react";
import { CARD_WIDTH_TO_HEIGHT_RATIO } from "./handLayout";

export const HAND_SPREAD_GAP_PX = 6;

export interface HandCardSlotViewProps {
  /** This ID is the viewer's own hand identity, not private opponent state. */
  cardId: string;
  index: number;
  handCount: number;
  card: ReactNode;
  layout: "spread" | "fan";
  focused?: boolean;
  hovered?: boolean;
  scrubbed?: boolean;
  playable?: boolean;
  drawnThisTurn?: boolean;
  drawPending?: boolean;
  reflowSuppressed?: boolean;
  reducedMotion?: boolean;
  compactViewport?: boolean;
  mobileCardHeight?: string;
  actionSignature?: string;
  ref?: Ref<HTMLDivElement>;
  onHover?: (hovered: boolean) => void;
  onFocus?: () => void;
}

export function HandCardSlotView({
  cardId,
  index,
  handCount,
  card,
  layout,
  focused = false,
  hovered = false,
  scrubbed = false,
  playable = false,
  drawnThisTurn = false,
  drawPending = false,
  reflowSuppressed = false,
  reducedMotion = false,
  compactViewport = false,
  mobileCardHeight,
  actionSignature,
  ref,
  onHover,
  onFocus,
}: HandCardSlotViewProps) {
  const spread = layout === "spread";
  const distanceFromCenter = index - (handCount - 1) / 2;
  const angle = Math.max(-18, Math.min(18, distanceFromCenter * 4));
  const lift = spread ? 0 : scrubbed ? -16 : hovered ? -10 : focused ? -8 : 0;
  const scale = spread
    ? 1
    : scrubbed
      ? 1.08
      : hovered
        ? 1.04
        : focused
          ? 1.025
          : 1;
  const rotation = spread || focused ? 0 : angle;

  return (
    <motion.div
      ref={ref}
      data-testid={"hand-entry-" + cardId}
      data-represented-card-ids={cardId}
      data-count="1"
      data-duplicate-depth="0"
      data-playable={playable ? "true" : "false"}
      data-action-signature={actionSignature}
      data-layout={layout}
      data-hand-card-id={cardId}
      data-focused={focused ? "true" : "false"}
      className={`relative flex-none origin-bottom [transform:var(--hand-card-transform)] [--card-height:calc(var(--hand-shelf-height)-1rem)] [--card-width:calc(var(--card-height)*var(--hand-card-width-ratio))]${
        reflowSuppressed || reducedMotion ? "" : " transition-transform duration-200 ease-out"
      }`}
      style={
        {
          "--hand-card-width-ratio": CARD_WIDTH_TO_HEIGHT_RATIO,
          "--card-height": compactViewport
            ? mobileCardHeight
            : "calc(var(--hand-shelf-height) - 1rem)",
          "--card-width":
            "calc(var(--card-height) * var(--hand-card-width-ratio))",
          "--mobile-hand-card-height": mobileCardHeight,
          marginLeft:
            index === 0
              ? undefined
              : spread
                ? HAND_SPREAD_GAP_PX + "px"
                : "calc(var(--card-width) * -0.34)",
          "--hand-card-transform": `translateY(${lift}px) rotate(${rotation}deg) scale(${scale})`,
          "--draw-pending-opacity": drawPending ? "0" : "1",
          opacity: "var(--draw-pending-opacity)",
          zIndex: focused ? 100 : index,
        } as CSSProperties
      }
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
      onFocus={onFocus}
      exit={{
        opacity: 0,
        y: reducedMotion ? 0 : 72,
        scale: reducedMotion ? 1 : 0.9,
      }}
      transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeIn" }}
    >
      <div
        data-testid={"hand-focus-visual-" + cardId}
        className={`relative origin-bottom ${reducedMotion ? "" : "transition-transform duration-200 ease-out"} ${
          spread && focused
            ? "-translate-y-7 scale-[1.04] rounded-md ring-2 ring-cyan-300 ring-offset-2 ring-offset-slate-950 drop-shadow-[0_0_12px_rgba(103,232,249,0.95)]"
            : ""
        }`}
      >
        {card}
      </div>
      {playable && (
        <motion.span
          data-testid={"hand-playable-marker-" + cardId}
          role="img"
          aria-label="Playable"
          className="pointer-events-none absolute left-1 top-1 z-[60] h-3 w-3 rounded-full border-2 border-white bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]"
          initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reducedMotion ? 0 : 0.18 }}
        />
      )}
      {drawnThisTurn && (
        <span
          data-testid={"hand-drawn-marker-" + cardId}
          aria-label="Drawn this turn"
          className="pointer-events-none absolute bottom-1 left-1 z-[60] rounded-full border border-white/30 bg-cyan-400 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wide text-slate-950 shadow-[0_0_12px_rgba(34,211,238,0.8)]"
        >
          Drawn
        </span>
      )}
    </motion.div>
  );
}
