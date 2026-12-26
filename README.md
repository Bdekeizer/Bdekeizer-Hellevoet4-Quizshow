# Hellevoet 4 Quizshow

Besloten live quiz voor de kampavond in Malmedy. Het project gebruikt een Cloudflare Worker, één SQLite Durable Object per sessie, WebSockets en een eigen KV-namespace voor de beelden. De vragenbank, antwoorden, teambeelden, hashes en geheime sleutels blijven buiten Git. De frontend en de server gebruiken JavaScript zonder runtime-afhankelijkheden. De TypeScript-domeinkern is een apart referentiemodel.

## De quiz spelen

1. Open op de telefoon of presentatielaptop `/host`, log in en maak een nieuwe spelronde aan. Iedereen speelt individueel met zijn eigen naam.
2. Kies **Andere tv koppelen** als je de quiz op je telefoon bedient. Open de eenmalige tv-link binnen vijf minuten op de presentatielaptop. De tv kan alleen dit spel weergeven en blijft ook na herladen gekoppeld. Op dezelfde laptop werkt ook **Open tv-scherm**. Kies **Volledig scherm**. Laat spelers de QR-code scannen of deel de aparte **Open als speler**-link in het dashboard. Die opent een aparte deelnemerstab, ook op dezelfde laptop.
3. De video's laden vanzelf. Als reserve kun je in de tv-lobby de uitgepakte map van mediapakket v2 selecteren. De tv controleert de inhoud van 25 MP4's. Een oude of verkeerde clip wordt overgeslagen en de online versie wordt gebruikt. Het spel zelf heeft internet nodig.
4. Met **Start intro** speel je de introductie op de tv af. Bij geblokkeerd geluid verschijnt op de tv de knop **Start intro met geluid**. De tv keert na afloop terug naar de QR-code. **Start quiz** sluit nieuwe inschrijvingen en opent de antwoordknoppen van de eerste tekstvraag direct. Laat **Tekstvragen direct openen** aanstaan, of zet dit uit voor handmatige timing.
5. Bij 6–8 wordt eerst het hele fragment getoond. **Open antwoorden** maakt de observatievraag en de keuzes zichtbaar. Mobiele spelers kunnen het fragment zelf gedempt bekijken. Gebruik de afspeelknoppen om zo nodig te herhalen.
6. Laat bij 41–50 de aanloop afspelen. Kies **Open antwoorden**, **Sluit antwoorden**, **Speel VAR-afloop** en pas daarna **Onthul antwoord**. De server toont de oplossing en berekent de punten bij die laatste stap. Elk goed antwoord is 100 punten waard. Gelijke scores delen dezelfde rang.
7. Toon tussenstanden en pauzes naar keuze. De pauzefilm herhaalt zich op de tv en verschijnt ook bij de eindstand. Exporteer de scores als CSV. Een sessie is 24 uur toegankelijk. Gebruik **Uitloggen** om de actieve quizmastercookie op dit toestel te wissen.

Bij wegvallende liveverbinding blijft het scherm via HTTP updates opvragen zolang internet beschikbaar is. Een speler kan in dezelfde browser opnieuw de QR-code openen of op het startscherm zijn deelname hervatten. Bij een ander toestel, een privétab of gewiste cookies werkt dit niet. Alleen de server bevestigt een ingediende keuze. Na onthulling staan de keuze, de juiste optie, punten en aantallen stemmen in beeld. De ranglijst toont acht namen per tv-pagina en wisselt om de acht seconden. Met de pijlen blader je zelf. Bij verminderde beweging start automatisch bladeren pas na een druk op **Automatisch**.

## Ontwikkeling

Gebruik Node 24. Voor de synthetische tests zijn geen privébestanden nodig.

```sh
npm run check
npm test
npm run build:demo
npm run test:integration
npm run dev
```

De lokale server luistert op 127.0.0.1. De Node-adapter emuleert Cloudflare met SQLite in geheugen en snapshots. Gebruik voor de echte quiz de private vragenbank `private-content/quiz.json`, de 14 lobbyminiaturen in `intro-photos.json`, de MP4-reserve onder `release/` en de online media onder `online/`, allemaal binnen `private-content/`. Voer `node scripts/check-media.mjs` en vervolgens `npm run build` uit. Het buildscript controleert de koppeling van de video’s en scheidt broninstructies van de vraagtekst.

Optionele browsertest met Python Playwright, Chromium en de private build. Start `HOST_KEY=local-test-only npm run dev` en voer in een tweede terminal `python tests/mobile_browser.py` uit. Stel zo nodig `CHROMIUM_PATH` in. Het script accepteert alleen loopback. De tests controleren de vragen, videonamen, afspelen, aanraakbediening en drie telefoonformaten. Gebruik ook `python tests/reliability_browser.py` met Playwright 1.48 of hoger voor tv-koppeling, verbroken WebSockets, opnieuw scannen, 25 scores en uitloggen.

## Projectindeling

- `apps/web/src/app.js` toont vragen en resultaten. `start.js` verzorgt instappen, `host.js` de bediening, `sync.js` het verbindingsherstel, `board.js` het klassement en `show.js` de videospeler, lokale reserve en het album. `pitch.css` bevat de openbare stadionachtergrond; `quiz-controls.css` bevat extra stem- en fotolayouts binnen het donkere clubthema. Persoonlijke foto’s zijn alleen zichtbaar binnen een geldige quizlobby of sessie.
- `apps/worker/src/` bevat de router, sessies, persistente spelkamers en toegangscontrole voor mediaverzoeken.
- `packages/game/engine.js` beheert spelregels, fases, stemmen en publieke weergave.
- `scripts/` bevat de build, mediacontrole en lokale adapter. `tests/` bevat de regressietests.
- `docs/` bevat specificaties, testdraaiboek, beslissingen en actuele implementatiestatus.

## Productie

De Worker verwacht het geheim `HOST_KEY`, de Durable Object-binding `ROOM` en de KV-binding `MEDIA`. De privésleutels in KV hebben voorvoegsel `v2/`. De map bevat 25 online MP4's, 20 mobiele VAR-versies met voorvoegsel `s-` en 15 teamafbeeldingen. Publiceer nooit de map als statische bestanden. Alleen een geldige lobbycode geeft toegang tot de fotoregen. Voor overige beelden controleert de Worker de host-, tv- of spelersessie en de spelfase, ook voor gedeeltelijke downloads. Gebruik voor een release altijd een private productiebuild. De demobuild bevat alleen synthetische inhoud.
