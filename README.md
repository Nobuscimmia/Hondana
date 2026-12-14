<div align="center">

<img src="docs/logo.png" width="110" alt="Hondana logo">

# Hondana 本棚

**Your bookshelf, always with you.**
A collection tracker for manga, American comics, Italian *fumetti* and books,
for Windows and Android.

**English** · [Italiano](README.it.md)

[**⬇ Download for Windows & Android**](../../releases/latest) · [How to install](#download--install)

![Version](https://img.shields.io/badge/version-1.2.0-A66BFF)
![Electron](https://img.shields.io/badge/Electron-37-47848F?logo=electron&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor&logoColor=white)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20Android-444)
![Tests](https://img.shields.io/badge/tests-64%20passing-2EA043)
![Dependencies](https://img.shields.io/badge/native%20modules-none-444)

<img src="docs/screenshots/home.jpg" width="900" alt="Hondana overview">

</div>

---

## What it is

Hondana (本棚, *bookshelf*) keeps track of every volume you own, have read or
are still missing. Add a series in seconds by searching online, take a photo
of a cover or scan a barcode. The app fills in covers, authors and the number
of volumes, then tells you what to read next, which issues are missing and
how much your collection is worth.

Your library lives on your device as plain JSON. It can stay in sync between
PC and phone through your home Wi-Fi or a free cloud account.

> The interface is in Italian. It was built for Italian collectors, with
> Italian publishers, prices in euros and newsstand barcodes.

## Highlights

| | |
|---|---|
| 📚 **Four shelves** | Manga, American comics, Italian *fumetti* and books, each with its own colour, icon and default price. |
| 🔎 **Add in seconds** | Free online search on AniList, Google Books, OpenLibrary and Wikipedia (IT/EN). Cover, authors, volume count, status and plot fill in by themselves. |
| 📷 **Quick add by photo** | Take a picture of a cover (webcam, file, drag & drop, paste) and an AI (Gemini for free, or Claude) reads the series and number. The app then finds that volume's real cover on MangaDex, Google Books, OpenLibrary or Comic Vine. |
| ▦ **Barcode scanner** | ISBNs give you the data and cover of that exact edition. Newsstand codes (977 + 5-digit add-on) read the issue number and remember the title. ZXing on PC, Google ML Kit on the phone. |
| 🔢 **Volume grid** | Click to cycle *owned → read → missing*, Shift+click for ranges, and type ranges like `1-12, 15`. Each volume can store price, date, notes, value, a loan and extra versions (*Regular / Variant / Limited*). |
| 🛒 **Lists** | *To read*, *Missing* (a shopping list with estimated cost, shareable), *Wishlist*, *Releases* (next issue and frequency) and *Loans* (who has your volume, and for how long). |
| 📈 **Statistics & value** | Purchases month by month, spending by type, percentage read, top publishers, reading diary with a yearly goal, and market value with optional eBay Italy estimates. |
| 🔄 **PC ↔ phone sync** | **Over Wi-Fi**: pair with a QR code, no internet or account needed. **In the cloud**: a free Supabase account with real-time updates and per-user row-level security. Both can work together. |
| 💾 **Your data, your files** | Plain JSON plus a covers folder and a daily automatic backup (14 days). Full `.hondana` backups, CSV export, Excel/CSV import. |
| 🎨 **Modern UI** | Dark, light or system theme, keyboard shortcuts (`Ctrl+K` search, `Ctrl+N` new series) and a mobile layout with a central camera button. |

## Screenshots

<table>
  <tr>
    <td colspan="2"><img src="docs/screenshots/series.jpg" alt="Series page with the volume grid"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Series page</b>: owned / read rings, spending, loans and the volume grid</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/library.jpg" alt="Library"></td>
    <td><img src="docs/screenshots/stats.jpg" alt="Statistics"></td>
  </tr>
  <tr>
    <td align="center"><b>Library</b>: shelves, filters and sorting</td>
    <td align="center"><b>Statistics</b>: spending, value and purchases</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/missing.jpg" alt="Missing issues"></td>
    <td align="center">
      <img src="docs/screenshots/m_home.jpg" width="47%" alt="Android home">
      <img src="docs/screenshots/m_series.jpg" width="47%" alt="Android series page">
    </td>
  </tr>
  <tr>
    <td align="center"><b>Missing</b>: the shopping list with estimated cost</td>
    <td align="center"><b>On Android</b>: same app, phone layout</td>
  </tr>
</table>

## Download & install

Get the latest version from the **[Releases](../../releases/latest)** page.

### Windows 10 / 11

1. Download **`HondanaSetup-<version>.exe`**.
2. Run it. The installer is not code-signed, so Windows may show
   *"Windows protected your PC"*: click **More info → Run anyway**.
3. Follow the wizard (Italian or English). **No administrator rights** are
   needed: Hondana installs for your user only.
4. Open **Hondana** from the Start menu or the desktop shortcut.

To update, run the new installer over the old one. Uninstalling never
deletes your library, which stays in `%APPDATA%\Hondana`.

### Android 7.0+

1. Download **`Hondana-<version>.apk`** on the phone (or copy it there).
2. Open it. The first time, Android asks to **allow installs from this
   source** (your browser or file manager): turn it on and go back.
3. Tap **Install**. Ignore the Play Protect warning, if any: the app is not
   on the Play Store, so Google doesn't know it.

### Connecting PC and phone

- **Over Wi-Fi (easiest):** on the PC, open **Telefono via Wi-Fi** in the
  sidebar and turn it on: a QR code appears. On the phone, go to
  **Altro → PC via Wi-Fi** and scan it. The first time, Windows asks
  whether to allow Hondana on the network: choose **Allow** (private network).
- **In the cloud:** create an account in **Account** on both devices with
  the same email.

### Optional keys

In **Impostazioni** (Settings) you can add free keys for extra features.
They stay on the device and never go to the cloud or into backups.

| Key | For |
|---|---|
| Google Gemini (free) or Claude | reading covers from photos |
| Google Books (free) | more reliable ISBN search |
| Comic Vine (free) | covers of comics and Bonelli issues |
| eBay developer (free) | market value estimates |

## How it's built

```
main.cjs, preload.cjs   Electron main process: files, covers, Wi-Fi server, network proxy
ai.cjs                  photo recognition (Gemini / Claude, structured output)
app/
├── index.html, css/    the UI (vanilla JS ES modules, no framework)
├── js/core/            pure logic, unit-tested: model, sync, lansync, barcode, importing
├── js/views/           pages: home, library, series, quick add, stats, Wi-Fi, account…
├── js/cloud.js         Supabase auth, sync and real-time
├── js/lan.js           PC ↔ phone sync over the local network
└── js/platform-android.js   Capacitor adapter (files, native HTTP, ML Kit, share)
android/                Capacitor 8 project (www = app/ without CSP)
supabase/schema.sql     cloud tables, row-level security, storage bucket
```

**No native modules:** the same `app/` folder runs in Electron on Windows and
in the Android WebView.

## Development

```powershell
npm install
npm start                 # run the desktop app
npm test                  # 64 unit tests on the core logic
npm run build:installer   # electron-builder + Inno Setup → dist/HondanaSetup-<version>.exe
npm run build:android     # copy app/ to www/ and sync Capacitor, then build in android/
```

Useful variables: `HONDANA_PROFILE=x` (separate data folder),
`HONDANA_DEMO=1` (sample library), `HONDANA_ROUTE=/stats`,
`HONDANA_SHOT=file.png` (screenshot and exit), `HONDANA_SIZE=390x844`
(phone layout). End-to-end scripts are in `tools/`.

**Cloud setup (once):** create a free project on supabase.com, run
`supabase/schema.sql` in the SQL editor, then put the Project URL and the
*publishable* key in `app/js/cloud-config.js` (or in Account → Server inside
the app). Never use the *service_role* key.

---

<div align="center">
<sub>© 2026 Nobuscimmia. All rights reserved.</sub>
</div>
