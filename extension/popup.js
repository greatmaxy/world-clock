'use strict';

// Static city catalog (from the design prototype).
const CITIES = [
  { city: 'Mumbai', country: 'India', tz: 'Asia/Kolkata' },
  { city: 'Delhi', country: 'India', tz: 'Asia/Kolkata' },
  { city: 'Bengaluru', country: 'India', tz: 'Asia/Kolkata' },
  { city: 'San Francisco', country: 'USA', tz: 'America/Los_Angeles' },
  { city: 'Los Angeles', country: 'USA', tz: 'America/Los_Angeles' },
  { city: 'Seattle', country: 'USA', tz: 'America/Los_Angeles' },
  { city: 'Denver', country: 'USA', tz: 'America/Denver' },
  { city: 'Chicago', country: 'USA', tz: 'America/Chicago' },
  { city: 'New York', country: 'USA', tz: 'America/New_York' },
  { city: 'Toronto', country: 'Canada', tz: 'America/Toronto' },
  { city: 'São Paulo', country: 'Brazil', tz: 'America/Sao_Paulo' },
  { city: 'London', country: 'UK', tz: 'Europe/London' },
  { city: 'Paris', country: 'France', tz: 'Europe/Paris' },
  { city: 'Berlin', country: 'Germany', tz: 'Europe/Berlin' },
  { city: 'Amsterdam', country: 'Netherlands', tz: 'Europe/Amsterdam' },
  { city: 'Moscow', country: 'Russia', tz: 'Europe/Moscow' },
  { city: 'Dubai', country: 'UAE', tz: 'Asia/Dubai' },
  { city: 'Karachi', country: 'Pakistan', tz: 'Asia/Karachi' },
  { city: 'Dhaka', country: 'Bangladesh', tz: 'Asia/Dhaka' },
  { city: 'Singapore', country: 'Singapore', tz: 'Asia/Singapore' },
  { city: 'Hong Kong', country: 'China', tz: 'Asia/Hong_Kong' },
  { city: 'Shanghai', country: 'China', tz: 'Asia/Shanghai' },
  { city: 'Seoul', country: 'South Korea', tz: 'Asia/Seoul' },
  { city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo' },
  { city: 'Sydney', country: 'Australia', tz: 'Australia/Sydney' },
  { city: 'Melbourne', country: 'Australia', tz: 'Australia/Melbourne' },
  { city: 'Auckland', country: 'New Zealand', tz: 'Pacific/Auckland' },
  { city: 'Honolulu', country: 'USA', tz: 'Pacific/Honolulu' },
  { city: 'Anchorage', country: 'USA', tz: 'America/Anchorage' },
  { city: 'Mexico City', country: 'Mexico', tz: 'America/Mexico_City' },
  { city: 'Lagos', country: 'Nigeria', tz: 'Africa/Lagos' },
  { city: 'Nairobi', country: 'Kenya', tz: 'Africa/Nairobi' },
  { city: 'Johannesburg', country: 'South Africa', tz: 'Africa/Johannesburg' },
  { city: 'Istanbul', country: 'Turkey', tz: 'Europe/Istanbul' },
  { city: 'UTC', country: 'Coordinated Universal Time', tz: 'UTC' },
  { city: 'GMT', country: 'Greenwich Mean Time', tz: 'Etc/GMT' }
];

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

function zoneOffsetMin(tz, now) {
  const loc = new Date(now.toLocaleString('en-US', { timeZone: tz }));
  const here = new Date(now.toLocaleString('en-US'));
  return Math.round((loc - here) / 60000 / 5) * 5;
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

// Match against city, timezone abbreviation (UTC, IST, PDT…), country,
// and the IANA zone id. City/abbreviation prefix matches rank first so
// e.g. "GMT" surfaces the GMT entry above zones whose offset name
// merely contains "GMT+…".
function searchCatalog(q) {
  const have = new Set(state.zones.map((z) => z.city));
  const scored = [];
  for (const c of CITIES) {
    if (have.has(c.city)) continue;
    const city = c.city.toLowerCase();
    const abbr = tzAbbr(c.tz).toLowerCase();
    const country = c.country.toLowerCase();
    const iana = c.tz.toLowerCase().replace(/[_/]/g, ' ');
    let rank;
    if (city === q || abbr === q) rank = 0;
    else if (city.startsWith(q) || abbr.startsWith(q)) rank = 1;
    else if (city.includes(q) || abbr.includes(q)) rank = 2;
    else if (country.includes(q) || iana.includes(q)) rank = 3;
    else continue;
    scored.push({ rank, c });
  }
  scored.sort((a, b) => a.rank - b.rank);
  return scored.slice(0, 5).map((s) => s.c);
}

function renderResults() {
  const q = state.query.trim().toLowerCase();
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
