# Videostudio op je laptop

Maak een MP4 van een lokaal, vertrouwd videobestand. Bewaar je bron, recept en uitvoer buiten de repository. Er gaat niets naar de quizserver. Gebruik de bestaande afgeschermde mediaprocedure voor het koppelen van een goedgekeurde export aan een vraag.

## Extra beeldherstel op de laptop

Voor korte, vertrouwde SDR-fragmenten kun je de volledige Videostudio op dezelfde laptop gebruiken. De quiz hoeft daarvoor niet te draaien. De modellen worden één keer geïnstalleerd. Tijdens het bewerken blijven alle beelden op je laptop.

### Eenmalig installeren op macOS of Linux

Gebruik Node.js 24, Python 3.11 of hoger en FFmpeg met ffprobe, H.264 en AAC. Voer in de hoofdmap van het project deze opdrachten uit.

```sh
python3 -m venv .venv-video
source .venv-video/bin/activate
python3 -m pip install -r tools/video/hd/requirements.txt
python3 tools/video/hd/models.py --install
```

[Herkomst en controle van de modellen](hd/MODELS.md) beschrijft ook hoe je de modelmap op een offline laptop gebruikt. Gebruik alleen bestanden die je vertrouwt en mag bewerken.

### Een film maken

1. Open in de projectmap de lokale versie en gebruik de privékoppeling uit de terminal op dezelfde laptop.

   ```sh
   source .venv-video/bin/activate
   npm run video:studio
   ```

2. Kies een video en controleer de tijd en uitsnede. Heb je al een recept uit de website, kies dan **Instellingen openen** bij dezelfde bron.
3. Vink **Extra beeldherstel** aan. Kies **Standaard** (720p), **Premium** (1080p) of **Ultra** (2160p). De verhoudingen blijven behouden. De opties zijn los uit te zetten. Het eerste voorbeeld laat de handmatige aanpassingen zien.
4. Klik op **Maak HD-video**. Bekijk daarna het rapport, klik op **Resultaat bekijken** en controleer met name de details van de vraag. Download de MP4 voordat je sluit of opnieuw gaat bewerken. Stop de lokale server met Ctrl+C.

De lokale server luistert uitsluitend op 127.0.0.1. Hij accepteert één opdracht tegelijk, werkt met MP4, MOV, MKV, WebM en AVI en hanteert maximaal 512 MiB per bestand en 30 minuten verwerkingstijd. De browser moet de bron zelf kunnen openen. De terminalroute hieronder kan ook andere lokale indelingen lezen. Kies korte fragmenten. De rekentijd en het geheugengebruik stijgen sterk bij grote bronnen.

### Controle en terminalexport

Ook de gehoste editor kan HD-instellingen maken. Hij stuurt geen beelden naar de quizserver. Gebruik de gedownloade instellingen met het lokale programma of de volgende opdracht.

```sh
npm run video -- "../video/bron.mp4" "../video/nieuw.mp4" --recipe "../video/instellingen.json"
```

Met `--profile standard`, `--profile premium` of `--profile ultra` kies je alleen de beeldhoogte. Met `--enhance` zet je alle extra opties aan. Een recept van versie 1 kan ook het volgende volledige object bevatten als veld `enhance`.

```json
{"ai":true,"deblock":true,"color":true,"stabilize":true,"fps60":true}
```

De verwerker detecteert scènegrenzen en vergelijkt drie AI-modellen op een voorbeeld uit elke scène met Lanczos als referentie. Hij vermindert compressieblokjes, begrenst kleurcorrectie en stabiliseert kleine cameratrillingen met maximaal 1,5 procent marge per kant. Bij sterk vergrote kleine bronnen volgt soms een tweede lichte detailcorrectie. Voor 60 fps (59,94 bij gangbare NTSC-bronnen) schat hij beweging tussen beelden. Bij herkende harde overgangen blijven de scènes gescheiden. Voor nauwkeurige sportanalyse kun je tussenbeelden en stabilisatie uitzetten. Bij snelle bewegingen kunnen kunstmatige tussenbeelden kleine vervormingen geven.

De terminal maakt naast de video een bestand met de extra extensie `.json`. Open het via **Rapport openen**. De controle decodeert alle videobeelden, meet op verkleinde beelden donkere randen, volledig donkere beelden en bijna zwarte of witte pixels, en controleert codec, afmetingen, framerate, duur en indien aanwezig geluid. Een echte zwarte scène kan ook een melding opleveren. De scores bij de eerste 100 scènes vergelijken reconstructies van verkleinde voorbeelden. De feitelijke scherpte van de oorspronkelijke situatie blijft onbekend. Beoordeel altijd zelf het eindresultaat.

Na de installatie controleert `npm run test:hd` de lokale modellen, montage en export op synthetische beelden. De bestaande snelle tests blijven zonder Python of modellen werken.

## Een video exporteren

Gebruik Node.js 24 en een recente FFmpeg-installatie inclusief `ffprobe`, `libx264` en AAC. Getest met FFmpeg 7.1. Voer de opdrachten uit vanaf de hoofdmap van de quiz. Vervang de voorbeeldpaden door die van je eigen bestanden.

1. Bekijk de bron en laat de randen meten.

   ```sh
   npm run video -- --inspect "../video/bron.mov" --detect
   ```

2. Exporteer met het JSON-recept uit de editor.

   ```sh
   npm run video -- "../video/bron.mov" "../video/fragment.mp4" --recipe "../video/recept.json"
   ```

3. Speel het resultaat volledig af. Let op de hoeken, kleine details, het slotbeeld en de timing van het geluid. Controleer het fragment op de laptop én op het presentatiescherm.

Je kunt ook rechtstreeks werken zonder recept. De volgende opdracht kiest seconden 2 tot 10, verwijdert stabiele zwarte randen en maakt een gedempte tv-versie.

```sh
npm run video -- "../video/bron.mov" "../video/tv.mp4" --start 2 --end 10 --crop auto --muted --profile tv
```

## Zwarte balken

Met `--detect` inspecteer je de gecodeerde videobeelden. Balken die de speler op de website toevoegt, kun je alleen in de weergave oplossen. Gebruik dezelfde `--start` en `--end` bij inspectie en export.

| Uitkomst | Betekenis voor de uitsnede |
| --- | --- |
| `stable` | `--crop auto` behoudt het hele gebied dat in de bruikbare beelden zichtbaar was. |
| `full` | Geen vaste balk om weg te halen. |
| `variable` | Minstens één rand verschuift meer dan twee pixels. Bekijk de verschillende scènes en kies handmatig. |
| `unknown` | Minder dan drie bruikbare beelden of minder dan 85 procent bruikbaar. |
| `sampled` | Bij meer dan ongeveer 2.000 beelden controleert de tool een steekproef. Kies zelf een uitsnede of selecteer een korter fragment. |

In de laatste drie gevallen stopt `--crop auto` de export. `bounds` is dan hooguit een aanwijzing. Controleer ook een stabiele uitsnede zelf, omdat donkere details op een rand kunnen lijken. Voor een handmatige uitsnede gebruik je bijvoorbeeld `--crop 0,0,640,360` om linksboven 640 bij 360 pixels te bewaren. Gebruik de afmetingen na rotatie uit `source`.

## Instellingen

Dit is een volledig recept met de standaardwaarden. Alleen `version` is verplicht. Opties op de opdrachtregel gaan voor op het recept.

```json
{
  "version": 1,
  "start": 0,
  "end": null,
  "crop": null,
  "brightness": 1,
  "contrast": 1,
  "saturation": 1,
  "speed": 1,
  "muted": false,
  "height": 0,
  "denoise": false,
  "sharpen": false
}
```

- `start` en `end` zijn tijden in de bron in seconden. Gebruik een decimale punt en kies minimaal 0,1 seconde. `null` als eindtijd betekent tot het einde.
- `crop` is `null` voor het hele beeld of bijvoorbeeld `{"x":0,"y":0,"width":640,"height":360}`. Gebruik gehele pixels en minimaal twee pixels per richting.
- `brightness`, `contrast` en `saturation` lopen van 0 tot 2. Bij 1 verandert er niets. Kleuren kunnen per scherm of decoder iets verschillen van het voorbeeld.
- `speed` loopt van 0.5 tot 2. Geluid loopt mee met de afspeelsnelheid. `muted` verwijdert het audiospoor.
- `denoise` onderdrukt lichte ruis. `sharpen` verscherpt na het schalen.
- `height` is 0 voor de hoogte na uitsnijden of 540, 720, 1080 of 2160. De uitvoer behoudt de verhoudingen met vierkante pixels en rondt af op even afmetingen. Vergroten herstelt geen ontbrekende details.
- `--profile` kiest de oorspronkelijke hoogte (`native`), 540p met beperkte bitrate (`mobile`), 1080p (`tv`) of 2160p (`4k`). Een expliciete `--height` bepaalt altijd de hoogte. Gebruik `npm run video -- --help` voor de opties.

## Uitvoer en controle

De tool verwerkt het eerste videospoor zonder albumhoes en indien aanwezig het eerste audiospoor. De uitvoer is MP4 met H.264, maximaal 120 beelden per seconde, AAC-stereo als je geluid bewaart en de afspeelinformatie vooraan voor snel starten. Ondertitels en hoofdstukken worden niet overgenomen. Gebruik standaard SDR-beelden. Voor HDR is geen aparte kleurconversie ingebouwd.

De uitvoermap moet al bestaan en harde koppelingen ondersteunen. Pas na controle van codecs, afmetingen en duur wordt de nieuwe bestandsnaam aangemaakt. Bestaande bestanden worden nooit overschreven. Kies bij een fout eerst een nieuwe naam op de lokale schijf en controleer schrijfrechten en vrije ruimte. Beschadigde, beveiligde of niet ondersteunde bestanden kunnen mislukken.

Voer `npm run test:video` uit voor een volledige proef met tijdelijke, synthetische video's. De losse tests voor de receptregels draaien ook mee met `npm test`.
