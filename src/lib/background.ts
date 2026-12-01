import type { jobs } from "./attribution.worker";

type Jobs = typeof jobs;

// One worker per job, so the jobs run side by side and a quick one never waits behind the curve.
const workers = new Map<string, Worker>();
const replies = new Map<number, (result: unknown) => void>();
let nextId = 0;

function post(job: string, args: unknown[], reply: (result: unknown) => void) {
  let worker = workers.get(job);
  if (!worker) {
    worker = new Worker(new URL("./attribution.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
      replies.get(e.data.id)?.(e.data.result);
      replies.delete(e.data.id);
    };
    workers.set(job, worker);
  }
  const id = nextId++;
  replies.set(id, reply);
  worker.postMessage({ id, job, args });
}

// Runs `job` in the worker, latest call wins: while a run is out, newer calls wait and only the
// last of them is sent when it returns. `done` gets each result with the arguments it was for.
export function background<N extends keyof Jobs>(
  job: N,
  done: (result: ReturnType<Jobs[N]>, args: Parameters<Jobs[N]>) => void,
) {
  let busy = false;
  let queued: Parameters<Jobs[N]> | undefined;
  const send = (args: Parameters<Jobs[N]>) => {
    busy = true;
    post(job, args, (result) => {
      busy = false;
      const next = queued;
      queued = undefined;
      if (next) send(next);
      else done(result as ReturnType<Jobs[N]>, args);
    });
  };
  return (...args: Parameters<Jobs[N]>) => {
    if (busy) queued = args;
    else send(args);
  };
}
