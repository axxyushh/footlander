// npm run dev: the site and its background worker together. Ctrl+C stops both.
//   npm run dev -- --no-worker   the site only
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const withWorker = !args.includes("--no-worker");
const bin = (name) => new URL(`../node_modules/.bin/${name}${process.platform === "win32" ? ".cmd" : ""}`, import.meta.url).pathname;
let closing = false;
let worker = null;
let restarts = 0;

const site = spawn(bin("next"), ["dev", ...args.filter((a) => a !== "--no-worker")], { stdio: "inherit" });

function startWorker() {
  if (closing) return;
  const started = Date.now();
  worker = spawn(bin("tsx"), ["src/worker/index.ts"], { stdio: ["ignore", "pipe", "pipe"] });
  const show = (line) => {
    let text = line;
    try {
      const entry = JSON.parse(line);
      // 40 and up are warnings and errors. Routine lines would bury the site's own output.
      if (entry.level < 40 && !/^(worker|photos)/.test(entry.msg ?? "")) return;
      text = [entry.msg, entry.born ? `(${entry.born}: ${entry.photos})` : "", entry.error ?? entry.err?.message ?? ""].filter(Boolean).join(" ");
    } catch {
      if (/ExperimentalWarning|trace-warnings/.test(line) || !line.trim()) return;
    }
    console.log(`[worker] ${text}`);
  };
  for (const stream of [worker.stdout, worker.stderr]) createInterface({ input: stream }).on("line", show);
  worker.on("exit", (code) => {
    if (closing) return;
    restarts = Date.now() - started > 60_000 ? 0 : restarts + 1;
    if (restarts > 5) return console.log("[worker] keeps stopping, so it was left off. The site still works. Run npm run worker to see why.");
    console.log(`[worker] stopped (${code}), starting it again`);
    setTimeout(startWorker, 2_000 * restarts + 1_000);
  });
}
if (withWorker) startWorker();

const stop = (signal) => {
  closing = true;
  worker?.kill(signal);
  site.kill(signal);
};
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
site.on("exit", (code) => {
  closing = true;
  worker?.kill("SIGTERM");
  process.exit(code ?? 0);
});
