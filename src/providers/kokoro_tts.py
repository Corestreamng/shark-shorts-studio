"""Kokoro-82M (Apache-2.0) via kokoro-onnx: one model load, many sentences.

stdin: {"model", "voices", "voice", "speed", "lang", "items": [{"text", "out"}]}
stdout: {"items": [{"out", "duration"}], "voices": [...]}   (one JSON line)
"voice" may blend voices: "af_heart:0.7,af_bella:0.3".
"""
import ctypes
import glob
import json
import os
import sys
import tempfile

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro


def own_espeak():
    """Older Linux hosts (glibc below 2.29, as on RHEL 8) cannot load the espeak-ng that ships with kokoro-onnx.
    saas/setup-voice.sh puts the system's own build under the data folder; use it when it is there."""
    home = os.path.join(os.environ.get("SHARK_SHORTS_STUDIO_DATA", ""), "espeak", "usr")
    lib = os.path.join(home, "lib64", "libespeak-ng.so.1")
    data = next((d for d in (os.path.join(home, "share", "espeak-ng-data"), os.path.join(home, "lib64", "espeak-ng-data")) if os.path.isdir(d)), None)
    if not os.path.isfile(lib) or not data:
        return {}
    # Its own dependencies are not on the system's search path: load them first, in whatever order works.
    # Not espeak-ng itself: the voice package loads a private copy, which a global one would override.
    found = glob.glob(os.path.join(home, "lib64", "*.so*")) + glob.glob(os.path.join(home, "lib64", "pulseaudio", "*.so"))
    waiting = [f for f in found if not os.path.basename(f).startswith("libespeak-ng")]
    while waiting:
        failed = []
        for f in waiting:
            try:
                ctypes.CDLL(f, mode=ctypes.RTLD_GLOBAL)
            except OSError:
                failed.append(f)
        if len(failed) == len(waiting):
            break
        waiting = failed
    from kokoro_onnx.config import EspeakConfig

    # The voice package copies the library to the temp folder to load it, and shared hosts often forbid
    # running code from /tmp. Use a folder beside the library instead.
    tempfile.tempdir = os.path.join(os.path.dirname(home), "tmp")
    os.makedirs(tempfile.tempdir, exist_ok=True)

    return {"espeak_config": EspeakConfig(lib_path=lib, data_path=data)}


def load(req):
    """onnxruntime starts one thread per core of the whole machine. On shared hosting, where an account may
    use only a few of many cores, that is dozens of times slower, so keep it small (KOKORO_THREADS overrides)."""
    options = ort.SessionOptions()
    options.intra_op_num_threads = int(os.environ.get("KOKORO_THREADS") or min(2, os.cpu_count() or 1))
    session = ort.InferenceSession(req["model"], options, providers=[os.environ.get("ONNX_PROVIDER") or "CPUExecutionProvider"])
    return Kokoro.from_session(session, req["voices"], **own_espeak())


def style(k, spec):
    parts = [p.split(":") for p in spec.split(",") if p.strip()]
    if len(parts) == 1:
        return parts[0][0].strip()
    total = sum(float(w) for _, w in parts)
    return sum(k.get_voice_style(n.strip()) * (float(w) / total) for n, w in parts)


def main():
    req = json.load(sys.stdin)
    k = load(req)
    if req.get("list"):
        print(json.dumps({"items": [], "voices": sorted(k.get_voices())}))
        return
    voice = style(k, req.get("voice") or "af_heart")
    out = []
    for it in req["items"]:
        samples, sr = k.create(it["text"], voice=voice, speed=float(req.get("speed", 1.0)), lang=req.get("lang", "en-us"))
        if len(samples) == 0 or not np.isfinite(samples).any():
            samples, sr = k.create(it["text"], voice=voice, speed=float(req.get("speed", 1.0)), lang=req.get("lang", "en-us"), trim=False)
        samples = np.nan_to_num(samples, nan=0.0, posinf=0.0, neginf=0.0)
        if len(samples) == 0:
            samples = np.zeros(int(0.1 * sr), dtype=np.float32)
        sf.write(it["out"], samples, sr)
        out.append({"out": it["out"], "duration": len(samples) / sr})
    print(json.dumps({"items": out, "voices": []}))


if __name__ == "__main__":
    main()
