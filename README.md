# Półka gier – instrukcja

Twoja prywatna aplikacja do kolekcji gier i backlogu. Działa na Windows i Androidzie jako PWA, czyli strona, którą instalujesz jak zwykłą aplikację. Dane są na urządzeniu i synchronizują się przez ukryty folder aplikacji na Twoim Dysku Google, tak samo jak w Zadaniach.

## Co potrafi

- **Cztery widoki:** Półka, Listy, Dziennik i Statystyki (na telefonie przełączasz je paskiem na dole).
- **Półka** w widoku siatki okładek albo zwartej listy; „Teraz gram” na górze z szybkimi przyciskami Completed / Shelved / Abandoned.
- **Ongoing (gry bez końca):** planszówki cyfrowe, multiplayer, roguelike. Mają zwijany pasek „W rotacji” na półce z przyciskami „Zagrałem dziś” (data ostatniej gry) i „Retire”. Nie liczą się do backlogu ani ukończonych; w dzienniku widać rozpoczęcie, a po „Retire” – zakończenie.
- **Play Next:** kolejka kilku następnych gier z backlogu (najlepiej 4–5). Dodajesz grę w edycji („W kolejce Play Next”) albo masowo („Zaznacz” → „Do Play Next”). Kolejność zmieniasz strzałkami, „Zacznij” przenosi grę do Playing i zdejmuje ją z kolejki.
- **Jeden rekord na grę:** gra może mieć kilka platform i sklepów („Także na platformach” w edycji). Jeśli ta sama gra ma osobne rekordy (np. Switch i PC), połączysz je w edycji gry, w propozycji po zmianie statusu albo hurtowo: Ustawienia → Duplikaty. Status i daty bierze rekord główny, a sklepy, platformy, czas gry i oceny są zbierane razem; statystyki i dziennik liczą grę raz. Importy dopisują dane do połączonego rekordu i nie tworzą go ponownie.
- **Więcej filtrów:** zakres HowLongToBeat (np. do 10 h), minimalna ocena krytyków (Metascore/OpenCritic), minimalna moja ocena, „jeszcze nie grane / już grane”. Łączą się z sortowaniem, np. „Najlepiej oceniane” + „do 10 h”. Gry bez danych są domyślnie pokazywane – można je ukryć jednym przełącznikiem.
- **Format:** filtr „Format” na półce (Cyfrowa, Pudełkowa, Rodzina Steam, Subskrypcja, Chmura).
- **Osiągnięcia Steam:** w oknie importu ze Steam zaznacz „Pobierz też osiągnięcia Steam” (domyślnie włączone). Worker pobiera je oficjalnym API Steam dla gier, w które grałeś – przy kolejnych importach tylko dla gier, w których przybyło godzin. Wynik (np. „Steam 12 / 50”, 🏆 przy komplecie) widać w edycji gry, zakładka Notatki i dane. Wymaga nowego kodu Workera i publicznych „Szczegółów gier” w prywatności Steam.
- **GOG (bezpośrednio):** Import → „GOG (bezpośrednio)”. Gry, czas gry, data ostatniej gry i osiągnięcia prosto z GOG, łączone z istniejącymi rekordami (sklep GOG, godziny w źródle „gog”).
  - Jednorazowo w Cloudflare: **Storage & Databases → KV → Create** (np. nazwa `polka-kv`), potem w Workerze **Settings → Bindings → Add → KV namespace**, nazwa zmiennej `KV`, wybierz utworzony magazyn, Deploy. Wklej też nowy kod Workera.
  - Połączenie: w aplikacji kliknij „Otwórz logowanie GOG”, zaloguj się na oficjalnej stronie GOG, skopiuj adres strony, która się otworzy (`https://embed.gog.com/on_login_success?...code=...`), i wklej go. Worker wymienia jednorazowy kod na token i trzyma go wyłącznie w KV – nie trafia do aplikacji ani na Dysk. „Odłącz GOG” usuwa token.
  - Czas gry i osiągnięcia pochodzą ze statystyk profilu GOG – jeśli się nie pojawią, ustaw w ustawieniach prywatności GOG profil jako publiczny.
- **Epic (bezpośrednio):** Import → „Epic (bezpośrednio)”. Gry i czas gry prosto z Epic (bez DLC), łączone z rekordami na półce. Wymaga tego samego magazynu KV co GOG. Połączenie: „Otwórz logowanie Epic Games”, zaloguj się na oficjalnej stronie Epic, skopiuj cały tekst strony, która się pokaże (`{"authorizationCode":"…"}`), i wklej. Token zostaje tylko w KV Workera; Epic co jakiś czas unieważnia takie logowanie – wtedy aplikacja poprosi o ponowne połączenie. Tytuły z katalogu Epic są zapamiętywane, więc kolejne importy są szybsze.
- **Xbox (bezpośrednio):** Import → „Xbox (bezpośrednio)”. Gry, w które grałeś na konsoli i PC (Xbox udostępnia historię granych gier, nie listę kupionych), czas gry, ostatnia gra, osiągnięcia i gamerscore. Wymaga magazynu KV jak GOG/Epic. Połączenie: „Otwórz logowanie Microsoft”, zaloguj się kontem z Xboksa, skopiuj adres pustej strony, która się otworzy (`https://login.live.com/oauth20_desktop.srf?code=…`), i wklej. Token zostaje tylko w KV Workera; dostęp odbierzesz „Odłącz Xbox” albo na account.microsoft.com (Prywatność → Aplikacje i usługi).
- **Amazon (bezpośrednio):** Import → „Amazon (bezpośrednio)”. Lista gier z Amazon Games / Prime Gaming (Amazon nie zapisuje czasu gry ani osiągnięć). Wymaga magazynu KV. Połączenie: „Otwórz logowanie Amazon”, zaloguj się, skopiuj adres strony amazon.com, która się otworzy (zawiera `openid.oa2.authorization_code=`), i wklej. Worker rejestruje się jak aplikacja Amazon Games („AGSLauncher for Windows” na liście urządzeń konta); token zostaje tylko w KV. Dostęp odbierzesz „Odłącz Amazon” albo usuwając to urządzenie w ustawieniach konta Amazon.
- **Gatunki:** filtr „Gatunek” na półce (dane z RAWG); gatunek możesz też wpisać w wyszukiwarkę.
- **Listy:** własne listy gier, np. „Kooperacja” czy „Na podróż”. Dodajesz grę w edycji (sekcja „Listy”) albo hurtowo („Zaznacz” → „Do listy…”, także z utworzeniem nowej). Listy mają własną zakładkę „Listy”: przegląd wszystkich list z okładkami i postępem, a po wejściu w listę – dodawanie gier wyszukiwarką, usuwanie z listy, zmiana nazwy i usunięcie listy (gry zostają na półce). Listy synchronizują się przez Dysk.
- **Masowa zmiana:** „Zaznacz” → klikasz gry (albo „Zaznacz widoczne” dla całego filtra) → „Zmień status na…” lub „Usuń”. Każdą masową zmianę można cofnąć.
- **Dziennik:** co rozpocząłeś i zakończyłeś, miesiąc po miesiącu, z filtrem roku i rodzaju wpisów. Powstaje z dat rozpoczęcia i zakończenia oraz z każdej zmiany statusu w aplikacji (masowe zmiany i importy nie zaśmiecają dziennika). Kliknięcie wpisu pozwala zmienić jego datę albo go usunąć. Każdą zmianę statusu można cofnąć przyciskiem „Cofnij”, a przypadkowa zmiana odkręcona tego samego dnia nie zostawia śladu.
- **Statystyki:** klikalna legenda statusów (ukrywanie statusów z wykresu i procentów), karta „Moje oceny” (średnia, rozkład 1–10, porównanie z Metascore, najwyżej ocenione), gry na półce, rozpoczęte i ukończone w roku, ukończenia miesiąc po miesiącu, statusy, platformy, sklepy, najdłużej grane i backlog przeliczony na godziny HowLongToBeat z listą najkrótszych gier.

- **Statusy:** Backlog, Playing, Ongoing, Completed, Maxed, Shelved, Retired, Abandoned (w formularzu każdy ma krótki opis). Completed i Maxed liczą się jako ukończone w statystykach.
- **Tablica (strona startowa):** ciemny układ z czterema kolumnami – Gram, Play Next, Priorytet w backlogu (gry z ★) i Ukończone w tym roku – oraz paskiem roku (ukończone gry, godziny, backlog, średnia ocena, wykres miesięcy). Przeciągnij kartę do innej kolumny, żeby zmienić status (np. do Ukończonych = Completed z dzisiejszą datą); w Play Next przeciąganie zmienia kolejność. Na telefonie służą do tego przyciski na kartach (Zacznij, Ukończona, Odłóż, + Play Next, Bez priorytetu); przeciągnięcie do „Priorytet w backlogu” oznacza grę ★ priorytetem i wraca ją do backlogu. Wyszukiwarka i przyciski platform filtrują tablicę. Pełna lista gier z filtrami jest w zakładce **Kolekcja**: filtry (status, platforma, sklep, gatunek, format, długość, oceny, czas gry, ostatnio grane, tagi) są w panelu po lewej, a aktywne filtry widać nad listą jako chipy z ✕ („Wyczyść wszystko” zdejmuje wszystkie). Na telefonie panel otwiera przycisk „Filtry” jako pełny ekran z przyciskiem „Pokaż N gier”.
- **Motyw:** domyślnie ciemny; w Ustawieniach → Wygląd możesz wybrać jasny albo „jak w systemie”.
- **Wishlista i ceny (GG.deals):** status **Wishlist** oznacza grę, której jeszcze nie masz – nie liczy się do „Wszystkie”, statystyk ani planu; zobaczysz ją, wybierając status Wishlist w Kolekcji. Grę dodasz ręcznie (status Wishlist) albo przyciskiem „+ Wishlist” w oknie Podobne gry. Po dodaniu klucza API GG.deals (Ustawienia → Ceny z GG.deals; klucz generujesz w ustawieniach konta na gg.deals, darmowy do użytku prywatnego) aplikacja pokazuje najniższą aktualną cenę w zł (sklepy i keyshopy), a 🔥 oznacza cenę na poziomie najniższej w historii. Ceny odświeżają się same co 12 godzin albo przyciskiem „odśwież ceny”; sortowanie „Najtańsze (wishlist)”. Ceny szukane są po Steam App ID: brakujące uzupełnia RAWG, a z nowym kodem Workera także wyszukiwarka sklepu Steam; możesz też wpisać Steam App ID (albo wkleić link ze sklepu Steam) w edycji gry, zakładka Kolekcja. Jeśli GG.deals nie pozwoli pytać z przeglądarki, aplikacja użyje Workera – wklej wtedy w Cloudflare nowy kod z `worker/steam-worker.js` (opcjonalnie dodaj zmienną `GG_DEALS_KEY`).
- **Rok w grach:** Statystyki → „Rok w grach →” (albo „Podsumowanie roku” na Tablicy) – ukończone gry i godziny, porównanie z poprzednim rokiem, pierwsza i ostatnia gra, Twoje top 5, miesiące, najdłuższa i najkrótsza, platformy, gatunki i bilans. „Zapisz jako PDF” drukuje stronę do pliku.
- **Najlepsze gry wszech czasów:** Statystyki → „Najlepsze gry →”. Trzy listy do przełączania, każda odświeżana ręcznie („Odśwież”) i synchronizowana przez Dysk:
- **Okładki nowych gier ze Steam:** nowe gry na Steamie mają obrazki pod innym adresem niż starsze. Gdy domyślna okładka się nie wczyta, aplikacja pyta Workera (`?steamimg=`) o właściwy adres i zapisuje go w grze. Wymaga aktualnego kodu Workera.
- **Nadchodzące premiery:** w „Najlepsze i nadchodzące” → „Nadchodzące”: najbardziej wyczekiwane gry z premierą w ciągu 12 miesięcy (RAWG, wymaga klucza RAWG), pogrupowane po miesiącach lub posortowane wg popularności, z filtrem platform i przyciskiem „+ Wishlist”.
- **Co dziś zagrać?** – przycisk na Tablicy. Losuje 3 różne propozycje z backlogu, rozpoczętych i odłożonych gier. Wagi: Play Next, priorytet, oceny krytyków, jak długo gra czeka, a do tego ile masz dziś czasu (HLTB), platforma i klimat (gatunek). „Gram dziś” zmienia status na Playing, „Nie dziś” podmienia propozycję.
  - **Metacritic 100** – lista „Best Games of All Time” z metacritic.com (pobiera Worker); bez nowego Workera aplikacja użyje ocen Metacritic z RAWG, które bywają nieaktualne,
  - **OpenCritic 100** – lista „Best Games of All Time” z OpenCritic (pobiera Worker),
  - **RAWG 250** – RAWG nie udostępnia w API swojej listy „All time top 250”, więc aplikacja bierze 1000 najczęściej dodawanych gier i wybiera 250 z najwyższą oceną graczy (min. 300 ocen).
  Przy każdej grze widać, czy ją masz, w jakim statusie i z jaką Twoją oceną; brakujące dodasz przyciskiem „+ Wishlist”. Filtry: Wszystkie, Mam, Ukończone, W backlogu, Nie mam.
- **Porządki w backlogu:** przycisk na dole panelu filtrów w Kolekcji (albo Ustawienia → Duplikaty i porządki). Cztery grupy: dema/testy/DLC/soundtracki, ta sama gra w różnych wydaniach (np. „Digital Edition”), gry zaczęte i nieruszane od ponad 2 lat oraz słabo oceniane (krytycy < 65). Przy każdej: Abandoned, Retired, Usuń albo Zostaw (gra znika z porządków na stałe); każdą zmianę można cofnąć.
- **Filtr statusów na półce:** statusy można łączyć i wykluczać. Pierwsze kliknięcie pokazuje status (kilka wybranych łączy się, np. Playing + Play Next), drugie go ukrywa (przekreślony, np. „wszystkie bez Ongoing”), trzecie wyłącza. „Wszystkie” czyści filtr.
- **Edycja gry:** okno ma trzy zakładki – Podstawowe (status, daty, ocena, godziny, priorytet, Play Next), Kolekcja (platformy, listy, sklepy; liczba przy nazwie to zaznaczone pozycje) i Notatki i dane (notatki, oceny, HLTB, czas wg źródeł). Przyciski Zapisz/Anuluj są zawsze widoczne na dole; Ctrl+Enter zapisuje z każdej zakładki.
- **Ręczne łączenie rekordów:** w edycji gry „Połącz z…” – wyszukaj drugi rekord tej samej gry (np. polski i angielski tytuł) i wybierz rekord główny. Albo w Kolekcji: „Zaznacz”, zaznacz 2+ gry i kliknij „Połącz”. Rekord główny zachowuje tytuł, status, daty i ocenę; pozostałe dokładają platformy, sklepy, czas gry z każdego źródła, osiągnięcia, notatki i dziennik. Można cofnąć.
- **Pomijanie gier przy imporcie:** w podglądzie importu (Steam, GOG, Epic, Xbox, Amazon) odznacz niechciane gry i zaznacz „Odznaczonych gier nie proponuj przy kolejnych importach”. Trafią do Ustawienia → Usunięte gry, skąd można je przywrócić („Pozwól zaimportować”).
- **Usunięte gry nie wracają:** gra usunięta z półki (w edycji albo hurtowo) jest zapamiętana i importy z GG.deals, Steam i Exophase jej nie dodają ponownie – np. dema. Listę znajdziesz w Ustawienia → Usunięte gry; „Pozwól zaimportować” przywraca grę do importów. Połączenie duplikatów nie blokuje importu.
- **Eksport listy:** link „Eksportuj listę…” pod filtrami zapisuje to, co akurat widzisz na półce (z filtrami i sortowaniem) do pliku: Excel (.xlsx – wszystkie kolumny, filtry w nagłówku), CSV (średniki, do Arkuszy Google/Numbers) albo tekst (.txt – prosta lista do wklejenia).
- **Podobne gry:** w edycji gry przycisk „Podobne gry” pokazuje 3 podobne gry, które już masz (z linkiem do ich edycji), i 3 warte kupienia spoza kolekcji (z linkiem do cen na GG.deals i do RAWG); „Pokaż więcej” dokłada kolejne. Podobieństwo liczone jest z tagów i gatunków RAWG oraz serii gry (wymaga klucza RAWG). Dopasowanie w kolekcji jest dokładniejsze, gdy gry mają tagi – przycisk „Pobierz tagi dla kolekcji” uzupełnia je jednym zapytaniem na grę; nowe pobrania z RAWG zapisują tagi same.
- **Filtr tagów:** w „Więcej filtrów” wpisz tag (z podpowiedziami) albo kliknij jeden z najczęstszych. Kilka tagów łączy się „i” – gra musi mieć wszystkie; ✕ usuwa tag z filtra. Wyszukiwarka też przeszukuje tagi. Tagi gry widać w edycji (zakładka Notatki i dane) i w oknie podobnych gier – kliknięcie tagu pokazuje na półce wszystkie gry z tym tagiem. Jeśli gry nie mają tagów, link „Pobierz tagi z RAWG”/„Uzupełnij” je pobiera.
- **Plan grania (zakładka Plan):** układa kolejność ogrywania backlogu i szacuje daty.
  - Najpierw gry, w które grasz teraz (pozostały czas = HLTB minus zagrane godziny), potem kolejka Play Next, potem reszta backlogu.
  - Kolejność liczy algorytm z suwakami „Co jest ważne”: priorytet ★, oceny (Metascore/OpenCritic/RAWG), krótkie gry, najdłużej czekające, różnorodność gatunków (kara za te same gatunki co ostatnio) i przeplatanie długich i krótkich. Gotowe zestawy: Zrównoważony, Najpierw najlepsze, Szybko zmniejszyć backlog, Najstarsze najpierw.
  - Daty wynikają z godzin w tygodniu i liczby gier naraz; gry bez HLTB liczone są po wybranej liczbie godzin.
  - „Pomiń” usuwa grę z planu (zostaje na półce), „+ Play Next” dodaje ją do kolejki, a „Ustaw pierwsze 5 jako Play Next” zastępuje kolejkę początkiem planu. Ustawienia planu synchronizują się przez Dysk.
- **Daty:** „Zacznij” wpisuje dzisiejszą datę rozpoczęcia, „Completed” – datę zakończenia. Obie możesz poprawić ręcznie.
- **Teraz gram:** gry w trakcie na górze, z liczbą dni od startu.
- **Platformy:** PC, Xbox Series X, Nintendo Switch 2, GeForce Now, Inna – każda z własnym kolorem.
- Format, ocena 1–10, godziny gry, notatki, gwiazdka priorytetu.
- Wyszukiwarka, filtr platform, sortowanie, statystyki i wykres ukończeń w roku.
- **Import biblioteki Steam** z godzinami gry i okładkami (wymaga Workera, patrz krok 2).
- Kopia zapasowa do pliku JSON i wczytywanie z pliku (także kopii z wersji testowej w Claude).
- Działa offline i synchronizuje się po powrocie sieci.

---

## Krok 1. GitHub Pages

1. W repozytorium wejdź w **Settings → Pages**.
2. Jako **Source** wybierz „Deploy from a branch”, gałąź `main`, folder `/ (root)` i zapisz.
3. Po minucie aplikacja będzie pod adresem `https://filmowybb-create.github.io/gry/`.

**Google:** nic nie trzeba ustawiać. Aplikacja używa tego samego Client ID co Zadania, a adres `https://filmowybb-create.github.io` jest już dodany w Google Cloud. W aplikacji wejdź w **⚙ Ustawienia → Połącz z Google**. Google zapyta tylko o dostęp do ukrytego folderu aplikacji na Dysku.

## Krok 2. Import ze Steam (ok. 10 min, jednorazowo)

Steam nie pozwala stronom pytać swojego API bezpośrednio, a klucza API nie wolno trzymać w kodzie strony (repozytorium jest publiczne). Dlatego listę gier pobiera mały, darmowy **Cloudflare Worker**, który trzyma klucz u siebie.

1. **Klucz Steam API:** wejdź na https://steamcommunity.com/dev/apikey, zaloguj się, jako domenę wpisz `filmowybb-create.github.io` i skopiuj klucz.
2. **SteamID64:** na Steam kliknij swój profil → *Szczegóły konta*. Pod nazwą konta jest „Steam ID” – 17 cyfr zaczynających się od `7656…`. Możesz też wkleić link do profilu na https://steamid.io.
3. **Worker:**
   - załóż darmowe konto na https://dash.cloudflare.com;
   - **Workers & Pages → Create → Create Worker**, nazwij go np. `polka-steam` i kliknij **Deploy**;
   - **Edit code**, usuń przykładowy kod, wklej całą zawartość pliku `worker/steam-worker.js` z tego repozytorium i kliknij **Deploy**;
   - wejdź w **Settings → Variables and Secrets** i dodaj:
     - `STEAM_API_KEY` – typ **Secret**, klucz z punktu 1,
     - `STEAM_ID` – typ **Text**, numer z punktu 2,
     - `APP_TOKEN` – typ **Secret**, dowolne długie hasło (np. 30 losowych znaków); chroni Workera przed obcymi;
   - zapisz (**Deploy**). Adres Workera widać na górze, np. `https://polka-steam.twoja-nazwa.workers.dev`.
4. W aplikacji: **⚙ Ustawienia → Steam** wpisz adres Workera i ten sam `APP_TOKEN`. Ustawienia zapiszą się na Dysku, więc na telefonie nie trzeba ich wpisywać drugi raz.
5. Kliknij **Steam** na górnym pasku. Zobaczysz nowe gry z godzinami. Zaznacz, które dodać („Tylko grane” wybiera gry z czasem gry), i wybierz ich status. Gry, które już masz na półce jako PC, dostaną aktualne godziny i okładki.

### Gry z rodziny Steam (opcjonalnie)

W Workerze dodaj zmienną `FAMILY` (typ **Text**): adresy profili członków rodziny albo ich SteamID, oddzielone przecinkami, np.
`https://steamcommunity.com/id/NAZWA/, 76561199365763969`. Kliknij **Deploy**.

Przy imporcie pojawi się osobna lista „Z rodziny Steam” z grami, których nie masz – domyślnie nic nie jest zaznaczone. Dodane gry mają format „Rodzina Steam” i podpis, czyje są. Jeśli kupisz taką grę, następny import zmieni jej format na „Cyfrowa”.

Każdy członek rodziny musi mieć w ustawieniach prywatności Steam **Szczegóły gier** na „Publiczne”. Jeśli ktoś ma je ukryte, import pokaże to przy jego nazwie.

Import możesz powtarzać kiedy chcesz – nie robi duplikatów, a nowe zakupy pojawią się na liście.

> Jeśli Worker zwraca błąd o braku listy gier, sprawdź `STEAM_ID`, a w ustawieniach prywatności Steam ustaw **Szczegóły gier** na „Publiczne”.

## Import z GG.deals i Exophase (zakładka „Półka gier – eksport”)

GG.deals zbiera Twoje gry ze Steama, GOG, Epic, Amazon Prime Gaming, Microsoft Store/Xbox i Nintendo eShop. Aplikacja przenosi z niego tytuły, sklepy, platformy, Twoje tagi statusów (Beaten → Completed, Maxed out → Maxed, Shelved, Retired, Played, Abandoned/Dropped → Abandoned, Backlog) i oceny. DLC są pomijane.

1. W aplikacji wejdź w **⚙ Ustawienia → GG.deals** i przeciągnij przycisk **„Półka gier – eksport”** na pasek zakładek przeglądarki (jednorazowo).
2. Otwórz swoją kolekcję na gg.deals (np. link „Udostępnij”) i kliknij tę zakładkę. Po kilku sekundach pojawi się okienko – kliknij **Kopiuj**.
3. W aplikacji: **Import → GG.deals**, wklej i kliknij **Dalej**. Wybierz sklepy i zaimportuj.

Na GG.deals zakładka pyta o tryb:
- **Szybko** – lista, sklepy, statusy i czas gry (Steam, GOG).
- **Pełny** – dodatkowo Metascore, ocena graczy Metacritic, OpenCritic, opinie Steam i HowLongToBeat. GG.deals blokuje szybkie pobieranie, więc zakładka pobiera gry powoli (ok. 2–3 s na grę, pierwszy raz ok. 40 min na 1000 gier). Postęp jest zapamiętywany – możesz przerwać w każdej chwili, a następny eksport pobierze tylko brakujące gry. Jeśli GG.deals mimo to wstrzyma pobieranie, odczekaj 15–30 minut, odśwież stronę i uruchom zakładkę ponownie.

Na **exophase.com** (Twój profil) ta sama zakładka pobiera czas gry ze wszystkich platform – także Switcha i Xboxa – datę ostatniej gry i osiągnięcia. Gry, w które grałeś, a których nie ma na półce (np. z Game Pass), możesz dodać, wybierając platformy.

**Jedna gra:** w edycji gry kliknij „Odśwież z GG.deals ↗” – otworzy się strona tej gry na GG.deals. Kliknij tam zakładkę „Półka gier – eksport”: HLTB i oceny tej jednej gry trafią prosto do aplikacji (bez kopiowania i bez pobierania całej kolekcji).

Import możesz powtarzać – gry już będące na półce nie dublują się, tylko dostają aktualne dane. W imporcie z GG.deals wybierasz, co zrobić ze statusami gier, które już są na półce: nie zmieniać (domyślnie), zmienić tylko gry w Backlogu albo nadpisać statusami z GG.deals. Aplikacja zapamiętuje wybór.

## Oceny z RAWG (Metascore, ocena graczy, gatunki)

Po dodaniu klucza RAWG formularz „+ Dodaj grę” podpowiada gry już podczas pisania tytułu. Po wybraniu gry z listy aplikacja uzupełnia okładkę, Metascore, gatunki, datę premiery, platformę (np. Switch) i – jeśli gra jest na Steamie – jej identyfikator Steam. Przy istniejącej grze przycisk „Dopasuj w RAWG” pozwala poprawić błędne dopasowanie.

1. Wejdź na https://rawg.io/apidocs, kliknij **Get API Key**, załóż konto i wypełnij krótki formularz (projekt: „Półka gier”, adres: `https://filmowybb-create.github.io/gry/`).
2. W aplikacji: **Import → Oceny z RAWG**, wklej klucz i kliknij **Pobierz**. Klucz zapisuje się na Dysku.

Pobieranie całej półki trwa kilka minut. Następnym razem aplikacja pobierze tylko gry bez danych (albo starsze niż 90 dni). Metascore z GG.deals nie jest nadpisywany, chyba że zaznaczysz tę opcję. Gatunki trafiają do wyszukiwarki (wpisz np. „RPG”) i do statystyk. Darmowy plan RAWG: 20 000 zapytań miesięcznie, tylko do użytku niekomercyjnego, z linkiem do RAWG (jest w stopce).

## Krok 3. Zainstaluj na urządzeniach

- **Windows:** otwórz adres w Edge lub Chrome i kliknij ikonę instalacji na pasku adresu.
- **Android:** w Chrome menu **⋮ → Zainstaluj aplikację**.

Na każdym urządzeniu połącz się z Google w Ustawieniach – dane same się połączą.

---

## Dobrze wiedzieć

- **Sesja Google trwa godzinę.** Po jej wygaśnięciu pierwsze dotknięcie ekranu otwiera na moment okno Google, które samo się zamyka.
- **Konflikty:** gdy zmienisz tę samą grę na dwóch urządzeniach, wygrywa późniejsza zmiana.
- **Przeniesienie danych z wersji testowej w Claude:** tam kliknij „Kopiuj kopię zapasową (JSON)”, wklej do pliku `.json` w Notatniku i wczytaj go w **Ustawienia → Wczytaj z pliku**.
- **Aktualizacja aplikacji:** podmień pliki w repozytorium. Po ponownym otwarciu aplikacja pobierze nową wersję.

## Struktura plików

```
index.html              – szkielet strony
css/app.css             – wygląd (jasny/ciemny, układ na telefon)
js/store.js             – dane lokalne i łączenie zmian
js/google.js            – logowanie Google i synchronizacja przez Dysk
js/app.js               – interfejs i import ze Steam
sw.js                   – praca offline
manifest.webmanifest    – instalacja jako aplikacja
icons/                  – ikony
worker/steam-worker.js  – kod Cloudflare Workera (nie jest częścią strony)
```
