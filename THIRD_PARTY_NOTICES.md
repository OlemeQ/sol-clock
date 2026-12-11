# Third-party audio

- **Digital watch, beep #1** (sound 2254)
- Creator: **Joseph SARDIN**, BigSoundBank
- Source: https://bigsoundbank.com/digital-watch-beep-1-s2254.html
- License: **CC0 1.0 Universal** (https://creativecommons.org/publicdomain/zero/1.0/)
- Provider license statement: https://bigsoundbank.com/licenses.html
- Downloaded and verified: **2026-11-06** (Asia/Seoul)
- Download: source page WAV form → `/download.php` → `/modules/telecharger.php`, sound ID 2254, format WAV.
- Downloaded recording: mono, 48,000 Hz, 24-bit PCM WAV, 0.399020833 s; SHA-256 `a1070a73b75f638339f85fa997a2eddabf70442e17a38d982db016789ef628c6`.
- Included derivative: `src/assets/watch-beep.wav`, mono, 48,000 Hz, 16-bit PCM WAV. Original 0.148–0.208 s retained (60 ms); 1 ms fade-in, 3 ms fade-out; amplitude ×0.65. No resynthesis, pitch shift, EQ or compression. The main recorded beep is retained.
- One audio asset is shipped. The downloaded original is not duplicated in the project. Analysis evidence: `verification/watch-beep/`. The provider's web page is not copied into this repository; see the source URL above.

The sound page explicitly labels this recording CC0/public domain; the provider license page links CC0 1.0 Universal and permits modification and redistribution. No UI attribution is required.

# Third-party code in built files

- **Vite** modulepreload polyfill (about 600 bytes), which Vite adds to the start of the built JavaScript. It appears in built output only: `dist/assets/*.js` (not committed; included in release zips) and the earlier installed builds kept as evidence in `verification/auto-cycle/installed-before/assets/*.js`. No other third-party code is bundled; the app has no runtime dependencies.
- Source: https://github.com/vitejs/vite (version 8.3.5)
- License: MIT

```
MIT License

Copyright (c) 2019-present, VoidZero Inc. and Vite contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
