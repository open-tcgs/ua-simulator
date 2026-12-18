import type { ReactNode, Ref } from "react";
import { AnimatePresence, motion } from "motion/react";

type LineSlot = { key: string; view: ReactNode };
type DropState = "available" | "over";

export interface CardLineViewProps {
  testId: string;
  label: string;
  ref?: Ref<HTMLDivElement>;
  className: string;
  slotClassName: string;
  hintClassName: string;
  dropState?: DropState;
  occupied: LineSlot[];
  empty: LineSlot[];
}

/** Displays only existing host slots. It cannot inspect cards or decide drop legality. */
export function CardLineView({
  testId,
  label,
  ref,
  className,
  slotClassName,
  hintClassName,
  dropState,
  occupied,
  empty,
}: CardLineViewProps) {
  return (
    <div
      ref={ref}
      data-testid={testId}
      data-drop-target-state={dropState}
      className={className}
    >
      {dropState && (
        <div
          data-testid={testId + "-drop-hint"}
          className={hintClassName}
          aria-hidden="true"
        >
          {dropState === "over" ? "Release to" : "Drop to"} {label}
        </div>
      )}
      <AnimatePresence mode="popLayout">
        {occupied.map(({ key, view }) => (
          <motion.div
            key={key}
            data-testid="card-line-slot"
            data-slot-state="occupied"
            className={slotClassName}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {view}
          </motion.div>
        ))}
      </AnimatePresence>
      {empty.map(({ key, view }) => (
        <div
          key={key}
          data-testid="card-line-slot"
          data-slot-state="empty"
          className={slotClassName}
        >
          {view}
        </div>
      ))}
    </div>
  );
}
