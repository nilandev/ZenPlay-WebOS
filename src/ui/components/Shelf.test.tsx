import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useFocusStore } from "../focus/focus-store.js";
import { Shelf, shelfScrollTarget } from "./Shelf.js";

const items = ["a", "b", "c", "d"];

describe("Shelf", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => {};
    useFocusStore.getState().setGraph(
      "test",
      items.map((id, i) => ({ id, neighbors: { left: items[i - 1], right: items[i + 1] } })),
      "a",
    );
  });

  afterEach(() => {
    useFocusStore.getState().clearGraph("test");
  });

  it("does not re-render its items when focus moves between them", () => {
    let renderCount = 0;
    render(
      <Shelf
        title="Row"
        items={items}
        getId={(id) => id}
        renderItem={(id) => {
          renderCount++;
          return <div data-focus-id={id}>{id}</div>;
        }}
      />,
    );
    const afterMount = renderCount;

    act(() => useFocusStore.getState().move("right"));
    act(() => useFocusStore.getState().move("right"));

    expect(useFocusStore.getState().focusedId).toBe("c");
    expect(renderCount).toBe(afterMount);
  });
});

describe("shelfScrollTarget", () => {
  // A 1000px-wide track with 50px insets; 200px cards, 20px apart, starting at the left inset.
  const base = { clientWidth: 1000, paddingLeft: 50, paddingRight: 50, cardWidth: 200 };
  const cardLeft = (index: number) => 50 + index * 220;

  it("stays put when the focused card is already fully in view — e.g. arriving on the 4th card from the row above", () => {
    expect(shelfScrollTarget({ ...base, scrollLeft: 0, cardLeft: cardLeft(0) + 0 })).toBeNull();
    expect(shelfScrollTarget({ ...base, scrollLeft: 0, cardLeft: cardLeft(3) })).toBeNull();
  });

  it("scrolls just far enough to bring a card past the right edge into view", () => {
    // 5th card (index 4) ends at 50 + 4*220 + 200 = 1130 (+10 growth): past the 950 view edge.
    expect(shelfScrollTarget({ ...base, scrollLeft: 0, cardLeft: cardLeft(4) })).toBe(1140 + 50 - 1000);
  });

  it("scrolls back just far enough for a card off the left edge, and to the very start for the first card", () => {
    expect(shelfScrollTarget({ ...base, scrollLeft: 500, cardLeft: cardLeft(1) })).toBe(cardLeft(1) - 10 - 50);
    expect(shelfScrollTarget({ ...base, scrollLeft: 500, cardLeft: cardLeft(0) })).toBe(0);
  });
});
