import type { Env } from "@/lib/env";

/**
 * ANY             commercial and public use allowed (with attribution where stated)
 * NONCOMMERCIAL   public display allowed on a non-commercial deployment only
 * LOCAL_RESEARCH  licence forbids redistribution, so it never runs on a public deployment
 * DEVELOPMENT     free access is for building and testing only, so it never runs on a public deployment
 */
export type Usage = "ANY" | "NONCOMMERCIAL" | "LOCAL_RESEARCH" | "DEVELOPMENT";

export interface ProviderInfo {
  key: string;
  name: string;
  homepage: string;
  licence: string;
  licenceUrl: string;
  attribution: string;
  usage: Usage;
  /** Higher wins when two providers disagree about the same field group. */
  priority: number;
  isDemo?: boolean;
}

export const PROVIDERS = {
  "api-football": {
    key: "api-football",
    name: "API-Football",
    homepage: "https://www.api-football.com",
    licence: "Commercial API subscription",
    licenceUrl: "https://www.api-football.com/terms",
    attribution: "Live data by API-Football",
    usage: "ANY",
    priority: 90,
  },
  "football-data": {
    key: "football-data",
    name: "football-data.org",
    homepage: "https://www.football-data.org",
    licence: "football-data.org terms, free or paid plan",
    licenceUrl: "https://www.football-data.org/terms",
    attribution: "Football data provided by the Football-Data.org API",
    usage: "ANY",
    priority: 85,
  },
  thesportsdb: {
    key: "thesportsdb",
    name: "TheSportsDB",
    homepage: "https://www.thesportsdb.com",
    licence: "TheSportsDB terms, free key for development. Badges belong to the clubs",
    licenceUrl: "https://www.thesportsdb.com/docs_terms_of_use.php",
    attribution: "Club badges from TheSportsDB",
    usage: "DEVELOPMENT",
    priority: 15,
  },
  wikimedia: {
    key: "wikimedia",
    name: "Wikimedia Commons",
    homepage: "https://commons.wikimedia.org",
    licence: "Free licences, stated photo by photo",
    licenceUrl: "https://commons.wikimedia.org/wiki/Commons:Licensing",
    attribution: "Player photos from Wikimedia Commons",
    usage: "ANY",
    priority: 20,
  },
  wikipedia: {
    key: "wikipedia",
    name: "Wikipedia",
    homepage: "https://en.wikipedia.org",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    attribution: "Club histories, titles and player careers from Wikipedia, CC BY-SA 4.0",
    usage: "ANY",
    priority: 20,
  },
  "11footy": {
    key: "11footy",
    name: "11footy",
    homepage: "https://github.com/fm-devlab/11footy-dataset",
    licence: "CC BY-NC 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-nc/4.0/",
    attribution: "11footy, CC BY-NC 4.0",
    usage: "NONCOMMERCIAL",
    priority: 80,
  },
  statsbomb: {
    key: "statsbomb",
    name: "StatsBomb Open Data",
    homepage: "https://github.com/statsbomb/open-data",
    licence: "StatsBomb Public Data User Agreement",
    licenceUrl: "https://github.com/statsbomb/open-data/blob/master/LICENSE.pdf",
    attribution: "Event data by StatsBomb",
    usage: "LOCAL_RESEARCH",
    priority: 70,
  },
  fjelstul: {
    key: "fjelstul",
    name: "Fjelstul World Cup Database",
    homepage: "https://github.com/jfjelstul/worldcup",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/legalcode",
    attribution: "© 2023 Joshua C. Fjelstul, Ph.D., CC BY-SA 4.0, adapted",
    usage: "ANY",
    priority: 60,
  },
  openfootball: {
    key: "openfootball",
    name: "openfootball",
    homepage: "https://github.com/openfootball/football.json",
    licence: "CC0 1.0 (public domain)",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    attribution: "Fixtures and results by openfootball",
    usage: "ANY",
    priority: 50,
  },
  footlander: {
    key: "footlander",
    name: "Footlander",
    homepage: "/data-sources",
    licence: "Derived by Footlander from the sources above",
    licenceUrl: "/data-sources",
    attribution: "Computed by Footlander",
    usage: "ANY",
    priority: 10,
  },
  demo: {
    key: "demo",
    name: "Demo data",
    homepage: "/data-sources",
    licence: "Fictional sample data",
    licenceUrl: "/data-sources",
    attribution: "Fictional demo data",
    usage: "ANY",
    priority: 0,
    isDemo: true,
  },
} as const satisfies Record<string, ProviderInfo>;

export type ProviderKey = keyof typeof PROVIDERS;

export function providerInfo(key: string): ProviderInfo | undefined {
  return (PROVIDERS as Record<string, ProviderInfo>)[key];
}

export const priorityOf = (key: string | null | undefined): number => (key ? (providerInfo(key)?.priority ?? 0) : -1);

export class LicenceError extends Error {}

/** Refuses to load data whose licence does not fit this deployment. */
export function assertLicensed(key: ProviderKey, env: Pick<Env, "APP_ENV" | "ALLOW_NONCOMMERCIAL_DATA">): void {
  const { name, usage, licence }: ProviderInfo = PROVIDERS[key];
  if (usage === "ANY") return;
  if (usage === "DEVELOPMENT") {
    if (env.APP_ENV === "production") throw new LicenceError(`${name} is free for development only, so it cannot be used with APP_ENV=production.`);
    return;
  }
  if (!env.ALLOW_NONCOMMERCIAL_DATA) {
    throw new LicenceError(
      `${name} is licensed under "${licence}". Set ALLOW_NONCOMMERCIAL_DATA=true only if this deployment is non-commercial.`,
    );
  }
  if (usage === "LOCAL_RESEARCH" && env.APP_ENV === "production") {
    throw new LicenceError(`${name} may not be redistributed, so it cannot be loaded with APP_ENV=production.`);
  }
}
