# H3XDE5K // niezbędnik

Aplikacja na Windows w terminalowym, cyberpunkowym stylu, zbudowana w Electronie. W jednym oknie:

- **Klient SSH:**
  - menedżer sesji z folderami, kolorami i wyszukiwarką; terminal w zakładkach (xterm.js, 256 kolorów, `htop`, `vim`, `mc`);
  - logowanie hasłem, kluczem prywatnym, agentem OpenSSH albo Pageantem; hasła szyfrowane przez Windows (DPAPI);
  - weryfikacja klucza serwera (known_hosts) z ostrzeżeniem, gdy klucz się zmieni;
  - szybkie połączenie `user@host:port`, komenda startowa, keepalive, ponowne łączenie Enterem;
  - przypinanie sesji do paska skrótów (`Alt+1…9`);
  - **import sesji** (przycisk ⇩): automatycznie z MobaXterm i PuTTY (rejestr) albo z pliku `.ini` / `.mxtsessions` / `.reg`, z zachowaniem folderów;
  - **tunele SSH** w ustawieniach sesji: `-L` lokalny, `-R` zdalny, `-D` proxy SOCKS5; startują razem z połączeniem, stan widać w pasku na dole;
  - **podział ekranu** (`⫴ SPLIT` albo `Ctrl+Shift+D`): dwa terminale obok siebie; kliknięta zakładka trafia do aktywnego panelu.
  - klucze PuTTY: obsługiwane `.ppk` v2 (RSA); inne wyeksportuj w PuTTYgen jako OpenSSH (Conversions → Export OpenSSH key).
- **Statystyki serwera** (przycisk `STATY` nad terminalem SSH): CPU, load, RAM, swap, najbardziej zapełnione dyski, ruch sieciowy, uptime i system, odświeżane co 4 s przez osobny kanał SSH, bez instalowania czegokolwiek na serwerze (Linux).
- **Lokalny terminal** (zakładka TERMINAL, `Ctrl+3`): karty z PowerShellem 7, Windows PowerShell, cmd, każdą dystrybucją WSL i Git Bash (wykrywane automatycznie); `Ctrl+Shift+T` nowa karta, `Ctrl+Shift+W` zamknij, Ctrl+C kopiuje zaznaczenie (bez zaznaczenia przerywa jak zwykle).
- **Snippety komend** (`⌘ SNIPPETY` albo `Ctrl+Shift+S` w terminalu SSH): zapisane komendy w folderach; klik wstawia do aktywnej sesji, `⇉` wysyła do wszystkich połączonych. Tryb **MULTI** (`Ctrl+Shift+M`): to, co piszesz, trafia do wszystkich połączonych sesji.
- **SFTP** (przycisk `SFTP` albo `Ctrl+Shift+F` w terminalu): panel plików obok terminala:
  - przeglądanie, sortowanie, ukryte pliki, linki symboliczne, zaznaczanie wielu plików (Ctrl/Shift);
  - wysyłanie plików i folderów (także przeciąganiem z Eksploratora, również na konkretny folder), pobieranie z postępem i prędkością;
  - nowy folder/plik, zmiana nazwy (F2), chmod, usuwanie (Del, także całych folderów);
  - edycja plików z serwera w H3XDE5K (Ctrl+S zapisuje na serwer) albo „Otwórz w programie”: zapisane zmiany wracają na serwer automatycznie;
  - „cd tutaj w terminalu” i podążanie za katalogiem terminala (dla powłok wysyłających OSC 7).
- **Zakładka CYBER** (`Ctrl+4`):
  - **toolbox offline**: Base64/Base64URL/Hex/URL/HTML/ROT13/binarnie, hashe MD5/SHA-1/SHA-256/384/512 (tekst lub upuszczony plik, porównywanie), dekoder JWT (status ważności, bez weryfikacji podpisu), konwerter timestampów, kalkulator podsieci CIDR z podziałem, generator haseł (entropia) i UUID v4;
  - **obserwator CVE**: nowe podatności z NVD i lista aktywnie wykorzystywanych CISA KEV, filtrowane po Twoich słowach kluczowych, z oceną CVSS, oznaczeniem ransomware, licznikiem na zakładce i powiadomieniem o nowych krytycznych.
- **Skróty do programów.** Pasek u góry: VMware, MobaXterm, PowerShell, cokolwiek chcesz. `+ DODAJ` albo przeciągnij plik `.exe` / `.lnk` na pasek. Prawy klik pozwala edytować, przesunąć albo usunąć skrót. `Alt+1…9` uruchamia skrót z klawiatury.
- **Import notatek z Obsidiana i Joplina** (przycisk ⇩ nad listą notatek): wskazujesz vault Obsidiana albo folder eksportu Joplina (Plik → Eksportuj wszystko → *MD - Markdown + Front Matter*). Struktura folderów zostaje, obrazki i załączniki są kopiowane i wyświetlane w edytorze, linki `[[wiki]]` i `![[obraz]]` są zamieniane na zwykły Markdown, a tagi z front matter na `#tagi`. Linki do innych notatek otwierasz Ctrl+klikiem.
- **Zrzuty ekranu w notatkach:** `Win+Shift+S`, a potem `Ctrl+V` w notatce (albo przeciągnięcie pliku obrazka) zapisuje obraz w `attachments/` obok notatki i od razu go wstawia.
- **Notatki z formatowaniem.** Tryb **WYSIWYG** pokazuje pogrubienie, nagłówki, linie, listy, checkboxy, tabele, cytaty i kod tak, jak będą wyglądać. Tryb **MARKDOWN** pokazuje surowy tekst. `A− / A+` zmienia rozmiar czcionki. Notatki to zwykłe pliki `.md` w `Dokumenty\H3XDE5K\notes`.
- **Pogoda dla Wrocławia** z Open-Meteo: stan bieżący, kolejne godziny i prognoza na 7 dni.
- **Ostrzeżenia IMGW** dla Dolnego Śląska (burze, oblodzenie, wichury…): pasek w panelu pogody w kolorze stopnia, szczegóły po kliknięciu, powiadomienie Windows przy nowym ostrzeżeniu dla Wrocławia.
- **Kursy walut i krypto** w dolnym pasku: EUR, USD, CHF, GBP (średnie NBP) oraz BTC i ETH w złotych (CoinGecko), ze zmianą procentową.
- **Globalny skrót „Quake”** (domyślnie `` Ctrl+` ``): wysuwa H3XDE5K z góry ekranu nad wszystkimi oknami, drugie naciśnięcie chowa. Skrót, wysokość i chowanie po kliknięciu obok ustawisz w menu MOTYW.
- **RSS** z kategoriami Polska, Świat, Tech, Kosmos i Cyber. Odświeża się co 5 minut.
- **Sieć:** publiczne i lokalne IP, dostawca internetu oraz **speedtest** przez Cloudflare.
- **Motywy kolorystyczne:** MATRIX, BLOOD, ICE, AMBER, NEON, CYBER i MONO. Zmiana skali interfejsu: `Ctrl + / − / 0` albo Ctrl + kółko myszy.
- **Własny układ dashboardu** (`▦ UKŁAD` na pasku skrótów albo prawy klik na nagłówku panelu): ukrywanie paneli, przeciąganie ich między kolumnami za `⠿`, dodawanie kolumn, zmiana szerokości krawędzią między kolumnami (podwójny klik wyrównuje), reset do domyślnego.
- Autostart z Windows, chowanie do zasobnika, jedna instancja.

## Ustawienia i aktualizacje
- **Ustawienia** (⚙ w pasku tytułu albo `Ctrl+,`): autostart, zasobnik, motyw, skala, miasto pogody (wyszukiwarka), województwo dla ostrzeżeń IMGW, edytor kanałów RSS, folder notatek, aktualizacje, eksport/import całej konfiguracji (bez haseł).
- **Automatyczne aktualizacje:** wersja instalowana (`setup.exe`) sama pobiera nowe wydania w tle i proponuje restart (przycisk w pasku statusu). Wersja portable tylko informuje o nowej wersji. Repozytorium jest prywatne, więc w Ustawieniach → Aktualizacje trzeba raz wkleić token GitHub tylko do odczytu (fine-grained, *Contents: Read-only*, tylko to repozytorium).

## Pobieranie
Zakładka **Releases** → `H3XDE5K-x.y.z-setup.exe` (instalator) albo `H3XDE5K-x.y.z-portable.exe` (bez instalacji).
Plik nie jest podpisany, więc Windows SmartScreen może go zatrzymać. Wtedy wybierz *Więcej informacji → Uruchom mimo to*.

## Konfiguracja
| Co | Gdzie |
|---|---|
| Kanały RSS i interwał (`refreshMinutes`) | `%APPDATA%\H3XDE5K\feeds.json`, otwierany ikoną ołówka w panelu RSS |
| Miasto pogody, skróty, motyw, skala | `%APPDATA%\H3XDE5K\settings.json` |
| Notatki | `Dokumenty\H3XDE5K\notes\*.md` |
| Sesje SSH / znane hosty | `%APPDATA%\H3XDE5K\ssh-sessions.json`, `ssh-known-hosts.json` (hasła: `ssh-secrets.json`, zaszyfrowane DPAPI) |

## Skróty klawiszowe
`Ctrl+1` dashboard · `Ctrl+2` SSH · `Ctrl+3` terminal · `Ctrl+4` cyber · w terminalu: zaznacz = kopiuj, PPM = wklej, `Ctrl+Shift+C/V`, `Ctrl+Tab` następna zakładka, `Ctrl+Shift+W` zamknij · `Ctrl+N` nowa notatka · `Ctrl+S` zapisz · `Ctrl+M` WYSIWYG/Markdown · `Ctrl+T` speedtest · `F5` odśwież · `Alt+1…9` programy z paska · `Ctrl + / − / 0` skala

## Rozwój
```
npm install
npm start            # uruchom w trybie deweloperskim
npm run dist         # zbuduj dist\*.exe (na Windows)
npm run build:editor # przebuduj paczkę edytora (Toast UI) po aktualizacji zależności
```
Wydanie: podbij `version` w `package.json` i wypchnij na `main`. GitHub Actions zbuduje na Windowsie instalator i wersję portable, a potem opublikuje je jako `vX.Y.Z` w Releases.
