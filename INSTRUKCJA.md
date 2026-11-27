# Paragony: instrukcja uruchomienia

Aplikacja webowa (PWA) do skanowania paragonów na iPhonie. Instalujesz ją z Safari na ekran początkowy i działa jak zwykła aplikacja, również bez internetu.

**Co potrafi**
- **Skaner w stylu TurboScan.** Sama wykrywa krawędzie paragonu, prostuje perspektywę i ma filtry: Wybielony, Szarość, Czarno-biały. Narożniki poprawisz palcem, a lupa pomaga trafić dokładnie.
- **Odczyt pozycji na trzy sposoby.** Gemini AI (najdokładniejszy), OCR offline (bez internetu i bez klucza) albo ręcznie. Aplikacja porównuje sumę pozycji z „SUMA PLN” z paragonu i pokazuje różnicę.
- **Automatyczne kategorie.** Aplikacja uczy się z Twoich poprawek.
- **Osoby i podział kosztów.** Każdą pozycję dzielisz między dowolne osoby: po równo albo własnymi procentami. Dla każdego paragonu wybierasz, kto zapłacił. Zakładka Raporty liczy, kto komu ile oddaje.
- **PDF tylko ze skanów.** Tworzysz go w dowolnym dniu, za wybrany okres i opcjonalnie tylko z paragonami danej osoby. Po zakończeniu miesiąca tworzy się sam na Dysku Google.
- **Arkusz Google zamiast Excela.** Ma trzy zakładki: *Paragony*, *Pozycje* i *Podział*, gotowe do tabel przestawnych. Arkusz pobierzesz też jako .xlsx (Plik → Pobierz). Do tego eksport CSV z telefonu.
- **Kopia zapasowa i przywracanie.** Historię przywrócisz z Google na nowym telefonie.

Twoje dane i klucze nie trafiają na żaden obcy serwer. Kod leży na GitHub Pages, ale paragony idą tylko między telefonem a **Twoim** kontem Google.

---

## 1. Publikacja na GitHub Pages (raz)

1. Załóż darmowe konto na <https://github.com> (jeśli jeszcze go nie masz).
2. Kliknij **New repository**, nadaj nazwę `paragony` i wybierz **Public**. W darmowym planie GitHub Pages wymaga repozytorium publicznego. W kodzie nie ma żadnych kluczy ani danych, bo te są tylko w telefonie. Nie zaznaczaj „Add README”.
3. Wyślij kod (Claude może to zrobić za Ciebie, jeśli podasz adres repozytorium):
   ```powershell
   git init -b main
   ```
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "Paragony PWA"
   ```
   ```powershell
   git remote add origin https://github.com/TWOJ_LOGIN/paragony.git
   ```
   ```powershell
   git push -u origin main
   ```
   Przy pierwszym `push` otworzy się okno logowania do GitHuba.
4. W repozytorium wejdź w **Settings → Pages → Build and deployment → Source: GitHub Actions**.
5. Po 1–2 minutach (zakładka **Actions** zrobi się zielona) aplikacja będzie pod adresem
   `https://TWOJ_LOGIN.github.io/paragony/`

## 2. Instalacja na iPhonie

1. Otwórz ten adres w **Safari** (nie w Chrome, bo tylko Safari umie dodać PWA na iOS).
2. Stuknij **Udostępnij** (kwadrat ze strzałką) i wybierz **Do ekranu początkowego**, a potem **Dodaj**.
3. Uruchamiaj aplikację z ikonki „Paragony”. Przy pierwszym zdjęciu pozwól na dostęp do aparatu.

## 3. Gemini AI (opcjonalnie, ale polecane)

1. Wejdź w <https://aistudio.google.com/apikey> i skopiuj swój klucz API.
2. W aplikacji wejdź w **Ustawienia → Rozpoznawanie** i wklej klucz. Przycisk **Pobierz listę** sprawdzi klucz i pokaże dostępne modele. Domyślny `gemini-flash-latest` zawsze wskazuje aktualny model Flash.
3. **Zalecane zabezpieczenie klucza.** Na <https://console.cloud.google.com/apis/credentials> otwórz swój klucz i ustaw *Application restrictions → Websites* na `https://TWOJ_LOGIN.github.io/*`. Nawet jeśli ktoś pozna klucz, nie użyje go poza Twoją aplikacją.

Bez klucza aplikacja używa **OCR offline**. Przy pierwszym użyciu pobiera silnik OCR (ok. 3 MB), a potem działa bez internetu.

## 4. Synchronizacja z Google: Dysk, Arkusz, automatyczny PDF (raz, ok. 5 minut)

1. Wejdź na <https://script.google.com> i kliknij **Nowy projekt**.
2. Usuń przykładowy kod i wklej całą zawartość pliku [`apps-script/Code.gs`](apps-script/Code.gs). Zapisz (Ctrl+S). Nazwa projektu może brzmieć np. „Paragony API”.
3. Kliknij ⚙️ **Ustawienia projektu** i ustaw strefę czasową na *(GMT+01:00) Warsaw*.
4. Na górze wybierz funkcję **`setup`** i kliknij **Uruchom**.
   - Google zapyta o uprawnienia. Kliknij **Przejrzyj uprawnienia**, wybierz swoje konto, potem **Zaawansowane** i **Przejdź do Paragony API (niebezpieczne)**, a na końcu **Zezwól**.
   - To ostrzeżenie pojawia się przy każdym prywatnym skrypcie i jest normalne. Skrypt działa tylko na Twoim koncie.
5. Otwórz **Dziennik wykonania** i skopiuj wartość **SECRET**. Skrypt utworzył już folder *Paragony* i arkusz *Paragony – zestawienie*.
6. Kliknij **Wdróż → Nowe wdrożenie**, wybierz typ ⚙️ **Aplikacja internetowa** i ustaw:
   - *Wykonaj jako:* **Ja**
   - *Kto ma dostęp:* **Każdy**

   Kliknij **Wdróż** i skopiuj **URL aplikacji internetowej** (kończy się na `/exec`).
7. W aplikacji wejdź w **Ustawienia → Synchronizacja z Google**, wklej URL i SECRET, a potem kliknij **Testuj połączenie**.

Od teraz każdy zapisany paragon trafia na Dysk (`Paragony / 2026 / 11 / …jpg`) i do Arkusza. Bez internetu paragony czekają w kolejce i wyślą się same, gdy telefon złapie sieć.

**Automatyczny PDF.** Skrypt codziennie ok. 1:00 sprawdza, czy minął miesiąc. Pierwszego dnia miesiąca tworzy `Paragony / PDF / Paragony_RRRR-MM.pdf` za poprzedni miesiąc. Jeśli do 10. dnia dodasz zaległe paragony z poprzedniego miesiąca, PDF zaktualizuje się sam. Żeby przetestować od razu, uruchom w edytorze skryptu funkcję `testMonthlyPdf`.

> „Każdy” w ustawieniach wdrożenia znaczy tylko tyle, że adres jest osiągalny z telefonu bez logowania. Bez Twojego SECRET skrypt odrzuca każde zapytanie. Gdyby SECRET wyciekł, uruchom funkcję `resetSecret` i wpisz nowy w aplikacji.

**Zmiana kodu skryptu.** Po wklejeniu nowej wersji wybierz **Wdróż → Zarządzaj wdrożeniami**, kliknij ✏️, ustaw *Wersja: Nowa wersja* i **Wdróż**. Adres URL się nie zmienia.

## 5. Aktualizacje aplikacji

Po zmianach w kodzie:
```powershell
npm run build
```
```powershell
git add . ; git commit -m "Aktualizacja" ; git push
```
`npm run build` kompiluje style i podbija wersję service workera. iPhone przy kolejnym otwarciu pokaże komunikat „Nowa wersja aplikacji” z przyciskiem **Odśwież**.

Podgląd lokalny na komputerze: `python -m http.server 8080 --directory web`, a potem <http://localhost:8080>.

## Struktura projektu

| Ścieżka | Co to jest |
|---|---|
| `web/` | Gotowa aplikacja, która trafia na GitHub Pages |
| `web/js/scanner.js` | Wykrywanie krawędzi, prostowanie perspektywy, filtry skanu |
| `web/js/scanui.js` | Ekran kadrowania (narożniki, lupa, filtry) |
| `web/js/ocr.js` | OCR offline (Tesseract.js) i parser polskich paragonów fiskalnych |
| `web/js/ai.js` | Gemini API |
| `web/js/categorize.js` | Automatyczne kategorie i nauka z poprawek |
| `web/js/pdf.js` | PDF ze skanów (jsPDF) |
| `web/js/sync.js` | Komunikacja z Apps Script |
| `web/js/app.js` | Interfejs i logika aplikacji |
| `apps-script/Code.gs` | Backend na Twoim koncie Google |
| `src/` | Źródła stylów, generator ikon i skrypt budowania |
| `_archiwum/` | Pierwotny prototyp z Gemini (nie trafia do repozytorium) |

## Znane ograniczenia

- iOS nie pozwala stronie działać w tle. Automatyczny PDF na koniec miesiąca robi więc skrypt Google, a nie telefon. Bez skryptu aplikacja po starcie w nowym miesiącu pokaże baner „Utwórz PDF za …”.
- Dane w telefonie są w pamięci aplikacji dodanej do ekranu początkowego. Safari otwarte osobno ma **inną** pamięć, więc korzystaj z ikonki. Przy włączonej synchronizacji wszystko jest też na Twoim Dysku.
- OCR offline jest mniej dokładny niż AI przy pomiętych i wyblakłych paragonach. Zawsze sprawdź pozycje, a kontrola sumy podpowie, gdy czegoś brakuje.
