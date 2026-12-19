// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardLineView } from "./field/CardLineView";
import { HandCardSlotView } from "./hand/HandCardSlotView";

describe("view-only local card slots", () => {
  it("uses the host slot order and renders the host-approved drop hint", () => {
    render(
      <CardLineView
        testId="player-front-line"
        label="Front Line"
        className="line"
        slotClassName="slot"
        hintClassName="hint"
        dropState="over"
        occupied={[
          { key: "first", view: "First" },
          { key: "second", view: "Second" },
        ]}
        empty={[{ key: "empty", view: "Empty" }]}
      />,
    );
    const line = within(screen.getByTestId("player-front-line"));
    expect(line.getByTestId("player-front-line-drop-hint")).toHaveTextContent(
      "Release to Front Line",
    );
    const slots = line.getAllByTestId("card-line-slot");
    expect(
      slots.map((slot) => [
        slot.getAttribute("data-slot-state"),
        slot.textContent,
      ]),
    ).toEqual([
      ["occupied", "First"],
      ["occupied", "Second"],
      ["empty", "Empty"],
    ]);
  });

  it("keeps viewer-provided markers and callbacks without inspecting the card", () => {
    const onHover = vi.fn();
    const onFocus = vi.fn();
    render(
      <HandCardSlotView
        cardId="test-card"
        index={1}
        handCount={3}
        card={<button>Inspect</button>}
        layout="spread"
        focused
        reducedMotion
        playable
        drawnThisTurn
        onHover={onHover}
        onFocus={onFocus}
        compactViewport
        mobileCardHeight="90px"
      />,
    );
    const slot = screen.getByTestId("hand-entry-test-card");
    expect(slot).toHaveStyle({ marginLeft: "6px", zIndex: "100" });
    expect(slot).not.toHaveClass("transition-transform");
    expect(screen.getByTestId("hand-focus-visual-test-card")).not.toHaveClass("transition-transform");
    expect(screen.getByRole("img", { name: "Playable" })).toBeInTheDocument();
    expect(screen.getByLabelText("Drawn this turn")).toBeInTheDocument();
    fireEvent.mouseEnter(slot);
    fireEvent.mouseLeave(slot);
    fireEvent.focus(screen.getByRole("button", { name: "Inspect" }));
    expect(onHover.mock.calls).toEqual([[true], [false]]);
    expect(onFocus).toHaveBeenCalledOnce();
  });
});
