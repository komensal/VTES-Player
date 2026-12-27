# Jak zagrać z botami, które myślą modelem

Ta strona jest dla Ciebie: grasz, ale nie używasz terminala.

## Uruchomienie

1. Otwórz folder `VTES-Player-boty`.
2. Kliknij dwukrotnie `Play VTES.bat`. Czarne okno to serwer gry: zostaw je otwarte.
   Przeglądarka otworzy się sama. Zamknięcie czarnego okna kończy grę.
3. Ten plik uruchamia kopię gry z folderu `VTES-Player-boty`, nie z innego. Jeśli port
   5173 zajmuje druga kopia (z innego folderu), ta wybierze następny wolny port (5174)
   i otworzy przeglądarkę pod właściwym adresem. Obie kopie mogą działać naraz.

## Wybór silnika dla bota

Kliknij **Host a game**. Przy każdym bocie są dwa wybory:

- **Strategist** (planuje turę): `None`, albo model, np. `Muse Ember`. `None` to brak planu.
- **Tactician** (gra pojedyncze ruchy): styl (`Balanced`, `Bruiser`...) albo model
  oznaczony `- every move`. Model jako Tactician pyta o każdy wybór, więc jest wolny
  i zużywa dużo zapytań.

Wiersze **All bots** ustawiają to samo dla wszystkich botów. Silnik z dopiskiem `(paid)`
jest płatny: gra nie wybierze go sama, tylko gdy Ty go wybierzesz. Przełącznik jawnych
list talii (open decklists) w ustawieniach stołu pokazuje botom listy talii wszystkich.
Uwaga: wtedy dostawca modelu widzi te listy.

## Co znaczą komunikaty na dole

- `Bot 2 · Muse Ember is thinking… 0:42` - model myśli, a zegar liczy czas. Odpowiedź
  często trwa pół minuty, czasem ponad cztery minuty. To nie awaria.
- `is waiting for a free request slot…` - gra pilnuje limitu zapytań na minutę.
- `the provider is busy, waiting…` - dostawca chwilowo odmawia. Gra czeka.
- `try 2 of 3: the last answer had no move…` - poprzednia odpowiedź nie nadawała się,
  trwa kolejna próba (z trzech).

Komunikat jest zawsze taki sam, niezależnie od tego, o co bot pyta.

## Gdy pojawi się propozycja zmiany silnika

Po trzech nieudanych próbach z rzędu (albo od razu, gdy klucz jest odrzucony lub silnik
nie istnieje) gra **zatrzymuje się** i pokazuje, który bot, która warstwa i dlaczego.
Gra czeka tak długo, jak trzeba, i sama niczego nie zmienia. Masz trzy wyjścia:

- **Try again** - ten sam silnik, to samo pytanie, licznik prób od nowa.
- Inny silnik z listy (przy nim: `paid`, oraz `failed earlier`, jeśli już zawiódł w tej grze).
- **Balanced** (dla Strategist: `No strategist, the tactician plays alone`).

Gdy kilka botów używa tego silnika, możesz wybrać **This seat only** albo
**Every bot seat using ...** (domyślne). Wtedy pojawia się jedno pytanie, nie po jednym na bota.

## Zmiana silnika w trakcie gry

Przy nazwie bota jest przycisk **Engines**. Otwiera ten sam wybór dla Strategist i Tactician.
Zmiana działa od następnej decyzji bota, a jeśli bot właśnie czeka na model - od razu
(zapytanie jest anulowane i pytany jest nowy silnik). Każda zmiana trafia do dziennika gry.

## Cofnij, restart, wczytanie

**Undo**, restart i wczytanie zamykają otwartą propozycję i anulują zapytania.
Wybrane silniki zostają. Zapisana gra pamięta silniki; jeśli silnika nie ma już w
konfiguracji, propozycja pojawi się przed pierwszą decyzją tego bota.

## Gdzie są dzienniki

W folderze `VTES-Player-boty\logs\` - jeden plik `.log` na rozegraną grę. Zmiany silników
są w nim zapisane liniami zaczynającymi się od `--`.
