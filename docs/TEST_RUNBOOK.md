# Testplan en draaiboek

## 1. Testmatrix
| Test | Niveau | Verwacht |
|---|---|---|
| Juiste/foute/niet-ingestuurde stem | unit | 500–1.000 / 0 / 0 |
| Dubbele stem/replay | unit + integration | laatst bevestigde keuze blijft, geen extra punten |
| Exact deadline/hostpauze | unit + integration | late stem afgewezen; resume behoudt tijd |
| Onthullen vóór sluiten/next vóór reveal | unit | geweigerd |
| Public JSON vóór reveal | unit + E2E | geen correctOptionId, uitleg, antwoordasset of individuele keuze |
| Hostlogin, CSRF, WS origin, role | integration | unauthorized/forged requests geweigerd |
| Refresh, restart en hibernation | integration | identiteit, stem, fase, deadline en score blijven |
| Room isolation | integration | andere room niet toegankelijk |
| Concurrerende hostcommando's | integration | versieconflict of idempotente replay |
| 50-vragen import | automated + manual | 50 uniek, 4 rondes, gevalideerde opties, media hashes, inhoudelijk akkoord |
| Mobiele browser op 360px / iOS Safari / Android Chrome | E2E + echt toestel | geen horizontale scroll; knoppen bereikbaar |
| TV 1920x1080 | E2E + TV | leesbaar, geen clipping, video/audio/focus goed |
| Netwerkonderbreking en herverbinden | E2E | snapshot herstelt, geen dubbele stem |
| Scorecorrectie en CSV | integration + E2E | void trekt punten correct af, ranking consistent |
| QR | fysiek | echte code scant en opent juiste room |
| 30 clients × 50 vragen | load (preview) | alle 1500 unieke geldige stemmen blijven aanwezig; geen dubbele scores |
| Noodpresentatie | offline fysiek | werkt zonder internet incl. alle media en papieren formulieren |

## 2. Belastingsscenario
30 afzonderlijke sessies, host en display. 50 vragen met bekend deterministic stemprofiel inclusief 20% responses net vóór deadline en een subset na deadline (afgewezen). Losse run 1500 geldige stemmen. Herhaal duplicates, reconnect van 10 clients, 3 host refreshes, tijdelijke socketdisconnect, timerpauze en void. Vergelijk persistente votes, expected scores en alle finale ranking. Meet p50/p95 update latency (doel p95 <1s in gecontroleerde test), fouten, verloren events en quotas. Geen replay tegen productieroom. Bewaar samenvattend bewijs zonder echte namen. Simulatie niet hetzelfde als testen van fysieke wifi.

## 3. Repetitie 5–7 januari
- [ ] Alle vragen/antwoorden door organisatoren goedgekeurd (bronversie bevroren).
- [ ] Media correct gemapt en getest, inclusief intro, 3 observatievideo's, 10 VAR-fragmenten en foto's.
- [ ] Host login, display koppeling, QR, 3 echte telefoons (iOS en Android indien beschikbaar).
- [ ] Simuleer volledige ronde, inclusief video, timer, reveal, tussenstand en pauze.
- [ ] Netwerk uit/aan; fallback met lokale presentatie en papieren antwoorden.
- [ ] Check HDMI/adapter, TV full screen, geluid, stroom, opladers, wifi, mobiele hotspot, reserve laptop.
- [ ] Test live URL op mobiel netwerk; bewaar QR-afdruk en handmatige URL/code.
- [ ] Controleer de CSV van een apart testspel met deelnemers. Maak een nieuwe sessie voor de avond.
- [ ] Productie GO door opdrachtgever. Bevries releases.

## 4. Studio en quizavond

1. Open op de presentatielaptop de privébuild en controleer de automatische tests uit README.md. Controleer het tijdstip van de eerste vraag en de pauze, het aantal stemmen, de laatste VAR-afloop en de eindstand. De standaardroute telt 114 hoofdacties vanaf de intro. Test na een herhaling dat een vorig videosignaal geen effect heeft.
2. Repeteer op locatie met laptop, HDMI en tv in duplicatiestand. Zet meldingen en sluimerstand uit. Controleer 60/60 bestanden, testtoon, de echte intro met geluid, oefenvragen 1, 6, 30, 41 en 50 en de leesbaarheid vanaf de achterste stoel. Controleer QR vanaf een iPhone en Android, streef naar minder dan 30 seconden van scan tot lobby. Wissel van portret naar landschap en test kort vergrendelen.
3. Gebruik een nieuwe sessie voor de avond. Kies Start quizavond, toon de QR-code en laat de aanwezigen aansluiten. Eén quizmaster bedient spatie, een tweede leest voor en de derde controleert het aantal stemmen en de stand. Start de intro en daarna vraag 1. Wacht op de deadline of kies Meer → Sluit antwoorden. Spatie onthult. VAR vraagt een extra druk voor de afloop. Exporteer na vraag 10, 30, 40 en 50. Vraag 30 gaat via de tussenstand naar de pauze.
4. Oefen het noodpakket zonder internet. Controleer dat de presentatie de juiste vraag opent met het nummer en Enter. Print één blanco antwoordblad per speler.

### Eén groot scherm en twee telefoons

Open Studio en kies **Start quizavond**. Controleer het webadres en tien cijfers op de tv. Laat één telefoon de QR-code scannen en de andere de code handmatig invoeren. Gebruik twee verschillende namen. Controleer op de presentatie twee deelnemers en start de intro en vraag 1. Dezelfde gekleurde antwoordknoppen moeten op beide telefoons staan, met letters en tekst. Controleer dat de vraag en de film uitsluitend op het grote scherm staan. Stem op telefoon 1, scan opnieuw in dezelfde browser en controleer de bevestiging. Stem op telefoon 2 en wissel daarna op telefoon 1 van optie. De teller blijft op twee. Wacht tot de timer afloopt en controleer dat de knoppen dan geblokkeerd zijn. Onthul pas daarna het antwoord en controleer de individuele punten. Herhaal met een kijkvraag en VAR.

Voer lokaal met de demo of een besloten proefversie ook `python3 tests/one_screen_browser.py` uit. Deze controle gebruikt de QR-bestemming en het invoerveld. Test de daadwerkelijke scan ook op locatie.

## 5. Noodprocedure
1. Bij enkele disconnects: laat spelers reconnecten met dezelfde nickname/sessie, geen nieuwe participant. Pauzeer timer.
2. Bij host refresh: herlogin indien nodig, laad roomsnapshot, controleer actieve vraag en counts.
3. Bij storing media: speel lokaal bestand op TV; stemfase daarna pas openen.
4. Bij langere netwerkuitval: pauzeer live quiz, noteer laatste afgeronde vraag + laatste geëxporteerde scores; schakel over op lokale presentatie, print/handmatige formulieren. Score resterende vragen later optellen met laatste bekende stand; bij onzekere gedeeltelijke vraag laat host iedereen die vraag opnieuw op papier beantwoorden en markeer digitale poging ongeldig bij export.
5. Bij herstel: kies expliciet hervatten of papier voortzetten, niet beide tegelijkertijd. Geen productie-debugging op de avond.
6. Na afloop: bewaar enkel resultaten waarvoor toestemming bestaat, beëindig roomtoegang; voorgestelde bewaartermijn 7 dagen, verwijder op afzonderlijke goedkeuring. Documenteer afwijkingen.

## Mediaversie 2
Controleer voor de repetitie of de tv de introductie met geluid kan afspelen. Test een mobiele deelnemer in staande en liggende weergave. Bij 6–8 zien deelnemers eerst het fragment en pas na het openen de observatievraag. Bij 41–50 volgt na sluiten een afzonderlijke knop om de afloop te spelen. Het juiste antwoord blijft verborgen tot de quizmaster het onthult. Controleer bij gebruik van de lokale reserve de teller 25/25 en test een korte netwerkonderbreking tijdens het stemmen.

## Eerdere versies met aparte regie

### Repetitie 0.3.0
1. Open op een telefoon de quizmasterpagina en koppel met **Andere tv koppelen** een afzonderlijke laptop. Controleer de QR-code en gebruik **Start intro met geluid** als de browser daarom vraagt.
2. Scan als deelnemer. Vergrendel tijdens de quiz kort het scherm en open daarna de quiz opnieuw in dezelfde browser. Controleer naam, keuze en punten. Controleer bij een toestel zonder WebSocket of de melding **Via reserveverbinding** verschijnt en stemmen werkt.
3. Controleer de uitslag van een juiste, foute en onbeantwoorde vraag. Bekijk de paginawisseling in het klassement, controleer gelijke plaatsen en gebruik de knoppen op de tv.
4. De lokale test `tests/reliability_browser.py` gebruikt aparte browsercontexten voor de rollen. Test voor de avond daarnaast op fysieke telefoons, op het netwerk ter plaatse en met de echte geluidsinstallatie.

### Repetitie 0.4.0
Test **Open als speler** op dezelfde laptop als de host. Start de quiz met **Tekstvragen direct openen** aangevinkt, klik een antwoord en controleer de bevestiging. Gebruik Enter op een gefocuste knop bij de volgende vraag. Zet automatisch openen tijdelijk uit en controleer de handmatige fase. Controleer fotoregen en het donkere thema op tv en mobiel.

## Repetitie met iemand buiten de organisatie

Kopieer via Programma een testlink en open die in een ander browserprofiel. Controleer dat de ontvanger zonder inloggen in een eigen test komt. Sluit een telefoon aan, stem en herlaad. Herhaal vraag 6 en stem opnieuw. Kijk of de vorige stem weg is en de eerdere punten van vraag 1 blijven staan. Controleer de tussenstand, de pauze, beide VAR-aflopen en de eindstand. Begin daarna een nieuwe test zonder telefoon en controleer dat het eerste spel en de gewone quiz onaangetast zijn. De testknop is voor een korte generale repetitie. Gebruik voor alle 50 vragen de gewone oefenstand van de quizmaster.

## Videostudio en kijkvragen

1. Gebruik Node 24, FFmpeg en ffprobe met H.264 en AAC. Voer `npm run check`, `npm test` en `npm run test:video` uit. De laatste opdracht gebruikt alleen tijdelijke testpatronen.
2. Met de afgeschermde media aanwezig controleert `npm run test:frames` alle 2.848 frames van de twee varianten. Controleer bij afwijkingen eerst de beeldmaat, klok en uiterste actieve kolom per scène. Voeg geen privébeelden aan een ticket toe.
3. Start na `npm run build` de lokale server met `HOST_KEY=local-test-only npm run dev`. Gebruik Python met Playwright, Pillow en Chromium met H.264. Draai `python tests/editor_browser.py` en `python tests/framing_browser.py`. Stel eventueel `CHROMIUM_PATH` in. De editorproef blokkeert netwerkverkeer na het openen van de editor, vergelijkt de uitsnede en controleert exportduur en geluid. De spelerproef gebruikt gekleurde markers in synthetische opnamen.
4. Open een nieuwe oefensessie, kies vraag 6 en gebruik **Vergroot**, Escape en R. Controleer de overgang naar stemmen na het laatste frame. Herhaal voor 7 en 8. Controleer dat beide beelden bij 8 zichtbaar zijn en de VAR-aanloop en afloop nog apart spelen. Herhaal de afspeelcontrole vanuit een nieuw offline pakket.
5. Speel vóór vertrek op de echte tv en in Safari op de telefoon. Vergelijk bij een eigen export beeld, geluid en timing. Controleer dat een fout of annulering de bron intact laat.

## HD-proef 0.8.0

De aanvullende proef `npm run test:hd:browser` vereist dezelfde HD-installatie, Python Playwright en Chromium met H.264 en AAC (eventueel via `CHROMIUM_PATH`). De proef start zelf een lokale Videostudio en maakt twee tijdelijke testkaarten met geluid. Bij 16:9 mag alleen de toegevoegde zwarte rand verdwijnen. Bij 4:3 moet het volledige beeld behouden blijven. Controleer in beide gevallen alle 60 beelden op de vier gekleurde hoekpunten, het centrale vierkant en de scèneovergang. De test controleert ook het rapport, de MP4-download, het afspelen tot het einde en de ongewijzigde bron.

1. Gebruik de [installatie voor de laptop](../tools/video/README.md). Voer `npm run test:video` en `npm run test:hd` uit. Test ook `python3 tests/editor_browser.py` en `python3 tests/framing_browser.py` met de lokale server. Houd testbeelden buiten de repository.
2. Start de lokale Videostudio. Sleep er een korte, vertrouwde MP4 in. Test Premium met alle vijf opties, annuleren, opnieuw beginnen, de MP4 downloaden en terugkijken. Controleer het rapport. Open ook een recept uit de gehoste editor. Een andere lokale server of een tab zonder sleutel mag de export niet starten.
3. Monteer de neutrale proef van vraag 6 uitsluitend in een aparte, besloten lokale spelkopie. Controleer beide versies met `npm run test:frames`. De oorspronkelijke beeldstrook en de vervangende 1080p-versie hebben verschillende controles. Gebruik na mediamutaties in die kopie `node scripts/check-media.mjs`, bouw de privékopie en test ook de reserve.
4. Bekijk bij 390 × 844, 1366 × 768 en 1920 × 1080 het volledige fragment en de overgang naar de opties. Controleer pauze, herhalen, vergroten, Escape en uitval. Let op de vorm van het montuur en ongewenste schaduwen bij snelle beweging. De volgende VAR-aanloop mag worden voorbereid, de afloop blijft apart afgeschermd.
5. Vraag de organisator de kopie op de echte tv te beoordelen. Laat de productieversie, de vragenbank en de uitgegeven reserve ongemoeid tot een apart publicatiebesluit.

## 0.9.0 Video vóór de vraag

Controleer op laptop en aanraakscherm dat de eerste seconde vrij blijft van knoppen en tijd, ook als de muis op de film stilstaat. Beweeg over de film, laat de muis rusten, verlaat de speler en probeer Tab, aanraken, pauze, hervatten, Escape en opnieuw afspelen. Controleer intro, kijkvragen, VAR-aanloop en afloop, een mislukte start en herstel via de lokale reserve. Controleer dat de telefoon wacht tot het filmfragment afgelopen is. Pas daarna mogen de vraag, antwoordopties en stemtijd verschijnen.

Voer lokaal `python3 tests/one_screen_browser.py`, `python3 tests/studio_browser.py`, `python3 tests/framing_browser.py` en `python3 tests/studio_recovery.py` uit zoals in de README. Met `python3 tests/offline_video_browser.py` wordt een tijdelijk pakket met testbeelden aangemaakt. Controleer na publicatie in een eigen testavond ook vraag 6 en beide VAR-paren met een telefoon.

## 0.9.1 Presentatielink

Open de presentatielink in een schoon profiel. Controleer dat de link uit de adresbalk verdwijnt, kies Start quizavond en controleer dat er nul fictieve deelnemers zijn. Scan de QR-code met een tweede browser en stem op een echte vraag. Herlaad tijdens het spel en hervat ook via de startpagina. Controleer dat een andere presentator, een tester en een speler dit spel niet kunnen bedienen. Controleer de score-export en de toegang tot een apart tv-venster.

Start de lokale server zoals bij de Studio-proef en gebruik `python3 tests/night_browser.py` voor de controle met vier afzonderlijke browserprofielen. Gebruik voor de proef buiten de lokale omgeving een nieuwe eigen avond. Deel de presentatielink nooit via het scherm of het logboek.

## 0.10.0 Wijzigen en snelheid

Test met één echte deelnemer in de testavond en twee in de quizavond. Laat iedereen kiezen en wissel daarna van antwoord. Controleer dat de teller gelijk blijft, de laatste keuze na herladen terugkomt en de timer blijft lopen. Een tik op dezelfde optie of een herhaald verzoek mag de snelheid niet veranderen. Test pauze, hervatten, einde timer, handmatig sluiten en een vraag zonder timer. Controleer de score bij onthulling, het aantal goede antwoorden en de geëxporteerde stand. Controleer ook de vernieuwde uitleg van de eerste VAR-vraag na de afloop.

## 0.11.0 Antwoordtijd

Start met een telefoon in een nieuwe testavond. Controleer 15 seconden bij de eerste vraag. Stem, verleng de lopende vraag tot 30 seconden en controleer de extra tijd op tv en telefoon. Herlaad. Controleer dat de extra tijd slechts eenmaal is toegepast en de volgende vraag op 15 seconden begint. Herhaal met pauze en met een video. Kies ook 20, 25, 30 seconden en handmatig sluiten via Meer. Controleer dat een late klik geen gesloten vraag heropent en dat de snelheidspunten van eerdere stemmers gelijk blijven.
