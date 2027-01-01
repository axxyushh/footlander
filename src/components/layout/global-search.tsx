"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Flag } from "../ui/badges";

export interface Suggestion {
  kind: "Player" | "Team" | "Competition";
  id: number;
  slug: string;
  name: string;
  detail: string;
  countryCode: string | null;
}

const PATH = { Player: "players", Team: "teams", Competition: "competitions" } as const;

/** Debounced combobox. `onPick` turns it into a picker; otherwise choosing opens the page. */
export function SearchBox({
  label = "Search players, teams and competitions",
  kind,
  onPick,
  className,
  autoFocus,
}: {
  label?: string;
  kind?: "player" | "club";
  onPick?: (s: Suggestion) => void;
  className?: string;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [results, setResults] = useState<Suggestion[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      setState("loading");
      api<Suggestion[]>(`/api/v1/search?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ""}`, { signal: abort.signal })
        .then((r) => {
          setResults(r.data);
          setActive(-1);
          setState("done");
        })
        .catch(() => {
          if (!abort.signal.aborted) setState("error");
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [text, kind]);

  const choose = (s: Suggestion) => {
    setOpen(false);
    setText("");
    setResults([]);
    if (onPick) onPick(s);
    else router.push(`/${PATH[s.kind]}/${s.slug}`);
  };
  const showing = open && text.trim().length >= 2 && state !== "idle";

  return (
    <div ref={box} className={cn("relative", className)} onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={showing}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={kind ? `Search for a ${kind}` : "Search players, teams…"}
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (results.length ? (a + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length : -1));
          }
          if (e.key === "Enter") {
            const s = results[active] ?? results[0];
            if (s && showing) {
              e.preventDefault();
              choose(s);
            } else if (!onPick && text.trim()) router.push(`/players?q=${encodeURIComponent(text.trim())}`);
          }
        }}
        className="min-h-11 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-base placeholder:text-muted hover:border-soft"
      />
      {showing ? (
        <ul id={`${id}-list`} role="listbox" aria-label="Suggestions" className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[60dvh] overflow-y-auto rounded-panel border border-line-strong bg-raised py-1 shadow-pop">
          {results.map((s, i) => (
            <li
              key={`${s.kind}${s.id}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
              onPointerMove={() => setActive(i)}
              className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-3 py-1.5", i === active && "bg-line")}
            >
              <Flag code={s.countryCode} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="block truncate text-sm text-muted">{s.detail}</span>
              </span>
            </li>
          ))}
          {results.length === 0 ? (
            <li className="px-3 py-3 text-muted">{state === "loading" ? "Searching…" : state === "error" ? "Search is unavailable. Try again shortly." : `Nothing matches “${text.trim()}”.`}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
