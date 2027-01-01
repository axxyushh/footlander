import type { CompetitionKind, Gender } from "@/generated/prisma/client";
import type { ProviderKey } from "./registry";

export interface CompetitionDef {
  slug: string;
  name: string;
  country: string;
  /** flag-icons code, or null for continental and world competitions. */
  countryCode: string | null;
  gender: Gender;
  kind: CompetitionKind;
  tier: number;
  ids: Partial<Record<ProviderKey, string>>;
}

const M = "MEN" as const;
const W = "WOMEN" as const;

/**
 * The same competition has a different ID and spelling in every provider, so they are matched
 * by this hand-checked table rather than by name.
 */
export const COMPETITIONS: CompetitionDef[] = [
  { slug: "premier-league", name: "Premier League", country: "England", countryCode: "gb-eng", gender: M, kind: "LEAGUE", tier: 1, ids: { thesportsdb: "4328", "football-data": "PL", "11footy": "PL", "api-football": "39", openfootball: "en.1", statsbomb: "2" } },
  { slug: "la-liga", name: "La Liga", country: "Spain", countryCode: "es", gender: M, kind: "LEAGUE", tier: 1, ids: { thesportsdb: "4335", "football-data": "PD", "11footy": "LL", "api-football": "140", openfootball: "es.1", statsbomb: "11" } },
  { slug: "bundesliga", name: "Bundesliga", country: "Germany", countryCode: "de", gender: M, kind: "LEAGUE", tier: 1, ids: { thesportsdb: "4331", "football-data": "BL1", "11footy": "BL", "api-football": "78", openfootball: "de.1", statsbomb: "9" } },
  { slug: "serie-a", name: "Serie A", country: "Italy", countryCode: "it", gender: M, kind: "LEAGUE", tier: 1, ids: { thesportsdb: "4332", "football-data": "SA", "11footy": "SA", "api-football": "135", openfootball: "it.1", statsbomb: "12" } },
  { slug: "ligue-1", name: "Ligue 1", country: "France", countryCode: "fr", gender: M, kind: "LEAGUE", tier: 1, ids: { thesportsdb: "4334", "football-data": "FL1", "11footy": "L1", "api-football": "61", openfootball: "fr.1", statsbomb: "7" } },
  { slug: "primeira-liga", name: "Primeira Liga", country: "Portugal", countryCode: "pt", gender: M, kind: "LEAGUE", tier: 2, ids: { thesportsdb: "4344", "football-data": "PPL", "api-football": "94", openfootball: "pt.1" } },
  { slug: "eredivisie", name: "Eredivisie", country: "Netherlands", countryCode: "nl", gender: M, kind: "LEAGUE", tier: 2, ids: { thesportsdb: "4337", "football-data": "DED", "api-football": "88", openfootball: "nl.1" } },
  { slug: "champions-league", name: "UEFA Champions League", country: "Europe", countryCode: "eu", gender: M, kind: "CUP", tier: 1, ids: { thesportsdb: "4480", "football-data": "CL", "11footy": "CL", "api-football": "2", statsbomb: "16" } },
  { slug: "world-cup", name: "FIFA World Cup", country: "World", countryCode: "un", gender: M, kind: "INTERNATIONAL", tier: 1, ids: { "11footy": "WC", "api-football": "1", openfootball: "worldcup", statsbomb: "43", fjelstul: "M" } },
  { slug: "euro", name: "UEFA European Championship", country: "Europe", countryCode: "eu", gender: M, kind: "INTERNATIONAL", tier: 1, ids: { "11footy": "EURO", "api-football": "4", statsbomb: "55" } },
  { slug: "copa-america", name: "Copa América", country: "South America", countryCode: null, gender: M, kind: "INTERNATIONAL", tier: 1, ids: { "11footy": "COPA", "api-football": "9", statsbomb: "223" } },
  { slug: "africa-cup-of-nations", name: "Africa Cup of Nations", country: "Africa", countryCode: null, gender: M, kind: "INTERNATIONAL", tier: 1, ids: { "11footy": "AFCON", "api-football": "6", statsbomb: "1267" } },
  { slug: "asian-cup", name: "AFC Asian Cup", country: "Asia", countryCode: null, gender: M, kind: "INTERNATIONAL", tier: 2, ids: { "11footy": "ASIAN", "api-football": "7" } },
  { slug: "gold-cup", name: "CONCACAF Gold Cup", country: "North America", countryCode: null, gender: M, kind: "INTERNATIONAL", tier: 2, ids: { "11footy": "GOLD", "api-football": "22" } },
  { slug: "nations-league", name: "UEFA Nations League", country: "Europe", countryCode: "eu", gender: M, kind: "INTERNATIONAL", tier: 2, ids: { "11footy": "UNL", "api-football": "5" } },
  { slug: "womens-world-cup", name: "FIFA Women's World Cup", country: "World", countryCode: "un", gender: W, kind: "INTERNATIONAL", tier: 1, ids: { "api-football": "8", statsbomb: "72", fjelstul: "W" } },
  { slug: "womens-euro", name: "UEFA Women's Euro", country: "Europe", countryCode: "eu", gender: W, kind: "INTERNATIONAL", tier: 1, ids: { "api-football": "743", statsbomb: "53" } },
  { slug: "womens-super-league", name: "Women's Super League", country: "England", countryCode: "gb-eng", gender: W, kind: "LEAGUE", tier: 1, ids: { "api-football": "44", statsbomb: "37" } },
  { slug: "nwsl", name: "NWSL", country: "United States", countryCode: "us", gender: W, kind: "LEAGUE", tier: 1, ids: { "api-football": "254", statsbomb: "49" } },
  { slug: "liga-f", name: "Liga F", country: "Spain", countryCode: "es", gender: W, kind: "LEAGUE", tier: 1, ids: { "api-football": "142", statsbomb: "182" } },
  { slug: "frauen-bundesliga", name: "Frauen-Bundesliga", country: "Germany", countryCode: "de", gender: W, kind: "LEAGUE", tier: 1, ids: { "api-football": "82", statsbomb: "135" } },
];

export function competitionFor(provider: ProviderKey, externalId: string | number): CompetitionDef | undefined {
  return COMPETITIONS.find((c) => c.ids[provider] === String(externalId));
}
