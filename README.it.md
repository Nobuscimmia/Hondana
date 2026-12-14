<div align="center">

<img src="docs/logo.png" width="110" alt="Logo di Hondana">

# Hondana 本棚

**La tua libreria, sempre con te.**
Il tracker per la collezione di manga, comics americani, fumetti italiani e
libri, su Windows e Android.

[English](README.md) · **Italiano**

[**⬇ Scarica per Windows e Android**](../../releases/latest) · [Come si installa](#scaricare-e-installare)

![Versione](https://img.shields.io/badge/versione-1.2.0-A66BFF)
![Electron](https://img.shields.io/badge/Electron-37-47848F?logo=electron&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor&logoColor=white)
![Piattaforme](https://img.shields.io/badge/piattaforme-Windows%20%7C%20Android-444)
![Test](https://img.shields.io/badge/test-64%20verdi-2EA043)
![Dipendenze](https://img.shields.io/badge/moduli%20nativi-nessuno-444)

<img src="docs/screenshots/home.jpg" width="900" alt="Panoramica di Hondana">

</div>

---

## Cos'è

Hondana (本棚, *scaffale*) tiene il conto di ogni volume che hai, che hai letto
o che ti manca. Una serie si aggiunge in pochi secondi: cercandola online,
fotografando una copertina o leggendo il codice a barre. L'app mette da sola
copertine, autori e numero di volumi, poi ti dice cosa leggere, quali numeri
ti mancano e quanto vale la collezione.

La libreria sta sul tuo dispositivo, in un semplice file JSON. Fra PC e
telefono può restare allineata tramite il Wi-Fi di casa o un account cloud
gratuito.

## Cosa sa fare

| | |
|---|---|
| 📚 **Quattro scaffali** | Manga, Comics USA, Fumetti italiani e Libri, ognuno con colore, icona e prezzo predefinito propri. |
| 🔎 **Aggiunta in pochi secondi** | Ricerca online gratuita su AniList, Google Books, OpenLibrary e Wikipedia (IT/EN). Copertina, autori, numero di volumi, stato e trama arrivano da soli. |
| 📷 **Aggiunta rapida con foto** | Fotografi una copertina (webcam, file, trascinamento, incolla) e un'AI (Gemini gratis, oppure Claude) legge serie e numero. Poi l'app cerca la copertina vera di quel volume su MangaDex, Google Books, OpenLibrary o Comic Vine. |
| ▦ **Codice a barre** | Con l'ISBN arrivano dati e copertina di quell'edizione. Dai codici da edicola (977 + estensione a 5 cifre) legge il numero dell'albo e ricorda la testata. ZXing su PC, Google ML Kit sul telefono. |
| 🔢 **Griglia dei volumi** | Un clic passa da *posseduto → letto → mancante*, Maiusc+clic per un intervallo, e si possono scrivere intervalli come `1-12, 15`. Ogni volume può avere prezzo, data, note, valore, prestito e altre versioni (*Regular / Variant / Limited*). |
| 🛒 **Liste** | *Da leggere*, *Mancanti* (la lista della spesa con il costo stimato, condivisibile), *Wishlist*, *Uscite* (prossimo numero e cadenza) e *Prestiti* (chi ha un tuo volume e da quanto). |
| 📈 **Statistiche e valore** | Acquisti mese per mese, spesa per tipo, percentuale letta, editori più presenti, diario di lettura con obiettivo annuale e valore di mercato con stima facoltativa dagli annunci eBay Italia. |
| 🔄 **PC ↔ telefono** | **Via Wi-Fi**: si abbinano con un QR, senza internet né account. **Nel cloud**: un account Supabase gratuito, con aggiornamenti in tempo reale e i dati di ogni utente protetti. Si possono usare insieme. |
| 💾 **I tuoi dati, i tuoi file** | Un JSON semplice, la cartella delle copertine e un backup automatico al giorno (14 giorni). Backup completo `.hondana`, export CSV, import da Excel/CSV. |
| 🎨 **Grafica moderna** | Tema scuro, chiaro o di sistema, scorciatoie (`Ctrl+K` cerca, `Ctrl+N` nuova serie) e una versione per telefono con il pulsante della fotocamera al centro. |

## Schermate

<table>
  <tr>
    <td colspan="2"><img src="docs/screenshots/series.jpg" alt="Scheda della serie con la griglia dei volumi"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Scheda della serie</b>: anelli posseduti/letti, spesa, prestiti e griglia dei volumi</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/library.jpg" alt="Libreria"></td>
    <td><img src="docs/screenshots/stats.jpg" alt="Statistiche"></td>
  </tr>
  <tr>
    <td align="center"><b>Libreria</b>: scaffali, filtri e ordinamento</td>
    <td align="center"><b>Statistiche</b>: spesa, valore e acquisti</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/missing.jpg" alt="Mancanti"></td>
    <td align="center">
      <img src="docs/screenshots/m_home.jpg" width="47%" alt="Home su Android">
      <img src="docs/screenshots/m_series.jpg" width="47%" alt="Scheda serie su Android">
    </td>
  </tr>
  <tr>
    <td align="center"><b>Mancanti</b>: la lista della spesa col costo stimato</td>
    <td align="center"><b>Su Android</b>: la stessa app, impaginata per il telefono</td>
  </tr>
</table>

## Scaricare e installare

L'ultima versione si scarica dalla pagina **[Releases](../../releases/latest)**.

### Windows 10 / 11

1. Scarica **`HondanaSetup-<versione>.exe`**.
2. Aprilo. L'installer non ha la firma digitale, quindi Windows può mostrare
   *«PC protetto da Windows»*: clicca **Ulteriori informazioni → Esegui comunque**.
3. Segui la procedura (in italiano o in inglese). **Non servono i permessi
   di amministratore**: Hondana si installa solo per il tuo utente.
4. Apri **Hondana** dal menu Start o dall'icona sul desktop.

Per aggiornare basta lanciare il nuovo installer sopra il vecchio. La
disinstallazione non cancella mai la libreria, che resta in `%APPDATA%\Hondana`.

### Android 7.0 o successivo

1. Scarica **`Hondana-<versione>.apk`** sul telefono (o copialo lì).
2. Aprilo. La prima volta Android chiede di **consentire le installazioni da
   questa fonte** (il browser o il gestore file): attivalo e torna indietro.
3. Tocca **Installa**. Se compare l'avviso di Play Protect, ignoralo: l'app
   non è sul Play Store, quindi Google non la conosce.

### Collegare PC e telefono

- **Via Wi-Fi (il modo più semplice):** sul PC apri **Telefono via Wi-Fi**
  nella barra a sinistra e attivalo: compare un QR. Sul telefono vai in
  **Altro → PC via Wi-Fi** e inquadralo. La prima volta Windows chiede se
  permettere a Hondana di usare la rete: scegli **Consenti** (rete privata).
- **Nel cloud:** crea un account in **Account** su tutti e due i dispositivi,
  con la stessa email.

### Chiavi facoltative

In **Impostazioni** puoi aggiungere chiavi gratuite per avere funzioni in più.
Restano sul dispositivo e non finiscono mai nel cloud né nei backup.

| Chiave | Per |
|---|---|
| Google Gemini (gratis) o Claude | leggere le copertine dalle foto |
| Google Books (gratis) | ricerca per ISBN più affidabile |
| Comic Vine (gratis) | copertine di comics e albi Bonelli |
| Sviluppatore eBay (gratis) | stima del valore di mercato |

## Com'è fatta

```
main.cjs, preload.cjs   processo principale Electron: file, copertine, server Wi-Fi, proxy di rete
ai.cjs                  riconoscimento delle foto (Gemini / Claude, risposta strutturata)
app/
├── index.html, css/    l'interfaccia (moduli ES in JavaScript puro, niente framework)
├── js/core/            logica pura con i test: modello, sync, lansync, codici a barre, import
├── js/views/           pagine: home, libreria, serie, aggiunta rapida, statistiche, Wi-Fi, account…
├── js/cloud.js         accesso, sincronizzazione e tempo reale con Supabase
├── js/lan.js           sincronizzazione PC ↔ telefono sulla rete di casa
└── js/platform-android.js   adattatore Capacitor (file, rete nativa, ML Kit, condivisione)
android/                progetto Capacitor 8 (www = app/ senza CSP)
supabase/schema.sql     tabelle del cloud, regole per utente, archivio delle copertine
```

**Nessun modulo nativo:** la stessa cartella `app/` gira in Electron su
Windows e nel WebView di Android.

## Sviluppo

```powershell
npm install
npm start                 # avvia l'app per PC
npm test                  # 64 test sulla logica
npm run build:installer   # electron-builder + Inno Setup → dist/HondanaSetup-<versione>.exe
npm run build:android     # copia app/ in www/ e sincronizza Capacitor, poi compila in android/
```

Variabili utili: `HONDANA_PROFILE=x` (cartella dati separata),
`HONDANA_DEMO=1` (libreria di esempio), `HONDANA_ROUTE=/stats`,
`HONDANA_SHOT=file.png` (screenshot ed esce), `HONDANA_SIZE=390x844`
(impaginazione da telefono). Le prove complete sono in `tools/`.

**Attivare il cloud (una volta sola):** crea un progetto gratuito su
supabase.com, esegui `supabase/schema.sql` nell'editor SQL, poi metti il
Project URL e la chiave *publishable* in `app/js/cloud-config.js` (oppure in
Account → Server dentro l'app). Non usare mai la chiave *service_role*.

---

<div align="center">
<sub>© 2026 Nobuscimmia. Tutti i diritti riservati.</sub>
</div>
