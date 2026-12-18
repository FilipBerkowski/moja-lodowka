# 🥦 Moja lodówka

**Co mamy w domu i co warto zjeść najpierw?** Moja lodówka to polska aplikacja internetowa, która pomaga domownikom pilnować terminów ważności, planować zakupy i ograniczać marnowanie jedzenia. Działa na iPhonie i Androidzie. Możesz dodać ją do ekranu początkowego telefonu.

## Jak to działa

1. **Po zakupach** zeskanuj kod kreskowy, np. z opakowania jogurtu. Jeśli produkt jest w bazie [Open Food Facts](https://world.openfoodfacts.org/), aplikacja pobierze dostępne informacje, w tym nazwę i zdjęcie. Możesz też wpisać nazwę ręcznie.
2. **Przepisz datę z opakowania** i wybierz „należy spożyć do” albo „najlepiej spożyć przed”. Opcjonalnie dodaj ilość i cenę.
3. **Włącz przypomnienia** i wybierz godzinę. Aplikacja przypomni Ci o produkcie 3 dni wcześniej, dzień wcześniej oraz w dniu upływu terminu.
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

## Uruchomienie lokalne

Do uruchomienia projektu potrzebujesz Node.js 24 i npm. W katalogu projektu wykonaj kolejno poniższe polecenia.

```sh
npm ci
npm test
npm run validate
npm run dev
```

Otwórz [podgląd lokalny](http://127.0.0.1:4173). Serwer korzysta z konta testowego i bazy SQLite w pamięci. Po zatrzymaniu serwera dane znikną. Po zmianie kodu ponownie wykonaj `npm run build` i uruchom serwer.

## Wdrożenie i prywatność

Interfejs powstał w HTML, CSS i JavaScript. Wersja chmurowa korzysta z ChatGPT Sites, bazy D1 i Web Push. Repozytorium zawiera kod, testy i migracje bazy. Dane domowników, klucze i konfiguracja harmonogramu pozostają poza repozytorium.

Aby skonfigurować własne wdrożenie, ustaw identyfikator projektu w `.openai/hosting.json` i adres HTTPS aplikacji w `worker/index.js` (`origin`). Skonfiguruj bazę `DB`, sekrety oraz godzinowe wywołanie `run_daily_check` w Sites. Samo opublikowanie kodu na GitHubie nie uruchamia usługi.

Więcej informacji zawiera [opis konfiguracji Sites, uprawnień, statystyk i panelu administratora](docs/sites.md).

## Źródła danych

Katalog produktów tworzą współtwórcy [Open Food Facts](https://world.openfoodfacts.org/). Baza jest dostępna na licencji ODbL, a zdjęcia na CC BY-SA. Skaner wykorzystuje bibliotekę [ZXing](https://github.com/zxing-js/browser) i odczytuje kod na urządzeniu.
