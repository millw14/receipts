# OG card fonts

The four static TrueType cuts the share-image cards are set in (`../fonts.ts` reads them
with `readFile`, so no font is fetched at request time). Satori reads static TTF/OTF only.

Downloaded from Google Fonts on 2026-12-04 with the project owner's approval (ERRATA
2026-12-04 05:31), through the same CSS2 requests `fonts.ts` used as its fallback.

| File | Family, cut | Copyright (from the font's name table) |
|---|---|---|
| `Doto-700.ttf` | Doto Bold (wght 700, ROND 0) | Copyright 2024-2024 The Doto Project Authors (https://github.com/oliverlalan/Doto) |
| `MartianMono-500.ttf` | Martian Mono Medium (wght 500) | Copyright 2020 The Martian Mono Project Authors (https://github.com/evilmartians/mono) |
| `Newsreader-Italic-400.ttf` | Newsreader Italic (wght 400) | Copyright 2020 The Newsreader Project Authors (http://github.com/productiontype/Newsreader) |
| `BigShouldersStencil-800.ttf` | Big Shoulders Stencil ExtraBold (wght 800) | Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders) |

All four are licensed under the SIL Open Font License, Version 1.1
(https://openfontlicense.org). Each file carries its copyright notice and licence URL in its
name table. The files are unmodified.

The full licence text for each family sits next to it, copied unmodified from that family's
folder in https://github.com/google/fonts (`ofl/<family>/OFL.txt`) on 2026-12-04:
`OFL-Doto.txt`, `OFL-MartianMono.txt`, `OFL-Newsreader.txt`, `OFL-BigShouldersStencil.txt`.
(The Martian Mono licence reads "Copyright 2021"; the font's name table reads 2020.)

SHA-256:

```
408ad3335bda8c6994ca2e8f106ad8df997b2a2317691ef943723f89c995e122  Doto-700.ttf
c4efbbc60eaa94caf3c8a7afb5051e290a42c01e075f97f7e1ee380c70487b96  MartianMono-500.ttf
a7a0a9114e29fbf6e83a339ed930d5d8ae69fe4217c34fdd95386d995929d6e8  Newsreader-Italic-400.ttf
a490b894195f405b30d701702317e53d42d3bb3e1d623ed77384796ea18247d4  BigShouldersStencil-800.ttf
```
