# Implementatiestatus • 27 december 2026

## Release 0.11.0

- De standaardtijd is 15 seconden. De presentator kan komende vragen instellen en een open of gepauzeerde vraag verlengen tot 30 seconden. Een eerdere keuze behoudt zijn punten.
- Alle 55 unittests, de strikte TypeScript-controle en 13 integratietests met de demo en met de privébuild slaagden. De tests controleren onder meer de oude en nieuwe sluitingstijd, herhaalde verzoeken en scores voor en na verlenging.
- In Chromium zijn de presentatielink, de testavond, de aparte regie, de bediening op één scherm en de Studio-proef met 50 vragen en 23 fragmenten doorlopen. Verlengen via T, de presentatiebalk en Meer is gecontroleerd, evenals het herstellen van de gekozen tijd na herladen. De presentatiebalk is gecontroleerd van 360 tot 1366 pixels. Controleer op locatie ook de eigen telefoons en tv.

## Release 0.10.0

- De telefoon en laptop ondersteunen wisselen tot de deadline. De server bewaart per speler één keuze en het moment van de laatste wijziging. Stand, persoonlijke score en export gebruiken dezelfde puntentelling.
- Alle 49 unittests en 12 integratietests slaagden. De integraties zijn op demo en privébuild herhaald, inclusief twee volledige spellen met dertig gesimuleerde spelers. De lokale Chromium-proeven omvatten onder meer Studio, de testavond, de presentatielink, mobiel, netwerkherstel en vijftig vragen met 23 fragmenten.
- De privépublicatie bevat de gecorrigeerde eerste VAR-vraag. Op de testserver zijn twee mobiele browserprofielen via de QR-code aangesloten. Wisselen na de laatste stem, herladen, sluiten op tijd, VAR-afloop, uitleg en verschillende scores voor twee goede keuzes zijn gecontroleerd. De videobestanden bleven gelijk. Controleer voor de avond nog op de eigen telefoons en de tv.

## Release 0.9.1

- De presentatielink opent een echte quizavond met één laptop en individuele telefoons. De knop om te starten is bereikbaar zonder het beheerderswachtwoord. Hervatten en de score-export blijven beschikbaar voor de browser die het spel heeft aangemaakt.
- Alle 44 unittests en 12 integratietests slaagden, op de demo en met de echte vragenbank voor de integratietests. Eén test doorloopt alle 50 vragen als uitgenodigde presentator met een deelnemer. De Chromium-proef met twee telefoonprofielen controleert pauzeren, hervatten en behoud van stemmen. De aparte testavond en de bestaande presentatie met twee telefoons slaagden ook.

## Release 0.9.0

- De presentatie en nieuw gemaakte offlinepakketten delen dezelfde videobediening. De browser start zonder tijd of knoppen. De vraag en antwoordopties blijven ook bij de tien VAR-aanlopen achter op de server tot het stemmen opent. De bestaande regie behoudt de oplossingen. De originele filmpjes, antwoorden en foto’s zijn ongewijzigd.
- De 44 unittests, 11 integratietests op zowel de demo als de privébuild, 10 videotests en 12 HD-tests slaagden. De 25 lokale controlesommen zijn gelijk gebleven. Beide sets kijkvragen doorliepen de controle van 1.424 frames. De HD-proef in Chromium gebruikte alleen testkaarten.
- In Chromium slaagden de volledige Studio-avond met 50 stemmen en 23 fragmenten, de aparte testavond, twee telefoons via QR en spelcode, herstel, de aparte regie, voortgang na verbindingsverlies en de mobiele proef met drie formaten. De offlineproef en tests voor de bediening gebruiken synthetisch materiaal. De fysieke tv, telefoons en wifi op locatie blijven een aparte praktijkcontrole.

## Proef met één groot scherm en individuele telefoons

- In Studio en de testavond krijgt elk nieuw spel een code van tien cijfers. Vanaf de QR-link en de handmatige invoer komen deelnemers bij dezelfde naamkeuze. Na de start verschijnt de vraag met de beelden op het grote scherm. De telefoon toont de antwoordopties, ontvangstbevestiging en eigen punten.
- Met synthetische testgegevens slaagden 42 unittests en 10 integratietests, waaronder twee simulaties met 30 spelers en 50 vragen. In Chromium speelden twee onafhankelijke telefoonprofielen mee op één presentatiescherm. Opnieuw openen van de spelerslink behield de stem. De QR-code werd uit de gerenderde lobby gedecodeerd op 1280 × 720, 1366 × 768 en 1920 × 1080.
- De volledige Studio-proef doorliep 114 acties, 50 stemmen en 23 vraagfragmenten. In de korte testavond vroeg de telefoon geen MP4 aan, ook bij VAR en de pauze. De aparte regie, mobiele proef op drie formaten, verbindingsherstel en lokale reserve slaagden eveneens. Getest in lokale browsers met testbeelden. De fysieke tv, telefoons en wifi op locatie moeten nog samen worden getest. Geen productiepublicatie.

## Release 0.7.0

Videostudio voegt een lokale browsereditor met download, een uitwisselbaar recept en een lokale FFmpeg-export toe. De speler gebruikt dezelfde scènegrenzen in de online quiz en in nieuw gegenereerde offline presentaties. De bestaande videobestanden en spelregels zijn ongewijzigd.

- Alle 40 unit- en domeintests, 8 integratietests op zowel de demo als de privébuild en 5 FFmpeg-proeven met synthetische beelden slaagden. Beide sets kijkvragen zijn doorgemeten op 1.424 frames per set.
- In Chromium slaagden de volledige 50 vragen, 23 vraagfragmenten, de aparte testavond en de herstelproeven. De proef met gekleurde beeldranden doorliep vragen 6–8 op 375 × 735, 1280 × 720 en 1920 × 1080. De browsereditor is gecontroleerd op vier breedtes, met en zonder geluid en met een netwerkblokkade tijdens het bewerken.
- De afgeschermde Cloudflare-proef bevestigde de originele beeldmaten, het volgen van bredere scènes, vergroten en het openen van de vier opties. De lokale zelfstandige presentatie is gecontroleerd bij 6, 7, 8 en VAR 41.
- Resterend is de repetitie op de fysieke tv en een iPhone. Browseropnames zijn realtime, de selectie kan daardoor iets afwijken. Opschalen voegt geen oorspronkelijk detail toe.

## Release 0.6.0

De organisator kan vanuit Programma een aparte testkoppeling delen die geen wachtwoord vereist. In een eigen spel doorloopt de tester vijf vragen met fictieve spelers en eventueel een eigen telefoon. De standaardquiz blijft gescheiden van de test.

- Alle 34 unit- en domeintests en acht integratietests slaagden. De integratietests draaiden met de demoversie en de privébuild.
- De lokale Chromium-proef en de afzonderlijke Cloudflare-proef gebruikten drie onafhankelijke browserprofielen. Geverifieerd zijn het kopiëren van de uitnodiging, openen zonder inloggen, de QR-code, meespelen, de timer, herladen, teruggaan en een nieuwe stem. Ook de tussenstand, de pauze, beide VAR-paren, de einduitslag en een tweede spel zonder telefoon zijn gecontroleerd.
- De bestaande laptopproef en de herstelproeven zijn opnieuw uitgevoerd. De browserproeven gebruiken gesimuleerde schermen en verkorte videoweergave. Een fysieke repetitie op locatie blijft nodig.

## Release 0.5.0

De presentatiemodus doorloopt de hele avond in één venster. Een apart tv-venster en de klassieke regie zijn optioneel. De donkere vormgeving, de individuele puntentelling en de besloten inhoud blijven gehandhaafd.

### Vrijgaveproef

- De syntaxiscontrole en alle 30 unit- en domeintests slaagden. Alle zeven integratietests slaagden met de demo en met de privébuild. De lokale SQLite-adapter verwerkte twee identieke proeven met 30 spelers en 50 vragen, 1.500 stemmen per proef, gelijke eindstanden en dezelfde CSV.
- De lokale Chromium-proef met een gesimuleerde telefoon doorliep in één venster 114 hoofdacties van intro tot eindstand. De 23 vraagfragmenten werden gestart en doorgespoeld tot kort voor het echte einde. De pauze, het herladen van beide schermen en de aparte oefenroute bleven werken. Tijdens stemmen bleef de oplossing afgeschermd.
- Gecontroleerd in de browser bij 1280 × 720, 1366 × 768 en 1920 × 1080. Ook de bestaande regressies voor laptop, mobiele bediening en verbindingsherstel slaagden. De extra hersteltest omvat een geblokkeerde intro, een tweede venster, een herhaalde opdracht en lokale VAR na uitval van beide online resoluties.
- Een aparte Cloudflare Worker met eigen spelkamers en eigen testwachtwoord gebruikte dezelfde 60 afgeschermde mediabestanden. De browserproef las de QR-code uit een schermopname en controleerde deelnemen, intro, timerpauze, herladen, stem, opnieuw deelnemen, onthulling, score en CSV. Het korte oefenspel bereikte via vraag 1, 6, 30, 41 en 50 de eindstand. Het eerste spel behield de oorspronkelijke stem.
- De offline presentatie is zonder netwerk in Chromium doorlopen op 720p en 1080p. Het lege antwoordblad past op één A4. De presentatie bevat de oplossingen en blijft privé.
- Open voor de repetitie op locatie zijn HDMI, tv-geluid, zichtafstand, telefooncamera’s, fysieke iOS- en Android-apparaten en het lokale netwerk. Gesimuleerde toestellen zijn geen meting van de locatie. De automatische controles meten geen geluidskwaliteit. De standaard CI-controle voor JavaScript is een syntaxiscontrole.

## Release 0.4.2
Het donkere stadionthema is hersteld met behoud van de fotolobby en de individuele bediening.

## Release 0.4.1
Deelnemers vullen uitsluitend hun naam in. Nieuwe sessies worden individueel aangemaakt. 24 unit- en vijf integratietests en de laptopregressie zijn lokaal geslaagd.

## Release 0.4.0
Tekstvragen openen automatisch tenzij de quizmaster handmatig kiest. Video en VAR behouden de aparte kijkfase. Lichte clubstijl, grotere teamfoto’s en een directe deelnemerstestlink.

### Lokale verificatie
- 24 unit- en domeintests, vijf integratietests, private productiebuild.
- Chromium met host en speler in dezelfde browser: muis, Enter, automatisch en handmatig openen.
- Alle 50 vragen, 23 vraagfragmenten en drie gesimuleerde telefoonformaten opnieuw getest. Geen onbereikbare antwoordknoppen.
- 25-deelnemersproef met tv, verbindingsherstel en klassement opnieuw geslaagd. Fysieke toestellen en wifi ter plaatse blijven repetitiepunten.

## Release 0.3.0
De quizmaster kan een ander toestel koppelen met een eenmalige tv-link. De tv heeft alleen leesrechten. Bij een onderbroken liveverbinding blijft het scherm via HTTP bijwerken. De eigen keuze, punten en positie zijn op de telefoon zichtbaar. Op de tv komen alle namen voorbij. De server berekent elke ranglijst één keer per update en vereist de aparte VAR-afloop.

### Lokale verificatie
- De 23 unit- en domeintests en vijf integratietests slaagden. Integratie is met de demo en met de besloten vragenbank herhaald.
- In Chromium zijn alle 50 vragen met 23 videofragmenten doorlopen op 360 × 640, 390 × 844 en 844 × 390. De geblokkeerde intro is met een gesimuleerde afspeelblokkade en vervolgens een echte klik getest.
- De proef met 25 deelnemers omvatte een afzonderlijk tv-scherm, een afgewezen tweede koppelpoging, opnieuw scannen, verwijderen uit de lobby, stemmen zonder WebSocket, gedeelde tweede plaatsen, alle tv-pagina’s en uitloggen.
- De productieproef hieronder betreft de vorige versie. De fysieke apparatuur en het netwerk op locatie blijven aparte repetitiepunten.

## Release 0.2.0
De productieversie draait op Cloudflare Workers met een SQLite Durable Object per kamer en een afgeschermde KV-namespace voor de media. In Git staan uitsluitend de code, tests en documentatie. De quizmaster kiest het tempo. Bij openen en stemmen blijft de speler gemonteerd. De VAR heeft een afzonderlijke afloopfase vóór de score. De website gebruikt een kleine mobiele videoversie en biedt een optionele gecontroleerde lokale reserve op de tv.

De 50 vragen staan in vier rondes van 10, 20, 10 en 10. De drie kijkvragen zijn gecontroleerd tegen de gelinkte bestandsnamen en de beelden. De twintig oorspronkelijke VAR-bronbestanden zijn gematcht met de checksums uit het brondocument. Voor de presentatie zijn vijf clips rond de beslissende actie opnieuw geknipt. De montage van 42 seconden en de teamfoto's staan alleen in het privé-mediapakket en de afgeschermde publicatie.

## Verificatie
- 21 unit- en domeintests, inclusief 30 deelnemers × 50 vragen, tijdcontrole, stemmen, score, rolweergaven, videofases, bestandsbereiken en tv-bediening.
- 2 integratietests met een SQLite-adapter voor aanmelding, 30 gelijktijdige stemmen, rolcontrole, lobby, media en CSV. Geslaagd met de demobuild en de private build.
- Volledige lokale Chromium-proef met tv, dashboard en speler over 50 vragen. Alle 23 videovragenfragmenten speelden en de speler bleef behouden bij het openen van de stemmen. Controle van 360 × 640, 390 × 844 en 844 × 390. Alle antwoordknoppen pasten tijdens de stemfase in beeld.
- Productieproef op een aparte oefenkamer. Alle 50 vragen doorlopen in Chromium. Intro gestart en gestopt, pauzefilm gestart en alle 23 vraagfragmenten op zowel tv als gesimuleerde telefoon tot het einde afgespeeld op verhoogde afspeelsnelheid. Tien voortijdige mobiele verzoeken om een VAR-afloop geweigerd. Geen JavaScript-fouten. Er was geen lokale mediamap geselecteerd.

## Resterende aandachtspunten
De wifi ter plaatse, de beamer, het geluid en fysieke iOS- en Android-toestellen zijn nog niet getest. De lokale reserve bevat de video's voor het tv-scherm. De interactieve quiz heeft internet nodig. Een browser kan voor geluid een tik op de videospeler eisen. De sessie is na 24 uur niet meer toegankelijk. Automatische verwijdering van de onderliggende sessiedata is nog niet ingericht. De runtime is JavaScript met een afzonderlijk getest TypeScript-referentiemodel.

## Videostudio 0.8.0 – lokale proef, 26 december 2026

- De lokale Chromium-proef `npm run test:hd:browser` doorliep met alle vijf opties de echte export, rapportage, download en weergave tot het einde. De twee synthetische testkaarten leverden 1920 × 1080 en 1440 × 1080 op. Alle 120 beelden behielden de vier hoekmarkeringen en het centrale vierkant binnen één bronpixel tolerantie. De scèneovergang viel halverwege, de testtoon bleef hoorbaar in de meting en de bronbestanden bleven identiek. Aparte controles met expres bijgesneden, vervormde en stille testkaarten werden terecht afgekeurd. Dit test de verwerking van deze kaarten. De proef beoordeelt geen echte quizbeelden of fysieke apparatuur.
- De editor kan instellingen uitwisselen met dezelfde editor op de lokale laptop. Daar werken scèneherkenning, AI-modelkeuze, compressiecorrectie, lichte stabilisatie en kleurcorrectie, tussenbeelden en een rapport. Er gaat geen film naar een externe AI-dienst. Vooraf installeren van Python-pakketten en lokale modellen is nodig. De modelkeuze vergelijkt FSRCNN 2×, 3× en 4×. Real-ESRGAN is beoordeeld op installatievereisten en niet uitgevoerd.
- Technisch gecontroleerd met 41 domein- en unittests, 9 integratieproeven, 10 proeven voor de bestaande export en de laptopserver en 12 HD-proeven voor modellen, beweging en export. De synthetische proeven controleren 720p, 1080p en 2160p, audio, knippen, annuleren en een kleurwisseling zonder mengbeeld.
- De besloten 1080p-proef voor vraag 6 gebruikt zes neutrale uitsneden. De export behield 8,742 seconden, 524 beelden op 60000/1001 fps, zonder geluid. Beide bestanden in de aparte lokale spelkopie zijn gecontroleerd, naast de bestaande online- en reservebestanden. Het programma vond geen zwarte beelden of donkere beeldranden. Dit bewijst geen herstel van ontbrekende details.
- Lokale Chromium-proef met de nieuwe montage op 390 × 844, 1366 × 768 en 1920 × 1080. Pauze, herhaling en doorlopen tot aan de antwoorden werkten op alle drie. De volledige Studio-proef doorliep 114 acties, 50 stemmen en 23 vraagfragmenten. De overige video's waren synthetisch. Verder slaagden de mobiele proef met drie formaten, testavond, herstel, lokaal vooruitladen, tv-koppeling, editor en de afgeschermde integratietests.
- Geen wijziging van de online dienst of het gepubliceerde noodpakket. De fysieke tv, Safari op een iPhone en de netwerkcapaciteit op locatie blijven te controleren.
