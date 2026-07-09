# Privacy Policy — World Clock Chrome Extension

_Last updated: July 10, 2026_

## Summary

World Clock does not collect, store, transmit, sell, or share any user data. Period.

## Details

**No data collection.** The extension has no analytics, no telemetry, no ads, and no tracking of any kind. It does not collect personally identifiable information, location data, browsing history, user activity, or any other category of user data.

**No network requests.** The extension makes no network calls whatsoever. All time and timezone calculations happen locally in your browser using the timezone database built into Chrome (`Intl.DateTimeFormat`).

**Local preferences only.** The only data the extension stores is your own configuration:

- the list of time zones you have added,
- your chosen time format (12-hour or 24-hour),
- your chosen layout (list or tiles).

This is saved via `chrome.storage.sync`, which means it lives in your own browser profile and, if you are signed in to Chrome, is synced by Google across your devices like any other extension setting. The developer has no access to it, and it never leaves Google's Chrome sync infrastructure.

**No third parties.** No data is sold or transferred to third parties, used for purposes unrelated to the extension's single purpose (displaying world clocks), or used to determine creditworthiness or for lending purposes.

## Permissions

The extension requests a single permission, `storage`, used exclusively to save the preferences listed above.

## Contact

Questions about this policy: open an issue at https://github.com/greatmaxy/world-clock/issues
