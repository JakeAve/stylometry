import { describe, expect, it } from "vite-plus/test";
import { chartsWait } from "./project.svelte";

const s = (chars: number, on = true) => ({ on, text: "x".repeat(chars) });

describe("chartsWait", () => {
  it("waits on a large project and not a small one", () => {
    expect(chartsWait([s(60_000), s(60_000)])).toBe(true);
    expect(chartsWait([s(30_000), s(30_000)])).toBe(false);
  });

  it("counts only ticked texts", () => {
    expect(chartsWait([s(60_000), s(60_000, false)])).toBe(false);
  });
});
