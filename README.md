# 🥦 Moja lodówka

**Co mamy w domu i co warto zjeść najpierw?** Moja lodówka to polska aplikacja internetowa, która pomaga domownikom pilnować terminów ważności, planować zakupy i ograniczać marnowanie jedzenia. Działa na iPhonie i Androidzie. Możesz dodać ją do ekranu początkowego telefonu.

## Jak to działa

1. **Po zakupach** zeskanuj kod kreskowy, np. z opakowania jogurtu. Jeśli produkt jest w bazie [Open Food Facts](https://world.openfoodfacts.org/), aplikacja pobierze dostępne informacje, w tym nazwę i zdjęcie. Możesz też wpisać nazwę ręcznie.
2. **Przepisz datę z opakowania** i wybierz „należy spożyć do” albo „najlepiej spożyć przed”. Opcjonalnie dodaj ilość i cenę.
3. **Jeśli serwer ma skonfigurowany harmonogram, włącz przypomnienia** i wybierz godzinę. Aplikacja przypomni Ci o produkcie 3 dni wcześniej, dzień wcześniej oraz w dniu upływu terminu.
4. **Oznacz produkt jako zużyty lub wyrzucony.** W statystykach sprawdzisz, które produkty się marnują i ile kosztowały, jeśli podano ich ceny.

## Jedna aplikacja dla kilku domów

Na ekranie głównym możesz przełączać się między własnymi i udostępnionymi lodówkami. Każdej możesz nadać prywatną nazwę, np. „W domu” albo „U rodziców”. Domownicy logują się na osobne konta i dołączają za pomocą jednorazowego kodu.

| Widok | Do czego się przydaje |
| --- | --- |
| Terminy | Pokazuje produkty według daty i liczbę pozostałych dni. |
| Lodówka | Grupuje zapasy według kategorii i pokazuje ilości. |
| Lista zakupów | Pozwala otworzyć wspólną listę na pełnym ekranie w sklepie. |
| Statystyki | Pokazują historię zużycia i strat oraz umożliwiają eksport do Excela. |

Przypomnienia dotyczą **aktywnej lodówki**. Jej wybór obowiązuje na wszystkich urządzeniach zalogowanych na to samo konto. Domyślna godzina wysyłki to 8:00 czasu polskiego. Na iPhonie otwórz stronę w Safari, dodaj ją do ekranu początkowego, a następnie uruchom z ikony i zezwól na powiadomienia.

## Wersja lokalna na Windows

1. Uruchom `Uruchom.cmd` w tym folderze. Potrzebny jest Node.js 24.7 lub nowszy z npm. Przy pierwszym uruchomieniu aplikacja pobiera zależności z npm.
2. Pozostaw okno serwera otwarte i wejdź na [lokalną stronę logowania](http://127.0.0.1:4173/).
3. Wybierz **Załóż konto**. Wpisz e-mail i dwukrotnie podaj hasło mające przynajmniej 15 znaków. Po rejestracji otworzy się Twoja prywatna lodówka.
4. Aby zmienić konto, wybierz **Opcje → Wyloguj się**. Serwer możesz zakończyć klawiszami Ctrl+C.

Serwer nasłuchuje tylko na 127.0.0.1. Na Windows domyślnie przechowuje konta, produkty i sesje w pliku `%LOCALAPPDATA%\MojaLodowka\lodowka.sqlite`. Zachowaj go przy aktualizacji. Kopię zapasową wykonuj przy wyłączonym serwerze. Folder `aplikacja` obok bazy zawiera uruchamianą kopię programu. Zmiany wprowadzaj w źródłach w tym projekcie. Po ponownym uruchomieniu skrypt odświeży kopię programu.

Wersja lokalna używa e-maila jako identyfikatora. Konto działa od razu. Wysyłka potwierdzeń, reset hasła przez pocztę i automatyczny harmonogram powiadomień wymagają osobnego wdrożenia. Dane z wersji online pozostają oddzielne. Sesja wygasa po 7 dniach. Hasła są przetwarzane przez Argon2id z oddzielną solą dla każdego konta.

Domyślnie żadne konto lokalne nie jest administratorem. Aby nadać tę rolę, ustaw przed uruchomieniem zmienną środowiskową `LODOWKA_OWNER_ID` na identyfikator wybranego lokalnego konta z kolumny `local_accounts.id` w bazie SQLite.

## Testy i rozwój

W folderze z prawem zapisu wykonaj `npm ci`, potem `npm test` i `npm run validate`. Polecenie `npm run dev` buduje i uruchamia aplikację lokalnie. Testy korzystają z odrębnych baz. Test przeglądarkowy `node tests/browser.mjs` wymaga pakietu Playwright i Chrome. Można go uruchomić też z `BROWSER_CHANNEL=msedge`. Przed testem zbuduj projekt poleceniem `npm run build`.

## Wersja internetowa

Po `npm ci` uruchom `npm run build:seohost`. Katalog `dist/seohost` zawiera samodzielny pakiet Node.js dla Passenger. Umieść go poza katalogiem publicznym. Plik startowy to `lodowka.js`. Wymagane są HTTPS, Node.js z obsługą Argon2id i SQLite oraz lokalny program `/usr/sbin/sendmail`. Przy zmianie domeny dostosuj host i nadawcę w skryptach build.mjs, dev-server.mjs i mail.mjs przed budowaniem.

Rejestracja i odzyskanie konta wymagają kodu z poczty ważnego 15 minut. Baza online znajduje się w `~/.mojalodowka-data/lodowka.sqlite`. Chroń ją i jej kopie zapasowe. Zmienne z `.env.example` ustaw w środowisku procesu. Aplikacja nie wczytuje automatycznie plików .env.

Wersja Passenger nie uruchamia cyklicznych przypomnień i nie udostępnia MCP. [Dokumentacja Sites](docs/sites.md) opisuje wcześniejszy wariant aplikacji.

## Źródła danych

Katalog produktów tworzą współtwórcy [Open Food Facts](https://world.openfoodfacts.org/). Baza jest dostępna na licencji ODbL, a zdjęcia na CC BY-SA. Skaner wykorzystuje bibliotekę [ZXing](https://github.com/zxing-js/browser) i odczytuje kod na urządzeniu.
