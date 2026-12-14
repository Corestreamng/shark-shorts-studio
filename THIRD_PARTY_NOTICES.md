# Third-party software in Shark Shorts Studio

The desktop installers bundle the programs below so the app works on its own. They run as separate programs with their
own copies, isolated from anything else installed on the computer. Each keeps its own licence. This file is also
copied into every installer (`engine/THIRD_PARTY_NOTICES.md`).

| Component | Licence | Where to get the source |
|---|---|---|
| Node.js | MIT | https://github.com/nodejs/node |
| Python (python-build-standalone / CPython) | PSF-2.0 (and the licences of its bundled libraries) | https://github.com/astral-sh/python-build-standalone · https://www.python.org |
| kokoro-onnx, onnxruntime, numpy, soundfile | MIT, MIT, BSD-3-Clause, BSD-3-Clause | https://github.com/thewh1teagle/kokoro-onnx · https://github.com/microsoft/onnxruntime |
| libsndfile (inside the soundfile wheel) | LGPL-2.1+ | https://github.com/libsndfile/libsndfile |
| **espeak-ng** (text-to-phoneme library used by the Kokoro voice) | **GPL-3.0** | https://github.com/espeak-ng/espeak-ng |
| **FFmpeg / ffprobe** | **GPL-3.0** (the bundled builds enable GPL components such as x264) | Source: https://ffmpeg.org/download.html · https://github.com/FFmpeg/FFmpeg. Linux/Windows builds: https://github.com/BtbN/FFmpeg-Builds (exact build scripts). macOS builds: https://ffmpeg.martin-riedl.de. The exact files used are mirrored, with checksums, at https://github.com/Corestreamng/shark-shorts-studio/releases/tag/build-deps |
| Kokoro-82M voice model (downloaded on first use) | Apache-2.0 | https://huggingface.co/hexgrad/Kokoro-82M |
| HyperFrames (renderer) | Apache-2.0 | https://github.com/heygen-com/hyperframes |
| GSAP (animation) | GreenSock "Standard No Charge" licence | https://gsap.com/standard-license |
| Flutter and Dart (the app window) | BSD-3-Clause | https://github.com/flutter/flutter |
| Fonts bundled for video: EB Garamond, Playfair Display, Inter, Montserrat, Poppins, Oswald, Archivo Black, Lato, Nunito, Open Sans, Roboto, IBM Plex Mono, JetBrains Mono, Space Mono, Source Code Pro | SIL Open Font License 1.1 (Roboto: Apache-2.0) | https://fonts.google.com |

## What the GPL components mean for you

FFmpeg and espeak-ng are separate programs and libraries under the GNU General Public License v3. You may use, study,
modify and redistribute them under that licence; the links above give the complete corresponding source. They are not
modified by this project. If you want a copy of the source on physical media, or anything else a GPL-3.0 licence entitles
you to, open an issue at https://github.com/Corestreamng/shark-shorts-studio/issues.

## Not bundled

Google Chrome is not bundled. The renderer uses one already on the computer, or downloads Chrome for Testing
into the app's data folder on request (Resources → Renderer browser) under Google's terms.
Videos you make are yours. Voices and music you add have their own licences: check them before monetizing.
