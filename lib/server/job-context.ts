import { AsyncLocalStorage } from "async_hooks";
import type { ChildProcess } from "child_process";

/**
 * Per-job context for the worker: which job the current async call chain belongs to, its ffmpeg child processes,
 * and whether the user pressed Stop. Kept on globalThis because Next.js may load this module once per route bundle,
 * while the Stop route and the worker must see the same registry.
 */
export interface JobCtx { jobId: string; stop: boolean; children: Set<ChildProcess> }
const g = globalThis as unknown as { __jobAls?: AsyncLocalStorage<JobCtx>; __jobCtx?: Map<string, JobCtx> };
export const jobAls = (g.__jobAls ||= new AsyncLocalStorage<JobCtx>());
const registry = (g.__jobCtx ||= new Map());

export class StopError extends Error {
  constructor() { super("Stopped by you. Everything finished so far is kept: press Resume to continue from here."); }
}

/** Run fn as job `jobId`: child processes started inside are tracked and Stop can interrupt it. */
export async function runAsJob<T>(jobId: string, fn: () => Promise<T>) {
  const ctx: JobCtx = { jobId, stop: false, children: new Set() };
  registry.set(jobId, ctx);
  try { return await jobAls.run(ctx, fn); } finally { if (registry.get(jobId) === ctx) registry.delete(jobId); }
}

/** Throw StopError when the current job was asked to stop. Call only from the main async flow (never inside event handlers). */
export function checkStop() { if (jobAls.getStore()?.stop) throw new StopError(); }

/** True when Stop was pressed for the job of the current async chain (works with any database). */
export function stopRequestedHere() { return !!jobAls.getStore()?.stop; }

/** Is this job being executed by a worker in this process right now? */
export function isRunningHere(jobId: string) { return registry.has(jobId); }

/** Remember a child process (ffmpeg) of the current job so Stop can end it. */
export function trackChild(p: ChildProcess) {
  const ctx = jobAls.getStore();
  if (!ctx) return;
  ctx.children.add(p);
  p.on("close", () => ctx.children.delete(p));
  if (ctx.stop) p.kill();
}

/** Ask a running job to stop: ends its ffmpeg processes now; the worker throws StopError at its next check. False = not running here. */
export function requestStop(jobId: string) {
  const ctx = registry.get(jobId);
  if (!ctx) return false;
  ctx.stop = true;
  for (const p of ctx.children) p.kill();
  return true;
}
