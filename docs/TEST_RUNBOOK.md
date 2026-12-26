# Testplan en draaiboek

## 1. Testmatrix
| Test | Niveau | Verwacht |
|---|---|---|
| Juiste/foute/niet-ingestuurde stem | unit | 100/0/0 |
| Dubbele stem/replay | unit + integration | eerste stem blijft, geen extra punten |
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
- [ ] Exporteer oefensessie, maak nieuwe liveroom (geen testdata). Geen automatische reset.
- [ ] Productie GO door opdrachtgever. Bevries releases.

## 4. Quizavond
opdrachtgever: techniek en hostdashboard; quizmaster 2: vragen en tempo; quizmaster 3: publiek, checks en score-overgang (rolverdeling voorstel).
Open host, maak room, koppel TV in tweede venster, scan QR met eigen testtelefoon, verwijder testparticipant, laat deelnemers aansluiten, bevestig aantal, lock lobby. Speel intro, start ronde. Tekstvragen openen standaard direct; schakel dit desgewenst uit. Bij video’s opent de quizmaster de antwoordfase pas na het bekijken. Sluit en onthul daarna. Laat host tempo bepalen. Gebruik de goedgekeurde 112 minutenplanning in het Google-document. Exporteer scores na elke ronde. Na finale export (host-only), toon podium en tiebreak indien nodig.

## 5. Noodprocedure
1. Bij enkele disconnects: laat spelers reconnecten met dezelfde nickname/sessie, geen nieuwe participant. Pauzeer timer.
2. Bij host refresh: herlogin indien nodig, laad roomsnapshot, controleer actieve vraag en counts.
3. Bij storing media: speel lokaal bestand op TV; stemfase daarna pas openen.
4. Bij langere netwerkuitval: pauzeer live quiz, noteer laatste afgeronde vraag + laatste geëxporteerde scores; schakel over op lokale presentatie, print/handmatige formulieren. Score resterende vragen later optellen met laatste bekende stand; bij onzekere gedeeltelijke vraag laat host iedereen die vraag opnieuw op papier beantwoorden en markeer digitale poging ongeldig bij export.
5. Bij herstel: kies expliciet hervatten of papier voortzetten, niet beide tegelijkertijd. Geen productie-debugging op de avond.
6. Na afloop: bewaar enkel resultaten waarvoor toestemming bestaat, beëindig roomtoegang; voorgestelde bewaartermijn 7 dagen, verwijder op afzonderlijke goedkeuring. Documenteer afwijkingen.

## Mediaversie 2
Controleer voor de repetitie of de tv de introductie met geluid kan afspelen. Test een mobiele deelnemer in staande en liggende weergave. Bij 6–8 zien deelnemers eerst het fragment en pas na het openen de observatievraag. Bij 41–50 volgt na sluiten een afzonderlijke knop om de afloop te spelen. Het juiste antwoord blijft verborgen tot de quizmaster het onthult. Controleer bij gebruik van de lokale reserve de teller 25/25 en test een korte netwerkonderbreking tijdens het stemmen.

## Repetitie 0.3.0
1. Open op een telefoon de quizmasterpagina en koppel met **Andere tv koppelen** een afzonderlijke laptop. Controleer de QR-code en gebruik **Start intro met geluid** als de browser daarom vraagt.
2. Scan als deelnemer. Vergrendel tijdens de quiz kort het scherm en open daarna de quiz opnieuw in dezelfde browser. Controleer naam, keuze en punten. Controleer bij een toestel zonder WebSocket of de melding **Via reserveverbinding** verschijnt en stemmen werkt.
3. Controleer de uitslag van een juiste, foute en onbeantwoorde vraag. Bekijk de paginawisseling in het klassement, controleer gelijke plaatsen en gebruik de knoppen op de tv.
4. De lokale test `tests/reliability_browser.py` gebruikt aparte browsercontexten voor de rollen. Test voor de avond daarnaast op fysieke telefoons, op het netwerk ter plaatse en met de echte geluidsinstallatie.

## Repetitie 0.4.0
Test **Open als speler** op dezelfde laptop als de host. Start de quiz met **Tekstvragen direct openen** aangevinkt, klik een antwoord en controleer de bevestiging. Gebruik Enter op een gefocuste knop bij de volgende vraag. Zet automatisch openen tijdelijk uit en controleer de handmatige fase. Controleer fotoregen en het donkere thema op tv en mobiel.
