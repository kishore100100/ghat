# Ghat

## [▶ Play the game](https://kishore100100.github.io/ghat/)

Runs in the browser, nothing to install: **https://kishore100100.github.io/ghat/**

Drive a crystal blue Škoda Slavia, a silver Honda City or a cherry red Maruti Alto down the real road from Aruvankadu to Coonoor (about 6 km, on NH 181 in the Nilgiris). The rest of the road, from Ooty, is in the route data and comes later.

**From map data:** the road's line, bends, climbs and descents, the shape of the hills near and far, village names, side roads, the positions of landmarks (church, station, bus stand, police, post offices, hospitals, mosques, bus stops, petrol stations, railway bridge), and which areas are built up, wooded or open.
**Real building outlines:** the position, size, shape and direction of every building within about 230 m of the road, from Overture Maps (mostly Google Open Buildings, found by computer in satellite pictures, so a wall can be a few metres out, joined shops can come as one block, and some small buildings may be missing). Corners that fell on the tarmac are moved to its edge, buildings under a landmark's own model or a side road are left out, and the level ground beside the road is fitted to the buildings. The data has no heights: floors, roofs, colours and shop fronts are invented. The stretches done this way are listed in `REAL` in `src/sections.js`.
**Written by hand after looking at the real road:** what lines each stretch (shops, tiled houses, red-earth banks, striped wall, guard rails, open views). It is all in `src/sections.js`, with positions good to roughly 50–100 m.
**Invented:** the look of every building, the buildings further off across the valley, private shop names (the kind of shop follows the map where it lists one), parked vehicles, trees and plants. No photo, texture or sign is copied from Street View. There are no people or moving traffic yet. Milestones show the distance left on this route.

    npm install
    npm run assets   # downloads the free assets (first time only)
    npm run route    # optional: rebuilds the road from the latest map data
    node tools/build-side.mjs   # optional: rebuilds the side roads, after npm run route
    node tools/fetch-buildings.mjs   # optional: downloads the building outlines again (about 6 MB)
    node tools/build-buildings.mjs   # optional: rebuilds the real buildings, after npm run route or a change to REAL
    npm run dev      # then open http://localhost:5190
    npm test         # checks the car handling
    npm run build    # makes the web version in dist/, which works from any folder of a web site

Every drive starts at Aruvankadu. While developing, `?s=12330` in the address starts at that many metres along the road instead, and `?car=`, `?view=` and `?q=` pick the car, camera and graphics.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Go | W or Up | Right trigger |
| Brake, then reverse | S or Down | Left trigger |
| Steer | A / D or Left / Right | Left stick |
| Handbrake | Space | A |
| Next camera | C | Y |
| Pick a camera | 1 to 8 | |
| Horn | H | B |
| Reset car | R | View / Back |
| Sound on or off | M | |
| Pause, menu | Esc or P | Start |
| Move and choose in menus | Arrows and Enter | D-pad or stick, and A |

On a touch screen, use the on-screen buttons. Drag to look around. Cameras: chase, far chase, driver's seat, bonnet, front bumper, side, rear wheel, high. The game remembers your choice. "Ride along" drives for you.

Quality starts on Auto and drops if the picture gets choppy. You can also add `?q=low`, `medium` or `high` to the address.

## Where things are

- `tools/build-route.mjs`: turns map and height data into `public/assets/route/`
- `tools/fetch-buildings.mjs`, `tools/build-buildings.mjs`: real building outlines into `public/assets/route/buildings.json`
- `src/road.js`: the road and hills, read from those files
- `src/sections.js`: what lines the road, stretch by stretch
- `src/roadside.js`: rails, poles and wires, boards, parked vehicles (cars are lighter copies of the three playable ones), railway bridge, petrol stations
- `src/landmarks.js`: church, station, police station, bus stand, shelters and other known places
- `src/carshadow.js`: the car's own shadow, redrawn every frame
- `src/menu.js`, `src/ui.css`, `index.html`: main menu, settings, controls, pause and arrival
- `src/routemap.js`: the map, next place, next bend and rev counter
- `src/routemap.js`: route map and distance to the next place
- `src/views.js`: the camera views
- `src/landscape.js`: sky, clouds and the distant hills
- `src/village.js`: tea slopes, houses and shops
- `src/stream.js`: builds the scenery around the car and removes what is behind
- `src/world.js`: ground, tarmac, banks, walls, milestones
- `src/forest.js`: blue gums, broadleaf trees, scrub, bracken, grass, scanned plants
- `src/car.js`: car handling (engine, gears, tyres, wall contact) and the hands-free driver
- `src/cars.js`: each car's size, weight, engine and body lines
- `src/carart.js`: lamps, grilles, windows, panel gaps and creases, drawn in code
- `src/carmodel.js`: builds the car: body, paint, glass, wheels
- `src/cabin.js`: the inside of the car
- `src/controls.js`, `src/sound.js`: input and generated sound
- `src/post.js`: haze, contact shadows, glow, colour
- `src/main.js`: lighting values (`look`: a low winter-morning sun and light mist), quality settings (`QUALITY`), camera movement
- `tests/`: automatic handling checks

## Credits

Textures, plants and rocks are from [Poly Haven](https://polyhaven.com) (CC0). Everything else, including the car and all sound, is generated in code.

Roads, side roads, landmark positions and place names: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database Licence. Building outlines: © OpenStreetMap contributors, [Overture Maps Foundation](https://docs.overturemaps.org/attribution/), including Google Open Buildings, Open Database Licence. These credits must stay visible in the game. Land cover: © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hill heights: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), which has its own source credits.

Menu layout ideas came from looking at the [OpenGame Game UI Database](https://opengame.io/gui); none of its pictures are used. Car shapes were drawn by eye from photos and published sizes; no photo or 3D model is copied.

Škoda and Slavia, Honda and City, Maruti Suzuki and Alto are trademarks of their owners. This is an unofficial project; get permission before releasing or selling it with the names or the cars' designs. The number plates end in 0000, which is not a normal issued number.
