import { COUNTRIES } from "@orbit/core/contact";

/** "Côte d’Ivoire" and "cote d'ivoire", "Saint Lucia" and "St. Lucia" compare equal. */
const nameKey = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z]/g, "")
    .replace(/^the(?=.)/, "")
    .replace(/^saint/, "st");

const ALIASES: Record<string, string> = {
  us: "US", usa: "US", unitedstatesofamerica: "US", america: "US",
  uk: "GB", gbr: "GB", greatbritain: "GB", britain: "GB", england: "GB", scotland: "GB", wales: "GB", northernireland: "GB",
  uae: "AE", are: "AE", emirates: "AE",
  ksa: "SA", sau: "SA", saudi: "SA", kingdomofsaudiarabia: "SA",
  ind: "IN", bharat: "IN", republicofindia: "IN",
  turkey: "TR", czechrepublic: "CZ", holland: "NL", korea: "KR", republicofkorea: "KR", russianfederation: "RU",
  ivorycoast: "CI", burma: "MM", swaziland: "SZ", macedonia: "MK", macau: "MO", macao: "MO", vatican: "VA", palestine: "PS", easttimor: "TL",
  democraticrepublicofthecongo: "CD", drcongo: "CD", drc: "CD", republicofthecongo: "CG",
};

const intlNames = new Intl.DisplayNames(["en"], { type: "region" });
const CODES = new Map([
  ...COUNTRIES.map(({ code }): [string, string] => [nameKey(intlNames.of(code) ?? code), code]),
  ...COUNTRIES.map(({ code, name }): [string, string] => [nameKey(name), code]),
  ...Object.entries(ALIASES),
]);

/** The ISO code of an English country name; any other text, codes included, comes back unchanged for the schema to judge. */
export const countryCode = (value: string): string => CODES.get(nameKey(value)) ?? value;
