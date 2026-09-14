'use strict';

// City catalog (CITIES) lives in cities.js, loaded before this script.

const DEFAULT_ZONES = [
  { city: 'Mumbai', country: 'India', tz: 'Asia/Kolkata' },
  { city: 'San Francisco', country: 'USA', tz: 'America/Los_Angeles' },
  { city: 'New York', country: 'USA', tz: 'America/New_York' },
  { city: 'London', country: 'UK', tz: 'Europe/London' },
  { city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo' },
  { city: 'Sydney', country: 'Australia', tz: 'Australia/Sydney' }
];

// chrome.storage.sync in the extension; localStorage shim so popup.html
// can also be previewed as a plain page during development.
const store = (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync)
  ? chrome.storage.sync
  : {
      get: (defaults) => Promise.resolve(Object.fromEntries(
        Object.entries(defaults).map(([k, d]) => {
          const v = localStorage.getItem('worldclock:' + k);
          return [k, v === null ? d : JSON.parse(v)];
        })
      )),
      set: (items) => {
        for (const [k, v] of Object.entries(items)) {
          localStorage.setItem('worldclock:' + k, JSON.stringify(v));
        }
        return Promise.resolve();
      }
    };

const state = {
  zones: DEFAULT_ZONES.slice(),
  fmt12: true,
  view: 'list',
  query: ''
};

const $ = (id) => document.getElementById(id);
const els = {
  btnList: $('btn-list'),
  btnTiles: $('btn-tiles'),
  btn12: $('btn-12h'),
  btn24: $('btn-24h'),
  input: $('search-input'),
  results: $('results'),
  list: $('zones-list'),
  tiles: $('zones-tiles'),
  localLine: $('local-line'),
  zoneCount: $('zone-count')
};

// Refs into the rendered rows/tiles so the 1s tick can update text in
// place without rebuilding the DOM (keeps hover states stable).
let zoneEls = [];

// Short timezone name for a zone, e.g. "IST", "PDT", "GMT+2", "UTC".
// Cached per popup open — cheap enough and abbreviations only change
// on DST boundaries.
const abbrCache = new Map();
function tzAbbr(tz) {
  if (!abbrCache.has(tz)) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, timeZoneName: 'short'
    }).formatToParts(new Date());
    const name = parts.find((p) => p.type === 'timeZoneName');
    abbrCache.set(tz, name ? name.value : '');
  }
  return abbrCache.get(tz);
}

// Abbreviation for display next to a city — empty when it would be
// redundant (entry is itself a timezone designator like UTC or GMT).
function displayAbbr(entry) {
  if (entry.tz === 'UTC' || entry.tz.startsWith('Etc/')) return '';
  const abbr = tzAbbr(entry.tz);
  return abbr === entry.city ? '' : abbr;
}

// Current UTC offset of a zone in minutes, e.g. 330 for Asia/Kolkata.
// Parsed from Intl's "GMT+05:30" long-offset name — exact, no rounding.
// Cached per popup open; offsets only change on DST boundaries.
const offsetCache = new Map();
function tzOffsetMin(tz, now) {
  if (!offsetCache.has(tz)) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, timeZoneName: 'longOffset'
    }).formatToParts(now);
    const name = parts.find((p) => p.type === 'timeZoneName');
    const m = name && name.value.match(/([+-])(\d{1,2})(?::(\d{2}))?/);
    const min = m
      ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0))
      : 0;
    offsetCache.set(tz, min);
  }
  return offsetCache.get(tz);
}

function zoneOffsetMin(tz, now) {
  return tzOffsetMin(tz, now) + now.getTimezoneOffset();
}

function relLabel(diff) {
  if (diff === 0) return 'Same as you';
  const sign = diff > 0 ? '+' : '−';
  const a = Math.abs(diff);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return sign + h + (m ? ':' + String(m).padStart(2, '0') : '') + 'h';
}

function zoneInfo(tz, now) {
  const raw = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: state.fmt12
  }).format(now);
  let time = raw;
  let mer = '';
  if (state.fmt12) {
    const m = raw.match(/^(.*?)\s*(AM|PM)$/i);
    if (m) { time = m[1]; mer = m[2]; }
  }
  const h24 = parseInt(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hour: '2-digit', hourCycle: 'h23'
  }).format(now), 10);
  const isDay = h24 >= 6 && h24 < 18;
  return { time, mer, isDay, rel: relLabel(zoneOffsetMin(tz, now)) };
}

function save() {
  store.set({ zones: state.zones, fmt12: state.fmt12, view: state.view });
}

function renderControls() {
  els.btnList.classList.toggle('active', state.view === 'list');
  els.btnTiles.classList.toggle('active', state.view === 'tiles');
  els.btn12.classList.toggle('active', state.fmt12);
  els.btn24.classList.toggle('active', !state.fmt12);
}

function makeRemoveButton(index, className) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.title = 'Remove';
  btn.textContent = '×';
  btn.addEventListener('click', () => removeZone(index));
  return btn;
}

function buildRow(zone, index) {
  const row = document.createElement('div');
  row.className = 'row';
  row.draggable = true;
  row.dataset.index = index;

  const dot = document.createElement('span');
  dot.className = 'dot';

  const block = document.createElement('div');
  block.className = 'city-block';
  const nameLine = document.createElement('span');
  nameLine.className = 'city-line';
  const name = document.createElement('span');
  name.className = 'city-name';
  name.textContent = zone.city;
  const abbr = document.createElement('span');
  abbr.className = 'city-abbr';
  nameLine.append(name, abbr);
  const meta = document.createElement('span');
  meta.className = 'meta';
  block.append(nameLine, meta);

  const timeBlock = document.createElement('div');
  timeBlock.className = 'time-block';
  const time = document.createElement('span');
  time.className = 'time';
  const mer = document.createElement('span');
  mer.className = 'mer';
  timeBlock.append(time, mer);

  row.append(dot, block, timeBlock, makeRemoveButton(index, 'remove'));
  return { root: row, dot, meta, time, mer, abbr };
}

function buildTile(zone, index) {
  const tile = document.createElement('div');
  tile.className = 'tile';

  const top = document.createElement('div');
  top.className = 'tile-top';
  const cityWrap = document.createElement('span');
  cityWrap.className = 'tile-city-wrap';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const name = document.createElement('span');
  name.className = 'tile-city';
  name.textContent = zone.city;
  const abbr = document.createElement('span');
  abbr.className = 'city-abbr';
  cityWrap.append(dot, name, abbr);
  top.append(cityWrap, makeRemoveButton(index, 'remove'));

  const timeBlock = document.createElement('div');
  timeBlock.className = 'time-block';
  const time = document.createElement('span');
  time.className = 'time';
  const mer = document.createElement('span');
  mer.className = 'mer';
  timeBlock.append(time, mer);

  const meta = document.createElement('span');
  meta.className = 'meta';

  tile.append(top, timeBlock, meta);
  return { root: tile, dot, meta, time, mer, abbr };
}

function renderZones() {
  zoneEls = [];
  els.list.textContent = '';
  els.tiles.textContent = '';
  const isList = state.view === 'list';
  els.list.hidden = !isList;
  els.tiles.hidden = isList;
  const container = isList ? els.list : els.tiles;
  state.zones.forEach((zone, index) => {
    const built = isList ? buildRow(zone, index) : buildTile(zone, index);
    container.appendChild(built.root);
    zoneEls.push(built);
  });
  updateTimes();
}

function updateTimes() {
  const now = new Date();
  state.zones.forEach((zone, index) => {
    const el = zoneEls[index];
    if (!el) return;
    const info = zoneInfo(zone.tz, now);
    el.time.textContent = info.time;
    el.mer.textContent = info.mer;
    el.abbr.textContent = displayAbbr(zone);
    el.meta.textContent = info.rel + ' · ' + (info.isDay ? 'Day' : 'Night');
    el.dot.classList.toggle('day', info.isDay);
    el.dot.classList.toggle('night', !info.isDay);
  });
  const localTime = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: state.fmt12
  }).format(now);
  els.localLine.textContent = 'Local · ' + localTime;
  els.zoneCount.textContent = state.zones.length + ' zones';
}

function removeZone(index) {
  state.zones.splice(index, 1);
  save();
  renderZones();
  renderResults();
}

function addZone(city) {
  state.zones.push({ city: city.city, country: city.country, tz: city.tz });
  state.query = '';
  els.input.value = '';
  save();
  renderZones();
  renderResults();
}

// Fold a name for matching: lowercase, strip accents and apostrophes,
// treat -, _, / and . as spaces. "São Paulo" → "sao paulo",
// "Xi’an" → "xian", "America/Los_Angeles" → "america los angeles".
function fold(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Search index over the city catalog, built once per popup open.
let cityIndex = null;
function getCityIndex() {
  if (!cityIndex) {
    cityIndex = CITIES.map((c) => ({
      c,
      names: [c.city, ...c.alt].map(fold),
      country: fold(c.country),
      iana: fold(c.tz)
    }));
  }
  return cityIndex;
}

// Every IANA zone the browser knows, as addable entries, for cities and
// zones missing from the catalog (Pacific/Chatham, Australia/Eucla,
// Asia/Kolkata by its zone name, …). Etc/* aliases are skipped: their
// signs are inverted and UTC/GMT are already in the catalog.
let ianaIndex = null;
function getIanaIndex() {
  if (!ianaIndex) {
    let ids = [];
    try { ids = Intl.supportedValuesOf('timeZone'); } catch (e) { /* older engines */ }
    const known = new Set(getCityIndex().map((e) => e.c.tz + '|' + e.names[0]));
    ianaIndex = [];
    for (const id of ids) {
      if (id.startsWith('Etc/') || !id.includes('/')) continue;
      const label = id.slice(id.lastIndexOf('/') + 1).replace(/_/g, ' ');
      const key = fold(label);
      if (known.has(id + '|' + key)) continue;
      ianaIndex.push({
        c: { city: label, country: id, tz: id, pop: 0, alt: [], iana: true },
        names: [key],
        iana: fold(id)
      });
    }
  }
  return ianaIndex;
}

// "+5:30", "-8", "utc+1", "GMT-03:00", "utc 5.5" → offset in minutes, or
// null when the query isn't an offset.
function parseOffsetQuery(q) {
  const m = q.match(/^(?:utc|gmt)?\s*([+\-−–])?\s*(\d{1,2})(?:(?::|\.)(\d{1,2}))?\s*h?$/);
  if (!m || (!m[1] && !/^(utc|gmt)/.test(q))) return null;
  const sign = m[1] === '-' || m[1] === '−' || m[1] === '–' ? -1 : 1;
  const hours = Number(m[2]);
  let mins = 0;
  if (m[3] !== undefined) {
    // "5.5" means five and a half hours; "5:30" and "5.30" mean 30 minutes.
    mins = m[3].length === 1 && q.includes('.') ? Number(m[3]) * 6 : Number(m[3]);
  }
  if (hours > 14 || mins >= 60) return null;
  return sign * (hours * 60 + mins);
}

const MAX_RESULTS = 8;
const RANK = {
  cityExact: 0, abbrExact: 1, cityPrefix: 2, abbrPrefix: 3,
  cityWord: 4, cityIncludes: 5, countryOrIana: 6, ianaZone: 7
};

function rankEntry(entry, q) {
  const { names } = entry;
  if (names.some((n) => n === q)) return RANK.cityExact;
  const abbr = tzAbbr(entry.c.tz).toLowerCase();
  if (abbr === q) return RANK.abbrExact;
  if (names.some((n) => n.startsWith(q))) return RANK.cityPrefix;
  if (q.length >= 2 && abbr.startsWith(q)) return RANK.abbrPrefix;
  if (names.some((n) => n.includes(' ' + q))) return RANK.cityWord;
  if (q.length >= 3 && names.some((n) => n.includes(q))) return RANK.cityIncludes;
  if (q.length >= 3 && ((entry.country && entry.country.includes(q)) || entry.iana.includes(q))) {
    return RANK.countryOrIana;
  }
  return -1;
}

// Cities and zones matching a query. Name matches rank first, then
// timezone abbreviation (IST, PDT), then country / zone id; ties are
// broken by population so "Paris" finds France before Texas. Zones not in
// the city catalog come last. An offset query ("+5:30") instead lists the
// biggest cities currently at that offset.
function searchCatalog(rawQuery) {
  const q = fold(rawQuery);
  if (!q) return [];
  const have = new Set(state.zones.map((z) => z.tz + '|' + z.city));
  const taken = (c) => have.has(c.tz + '|' + c.city);
  const now = new Date();

  const offset = parseOffsetQuery(rawQuery.trim().toLowerCase());
  if (offset !== null) {
    const atOffset = (list) => list
      .filter((e) => !taken(e.c) && tzOffsetMin(e.c.tz, now) === offset)
      .map((e) => e.c);
    const cities = atOffset(getCityIndex()).sort((a, b) => b.pop - a.pop);
    if (cities.length < MAX_RESULTS) cities.push(...atOffset(getIanaIndex()));
    return cities.slice(0, MAX_RESULTS);
  }

  const scored = [];
  for (const entry of getCityIndex()) {
    if (taken(entry.c)) continue;
    const rank = rankEntry(entry, q);
    if (rank >= 0) scored.push({ rank, c: entry.c });
  }
  scored.sort((a, b) => a.rank - b.rank || b.c.pop - a.c.pop || a.c.city.localeCompare(b.c.city));
  const out = scored.slice(0, MAX_RESULTS).map((s) => s.c);
  if (out.length < MAX_RESULTS) {
    const seenTz = new Set(out.map((c) => c.tz));
    const zones = [];
    for (const entry of getIanaIndex()) {
      if (taken(entry.c) || seenTz.has(entry.c.tz)) continue;
      const n = entry.names[0];
      if (n.startsWith(q) || (q.length >= 3 && (n.includes(q) || entry.iana.includes(q)))) {
        zones.push(entry.c);
      }
    }
    zones.sort((a, b) => a.city.localeCompare(b.city));
    out.push(...zones.slice(0, MAX_RESULTS - out.length));
  }
  return out;
}

function renderResults() {
  const q = state.query.trim();
  els.results.textContent = '';
  if (!q) {
    els.results.hidden = true;
    return;
  }
  const matches = searchCatalog(q);
  if (matches.length === 0) {
    els.results.hidden = true;
    return;
  }
  for (const c of matches) {
    const row = document.createElement('div');
    row.className = 'result';
    const city = document.createElement('span');
    city.className = 'r-city';
    city.textContent = c.city;
    const country = document.createElement('span');
    country.className = 'r-country';
    const abbr = displayAbbr(c);
    country.textContent = abbr ? c.country + ' · ' + abbr : c.country;
    row.append(city, country);
    row.addEventListener('click', () => addZone(c));
    els.results.appendChild(row);
  }
  els.results.hidden = false;
}

function setView(view) {
  if (state.view === view) return;
  state.view = view;
  save();
  renderControls();
  renderZones();
}

function setFmt12(fmt12) {
  if (state.fmt12 === fmt12) return;
  state.fmt12 = fmt12;
  save();
  renderControls();
  updateTimes();
}

// Drag-to-reorder (list view). While dragging, the row is moved live in
// the DOM as the pointer crosses row midpoints; on drop the new order is
// read back from the DOM (via data-index) into state and persisted.
let dragRow = null;

els.list.addEventListener('dragstart', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  dragRow = row;
  row.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', row.dataset.index);
});

els.list.addEventListener('dragover', (e) => {
  if (!dragRow) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const row = e.target.closest('.row');
  if (!row || row === dragRow) return;
  const rect = row.getBoundingClientRect();
  const after = e.clientY > rect.top + rect.height / 2;
  els.list.insertBefore(dragRow, after ? row.nextSibling : row);
});

els.list.addEventListener('drop', (e) => e.preventDefault());

els.list.addEventListener('dragend', () => {
  if (!dragRow) return;
  dragRow.classList.remove('dragging');
  dragRow = null;
  const order = [...els.list.querySelectorAll('.row')]
    .map((r) => Number(r.dataset.index));
  if (order.some((v, i) => v !== i)) {
    state.zones = order.map((i) => state.zones[i]);
    save();
  }
  renderZones();
});

els.btnList.addEventListener('click', () => setView('list'));
els.btnTiles.addEventListener('click', () => setView('tiles'));
els.btn12.addEventListener('click', () => setFmt12(true));
els.btn24.addEventListener('click', () => setFmt12(false));
els.input.addEventListener('input', () => {
  state.query = els.input.value;
  renderResults();
});

async function init() {
  const data = await store.get({ zones: DEFAULT_ZONES, fmt12: true, view: 'list' });
  state.zones = data.zones;
  state.fmt12 = data.fmt12;
  state.view = data.view;
  renderControls();
  renderZones();
  renderResults();
  const timer = setInterval(updateTimes, 1000);
  window.addEventListener('unload', () => clearInterval(timer));
}

init();
