# Hellevoet 4 Quizshow

Besloten live quiz met een eigen voetbalshow-design, QR-lobby, mobiele antwoorden, TV-scherm en quizmasterdashboard. De publieke repository bevat alleen generieke code en synthetische testvragen. De actuele 50-vragenbank en mediabestanden worden uitsluitend privé beheerd.

## Snelstart
Node 24. Geen externe runtime dependencies.
```sh
npm test
npm run check
```
Voor een lokale/deploy build: verkrijg een geautoriseerde private JSON-vragenbank (`private-content/quiz.json`) en private thumbnailmanifest (`private-content/intro-photos.json`), voer `npm run build` uit en configureer Cloudflare Wrangler met `HOST_KEY` als Worker secret. De private bank en gegenereerde assetmodules zijn genegeerd in Git. Gebruik een geïsoleerde preview of testomgeving. Deploy nooit een echte vragenbank op een openbare route.

## Structuur
- `apps/web/src`: frontend, CSS en realtime verbinding (dependency-free ES modules/JS).
- `apps/worker/src`: Worker router, HMAC-hostsessies, DO room en storage.
- `packages/game`: zuivere engine voor 50 vragen, projecties, votes, score en fases.
- `packages/domain`: initiële TypeScript spelregelkern en referentietests.
- `vendor`: upstream MIT QR-generator met licentie.
- `tests`: functionele engine-tests met 30 spelers/50 vragen.
- `scripts/build.mjs`: private bank plus UI-assets genereren.
- `docs`: implementatieplan, technische specificatie en runbook.

## Gebruik op de quizavond
1. Open /host en log in met privé-wachtwoord.
2. Nieuwe sessie kiezen (individueel of team); open het TV-scherm op hetzelfde hostapparaat.
3. Pak het privémédiapakket uit en kies de hele map op het TV-scherm; controleer dat 24/24 media gereed zijn. Namen: intro.mp4, video1.mp4 t/m video3.mp4, 41a.mp4 t/m 50a.mp4 en 41b.mp4 t/m 50b.mp4. Deze bestanden worden niet geüpload. Zorg vooraf voor de juiste lokale mediacopie en rechten.
4. Deelnemers scannen de QR of voeren de spelcode handmatig in. Op hun instappagina en in de lobby vallen de 14 fotokaartjes continu door het scherm; ook op TV. Start sluit nieuwe inschrijvingen, bestaande spelers kunnen herverbinden.
5. Vraag tonen, optioneel fragment spelen, antwoorden openen, sluiten en onthullen. De host kan pauzeren en na reveal de afloop afspelen. Tussenstand, bierpauze en eindstand zijn hostgestuurd.
6. CSV-score-export na elke ronde. Gebruik het offline reservepakket bij internetstoring. Nooit live resetten.

## Huidige implementatie
Dependency-free browserfrontend en JavaScript runtime-engine; de oorspronkelijke TypeScript kern blijft als getest referentiemodel. Deze keuze maakt deploy mogelijk zonder package registry en bundler. Worker en DO gebruiken een aparte namespace, hibernatable WebSockets, server-only quiz snapshot, SQLite persistente state. Geen extra database. Een team gebruikt één antwoordapparaat. Host beweegt door de fasen; een gelijkspel leidt tot gedeelde rang. Geen automatische tiebreakvraag. Sessies verlopen na 24 uur; beheer/retentie van echte sessies is een volgende stap.

Geen echte vragen, antwoorden, wachtwoorden of private bronnen in public GitHub. Geen bestaande Kahoot-interface kopiëren.

### Lokale preview
Voor uitsluitend lokaal gebruik op de ontwikkellaptop:
```sh
npm run build:demo
npm run dev
```
Open de localhost-link die het terminalproces geeft. Voor de echte quiz: plaats de private JSON op `private-content/quiz.json` en voer `npm run build` uit in plaats van de demo-build. Stop/start de preview niet tijdens een oefening: de Node-emulatie bewaart SQLite in geheugen. De lokale preview bindt alleen loopback, is geen LAN/serverproductie en emuleert WebSockets via snapshots. De Cloudflare Worker gebruikt echte duurzame SQLite-opslag en WebSocket Hibernation.

Zie docs/IMPLEMENTATION_STATUS.md voor geverifieerde tests en open releaseblokkades.
