#!/usr/bin/env node
// Generates extension/cities.js from the GeoNames "cities15000" dump.
//
// Usage:
//   curl -sSLO https://download.geonames.org/export/dump/cities15000.zip && unzip cities15000.zip
//   curl -sSLO https://download.geonames.org/export/dump/countryInfo.txt
//   node tools/build-cities.mjs cities15000.txt countryInfo.txt
//
// Selection: every place with population >= MIN_POP, plus every national
// capital. Rows that aren't cities are dropped: sections of a city (PPLX),
// localities (PPLL), historical (PPLH), abandoned (PPLQ) and "seat" rows
// (PPLS), plus Paris arrondissements. Data © GeoNames, CC BY 4.0.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_POP = 100000;
const SKIP_FEATURES = new Set(['PPLX', 'PPLL', 'PPLH', 'PPLQ', 'PPLS']);
const [citiesPath, countryPath] = process.argv.slice(2);
if (!citiesPath || !countryPath) {
  console.error('usage: build-cities.mjs <cities15000.txt> <countryInfo.txt>');
  process.exit(1);
}
const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'cities.js');

// Display-name overrides keyed by "GeoNames name|country code".
const RENAME = {
  'New York City|US': 'New York',
  'Washington|US': 'Washington DC',
  'Frankfurt am Main|DE': 'Frankfurt',
  'Ulan Bator|MN': 'Ulaanbaatar',
  'Denpasar|ID': 'Denpasar (Bali)'
};

// Notable places under the population threshold, keyed the same way.
const ALWAYS_INCLUDE = new Set([
  'Venice|IT', 'Brugge|BE', 'Cambridge|GB', 'Oxford|GB', 'Palo Alto|US',
  'Mountain View|US', 'Cupertino|US', 'Menlo Park|US', 'Redmond|US',
  'Hagåtña|GU'
]);

// Extra searchable names keyed by the *display* name and country code:
// former names, common English spellings, and nicknames.
const ALIASES = {
  'New York|US': ['New York City', 'NYC'],
  'Washington DC|US': ['Washington', 'DC'],
  'Los Angeles|US': ['LA'],
  'San Francisco|US': ['SF'],
  'Frankfurt|DE': ['Frankfurt am Main'],
  'Saint Petersburg|RU': ['St. Petersburg', 'St Petersburg', 'Leningrad', 'Petrograd'],
  'Ulaanbaatar|MN': ['Ulan Bator'],
  'Hagåtña|GU': ['Guam', 'Hagatna', 'Agana'],
  'Mumbai|IN': ['Bombay'],
  'Kolkata|IN': ['Calcutta'],
  'Chennai|IN': ['Madras'],
  'Bengaluru|IN': ['Bangalore'],
  'Pune|IN': ['Poona'],
  'Vadodara|IN': ['Baroda'],
  'Thiruvananthapuram|IN': ['Trivandrum'],
  'Kochi|IN': ['Cochin'],
  'Mangaluru|IN': ['Mangalore'],
  'Prayagraj|IN': ['Allahabad'],
  'Varanasi|IN': ['Benares'],
  'Bhubaneswar|IN': ['Bhubaneshwar'],
  'Kanpur|IN': ['Cawnpore'],
  'Shimla|IN': ['Simla'],
  'Visakhapatnam|IN': ['Vishakhapatnam', 'Vizag'],
  'Beijing|CN': ['Peking'],
  'Guangzhou|CN': ['Canton'],
  'Nanjing|CN': ['Nanking'],
  'Ürümqi|CN': ['Urumqi'],
  'Ho Chi Minh City|VN': ['Saigon', 'HCMC'],
  'Yangon|MM': ['Rangoon'],
  'Istanbul|TR': ['Constantinople'],
  'Kyiv|UA': ['Kiev'],
  'Almaty|KZ': ['Alma-Ata'],
  'Astana|KZ': ['Nur-Sultan'],
  'Köln|DE': ['Cologne'],
  'Munich|DE': ['München', 'Muenchen'],
  'Nuremberg|DE': ['Nürnberg', 'Nuernberg'],
  'Prague|CZ': ['Praha'],
  'Warsaw|PL': ['Warszawa'],
  'Wrocław|PL': ['Breslau'],
  'Kraków|PL': ['Cracow'],
  'Gothenburg|SE': ['Göteborg', 'Goteborg'],
  'Copenhagen|DK': ['København'],
  'Sevilla|ES': ['Seville'],
  'Zürich|CH': ['Zurich'],
  'Geneva|CH': ['Genève', 'Geneve'],
  'Brussels|BE': ['Bruxelles', 'Brussel'],
  'Antwerp|BE': ['Antwerpen'],
  'The Hague|NL': ['Den Haag'],
  'Rome|IT': ['Roma'],
  'Milan|IT': ['Milano'],
  'Naples|IT': ['Napoli'],
  'Turin|IT': ['Torino'],
  'Florence|IT': ['Firenze'],
  'Venice|IT': ['Venezia'],
  'Genoa|IT': ['Genova'],
  'Lisbon|PT': ['Lisboa'],
  'Athens|GR': ['Athina'],
  'Moscow|RU': ['Moskva'],
  'Belgrade|RS': ['Beograd'],
  'Bucharest|RO': ['București', 'Bucuresti'],
  'Vienna|AT': ['Wien'],
  'Budapest|HU': [],
  'São Paulo|BR': ['Sao Paulo'],
  'Rio de Janeiro|BR': ['Rio'],
  'Bogotá|CO': ['Bogota'],
  'Mexico City|MX': ['CDMX', 'Ciudad de México', 'Ciudad de Mexico'],
  'Hong Kong|HK': ['HK'],
  'Kuala Lumpur|MY': ['KL'],
  'Bangkok|TH': ['Krung Thep'],
  'Dhaka|BD': ['Dacca'],
  'Cairo|EG': ['Al Qahirah'],
  'Johannesburg|ZA': ['Joburg', 'Jozi'],
  'Cape Town|ZA': ['Kaapstad'],
  'Tel Aviv|IL': ['Tel Aviv-Yafo'],
  'Jerusalem|IL': ['Yerushalayim', 'Al Quds'],
  'Manila|PH': ['Metro Manila'],
  'Kathmandu|NP': ['Katmandu'],
  'Nizhniy Novgorod|RU': ['Nizhny Novgorod', 'Gorky'],
  'Yekaterinburg|RU': ['Ekaterinburg', 'Sverdlovsk'],
  'Volgograd|RU': ['Stalingrad'],
  'Tehran|IR': ['Teheran'],
  'Jeddah|SA': ['Jidda'],
  'Makkah|SA': ['Mecca'],
  'Doha|QA': ['Ad Dawhah'],
  'Muscat|OM': ['Masqat'],
  'Kuwait City|KW': ['Kuwait'],
  'Tokyo|JP': ['Tokio'],
  'Kyoto|JP': [],
  'Busan|KR': ['Pusan'],
  'Incheon|KR': ['Inchon'],
  'Daegu|KR': ['Taegu'],
  'Gwangju|KR': ['Kwangju'],
  'Marrakesh|MA': ['Marrakech'],
  'Tangier|MA': ['Tanger'],
  'Algiers|DZ': ['Alger'],
  'Tripoli|LY': ['Tarabulus'],
  'N\'Djamena|TD': ['Ndjamena'],
  'Kinshasa|CD': ['Leopoldville'],
  'Harare|ZW': ['Salisbury'],
  'Brugge|BE': ['Bruges']
};

// GeoNames tz overrides by country: Vietnam rows are split between
// Asia/Bangkok and Asia/Ho_Chi_Minh; normalise to the country's own zone.
const TZ_BY_COUNTRY = { VN: 'Asia/Ho_Chi_Minh' };

const COUNTRY_OVERRIDES = { US: 'USA', GB: 'UK', AE: 'UAE' };

const countries = {};
for (const line of fs.readFileSync(countryPath, 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const f = line.split('\t');
  countries[f[0]] = COUNTRY_OVERRIDES[f[0]] || f[4];
}

const best = new Map(); // key: name|cc -> row
for (const line of fs.readFileSync(citiesPath, 'utf8').split('\n')) {
  if (!line) continue;
  const f = line.split('\t');
  const id = Number(f[0]);
  const feature = f[7];
  const cc = f[8];
  const pop = Number(f[14]) || 0;
  const tz = TZ_BY_COUNTRY[cc] || f[17];
  if (!tz || SKIP_FEATURES.has(feature)) continue;
  if (/^Paris \d\d /.test(f[1])) continue;
  const rawKey = f[1] + '|' + cc;
  if (pop < MIN_POP && feature !== 'PPLC' && !ALWAYS_INCLUDE.has(rawKey)) continue;
  const name = RENAME[rawKey] || f[1];
  const key = name + '|' + cc;
  const row = { id, name, ascii: f[2], cc, pop, tz, capital: feature === 'PPLC' };
  const prev = best.get(key);
  if (!prev || pop > prev.pop) best.set(key, row);
}

for (const [key, names] of Object.entries(ALIASES)) {
  const row = best.get(key);
  if (!row) { console.warn('alias target not selected:', key); continue; }
  row.alt = names;
}
for (const key of ALWAYS_INCLUDE) {
  if (!best.has(key)) console.warn('always-include not found:', key);
}

const rows = [...best.values()].sort((a, b) => b.pop - a.pop || a.name.localeCompare(b.name));
const tzList = [...new Set(rows.map((r) => r.tz))].sort();
const tzIndex = new Map(tzList.map((tz, i) => [tz, i]));
const usedCountries = {};
for (const r of rows) usedCountries[r.cc] = countries[r.cc] || r.cc;

const enc = (v) => JSON.stringify(v);
const lines = rows.map((r) => {
  const alt = new Set(r.alt || []);
  if (r.ascii && r.ascii !== r.name) alt.add(r.ascii);
  alt.delete(r.name);
  const cols = [enc(r.name), enc(r.cc), tzIndex.get(r.tz), r.pop];
  if (alt.size) cols.push(enc([...alt].join('|')));
  return '[' + cols.join(',') + ']';
});

const out = `'use strict';

// GENERATED FILE — do not edit by hand. Rebuild with tools/build-cities.mjs.
// Source: GeoNames (https://www.geonames.org), licensed CC BY 4.0.
// ${rows.length} cities: population >= ${MIN_POP.toLocaleString('en-US')} plus every national capital.
//
// Row format: [name, countryCode, tzIndex, population, "alias|alias"?]

const TZ = ${JSON.stringify(tzList)};

const COUNTRIES = ${JSON.stringify(usedCountries)};

const CITY_ROWS = [
${lines.join(',\n')}
];

const CITIES = CITY_ROWS.map(([city, cc, t, pop, alt]) => ({
  city,
  cc,
  country: COUNTRIES[cc] || cc,
  tz: TZ[t],
  pop,
  alt: alt ? alt.split('|') : []
}));

// Reference clocks.
CITIES.push(
  { city: 'UTC', cc: '', country: 'Coordinated Universal Time', tz: 'UTC', pop: 0, alt: ['Coordinated Universal Time', 'Zulu'] },
  { city: 'GMT', cc: '', country: 'Greenwich Mean Time', tz: 'Etc/GMT', pop: 0, alt: ['Greenwich Mean Time'] }
);
`;
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}: ${rows.length} cities, ${tzList.length} zones, ${(out.length / 1024).toFixed(0)} KB`);
