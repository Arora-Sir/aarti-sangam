import { describe, expect, it } from "vitest";
import { mergeOrder } from "./order";

const all = ["a", "b", "c", "d"];

describe("mergeOrder", () => {
  it("starts in the default order with everything selected", () => {
    expect(mergeOrder([], all, all)).toEqual(all);
  });

  it("keeps an unselected aarti in its slot", () => {
    expect(mergeOrder(all, ["a", "c", "d"], all)).toEqual(["a", "b", "c", "d"]);
  });

  it("puts a re-ticked aarti back where it was", () => {
    const afterUntick = mergeOrder(all, ["a", "c", "d"], all);
    expect(mergeOrder(afterUntick, ["a", "b", "c", "d"], all)).toEqual(["a", "b", "c", "d"]);
  });

  it("follows a new selected order without moving unselected slots", () => {
    expect(mergeOrder(["a", "b", "c", "d"], ["d", "c", "a"], all)).toEqual(["d", "b", "c", "a"]);
  });

  it("drops unknown slugs and appends new ones", () => {
    expect(mergeOrder(["x", "b"], ["b"], all)).toEqual(["b", "a", "c", "d"]);
  });
});
