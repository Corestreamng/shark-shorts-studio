"""Kokoro-82M (Apache-2.0) via kokoro-onnx: one model load, many sentences.

stdin: {"model", "voices", "voice", "speed", "lang", "items": [{"text", "out"}]}
stdout: {"items": [{"out", "duration"}], "voices": [...]}   (one JSON line)
"voice" may blend voices: "af_heart:0.7,af_bella:0.3".
"""
import json
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro


def style(k, spec):
    parts = [p.split(":") for p in spec.split(",") if p.strip()]
    if len(parts) == 1:
        return parts[0][0].strip()
    total = sum(float(w) for _, w in parts)
    return sum(k.get_voice_style(n.strip()) * (float(w) / total) for n, w in parts)


def main():
    req = json.load(sys.stdin)
    k = Kokoro(req["model"], req["voices"])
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
