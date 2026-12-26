# Implementatiestatus — 26 december 2026

## Gereed in code
- Worker + SQLite-backed Durable Object (config en implementatie), server-only quizdata, onafhankelijke kamers.
- Host login, signed cookie, deelnemer-cookie, QR, host/TV/speler, websocket updates, server timer, pauze, reveal, scores, CSV, room lock, individuele/teammodus.
- Lokale mediakiezer op TV-scherm voor aanloop en afloop, host video play/pause via BroadcastChannel. Video's worden niet naar GitHub of Cloudflare geüpload. Koppeling op bestandsnaam; daadwerkelijke lokale bestanden moeten worden geselecteerd op de quizlaptop. Intro als intro.mp4.
- Publieke repo bevat alleen broncode en synthetische tests; privé Google Docs-export is lokaal gevalideerd: 50 vragen, rondes 10/20/10/10.
- Werkt met Node 24, dependency-free frontend. Afwijking van originele React/Vite-plan: registry-installatie bleek niet beschikbaar. Daardoor geen afhankelijkheden, maar in v1 ook geen React en geen volledige TypeScript strict typecheck van de runtime-code. Initiële TS-kern blijft getest.
- Lokale preview bindt loopback; adapter is alleen een simulatie van de Cloudflare-runtime.

## Testbewijs
- 17 unit-/domeintests geslaagd, inclusief 30 deelnemers × 50 vragen en 1.500 unieke stemmen, deduplicatie, deadline, pauze, reveal, projectie, QR-matrix.
- Integration test op Worker router + Node SQLite emulator: 30 joins, host auth/CSRF/rolchecks, QR SVG, room lock, 30 gelijktijdige stemmen, score, reconnect snapshot en CSV. Geslaagd met de actuele privébank.
- Chromium lokale browserproef via Node adapter: hostlogin, sessie, QR gerenderd, mobiel join, antwoord, reveal, 100 punten, TV tussenstand; geen page errors, geen horizontale overflow bij 390px. Geslaagd.
- Niet uitgevoerd: Cloudflare-runtime E2E/echte 30-device netwerkbelasting, fysiek QR-scannen, fysieke AV-repetitie, echte media playback, iOS/Android apparaten, volledige 50-vragen contentfactcheck. Een tiebreakvraag is nog niet aangeleverd; gedeelde ranking werkt.

## Releaseblocker
Cloudflare-upload met private quizbank en host secret geweigerd door vertrouwens-/privacycontrole. Geen live deployment of openbare URL bevestigd. Er is bewust geen alternatieve uploadroute gebruikt. Eerst bevestigde, vertrouwde Cloudflare-bestemming nodig. Daarna test de echte runtime, beveiligde host-toegang, fysieke QR, WiFi en mediabestanden, zet pas dan live.

## Scope en privacy
Open-source code op de door opdrachtgever opgegeven publieke repo, private gegevens blijven buiten Git. Geen daadwerkelijke quizbank in frontend, commits of Actions. Gebruikte Google Docs-revisie en export zijn enkel lokaal/privé. Sessie na 24 uur niet meer toegankelijk; feitelijke verwijdering na de quiz moet nog worden geïmplementeerd voordat daadwerkelijke deelnemersdata langdurig in productie wordt bewaard. Geen paid resource aangemaakt.
