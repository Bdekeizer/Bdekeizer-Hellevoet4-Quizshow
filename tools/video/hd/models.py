"""Offline FSRCNN sub-pixel inference for full-range 2D luminance, 0 to 255."""

import hashlib
import math
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from PIL import Image

_REVISION = "6a4812c4ef1c4f5947d79beafa32a05a6eb4a94d"
_HASHES = {
    "FSRCNN_x2": "366b33f0084c7b3f2bf6724f0a2c77bca94fcec9d7b6d72389d330073b380d5c",
    "FSRCNN_x3": "efd38655a815908c6c8954db6052f128e76a735f1de657894c477d0dc0b64481",
    "FSRCNN_x4": "5c68d18db561aed8ead4ffedf1b897ea615baaf60ebf6c35f8e641f8fa4a21bf",
}
_LICENSE_HASH = "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4"
_INSTALL = "python3 tools/video/hd/models.py --install"

# Byte offsets in these three exact GraphDefs, in layer order. Only read their
# constant f, b and alpha tensors. Never execute a serialized computation graph.
_OFFSETS = {
    2: ((30145, 27391, 17719, 12372, 7025, 1691, 24637, 23675),
        (23385, 23283, 17605, 12258, 6911, 1564, 23010, 22965),
        (1291, 1144, 976, 821, 666, 511, 179)),
    3: ((31265, 28524, 17719, 12385, 7025, 1678, 25757, 23675),
        (23385, 23283, 17605, 12258, 6911, 1577, 23023, 22952),
        (1291, 1131, 976, 821, 666, 511, 179)),
    4: ((32833, 30079, 17719, 12372, 7025, 1678, 27325, 23675),
        (23385, 23283, 17618, 12258, 6911, 1564, 23010, 22952),
        (1291, 1144, 976, 821, 666, 524, 179)),
}


def _folder():
    return Path(os.getenv("H4_MODEL_DIR") or Path.home() / ".cache/hellevoet4/fsrcnn")


def _verified(file, expected):
    data = file.read(65536)
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Controle van de modelbestanden mislukt (SHA-256).")
    return data


def install():
    """Only this explicitly invoked setup step can access the network."""
    from urllib.request import urlopen

    folder = _folder()
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    files = {"LICENSE": _LICENSE_HASH, **{f"models/{k}.pb": v for k, v in _HASHES.items()}}
    for source, expected in files.items():
        dest = folder / ("LICENSE-FSRCNN" if source == "LICENSE" else Path(source).name)
        if dest.exists():
            with dest.open("rb") as f:
                _verified(f, expected)
            continue
        url = f"https://raw.githubusercontent.com/Saafke/FSRCNN_Tensorflow/{_REVISION}/{source}"
        with urlopen(url, timeout=30) as f:
            data = _verified(f, expected)
        with dest.open("xb") as f:
            f.write(data)
    print("Drie lokale FSRCNN-modellen gecontroleerd.")


@lru_cache(maxsize=3)
def _layers(name, folder):
    if name not in _HASHES:
        raise ValueError("Onbekend AI-model.")
    path = folder / (name + ".pb")
    if not path.is_file():
        raise ValueError(f"AI-model ontbreekt. Voer eerst {_INSTALL} uit.")
    with path.open("rb") as f:
        data = _verified(f, _HASHES[name])

    def tensor(offset, *shape):
        return np.frombuffer(data, "<f4", math.prod(shape), offset).reshape(shape)

    scale = int(name[-1])
    filters, biases, slopes = _OFFSETS[scale]
    channels = (1, 56, 12, 12, 12, 12, 12, 56, scale * scale)
    layers = []
    for i, size in enumerate((5, 1, 3, 3, 3, 3, 1, 1)):
        width = channels[i + 1]
        kernel = tensor(filters[i], channels[i] * size * size, width)
        # Last bias is a scalar applied after DepthToSpace, equivalent before it.
        alpha = tensor(slopes[i], width) if i < 7 else None
        layers.append((size, kernel, tensor(biases[i], width if i < 7 else 1), alpha))
    return layers


def _predict(tile, scale, layers):
    h, w = tile.shape
    x = tile[:, :, None] / np.float32(255)
    for size, kernel, bias, alpha in layers:
        if size > 1:
            border = size // 2
            x = np.pad(x, ((border, border), (border, border), (0, 0)))
            patches = sliding_window_view(x, (size, size), axis=(0, 1))
            x = patches.transpose(0, 1, 3, 4, 2)
        x = x.reshape(h * w, -1) @ kernel
        x += bias
        if alpha is not None:
            negative = np.minimum(x, 0)
            np.maximum(x, 0, out=x)
            x += negative * alpha
        x = x.reshape(h, w, -1)
    subpixels = x.reshape(h, w, scale, scale).transpose(0, 2, 1, 3)
    return subpixels.reshape(h * scale, w * scale) * 255


def _luma(y):
    y = np.asarray(y, dtype=np.float32)
    if y.ndim != 2 or not y.size or not np.isfinite(y).all():
        raise ValueError("Ongeldig helderheidsbeeld.")
    return np.clip(y, 0, 255)


def upscale(y, name):
    """Apply one verified network at its native scale, with seamless tiles."""
    layers = _layers(name, _folder())
    scale = int(name[-1])
    y = _luma(y)
    h, w = y.shape
    dest = np.empty((h * scale, w * scale), dtype=np.float32)
    # The 5x5 filter and four 3x3 layers need six adjacent source pixels.
    edge, tile = 6, 256
    padded = np.pad(y, edge, mode="edge")
    trim = edge * scale
    for top in range(0, h, tile):
        for left in range(0, w, tile):
            patch = padded[top:top + tile + edge*2, left:left + tile + edge*2]
            sr = _predict(patch, scale, layers)
            dest[top*scale:(top+tile)*scale, left*scale:(left+tile)*scale] = sr[trim:-trim, trim:-trim]
    return np.clip(dest, 0, 255, out=dest)


def select_model(y):
    """Choose one neural model for a scene. Compare on identical thumbnail data."""
    y = _luma(y)
    h, w = y.shape
    small = Image.fromarray(y).resize((max(1, w // 3), max(1, h // 3)), Image.Resampling.BICUBIC)
    low = np.asarray(small)

    def psnr(prediction):
        restored = prediction.resize((w, h), Image.Resampling.LANCZOS)
        delta = y - np.clip(np.asarray(restored), 0, 255)
        mse = np.mean(delta ** 2, dtype=np.float64)
        return float(10 * math.log10(255 ** 2 / max(mse, 1e-10)))

    scores = {name: psnr(Image.fromarray(upscale(low, name))) for name in _HASHES}
    best = max(scores, key=scores.get)
    scores["Lanczos"] = psnr(small)
    return best, scores


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Lokale FSRCNN-modellen installeren")
    parser.add_argument("--install", action="store_true", required=True)
    parser.parse_args()
    try:
        install()
    except (OSError, ValueError) as error:
        raise SystemExit(f"Installatie van de lokale modellen mislukt. {error}") from None
