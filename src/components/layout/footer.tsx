import Link from "next/link";
import { SITE } from "@/lib/site";
import { Mark } from "./logo";

const d = SITE.developer;
const SOCIAL = [
  { label: "GitHub", href: d.github, path: "M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.1c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.9 1.2 1.9 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.300 5.100 18.300 5.400 18.300 5.400c.6 1.700.2 2.900.1 3.200.8.8 1.200 1.900 1.200 3.200 0 4.600-2.800 5.600-5.500 5.900.4.4.8 1.100.8 2.200v3.300c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" },
  { label: "LinkedIn", href: d.linkedin, path: "M3 1h18a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Zm1.700 8.200v10.300h3.300V9.200H4.700ZM6.350 4.300a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800ZM10 9.200v10.300h3.300v-5.400c0-1.500.6-2.300 1.800-2.300s1.700.9 1.700 2.400v5.300h3.300v-6.200c0-2.900-1.500-4.400-3.700-4.400-1.500 0-2.500.7-3.100 1.700V9.200H10Z" },
  { label: "Instagram", href: d.instagram, path: "M7 1h10a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6Zm0 2.200A3.800 3.800 0 0 0 3.200 7v10A3.800 3.800 0 0 0 7 20.800h10a3.800 3.800 0 0 0 3.800-3.800V7A3.800 3.800 0 0 0 17 3.200H7Zm5 3.200a5.600 5.600 0 1 1 0 11.200 5.600 5.600 0 0 1 0-11.200Zm0 2.200a3.400 3.400 0 1 0 0 6.800 3.400 3.400 0 0 0 0-6.800Zm6-3.900a1.300 1.300 0 1 1 0 2.600 1.300 1.300 0 0 1 0-2.600Z" },
  { label: "Medium", href: d.medium, path: "M6.800 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm10.700.4c1.900 0 3.400 3 3.400 6.600s-1.500 6.600-3.400 6.600-3.400-3-3.400-6.600 1.500-6.600 3.400-6.600Zm5.300.7c.7 0 1.200 2.600 1.200 5.900s-.5 5.900-1.200 5.900-1.200-2.600-1.200-5.900.5-5.900 1.200-5.900Z" },
];

const LINKS = [["/players", "Players"], ["/live", "Live matches"], ["/goals", "Goal archive"], ["/data-sources", "Data sources"], ["/photo-credits", "Photo credits"], ["/fantasy", "Fantasy"], ["/community", "Community"]] as const;
const GUEST_LINKS = [["/sign-up", "Create an account"], ["/sign-in", "Sign in"], ["/data-sources", "Data sources"], ["/photo-credits", "Photo credits"]] as const;

export function Footer({ guest }: { guest?: boolean }) {
  return (
    <footer className="mt-16 border-t border-line bg-pitch-ink pb-20 md:pb-0">
      <div className="wrap grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_auto]">
        <div>
          <p className="flex items-center gap-2.5 font-display text-2xl font-semibold">
            <Mark className="size-8" /> Footlander
          </p>
          <p className="mt-1 text-soft">{SITE.tagline}</p>
          <p className="mt-5 max-w-sm text-soft">Built with passion for the beautiful game.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 content-start gap-x-8 text-soft">
          {(guest ? GUEST_LINKS : LINKS).map(([href, text]) => (
            <Link key={href} href={href} className="flex min-h-11 items-center hover:text-text md:min-h-9">
              {text}
            </Link>
          ))}
        </nav>
        <ul className="flex h-min gap-2">
          {SOCIAL.map((s) => (
            <li key={s.label}>
              <a href={s.href} target="_blank" rel="me noopener noreferrer" aria-label={`Ayush Srivastava on ${s.label}`} className="grid size-11 place-items-center rounded-control border border-pitch/50 text-soft hover:border-lime hover:text-lime">
                <svg viewBox="0 0 24 24" className="size-[1.15rem]" fill="currentColor" fillRule="evenodd" aria-hidden>
                  <path d={s.path} />
                </svg>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-pitch/30">
        <div className="wrap flex flex-col justify-between gap-2 py-5 text-sm text-soft sm:flex-row">
          <p>© 2026 Footlander. All rights reserved.</p>
          <p>
            <a href={d.portfolio} target="_blank" rel="author noopener" className="link inline-flex min-h-6 items-center text-text">
              Designed &amp; developed by Ayush Srivastava.
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
