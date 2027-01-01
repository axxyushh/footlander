import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "./db";
import { COMPETITIONS } from "./providers/competitions";

/**
 * First-run setup for local development: creates the tables and loads open data into an
 * empty database, from a button instead of the terminal. Does not exist outside `next dev`.
 */
export const setupAllowed = () => process.env.NODE_ENV === "development" && process.env.APP_ENV !== "production";

interface Step { label: string; args: string[]; /** True when there is nothing left for it to do. */ done?: () => Promise<boolean> }
const ran = async (providerKey: string, job?: string) => (await db.syncRun.count({ where: { providerKey, job, status: "SUCCEEDED" } })) > 0;
/** When the last complete run started, or 0. */
const lastRun = async (providerKey: string, job?: string) => (await db.syncRun.findFirst({ where: { providerKey, job, status: "SUCCEEDED" }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }))?.startedAt.getTime() ?? 0;
/** Runs before this read fewer articles than the code does now. */
const CAREER_RULES = Date.parse("2027-01-01T17:00:00Z");
const LEAGUES = COMPETITIONS.flatMap((c) => (c.ids.thesportsdb ? [c.slug] : []));
/** Every club playing this season. Former clubs may have no badge anywhere. */
export const everyClubHasBadge = async (): Promise<boolean> => {
  const latest = await db.season.findFirst({ where: { competition: { slug: { in: LEAGUES } } }, orderBy: { startYear: "desc" }, select: { startYear: true } });
  if (!latest) return false;
  const playing = { some: { season: { startYear: latest.startYear }, competition: { slug: { in: LEAGUES } }, isReplay: false } };
  return (await db.team.count({ where: { kind: "CLUB", badgeUrl: null, OR: [{ homeFixtures: playing }, { awayFixtures: playing }] } })) === 0;
};
const TABLES: Step = { label: "Prepare the database", args: ["run", "db:migrate"] };
const MATCHES: Step = { label: "Download and import matches, players and goals", args: ["run", "ingest", "--", "11footy", "fjelstul", "openfootball"] };
const FANTASY: Step = { label: "Set up fantasy leagues and past seasons", args: ["run", "fantasy:setup"], done: async () => (await db.playerFantasySeason.count()) > 0 };
const BADGES: Step = { label: "Add club badges", args: ["run", "ingest", "--", "thesportsdb"], done: everyClubHasBadge };
const PHOTOS: Step = { label: "Add player photos", args: ["run", "ingest", "--", "wikimedia"], done: async () => (await lastRun("wikimedia")) > (await lastRun("wikipedia", "careers")) };
const CLUBS: Step = { label: "Add club histories and titles", args: ["run", "ingest", "--", "wikipedia"], done: async () => (await ran("wikipedia", "clubs")) && (await db.clubProfile.count({ where: { fetchedAt: { lt: new Date(Date.now() - 60 * 86_400_000) } } })) === 0 };
const CAREERS: Step = { label: "Add players' whole careers", args: ["run", "ingest", "--", "careers"], done: async () => (await lastRun("wikipedia", "careers")) > Math.max(CAREER_RULES, Date.now() - 30 * 86_400_000) };
const EXTRAS = [FANTASY, BADGES, CLUBS, CAREERS, PHOTOS];

interface Job { steps: Step[]; step: number; startedAt: number; state: "running" | "done" | "failed"; output: string }
const store = globalThis as unknown as { __footlanderSetup?: Job };
// Left behind when an import is cut short, so the next start offers to finish it.
const marker = () => path.join(/* turbopackIgnore: true */ process.cwd(), ".data", "setup-unfinished");

export interface SetupStatus {
  needed: boolean;
  /** The data is there and only the table layout is behind the code. */
  update: boolean;
  database: "ok" | "unreachable";
  state: "idle" | Job["state"];
  steps: string[];
  step: number;
  seconds: number;
  counts: { players: number; matches: number; goals: number };
  error?: string;
}

/** Migrations in the code that this database has not had yet, such as after pulling a new version. */
async function pendingMigrations(): Promise<number> {
  const names = readdirSync(path.join(/* turbopackIgnore: true */ process.cwd(), "prisma", "migrations"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const applied = await db.$queryRaw<{ migration_name: string }[]>`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL`.catch(() => []);
  const have = new Set(applied.map((a) => a.migration_name));
  return names.filter((n) => !have.has(n)).length;
}

async function counts(): Promise<SetupStatus["counts"] | null> {
  const [row] = await db.$queryRaw<{ ready: boolean }[]>`SELECT to_regclass('public."Goal"') IS NOT NULL AS ready`;
  if (!row?.ready) return null;
  const [players, matches, goals] = await Promise.all([db.player.count(), db.fixture.count(), db.goal.count()]);
  return { players, matches, goals };
}

export async function setupStatus(): Promise<SetupStatus> {
  const job = store.__footlanderSetup;
  let found: SetupStatus["counts"] | null = null;
  let database: SetupStatus["database"] = "ok";
  let pending = 0;
  try {
    found = await counts();
    pending = await pendingMigrations();
  } catch {
    database = "unreachable";
  }
  const unfinished = existsSync(marker());
  const empty = !found || found.players === 0 || unfinished;
  const needsWork = database === "unreachable" || empty || pending > 0;
  return {
    needed: needsWork,
    update: !empty && pending > 0,
    database,
    state: job?.state ?? "idle",
    steps: (job?.state === "running" ? job.steps : empty ? [TABLES, MATCHES, ...EXTRAS] : [TABLES, ...EXTRAS]).map((s) => s.label),
    step: needsWork && job?.state !== "running" && job?.state !== "failed" ? 0 : (job?.step ?? 0),
    seconds: job ? Math.round((Date.now() - job.startedAt) / 1000) : 0,
    counts: found ?? { players: 0, matches: 0, goals: 0 },
    error: job?.state === "failed" ? job.output.replace(/(:\/\/[^:/@\s]+):[^@\s]+@/g, "$1:***@").slice(-1200) : undefined,
  };
}

async function run(job: Job): Promise<void> {
  const step = job.steps[job.step];
  // The site is usable as soon as the matches are in. Badges, fantasy and photos finish behind it.
  if (!step || EXTRAS.includes(step)) rmSync(marker(), { force: true });
  if (!step) {
    job.state = "done";
    return;
  }
  if (await step.done?.().catch(() => false)) {
    job.step += 1;
    return run(job);
  }
  const child = spawn("npm", step.args, { cwd: process.cwd(), env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  const keep = (chunk: Buffer) => (job.output = (job.output + chunk.toString()).slice(-4000));
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("error", (err) => {
    job.output += err.message;
    job.state = "failed";
  });
  child.on("close", (code) => {
    if (job.state !== "running") return;
    // An extra that stops early, such as a source asking us to slow down, must not hold up the rest. The next run picks it up.
    if (code !== 0 && !EXTRAS.includes(step)) job.state = "failed";
    else {
      job.step += 1;
      void run(job);
    }
  });
}

/** Starts whatever is missing. Every step is safe to repeat. */
export async function startSetup(): Promise<void> {
  if (store.__footlanderSetup?.state === "running") return;
  const { needed, update } = await setupStatus();
  if (needed && !update) {
    mkdirSync(path.dirname(marker()), { recursive: true });
    writeFileSync(marker(), "");
  }
  void run((store.__footlanderSetup = { steps: [...(needed ? [TABLES] : []), ...(needed && !update ? [MATCHES] : []), ...EXTRAS], step: 0, startedAt: Date.now(), state: "running", output: "" }));
}
