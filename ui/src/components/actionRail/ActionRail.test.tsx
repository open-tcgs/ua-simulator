/**
 * @vitest-environment jsdom
 */
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionRail } from "./ActionRail";

describe("ActionRail", () => {
  it("expands a long choice without dispatching it", () => {
    const label =
      "Look at the top two cards of your deck and choose which ones to return.";
    const onAction = vi.fn();
    const scrollHeight = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get");
    scrollHeight.mockImplementation(function (this: HTMLElement) {
      return this.textContent === label ? 96 : 16;
    });

    try {
      render(
        <>
          <style>{".leading-snug { line-height: 16px; }"}</style>
          <ActionRail
            title="Choose an option"
            instruction="Choose one."
            actions={[
              {
                id: "look",
                intent: "look",
                label,
                tone: "primary",
                enabled: true,
              },
            ]}
            onAction={onAction}
          />
        </>,
      );

      const action = screen.getByRole("button", { name: label });
      const showMore = screen.getByRole("button", { name: "Show more" });
      expect(showMore).toHaveAttribute("aria-expanded", "false");
      expect(showMore.parentElement).toBe(action.parentElement);
      expect(showMore).not.toHaveTextContent("Show more");
      expect(action).not.toContainElement(showMore);
      fireEvent.click(showMore);
      const showLess = screen.getByRole("button", { name: "Show less" });
      expect(showLess).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(showLess);
      expect(showMore).toHaveAttribute("aria-expanded", "false");
      expect(onAction).not.toHaveBeenCalled();
      fireEvent.click(action);
      expect(onAction).toHaveBeenCalledWith("look", undefined);
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it("uses a valid default when a scalar dropdown replaces a non-scalar prompt", () => {
    const onAction = vi.fn();
    const actions = [
      {
        id: "declare",
        intent: "declare",
        label: "Declare",
        tone: "primary" as const,
        enabled: true,
      },
    ];
    const mounted = render(
      <ActionRail
        title="Optional"
        instruction="Use this ability?"
        actions={actions}
        onAction={onAction}
      />,
    );

    mounted.rerender(
      <ActionRail
        title="Declare Energy"
        instruction="Choose an amount."
        scalarOptions={[1, 2, 3, 4, 5, 6]}
        actions={actions}
        onAction={onAction}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Declare" }));
    expect(onAction).toHaveBeenLastCalledWith("declare", { scalarValue: 1 });

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Declare" }));
    expect(onAction).toHaveBeenLastCalledWith("declare", { scalarValue: 4 });

    mounted.rerender(
      <ActionRail
        title="Next declaration"
        instruction="Choose an amount."
        scalarOptions={[6, 7, 8]}
        actions={actions}
        onAction={onAction}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Declare" }));
    expect(onAction).toHaveBeenLastCalledWith("declare", { scalarValue: 6 });
  });

  it("renders its content, disables unavailable actions, and dispatches enabled actions", () => {
    const onConfirm = vi.fn();
    render(
      <ActionRail
        title="Sideline a card"
        instruction="Choose a card from your hand."
        selection="Selected: Hakari Hanazono"
        actions={[
          {
            id: "confirm",
            intent: "confirm",
            label: "Confirm",
            tone: "primary",
            enabled: true,
          },
          {
            id: "skip",
            intent: "skip",
            label: "Skip",
            tone: "primary",
            enabled: false,
          },
        ]}
        onAction={(intent) => intent === "confirm" && onConfirm()}
      />,
    );

    expect(
      screen.getByRole("region", { name: "Sideline a card" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Choose a card from your hand."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("action-rail-selection")).toHaveTextContent(
      "Selected: Hakari Hanazono",
    );
    expect(screen.getByRole("button", { name: "Skip" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renders a compact binary choice without adding a confirmation action", () => {
    const onMoveToFront = vi.fn();
    const onStayInEnergy = vi.fn();
    render(
      <ActionRail
        title="Raided character"
        instruction="Choose where this Raided character stays."
        actions={[
          {
            id: "move-to-front",
            intent: "front",
            label: "Move to Front",
            tone: "primary",
            enabled: true,
          },
          {
            id: "stay-in-energy",
            intent: "energy",
            label: "Stay in Energy",
            tone: "primary",
            enabled: true,
          },
        ]}
        onAction={(intent) =>
          intent === "front" ? onMoveToFront() : onStayInEnergy()
        }
      />,
    );

    const rail = screen.getByTestId("action-rail");
    expect(rail.querySelector(".flex-wrap")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Confirm" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Move to Front" }));
    fireEvent.click(screen.getByRole("button", { name: "Stay in Energy" }));

    expect(onMoveToFront).toHaveBeenCalledTimes(1);
    expect(onStayInEnergy).toHaveBeenCalledTimes(1);
  });

  it("uses a single compact row for a hand-adjacent prompt", () => {
    render(
      <ActionRail
        density="compact"
        title="Rimuru"
        instruction="Select one card from your hand."
        actions={[
          {
            id: "skip",
            intent: "skip",
            label: "Skip",
            tone: "primary",
            enabled: true,
          },
        ]}
        onAction={vi.fn()}
      />,
    );

    expect(screen.getByTestId("action-rail")).toHaveAttribute(
      "data-density",
      "compact",
    );
    expect(screen.getByTestId("action-rail-content")).toHaveClass("flex-row");
    expect(screen.getByTestId("action-rail-actions")).not.toHaveClass("mt-2");
  });

  it("renders a scalar select dropdown when scalarOptions are provided and passes scalarValue context", () => {
    const onAction = vi.fn();
    render(
      <ActionRail
        title="Declare Energy"
        instruction="Choose a required energy amount."
        scalarOptions={[0, 1, 2, 3, 4, 5, 6, 7, 8]}
        actions={[
          {
            id: "declare",
            intent: "declare",
            label: "Declare",
            tone: "primary",
            enabled: true,
          },
        ]}
        onAction={onAction}
      />,
    );

    const select = screen.getByTestId("action-rail-scalar-select");
    expect(select).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(9);

    fireEvent.change(select, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Declare" }));

    expect(onAction).toHaveBeenCalledWith("declare", { scalarValue: 4 });
  });

  it("does not carry a numeric default or a prior label into an unselected affinity prompt", () => {
    const onAction = vi.fn();
    const action = {
      id: "declare",
      intent: "declare",
      label: "Declare",
      tone: "primary",
      enabled: true,
    } as const;
    const rail = (affinityLabels?: string[]) => (
      <ActionRail
        title="Declare"
        instruction="Choose a value."
        affinityLabels={affinityLabels}
        scalarOptions={[0, 1]}
        actions={[action]}
        onAction={onAction}
      />
    );
    const { rerender } = render(rail());
    expect(screen.getByRole("button", { name: "Declare" })).toBeEnabled();
    rerender(rail(["First school", "Second school"]));
    expect(screen.getByRole("button", { name: "Declare" })).toBeDisabled();
    fireEvent.change(
      screen.getByRole("combobox", { name: "School affinity" }),
      { target: { value: "1" } },
    );
    rerender(rail(["First school", "Second school"]));
    expect(screen.getByRole("button", { name: "Declare" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Declare" }));
    expect(onAction).toHaveBeenCalledWith("declare", { scalarValue: 1 });
    rerender(rail(["Third school", "Fourth school"]));
    expect(screen.getByRole("button", { name: "Declare" })).toBeDisabled();
  });
});
