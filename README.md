# H3XDE5K // niezbędnik

Aplikacja na Windows w terminalowym, cyberpunkowym stylu, zbudowana w Electronie. W jednym oknie:

- **Skróty do programów.** Pasek u góry: VMware, MobaXterm, PowerShell, cokolwiek chcesz. `+ DODAJ` albo przeciągnij plik `.exe` / `.lnk` na pasek. Prawy klik pozwala edytować, przesunąć albo usunąć skrót. `Alt+1…9` uruchamia skrót z klawiatury.
- **Notatki z formatowaniem.** Tryb **WYSIWYG** pokazuje pogrubienie, nagłówki, linie, listy, checkboxy, tabele, cytaty i kod tak, jak będą wyglądać. Tryb **MARKDOWN** pokazuje surowy tekst. `A− / A+` zmienia rozmiar czcionki. Notatki to zwykłe pliki `.md` w `Dokumenty\H3XDE5K\notes`.
- **Pogoda dla Wrocławia** z Open-Meteo: stan bieżący, kolejne godziny i prognoza na 7 dni.
- **RSS** z kategoriami Polska, Świat, Tech, Kosmos i Cyber. Odświeża się co 5 minut.
- **Sieć:** publiczne i lokalne IP, dostawca internetu oraz **speedtest** przez Cloudflare.
- **Motywy kolorystyczne:** MATRIX, BLOOD, ICE, AMBER, NEON, CYBER i MONO. Zmiana skali interfejsu: `Ctrl + / − / 0` albo Ctrl + kółko myszy.
- Autostart z Windows, chowanie do zasobnika, jedna instancja.

## Pobieranie
Zakładka **Releases** → `H3XDE5K-x.y.z-setup.exe` (instalator) albo `H3XDE5K-x.y.z-portable.exe` (bez instalacji).
Plik nie jest podpisany, więc Windows SmartScreen może go zatrzymać. Wtedy wybierz *Więcej informacji → Uruchom mimo to*.

## Konfiguracja
| Co | Gdzie |
|---|---|
| Kanały RSS i interwał (`refreshMinutes`) | `%APPDATA%\H3XDE5K\feeds.json`, otwierany ikoną ołówka w panelu RSS |
| Miasto pogody, skróty, motyw, skala | `%APPDATA%\H3XDE5K\settings.json` |
| Notatki | `Dokumenty\H3XDE5K\notes\*.md` |

## Skróty klawiszowe
`Ctrl+N` nowa notatka · `Ctrl+S` zapisz · `Ctrl+M` WYSIWYG/Markdown · `Ctrl+T` speedtest · `F5` odśwież · `Alt+1…9` programy z paska · `Ctrl + / − / 0` skala

## Rozwój
```
npm install
npm start            # uruchom w trybie deweloperskim
npm run dist         # zbuduj dist\*.exe (na Windows)
npm run build:editor # przebuduj paczkę edytora (Toast UI) po aktualizacji zależności
```
Wydanie: podbij `version` w `package.json` i wypchnij na `main`. GitHub Actions zbuduje na Windowsie instalator i wersję portable, a potem opublikuje je jako `vX.Y.Z` w Releases.
