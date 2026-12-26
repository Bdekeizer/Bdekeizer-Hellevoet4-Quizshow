# Videostudio op je laptop

Maak een MP4 van een lokaal, vertrouwd videobestand. Bewaar je bron, recept en uitvoer buiten de repository. Er gaat niets naar de quizserver. Gebruik de bestaande afgeschermde mediaprocedure voor het koppelen van een goedgekeurde export aan een vraag.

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
