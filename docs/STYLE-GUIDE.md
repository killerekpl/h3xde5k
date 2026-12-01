# H3XDE5K UI — notatka techniczna / style guide

> Wklej ten plik na start nowego projektu i dopisz: **„Zbuduj aplikację X w tym stylu”**.
> Opisuje wygląd, tokeny, komponenty i architekturę aplikacji H3XDE5K (Electron, Windows).

---

## 1. Klimat w jednym zdaniu
Ciemny, **terminalowy i lekko cyberpunkowy** pulpit operatora. Jeden kolor fosforu (akcent) na prawie czarnym tle. Ostre kąty, cienkie ramki, monospace wszędzie, a do tego kilka „żywych” detali: mrugający kursor, zegar z sekundami, linie skanowania, poświata na hover.

**Zasady:**
- **Zero zaokrągleń** (`border-radius: 0`) i zero cieni „materialowych”. Głębię dają kolejne odcienie tła paneli i ramki 1 px.
- **Jeden akcent** (`--acc`) do akcji, zaznaczeń i nagłówków, plus **drugi akcent** (`--acc2`) do danych (IP, temperatury, kod). `--warn` służy tylko do ostrzeżeń i cytatów.
- **Zaznaczenie = inwersja**, jak w terminalu: tło w kolorze akcentu, tekst prawie czarny (`--ink`).
- Teksty interfejsu krótkie, **UPPERCASE z odstępami liter** w nagłówkach i przyciskach. Treść pisana małymi literami w stylu CLI („> pomiar w toku…”, „sync 12:39 · next 4:56”).
- Bez emoji i bez gradientowych plam. Ikony to tylko **inline SVG z obrysem** (stroke 1.6–2, `currentColor`).
- Każdy panel ma numer: `[01] POGODA`, `[02] SIEĆ`, `[03] RSS`…

---

## 2. Typografia
| Rola | Krój | Waga | Rozmiar |
|---|---|---|---|
| Wszystko (UI, treść) | **JetBrains Mono** | 400 / 500 / 700 | 13 px bazowo, 11 px etykiety, 10–10.5 px chipy |
| Nagłówki paneli, liczby „hero”, przyciski główne | **Chakra Petch** | 500 / 700 | 13 px nagłówki (letter-spacing 2px), 20–56 px liczby |

- Fonty dołączone **lokalnie** z npm `@fontsource/jetbrains-mono` i `@fontsource/chakra-petch`, w podzbiorach `latin` i `latin-ext` (polskie znaki), z `unicode-range`. Aplikacja nie korzysta z Google Fonts, więc działa offline.
- Duże liczby (temperatura, IP, wyniki) mają `text-shadow: 0 0 16px <glow>`.

---

## 3. Tokeny kolorów (CSS custom properties)
Motyw przełączasz atrybutem `<html data-theme="…">`, a wszystkie kolory komponentów biorą się wyłącznie z tych zmiennych.

```css
:root,[data-theme="matrix"]{
  --acc:#3dff9a; --acc2:#34e0e8; --warn:#ffb43d;
  --bg:#05070a; --bg-deep:#030405; --strip:#070b0e; --panel:#0a0f13; --panel-h:#0c1418; --well:#05080a; --hover:#0f1a16;
  --line:#1a2f26; --line-soft:#111d18; --line-strong:#1f3d31;
  --text:#c9f5de; --text-hi:#e9fff4; --muted:#6f8c81; --muted2:#8aa39a; --ink:#04110a;
}
[data-theme="blood"]{ --acc:#ff4458; --acc2:#ff9e5e; --warn:#ffd166;
  --bg:#080405; --bg-deep:#040203; --strip:#0d0607; --panel:#12090b; --panel-h:#180c0f; --well:#0a0506; --hover:#221014;
  --line:#3a1a1f; --line-soft:#22100f; --line-strong:#552229;
  --text:#f6d3d7; --text-hi:#fff0f2; --muted:#a3797e; --muted2:#bd9499; --ink:#1a0306; }
[data-theme="ice"]{ --acc:#4db2ff; --acc2:#8af3ff; --warn:#ffc069;
  --bg:#04070c; --bg-deep:#020408; --strip:#060b12; --panel:#091019; --panel-h:#0c1520; --well:#050a11; --hover:#0f1b2b;
  --line:#192a40; --line-soft:#0f1a28; --line-strong:#233a5a;
  --text:#d0e3f8; --text-hi:#eef6ff; --muted:#7489a5; --muted2:#93a8c2; --ink:#021022; }
[data-theme="amber"]{ --acc:#ffa33a; --acc2:#ffd76b; --warn:#ff6b6b;
  --bg:#080604; --bg-deep:#040302; --strip:#0d0a06; --panel:#120d08; --panel-h:#18110a; --well:#0a0705; --hover:#22180e;
  --line:#3a2a19; --line-soft:#21180e; --line-strong:#553b20;
  --text:#f6e2ca; --text-hi:#fff6ea; --muted:#a3896d; --muted2:#bda488; --ink:#1a0d00; }
[data-theme="neon"]{ --acc:#ff4fd8; --acc2:#3df0ff; --warn:#ffd23d;
  --bg:#070409; --bg-deep:#040205; --strip:#0c060e; --panel:#110913; --panel-h:#170c1a; --well:#09050b; --hover:#211026;
  --line:#331b3b; --line-soft:#1d1022; --line-strong:#4b2557;
  --text:#efd5f7; --text-hi:#fcf0ff; --muted:#9a7fa6; --muted2:#b59ac0; --ink:#1a0216; }
[data-theme="cyber"]{ --acc:#fcee0a; --acc2:#00e5ff; --warn:#ff5470;
  --bg:#070705; --bg-deep:#030302; --strip:#0c0c07; --panel:#10100a; --panel-h:#16150c; --well:#090905; --hover:#1f1d10;
  --line:#33301a; --line-soft:#1d1b0f; --line-strong:#4d4822;
  --text:#f3efc8; --text-hi:#fffde8; --muted:#9c9873; --muted2:#b8b38c; --ink:#141300; }
[data-theme="mono"]{ --acc:#e6e6e6; --acc2:#9ecbff; --warn:#ffb43d;
  --bg:#060606; --bg-deep:#030303; --strip:#0a0a0a; --panel:#0e0e0e; --panel-h:#141414; --well:#080808; --hover:#1c1c1c;
  --line:#2a2a2a; --line-soft:#191919; --line-strong:#3a3a3a;
  --text:#d6d6d6; --text-hi:#ffffff; --muted:#858585; --muted2:#a3a3a3; --ink:#0a0a0a; }
:root{
  --glow:color-mix(in srgb,var(--acc) 35%,transparent);
  --glow2:color-mix(in srgb,var(--acc2) 35%,transparent);
  --mono:'JetBrains Mono',ui-monospace,Consolas,monospace;
  --disp:'Chakra Petch','JetBrains Mono',sans-serif;
}
```

**Przepis na nowy motyw:** wybierz akcent i ustaw `--bg` / `--panel` jako prawie czarne z odrobiną jego barwy (jasność 2–8%). Ramki to ten sam odcień przy 10–25% jasności, a `--text` to bardzo jasny, lekko zabarwiony kolor. `--muted` musi mieć kontrast ≥ 4.5:1 względem `--panel`.

**Kolory semantyczne** (stałe, niezależne od motywu): kategorie `PL #ff7a88`, `WORLD #34e0e8`, `TECH #3dff9a`, `SPACE #b9a3ff`, `CYBER #ffb43d`. Ikony pogody: słońce `#ffb43d`, chmura `#a9b8b2`, deszcz `#34e0e8`.

---

## 4. Szkielet okna (od góry)
```
┌ titlebar 32px   ›_ BRAND // podtytuł user@host ............ [–][□][×] ┐  frameless, -webkit-app-region: drag
├ status 28px     [ONLINE] HOST x  IP x  PING x  CPU x  RAM x ... MOTYW ▾  DATA  12:40:24 ┤
├ launcher 42px   [SKRÓTY] [ikona VMware Alt+1] [MobaXterm Alt+2] ...       [+ DODAJ] ┤
├ grid (flex:1)   [01] panel | [03] panel | [04] panel | [05] panel        gap 8px, padding 8px ┤
└ cmd 28px        user@host:~$ ostatnia akcja jako komenda █ ......... podpowiedzi skrótów ┘
```
- Grid: `grid-template-columns: minmax(270px,320px) minmax(300px,1fr) minmax(170px,220px) minmax(340px,1.35fr)`. Kolumny z kilkoma panelami to `flex-direction: column; overflow-y:auto`.
- Całość mieści się w **100vh** bez przewijania strony. Przewijają się tylko listy wewnątrz paneli.
- **Skala:** `webContents.setZoomFactor()`. Przy pierwszym starcie liczona jako `min(workArea.w/1600, workArea.h/900)`, potem `Ctrl + / − / 0` i Ctrl + kółko. Laptop 1920×1080 przy skalowaniu 125% daje ~90%.
- Breakpointy `@media (max-width:1450px)` i `(1250px)` zwężają kolumny i chowają mniej ważne elementy paska statusu (`.hide-s`).

---

## 5. Komponenty (CSS-owe przepisy)

**Panel**
```css
.panel{background:var(--panel);border:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
.ph{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 6px 4px 10px;min-height:34px;
    border-bottom:1px solid var(--line);background:var(--panel-h)}
.ph-title{font-family:var(--disp);font-weight:700;letter-spacing:2px;color:var(--acc)}   /* "[01] POGODA" */
.ph-meta{color:var(--muted);font-size:11px}                                               /* meta po prawej + icon-btn */
.pf{border-top:1px solid var(--line);padding:5px 10px;font-size:11px;color:var(--muted)}  /* stopka: liczniki, status */
```
**Przyciski**
- `btn-primary`: pełny akcent, `color:var(--ink)`, Chakra Petch 700, letter-spacing 2px, np. `▶ SPEEDTEST`. W trakcie akcji zmienia się w wersję „outline” (`■ PRZERWIJ`).
- `btn-ghost`: przezroczysty, ramka `--line-strong`, tekst `--muted2`, 11 px UPPERCASE (`KOPIUJ`, `ANULUJ`).
- `icon-btn`: 26×26 z ramką `--line-strong` i ikoną w kolorze akcentu. Wariant `.solid` ma pełny akcent (np. „+”).
- `tab` / segment: ramka w kolorze akcentu, aktywny = wypełniony (`EDYTUJ | PODGLĄD`, `WYSIWYG | MARKDOWN`).
- `chip` kategorii: ramka `currentColor`, aktywny `background: currentColor` i tekst `--ink`, plus licznik z `opacity:.7`.
- **Hover dla wszystkich klikalnych:** `box-shadow: 0 0 0 1px var(--acc), 0 0 14px var(--glow)`.

**Elementy listy** (newsy, notatki): pełna szerokość, `border-bottom:1px solid var(--line-soft)`, hover `--hover`, a tytuł na hover w kolorze akcentu. Wybrany element: **inwersja** (`background:var(--acc); color:var(--ink); box-shadow:0 0 16px var(--glow)`) i znacznik `▶` zamiast `·`. Metadane w jednej linii 10.5 px: `[TAG]` · źródło · czas · `●NEW`.

**Pary klucz–wartość:** etykieta `--muted` po lewej, wartość po prawej. Wartość w siatce 2–3 kolumn, z ellipsis na przepełnieniu.

**Paski i wykresy:** wysokość 5 px, tło `--hover`, ramka `--line`. Wypełnienie w kolorze akcentu z `box-shadow:0 0 8px var(--glow)`. Zakres min–max (np. temperatura) to absolutny `<i>` z gradientem `--acc2 → --acc` lub `→ --warn`.

**Pill statusu:** `ONLINE` z tłem `--acc`, a `OFFLINE` z tłem `#ff5470`.

**Popover / modal:** tło `--panel-h`, ramka akcentu, `box-shadow: 0 0 40px var(--glow)`, nagłówki w stylu `// NOWY SKRÓT`. Pola formularza: tło `--well`, ramka `--line-strong`, focus = ramka akcentu.

**Detale „żywe”:**
```css
.scan::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:50;
  background:repeating-linear-gradient(0deg,rgba(255,255,255,.016) 0 1px,transparent 1px 3px)}   /* linie skanowania */
.cursor{width:8px;height:14px;background:var(--acc);animation:blink 1s steps(1) infinite}         /* kursor w cmd */
@keyframes blink{50%{opacity:0}}
::selection{background:var(--acc);color:var(--ink)}
```
- Zegar w pasku statusu odświeża się co 1 s (`HH:MM:SS`, akcent, 700).
- Linia komend na dole pokazuje ostatnią akcję jako komendę: `nvim ~/notes/x.md`, `speedtest --server cloudflare --down`, `start "vmware.exe"`.
- Ikona odświeżania kręci się podczas ładowania (`.spin svg{animation:spin 1s linear infinite}`).
- Scrollbary cienkie: 8 px, kciuk `--line-strong`, przezroczysty tor.

---

## 6. Architektura (Electron, Windows)
```
src/
  main.js         proces główny: okno, tray, autostart, IPC, sieć (net.fetch), pliki
  preload.js      contextBridge → window.hx.{...}; jedyny most do Node
  renderer/
    index.html    CSP: default-src 'self'; script-src 'self'; connect-src 'none'
    styles.css    tokeny + komponenty (sekcje jw.)
    app.js        vanilla JS, bez frameworka; esc() na każdym zewnętrznym stringu
    vendor/       zbundlowane biblioteki (np. Toast UI Editor przez esbuild)
    fonts/        woff2 z @fontsource
assets/           icon.png 256, icon.ico (multi-size), tray.png 32
build/afterPack.js  ikona + wersja w .exe przez `resedit` (bez Wine)
.github/workflows/build.yml  windows-latest → portable + NSIS → Releases (tag v*)
```
- **Bezpieczeństwo:** `contextIsolation:true`, `nodeIntegration:false`, `sandbox:true`. Wszystkie żądania HTTP idą przez proces główny (`net.fetch`, timeout, własny User-Agent), a renderer ma `connect-src 'none'`. Linki zewnętrzne otwierasz przez `shell.openExternal` po sprawdzeniu, że to http(s). `will-navigate` jest blokowany.
- **Okno:** `frame:false`, własny titlebar, `backgroundColor` = `--bg` (brak białego błysku). Pozycja i rozmiar zapisywane w `settings.json`.
- **Tray i autostart:** zamknięcie okna chowa je do traya, a „Zakończ” jest w menu traya. `app.requestSingleInstanceLock()`. Autostart przez `app.setLoginItemSettings({openAtLogin, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args:['--autostart']})`.
- **Ustawienia:** JSON w `app.getPath('userData')`, a dane użytkownika (np. notatki) jako zwykłe pliki w `Dokumenty\<APP>\`.
- **Fallback offline:** każdy panel ma stany „ładowanie…”, „błąd — ponowię” i „brak danych”, a błędy źródeł są w stopce panelu (`⚠ 2 niedostępne` z tooltipem).
- **Darmowe API bez kluczy:** pogoda Open-Meteo, IP z ipify i ipinfo, speedtest `speed.cloudflare.com/__down|__up`.

---

## 7. Gotowy prompt do nowego projektu
```
Zbuduj aplikację desktopową Windows (Electron, vanilla JS, bez frameworka) w stylu
z załączonego STYLE-GUIDE.md: frameless okno, titlebar + pasek statusu + panele
[01]..[0n] w gridzie mieszczącym się w 100vh, linia komend na dole, motywy przez
data-theme (MATRIX/BLOOD/ICE/AMBER/NEON/CYBER/MONO), JetBrains Mono + Chakra Petch
lokalnie, inwersja jako zaznaczenie, zero zaokrągleń, ikony inline SVG.
Bezpieczeństwo: contextIsolation, sandbox, CSP, sieć tylko w main przez IPC.
Build: electron-builder portable + NSIS, ikona przez resedit w afterPack,
GitHub Actions windows-latest publikujące Releases po tagu v*.

Aplikacja ma robić: <OPISZ FUNKCJE I PANELE>
```
