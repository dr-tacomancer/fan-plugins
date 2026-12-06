/** Tests for the wording every view shows while the research index loads. */
import { describe, expect, it } from "vitest";
import { LOADING_MESSAGE } from "../src/index";

describe("LOADING_MESSAGE", () => {
  it("says research notes are loading", () => {
    expect(LOADING_MESSAGE).toBe("Loading research notes…");
  });
});
