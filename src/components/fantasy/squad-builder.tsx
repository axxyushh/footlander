"use client";

import { ArrowLeftRight, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { lineupProblems, MAX_PER_CLUB, SQUAD, SQUAD_SIZE, squadProblems } from "@/server/fantasy/rules";
import type { FantasyRow } from "@/server/queries/fantasy";
import { surnameOf } from "../players/kit";
import { Avatar } from "./avatar";
import { Button } from "../ui/button";
import { Dialog, DialogContent } from "../ui/dialog";
import { Field, Input, Select } from "../ui/field";
import { useToast } from "../ui/toast";

export type Position = "GOALKEEPER" | "DEFENDER" | "MIDFIELDER" | "FORWARD";
export interface BuilderPlayer {
  playerId: number;
  name: string;
  position: Position;
  teamId: number;
  team: string;
  colour: string | null;
  altColour: string | null;
  photoUrl: string | null;
  price: number;
  starter: boolean;
  bench: number | null;
}
type ApiPlayer = FantasyRow;
const SORTS = [["points", "Points this season"], ["form", "Form, last 5"], ["past", "Points last season"], ["price", "Price"], ["goals", "Goals"]] as const;

const ORDER: Position[] = ["GOALKEEPER", "DEFENDER", "MIDFIELDER", "FORWARD"];
const PLURAL: Record<Position, string> = { GOALKEEPER: "goalkeepers", DEFENDER: "defenders", MIDFIELDER: "midfielders", FORWARD: "forwards" };
const FORMATIONS = ["4-4-2", "4-3-3", "3-5-2", "3-4-3", "4-5-1", "5-3-2", "5-4-1"];

/** Starts the dearest players that fit a formation. The rest go to the bench, goalkeeper first. */
export function arrange(squad: BuilderPlayer[], formation: string): BuilderPlayer[] {
  const [d, m, f] = formation.split("-").map(Number) as [number, number, number];
  const need: Record<Position, number> = { GOALKEEPER: 1, DEFENDER: d, MIDFIELDER: m, FORWARD: f };
  const starters = new Set(ORDER.flatMap((p) => squad.filter((x) => x.position === p).sort((a, b) => b.price - a.price).slice(0, need[p]).map((x) => x.playerId)));
  let bench = 0;
  return [...squad].sort((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position)).map((p) => (starters.has(p.playerId) ? { ...p, starter: true, bench: null } : { ...p, starter: false, bench: ++bench }));
}

export function SquadBuilder({ gameId, budget, teams, team, initial, captain, vice, deadline, freeTransfers, locked }: {
  gameId: number;
  budget: number;
  teams: { id: number; name: string }[];
  team: { id: string; name: string } | null;
  initial: BuilderPlayer[];
  captain: number | null;
  vice: number | null;
  deadline: string;
  /** Null while the squad is still being built and changes are free. */
  freeTransfers: number | null;
  locked: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [name, setName] = useState(team?.name ?? "");
  const [squad, setSquad] = useState(initial);
  const [capt, setCapt] = useState(captain);
  const [vc, setVc] = useState(vice);
  const [choosing, setChoosing] = useState<Position | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const spent = squad.reduce((s, p) => s + p.price, 0);
  const starters = squad.filter((p) => p.starter);
  const bench = squad.filter((p) => !p.starter).sort((a, b) => (a.bench ?? 9) - (b.bench ?? 9));
  const full = squad.length === SQUAD_SIZE;
  const formation = ORDER.slice(1).map((p) => starters.filter((s) => s.position === p).length).join("-");
  const problems = full ? [...squadProblems(squad, budget), ...lineupProblems(starters.map((s) => s.position))] : [];
  const transfers = initial.length ? squad.filter((p) => !initial.some((i) => i.playerId === p.playerId)).length : 0;

  const update = (next: BuilderPlayer[]) => {
    const arranged = next.length === SQUAD_SIZE && !next.some((p) => p.starter) ? arrange(next, "4-4-2") : next;
    setSquad(arranged);
    const first = arranged.filter((p) => p.starter).sort((a, b) => b.price - a.price);
    if (first.length && !first.some((p) => p.playerId === capt)) setCapt(first[0]!.playerId);
    if (first.length > 1 && !first.some((p) => p.playerId === vc)) setVc(first.find((p) => p.playerId !== first[0]!.playerId)!.playerId);
  };
  const add = (p: ApiPlayer) => {
    // Replacing someone keeps the place that opened up, so the formation does not change.
    const empty = squad.length === SQUAD_SIZE - 1 ? { starter: starters.length < 11, bench: starters.length < 11 ? null : ([1, 2, 3, 4].find((n) => !bench.some((b) => b.bench === n)) ?? 4) } : { starter: false, bench: null };
    const slot = initial.length ? empty : { starter: false, bench: null };
    update([...squad, { playerId: p.playerId, name: p.shortName, position: p.position, teamId: p.teamId, team: p.team.shortName, colour: p.team.colour, altColour: p.team.altColour, photoUrl: p.photoUrl, price: p.price, ...slot }]);
    setChoosing(null);
  };
  const remove = (id: number) => {
    setSquad(squad.filter((p) => p.playerId !== id));
    setSelected(null);
  };
  const swap = (id: number) => {
    if (selected === null || selected === id) return setSelected(selected === id ? null : id);
    const a = squad.find((p) => p.playerId === selected)!;
    const b = squad.find((p) => p.playerId === id)!;
    if (a.starter === b.starter && a.starter) return setSelected(id);
    const next = squad.map((p) => (p.playerId === a.playerId ? { ...p, starter: b.starter, bench: b.bench } : p.playerId === b.playerId ? { ...p, starter: a.starter, bench: a.bench } : p));
    const issue = lineupProblems(next.filter((p) => p.starter).map((p) => p.position))[0];
    if (issue) {
      toast(issue, "bad");
      return setSelected(null);
    }
    setSelected(null);
    update(next);
  };
  const save = () => start(async () => {
    setError(null);
    const lineup = { picks: squad.map((p) => ({ playerId: p.playerId, isStarter: p.starter, benchOrder: p.starter ? null : p.bench })), captainId: capt, viceId: vc };
    try {
      if (team) {
        const { data } = await api<{ gameweek: number; transfers: number }>("/api/v1/fantasy/teams", { method: "PUT", body: { teamId: team.id, ...lineup } });
        toast(data.transfers ? `Saved for gameweek ${data.gameweek}, with ${data.transfers} ${data.transfers === 1 ? "transfer" : "transfers"}.` : `Saved for gameweek ${data.gameweek}.`);
      } else {
        await api("/api/v1/fantasy/teams", { body: { gameId, name, ...lineup } });
        toast("Your team is in.");
      }
      router.refresh();
    } catch (err) {
      setError(errorText(err));
    }
  });

  const tile = (p: BuilderPlayer) => (
    <li key={p.playerId} className="relative w-[4.25rem] sm:w-24">
      <button type="button" onClick={() => swap(p.playerId)} disabled={locked || !full} aria-pressed={selected === p.playerId} aria-label={`${p.name}, ${p.team}, ${p.price.toFixed(1)} million${p.playerId === capt ? ", captain" : p.playerId === vc ? ", vice-captain" : ""}. ${selected === null ? "Select to swap" : "Swap with this player"}`} className={cn("w-full rounded-control p-1 text-center disabled:cursor-default", selected === p.playerId ? "bg-lime/20 ring-2 ring-lime" : full && !locked && "hover:bg-black/25")}>
        <Avatar name={p.name} photoUrl={p.photoUrl} colour={p.colour} altColour={p.altColour} className="mx-auto size-12 sm:size-16" />
        <span className="mt-0.5 block truncate text-[0.8125rem] font-semibold sm:text-sm">{surnameOf(p.name)}</span>
        <span className="block text-xs tabular-nums text-soft">{p.price.toFixed(1)}m</span>
      </button>
      {p.playerId === capt || p.playerId === vc ? <span aria-hidden className={cn("absolute left-0 top-0 grid size-5 place-items-center rounded-full text-xs font-bold", p.playerId === capt ? "bg-lime text-lime-ink" : "bg-text text-canvas")}>{p.playerId === capt ? "C" : "V"}</span> : null}
    </li>
  );
  const slot = (position: Position, i: number) => (
    <li key={`${position}${i}`} className="w-[4.25rem] sm:w-24">
      <button type="button" disabled={locked} onClick={() => setChoosing(position)} aria-label={`Add a ${position.toLowerCase()}`} className="grid h-20 w-full place-items-center rounded-control border border-dashed border-soft/50 text-soft hover:border-lime hover:text-lime sm:h-24"><Plus className="size-5" aria-hidden /></button>
    </li>
  );
  const chosen = squad.find((p) => p.playerId === selected);

  return (
    <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <div className="relative overflow-hidden rounded-panel bg-pitch-ink px-2 py-5 sm:px-6">
          <svg viewBox="0 0 68 60" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full text-white/10"><path d="M14 0v16h40V0M25 0v5.500h18V0M27 16a9 9 0 0 0 14 0M0 59.800h68M25 60a9 9 0 0 1 18 0" fill="none" stroke="currentColor" strokeWidth=".3" vectorEffect="non-scaling-stroke" /></svg>
          <div className="relative space-y-4">
            {ORDER.map((position) => {
              const have = squad.filter((p) => p.position === position && (full ? p.starter : true));
              return (
                <ul key={position} aria-label={PLURAL[position]} className="flex flex-wrap justify-center gap-x-1 gap-y-2 sm:gap-x-4">
                  {have.map(tile)}
                  {full ? null : Array.from({ length: SQUAD[position] - have.length }, (_, i) => slot(position, i))}
                </ul>
              );
            })}
          </div>
        </div>
        {full ? <div className="mt-3 rounded-panel bg-surface px-3 py-3"><h3 className="mb-1 text-center text-sm font-normal text-muted">Bench, in the order they come on</h3><ul className="flex justify-center gap-x-1 sm:gap-x-4">{bench.map(tile)}</ul></div> : null}
      </div>

      <div>
        <dl className="grid grid-cols-3 gap-4 border-y border-line py-4 xl:grid-cols-2">
          <div><dd className={cn("font-display text-2xl font-semibold tabular-nums", spent > budget && "text-red")}>{(budget - spent).toFixed(1)}m</dd><dt className="text-sm text-muted">Left to spend</dt></div>
          <div><dd className="font-display text-2xl font-semibold tabular-nums">{squad.length} of {SQUAD_SIZE}</dd><dt className="text-sm text-muted">Players</dt></div>
          {freeTransfers !== null ? <div><dd className={cn("font-display text-2xl font-semibold tabular-nums", transfers > freeTransfers && "text-amber")}>{transfers}</dd><dt className="text-sm text-muted">Transfers, {freeTransfers} free</dt></div> : null}
        </dl>
        {freeTransfers !== null && transfers > freeTransfers ? <p className="mt-3 text-sm text-amber">Each transfer after the free one costs 4 points.</p> : null}

        {locked ? null : chosen ? (
          <div className="mt-4 border-l-4 border-lime bg-surface p-4">
            <p className="font-semibold">{chosen.name}</p>
            <p className="text-sm text-soft">Pick another player to swap places, or:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {chosen.starter ? <><Button size="small" variant="secondary" onClick={() => { if (vc === chosen.playerId) setVc(capt); setCapt(chosen.playerId); setSelected(null); }}>Captain</Button><Button size="small" variant="secondary" onClick={() => { if (capt === chosen.playerId) setCapt(vc); setVc(chosen.playerId); setSelected(null); }}>Vice-captain</Button></> : null}
              <Button size="small" variant="danger" onClick={() => remove(chosen.playerId)}>{team ? <ArrowLeftRight aria-hidden /> : <X aria-hidden />}{team ? "Transfer out" : "Remove"}</Button>
            </div>
          </div>
        ) : full ? <p className="mt-4 text-soft">Select a player to swap, make captain or transfer out.</p> : <p className="mt-4 text-soft">Fill all 15 places: 2 goalkeepers, 5 defenders, 5 midfielders and 3 forwards, with at most {MAX_PER_CLUB} from one club.</p>}

        {!full && squad.length ? (
          <ul className="mt-4 max-h-56 overflow-y-auto border-t border-line">{squad.map((p) => <li key={p.playerId} className="flex items-center justify-between border-b border-line pl-1"><span className="truncate">{p.name} <span className="text-sm text-muted">{p.price.toFixed(1)}m</span></span><button type="button" aria-label={`Remove ${p.name}`} onClick={() => remove(p.playerId)} className="grid size-11 shrink-0 place-items-center text-muted hover:text-text"><X className="size-4" aria-hidden /></button></li>)}</ul>
        ) : null}
        {full && !locked ? <Field label="Formation" className="mt-4"><Select value={FORMATIONS.includes(formation) ? formation : ""} onChange={(e) => e.target.value && update(arrange(squad, e.target.value))}>{FORMATIONS.includes(formation) ? null : <option value="">{formation}</option>}{FORMATIONS.map((f) => <option key={f}>{f}</option>)}</Select></Field> : null}
        {!team ? <Field label="Team name" className="mt-4"><Input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /></Field> : null}
        {problems.length ? <ul role="alert" className="mt-4 space-y-1 text-red">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
        {error ? <p role="alert" className="mt-4 text-red">{error}</p> : null}
        {locked ? <p className="mt-4 text-soft">The season is over, so this team is locked.</p> : (
          <>
            <Button className="mt-5 w-full" disabled={!full || problems.length > 0 || pending || (!team && name.trim().length < 2)} onClick={save}>{pending ? "Saving…" : team ? "Save team" : "Enter team"}</Button>
            <p className="mt-2 text-sm text-muted" suppressHydrationWarning>Changes close {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(deadline))}.</p>
          </>
        )}
      </div>
      {choosing ? <Chooser gameId={gameId} position={choosing} teams={teams} left={budget - spent} squad={squad} onPick={add} onClose={() => setChoosing(null)} /> : null}
    </div>
  );
}

function Chooser({ gameId, position, teams, left, squad, onPick, onClose }: { gameId: number; position: Position; teams: { id: number; name: string }[]; left: number; squad: BuilderPlayer[]; onPick: (p: ApiPlayer) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  // Keep enough back for the empty places: the cheapest player costs 4.0.
  const reserve = Math.max(0, SQUAD_SIZE - squad.length - 1) * 4;
  const affordable = left - reserve;
  const [cheap, setCheap] = useState(true);
  const [sort, setSort] = useState<string>("points");
  const [state, setState] = useState<{ key: string; players: ApiPlayer[]; error?: string }>({ key: "", players: [] });
  const key = useMemo(() => new URLSearchParams({ game: String(gameId), position, sort, pageSize: "60", ...(q.trim() ? { q: q.trim() } : {}), ...(team ? { team } : {}), ...(cheap ? { maxPrice: affordable.toFixed(1) } : {}) }).toString(), [gameId, position, q, team, cheap, affordable, sort]);
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      api<ApiPlayer[]>(`/api/v1/fantasy/players?${key}`, { signal: abort.signal }).then((r) => setState({ key, players: r.data }), (err: unknown) => !abort.signal.aborted && setState({ key, players: [], error: errorText(err) }));
    }, 150);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [key]);
  const clubs = new Map<number, number>();
  for (const p of squad) clubs.set(p.teamId, (clubs.get(p.teamId) ?? 0) + 1);
  const list = state.players.filter((p) => !squad.some((s) => s.playerId === p.playerId));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Choose a ${position.toLowerCase()}`}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name"><Input value={q} onChange={(e) => setQ(e.target.value)} type="search" /></Field>
          <Field label="Club"><Select value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Any club</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <Field label="Sort by" className="col-span-2"><Select value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</Select></Field>
        </div>
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-soft"><input type="checkbox" checked={cheap} onChange={(e) => setCheap(e.target.checked)} className="size-5 accent-lime" /> Only players I can afford ({affordable.toFixed(1)}m or less)</label>
        <ul className="mt-2 h-[45dvh] overflow-y-auto border-t border-line" aria-busy={state.key !== key}>
          {list.map((p) => {
            const crowded = (clubs.get(p.teamId) ?? 0) >= MAX_PER_CLUB;
            return (
              <li key={p.playerId} className="border-b border-line">
                <button type="button" disabled={crowded} onClick={() => onPick(p)} className="flex min-h-16 w-full items-center gap-3 px-1 py-2 text-left hover:bg-raised disabled:opacity-45">
                  <Avatar name={p.name} photoUrl={p.photoUrl} colour={p.team.colour} altColour={p.team.altColour} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-sm text-muted">{p.team.shortName}{crowded ? `, already ${MAX_PER_CLUB} from this club` : `, ${p.points} pts${p.form !== null ? `, form ${p.form.toFixed(1)}` : ""}${p.past[0]?.points != null ? `, ${p.past[0].points} last season` : ""}`}</span></span>
                  <span className="font-display text-lg font-semibold tabular-nums">{p.price.toFixed(1)}m</span>
                </button>
              </li>
            );
          })}
          {list.length === 0 ? <li className="py-6 text-soft">{state.error ?? (state.key !== key ? "Loading…" : "Nobody fits. Try another club, or untick the price filter.")}</li> : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
