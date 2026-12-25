# Łańcuch i kaseta

Interactive 3D explanation of how bicycle chain elongation wears a cassette.
Polish by default, English as an option, made for phones.

**Live: https://slomin.github.io/lancuch-i-kaseta/**

## Use it

`npm run build` writes `dist/index.html`, one self contained file that needs no network.
Every push to `main` is tested, built and published to GitHub Pages.

```sh
npm install --cache .npm-cache
npm run dev      # also prints an address for a phone in the same Wi-Fi
npm run build    # writes dist/index.html
npm test         # JavaScript solver against the Python model and against theory
```

## How it is calculated

Drivetrain: Shimano CS-HG41-8 (11-13-15-18-21-24-28-32), 1/2 x 3/32 in chain,
42T ring, 13T and 15T pulleys as in the Altus RD-M310.

1. `sim/model.py`: quasi static equilibrium of the chain on a driven cog. Rigid links,
   joint play only across outer links, Winkler contact between the 7.75 mm roller and an
   ISO 606 tooth outline, dead loads for the tight and slack strand. No friction, no dynamics.
2. `sim/wear.py`: Archard wear `dh = K p ds` of the tooth, stepped together with chain elongation.
3. `sim/export.py`, `tools/summary.mjs`: bake wear tables, load peaks and skip results into `src/data`.
4. `src/physics.js`: the same equilibrium in the browser, about 0.1 ms per step. Wear is precomputed.
5. `blender/build_parts.py`: plates, crank and derailleur. Teeth, pins and bushings are
   generated in the app from the wear data.

Rebuild all data:

```sh
cd sim && uv sync && uv run python validate.py && uv run python export.py && uv run python reference.py && cd ..
node tools/summary.mjs
/Applications/Blender.app/Contents/MacOS/Blender -b -P blender/build_parts.py
npm run build && npm test
```

## Checks

| Check | Result |
| --- | --- |
| Tension ratio of neighbouring links against `sin(phi) / sin(phi + 2b)` | error below 0.001 |
| Roller climb against `e p / (2 sin(180/z))` | 3 to 7 % lower |
| Peak tooth load when assumed stiffnesses vary 4x | changes by less than 0.5 % |
| JavaScript against Python | load within 0.01 T0, climb within 0.03 mm |

## Known limits

* `K` is the only fitted number. It is set so that the 11T cog starts to skip between 0.5 and
  1 % elongation. Depths in mm and skip thresholds are therefore approximate.
* Shimano does not publish the Hyperglide tooth outline. ISO 606 (middle of the envelope, minimum
  tip diameter) is used instead, without shift ramps.
* Every cog is assumed to cover the same distance. Joint play is split evenly between pin and bushing.
* The chainring, pulleys and derailleur are illustrative, only the cassette is calculated.

## Also here

`prototype/` is a separate project, a one handed controller modelled from a sketch:
https://slomin.github.io/lancuch-i-kaseta/kontroler/
