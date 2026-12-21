# Code review: `siec-wartosci-v3`

- **Zakres:** `4bb5b4c..9632db6` (`ebf580a` — v0.15.22, `9632db6` — v0.15.23)
- **Data review:** 2026-12-21
- **Przedmiot:** implementacja, testy, dokumentacja i artefakty OpenSpec dla zmiany `openspec/changes/siec-wartosci-v3/`
- **Tryb:** review bez zmian w implementacji; nic nie zostało zcommitowane ani wypchnięte

## Werdykt

**Implementacja nie jest jeszcze gotowa do zamknięcia zmiany ani do uruchomienia generacji 4 bez domknięcia poniższych punktów.**

Rdzeń zmiany — rola generatora i zamrożona kopia z SHA1, sekwencyjny bench z granicami O'Brien–Fleminga i SE per deal, próbki `p`/`seq`/`v` oraz cele TD(λ) z podpisem checkpointu — jest zaimplementowany spójnie z designem i dobrze pokryty testami jednostkowymi. Nie znalazłem błędu merytorycznego w obliczeniach sekwencyjnego benchu ani w wyznaczaniu celów TD(λ).

Jednak:

1. **Otwarty jest obowiązkowy punkt 2.6** (pomiar SE per gra vs per deal i bench A/A przed generacją 4), a mimo to `5.1` jest odhaczone, choć deklaruje uwzględnienie tych pomiarów.
2. **Live page nie realizuje kontraktu** z zadania 1.5/D2: nie pokazuje generatora, którym grano, ani decyzji o generatorze; nie pokazuje też wyników ukończonych looków w trakcie sekwencyjnego benchu.
3. Kilka ścieżek brzegowych może pozostawić niespójny stan lub wykonać decyzję ponownie (archiwum `gen-N.json`, okno crashu między zapisami stanu, zbyt późna walidacja λ, ograniczony check hash kopii przy resume).
4. **Artefakty gen-3 nie są w gitcie** (`models/` i `reports/` są untracked), mimo że nagłówek runnera mówi, że są commitowane; w HEAD nie ma plików wymaganych przez zadanie 1.6.

## Weryfikacja wykonana w trakcie review

- `npm run typecheck` — passed.
- Testy celowane wartości: `sequential.test.ts` (17), `samples.test.ts` (15), `generation.test.ts` (37), `td-targets.test.ts` (5), `selfplay-run.test.ts` — passed.
- `npx vite build` — passed (ostrzeżenie o chunkach > 500 kB, bez błędu).
- Pełny `npm test` uruchomiony równolegle z buildem zakończył się 12 timeoutami w 7 plikach (głównie mostki LLM/Ollama oraz timeouty workerów Vitest); te same 7 plików uruchomione osobno przeszły w całości (88/88 testów). Nie jest to czysty pełny zielony przebieg — przed zamknięciem warto powtórzyć `npm test` bez obciążenia równoległego.
- Lokalne artefakty gen-3: `models/value/generator.json`, `models/value/gen-3.json` i `data/value/gen-3/model.json` mają SHA1 `88948fdb203126f4acc6eb09ca91dea107e0e1c2`, zgodny z `models/value/generator.meta.json`; meta zawiera `generation: 3`, `reason: "owner"`, `benchKey: "owner"` i wyniki 100/300 dealów.
- `git ls-files models reports` jest puste; `git status --short` pokazuje `?? models/`, `?? reports/`, `?? Generation 3.bat` i `?? scripts/__pycache__/`. `reports/value/live.html` jest ignorowany przez `.gitignore`.

## Potwierdzone mocne strony

- **Generator i champion są rozdzielone poprawnie:** `currentGenerator()` wybiera `generator.json`, potem championa, potem `null`; nowa generacja kopiuje model do `data/value/gen-N/generator.json` i zapisuje `{generation, sha1, file}` w `state.json` oraz `run.json` (`scripts/value/generation.ts:271-282`, `474-483`, `scripts/value/selfplay-run.ts:71-93`).
- **Sekwencyjny bench:** walidacja liczby i długości looków, stałe OBF, zatrzymania (`bench-errors`, `worse`, `better`, `futility`, `last`), per-deal SE i `firstDeal` są zgodne z D2 (`scripts/value/sequential.ts`, testy w `tests/ai/value/sequential.test.ts`).
- **TD(λ):** łańcuchy po `(folder, game, seat)` z sortowaniem po `seq` i remisem `turn` przed `quiet`, pominięcie próbek bez wymaganych pól, walidacja i wybór epoki wobec finalnego wyniku, λ i hash generatorów w sygnaturze checkpointu oraz w podsumowaniu (`scripts/train_value.py:212-233`, `514-583`, `655-664`).
- **Próbki:** `p` i `seq` są zapisywane dla nowych przebiegów, `v` tylko przy istnieniu generatora i tylko dla próbek, które przetrwały reservoir; stare shardy czytają się bez zmian (`src/ai/value/selfplay-game.ts:158-163`, `scripts/value/shard.ts:114-120`, `tests/ai/value/samples.test.ts:218-262`).
- **Raport:** zawiera osobną sekcję „Generator decision” oraz tabelę looków z SE, granicą i decyzją (`scripts/value/report.ts:85-111`, `190-197`).

## Ustalenia

### F1 — [Blokujący] Brak wymaganych pomiarów 2.6, a 5.1 jest błędnie oznaczone jako wykonane

**Dowód:** `openspec/changes/siec-wartosci-v3/tasks.md:18` ma `[ ] 2.6`, ale `tasks.md:38` ma `[x] 5.1` z opisem obejmującym „measurements of 2.6 and 3.3”. `docs/value-network-design.md:452-460` zawiera wyłącznie pomiary λ=1, λ=0.7 i kosztu `v`; brakuje:

- porównania SE per gra i per deal obok siebie na benchu 200 dealów,
- wyniku benchu A/A (champion przeciwko sobie, 200 dealów),
- ewentualnej korekty liczb w D2 na podstawie tych pomiarów.

**Wpływ:** to jest jawnie ustawiona bramka przed generacją 4 (`tasks.md:18`), a jednocześnie zmiana deklaruje ją jako zamkniętą w 5.1. Bez tego nie wiadomo, czy założone w D2 `SE · sqrt(deals) ≈ 0.62` oraz progi OBF odpowiadają rzeczywistej zmienności między dealami.

**Sugestia:** wykonać oba pomiary na 200 dealach, zapisać liczby w §12 dokumentacji, zaktualizować D2 jeśli trzeba, dopiero potem odhaczyć 2.6 i zweryfikować 5.1.

### F2 — [Wysoki] Live page nie pokazuje generatora, którym grano, ani decyzji o generatorze

**Dowód:** `scripts/value/live.ts:31-46` w `LiveStatus` nie ma żadnych pól generatora ani decyzji o nim; `renderLive` pokazuje jedynie `s.decision` (`live.ts:103`). `scripts/value/generation.ts:498` inicjalizuje live bez generatora, a na końcu `generation.ts:800-803` ustawia wyłącznie `live.decision = decision.reason`, czyli powód decyzji promocyjnej — nigdy `state.generatorDecision` ani informacji, z jakim generatorem grano.

**Wymaganie:** `tasks.md:8` (1.5) mówi wprost: „Report and live page name the generator played with and the generator decision”; D2 (`design.md:126-135`) powtarza, że raport i live page mają pokazywać decyzję o generatorze oraz generator, z którym grała generacja. Testy sprawdzają tekst generatora tylko w raporcie (`tests/ai/value/generation.test.ts:676-677`), nie na live page.

**Wpływ:** użytkownik śledzący długi run na `live.html` nie widzi, który generator jest używany, ani czy kandydat został generatorem; widzi tylko decyzję championa. To niespełniony wymóg kontraktu i mylący obraz, bo champion i generator mogą się różnić.

**Sugestia:** dodać do `LiveStatus` np. `generatorPlayed: {generation, sha1, file} | null` oraz `generatorDecision: {becomesGenerator, reason, generatorFile} | null`; wypełniać je przy starcie i po decyzji, renderować w `renderLive`, dodać testy na `readLive`/HTML po zakończonym runie (zarówno dla `becomesGenerator: true`, jak i `false`).

### F3 — [Średni] Live page nie publikuje wyników ukończonych looków sekwencyjnego benchu

**Dowód:** w pętli looków `scripts/value/generation.ts:692-708` wynik jest zapisywany do `state.seqBench` i wyłącznie po zatrzymaniu benchu trafia do `state.benches` (`generation.ts:702-707`). `emit()` buduje `live.benches` wyłącznie z `state.benches` (`generation.ts:500-506`). Przed zakończeniem benchu oraz po przerwaniu w trakcie kolejnego looku live page nie ma zatem podsumowania looków 1..k-1, mimo że są one już policzone przez `scoreBench`.

**Wymaganie:** `tasks.md:16` (2.4) i `design.md:126-129` wymagają, aby raport i live page były oceniane przez `scoreBench` po wszystkich ukończonych lookach.

**Wpływ:** brak podglądu częściowych wyników w najdłuższym etapie oraz brak wyników looków na stronie po zatrzymaniu w środku looku; użytkownik widzi tylko pasek postępu.

**Sugestia:** po każdym zakończonym looku budować tymczasowy `BenchOutcome` z `looks` i wrzucać go do `live.benches` (lub osobnej sekcji looków) przed `emit()`, a także odtwarzać go z `state.seqBench` przy resume. Dodać test live page po pierwszym looku i po przerwaniu w drugim.

### F4 — [Średni] Generators-only archive pomija istniejący `models/value/gen-N.json`

**Dowód:** `scripts/value/generation.ts:761-762`:

```ts
const numbered = path.join(p.modelsDir, `gen-${o.generation}.json`);
if (!existsSync(numbered)) copyFileSync(p.model, numbered);
```

Dla ścieżki promocji ten sam plik jest nadpisywany bezwarunkowo (`generation.ts:744-745`). Jeśli `gen-N.json` już istnieje — np. po wcześniejszym przebiegu tej samej generacji z `--restart` albo po przerwaniu i ponownym treningu — nowy kandydat trafia do `generator.json`, ale archiwum `gen-N.json` zostaje stare.

**Wpływ:** `generator.json` i archiwum pod numerem generacji mogą wskazywać różne modele; gwarancja z D1 („candidate becomes the generator without being promoted, its model is also kept as `models/value/gen-N.json`”) jest złamana. Odtworzenie generatora z archiwum da inny model niż faktycznie używany.

**Sugestia:** w gałęzi generator-only nadpisywać `gen-N.json` atomowo (lub weryfikować SHA1 i podmieniać niezgodny plik); dodać test z preistniejącym starym `gen-2.json` i `--restart`.

### F5 — [Średni] Decyzja o generatorze nie jest atomowa względem zapisu plików; okno crashu pozwala wykonać ją ponownie

**Dowód:** `scripts/value/generation.ts:750-751` zapisuje `state.promotion`, ale dopiero `generation.ts:753-767` podejmuje decyzję o generatorze, kopiuje pliki (`gen-N.json`, `generator.json`, `generator.meta.json`) i na końcu zapisuje `state.generatorDecision`. Crash między tymi punktami pozostawia `state.step === "done"` bez `generatorDecision`, ale z ewentualnie już zmienionymi plikami. Ponowny run wchodzi w blok `if (!state.generatorDecision)` i wykonuje go od nowa. Jeśli w międzyczasie nowsza generacja zmieniła `generator.json`, stary run może go nadpisać, łamiąc „decided once” (`specs/value-generations/spec.md:50-56`).

**Wpływ:** wąskie okno awarii może zmienić generator niezgodnie z zasadą „raz podjęta decyzja”; nawet bez późniejszej generacji pliki są zapisywane ponownie bez zapisanej decyzji.

**Sugestia:** najpierw zapisywać w jednym stanie obie decyzje (promocję i generator, np. ze statusem „do zmaterializowania”), następnie idempotentnie materializować pliki na podstawie zapisanej decyzji przy każdym wejściu; albo wprowadzić etap uzgadniania plików po restarcie. Test: symulowany wyjątek po zapisie `state.promotion` i po kopii plików, następnie zmiana `generator.json` przez późniejszą generację i rerun.

### F6 — [Średni] Walidacja λ następuje dopiero w trenerze, po zakończeniu self-play

**Dowód:** `scripts/generation.mts:92` przyjmuje dowolną skończoną liczbę jako `--lambda`, a `runGeneration` w `scripts/value/generation.ts:448-483` nie sprawdza zakresu przed startem self-play. Dopiero `scripts/train_value.py:442-443` odrzuca λ spoza `[0, 1]`, już po godzinach self-play. Dodatkowo niepoprawne λ zostaje zamrożone w `state.options`, więc późniejsza próba poprawy wymaga `--restart` (albo zachowania złego λ).

**Wymaganie:** λ ma być w `[0, 1]` (`specs/value-network/spec.md:5-9`), a walidacja ustawień startowych powinna następować przed wykonaniem pracy (analogicznie do `looksOf` w `generation.ts:472-473`).

**Sugestia:** walidować `lambda` (skończona liczba z `[0, 1]`) na początku `runGeneration`, przed utworzeniem stanu i przed self-play; dodać test, że `lambda: 1.5` / `-0.1` / `NaN` jest odrzucane bez wywołania `selfplay`.

### F7 — [Średni] Brak automatycznego testu równoważności λ=1 z poprzednim trenerem

**Dowód:** `tasks.md:35` (4.6) wymaga testu „λ = 1 gives identical weights to the old trainer on a fixture”. Tymczasem `tests/ai/value/td-targets.test.ts:11-39` sprawdza wyłącznie `selftest-td`, czyli funkcję `td_targets` na ręcznie zbudowanych łańcuchach; nie uruchamia treningu ani nie porównuje wag. Pomiary `1.2e-7` w `docs/value-network-design.md:454-455` są opisane jako ręczny eksperyment na prawdziwym shardzie, nie jako powtarzalny test. W `design.md:190-196` usunięto nawet zdanie o pinowaniu testem, ale spec (`specs/value-network/spec.md:5-13`) i zadanie 4.6 nadal wymagają tej gwarancji.

**Wpływ:** regresja w domyślnej ścieżce λ=1 nie zostanie wykryta automatycznie; ręczny pomiar nie chroni przyszłych zmian w trenerze.

**Sugestia:** dodać test na małym fixture (stały seed i dane): referencyjne wagi z poprzedniego trenera albo porównanie ścieżki bez `--lambda` z jawnym `--lambda 1` oraz z bezpośrednim celem `y`, z tolerancją uwzględniającą niedeterminizm CPU. Jeśli celowo rezygnujemy z automatycznego testu, trzeba jawnie zaktualizować 4.6 i spec zamiast pozostawiać sprzeczność.

### F8 — [Niski] Check hash kopii generatora tylko w fazie `selfplay`; `currentGenerator` nie weryfikuje SHA1 z meta

**Dowód:** `scripts/value/generation.ts:465-469` sprawdza SHA1 kopii wyłącznie gdy `state.step === "selfplay"`. Wymaganie `specs/value-generations/spec.md:14-26` mówi „A resume SHALL check the copy's hash and refuse to continue if it differs” bez zawężenia do fazy. Zmiana kopii przy resume z fazy `training`/`bench` nie zostanie wykryta. Dodatkowo `currentGenerator()` (`generation.ts:271-282`) czyta `generation` z `generator.meta.json`, ale nie porównuje zapisanego tam `sha1` z rzeczywistym `generator.json`; przy nieaktualnym meta stan i raport dostaną błędny numer generacji przy poprawnym SHA1 liczonego od pliku.

**Wpływ:** praktycznie niewielki — kopia po self-play nie jest już używana do liczenia `v` — ale niezgodność z literalnym wymogiem i ryzyko błędnej metryki generatora.

**Sugestia:** sprawdzać hash kopii przy każdym resume, o ile `state.generator` istnieje; w `currentGenerator` weryfikować `meta.sha1` względem pliku (i przy niezgodności odmawiać lub odrzucać meta). Dodać testy dla resume z fazy training/bench oraz starego meta.

### F9 — [Niski] Precyzja `v` i obsługa wartości nieskończonych

**Dowód:** `scripts/value/shard.ts:117` zapisuje `v` jako `Number(s.estimate.toFixed(6))`, co zaokrągla wynik forward passu do 6 miejsc po przecinku, a test `tests/ai/value/samples.test.ts:257-258` porównuje linię tylko z tolerancją 5 miejsc. Wymaganie `specs/selfplay-data/spec.md:22` mówi, że `v` „equals the generator copy's forward pass on that sample's encoding”. Z kolei `scripts/train_value.py:221` filtruje `~np.isnan(v)`, więc `+Inf`/`-Inf` przechodzą jako poprawne estymaty i mogą zatruć cele TD.

**Wpływ:** niewielki (błąd zaokrąglenia ≤ 5e-7) i teoretyczny (Inf z uszkodzonego modelu), ale łatwe do usunięcia.

**Sugestia:** zapisywać pełny float (ew. `Math.fround` lub bez zaokrąglania) albo zmienić kontrakt na jawną tolerancję; w `td_targets` użyć `np.isfinite(v)` i dodać przypadek Inf do selftestu.

### F10 — [Niski] Tabela per-precon w raporcie sekwencyjnym używa zwykłej istotności gier

**Dowód:** `scripts/value/report.ts:94-104` pokazuje wiersze per precon z `p.summary.significant` i `p.summary.margin` wyliczonymi przez `scoreBench` na poziomie gier, a dopiero wiersz „all” i tabela looków używają per-deal SE i granicy sekwencyjnej. Komunikat pod tabelą (`report.ts:103`) wyjaśnia per-deal tylko dla wiersza „all” i looków, ale nagłówki „verdict” per precon mogą sugerować potwierdzoną różnicę po korekcie na wielokrotne looki.

**Wpływ:** ryzyko błędnej interpretacji wyników podgrup; nie wpływa na samą decyzję promocyjną, która używa `overall`.

**Sugestia:** oznaczyć wiersze per-precon jako opisowe / zwykłe 95% na poziomie gier albo przeliczyć je per deal i opisać brak korekty sekwencyjnej dla podgrup.

### F11 — [Wysoki — stan repozytorium] Artefakty gen-3 i raporty nie są w HEAD

**Dowód:** `git ls-files models reports` zwraca 0 plików; `git status --short` pokazuje `?? models/`, `?? reports/`. Commit `9632db6` zmienia tylko dokumentację, `tasks.md`, `package.json` i `src/version.ts` — nie zawiera `models/value/gen-3.json`, `generator.json` ani `generator.meta.json`. Tymczasem `scripts/value/generation.ts:13` deklaruje „models/ and reports/ are committed”, a `docs/value-network-design.md:447-450` i zadanie 1.6 opisują te pliki jako zainstalowane.

**Wpływ:** na tej maszynie generacja 4 użyje poprawnych plików (SHA1 zweryfikowany), ale w świeżym klonie lub po odtworzeniu z commita generator nie istnieje i `currentGenerator()` spadnie do championa gen-1. Decyzja właściciela o gen-3 nie jest więc utrwalona w repozytorium; raport `reports/value/gen-3.md` również jest tylko lokalny.

**Sugestia:** świadomie zdecydować, czy `models/value/{generator.json,generator.meta.json,gen-3.json,champion.json,champion.meta.json}` i raport mają być commitowane (zgodnie z deklaracją w runnerze), czy też zmienić politykę repozytorium i opisać ją w dokumentacji. Przed przekazaniem zmiany pliki wymagane przez 1.6 powinny być w commicie albo wyraźnie wskazane jako lokalne.

## Sugerowana kolejność przed generacją 4

1. Domknąć 2.6 (pomiary SE i A/A), wpisać wyniki do `docs/value-network-design.md`, skorygować 5.1.
2. Uzupełnić live page o generator/decyzję oraz wyniki ukończonych looków (F2, F3) i pokryć to testami.
3. Poprawić archiwizację `gen-N.json`, atomowość decyzji generatora, walidację λ i zakres sprawdzania hash kopii (F4, F5, F6, F8).
4. Dodać automatyczny test λ=1 (F7) lub formalnie zmienić kontrakt; rozstrzygnąć drobne F9–F10.
5. Zdecydować i uporządkować status artefaktów gen-3 w gitcie (F11).
6. Powtórzyć czysty `npm run typecheck`, `npm test` i `npx vite build`; następnie właściciel może uruchomić generację 4.

## Odpowiedź na review (v0.15.24)

| # | Status | Co zrobiono |
| --- | --- | --- |
| F1 | poprawione | Bench A/A (gen-1 przeciw gen-1, 200 dealów) zrobiony; okazał się zdegenerowany dla SE per deal (patrz `docs/value-network-design.md` §12), więc SE per gra vs per deal zmierzone dodatkowo na prawdziwej parze gen-3 przeciw gen-1, 200 dealów. 5.1 odznaczone do czasu wpisania obu wyników. |
| F2 | poprawione | `LiveStatus.generatorPlayed` i `generatorDecision`, sekcje „Generator” i „Generator decision” na stronie; test dla `becomesGenerator` true i false oraz dla generacji 1 bez generatora. |
| F3 | poprawione | `LiveStatus.looks`: tabela ukończonych looków po każdym looku i po wznowieniu (z `state.seqBench`); test po przerwaniu w drugim looku. |
| F4 | poprawione | Archiwum `gen-N.json` i `generator.json` zapisywane zawsze, atomowo (kopia + rename); test ze starym `gen-2.json`. |
| F5 | poprawione | Decyzja o generatorze zapisywana w stanie PRZED plikami (`materialized: false`, `sha1` kandydata); pliki zapisywane potem idempotentnie; rerun po awarii dopisuje pliki, ale nie nadpisuje generatora późniejszej generacji i odmawia, gdy `model.json` ma inny SHA1. Testy obu ścieżek. (Ta sama luka w zapisie promocji championa istniała przed v3 i nie jest tu ruszana.) |
| F6 | poprawione | λ sprawdzane na samym początku `runGeneration` (0..1, skończona); test 1.5 / −0.1 / NaN bez self-play i bez stanu. |
| F7 | poprawione | `tests/ai/value/lambda-one.test.ts`: trener z `4bb5b4c` (z gita) vs dzisiejszy bez `--lambda` i z `--lambda 1` na tych samych danych — różnica wag < 1e-5; kontrola pozytywna λ = 0.7 zmienia wagi. |
| F8 | poprawione | Hash kopii sprawdzany przy każdym wznowieniu; `currentGenerator` traktuje meta z innym SHA1 jako nieaktualne (generacja nieznana). Testy. |
| F9 | poprawione | `v` zapisywane pełną precyzją (i tylko skończone); trener używa `np.isfinite`; selftest z wartością nieskończoną. |
| F10 | poprawione | Pod tabelą precon w benchu sekwencyjnym: wiersze opisowe, per gra, zwykłe 95%, bez korekty na looki. |
| F11 | bez zmian (zasada właściciela) | `models/`, `reports/` i `data/` nie są commitowane — to stała decyzja właściciela. Poprawiony mylący komentarz w nagłówku runnera. Pliki gen-3 (SHA1 `88948fdb…`) są tylko lokalne; w świeżym klonie generatorem byłby champion. |
