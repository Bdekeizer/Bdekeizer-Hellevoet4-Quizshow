"""Bidirectional optical flow on a bounded grid. Never blend across a cut."""

import numpy as np
from PIL import Image
from scipy import ndimage as nd

from scenes import luma


def _warp(x, pos):
    return nd.map_coordinates(x, pos, order=1, mode="nearest")


def _resize(y, w, h):
    return np.asarray(Image.fromarray(y).resize((w, h), Image.Resampling.BILINEAR))


def _flow(a, b):
    # Iterative Lucas-Kanade. Robust weighting reduces the effect of occlusions.
    height, width = a.shape
    field = None
    for divisor in [8, 4, 2, 1]:
        h, w = max(3, height//divisor), max(3, width//divisor)
        first, second = [nd.gaussian_filter(_resize(y, w, h), .65) for y in (a, b)]
        if field is None:
            field = np.zeros((2, h, w), np.float32)
        else:
            field = np.stack([_resize(z, w, h) * (t/s)
                              for z, t, s in zip(field, (h, w), field.shape[1:])])
        grid = np.indices((h, w), dtype=np.float32)
        u, v = np.gradient(first)
        for _ in range(4):
            diff = first - _warp(second, grid + field)
            weight = 1/np.sqrt(1 + (diff/23)**2)
            uu, vv, uv, ud, vd = [nd.uniform_filter(weight * z, 5)
                                  for z in (u*u, v*v, u*v, u*diff, v*diff)]
            uu += 4
            vv += 4
            step = np.stack([vv*ud-uv*vd, uu*vd-uv*ud]) / (uu*vv-uv*uv)
            field = nd.gaussian_filter(field + np.clip(step, -1.3, 1.3)*.84, (0, .68, .68))
    return field


def _inverse(f, r, t):
    grid = np.indices(f.shape[1:], dtype=np.float32)
    pos = grid - f*t
    for _ in range(2):
        moved = np.stack([_warp(z, pos) for z in f])
        pos = grid - moved*t
    back = np.stack([_warp(z, pos+moved) for z in r])
    confidence = 1/(1+np.sum((moved+back)**2, axis=0))
    return pos, confidence


def _sample(rgb, pos):
    # Work in original coordinates, even if motion was estimated on a thumbnail.
    h, w = rgb.shape[:2]
    grid = np.indices(pos.shape[1:], dtype=np.float32)
    coords = np.indices((h, w), dtype=np.float32)
    for i, size in enumerate((h, w)):
        coords[i] += _resize(pos[i]-grid[i], w, h) * (size/pos.shape[i+1])
    return np.stack([_warp(rgb[:, :, i], coords) for i in range(3)], axis=2)


def interpolate(left, right, fractions):
    if not fractions:
        return
    if np.array_equal(left, right):
        yield from (left for _ in fractions)
        return
    h, w = left.shape[:2]
    factor = min(1., 160/max(w, h))
    size = max(3, round(w*factor)), max(3, round(h*factor))
    a, b = [luma(np.asarray(Image.fromarray(x).resize(size))) for x in (left, right)]
    forward, reverse = _flow(a, b), _flow(b, a)
    for t in fractions:
        p, wc = _inverse(forward, reverse, t)
        q, wd = _inverse(reverse, forward, 1-t)
        ratio = (1-t)*wc/((1-t)*wc + t*wd + 1e-8)
        mix = _resize(nd.gaussian_filter(ratio, .7), w, h)[:, :, None]
        first, second = _sample(left, p), _sample(right, q)
        yield np.uint8(np.clip(first*mix + second*(1-mix) + .5, 0, 255))


def resample(frames, scenes, factor):
    """Sample source times on one output clock, without rounding each scene."""
    iterator = iter(frames)
    previous = next(iterator)
    scene_index = out = 0
    count = scenes[-1].end
    for i in range(count):
        following = next(iterator) if i+1 < count else None
        if i >= scenes[scene_index].end:
            scene_index += 1
        scene = scenes[scene_index]
        fractions = []
        while out < round(count*factor) and out/factor < i+1-1e-8:
            t = max(0., min(1., out/factor-i))
            if t < .001 or i+1 == scene.end:
                yield previous, scene, i
            else:
                fractions.append(t)
            out += 1
        for frame in interpolate(previous, following, fractions):
            yield frame, scene, i
        previous = following
    if next(iterator, None) is not None:
        raise ValueError("frame count")
