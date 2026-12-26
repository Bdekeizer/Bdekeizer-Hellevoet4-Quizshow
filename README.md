# Hellevoet 4 Quizshow

Besloten live quiz voor de kampavond in Malmedy. Het project gebruikt een Cloudflare Worker, één SQLite Durable Object per sessie, WebSockets en een eigen KV-namespace voor de beelden. De vragenbank, antwoorden, teambeelden, hashes en geheime sleutels blijven buiten Git. De frontend en de server gebruiken JavaScript zonder runtime-afhankelijkheden. De TypeScript-domeinkern is een apart referentiemodel.

## De quiz spelen

1. Open op de presentatielaptop `/host`, log in en maak een nieuwe spelronde aan. Kies één toestel per speler of per team.
2. Open **Open TV-scherm** in dezelfde browser en zet het tweede venster op de beamer. Kies **Volledig scherm**. De QR-code brengt spelers naar de juiste lobby. Voor bediening vanaf een telefoon log je daar ook in op `/host` en kies je de bestaande spelcode.
3. De video's laden vanzelf. Als reserve kun je in de tv-lobby de uitgepakte map van mediapakket v2 selecteren. De tv controleert de inhoud van 25 MP4's. Een oude of verkeerde clip wordt overgeslagen en de online versie wordt gebruikt. Het spel zelf heeft internet nodig.
4. Met **Start intro** speel je de introductie op de tv af. Sommige browsers vereisen een eerste tik in de videospeler om geluid toe te staan. De tv keert na afloop terug naar de QR-code. **Start quiz** sluit nieuwe inschrijvingen.
5. Bij 6–8 wordt eerst het hele fragment getoond. **Open antwoorden** maakt de observatievraag en de keuzes zichtbaar. Mobiele spelers kunnen het fragment zelf gedempt bekijken. Gebruik de afspeelknoppen om zo nodig te herhalen.
6. Laat bij 41–50 de aanloop afspelen. Kies **Open antwoorden**, **Sluit antwoorden**, **Speel VAR-afloop** en pas daarna **Onthul antwoord**. De server toont de oplossing en berekent de punten bij die laatste stap. Elk goed antwoord is 100 punten waard. Gelijke scores delen dezelfde rang.
7. Toon tussenstanden en pauzes naar keuze. De pauzefilm herhaalt zich op de tv en verschijnt ook bij de eindstand. Exporteer de scores als CSV. Een sessie is 24 uur toegankelijk.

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

Optionele browsertest met Python Playwright, Chromium en de private build. Start `HOST_KEY=local-test-only npm run dev` en voer in een tweede terminal `python tests/mobile_browser.py` uit. Stel zo nodig `CHROMIUM_PATH` in. Het script accepteert alleen loopback. De tests controleren de vragen, videonamen, afspelen, aanraakbediening en drie telefoonformaten.

## Projectindeling

- `apps/web/src/app.js` verzorgt schermen, opdrachten en synchronisatie. `show.js` beheert de speler, de lokale reserve en het album.
- `apps/worker/src/` bevat de router, sessies, persistente spelkamers en toegangscontrole voor mediaverzoeken.
- `packages/game/engine.js` beheert spelregels, fases, stemmen en publieke weergave.
- `scripts/` bevat de build, mediacontrole en lokale adapter. `tests/` bevat de regressietests.
- `docs/` bevat specificaties, testdraaiboek, beslissingen en actuele implementatiestatus.

## Productie

De Worker verwacht het geheim `HOST_KEY`, de Durable Object-binding `ROOM` en de KV-binding `MEDIA`. De privésleutels in KV hebben voorvoegsel `v2/`. De map bevat 25 online MP4's, 20 mobiele VAR-versies met voorvoegsel `s-` en 15 teamafbeeldingen. Publiceer nooit de map als statische bestanden. Alleen een geldige lobbycode geeft toegang tot de fotoregen. Voor overige beelden controleert de Worker de hostsessie of inschrijving en de spelfase, ook voor gedeeltelijke downloads. Gebruik voor een release altijd een private productiebuild. De demobuild bevat alleen synthetische inhoud.
