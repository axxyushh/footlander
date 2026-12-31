import { fold, slugify } from "@/lib/text";
import type { CompetitionKind, EntityType, FixtureStatus, Gender, PositionGroup, Prisma, TeamKind } from "@/generated/prisma/client";
import { db } from "../db";
import { logger } from "../logger";
import type { CompetitionDef } from "../providers/competitions";
import { PROVIDERS, priorityOf, type ProviderInfo, type ProviderKey } from "../providers/registry";
import { compareTeamNames, plausibleSpelling, resolvePerson, teamKey, type PersonRecord } from "./identity";

const BATCH = 1_000;

export interface TeamRecord {
  externalId: string;
  name: string;
  shortName?: string | null;
  kind: TeamKind;
  gender: Gender;
  country?: string | null;
  countryCode?: string | null;
  city?: string | null;
  foundedYear?: number | null;
  stadium?: string | null;
  stadiumCapacity?: number | null;
  managerName?: string | null;
  colour?: string | null;
  altColour?: string | null;
}

export interface PlayerRecord {
  externalId: string;
  fullName: string;
  shortName?: string | null;
  /** Other full spellings, used for matching only. */
  aliases?: string[];
  gender: Gender;
  birthDate?: string | null;
  nationality?: string | null;
  nationalityCode?: string | null;
  positionGroup?: PositionGroup | null;
  primaryPosition?: string | null;
  otherPositions?: string[];
  heightCm?: number | null;
  weightKg?: number | null;
  photoUrl?: string | null;
  photoCredit?: string | null;
  photoLicence?: string | null;
  wikipediaUrl?: string | null;
}

export interface FixtureRecord {
  externalId: string;
  competitionId: number;
  seasonId: number;
  kickoffAt: Date;
  kickoffExact?: boolean;
  status: FixtureStatus;
  homeTeamId: number;
  awayTeamId: number;
  homeGoals?: number | null;
  awayGoals?: number | null;
  homeHalfTime?: number | null;
  awayHalfTime?: number | null;
  homePens?: number | null;
  awayPens?: number | null;
  stage?: string | null;
  groupName?: string | null;
  matchday?: number | null;
  venue?: string | null;
  attendance?: number | null;
  referee?: string | null;
  minute?: number | null;
  addedMinute?: number | null;
}

interface KnownPlayer extends PersonRecord {
  id: number;
  sourceKey: string;
}

export function chunk<T>(items: T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const isoDay = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

async function reserveIds(table: "Player" | "Team" | "Fixture", count: number): Promise<number[]> {
  if (count === 0) return [];
  const sequence = `"${table}_id_seq"`;
  const rows = await db.$queryRaw<{ id: number }[]>`SELECT nextval(${sequence}::regclass)::int AS id FROM generate_series(1, ${count}::int)`;
  return rows.map((r) => r.id);
}

/**
 * Everything a provider importer needs to write normalised data: ID mappings, identity
 * resolution, and priority rules. Importers never touch other providers' records directly.
 */
export class IngestStore {
  private readonly mappings = new Map<EntityType, Map<string, number>>();
  private slugs = new Map<"Player" | "Team", Set<string>>();
  private players: { byToken: Map<string, KnownPlayer[]>; byDate: Map<string, KnownPlayer[]>; byId: Map<number, KnownPlayer> } | null = null;
  readonly log;

  constructor(readonly provider: ProviderKey) {
    this.log = logger.child({ provider });
  }

  get isDemo(): boolean {
    return this.provider === "demo";
  }

  static async registerProviders(): Promise<void> {
    for (const { key, name, homepage, licence, licenceUrl, attribution, usage, priority, isDemo = false } of Object.values(PROVIDERS) as ProviderInfo[]) {
      const data = { name, homepage, licence, licenceUrl, attribution, usage, priority, isDemo };
      await db.dataProvider.upsert({ where: { key }, create: { key, ...data }, update: data });
    }
  }

  async mapping(entityType: EntityType): Promise<Map<string, number>> {
    let map = this.mappings.get(entityType);
    if (!map) {
      const rows = await db.externalMapping.findMany({
        where: { providerKey: this.provider, entityType },
        select: { externalId: true, internalId: true },
      });
      map = new Map(rows.map((r) => [r.externalId, r.internalId]));
      this.mappings.set(entityType, map);
    }
    return map;
  }

  private async saveMappings(entityType: EntityType, rows: { externalId: string; internalId: number; method: string; confidence?: number }[]) {
    const map = await this.mapping(entityType);
    for (const part of chunk(rows)) {
      await db.externalMapping.createMany({
        data: part.map((r) => ({ providerKey: this.provider, entityType, confidence: 1, ...r })),
        skipDuplicates: true,
      });
    }
    for (const r of rows) map.set(r.externalId, r.internalId);
  }

  private async uniqueSlug(table: "Player" | "Team", base: string, hint?: string | null): Promise<string> {
    let used = this.slugs.get(table);
    if (!used) {
      const rows = table === "Player" ? await db.player.findMany({ select: { slug: true } }) : await db.team.findMany({ select: { slug: true } });
      this.slugs.set(table, (used = new Set(rows.map((r) => r.slug))));
    }
    let slug = base;
    if (used.has(slug) && hint) slug = `${base}-${hint}`;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  }

  // ── Competitions and seasons ──

  async competition(def: CompetitionDef): Promise<number> {
    const { slug, name, country, countryCode, gender, kind, tier } = def;
    const row = await db.competition.upsert({
      where: { slug },
      create: { slug, name, country, countryCode, gender, kind, tier, sourceKey: this.provider, isDemo: this.isDemo },
      update: { name, country, countryCode, tier },
    });
    const externalId = def.ids[this.provider];
    if (externalId) await this.saveMappings("COMPETITION", [{ externalId, internalId: row.id, method: "curated" }]);
    return row.id;
  }

  async season(
    competitionId: number,
    kind: CompetitionKind,
    startYear: number,
    extra: { startDate?: Date | null; endDate?: Date | null; label?: string } = {},
  ): Promise<number> {
    const label = extra.label ?? seasonLabel(kind, startYear);
    const { startDate, endDate } = extra;
    const row = await db.season.upsert({
      where: { competitionId_label: { competitionId, label } },
      create: { competitionId, label, startYear, startDate, endDate, sourceKey: this.provider },
      update: { startDate: startDate ?? undefined, endDate: endDate ?? undefined },
    });
    return row.id;
  }

  /** The current season is the newest one that has already kicked off. */
  async markCurrentSeasons(): Promise<void> {
    await db.$executeRaw`
      UPDATE "Season" s SET "isCurrent" = (s.id = (
        SELECT s2.id FROM "Season" s2
        WHERE s2."competitionId" = s."competitionId" AND EXISTS (
          SELECT 1 FROM "Fixture" f WHERE f."seasonId" = s2.id AND f."kickoffAt" <= now() AND NOT f."isReplay")
        ORDER BY s2."startYear" DESC, s2.label DESC LIMIT 1))`;
  }

  // ── Teams ──

  async teams(records: TeamRecord[]): Promise<Map<string, number>> {
    const map = await this.mapping("TEAM");
    const fresh = [...new Map(records.map((r) => [r.externalId, r])).values()].filter((r) => !map.has(r.externalId));
    if (fresh.length === 0) return map;
    const existing = await db.team.findMany({ where: { isDemo: this.isDemo } });
    const saved: { externalId: string; internalId: number; method: string; confidence?: number }[] = [];
    for (const r of fresh) {
      const pool = existing.filter(
        (t) => t.kind === r.kind && t.gender === r.gender && (!t.country || !r.country || teamKey(t.country) === teamKey(r.country)),
      );
      const graded = pool.map((team) => ({ team, how: compareTeamNames(team.name, r.name) }));
      const pickOne = (how: string) => {
        const found = graded.filter((g) => g.how === how);
        return found.length === 1 ? found[0] : undefined;
      };
      // Within one provider, or between countries, only an identical name is the same team.
      const strict = r.kind === "NATIONAL";
      const best = pickOne("exact") ?? (strict ? undefined : (pickOne("core") ?? pickOne("contained")));
      const hit = best && (best.how === "exact" || best.team.sourceKey !== this.provider) ? best.team : undefined;
      if (hit) {
        const update: Prisma.TeamUpdateInput = {};
        for (const key of ["country", "countryCode", "city", "foundedYear", "stadium", "stadiumCapacity", "managerName", "colour", "altColour"] as const) {
          if (hit[key] == null && r[key] != null) Object.assign(update, { [key]: r[key] });
        }
        if (Object.keys(update).length) await db.team.update({ where: { id: hit.id }, data: update });
        saved.push({ externalId: r.externalId, internalId: hit.id, method: `team name, ${best!.how}`, confidence: best!.how === "exact" ? 0.98 : best!.how === "core" ? 0.95 : 0.9 });
        continue;
      }
      const plain = r.name.trim();
      const name = r.gender === "WOMEN" ? `${plain} Women` : plain;
      const base = slugify(name);
      const created = await db.team.create({
        data: {
          slug: await this.uniqueSlug("Team", base, r.country ? slugify(r.country) : null),
          name,
          shortName: r.shortName?.trim() || plain,
          searchName: fold(name),
          kind: r.kind,
          gender: r.gender,
          country: r.country,
          countryCode: r.countryCode,
          city: r.city,
          foundedYear: r.foundedYear,
          stadium: r.stadium,
          stadiumCapacity: r.stadiumCapacity,
          managerName: r.managerName,
          colour: r.colour,
          altColour: r.altColour,
          isDemo: this.isDemo,
          sourceKey: this.provider,
        },
      });
      existing.push(created);
      saved.push({ externalId: r.externalId, internalId: created.id, method: "created" });
    }
    await this.saveMappings("TEAM", saved);
    this.log.info({ matched: saved.filter((s) => s.method !== "created").length, created: saved.filter((s) => s.method === "created").length }, "teams resolved");
    return map;
  }

  // ── Players ──

  private index(p: KnownPlayer) {
    const idx = this.players!;
    idx.byId.set(p.id, p);
    if (p.birthDate) {
      const list = idx.byDate.get(p.birthDate);
      if (list) list.push(p);
      else idx.byDate.set(p.birthDate, [p]);
    }
    const token = fold(p.names[0]!).split(" ").at(-1)!;
    for (const t of new Set([token, ...p.names.flatMap((n) => fold(n).split(" "))])) {
      if (t.length < 3) continue;
      const list = idx.byToken.get(t);
      if (list) list.push(p);
      else idx.byToken.set(t, [p]);
    }
  }

  private async playerIndex() {
    if (this.players) return this.players;
    this.players = { byToken: new Map(), byDate: new Map(), byId: new Map() };
    const rows = await db.player.findMany({
      where: { isDemo: this.isDemo },
      select: { id: true, fullName: true, gender: true, birthDate: true, nationality: true, sourceKey: true },
    });
    for (const r of rows) {
      this.index({ id: r.id, names: [r.fullName], gender: r.gender, birthDate: isoDay(r.birthDate), nationality: r.nationality, sourceKey: r.sourceKey });
    }
    return this.players;
  }

  /**
   * Finds players another provider already placed in the same match, team and shirt number.
   * Only kept when every shared match agrees.
   */
  async lineupHints(entries: { externalId: string; fixtureId: number; teamId: number; shirt: number | null }[]): Promise<Map<string, number>> {
    const rows = await db.playerMatchStats.findMany({
      where: { fixtureId: { in: [...new Set(entries.map((e) => e.fixtureId))] }, shirtNumber: { not: null }, sourceKey: { not: this.provider } },
      select: { fixtureId: true, teamId: true, shirtNumber: true, playerId: true },
    });
    const seat = new Map(rows.map((r) => [`${r.fixtureId}:${r.teamId}:${r.shirtNumber}`, r.playerId]));
    const votes = new Map<string, Set<number>>();
    for (const e of entries) {
      const player = seat.get(`${e.fixtureId}:${e.teamId}:${e.shirt}`);
      if (player) votes.set(e.externalId, (votes.get(e.externalId) ?? new Set()).add(player));
    }
    return new Map([...votes].flatMap(([id, set]) => (set.size === 1 ? [[id, [...set][0]!] as const] : [])));
  }

  async playersFrom(records: PlayerRecord[], hints: Map<string, number> = new Map()): Promise<Map<string, number>> {
    const map = await this.mapping("PLAYER");
    const fresh = [...new Map(records.map((r) => [r.externalId, r])).values()].filter((r) => !map.has(r.externalId));
    if (fresh.length === 0) return map;
    const idx = await this.playerIndex();
    const ids = await reserveIds("Player", fresh.length);
    const create: Prisma.PlayerCreateManyInput[] = [];
    const saved: { externalId: string; internalId: number; method: string; confidence?: number }[] = [];
    const enrich: { id: number; data: Prisma.PlayerUpdateInput }[] = [];
    const reviews: Prisma.IdentityCandidateCreateManyInput[] = [];
    for (const [i, r] of fresh.entries()) {
      const person: PersonRecord = { names: [r.fullName, ...(r.aliases ?? [])], gender: r.gender, birthDate: r.birthDate, nationality: r.nationality };
      const pool = new Set<KnownPlayer>();
      if (r.birthDate) for (const p of idx.byDate.get(r.birthDate) ?? []) pool.add(p);
      for (const name of person.names) {
        const tokens = fold(name).split(" ").filter((t) => t.length >= 3);
        // Search on the rarest word so "Silva" does not pull in thousands.
        const lists = tokens.map((t) => idx.byToken.get(t) ?? []).sort((a, b) => a.length - b.length);
        for (const list of lists.slice(0, 2)) for (const p of list.slice(0, 400)) pool.add(p);
      }
      const candidates = [...pool].filter(
        // Within one provider, different IDs mean different people unless the full name is identical and
        // so is the birthday (or, when one record lacks a birthday, the country they have played for).
        (p) =>
          p.sourceKey !== this.provider ||
          (fold(p.names[0]!) === fold(r.fullName) &&
            (p.birthDate && r.birthDate ? p.birthDate === r.birthDate : Boolean(r.nationality) && p.nationality === r.nationality && fold(r.fullName).includes(" "))),
      );
      const seat = idx.byId.get(hints.get(r.externalId) ?? -1);
      const seated =
        seat !== undefined &&
        seat.gender === r.gender &&
        !(seat.birthDate && r.birthDate && seat.birthDate !== r.birthDate) &&
        plausibleSpelling(person.names, seat.names);
      const result = seated
        ? { kind: "match" as const, target: seat, score: 0.97, reasons: ["same match, team and shirt number"] }
        : resolvePerson(person, candidates);
      if (result.kind === "match") {
        const target = result.target;
        saved.push({ externalId: r.externalId, internalId: target.id, method: result.reasons.join(", "), confidence: result.score });
        const data: Prisma.PlayerUpdateInput = {};
        if (!target.birthDate && r.birthDate) {
          data.birthDate = new Date(r.birthDate);
          target.birthDate = r.birthDate;
        }
        if (!target.nationality && r.nationality) {
          data.nationality = target.nationality = r.nationality;
          data.nationalityCode = r.nationalityCode;
        }
        if (r.wikipediaUrl) data.wikipediaUrl = r.wikipediaUrl;
        if (r.heightCm) data.heightCm = r.heightCm;
        if (r.weightKg) data.weightKg = r.weightKg;
        if (r.photoUrl) Object.assign(data, { photoUrl: r.photoUrl, photoCredit: r.photoCredit, photoLicence: r.photoLicence });
        if (Object.keys(data).length) enrich.push({ id: target.id, data });
        continue;
      }
      const id = ids[i]!;
      const fullName = r.fullName.trim();
      create.push({
        id,
        slug: await this.uniqueSlug("Player", slugify(fullName), r.birthDate?.slice(0, 4)),
        fullName,
        shortName: r.shortName?.trim() || fullName,
        searchName: fold([fullName, ...(r.aliases ?? [])].join(" ")),
        gender: r.gender,
        birthDate: r.birthDate ? new Date(r.birthDate) : null,
        nationality: r.nationality,
        nationalityCode: r.nationalityCode,
        positionGroup: r.positionGroup,
        primaryPosition: r.primaryPosition,
        otherPositions: r.otherPositions ?? [],
        heightCm: r.heightCm,
        weightKg: r.weightKg,
        photoUrl: r.photoUrl,
        photoCredit: r.photoCredit,
        photoLicence: r.photoLicence,
        wikipediaUrl: r.wikipediaUrl,
        isDemo: this.isDemo,
        sourceKey: this.provider,
      });
      this.index({ id, ...person, sourceKey: this.provider });
      saved.push({ externalId: r.externalId, internalId: id, method: "created" });
      if (result.kind === "review") {
        reviews.push({ providerKey: this.provider, externalId: r.externalId, playerId: id, candidateId: result.target.id, score: result.score, reasons: result.reasons });
      }
    }
    for (const part of chunk(create)) await db.player.createMany({ data: part });
    for (const { id, data } of enrich) await db.player.update({ where: { id }, data });
    for (const part of chunk(reviews)) await db.identityCandidate.createMany({ data: part, skipDuplicates: true });
    await this.saveMappings("PLAYER", saved);
    this.log.info({ created: create.length, matched: saved.length - create.length, review: reviews.length }, "players resolved");
    return map;
  }

  // ── Fixtures ──

  /**
   * One row per real match. Another provider's copy is found by season, teams and date (±1 day,
   * because providers disagree about local and UTC dates), and home/away order for neutral venues.
   */
  async fixtures(records: FixtureRecord[]): Promise<{ ids: Map<string, number>; changed: Set<number> }> {
    const map = await this.mapping("FIXTURE");
    const changed = new Set<number>();
    const seasonIds = [...new Set(records.map((r) => r.seasonId))];
    const rows = await db.fixture.findMany({ where: { seasonId: { in: seasonIds }, isReplay: false } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const byPair = new Map<string, typeof rows>();
    for (const f of rows) {
      const key = `${f.seasonId}:${Math.min(f.homeTeamId, f.awayTeamId)}:${Math.max(f.homeTeamId, f.awayTeamId)}`;
      byPair.set(key, [...(byPair.get(key) ?? []), f]);
    }
    const toCreate: FixtureRecord[] = [];
    const saved: { externalId: string; internalId: number; method: string; confidence?: number }[] = [];
    for (const r of records) {
      let current = byId.get(map.get(r.externalId) ?? -1);
      if (!current) {
        const key = `${r.seasonId}:${Math.min(r.homeTeamId, r.awayTeamId)}:${Math.max(r.homeTeamId, r.awayTeamId)}`;
        current = byPair.get(key)?.find((f) => f.sourceKey !== this.provider && Math.abs(f.kickoffAt.getTime() - r.kickoffAt.getTime()) <= 36 * 3600_000);
        if (current) saved.push({ externalId: r.externalId, internalId: current.id, method: "season, teams and date", confidence: 0.98 });
      }
      if (!current) {
        toCreate.push(r);
        continue;
      }
      if (priorityOf(this.provider) < priorityOf(current.sourceKey)) continue;
      const differs =
        current.status !== r.status ||
        current.homeGoals !== (r.homeGoals ?? null) ||
        current.awayGoals !== (r.awayGoals ?? null) ||
        current.kickoffAt.getTime() !== r.kickoffAt.getTime() ||
        current.sourceKey !== this.provider;
      if (!differs) continue;
      const { externalId: _externalId, ...data } = r;
      // Fields this provider leaves out keep the value another provider supplied.
      const known = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== null));
      await db.fixture.update({ where: { id: current.id }, data: { ...known, sourceKey: this.provider, lastSyncedAt: new Date() } });
      changed.add(current.id);
    }
    const ids = await reserveIds("Fixture", toCreate.length);
    const data = toCreate.map(({ externalId: _externalId, ...r }, i) => ({ id: ids[i]!, ...r, sourceKey: this.provider, isDemo: this.isDemo }));
    for (const part of chunk(data)) await db.fixture.createMany({ data: part });
    toCreate.forEach((r, i) => {
      saved.push({ externalId: r.externalId, internalId: ids[i]!, method: "created" });
      changed.add(ids[i]!);
    });
    await this.saveMappings("FIXTURE", saved);
    return { ids: map, changed };
  }

  // ── Provenance ──

  async snapshot(resource: string, url: string, sha256: string, bytes: number, payload?: Prisma.InputJsonValue): Promise<void> {
    await db.rawSnapshot.upsert({
      where: { providerKey_resource_sha256: { providerKey: this.provider, resource, sha256 } },
      create: { providerKey: this.provider, resource, url, sha256, bytes, payload },
      update: { fetchedAt: new Date() },
    });
  }

  async run<T extends Prisma.InputJsonValue>(job: string, work: () => Promise<T>, dataAsOf?: Date): Promise<T> {
    const run = await db.syncRun.create({ data: { providerKey: this.provider, job } });
    try {
      const stats = await work();
      await db.syncRun.update({ where: { id: run.id }, data: { status: "SUCCEEDED", finishedAt: new Date(), stats } });
      await db.dataProvider.update({ where: { key: this.provider }, data: { lastSyncedAt: new Date(), ...(dataAsOf ? { dataAsOf } : {}) } });
      return stats;
    } catch (err) {
      await db.syncRun.update({ where: { id: run.id }, data: { status: "FAILED", finishedAt: new Date(), error: String(err).slice(0, 2_000) } });
      throw err;
    }
  }
}

export function seasonLabel(kind: CompetitionKind, startYear: number): string {
  return kind === "INTERNATIONAL" ? String(startYear) : `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;
}
