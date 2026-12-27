"""Only analysis runs on small samples. No frames are retained in the report."""

from dataclasses import dataclass
import numpy as np
from scipy import ndimage
from models import select_model


@dataclass
class Scene:
    start: int
    end: int
    offset: np.ndarray
    inset: np.ndarray
    gain: np.ndarray
    lift: float
    model: str
    strength: float
    scores: dict


def luma(rgb):
    return np.einsum("...k,k->...", rgb, np.float32([.299, .587, .114]))


def is_cut(previous, current):
    # Compare colour, not only luminance. Two flat colours can have identical luma.
    diff = np.abs(current - previous)
    if diff.mean() < 24:
        return False
    a = ndimage.uniform_filter(previous, (5, 5, 1))
    b = ndimage.uniform_filter(current, (5, 5, 1))
    return np.mean(np.abs(a - b)) > 28 and np.mean(diff.max(axis=2) > 25) > .42


def shift(a, b):
    """Translation in thumbnail pixels. Ignore ambiguous peaks and fast pans."""
    h, w = a.shape
    if min(h, w) < 12:
        return np.zeros(2)
    window = np.outer(np.hanning(h), np.hanning(w))
    left = np.fft.rfft2(window * (a - a.mean()))
    right = np.fft.rfft2(window * (b - b.mean()))
    cross = right * left.conj()
    corr = np.fft.irfft2(cross / np.maximum(abs(cross), 1e-4), s=a.shape)
    peak = np.array(np.unravel_index(corr.argmax(), corr.shape))
    delta = (peak + np.array(a.shape)//2) % a.shape - np.array(a.shape)//2
    if corr.max() < .13 or np.any(abs(delta) > np.array(a.shape) * .075):
        return np.zeros(2)
    return delta.astype(float)


def correction(samples):
    # Only use near-neutral highlights, limit white balance to 3% per channel.
    highlights = samples[(samples.min(1) > 155) & (np.ptp(samples, axis=1) < 25)]
    balance = np.ones(3, dtype=np.float32)
    if len(highlights) > 20:
        grey = np.median(highlights, axis=0)
        balance = np.clip(grey.mean()/grey, .97, 1.03)
    low, high = np.percentile(luma(samples), [1, 99])
    stretch = min(1.055, 224/max(high-low, 1)) if 70 < high-low < 224 else 1
    lift = np.clip(123-(low+high)*.5, -4, 4) if high-low > 70 else 0
    return balance * stretch, float(lift + (1-stretch)*127.5)


def analyse(frames, options, fps):
    scenes = []
    previous = None
    samples, moves = [], []
    start = 0

    def close(end):
        pixels = np.concatenate(samples)
        gain, lift = correction(pixels) if options['color'] else (np.ones(3, np.float32), 0)
        path = np.cumsum(moves, axis=0)
        smooth = ndimage.gaussian_filter1d(path, max(1, fps*.09), axis=0, mode="nearest")
        offset = np.clip((path - smooth) / previous.shape[:2], -.015, .015)
        inset = np.max(np.abs(offset))
        if inset < .001:
            inset, offset = 0., np.zeros_like(offset)
        name, strength, scores = "", 0., {}
        if options['ai']:
            name, scores = select_model(best)
            # If thin lines reconstruct better conventionally, temper the neural residual.
            strength = float(np.clip(.64 + .86*(scores[name] - scores['Lanczos']), .12, .91))
        scenes.append(Scene(start, end, offset, float(inset), gain, lift, name, strength, scores))

    for i, sample in enumerate(frames):
        rgb = sample.astype(np.float32)
        if previous is not None and is_cut(previous, rgb):
            close(i)
            start, samples, moves = i, [], []
        y = luma(rgb)
        if i == start or y.std() > best.std():
            best = y
        if options['stabilize'] and i > start:
            moves.append(shift(luma(previous), y))
        else:
            moves.append(np.zeros(2))
        if len(samples) < 120:
            samples.append(rgb.reshape(-1, 3)[::max(1, y.size//256)])
        previous = rgb
    if previous is None:
        raise ValueError("empty")
    close(i+1)
    return scenes


def check_export(frames):
    count = clipped = total = black = borders = 0
    for rgb in frames:
        y = luma(rgb)
        count += 1
        clipped += np.count_nonzero((y <= 1) | (y >= 254))
        total += y.size
        if y.max() < 16:
            black += 1
        elif any(edge.max() < 16 for edge in (y[:, 0], y[:, -1], y[0], y[-1])):
            borders += 1
    if not count:
        raise ValueError("empty export")
    pct = round(100 * clipped/total, 2)
    warnings = []
    if black:
        warnings.append("Er zijn volledig donkere beelden. Controleer de overgangen.")
    if borders:
        warnings.append("Controleer de donkere randen bij deze uitsnede.")
    if pct > 4:
        warnings.append("Veel bijna witte of zwarte pixels. Controleer helderheid en contrast.")
    return dict(frames=count, clippedPercent=pct, blackFrames=black,
                darkEdges=borders, warnings=warnings)
