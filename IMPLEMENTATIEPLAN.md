# Implementatieplan — Hellevoet 4 Quizshow Malmedy 2027

## Uitbreiding 0.6.0

Eén deelbare testlink doorloopt de verschillende spelvormen met vijf automatische spelers en optionele telefoonstemmen. Open de instructies voor de tester in [README.md](README.md).

## Uitvoering 0.5.0

Het goedgekeurde vervolgplan van 26 december 2026 kiest voor één presentatievenster op een gedupliceerd scherm. Individuele spelers scannen de QR-code. De vijf onderdelen zijn projectie zonder oplossingen, één hoofdactie, mediacontrole en VAR, geïsoleerd oefenen met hervatten en een integrale vrijgaveproef met offline reserve. Het bedieningsdraaiboek staat in [README.md](README.md), het testbewijs in [de implementatiestatus](docs/IMPLEMENTATION_STATUS.md) en de locatieproef in [het testdraaiboek](docs/TEST_RUNBOOK.md).

## Oorspronkelijk voorstel

Versie 1.0, 26 december 2026. Doel: werkende en geteste show uiterlijk 7 januari 2027. Uitvoering door ontwikkelagent met opdrachtgever als product owner. Dit is een plan, geen claim dat de app is voltooid.

## 1. Productvisie
Een eigen, eenmalig én herbruikbaar quizformat met de ervaring van een live game show: QR-code scannen, nickname/team kiezen, op telefoon antwoorden, vragen en beelden op TV, automatische scores en hostgestuurde bediening. De huidige vraaginhoud en avondindeling blijven behouden. Geen account, abonnement, download, advertenties of commerciële features.

### Indeling (goedgekeurd)
| Onderdeel | Minuten |
|---|---:|
| Don & Ad-intro | 2 |
| Ronde 1: foute humor (1–10) | 15 |
| Ronde 2: Hellevoet 4 (11–30) | 30 |
| Tussenstand | 5 |
| Bierpauze | 15 |
| Ronde 3: voetbalkennis (31–40) | 15 |
| Ronde 4: VAR-room (41–50) | 20 |
| Einduitslag en prijsuitreiking | 10 |
| **Totaal** | **112** |

Quizdocument: Vragenoverzicht organisatoren (privé aangeleverd). Dit bevat ook de avondindeling als bijlage. Gebruik de actuele versie bij de inhoudscontrole; niet oude chatvoorstellen. Bewaar exacte vraagtekst, intro, opties, antwoord, media-verwijzing, nummer en volgorde. Bij afwijking van de 50 vragen: rapporteren, niet stilzwijgend corrigeren.

## 2. Gebruikerservaring en scope
| Rol | Hoofdscherm | Vereisten |
|---|---|---|
| Quizmaster /host | Beveiligd laptopdashboard | Room openen, QR tonen, deelnemers beheren, juiste antwoord privé zien, video starten, vraag openen/sluiten, onthullen, pauzeren, scores/ranking, volgend onderdeel, noodcorrectie met audit |
| Presentatie /display | 16:9 fullscreen op TV | Lobby met echte QR, naam en deelnemersaantal; intro; rondestart; vraag/media, optieletters + tekst, timer, aantallen; pas na reveal antwoord + uitslag; pauze en podium |
| Speler /join /play | Mobile-first | Scan QR, naam invoeren, wachten, grote antwoordknoppen A–D of A–B, één definitieve stem, bevestiging, na reveal resultaat, reconnect, eigen score |

Een accountloos publiek met tijdelijke sessies; de room is niet vindbaar in zoekmachines. De host gebruikt aparte toegang. Op TV is alle vraagtekst zichtbaar, op mobiel ook voor toegankelijkheid behalve media die alleen centraal worden vertoond. Knoppen blijven leesbaar op 360px. Geen spionage- of cheatschermen, geen correct antwoord vooraf en geen onbeperkt opnieuw stemmen.

### Game rules
- Individueel is aanbevolen default; teammodus kan bij start worden gekozen. In teammodus één antwoordapparaat per team om conflicten en ongelijkheid te vermijden. Andere teamleden overleggen.
- 100 punten per juist antwoord, 0 bij fout of niet ingestuurd; geen penalty of snelheid. Server maakt ranglijst met gedeelde plaatsen bij gelijke score; eventueel één aparte schattingsvraag voor de gelijkspelers (inhoud door opdrachtgever). Geen automatische willekeurige winnaar.
- Host bepaalt wanneer mensen antwoorden; video/beeld eerst. Antwoordfase optioneel met timer (voorstel 30s standaard; aanpasbaar per vraag), host kan vroeg sluiten of pauzeren. Na deadline sluit server; reveal uitsluitend door host.
- Vraag niet opnieuw openen na reveal. Correctie alleen als host expliciet een vraag ongeldig verklaart, met audit en deterministische herscore. Geen vrije scorebewerking zonder audit.
- Elke room bewaart een onveranderlijke snapshot van de quizversie; updates komen pas bij een nieuwe room. Bewaar oefen- en live-sessies gescheiden.
- Tussenstanden na rondes, niet automatisch na iedere vraag. Optioneel antwoordverdeling na reveal.

### Niet in v1
Publieke quizbuilder, gebruikersaccounts, teamchat, AI-vragenmaker, facturatie, SaaS, commerciële dashboards, individuele videostreams, app-store-apps, pushmeldingen en complexe statistieken. Herbruikbaarheid via nieuw contentpakket, niet via SaaS.

## 3. Technische keuze
Eén Worker met Vite static assets en één SQLite-backed Durable Object per game room; WebSocket Hibernation voor statusupdates. Server beheert deadlines, antwoordvalidatie en scores. Room state, deelnemers, stemmen, events en quizversie persistent opslaan. React front-end kent nooit de volledige antwoordbank. QR wordt lokaal gegenereerd uit HTTPS join-URL. Media voor TV alleen geautoriseerd; grote bestanden lokaal voor noodpresentatie of via passende private storage (R2 uitsluitend indien nodig en kosten/gebruik bevestigd). Geen extra database. GitHub privé-repository nog niet aangewezen.

Waarom één Worker in plaats van losse Pages + Worker: eenvoudigere same-origin authenticatie, één deployment, minder infrastructuur. Pages + gekoppelde Worker is fallback als de bestaande stack dat vraagt. Cloudflare Free heeft quotas; controleer accountgebruik vooraf, houd requests beperkt via WebSockets en check kosten voor media. Zie bronnen in README.

## 4. Fasering / planning
Schattingen in netto ontwikkeluren, niet kalenderbelofte. Organisatorische goedkeuringen, toegang en media kunnen de doorlooptijd verhogen.

| Fase | Planning | Inspanning | Resultaat en gate |
|---|---|---:|---|
| 0. Specificatie en setup | 26–27 dec | 2–3u | Repo bevestigd, specs akkoord, mediainventaris, geen secrets, ontwerp tokens, criteria en issuevolgorde |
| 1. Engine | 27–28 dec | 4–6u | TypeScript contracts, domain state machine, SQLite schema, validatie en tests; score/deadline/idempotency bewezen |
| 2. Realtime room | 28–29 dec | 4–6u | Hostauth, join/session, QR, WebSockets, server snapshot, reconnect; 30 clients kunnen verbinden |
| 3. UI | 29–31 dec | 6–8u | Host, TV, mobiel, lobby, timer, reveal, pauze, ranking; toetsenbord en 360px/1080p getest |
| 4. Content en media | 1–2 jan | 3–6u | Alle 50 vragen exact overgezet, media mapping, juiste antwoord per vraag, geen antwoordlek, offline export |
| 5. Test/preview | 3–4 jan | 4–6u | Geïsoleerde Cloudflare-preview, E2E, loadtest en hersteltest; issues opgelost; geen extra kosten zonder akkoord |
| 6. Repetitie en release | 5–7 jan | 2–4u | Fysieke repetitie op TV/telefoons, release GO, live URL + QR, offline backup, hosthandleiding |
| **Totaal** | | **25–39u** | Inclusief technische tests, exclusief benodigde toestemming/extern mediaverificatie |

### Fase 0 — eerste acties
1. opdrachtgever kiest private repository of geeft toestemming om één te creëren. Werk vanuit aparte branch.
2. Bevestig Cloudflare-account en Free-quotagebruik, doel-URL/subdomein; geen andere projecten wijzigen.
3. Lees Google Doc opnieuw read-only; versioneer content met datum/hash. Inventariseer bestanden (intro, 3 video-observatievragen, 10 VAR-fragmenten, bijlagefoto's), rechten en exacte relaties. Bevestig dat 50 vragen gereed zijn.
4. Schrijf scope als GitHub issues F0–F6, UI-wireframes en technische contracten. Leg besluiten vast.

### Build gates per fase
- **F1**: test-first domain; geen ongeldige faseovergangen, server correct 100/0, dubbele stem geen extra score, answer projection private. Integratie test tegen SQLite.
- **F2**: invitecode/QR werkt, host rechten gescheiden, roomcode brute-force begrensd, reconnect met dezelfde participant en live state; server deadlines werken na restart.
- **F3**: elke rol zelfstandig bruikbaar; presentatiescherm laat geen host controls/answer key zien; timer synchroniseert; UI test op kleine telefoons en groot scherm.
- **F4**: importer rapporteert exact 50, round counts 10/20/10/10, valide opties A–D of A–B, 1 juist per vraag, bestaande media beschikbaar en gekoppeld. Geen placeholder tijdens live-release. Screenshots en contentdiff review.
- **F5**: test run met 30 gesimuleerde spelers + host + TV, 50 vragen, concurrerende votes, netwerkuitval, refresh, pauzes, invalidatie, room isolation. Geen data- of scoreverlies. Tests rood = geen release.
- **F6**: opdrachtgever geeft expliciete productie-go; eigen testroom reset niet de liveroom. Complete backup, finale QA, vrijwilligers oefenen met QR. Deploy bevriezen vanaf start evenement.

## 5. Acceptatiecriteria (MVP)
- A01: echte scanbare QR + korte HTTPS join-link en code; deelnemen onder 30 seconden zonder app/account.
- A02: 30 gelijktijdige deelnemers (of teams), host en TV ontvangen event updates; p95 status arrival < 1s in gecontroleerde previewtest, niet een garantie op lokale wifi.
- A03: precies één geaccepteerde stem per participant-vraag, ook met double tap/replay; late en ongeldige votes geweigerd.
- A04: geen antwoordlek vooraf via public payload, assets, HTML, source maps, events of foutmelding; host routes ontoegankelijk voor spelers.
- A05: bij refresh/reconnect blijft naam, stem, score en actuele vraag intact; deadline blijft autoritatief.
- A06: host kan intro/video, vraag, timer, pauze, antwoorden en ronde-overgangen bedienen zonder developer.
- A07: 50 vragen, alle juiste antwoorden, 4 rondes, media en totale avondstructuur vergeleken met actuele Google Doc en asset manifest.
- A08: automatische score, gedeelde ranking, resultaten export (CSV voor host), finale podium; scorecorrectie via gecontroleerde invalidatie.
- A09: beschikt over offline lokale kopie van slides/media en printbare antwoordbladen, plus host instructie.
- A10: gratis hosting verwacht binnen quotas; geen paid resource of public repository zonder akkoord; noodzakelijke privacytests geslaagd.
- A11: geen functionaliteit alleen gedocumenteerd die in release ontbreekt. Issue/PR bewijs per criterion; release checklist sign-off.

## 6. Risico's
| Risico | Maatregel |
|---|---|
| Slechte villa-wifi | Mobiele data indien beschikbaar, offline presentatie + papieren antwoorden; scores exporteren na elke ronde |
| Geheim antwoord in frontend | Aparte server-content en projection, geautomatiseerde leakage-tests |
| Video speelt niet af | Test alle clips vooraf op laptop; lokale MP4 reserve, audio/codec test, geen externe streams |
| Foutieve import | Actuele doc + review, strict schema, diff en goedgekeurd manifest |
| Speler verliest verbinding | Reconnect token + snapshot en server-deduplicatie |
| Quizmasters klikken verkeerd | Bevestiging bij annuleren/reset, duidelijke fasestatus, geen stille rewind |
| Dure hosting of quota | Free resources, geen per-seconde polling, preview budgetcontrole; geen paid upgrade zonder GO |
| Privacy van teamleden/media | Private repo en media, beperkte sessietoegang, minimale logs, na event beheer/retentie |

## 7. Releasebesluiten
opdrachtgever moet alleen nog beslissen over repo, standaard individueel/team, tiebreakvraag, eventuele afwijking van 30 seconden, mediaversie/rechten en productie-go. De engine kan voor de meeste hiervan alvast generiek worden gebouwd. Niet live gezet vanuit dit implementatiepakket.

## 8. Videostudio en kijkvragen 0.7.0

1. Meet de actieve breedte per scène in de online en lokale bestanden. Leg de grenzen vast in één speler voor de quiz en de zelfstandige presentatie.
2. Plaats afspelen, herhalen en vergroten buiten het beeld. Behoud de volledige breedte waar twee beeldhelften actief zijn en open de antwoorden pas na het fragment.
3. Voeg een lokale editor en een FFmpeg-export toe met dezelfde instellingen. Bewaar het origineel en houd publicatie gescheiden van montage.
4. Controleer de beeldranden, schaal, geluid, afspeelvolgorde en afzonderlijke testavond. Test daarna op de afgeschermde Cloudflare-omgeving en controleer de bestaande uitnodiging na publicatie.

Het testbewijs en de resterende controles op locatie staan in [de implementatiestatus](docs/IMPLEMENTATION_STATUS.md).

## 9. Videostudio 0.8.0 en HD-proef

1. Behoud gewone recepten en exports. Maak de extra bewerking optioneel en laat iedere geavanceerde stap afzonderlijk uitschakelen.
2. Vergelijk lokale modellen per scène, beperk verschuivingen en corrigeer alleen lichte kleurafwijkingen. Controleer de gedecodeerde MP4 en bied de quizmaster een afspeelbare kopie met rapport aan.
3. Pas de presentatieweergave en de zelfstandige reserve aan. Laad één kijkfragment of VAR-aanloop vooraf, respecteer de fasecontrole en geef de bediening automatisch terug.
4. Houd de 1080p-proef van vraag 6 buiten Git en productie. Verifieer een lokale spelkopie en wacht op beoordeling voordat je de online en offline mediaversies wijzigt.
