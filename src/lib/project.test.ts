import { describe, expect, it } from "vite-plus/test";
import { chartsWait } from "./project.svelte";

const ticked = (n: number, on = true) => Array.from({ length: n }, () => ({ on }));

describe("chartsWait", () => {
  it("waits on a large project and not a small one", () => {
    expect(chartsWait(ticked(100))).toBe(true);
    expect(chartsWait(ticked(99))).toBe(false);
  });

  it("counts only ticked texts", () => {
    expect(chartsWait([...ticked(99), ...ticked(50, false)])).toBe(false);
  });
});
