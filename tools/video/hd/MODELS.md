# Lokale AI-modellen voor de Videostudio

Installeer eerst de Python-afhankelijkheden uit [de handleiding](../README.md). Voer vanuit de hoofdmap één keer de volgende opdracht uit met internetverbinding.

```sh
python3 tools/video/hd/models.py --install
```

Alleen de installatie haalt drie vooraf getrainde modellen en hun licentie bij GitHub op. De Videostudio opent tijdens de verwerking uitsluitend lokale modelbestanden. Het installatieprogramma en de verwerker controleren de SHA-256 van elk bestand vóór gebruik. De modellen staan standaard in `~/.cache/hellevoet4/fsrcnn/`. Met `H4_MODEL_DIR` kun je bij installatie en gebruik dezelfde andere map kiezen. Bij een afwijkende hash stopt het programma. Kies dan een nieuwe lege map en installeer opnieuw.

## Herkomst

De ongewijzigde modellen komen uit [Saafke/FSRCNN_Tensorflow](https://github.com/Saafke/FSRCNN_Tensorflow/tree/6a4812c4ef1c4f5947d79beafa32a05a6eb4a94d/models) onder [Apache 2.0](https://github.com/Saafke/FSRCNN_Tensorflow/blob/6a4812c4ef1c4f5947d79beafa32a05a6eb4a94d/LICENSE). Bewaar de meegeleverde licentie bij de modellen wanneer je deze voor een offline laptop kopieert.

| Modelbestand | SHA-256 |
| --- | --- |
| FSRCNN_x2.pb | `366b33f0084c7b3f2bf6724f0a2c77bca94fcec9d7b6d72389d330073b380d5c` |
| FSRCNN_x3.pb | `efd38655a815908c6c8954db6052f128e76a735f1de657894c477d0dc0b64481` |
| FSRCNN_x4.pb | `5c68d18db561aed8ead4ffedf1b897ea615baaf60ebf6c35f8e641f8fa4a21bf` |

De lokale NumPy-implementatie leest uitsluitend de vaste gewichten van acht lagen. De posities van de gewichten horen bij deze precieze bestanden. Bij een modelwijziging moeten zowel de posities als de hashes en tests worden herzien.

## Hoe de vergelijking werkt

De Videostudio verkleint een voorbeeld uit een scène tot een derde van de breedte en hoogte. Alle drie modellen reconstrueren hetzelfde verkleinde helderheidsbeeld. Lanczos brengt de resultaten op gelijke afmetingen en dient ook als referentie zonder AI. Een hogere PSNR in dB betekent een kleinere meetfout ten opzichte van het voorbeeld. De hoogste score van de drie netwerken bepaalt de AI-keuze. Deze proef schat hoe goed een methode bestaande details bewaart. De werkelijke details van een ontbrekend origineel in hoge resolutie blijven onbekend. Controleer het eindresultaat op het presentatiescherm.

[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/tree/a4abfb2979a7bbff3f69f58f58ae324608821e27) is voor deze CPU-versie buiten de modelvergelijking gehouden. De officiële Python-route vereist een afzonderlijke runtime en de aangeboden NCNN-Vulkan-versie richt zich op een GPU. Er is geen prestatietest met Real-ESRGAN uitgevoerd.

## Controle

```sh
OPENBLAS_NUM_THREADS=1 python3 tests/hd_models.py
```

De test gebruikt synthetische beelden, verifieert de vorm en de waarden van de uitvoer, vergelijkt overlappende tegels en controleert foutafhandeling zonder netwerktoegang.
