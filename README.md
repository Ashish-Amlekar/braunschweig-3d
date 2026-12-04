# Braunschweig in 3D

An interactive 3D model of Braunschweig, Germany, that runs in the browser: the old town inside the Oker
and the TU Braunschweig campus, with moving trams, traffic and people.

![Overview of the old town](docs/overview.jpg)

![The Schloss in snow](docs/schloss-snow.jpg)

## Features

- About 17,500 buildings shaped from state survey data, with the Oker, streets, parks and trees
- Hand-built detail for the Schloss, Rathaus, Burgplatz and the TU Altgebäude
- Moving cars, trams and pedestrians
- Day and night cycle with lit windows and street lamps
- Rain, snow and fog
- Clickable landmark labels with info cards, and an automatic guided tour
- Plain static website built with [Three.js](https://threejs.org): no build step, no server code, no API keys

## Run it

You need Python 3 (or any other static file server). From the project folder:

```sh
python -m http.server 8123 --bind 127.0.0.1 --directory web
```

Then open <http://localhost:8123>. The browser needs internet access to load Three.js from jsDelivr.

## Controls

- Drag to rotate, right-drag to pan, scroll to zoom (touch: one finger rotates, two fingers pan and zoom)
- Click a landmark name for its info card
- Guided tour: Back / Next or the arrow keys; Esc closes
- Weather buttons: Clear, Rain, Snow, Fog. Add `?weather=snow` (or `rain`, `fog`) to the address to open that way
- `?quality=low` or `?quality=high` overrides the automatic setting for phones and computers

## Publish it

The `web` folder is the whole website. Upload its contents to any static host (Netlify, Cloudflare Pages,
GitHub Pages through an Actions workflow). Keep the credit line in the page footer.

## Layout

| Path | Contents |
|---|---|
| `web/main.js` | Scene, ground, buildings, trees, camera |
| `web/landmarks.js` | Hand-built landmark detail |
| `web/facades.js` | Building surfaces: brick, timber frames, windows, shopfronts, roof tiles |
| `web/details.js` | Road markings, tree crowns, chimneys and rooftop units |
| `web/atmosphere.js` | Sky, sun, water, night lighting |
| `web/weather.js` | Rain, snow, fog, wet and snow-covered surfaces |
| `web/traffic.js` | Moving cars, trams and people |
| `web/guide.js` | Info card texts and guided tour |
| `web/data/` | Compressed city data, produced by the converter |
| `tools/convert.py` | Turns the raw downloads into `web/data` |

## Rebuild the data

This is only needed to change the data itself; the repository already includes the result. The raw downloads
are not in the repository. You need Python 3 with Pillow:

1. Unpack the LGLN LoD2 3D-Shape tiles (603 and 604 east; 5790 to 5792 north) under `data/extracted/`.
2. Save the result of the `tools/query.overpassql` query as `data/raw/osm/osm-braunschweig.json`.
3. Run `python tools/convert.py`.

## Data and credits

- 3D buildings: © LGLN 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified
  (clipped, simplified, recoloured)
- Map data: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the
  [Open Database License](https://opendatacommons.org/licenses/odbl/). This includes the data derived from it
  in `web/data/city.json.gz`.
- Rendering: [Three.js](https://threejs.org)

## Accuracy

Building shapes come from the state survey data. Colours, windows, landmark ornament, tree positions in parks,
ground height, street lamps, building materials, shopfronts, chimneys, weather and all traffic are invented
or approximated.
