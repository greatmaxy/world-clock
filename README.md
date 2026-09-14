# Handoff: World Clock — Chrome Extension Popup (Option 1a "Ledger")

## Overview
A Chrome extension (Manifest V3) whose toolbar-icon popup shows a list of saved time zones as live clocks. Users can search cities to add zones, remove zones, toggle 12h/24h format, and switch between a list view and a 2-column tile view. Each zone shows a day/night indicator and its offset relative to the user's local time.

## About the Design Files
The files in this bundle are **design references created in HTML** — an interactive prototype showing the intended look and behavior, not production code to copy directly. The task is to **build a real Chrome extension (Manifest V3)** that recreates this design: an `action` popup built with plain HTML/CSS/JS (or a small framework if preferred). Persist the user's zones and format preference in `chrome.storage.sync`.

Note: the design file also contains two other explored variants (1b dark tiles, 1c daylight bars). **Implement only Option 1a** — the first card, titled "World Clock". Ignore sections `#1b` and `#1c`.

## Fidelity
**High-fidelity.** Colors, typography, spacing, and interactions are final. Recreate pixel-perfectly.

## Chrome Extension Structure
```
manifest.json      — MV3, "action": { "default_popup": "popup.html" }, permissions: ["storage"]
popup.html         — the UI below
popup.css / popup.js
```
No background service worker needed. No host permissions. All time math uses the built-in `Intl.DateTimeFormat` with IANA `timeZone` — no network calls.

## The Popup Screen
- **Width**: 340px fixed (popup body). Height: auto (header + search + 6 rows ≈ 480px).
- **Background**: `#fdfcfa`. Card corners are irrelevant in a real popup (Chrome chrome handles it).
- **Font stack**: `Helvetica, Arial, system-ui, sans-serif`. Times use `ui-monospace, Menlo, monospace` with `font-variant-numeric: tabular-nums`.

### Header row (padding 14px 16px 10px)
- Title "World Clock" — 13px / 700, letter-spacing 0.02em, color `#1f1c18`. Flex row, space-between.
- Right side: two segmented controls, 6px apart, each: container `background:#efeae3; border-radius:7px; padding:2px`, buttons `border-radius:5px; padding:3px 8px; font-size:10.5px; font-weight:700`.
  - **View toggle**: ☰ (list) / ▦ (tiles) — use proper icons (list / grid) in production.
  - **Format toggle**: `12h` / `24h`.
  - Active segment: `background:#d97a33; color:#fff`. Inactive: transparent, color `#97897a`.

### Search (padding 0 16px 8px, position:relative)
- Input: full width, `border:1px solid #e4ddd3; border-radius:8px; padding:8px 10px; font-size:12px; color:#1f1c18; background:#fff`. Placeholder "Search city to add…". Focus: border `#d97a33`.
- Results dropdown: absolutely positioned under the input (left/right 16px, top 38px), `background:#fff; border:1px solid #e4ddd3; border-radius:8px; box-shadow:0 8px 20px rgba(31,28,24,0.12); z-index:20`. Max 5 results. Each row: padding 8px 12px, city name 12px/600 `#1f1c18` left, country 10.5px `#97897a` right, hover background `#faf3ec`. Click adds the zone and clears the query. Exclude already-added cities.

### List view (default)
Each zone row (padding 11px 16px, top border `#f1ece4`, hover bg `#faf7f2`), flex row, gap 10px, aligned center:
1. **Day/night dot** — 8px circle. Day (06:00–17:59 local to that zone): `#e0a13c`. Night: `#7d84c9`.
2. **City block** (flex:1): city name 13px/600 `#1f1c18`; below it 10.5px `#97897a`: `{offset} · {Day|Night}` e.g. "+12:30h · Night". Offset is relative to the viewer's local time, format `+5:30h`, `−8h`, or "Same as you".
3. **Time**: 21px / 500 monospace `#1f1c18`, with AM/PM meridiem as separate 10px/700 `#d97a33` suffix (12h mode only).
4. **Remove ×** button: no border/bg, color `#cbc0b1`, 14px, hover `#b2431e`.

### Tile view
2-column CSS grid, gap 10px, padding 8px 16px 14px. Each tile: `background:#fff; border:1px solid #eee7dc; border-radius:10px; padding:11px 12px 9px`, hover border `#e3c9ae`. Column of gap 5px:
- Row 1: dot (7px) + city 11.5px/600 (ellipsis on overflow), remove × right-aligned (13px, `#cbc0b1`→hover `#b2431e`).
- Row 2: time 19px/500 monospace + meridiem 9.5px/700 `#d97a33`.
- Row 3: `{offset} · {Day|Night}` 9.5px `#97897a`.

### Footer (padding 9px 16px, top border `#f1ece4`)
Flex space-between, 10.5px: left `Local · 4:32 PM` in `#97897a`; right `{n} zones` in `#d97a33` / 600.

## Interactions & Behavior
- **Live clocks**: re-render every second (`setInterval` 1000ms; clear on popup close).
- **12h/24h toggle**: instant re-render; 12h splits meridiem into the small orange suffix; 24h shows e.g. `16:32` with no suffix.
- **List/tiles toggle**: instant swap, no animation.
- **Add**: typing filters a static city catalog (name or country substring, case-insensitive); click a result → append zone, clear query, close dropdown.
- **Remove**: click × → remove immediately (no confirm).
- No empty-state was designed; if all zones are removed, show the search input as the affordance to add.

## State Management
- `zones: {city, country, tz}[]` — persist to `chrome.storage.sync` on every change; load on popup open.
- `fmt12: boolean` — persist likewise. Default `true`.
- `view: 'list' | 'tiles'` — persist likewise. Default `'list'`.
- `query: string` — ephemeral.
- Derived per zone each tick via `Intl.DateTimeFormat` with `{ timeZone: tz }`: formatted time, hour (for day/night: 6–17 = day), offset vs. local.

### Default zones (first install)
Mumbai (Asia/Kolkata), San Francisco (America/Los_Angeles), New York (America/New_York), London (Europe/London), Tokyo (Asia/Tokyo), Sydney (Australia/Sydney).

### City catalog
`extension/cities.js` is **generated** by `tools/build-cities.mjs` from the GeoNames `cities15000` dump (data © [GeoNames](https://www.geonames.org), CC BY 4.0): every city with population ≥ 100,000 plus every national capital, ~5,900 entries with IANA zones, populations and search aliases (Bombay → Mumbai, Saigon → Ho Chi Minh City, NYC, …). To refresh it:

```
curl -sSLO https://download.geonames.org/export/dump/cities15000.zip && unzip cities15000.zip
curl -sSLO https://download.geonames.org/export/dump/countryInfo.txt
node tools/build-cities.mjs cities15000.txt countryInfo.txt
```

Search also falls back to **every IANA zone the browser knows** (`Intl.supportedValuesOf('timeZone')`), so zones without a catalog city (Pacific/Chatham, Australia/Eucla, Pacific/Kiritimati…) are addable by name, and an **offset query** such as `+5:30`, `-8` or `UTC+1` lists the largest cities currently at that offset. Results are ranked name match → zone abbreviation → country / zone id, ties broken by population.

## Design Tokens
Colors:
- Background `#fdfcfa`; row hover `#faf7f2`; dropdown hover `#faf3ec`
- Text primary `#1f1c18`; secondary `#97897a`; muted controls `#cbc0b1`
- Accent (warm orange) `#d97a33`; destructive hover `#b2431e`
- Borders: `#f1ece4` (row dividers), `#e4ddd3` (input/dropdown), `#eee7dc` (tiles), `#e3c9ae` (tile hover)
- Segmented control track `#efeae3`
- Day dot `#e0a13c`; night dot `#7d84c9`

Type scale: 21/19px mono (times), 13px/700 (title), 13px/600 (city), 12px (input), 10.5px (meta, footer, segments), 10/9.5px/700 (meridiem).
Radii: 8px (input, dropdown), 7px (segment track), 5px (segment button), 10px (tiles). Shadow: `0 8px 20px rgba(31,28,24,0.12)` (dropdown only).

## Assets
None. The ☰/▦ glyphs are placeholders — use real list/grid SVG icons. An extension icon (16/48/128px) must be created separately.

## Files
- `Timezone Popup.dc.html` — interactive prototype (open in a browser; requires `support.js` alongside). Option 1a is the first card. Full working logic is in the `<script>` class: live clock tick, offset calc, day/night, search, toggles.
- `support.js` — prototype runtime, reference only; not part of the extension.
