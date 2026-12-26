"""Streaming local HD export. The Node runner supplies a validated plan via stdin."""

import json
import signal
import subprocess as sp
import sys
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

import numpy as np
from PIL import Image
from scipy import ndimage

from models import upscale
from motion import resample
from scenes import analyse, check_export, luma

FF = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-filter_threads", "2"]
LOCAL = ["-protocol_whitelist", "file", "-threads", "3"]
LANCZOS = Image.Resampling.LANCZOS


@contextmanager
def process(args, **kwargs):
    with sp.Popen(FF + args, stderr=sp.DEVNULL, **kwargs) as cmd:
        try:
            yield cmd
            if cmd.wait():
                raise RuntimeError("ffmpeg")
        finally:
            if cmd.poll() is None:
                cmd.kill()


def decode(args, width, height, filters):
    frame_bytes = width*height*3
    with process(args + ["-an", "-vf", filters, "-fps_mode", "passthrough",
                         "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], stdout=sp.PIPE) as cmd:
        while raw := cmd.stdout.read(frame_bytes):
            yield np.frombuffer(raw, np.uint8).reshape((height, width, 3))


def resize(y, size):
    return np.asarray(Image.fromarray(y).resize(size, LANCZOS))


def restore(y, scene, target):
    # Keep a high-resolution signal intact. On large input only predict a
    # bounded residual from a pyramid level, never replace native texture.
    h, w = y.shape
    scale = min(1., 480/max(h, w))
    low = y if scale == 1 else resize(y, (max(2, round(w*scale)), max(2, round(h*scale))))
    neural = upscale(low, scene.model)
    size = neural.shape[::-1]
    base = resize(low, size)
    delta = (neural - base) * scene.strength
    # For very small inputs, recover the next octave too. Constrain the
    # correction so the second pass does not amplify ringing from the first.
    if max(size) <= 512 and all(t >= 2*s for t,s in zip(target, size)):
        intermediate = base + np.clip(delta, -22, 22)
        fine = upscale(intermediate, "FSRCNN_x2")
        fine_size = fine.shape[::-1]
        high = np.clip(fine - resize(intermediate, fine_size), -10, 10)
        delta = resize(delta, fine_size) + high * .7
    # Bound neural changes near hard, high-contrast shapes such as fine frames.
    return np.clip(delta, -22, 22)


def enhance(frame, scene, i, size):
    image = Image.fromarray(frame)
    if scene.inset:
        h, w = frame.shape[:2]
        dy, dx = scene.offset[i-scene.start]
        pad = scene.inset + 1e-8
        area = (w*(pad+dx), h*(pad+dy), w*(1-pad+dx), h*(1-pad+dy))
        image = image.resize((w, h), LANCZOS, box=area)
    pix = np.asarray(image)*scene.gain + scene.lift
    if scene.model:
        y = luma(pix)
        delta = restore(y, scene, size)
        # Work at least at source resolution and up to four times the original scale.
        factor = min(4., max(1., 1440/max(image.size)))
        working = tuple(max(x, min(round(x*factor), t)) for x,t in zip(image.size, size))
        base = resize(np.uint8(np.clip(pix+.5, 0, 255)), working)
        if working != delta.shape[::-1]:
            delta = resize(delta, working)
        result = base.astype(np.float32) + delta[:, :, None]
        if working != image.size:
            detail = luma(result)
            boost = (detail - ndimage.gaussian_filter(detail, 2.1)) * .26
            result += np.clip(boost, -7, 7)[:, :, None]
        pix = result
    return np.uint8(np.clip(pix+.5, 0, 255))


def prepared(frames, size, workers):
    # Bounded queue, independent of clip length. Always emit in source order.
    pending = deque()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for rgb, scene, index in frames:
            pending.append(pool.submit(enhance, rgb, scene, index, size))
            if len(pending) >= workers + 1:
                yield pending.popleft().result()
        while pending:
            yield pending.popleft().result()


def encode(frames, plan, args, source, output):
    first = next(frames)
    h, w = first.shape[:2]
    width, height = plan['width'], plan['height']
    filters = (f"scale={width}:{height}:flags=lanczos+accurate_rnd:out_color_matrix=bt709,"
               "setsar=1,format=yuv420p")
    if plan['sharpen']:
        filters += ",unsharp=5:5:0.35:5:5:0"
    inputs = ["-n", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
              "-framerate", str(plan['fps']), "-i", "-"]
    audio = ["-an"]
    if plan["audio"]:
        inputs.extend(args)
        audio = ["-map", f"1:{source['audio']}", "-af", plan["audio"], "-c:a", "aac",
                 "-ac", "2", "-b:a", "160k"]
    # Limit peaks for playback over Wi-Fi while retaining 4K headroom.
    rate = 7600 if width*height <= 1920*1080 else 24000
    if plan['mobile']:
        rate = 1600
    codec = ["-map", "0:v:0", "-vf", filters, *audio, "-map_metadata", "-1", "-map_chapters", "-1",
             "-c:v", "libx264", "-threads", "4", "-preset", "medium", "-crf", "18",
             "-maxrate", f"{rate}k", "-bufsize", f"{rate}k",
             "-pix_fmt", "yuv420p", "-profile:v", "high", "-colorspace", "bt709",
             "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", output]
    with process(inputs + codec, stdin=sp.PIPE) as cmd:
        cmd.stdin.write(first.tobytes())
        for frame in frames:
            if frame.shape != first.shape:
                frame = resize(frame, (w, h))
            cmd.stdin.write(frame.tobytes())
        cmd.stdin.close()


def render(plan, source, path, output):
    args = LOCAL + ["-ss", str(plan["start"]), "-t", str(plan["length"]), "-i", path]
    video = args + ["-map", f"0:{source['video']}"]
    w, h = plan["inputWidth"], plan["inputHeight"]
    size = plan["width"], plan["height"]
    scale = min(1., 240/max(w, h))
    tw, th = max(2, round(w*scale)), max(2, round(h*scale))
    probe = plan["prepare"] + f",scale={tw}:{th}:flags=area"
    scenes = analyse(decode(video, tw, th, probe), plan['enhance'], plan['inputFps'])
    raw = decode(video, w, h, plan['prepare'])
    ratio = plan['fps']/plan['inputFps']
    frames = resample(raw, scenes, ratio)
    workers = 3 if w*h < 200000 else 1
    encode(prepared(frames, size, workers), plan, args, source, output)
    qc = check_export(decode(LOCAL + ["-i", output], tw, th, f"scale={tw}:{th}:flags=area"))
    if qc["frames"] != round(scenes[-1].end * ratio):
        raise ValueError("frames")
    return dict(version=1, width=size[0], height=size[1], fps=plan["fps"], scenes=len(scenes),
                models=sorted({s.model for s in scenes if s.model}), options=plan["enhance"],
                stabilizedScenes=sum(bool(s.inset) for s in scenes),
                samples=[dict(start=s.start, model=s.model, strength=round(s.strength, 3),
                              psnr={k:round(v, 3) for k,v in s.scores.items()}) for s in scenes[:100]],
                **qc)


if __name__ == "__main__":
    def stop(_signal, _frame):
        raise SystemExit(1)
    signal.signal(signal.SIGTERM, stop)
    try:
        print(json.dumps(render(**json.load(sys.stdin)), allow_nan=False))
    except (ValueError, RuntimeError, OSError, StopIteration) as error:
        if isinstance(error, ValueError) and str(error).startswith(("AI-model", "Controle van de modelbestanden")):
            sys.exit(3)
        sys.exit(1)
