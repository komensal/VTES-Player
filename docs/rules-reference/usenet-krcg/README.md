# Pełna migawka archiwum reguł KRCG

`archive.json.gz` jest lokalną kopią kompletnego archiwum udostępnionego przez
[usenet.krcg.org](https://usenet.krcg.org/) pod adresem
<https://usenet.krcg.org/archive.json.gz>. To nie jest kolejna ręcznie
wyselekcjonowana lista interpretacji: archiwum zawiera wszystkie zachowane
wątki, w których uczestniczyli kolejni Rules Directorzy, wraz z pytaniami,
odpowiedziami i kontekstem dyskusji.

Migawka z 2026-11-28 obejmuje **14 465 wątków i 176 753 wiadomości** od 1994
roku do `2026-11-25T12:17:00`. Każdy wątek zawiera `ThreadId`, źródłowy `Url`,
`Title` i `Messages`; każda wiadomość zawiera `Author`, `Date` i `Body`.
Dokładne sumy kontrolne, rozmiary i wynik kontroli pokrycia są w
`metadata.json`.

Lokalne `../vtes-rulings/rulings.yaml` pozostaje kuratowaną bazą 2 294
interpretacji. Ten zrzut jest szerszym źródłem kontrolnym: wszystkie 1 406
odnośników z `references.yaml`, które identyfikują wątek archiwum, zostało
odnalezionych w migawce. Pozostałe 13 odnośników to dziewięć sekcji rulebooka
i cztery publikacje RTR spoza archiwum wątków, a nie brakujące wątki Usenetu.

## Odczyt

Po rozpakowaniu plik zawiera jeden obiekt JSON z polami `LastPost` i `Threads`.
Przykład odczytu bez instalowania zależności:

```sh
python -c "import gzip,json; a=json.load(gzip.open('docs/rules-reference/usenet-krcg/archive.json.gz', encoding='utf-8')); print(a['LastPost'], len(a['Threads']))"
```

Duży plik binarny jest lokalnym materiałem referencyjnym i jest wykluczony przez
`.gitignore`; `metadata.json` pozwala pobrać i zweryfikować identyczną migawkę.
Prawa do treści wiadomości należą do ich autorów. Opis pochodzenia danych:
<https://usenet.krcg.org/about/> oraz
<https://github.com/vtes-biased/newsgroup-archive>.
