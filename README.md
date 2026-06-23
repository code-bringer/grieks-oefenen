# Grieks Oefenen — Klas 1

Een statische web-app om Griekse woordjes (klas 1) te oefenen. Grieks → Nederlands,
je typt de betekenis. Met slim herhalen (spaced repetition), punten, niveaus, badges,
confetti en statistieken. Werkt op de Chromebook én op de telefoon, en offline.

## Functies

- **Twee modi**
  - 🧠 **Leren** — spaced repetition (Leitner). De app kiest de woorden die je moet herhalen,
    net als het potloodstreepjes-systeem uit de woordenlijst, en plant ze over twee weken.
  - 🎯 **Oefenen** — willekeurige ronde uit je selectie.
- **Stof kiezen** — per kwartaal (K2 = 1A–1D, K3 = 2A–2B, K4 = 2C, 2D, 3A) of per losse groep.
  Filter op **alleen basiswoorden**.
- **Slim nakijken** — accepteert elke geldige betekenis, negeert accenten/hoofdletters
  en kleine typefouten (bijv. *slaf* → *slaaf*).
- **Gamification** — XP, niveaus, reeks (streak), dagen-op-rij, badges en confetti.
- **Statistieken** — nauwkeurigheid, beheersing per groep, 14-daagse historie, badges.
- **Back-up** — exporteer/importeer je voortgang als JSON (handig bij wisselen van apparaat).
- **PWA / offline** — installeerbaar en bruikbaar zonder internet.

Alle gegevens staan in `localStorage` van de browser; er is geen server.

## Lokaal bekijken

Vanwege de service worker en `fetch` moet je het via een webserver openen (niet als `file://`):

```bash
# Python 3
python -m http.server 8000
# of Node
npx serve .
```

Ga daarna naar <http://localhost:8000>.

## Publiceren op GitHub Pages

1. Maak een repo en push deze map (inclusief `.nojekyll`).
2. **Settings → Pages → Build and deployment**: source = *Deploy from a branch*,
   branch = `main`, map = `/ (root)`.
3. Na een minuut staat de app op `https://<gebruiker>.github.io/<repo>/`.

## Bestanden

| Bestand | Wat |
|---|---|
| `index.html` | App-shell |
| `css/styles.css` | Stijl/animaties |
| `js/data.js` | **De woordenlijst** (bron) |
| `js/app.js` | Logica: quiz, SRS, gamification, statistieken |
| `manifest.webmanifest`, `sw.js`, `icon.svg` | PWA / offline |

## Woorden aanpassen

Alle woorden staan in [`js/data.js`](js/data.js). Elk woord:

```js
{ gr: "ὁ δοῦλος", info: "+ gen.", nl: "slaaf", grp: "1A", basic: true,
  also: ["3A"], ex: "voorbeeldzin of opmerking" }
```

- `nl` mag meerdere betekenissen bevatten, gescheiden door komma's — elke betekenis wordt goedgekeurd.
- `also` = groepen waarin het woord als herhaling terugkomt.
- `basic: true` = basiswoord (voor élk proefwerk).

> **Let op:** of een woord *dikgedrukt* (basiswoord) is, kon niet 100% betrouwbaar uit de
> PDF worden gehaald. Controleer de `basic`-vlaggen desgewenst tegen de originele lijst.
