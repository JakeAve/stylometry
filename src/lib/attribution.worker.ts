// Runs the slow attribution views off the page's thread, so the page never freezes on them.
import { mfwCurve } from "./attribution";
import { bootstrapTree } from "./tree";

export const jobs = { curve: mfwCurve, tree: bootstrapTree };

self.onmessage = (e: MessageEvent<{ id: number; job: keyof typeof jobs; args: unknown[] }>) => {
  const { id, job, args } = e.data;
  postMessage({ id, result: (jobs[job] as (...a: unknown[]) => unknown)(...args) });
};
