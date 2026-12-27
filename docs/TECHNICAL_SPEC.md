# Technische specificatie

## 1. Systeemgrenzen

```
TV (read-only) ──┐
Telefoons ───────┼── HTTPS / WSS ── Cloudflare Worker ── Durable Object per room
Host ────────────┘                       │                     │
                                         static UI             SQLite
                                         /media gated          private quiz snapshot
```

Eén origin (Worker plus Vite assets) aanbevolen. Geen state in de React-app als bron van waarheid. Durable Object serialiseert room-commands; persistente transacties waar meerdere writes logisch samen horen. Hibernatable sockets krijgen role/participant/session metadata via attachment, opnieuw valideren op acties. Read-only display heeft een aparte capability. Publieke statische frontend bevat uitsluitend UI/protocol, geen inhoudelijke quizbank.

Voorgestelde Cloudflare-config: binding ROOM -> QuizRoom, migration v1 met new_sqlite_classes, assets directory apps/web/dist, server-first routes /api/* en /media/*, SPA navigation fallback alleen voor frontend. Controleer actuele Wrangler schema en buildspec bij bootstrap, pin versies. Secrets via wrangler secret; nooit hardcoded. Staging en productie afzonderlijke names/namespaces. Activeer minimale redacted logs, geen user-content logging.

## 2. State machine

| Phase | Hostacties | Speler |
|---|---|---|
| LOBBY | intro/start, join lock, kick | join |
| MEDIA | afspelen, open answers | wacht, video op TV |
| OPEN | pauze, close | één wijzigbare stem per speler tot de deadline |
| PAUSED | resume, close | wacht |
| CLOSED | reveal | wacht |
| REVEALED | next/standings, void | ziet eigen score en juist antwoord |
| STANDINGS | next/break | ranking |
| BREAK | resume next | pauze |
| FINISHED | export | podium |

Intro en rondetitel zijn presentatiestatussen; ze veranderen geen score. Een vraag kan pas scoren bij reveal (of deterministisch berekend op reeds gesloten stemmen). Automatisch sluiten via DO alarm + check bij elke submit/open/snapshot. Bij alarm-retry state check. Deadline is epoch milliseconden of null bij geen timer. Pauze bevriest resterende tijd, stem niet mogelijk. Resume berekent nieuw deadline vanaf server-time. Vote exact op deadline is te laat. Bij refresh ontvangt client serverNow en deadline, volgt lokale countdown, geen polling per seconde. Voor alle state changes: expected revision, event sequence en commandId. Na reveal nooit opnieuw dezelfde vraag openen; eventuele nieuwe contentversie alleen nieuwe room.

Een goed antwoord levert 500 tot 1.000 punten op volgens de regel in 0.10.0. Een fout of ontbrekend antwoord levert nul op. Score = som van revealed, niet-void vragen. Tiebreak optionele apart gelockte vraag zonder reguliere score; gedeelde ranking als die ontbreekt. Scorecorrectie via void met audit, herbereken score, geen handmatige puntenedit.

## 3. Datamodel (SQLite per room)
- room: id, code, quiz_version, phase, mode, current_question_id, revision, deadline_ms, remaining_ms, duration_ms, join_locked, timestamps.
- participant: id, nickname, normalized_name, status, token_hash, joined_at; UNIQUE normalized_name binnen room. Team = participant; geen meerdere antwoordgevers.
- question: id, ordinal, round_id, intro, prompt, options JSON, correct_option, explanation, media_id, timer_seconds; privé snapshot.
- vote: participant_id, question_id, option_id, server_received_at, points_if_correct, command_id; PK(participant_id,question_id), uniek command_id per actor.
- question_result: question_id, revealed_at, voided_at, reason; scores deterministisch uit votes + result afleidbaar. Cache optioneel, atomair bijgewerkt.
- command_result: actor_id, command_id, request_hash, response, created_at; replay geeft eerdere response, gewijzigde payload bij zelfde ID conflict.
- event: sequence, type, public_payload (alleen allowlist), host audit payload apart, timestamp. Retentie beperkt; reconnect gebruikt snapshot.
- schema migration: version tracking via eigen tabel; initialisatie in blockConcurrencyWhile, testen bij elke migratie.

Geen opslag per tick. Parameterized SQL. Verwerk stem en command-result atomair. Persist state voor broadcast, stuur ack pas na commit. Als broadcast faalt, snapshot blijft beschikbaar.

## 4. Inhoud
Versiebeheer aan de hand van bronrevision en hash. Private quiz JSON bijvoorbeeld:
```json
{
  "schemaVersion": 1,
  "quizId": "malmedy-2027",
  "sourceRevision": "verified-revision",
  "rounds": [
    {"id":"r1","title":"Foute humor","questionIds":["q01"]}
  ],
  "questions": [
    {
      "id":"q01","ordinal":1,"roundId":"r1","intro":"Voorbeeld","prompt":"Demo?",
      "options":[{"id":"A","label":"Ja"},{"id":"B","label":"Nee"}],
      "correctOptionId":"A","timerSeconds":30,"mediaIds":[]
    }
  ]
}
```
Dit is dummy data; importeer geen demo als live quiz. Schema vereist 50 unieke ids/nummers, correcte rondetoewijzing, unieke opties, juiste optie aanwezig. Manifest: mediaId, filename, contentType, bytes, sha256, questionIds, access, permissionStatus en approvedVersion. Geen inhoudelijke wijzigingen zonder Bram; diff per vraag. Google Doc is alleen importbron, geen runtime dependency; handmatig goedgekeurde snapshot bij room-create. Oude content en media privé behouden voor rollback.

## 5. HTTP / WS contract (te implementeren)

| Route | Autorisatie | Doel |
|---|---|---|
| POST /api/host/login | secret + rate limit, same-origin | hostcookie |
| POST /api/host/rooms | host + CSRF | room aanmaken; quizversie + modus |
| POST /api/rooms/:code/join | invitecode + rate limit | id, nickname/team, participantcookie |
| GET /api/rooms/:code/snapshot | participant/display/host met roomrechten | role-specific snapshot |
| GET /api/rooms/:code/ws | role cookie/capability + Origin | live updates |
| POST /api/rooms/:code/votes | participant | validated vote |
| POST /api/host/rooms/:code/commands | host + CSRF | state transitions |
| GET /api/host/rooms/:code/results.csv | host | score export |
| GET /media/:id | geautoriseerde rol + room/phase | media (geen publieke antwoordclips) |

Schermkoppeling: host genereert kortlevende eenmalige display-pairing code; display wisselt in voor read-only HttpOnly cookie. Niet via URL persistent token verspreiden. Game code is willekeurig 6–8 tekens en rate-limited; lobby wordt op start gelockt, reconnect blijft mogelijk. Alle muterende API's server-side role checks; ws uitsluitend authenticated broadcasts in v1, writes via HTTP, voorkomt dubbel transport en vereenvoudigt retry. Bij API verzoek: HTTPS, WSS, geen permissive CORS; same-origin/CSRF. `Cache-Control: no-store` op snapshot, auth, privécontent en resultaten. Unknown route deny. Rate-limit host-login, join, votes; max payloadlengte, nickname 2–24 tekens en room capacity 30+ test. Nooit tokens loggen.

Vote voorbeeld: `{questionId:"q14", optionId:"C", commandId:"uuid"}`.
Host command: `{type:"OPEN", commandId:"uuid", expectedRevision:42, questionId:"q14", durationMs:30000}`.
Response: `{accepted:true, revision:43}`, of fout met code `NOT_AUTHORIZED | INVALID_INPUT | ROOM_LOCKED | WRONG_PHASE | WRONG_QUESTION | LATE | ALREADY_VOTED | REVISION_CONFLICT`. Idempotente replay met zelfde command/payload retourneert origineel. Zelfde commandId met afwijkende payload conflict. Host votes niet mogelijk.
WS: `{v:1,type:"snapshot",seq:43,serverNow:...,data:{...}}`. Full snapshot bij join/reconnect, vervolgens versioned event/snapshot. Clients negeren oudere seq; bij gap nieuwe snapshot. Exponential backoff met jitter; UI toont reconnect status. Geen score of answer key in client vóór reveal. Publieke snapshot allowlist: phase, vraagnummer, ronde, prompt, opties, deadline, ontvangen aantal (geen individuele keuze), eigen stembevestiging. Na reveal juist antwoord, eigen resultaat, geaggregeerde verdeling; ranking alleen op hostactie. Host snapshot apart. Deel nooit host-only data in algemene broadcast.

## 6. UI details
- /join/:code en /play: nickname input, status, opties als grote tekstknoppen, bevestigde en wijzigbare keuze, persoonlijk resultaat met snelheidspunten.
- /display: fullscreen lobby QR + handmatige URL/code, 16:9 safe margins, leesbaarheid op afstand, intro/video en vraag los, live count, pause/leaderboard/podium. TV niet nodig voor deelname maar wel voor media. Geen geluid op mobiel.
- /host: current/next preview, private answer, timer slider/presets, media controls, verbonden count en votes count, keyboard shortcuts met focus guard, prevent double action, bevestiging destructieve acties. Fullscreen TV via tweede browservenster. Media preflight en lokaal alternatief. Start/lock/end/void alleen met confirmation waar risico.
- Eigen stijltokens: dark navy #101C35, clubrood #C42D40, blauw #2A5598, wit #F8FAFC. Antwoordkaarten met duidelijke letter en tekst, geen gekopieerde Kahoot-visuals. Contrast WCAG AA, grote hit targets, reduced motion. Gebruik alleen goedgekeurde foto's en media.
- Geen muziek toevoegen zonder toestemming/rechten; media los van scorelogica.

## 7. Uitvoering
Begin met bestaande domeinkern als voorbeeld; maak formele runtime schemas en tests voordat de API gebouwd wordt. Voeg vervolgens echte repository interface en DO adapter toe. De meegeleverde module is opzettelijk beperkt tot één vraag, niet een productie-room. Autorisatie, transacties, opslag, volledige FSM en transport behoren tot F1/F2. Zie IMPLEMENTATIEPLAN.

## 8. Hosting en betrouwbaarheid
Gebruik Cloudflare Free met SQLite DO en WebSocket Hibernation; 30 × 50 = maximaal 1.500 reguliere stemmen, overhead voor join/reconnect/commands. Bepaal quota inclusief overig accountverbruik en previewtests. Gebruik geen continue polling. Statische bestanden via Worker assets/Pages; grote media niet in publieke bundle. Cloudflare Pages assetlimiet 25 MiB per bestand, dus centrale videoplayback lokaal of geautoriseerde passende opslag. R2 heeft aparte quota/voorwaarden. Voor productie: test staging op echte Cloudflare-runtime, verify binding/migrations/secrets, rollback vorige deployment + backward-compatible schema, geen deploy tijdens quiz.

### Lobby photo rain
The QR join page, joined lobby and TV lobby display the 14 event photos as looping, staggered falling photo cards; no interaction is blocked. Reduced-motion mode shows stationary cards. The random live room code grants lobby-only access; unknown, expired and started rooms cannot request photo data. Photos are generated as private thumbnails and never committed. Video files remain local on the presentation computer; the folder picker checks the expected 24 filenames.

### Media en mobiele weergave (december 2026)
- Koppel 6–8 aan het gecontroleerde observatiefragment en 41–50 aan de juiste aanloop en afloop. Verberg uitvoeringsinstructies uit de brontekst. Toon het wedstrijdlabel eenmaal. Een kijkvraag verschijnt pas na het bekijken, bij het openen van de antwoorden.
- Lever de huidige clip via de bestaande roomsessie uit een eigen private KV-namespace. Alleen de host, het gekoppelde scherm en ingeschreven spelers hebben toegang. Geen toegang tot de afloop vóór OUTCOME. Bescherm de ranges van een video op dezelfde manier als het hele bestand. Het scherm laadt de video zonder handmatig selecteren. Lokale, op inhoud gecontroleerde MP4's blijven bruikbaar als reserve.
- De aanloop speelt eenmaal, een herhaling kan via het scherm of het dashboard. Pauzeren, antwoorden openen en stemmen vervangen geen lopende video door een nieuwe. Een VAR-afloop start na het sluiten van de stemmen en vóór de onthulling. Telefoon speelt op verzoek en gedempt. Bewaar de QR-lobby, voeg het teamalbum, een pauzefilm en persoonlijke tussenstanden toe.
- Test alle vragen staand en liggend, inclusief tikdoelen, afspeelfouten, fasebeveiliging, lokale media en hervatting.

### Actuele implementatie 0.2.0
De paragrafen hierboven over de oorspronkelijk beoogde stack, uitsluitend lokale videoweergave en uitsluitend centrale weergave zijn opgevolgd door de mediaversie van december. De actuele route is GET /api/room/:code/media/:name met een speler- of hostcookie. De aparte OUTCOME-fase tussen CLOSED en REVEALED geeft de VAR-afloop vrij zonder het goede antwoord of punten te tonen. De opdracht CUE stuurt het tv-scherm via de hostverbinding aan. De tv gebruikt een ingelogde browsersessie op de presentatielaptop. De frontend en Worker zijn JavaScript. Zie README en IMPLEMENTATION_STATUS voor reproduceerbare tests en de actuele opzet.

### Speelbaarheid en betrouwbaarheid 0.3
- Spelers krijgen een herkenbaar resultaat met eigen naam, keuze, punten en positie op de ranglijst. Toon stemverdeling pas bij de onthulling. Markeer de eigen rij en maak het hele klassement zichtbaar op de tv.
- Een los tv-scherm krijgt met een eenmalige, vijf minuten geldige koppeling alleen toegang tot het gekozen spel. Het delen van een gastlink verleent geen hostrechten. De quizmaster kan uitloggen.
- De telefoon herstelt de actieve sessie na schermvergrendeling of netwerkverlies. Bij uitval van WebSockets moeten gewone HTTP-verzoeken nog steeds werken. Toon de werkelijke toestand en bevestig alleen door de server ontvangen stemmen. Zorg dat een herhaling van dezelfde stem nooit extra punten oplevert.
- Bescherm de VAR-volgorde en hergebruik de scoreberekening per update. Controleer bij 30 spelers, 50 vragen, bij een verbroken verbinding, en op mobiel, tv en quizmaster.

### Speelbaarheid 0.4.0
- In het dashboard staat automatisch openen standaard aan. START en NEXT kunnen gewone vragen in dezelfde servertransactie openen met de gekozen timer. De kijkfase blijft verplicht voor video- en VAR-vragen. Bij uitschakelen blijft de oorspronkelijke handmatige bediening beschikbaar.
- Spelers zien vóór de opties expliciet of zij kunnen stemmen, wachten of hun keuze al is geregistreerd. De tv behoudt een afzonderlijke leesrol, ook in dezelfde browser. De host kan in de lobby een spelerstab openen.
- Een lichte rood-wit-blauwe presentatie gebruikt teambeelden prominenter binnen de kamer. Teambeelden blijven buiten de openbare startpagina en Git. Controleer toetsenbord, muisklik en telefoonbediening, inclusief een host en speler in dezelfde browsersessie.

## Individuele deelname (0.4.1)
De kampquiz gebruikt uitsluitend individuele deelname voor nieuwe sessies. Het invoerveld heet Jouw naam, met een persoonsnaam als voorbeeld. De host maakt direct een individuele sessie aan. De bestaande teammodus in het protocol blijft voor compatibiliteit met oudere sessies behouden.

## Vormgeving 0.4.2
Herstel op verzoek het donkere stadionthema van 0.3.0 voor alle schermen. Behoud de nieuwe fotolobby, desktopfoto's, stemstatus, automatisch openen en individuele deelname. De stadionachtergrond blijft een openbare illustratie zonder privébeelden.

## 0.5.0 Studio
Een veilige presentatie in hetzelfde venster als /host gebruikt alleen de display-projectie en host-geautoriseerde acties. De normale route door de avond bestaat uit intro, start, 50 vragen, tussenstand en pauze na vraag 30 en eindstand. De presentatie onthult alleen op verzoek. Bij een getimede vraag met deelnemers sluit Studio bij de deadline of eerder op verzoek van de presentator. De presentatie opent de stemmen na de aanloop en staat VAR-onthulling pas na de afloop toe. Oefenen gebruikt een afgeschermde, aparte sessie met vrije vraagkeuze. Bestaande kamers en aparte regie blijven bruikbaar. Zie het goedgekeurde implementatieplan van 26 december 2026.

## Quizavond met één presentatiescherm

- De quizmaster start Studio in één venster. Op het gedeelde scherm staan de QR-code, het webadres en de spelcode. Elke nieuwe spelcode bestaat uit precies tien cijfers, inclusief eventuele voorloopnullen. De code is een verwijzing naar het spel. Alleen een geldige quizmastersessie geeft toegang tot de bediening.
- Een scan en handmatige invoer openen dezelfde inschrijving. Iedere speler voert één naam in. Nieuwe inschrijvingen sluiten bij vraag 1. De originele spelerscookie herstelt deelname, stem en punten in dezelfde browser.
- In nieuwe Studio-spellen en testavonden toont het grote scherm de vraag, beelden, antwoordopties en het aantal stemmen. De telefoon krijgt het vraagnummer, de ronde, de timer en de antwoordknoppen met dezelfde letters en teksten. De vraagtekst, videobestanden en bediening blijven op het presentatiescherm. De lobby behoudt de teamfoto’s.
- Tijdens een fragment wacht de telefoon op het einde. Alleen tijdens OPEN kan iedere speler antwoorden of de eigen keuze wijzigen. Na ontvangst van de stem verschijnt een bevestiging. De timer blijft doorlopen als alle spelers al hebben gestemd. Pas na onthulling verschijnen het goede antwoord en de persoonlijke punten. De aparte regie en eerder aangemaakte spellen behouden hun oude weergave.

## 0.6.0 Testavond zonder wachtwoord

Een privékoppeling opent /test zonder quizmasterlogin. De uitnodiging geeft alleen toegang tot het maken van een nieuwe testavond, met eigen presentatierechten per kamer. De echte Studio, de vijftig vragen buiten het testprogramma en de bestaande sessies blijven afgeschermd. Een test heeft een eigen QR-code, fictieve deelnemers, echte mobiele stemmen, intro, vraag 1, 6, 30, tussenstand, pauze, VAR 41 en 50 en eindstand. De presentator kan naar elk van de vijf vragen springen en testpunten worden bij teruggaan vanaf die vraag opnieuw opgebouwd. Apparaatopslag voor de test blijft apart van echte spelcodes. Het einde mag nooit naar een inlogformulier leiden.

## 0.7.0 Videostudio

Maak een herbruikbare, lokale videobewerker in de repo met een visuele editor voor quizmasters en een FFmpeg-export voor eigen bestanden. Laat het bronmateriaal intact. De belangrijkste reparatie geldt de weergave van de drie kijkvragen. Meet per opname welke delen van het videokader ongebruikt zijn, sla de veilige uitsnede los op en pas die zonder vervorming toe in de bestaande speler. Volledig actieve beelden krijgen hun oorspronkelijke verhouding. Houd de juiste vraag verborgen tot het einde en behoud de koppeling met de echte eindgebeurtenis van de video. Controleer mobiel, laptop en tv, herhalen, offline en VAR. Geen publicatie van privébeelden in Git.

## 0.8.0 Videostudio en presentatie, alleen proefversie

- Bied Standaard (720p), Premium (1080p) en Ultra (2160p) aan met een lokaal verwerkbaar recept. Bewaar eenvoudige browserexport en bestaande recepten. Geavanceerde opties werken lokaal via de exportdienst op de eigen laptop of het bijbehorende commando, zonder externe AI of verzending naar de quizserver.
- Splits op harde scèneovergangen. Vergelijk reconstructies lokaal op verkleinde proefbeelden, bescherm fijne lijnen en pas lichte kleurcorrectie, compressieherstel, ruisreductie en begrensde stabilisatie toe. Optioneel maximaal 60 fps met bewegingscompensatie zonder vermenging over scènegrenzen. Rapporteer wat werkelijk is toegepast, toets afmetingen, duur, geluid, decodeerbaarheid, clipping en zwarte randen. Behoud originele bestanden.
- Geef de actieve film voorrang op het presentatiescherm met circa 78 procent schermhoogte op 16:9. Houd pauze, herstel en herhalen bereikbaar. Herstel de normale interface bij stoppen, antwoorden of fouten. Laad waar toegestaan alleen het eerstvolgende kijkfragment vooraf voor de presentator. Geef geen toekomstige VAR-afloop, vraag of oplossing vrij.
- Proef op vraag 6 met een eerder gemaakte neutrale beeldselectie, alleen buiten Git. Geen wijzigingen in de livequiz of de reservebestanden. Controleer het resultaat lokaal bij 1080p voordat over publicatie wordt besloten.

## Presentatie 0.9.0

De intro, kijkvragen en VAR beginnen direct in een schermvullend vlak met behoud van beeldverhouding. Er verschijnt geen standaard browserbediening of tijdsaanduiding bij het laden of starten, ook bij een stilstaande muis boven een nieuwe video. Beweging boven de speler, aanraking of toetsenbordfocus ontsluit de bediening. Bij vertrek of inactiviteit verdwijnt deze weer. Een geblokkeerde start of fout moet herkenbaar en oplosbaar blijven. Pas na het laatste videoframe van een aanloop opent Studio de vraag en begint de antwoordtijd. De VAR-afloop blijft tussen sluiten en handmatig onthullen. De pauze en eindstand houden hun eigen schermindeling.

## 0.9.1 Quizavond zonder wachtwoord

Een besloten presentatielink op `/avond#…` geeft dertig dagen toegang tot **Start quizavond** op deze laptop. De browser verwijdert het fragment direct. Het spel heeft alle vijftig vragen en echte deelnemers. Een nieuwe uitnodiging geeft alleen het recht om eigen quizavonden te starten. Een aparte beveiligde cookie per spel geeft de bediening voor de levensduur van dat spel, maximaal 24 uur. De presentator kan de eigen avond hervatten, presenteren en scores downloaden. Een spelcode, QR-code of testlink geeft geen bedieningsrechten. De aparte regie, oplossingen vooraf en het uitgeven van nieuwe links blijven bij de beheerder. Er wordt geen privé-inhoud vrij op internet gezet.

## 0.10.0 Wijzigen en snelheid

De laatst geaccepteerde keuze per speler telt. Tijdens OPEN kan de speler van optie wisselen, ook nadat iedereen heeft gestemd. De server sluit bij de deadline of op verzoek van de quizmaster. Alleen zonder timer of bij een test met uitsluitend bots sluit Studio na de laatste stem. Pauzeren, sluiten en het bereiken van de deadline blokkeren wijzigingen. Een herhaald verzoek mag geen oude stem terugzetten. Wijzigingen verwijzen daarom naar het nummer van de laatst bevestigde stem van deze speler.

Bij een goed antwoord is de score 500 plus 500 maal het resterende deel van de stemtijd, afgerond op hele punten. De server berekent die waarde bij de laatste keuze. Een tweede tik op dezelfde optie heeft geen effect. Het fragment en pauzes tellen niet mee. Zonder timer is een juist antwoord 1.000 punten waard. Een onjuist, ontbrekend of vervallen antwoord levert nul op. Onthulling, klassement en export gebruiken dezelfde telling. Reeds toegekende punten veranderen niet.

## 0.11.0 Antwoordtijd

Nieuwe quizavonden en testavonden starten met 15 seconden per vraag. De presentator kan in Meer voor komende stemrondes kiezen uit 15, 20, 25 of 30 seconden of zonder timer spelen. De oefenstand blijft standaard handmatig. Een bestaande voorkeur in dezelfde kamer blijft behouden.

De presentator kan een open of gepauzeerde korte timer één keer verlengen tot 30 seconden totale speeltijd. De server voegt alleen het verschil toe. Na de deadline kan dit niet meer. De volgende vraag gebruikt weer de ingestelde voorkeur. Alle schermen krijgen dezelfde bijgewerkte deadline of resterende pauzetijd.

Eerder opgeslagen punten blijven gelijk. Vanaf het verlengmoment verdelen we de dan resterende snelheidsbonus lineair over de langere resterende tijd, zodat niemand door te wachten meer punten verdient. De video en pauzes tellen nooit mee.
