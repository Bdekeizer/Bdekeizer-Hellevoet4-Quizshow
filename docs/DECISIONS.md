# Beslislog
- 2026-12-26: na bevestiging van Cloudflare-account private deploy via Workers; fotoregen op QR-instap, lobby en TV, beschermd door roomcode. Video’s blijven lokaal om streamingrisico, publieke verspreiding en nieuwe kosten te vermijden.
- De drie overige clips zijn voorlopig op volgorde van bestandsnaam gekoppeld; controleer koppeling voor de avond, geen inhoudelijke antwoorden aangepast.

## Media v2
De keuze voor uitsluitend lokale video is vervangen door automatisch afspelen vanuit afgeschermde Workers KV. Het lokale pakket blijft een reserve. De online VAR wordt in 1080p op de tv en in 540p op telefoons aangeboden. De drie kijkvragen zijn bevestigd met de bronlinks en de beelden. De tv toont een VAR-afloop in een afzonderlijke fase vóór het tonen van de oplossing. Cliënten kunnen alleen het fragment van hun huidige fase ophalen. De quizmaster kan het scherm ook vanaf een ingelogde telefoon bedienen. De eerdere verwijzing naar BroadcastChannel geldt nog voor lokale statusfeedback.

## Speelbaarheid en betrouwbaarheid 0.3.0
Een presentatielaptop krijgt een eigen leesrecht voor één spel. Alleen de quizmaster kan een koppeling maken. Een nieuwe koppeling vervangt de vorige ongebruikte koppeling. De server bewaart alleen de hash en accepteert deze eenmalig. De browser verwijdert het fragment uit de adresbalk en krijgt een afgeschermde cookie. Uitloggen verwijdert de hostcookie in die browser. De gekoppelde tv blijft bruikbaar tot het spel verloopt.

WebSockets blijven de primaire verbinding. Bij uitval haalt de browser ongeveer elke twee seconden de status op en probeert hij de verbinding te herstellen. Lokaal bewaren we alleen de vorige spelcode per rol. Een stem krijgt pas een vinkje na ontvangst door de server. Het klassement en de stemverdeling worden eenmaal per update berekend. De uitslag van een VAR-vraag is pas na de aparte afloopfase vrij te geven.

## Speelbaarheid en vormgeving 0.4.0
Tekstvragen openen standaard direct bij Start en Volgende. De quizmaster kan dit uitschakelen. Video en VAR blijven handmatig zodat niemand al moet stemmen voordat het fragment gezien is. De server voert de faseovergang atomair uit. De speler ziet of stemmen mogelijk is en of de server de keuze heeft ontvangen. De lichte clubstijl geldt op alle schermen; persoonlijke fotos blijven achter de roomcode.

## Individuele deelname 0.4.1
Nieuwe sessies starten individueel, zonder teamkeuze in het dashboard. Het deelnemerformulier vraagt alleen om een naam. Bestaande sessies blijven behoudend compatibel.

## Donkere vormgeving 0.4.2
Op verzoek is de oorspronkelijke donkere stijl teruggezet. Stemstatus, automatische tekstvragen, grotere foto’s en individuele aanmelding blijven behouden.

## Studio 0.5.0

Schermduplicatie is de standaard. Eén bediening gebruikt uitsluitend de tv-gegevens. De server houdt het goede antwoord achter tot de onthulling en controleert afzonderlijk de rechten voor elke opdracht. De laatste geldige stem sluit de vraag binnen dezelfde opslagbewerking. De quizmaster behoudt de regie over onthullingen en pauzes.

Het actieve scherm meldt het video-einde met een unieke afspeelbeurt. Bij uitval van beide VAR-versies zoekt de lokale reserve altijd naar het oorspronkelijke bestand. Oefenen is een aparte ruimte zonder spelers. Het offline noodpakket bevat privégegevens en wordt alleen buiten het project gegenereerd. Het gebruikt een papieren scoreformulier.

### Presenteren op één scherm

Nieuwe Studio-spellen en testavonden bewaren de keuze voor het mobiele stemscherm bij het aanmaken van het spel. Bestaande spellen en de aparte regie behouden hun oorspronkelijke weergave. De vragen en films zijn voor het centrale scherm. Op de telefoon staan de letters en de volledige antwoordteksten. De server stuurt alleen de nodige vraaggegevens en weigert videoverzoeken van deze spelers. De spelcode blijft tekst om voorloopnullen te behouden. Alleen nieuw aangemaakte codes bestaan altijd uit tien cijfers.

## 0.6.0 Testavond via privékoppeling

Het delen van een test mag geen quizmasterwachtwoord vereisen. De organisator maakt een ondertekende uitnodiging van 30 dagen. De browser wisselt het fragment in voor een HttpOnly-cookie waarmee hij testkamers kan aanmaken. De tweede cookie is gebonden aan de spelcode en biedt uitsluitend bediening, de presentatieweergave en resultaten van die eigen test. De server bewaart alleen de vijf testvragen in die kamer. Reguliere spelers en testspelers hebben afzonderlijke snelkoppelingen in de browser.

De vijf fictieve deelnemers krijgen bij het openen een keuze zonder de goede optie te raadplegen. Bij terugspringen verwijdert de spelkern alleen teststemmen vanaf de bestemming. Elk bezoek aan een vraag heeft een eigen volgnummer voor de stem, knoppen en media. Dat voorkomt dubbeltellen door vertraagde berichten.

## Videostudio 0.7.0

Een vaste uitsnede bij de eerste twee kijkvragen zou brede scènes afsnijden. De actieve breedte wisselt tussen 451 en 726 pixels bij vraag 6 en tussen 444 en 830 pixels bij vraag 7. De speler past binnen een stilstaand kader de weergegeven breedte aan het videoframe aan. Bij vraag 8 is de rechterhelft actief. De weergave behoudt beide helften. De videobestanden, lokale controlesommen, afspeelduur en de overgang naar stemmen blijven gelijk.

De editor opent lokale bestanden met een object-URL. De browserexport ondersteunt korte fragmenten. De lokale FFmpeg-route leest dezelfde instellingen en valideert formaat, tijd en geluid voordat hij een nieuwe MP4 opslaat. Het koppelen van een nieuwe versie aan een quizvraag blijft een afzonderlijke beheerstap.

## Videostudio 0.8.0, proef

- De browserproef voor HD heeft een eigen opdracht. Zo blijft de reguliere HD-test bruikbaar zonder Playwright. De proef gebruikt alleen tijdelijke testkaarten en meet de positie en grootte van de markeringen per beeld. De gemiddelde kleur alleen kan een afgesneden rand missen.
- De website blijft bruikbaar als eenvoudige editor en als ontwerper van instellingen. Hetzelfde scherm kan apart op de laptop worden gestart. Een tijdelijke lokale server accepteert alleen de eigen oorsprong, met een privésleutel per start. Hij heeft geen verbinding met de quizbank. Elke opdracht heeft een eigen tijdelijke map. Na downloaden, afbreken of mislukken wordt de werkmap opgeruimd.
- Kies kleine lokale FSRCNN-modellen met een vaste integriteitscontrole, lichte correcties en een controle achteraf. Een proef met een verkleind voorbeeld schat de reconstructiefout per model. De quizmaster controleert de relevante details. We gebruiken geen generatief gezichtsherstel.
- Alleen een geautoriseerd scherm mag de vooraf geladen gegevens uit de spelkamer lezen en uitsluitend zodra de vraag aan de beurt is. De tijdelijke kopie blijft beperkt tot één bestand van maximaal 16 MiB, bruikbaar voor 60 seconden. Een gecontroleerde lokale reserve kan in de browser al laden. De VAR-afloop wacht altijd tot de juiste fase.
- De kijkproef gebruikt zes eerder geselecteerde neutrale uitsneden. De nieuwe montage wordt apart beoordeeld. Geen wijziging van de productieversie, het noodpakket of de vragenbank in deze fase.

## Video vóór de vraag in 0.9.0

De speler toont een eigen balk op verzoek. Zo verschijnt bij de start geen browserbediening en zorgt een muis die al op het scherm staat niet voor een overlay. De tijd en knoppen zijn beschikbaar met de muis, een aanraking of Tab. Een geblokkeerde start en een laadfout houden een herstelactie in beeld.

De presentatie gebruikt de volledige beschikbare ruimte vanaf het laden. Het echte einde van het fragment opent de stemming. Tijdens de aanloop stuurt de server ook bij VAR geen vraagtekst, wedstrijd of opties naar de zaal. De ingelogde privéregie blijft afzonderlijk. De bronbestanden en de bestaande selectie van actieve beeldranden blijven gelijk.

## Presenteren zonder wachtwoord in 0.9.1

De quizmasters gebruiken een aparte presentatielink. Een eerder gedeelde testlink blijft beperkt tot de korte route. De speler hoeft alleen de QR-code of de tien cijfers te kennen. De presentatie gebruikt dezelfde spelregels en zaalweergave als de volledige Studio. Een uitnodiging mag geen andere sessie beheren of de antwoorden vooraf opvragen.

De server controleert ondertekende rechten voor het starten en voor de eigen kamer afzonderlijk. De browser verwijdert de uitnodiging direct uit de adresbalk en bewaart alleen de spelcode als snelkoppeling. Een herstart in dezelfde browser behoudt de spelspecifieke cookie. De geldigheidsduur van de link staat los van de levensduur van een al gestarte avond.

## Antwoorden en snelheid in 0.10.0

Een getimede vraag blijft na de laatste stem open zodat iedereen tot het einde kan wisselen. De presentator kan eerder sluiten. De server vervangt de keuze alleen als de wijziging naar de actuele stem verwijst. Dat voorkomt dat een vertraagd bericht een latere keuze overschrijft. De laatst geaccepteerde wijziging bepaalt de tijd voor de bonus. Nogmaals dezelfde optie kiezen heeft geen effect.

Een goed antwoord is minimaal 500 punten waard. De resterende fractie van de stemtijd levert maximaal 500 extra punten op. Bij een vraag zonder timer of bij spelen op papier krijgt iedereen met een goed antwoord 1.000 punten. Afgeronde vragen van bestaande spellen behouden hun eerdere waardering. De correctie van de eerste VAR-vraag staat in de nieuwe privépublicatie en geldt voor nieuwe spellen.

## Antwoordtijd in 0.11.0

De gewone quizavond en de proef met vijf testspelers beginnen op 15 seconden. Via Meer kiest de presentator een voorkeur per spel en browser. De knop **Verleng tot 30 s** en de toets **T** gelden alleen voor de huidige vraag. Een druk op de spatiebalk tijdens het stemmen blijft zonder effect. Eerdere kamers mogen een opgeslagen voorkeur van 45 of 60 seconden behouden.

De server berekent zelf hoeveel tijd erbij mag en verzet het alarm. Voor het verlengen wordt de actuele snelheidsbonus vastgelegd als bovengrens voor de resterende tijd. Eerder gegeven antwoorden houden hun waarde en een latere keuze verdient nooit meer door de verlenging. Een tweede verzoek kan de eindtijd niet nogmaals opschuiven.
