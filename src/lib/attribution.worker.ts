// Runs the slow attribution views off the page's thread, so the page never freezes on them.
import { mfwCurve } from "./attribution";

export const jobs = { curve: mfwCurve };

self.onmessage = (e: MessageEvent<{ id: number; job: keyof typeof jobs; args: unknown[] }>) => {
  const { id, job, args } = e.data;
  postMessage({ id, result: (jobs[job] as (...a: unknown[]) => unknown)(...args) });
};
