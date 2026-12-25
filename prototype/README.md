# Controller prototype

A one handed controller built as CAD solids from a hand drawn sketch, with an interactive 3D page.

**Live: https://slomin.github.io/lancuch-i-kaseta/kontroler/**

```sh
npm install --cache ../.npm-cache
npm run build && npm run preview     # http://<this computer>:4173
```

* `cad/controller.py`: the parametric model (build123d). Every dimension from the sketch is in mm at 4.4 px/mm.
* `cad/fit.py`: collision check of all parts at rest and with every control moved.
* `cad/export.py --files`: writes the web model, `cad/out/controller.step` and printable STL files.
* `src/look.js`: metal, hologram, projector and glow. None of it changes the geometry.
* `src/main.js`: the viewer. The mechanism uses the same pivots and travel as `fit.py`.
* `tools/interact.mjs`: taps and drags every control on a phone sized page.

After changing the model:

```sh
cd cad && uv run python fit.py && uv run python export.py --files && cd .. && ./tools/font.sh && npm run build
```
