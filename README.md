# Hellevoet 4 Quizshow

Besloten live quiz voor de kampavond in Malmedy. Het project gebruikt een Cloudflare Worker, één SQLite Durable Object per sessie, WebSockets en een eigen KV-namespace voor de beelden. De vragenbank, antwoorden, teambeelden, hashes en geheime sleutels blijven buiten Git. De frontend en de server gebruiken JavaScript zonder runtime-afhankelijkheden. De TypeScript-domeinkern is een apart referentiemodel.

## Een quizavond starten zonder wachtwoord

Open de **privélink voor de quizmasters** op de presentatielaptop. Kies **Start quizavond**. Je krijgt de volledige quiz met 50 vragen, zonder fictieve spelers. Laat de spelers op de tv de QR-code scannen of de tien cijfers overnemen. Zodra er een speler is aangemeld kun je na de intro de eerste vraag openen.

Bij een onderbreking open je op dezelfde laptop in dezelfde browser `/avond` en kies je **Hervat**. Houd de browsergegevens intact. De bediening van een spel is maximaal 24 uur beschikbaar. Download de uitslag via **Meer → Download scores**. Een andere browser kan met de privélink een eigen avond starten. Elke avond heeft een eigen spelerslijst en scores.

De beheerder maakt een nieuwe link via **Programma → Kopieer presentatielink · 50 vragen**. Deze is 30 dagen geldig. Deel hem alleen met de quizmasters. De korte testlink blijft beschikbaar voor vijf vragen. De aparte regie en het maken van links blijven achter de beheerlogin op `/host?beheer`.

## Een HD-proef maken

Kies na de [eenmalige installatie](tools/video/README.md) op de presentatielaptop `npm run video:studio`. Open de lokale koppeling, kies je video, vink **Extra beeldherstel** aan en kies **Premium · 1080p**. Klik op **Maak HD-video**. Je kunt de kopie terugkijken, controleren en downloaden zonder de quiz te wijzigen. Het gewone scherm op de website kan dezelfde instellingen opslaan voor gebruik op je laptop.

## Video vóór de vraag

De intro, kijkvragen 6–8 en VAR-fragmenten 41–50 beginnen schermvullend. De beeldverhouding blijft behouden. Beweeg de muis over de video, tik op het beeld of gebruik Tab om de tijd en bediening te zien. Bij een stilstaande muis verdwijnt de balk na twee seconden. **P** pauzeert en hervat. Met **Terug** of Escape gaat de video door in de gewone weergave.

Na de aanloop verschijnt de vraag op de tv. Pas dan begint de stemtijd en komen de antwoordknoppen op de telefoons beschikbaar. Na het stemmen bij VAR speel je de afloop af en kies je zelf het moment van onthullen.

## Zelf een video bewerken

1. Open in Studio **Beeld & geluid → Open Videostudio** of ga rechtstreeks naar `/video`. Kies een lokaal bestand op je eigen laptop.
2. Geef met **Start hier** en **Eindig hier** de grenzen aan. Gebruik **Zoek zwarte randen** voor een voorstel en vergelijk met **Bekijk origineel**. Controleer ook de breedste scène.
3. Pas de snelheid, het geluid, de helderheid, het contrast en de kleur aan. Kies de hoogte en klik **Video maken**. Houd het tabblad actief tot de download klaarstaat. De browser maakt in realtime een MP4 of WebM, afhankelijk van de ondersteunde formaten.
4. De download is een kopie. Je bronbestand en de live quiz blijven intact. Gebruik **Opslaan via FFmpeg** voor lange video's, 4K, nauwkeuriger knippen of een export als H.264. De [lokale handleiding](tools/video/README.md) legt ook uit hoe je een bestand omzet dat je browser niet opent.

## Kijkvragen 6, 7 en 8

Open in Studio **Programma → Kijkvraag 6** of vul een vraagnummer in en kies **Oefen vraag**. Tijdens het kijken kun je pauzeren, opnieuw beginnen of vergroten. Met **Verklein** of Escape ga je terug. Bij vraag 6 en 7 volgt de uitsnede de scène. Vraag 8 laat beide beelden tegelijk zien. De bestaande testlink bevat van deze drie vragen alleen nummer 6.

## Een testlink doorsturen

Kies als quizmaster in Studio **Programma → Kopieer testlink**. De privélink is 30 dagen geldig. Deel hem alleen met vertrouwde testers. Wie hem ontvangt kan zonder wachtwoord een eigen test starten en de vijf gekozen vragen, oplossingen en bijbehorende beelden bekijken. Geef de volledige link door. Na het openen verdwijnt de uitnodiging uit de adresbalk.

1. Open de link op je laptop en kies **Test de volledige quizavond**. Iedere start maakt een eigen spel met vijf fictieve spelers. Ze stemmen automatisch. De test werkt ook zonder telefoon.
2. Scan de QR-code vóór de eerste vraag om zelf mee te spelen. Gebruik op de telefoon een voornaam. Bekijk de intro en volg met spatie de knop rechtsonder. Je speelt vraag 1, 6, 30, de tussenstand, de pauze, VAR 41 en VAR 50 en ziet de eindstand. Je kunt de pauze direct met spatie beëindigen.
3. Met **Meer** spring je naar een andere testvraag. Vanaf die vraag worden de teststemmen en punten opnieuw opgebouwd. Na afloop kun je een nieuw spel maken. Een onderbroken test kan in dezelfde browser worden hervat. Een spelsessie duurt maximaal 24 uur.
4. Meld problemen met het vraagnummer en het gebruikte toestel. De link voor testers verleent geen toegang tot de gewone quizmasterbediening.

## De hele avond met één laptop als beheerder

1. Sluit de tv aan, dupliceer het laptopscherm en kies de tv als geluidsuitgang. Open `/host?beheer` in één venster. Log in en kies **Beeld & geluid**. Controleer de 60 online bestanden en luister naar **Test geluid**. De bestandscontrole telt de beschikbare namen. De korte oefening test het afspelen.
2. Kies **Programma → Oefen 5 vragen** voor de route langs vraag 1, 6, 30, 41 en 50. Met **Oefenen** op de startpagina doorloop je ook de intro en alle vragen. Oefenen heeft een eigen spelcode en laat geen deelnemers toe. Je sluit in deze stand zelf de antwoorden met spatie.
3. Kies **Studio → Start quizavond**. Zet het scherm groot met **F**. Laat iedereen de QR-code scannen of op het getoonde webadres de tien cijfers van de spelcode invullen. Iedereen speelt onder een eigen naam. De fotoregen en het aantal deelnemers verschijnen in de lobby. Een extra proefspeler kan via **Meer → Deelnemers → Open als speler** meedoen. Verwijder deze voor de start.
4. Druk op **spatie** voor de intro. Als de browser geluid tegenhoudt, klik je op **Start intro met geluid**. De QR-code komt na afloop terug. Wacht tot iedereen er is. De volgende druk start vraag 1 en sluit de inschrijving. De vragen en fragmenten verschijnen op het grote scherm. Deelnemers tikken op hun telefoon op één van de gekleurde knoppen met letter en antwoordtekst. Zolang de timer loopt, kunnen ze een andere optie kiezen. De laatst bevestigde keuze telt. Na onthulling zien ze hun eigen punten.
5. Druk op **spatie** of **pijl-rechts** voor de actie rechtsonder. Tekstvragen openen direct. Bij 6–8 en 41–50 opent de stemming na het fragment. Met een timer blijft de vraag open tot de tijd om is, ook als iedereen al heeft gestemd. Eerder sluiten kan via **Meer → Sluit antwoorden**. Tijdens het stemmen doet spatie niets. Bij VAR start je eerst de afloop. Na de film kies je zelf het moment van onthullen. Gelijke scores delen dezelfde plaats.
6. Na vraag 30 volgt de tussenstand, de bierpauze met een klok van 15 minuten en daarna vraag 31. Spatie hervat de show wanneer jullie klaar zijn. Na vraag 50 verschijnt de eindstand. De tv bladert per acht namen. Exporteer na elke ronde de stand via **Meer → Download scores**. Na de finale kan dit ook via **Resultaten**.

**P** pauzeert of hervat de stemming of de actieve kijkfase. **R** herhaalt het fragment. **Q** toont de QR-code. **F** wisselt volledig scherm. Onder **Meer** staan ook vroeg sluiten, de tijd voor volgende vragen, een vraag ongeldig maken en terug naar Studio. Een speler die tijdelijk wegvalt blijft meetellen tot de tijd om is.

Bij een uitgebreid bureaublad kan **Meer → Open apart tv-venster** de video op een tweede scherm afspelen. Sluit dat venster om op de laptop door te gaan. De oudere optie **Start regie met zichtbare antwoorden** toont oplossingen vooraf en is ongeschikt voor schermduplicatie.

## Antwoordtijd instellen of verlengen

Een nieuwe quizavond of testavond begint met **15 seconden per vraag**. Kies op de presentatielaptop **Meer → Antwoordtijd** voor 15, 20, 25 of 30 seconden of **Geen timer**. Tijdens het stemmen heet de instelling **Tijd voor volgende vragen**. De keuze blijft bewaard als je het spel op dezelfde laptop herlaadt. Oefenen begint zonder timer.

Voor extra bedenktijd bij één vraag klik je op **Verleng tot 30 s** of druk je op **T**. Dit kan ook tijdens een pauze. Hebben de spelers al 10 seconden gebruikt, dan blijven er nog 20 over. Na het sluiten kun je de vraag niet meer verlengen. De volgende vraag gebruikt weer de ingestelde tijd.

## Antwoord wijzigen en punten verdienen

Speel je mee met een telefoon of laptop, dan kun je in een testavond en in een volledige quizavond van antwoord wisselen. De bevestiging toont de geregistreerde letter. Controleer die als je op het laatste moment wisselt. Iedere speler telt één keer mee.

Bij een goed antwoord krijg je 500 tot 1.000 punten. De tijd van je laatste wijziging bepaalt je score. Bij de standaardtijd van 15 seconden levert een goed antwoord na 3 seconden 900 punten op, na 6 seconden 800 en na 12 seconden 600. Verleng je de timer, dan blijven de eerder verdiende punten staan. De resterende bonus wordt verdeeld over de nieuwe resterende tijd. Nogmaals dezelfde optie aantikken verandert je score niet. De klok begint na het fragment en staat stil tijdens pauzes. Een fout of ontbrekend antwoord levert nul punten op.

Zonder timer levert een goed antwoord 1.000 punten op en sluit Studio zodra iedereen gekozen heeft. Bij een test zonder menselijke spelers sluit de vraag ook vanzelf. Gebruik voor het testen van wijzigingen dus minstens één telefoon.

## Wat als er iets uitvalt?

- **Verbinding**. De browser probeert automatisch opnieuw te verbinden en gebruikt zo nodig HTTP. Herlaad het presentatievenster of gebruik **Hervat** op dezelfde laptop. De spelcode werkt ook via **Open met spelcode**. Een deelnemer scant opnieuw in dezelfde browser met dezelfde cookies. Het spel is na 24 uur niet meer toegankelijk.
- **Video**. Tijdens een vastgelopen aanloop loopt de stemtijd nog niet. Gebruik **R** of kies **Meer → Lokale reserve** en selecteer de uitgepakte map van het noodpakket. De controle vergelijkt 25 MP4’s op grootte en SHA-256. Na herladen de map opnieuw kiezen. Een apart tv-venster heeft zijn eigen lokale selectie.
- **Geen internet**. Digitaal stemmen vereist internet. Noteer de laatst verwerkte vraag en de stand. Pak het privénoodpakket vooraf uit. Open `index.html` lokaal, voer het nummer van de eerstvolgende vraag in en druk op Enter. Deel uitsluitend afdrukken van `Antwoordblad.html` uit. Tel de papieren punten handmatig bij de laatste digitale stand op. Het pakket bevat de oplossingen en blijft bij de quizmasters.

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

Met Python Playwright en Chromium test je via `python3 tests/one_screen_browser.py` één presentatiescherm en twee telefoons. Start hiervoor de demo met `HOST_KEY=local-test-only npm run dev` na `npm run build:demo`.

Optionele browsertest met Python Playwright, Chromium en de private build. Start `HOST_KEY=local-test-only npm run dev` en voer in een tweede terminal `python tests/mobile_browser.py` uit. Stel zo nodig `CHROMIUM_PATH` in. Het script accepteert alleen loopback. De tests controleren de vragen, videonamen, afspelen, aanraakbediening en drie telefoonformaten. Gebruik ook `python tests/reliability_browser.py` met Playwright 1.48 of hoger voor tv-koppeling, verbroken WebSockets, opnieuw scannen, 25 scores en uitloggen.

Voer ook `python tests/laptop_browser.py`, `python tests/studio_browser.py` en `python tests/studio_recovery.py` uit tegen dezelfde private lokale build. De Studio-tests gebruiken gescheiden browsercontexten en laten de echte videospeler het einde van elk fragment melden. De wachttijd wordt verkort door door te spoelen. De tweede Studio-test onderbreekt opzettelijk videostreams en een quizmasteropdracht.

Met `python tests/trial_browser.py` test je ook een uitnodiging met drie gescheiden browserprofielen voor de quizmaster, de tester en een speler. Verstuur nooit echte testlinks in documentatie, testuitvoer of Git.

Genereer na de privébuild een nieuw noodpakket buiten het project met `node scripts/offline.mjs /absoluut/pad/naar/nieuwe-map`. De bovenliggende map moet al bestaan. Houd de uitvoer buiten Git, de Worker en openbare opslag.

## Projectindeling

- `apps/web/src/studio-home.js` bevat de startpagina, `studio.js` de bediening in het presentatievenster en `program.js` de knop voor de volgende stap. De server valideert elke stap.

- `apps/web/src/app.js` toont vragen en resultaten. `start.js` verzorgt instappen, `host.js` de bediening, `sync.js` het verbindingsherstel, `board.js` het klassement en `show.js` de videospeler, lokale reserve en het album. `pitch.css` bevat de openbare stadionachtergrond; `quiz-controls.css` bevat extra stem- en fotolayouts binnen het donkere clubthema. Persoonlijke foto’s zijn alleen zichtbaar binnen een geldige quizlobby of sessie.
- `apps/worker/src/` bevat de router, sessies, persistente spelkamers en toegangscontrole voor mediaverzoeken.
- `packages/game/engine.js` beheert spelregels, fases, stemmen en publieke weergave.
- `scripts/` bevat de build, mediacontrole en lokale adapter. `tests/` bevat de regressietests.
- `docs/` bevat specificaties, testdraaiboek, beslissingen en actuele implementatiestatus.

## Productie

De Worker verwacht het geheim `HOST_KEY`, de Durable Object-binding `ROOM` en de KV-binding `MEDIA`. De privésleutels in KV hebben voorvoegsel `v2/`. De map bevat 25 online MP4's, 20 mobiele VAR-versies met voorvoegsel `s-` en 15 teamafbeeldingen. Publiceer nooit de map als statische bestanden. Alleen een geldige lobbycode geeft toegang tot de fotoregen. Voor overige beelden controleert de Worker de host-, tv- of spelersessie en de spelfase, ook voor gedeeltelijke downloads. Gebruik voor een release altijd een private productiebuild. De demobuild bevat alleen synthetische inhoud.
