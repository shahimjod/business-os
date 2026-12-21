// Deterministic demo content: fixed lists, no randomness, so every run (and every test) sees the same records.
export const DEMO_ORG = "Northwind Traders";
export const DEMO_USERS = [
  { key: "owner", name: "Olivia Owner", email: "demo-owner@orbit.local" },
  { key: "admin", name: "Adam Admin", email: "demo-admin@orbit.local" },
  { key: "member", name: "Maya Member", email: "demo-member@orbit.local" },
  { key: "viewer", name: "Victor Viewer", email: "demo-viewer@orbit.local" },
] as const;
export type DemoRole = (typeof DEMO_USERS)[number]["key"];

export const TEAMS: { name: string; members: DemoRole[] }[] = [
  { name: "Sales", members: ["owner", "member"] },
  { name: "Support", members: ["admin", "member", "viewer"] },
];
export const EXTRA_CURRENCIES = ["EUR", "GBP"];
export const TAX_RATES = [
  { name: "VAT 20%", rateBps: 2000, inclusive: false, compound: false, reverseCharge: false, regionTag: "EU" },
  { name: "Sales tax 8.25%", rateBps: 825, inclusive: false, compound: false, reverseCharge: false, regionTag: "US-TX" },
];

type Co = [name: string, domain: string, industry: string, city: string, country: string];
export const COMPANIES: Co[] = [
  ["Acme Logistics", "acmelogistics.com", "Logistics", "Chicago", "US"],
  ["Blue Harbor Foods", "blueharborfoods.com", "Food & Beverage", "Seattle", "US"],
  ["Cobalt Software", "cobaltsoft.io", "Software", "Austin", "US"],
  ["Delta Dental Group", "deltadentalgroup.com", "Healthcare", "Denver", "US"],
  ["Evergreen Energy", "evergreenenergy.co", "Energy", "Portland", "US"],
  ["Fjord Fisheries", "fjordfisheries.no", "Food & Beverage", "Bergen", "NO"],
  ["Granite Construction Co", "graniteconstruct.com", "Construction", "Boston", "US"],
  ["Helix Biotech", "helixbio.com", "Biotechnology", "Cambridge", "GB"],
  ["Ironclad Security", "ironcladsec.com", "Security", "Dallas", "US"],
  ["Juniper Retail", "juniperretail.com", "Retail", "Atlanta", "US"],
  ["Kestrel Aerospace", "kestrelaero.com", "Aerospace", "Toulouse", "FR"],
  ["Lumen Media", "lumenmedia.co", "Media", "Los Angeles", "US"],
  ["Meridian Bank", "meridianbank.com", "Financial Services", "Charlotte", "US"],
  ["Nimbus Cloud Services", "nimbuscloud.io", "Software", "Dublin", "IE"],
  ["Orchid Hotels", "orchidhotels.com", "Hospitality", "Miami", "US"],
  ["Pinnacle Insurance", "pinnacleins.com", "Insurance", "Hartford", "US"],
  ["Quartz Manufacturing", "quartzmfg.com", "Manufacturing", "Detroit", "US"],
  ["Redwood Education", "redwoodedu.org", "Education", "San Jose", "US"],
  ["Summit Outdoor Gear", "summitgear.com", "Retail", "Boulder", "US"],
  ["Tidal Telecom", "tidaltelecom.net", "Telecommunications", "London", "GB"],
  ["Umbra Design Studio", "umbradesign.co", "Design", "Berlin", "DE"],
  ["Vertex Pharma", "vertexpharma.com", "Pharmaceuticals", "Basel", "CH"],
  ["Willow Consulting", "willowconsulting.com", "Consulting", "New York", "US"],
  ["Xenon Robotics", "xenonrobotics.ai", "Robotics", "Pittsburgh", "US"],
  ["Yellowstone Realty", "yellowstonerealty.com", "Real Estate", "Bozeman", "US"],
  ["Zephyr Airlines", "zephyrair.com", "Transportation", "Phoenix", "US"],
  ["Atlas Mining", "atlasmining.com.au", "Mining", "Perth", "AU"],
  ["Beacon Nonprofit Alliance", "beaconalliance.org", "Nonprofit", "Washington", "US"],
  ["Crescent Agritech", "crescentagri.com", "Agriculture", "Des Moines", "US"],
  ["Dune Solar", "dunesolar.com", "Energy", "Madrid", "ES"],
];
/** Indexes into COMPANIES that are archived at the end of the seed. */
export const ARCHIVED_COMPANIES = [26, 29];

const FIRST = ["Ava", "Liam", "Noah", "Emma", "Olga", "Ethan", "Mia", "Lucas", "Zoe", "Hugo", "Nina", "Omar", "Ivy", "Leo", "Sara", "Ravi", "Tara", "Finn", "Clara", "Jonas"];
const LAST = ["Anderson", "Brooks", "Chen", "Dubois", "Evans", "Fischer", "Garcia", "Hughes", "Ito", "Jensen", "Khan", "Lopez", "Moreau", "Novak", "Okafor", "Patel", "Quinn", "Rossi", "Silva", "Turner"];
const TITLES = ["CEO", "CTO", "VP Sales", "Procurement Manager", "Head of Operations", "Finance Director", "Marketing Lead", "Account Executive", "IT Manager", "Office Manager"];

export const PEOPLE_COUNT = 80;
export const UNLINKED_FROM = 70; // people at index >= this have no company
export const ARCHIVED_PEOPLE = [5, 40, 75];

export function personAt(i: number) {
  const first = FIRST[i % FIRST.length]!;
  const last = LAST[(i * 7 + Math.floor(i / 20)) % LAST.length]!;
  const companyIdx = i < UNLINKED_FROM ? i % COMPANIES.length : null;
  const domain = companyIdx === null ? "example.com" : COMPANIES[companyIdx]![1];
  return {
    firstName: first,
    lastName: last,
    email: `${first}.${last}${i}@${domain}`.toLowerCase(),
    phone: `+1 555 01${String(i).padStart(2, "0")}`,
    jobTitle: TITLES[i % TITLES.length]!,
    companyIdx,
  };
}
