# AGENTS.md — Hellevoet 4 Quizshow

## 1. Missie
Bouw een kleine, betrouwbare, herbruikbare live quizshow voor één voetbalkampavond. Optimaliseer voor een stressvrije show, niet voor een commercieel SaaS-platform. De drie quizmasters delen één laptop en een tv met schermduplicatie. Deadline: werkende en gerepeteerde versie vóór vrijdag 8 januari 2027.

## 2. Werkwijze: spec-driven development
- Lees eerst README.md, IMPLEMENTATIEPLAN.md, docs/TECHNICAL_SPEC.md en docs/TEST_RUNBOOK.md.
- Inspecteer bestaande repo, instructies, branch, werkboom en tests vóór wijzigingen. Respecteer aanvullende AGENTS.md-bestanden. Werk nooit over onbekende wijzigingen heen.
- De privé aangeleverde Google Doc is de SSOT voor inhoud. Importeer de actuele inhoud, behoud de volgorde, antwoordopties en antwoorden. Maak een versiegebonden publicatie-export; vraag een besluit bij inhoudelijke inconsistenties, ontbrekende bronnen of media. Geen verzonnen antwoorden.
- Maak per fase een issue/kleine PR met acceptatiecriteria. Eerst contract/tests, daarna implementatie, vervolgens verificatie. Werk in aparte feature-branches; geen directe push naar main.
- Houd een beslislog (docs/DECISIONS.md) en voortgang bij met status, testbewijs, risico's en volgende actie. Pas specs aan bij goedgekeurde scopewijzigingen vóór code.
- Geen productie-deployment, betaalde diensten, domeinaankoop, publieke repo, wijzigingen aan andere projecten, gegevensverwijdering of wijziging van de Google Doc zonder expliciete toestemming. Preview alleen in een geïsoleerd project na controle van account/omgeving.
- Lever geen schijnresultaten: markeer niet uitgevoerde tests, ontbrekende media en niet gebouwde functies expliciet. Stop en meld harde blockers; ga door met onafhankelijke veilige taken.

## 3. Architectuur
De runtime is JavaScript zonder externe runtime-afhankelijkheden. Gebruik Node 24, de eigen assetbuild en het afzonderlijke TypeScript-referentiemodel. De Cloudflare Worker gebruikt per sessie een SQLite Durable Object als bron van waarheid, WebSocket Hibernation, een HTTP-reserve en afgeschermde KV-media.

### Studio vanaf 0.5.0

- De standaardpresentatie gebruikt alleen de display-projectie, ook bij hervatten en herladen. Verwerk acties via de ingelogde host-API. Houd de oude regie met antwoordinformatie optioneel.
- Behoud het donkere thema, individuele deelname en de bestaande vragenbank. Controleer de hoofdactie met de spelregels en test automatische sluiting, dubbele invoer, afspeelbeurten en de pauze na vraag 30.
- Oefenen krijgt een eigen sessie en eigen opslag. Laat de echte spelcode, scores en export ongemoeid.
- Houd de private build gescheiden van de demobuild. Herbouw altijd de private versie met de gevalideerde media vóór publicatie. Het uitvoerbestand van de offline-generator bevat oplossingen. Houd het buiten de repository en de Worker.
- Voer de browserproeven in README.md uit naast de GitHub-controles. Noteer expliciet welke controles met simulaties of fysieke apparaten zijn gedaan.

### Testavond vanaf 0.6.0

- De gast mag de vijf geselecteerde vragen testen met een privékoppeling. Houd uitnodiging, bedieningsrechten per test, spelerscookie en volledige quizmasterrechten gescheiden.
- Geef de bediening uitsluitend de display-projectie. Controleer proefstatus, kamer en vraagbezoek op de server. Bewaar uitnodigingen buiten Git, logs en browseropslag.
- Test zowel zelfstandig presenteren met fictieve spelers als stemmen met een eigen telefoon. Controleer de oorspronkelijke quiz na wijzigingen in gedeelde spelregels.

### Video vanaf 0.7.0

- De editor op `/video` werkt met lokale bestanden. Houd bron, voorbeeld, export en recept op het apparaat van de quizmaster. Vraag geen bredere toegang tot de mediabank. Bewaar geen frames of echte bestandsnamen in testuitvoer.
- Behoud het receptcontract van de editor en `tools/video/recipe.mjs`. Controleer wijzigingen met `npm run test:video` en de browsertest van de editor.
- Bij gewijzigde kijkfragmenten moet `npm run test:frames` tegen de nieuwe online- en reservebestanden slagen. Meet de actieve beeldrand per scène opnieuw. Houd de echte afspeelklok en het einde van het fragment leidend. Test ook `tests/framing_browser.py` en de zelfstandige presentatie.

## 4. Codekwaliteit
- Mappen op verantwoordelijkheid, components klein, herbruikbaar waar zinvol; scheid view, state, transport, authenticatie en persistering.
- Geen businesslogica in UI of WebSocket handler; behandel input via validated commands en domeinregels.
- TypeScript strict, geen onverklaarde any of casts, voorspelbare foutcodes, exhaustieve discriminated unions. Runtime-validatie aan elke trust boundary.
- Pure functies voor scoring, faseovergangen en public projection; autoritatieve servertijd. Geen geheimen of persoonsgegevens in logs.
- Gebruik idempotency keys, unieke stemconstraint en transactionele verwerking; herstel na herverbinden uit storage, niet alleen geheugen.
- Gebruik CSS design tokens; responsive 360px+ en 16:9 presentatie. Eigen rood-blauw-witte Hellevoet-show, geen pixelkopie van Kahoot. Toetsenbord toegankelijk; kleur nooit als enige informatiedrager; respecteer reduced motion.
- Fix oorzaak, geen tijdelijke uitzonderingen. Geen onnodige dependencies; review elke nieuwe dependency en lockfile.

## 5. Veiligheid en privacy
- Host API en host-WebSocket vereisen aparte server-gevalideerde sessie. QR/pincode geeft nooit hostrechten. Scherm is read-only, met eigen presentatietoken.
- Host secret alleen Worker secrets; niet in source, .env, browserbundel, QR, URL of log. Cookie Secure/HttpOnly/SameSite, CSRF/Origin-check op writes en WS upgrade. Tokens willekeurig en onvoorspelbaar; begrens join- en command-rate.
- SERVER-ONLY quizbank: juiste optie en uitleg vóór reveal nooit in publieke JSON, JavaScript, events, HTML of preload. Construeer allowlisted DTO's, geen spreads van privé-objecten.
- Controleer bij elk antwoord rol, room, participant, question, phase, deadline en option; server berekent score. Herhaalde of vervalste input leidt niet tot extra punten.
- Alleen spelersnaam; geen e-mail, account of tracking. Escape gebruikersinput; max lengte; host kan namen verwijderen vóór start. Log alleen minimale operationele metadata.
- Privé content en media (rechten/toestemming check) met toegangspoort; nooit indexeren of onbeveiligd publiceren. Organisatoren beslissen over bewaartermijn; standaard voorstel 7 dagen na evenement, export voor verwijderen op goedkeuring.
- Geen analytics of advertenties. Geen gevoelige gegevens in fixtures, screenshots of testoutput.
- Nooit echte betalingen of externe AI-aanroepen toevoegen.

## 6. Testbeleid en Definition of Done
- Unit: state machine, score, deadline, reveal, public projection, rank en idempotency.
- Integration: Worker + DO + SQLite (incl. restart/hibernate), authz, room isolation, schema migrations, votes en reconnect.
- Browser E2E: host, TV en telefoon, meerdere contexten, Safari/iOS en Android/Chrome, refresh en slechte verbinding, fullscreen en media.
- Belast: minstens 30 gelijktijdige deelnemers, 50 vragen, 2 rondes/volledige simulatie, herverbindingen en dubbele requests. Geen scoreverlies, geen dubbele punten, geen verborgen antwoordlek.
- CI moet build, typecheck, lint en tests groen rapporteren. Verifieer uitvoer en screenshots, niet alleen exitcode. Rapporteer wat ontbreekt. Geen skip om build groen te krijgen.
- Per fase: spec, gewijzigde files, testresultaten, geaccepteerde criteria, resterende risico's. Deployment pas na expliciete release-go.
- Eind-DOD: volledige gecontroleerde inhoud, alle media, QR join, alle 3 schermen, live score, pauze/reveal, herstel en offline noodpakket, repetitie gedaan, beheerhandleiding klaar.

### HD-proef vanaf 0.8.0

- De lokale laptopeditor en de gehoste editor delen dezelfde code. Bundel het lokale startprogramma en de modelgewichten nooit met de Worker. Houd het lokale exportadres en de tijdelijke sleutel privé. De verwerker mag tijdens export geen netwerktoegang nodig hebben.
- Controleer bij aanpassingen ook npm run test:hd na de lokale modelinstallatie. Houd proefbeelden en rapporten buiten Git. Test de HD-vervanging in een afzonderlijke lokale spelkopie. Verander de echte media pas na beoordeling van de 1080p-proef door de organisator.
- Controleer dat vooraf laden nooit een toekomstige vraag, oplossing of VAR-afloop prijsgeeft. Herstel de bediening na pauze, storing, Escape en afloop.
