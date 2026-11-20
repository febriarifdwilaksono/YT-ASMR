// Runs once when the Next.js server boots: starts the render worker and the analytics scheduler.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
