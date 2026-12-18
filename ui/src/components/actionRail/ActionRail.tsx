import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { ActionDescriptor } from "../field/actionDescriptor";
import { OverflowText } from "../ui/OverflowText";

export interface ActionRailContext {
  scalarValue?: number;
}

export interface ActionRailProps<TIntent> {
  title: string;
  instruction: string;
  selection?: string;
  preview?: ReactNode;
  actions: Array<
    Omit<ActionDescriptor<TIntent>, "label"> & { label: ReactNode }
  >;
  onAction: (intent: TIntent, context?: ActionRailContext) => void;
  density?: "standard" | "compact";
  scalarOptions?: number[];
  affinityLabels?: string[];
  scalarLabel?: string;
  selectedScalar?: number;
  onScalarChange?: (value: number) => void;
}

/**
 * Small, state-free action surface that can be placed beside any game zone.
 * Its parent owns both game-state derivation and action dispatch.
 */
export function ActionRail<TIntent>({
  title,
  instruction,
  selection,
  preview,
  actions,
  onAction,
  density = "standard",
  scalarOptions,
  affinityLabels,
  scalarLabel,
  selectedScalar,
  onScalarChange,
}: ActionRailProps<TIntent>) {
  const isCompact = density === "compact";
  const affinityScope = affinityLabels
    ? JSON.stringify([affinityLabels, scalarOptions])
    : null;
  const initialScalar =
    selectedScalar ?? (affinityLabels ? undefined : (scalarOptions?.[0] ?? 0));
  const [internalScalar, setInternalScalar] = useState({
    scope: affinityScope,
    value: initialScalar,
  });

  // A changed affinity prompt starts with no implicit choice. Equivalent labels
  // and options across rerenders are still the same prompt.
  const currentScalar =
    internalScalar.scope === affinityScope
      ? internalScalar
      : { scope: affinityScope, value: initialScalar };
  if (currentScalar !== internalScalar) setInternalScalar(currentScalar);

  const requestedScalar = selectedScalar ?? currentScalar.value;
  const effectiveScalar =
    requestedScalar !== undefined && scalarOptions?.includes(requestedScalar)
      ? requestedScalar
      : affinityLabels
        ? undefined
        : (scalarOptions?.[0] ?? requestedScalar);

  const handleScalarChange = (value: number) => {
    setInternalScalar({ scope: affinityScope, value });
    onScalarChange?.(value);
  };
  return (
    <section
      aria-label={title}
      data-testid="action-rail"
      data-density={density}
      className={`pointer-events-none border border-cyan-300/30 bg-slate-950/95 text-white shadow-[0_-12px_40px_rgba(2,6,23,0.7)] backdrop-blur-xl has-[[data-overflow-expanded=true]]:pointer-events-auto has-[[data-overflow-expanded=true]]:max-h-[40dvh] has-[[data-overflow-expanded=true]]:touch-pan-y has-[[data-overflow-expanded=true]]:overflow-y-auto has-[[data-overflow-expanded=true]]:overscroll-contain ${isCompact ? "rounded-xl p-1.5 sm:p-2" : "rounded-2xl p-2 sm:p-3"}`}
    >
      <div
        data-testid="action-rail-content"
        className={
          isCompact
            ? "flex flex-row flex-wrap items-center justify-center gap-1.5 sm:gap-2"
            : ""
        }
      >
        <div className={isCompact ? "min-w-0 flex-[1_1_10rem]" : ""}>
          <p className="text-center text-[10px] font-black uppercase tracking-[0.12em] text-cyan-200">
            {title}
          </p>
          {instruction && (
            <OverflowText
              key={instruction}
              lines={2}
              className={`${isCompact ? "text-[11px]" : "mt-1 text-xs"} text-center text-white/80`}
            >
              {instruction}
            </OverflowText>
          )}
          {selection && (
            <p
              data-testid="action-rail-selection"
              className={`${isCompact ? "text-[11px]" : "mt-1 text-xs"} truncate text-center font-semibold text-white`}
            >
              {selection}
            </p>
          )}
        </div>
        {preview && <div className="w-full">{preview}</div>}
        <div
          data-testid="action-rail-actions"
          className={`${isCompact ? "gap-1.5" : "mt-2 gap-2"} flex flex-wrap items-center justify-center`}
        >
          {scalarOptions && scalarOptions.length > 0 && (
            <div
              className={
                affinityLabels
                  ? "relative inline-flex min-w-0 max-w-full"
                  : "relative inline-flex shrink-0"
              }
            >
              <select
                data-testid="action-rail-scalar-select"
                aria-label={
                  affinityLabels
                    ? "School affinity"
                    : (scalarLabel ?? "Energy amount")
                }
                value={effectiveScalar ?? ""}
                onChange={(e) => handleScalarChange(Number(e.target.value))}
                className={`pointer-events-auto min-w-0 max-w-full appearance-none rounded-lg border border-cyan-400/40 bg-slate-900 font-bold text-cyan-200 shadow-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400 ${
                  isCompact
                    ? "min-h-8 py-1 pl-2 pr-7 " +
                      (affinityLabels ? "text-[10px] md:text-xs" : "text-xs")
                    : "min-h-10 py-1.5 pl-3 pr-8 text-xs sm:text-sm"
                }`}
              >
                {affinityLabels && (
                  <option value="" disabled>
                    Select a school
                  </option>
                )}
                {scalarOptions.map((value, index) => (
                  <option
                    key={value}
                    value={value}
                    className="bg-slate-900 text-white"
                  >
                    {affinityLabels?.[index] ??
                      `${scalarLabel ?? "Energy"}: ${value}`}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cyan-200"
              />
            </div>
          )}
          {actions.map((action) => (
            <OverflowText
              key={action.id}
              lines={2}
              inlineToggle
              className="flex min-w-0 max-w-full rounded-lg border border-white/25 bg-white/15 text-center"
              renderPreview={(label) => (
                <button
                  type="button"
                  disabled={
                    !action.enabled ||
                    (!!affinityLabels && effectiveScalar === undefined)
                  }
                  title={action.explanation}
                  onClick={() =>
                    onAction(
                      action.intent,
                      scalarOptions?.length
                        ? { scalarValue: effectiveScalar }
                        : undefined,
                    )
                  }
                  className={`pointer-events-auto min-w-0 flex-1 rounded-lg font-black uppercase tracking-wide text-white transition-colors hover:bg-white/10 active:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50 ${isCompact ? "min-h-8 px-2 py-1 text-[9px]" : "min-h-10 px-2 py-2 text-[10px] sm:px-4 sm:text-xs sm:tracking-wider"}`}
                >
                  {label}
                </button>
              )}
            >
              {action.label}
            </OverflowText>
          ))}
        </div>
      </div>
    </section>
  );
}
