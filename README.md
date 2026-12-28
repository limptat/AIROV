# AIROV prototype

Clickable prototype of the AIROV remote operations platform, built with HTML and Tailwind CSS v4.
It is set up so the pages can be converted into Angular later.

## Open it

Double-click `index.html` (or `login.html`). Everything works offline from the folder.
You don't need a server, internet access or a build step.

## Pages

| Page | What it covers |
| --- | --- |
| `login.html` | Operator name and role: Pilot, Surveyor, Model owner or Viewer. There's no password: *Enter as …* opens the Pilot console (Pilot), Vision (Surveyor; Model owner on the Models tab) or the Fleet viewer (Viewer). |
| `pilot.html` | No session → session open, waiting for the encoder → live → player error. Shows the stream key (hidden by default, with Show and Copy), the session details and an End session confirmation. The session ID and the stream name hold the key, so they are hidden and shown with it; Copy always gives the whole value. |
| `viewer.html` | Globe of live ROV streams (drag, zoom, select), a panel to compare the selected vehicles, a stream list with search and Region, Depth and Task filters (vehicles that don't match dim on the globe), the watch player and face detection (on/off, register a face). **Map layers** (bottom left) draw context on the globe in six groups: seabed mosaics; wind, sea state, rain radar and tropical cyclones; AIS vessels, offshore platforms, ports and chokepoints, submarine cables and navigational warnings; air traffic and comms satellites; earthquakes and gas flares; and satellite imagery, day and night, a grid and vehicle names. Each seabed mosaic can be located on the globe or opened. Each vehicle card shows the wind, waves and current **on site** against launch and recovery limits. |
| `sync.html` | Data sync between sites: this device, version, uptime and overall progress; shared folders (Up to date, Syncing with speed, Paused) with Pause / Resume and Add folder; the other devices and how each is connected; connectivity (relay, discovery, listen addresses, and why a link is relayed); recent events with All / Devices / Folders / Problems tabs. Pause all stops every transfer. |
| `faces.html` | The people face detection looks for. Register a person from the camera (with a face guide; Capture, Retake) or an uploaded photo (drop or choose); each photo is checked for a face first. The registry lists everyone with search and Remove (asks first). |
| `vision.html` | Workflow editor: workflow list, node library (click or drag to add), a canvas (pan, zoom, move nodes, connect ports, delete, undo/redo), an editable workflow type (menu at the canvas's top left, with an *Enter new type* field for any other type), a minimap, and Run with Log, Results and Stream tabs. |

**Things to try**
- Switch between light and dark with the sun / moon buttons in the header (or at the top of the entry panel). The login page always opens in dark, also when you come from the ASH website in light mode. A switch made there holds in that tab and goes along when you sign in.
- Enter as a Pilot, then start a session. The encoder "connects" after 5 seconds.
- In Vision, set Confidence filter → Min confidence to `0.1`, then run again. Results go from 1 detection to 2.
- In the Fleet viewer, open **Layers** (bottom left), turn on AIS vessels and Earthquakes, then press **Locate** beside a seabed mosaic, or **View** to open it.
- In the Fleet viewer, turn on **Wind** and **Sea state**, then select *Clair ROV-1* (West of Shetland): its card's *On site* row is **Over limit** (4.1 m waves). *Johan Sverdrup ROV-2* is over too, and the stream list flags both.
- Turn on **Navigational warnings** and hover a warning triangle near Sabah to read the notice. Turn on **Comms satellites** and **Air traffic**, then drag the globe: satellites stay visible past its edge.
- On the Sync page, pause a folder, then resume it; or try **Add device** with a made-up ID to see the check. *Pause all* follows the folders: it reads *Resume all* once everything that was moving is paused, and is greyed out when there is nothing to pause.
- On a phone or tablet, pinch to zoom the Fleet globe and the Vision canvas.
- On the Faces page, upload a photo. A file named like a logo or icon (or any SVG) shows the "No face found" state.
- In Vision, drag from an output port to an input port. Ports only connect when they carry the same data type (the port colours show the type).

**Prototype-only behaviour** (remove or replace for production)
- The Pilot console has a dashed "Prototype state" bar for switching between session states.
- Video feeds and sonar images are drawn on a canvas. They stand in for the real player and real data.
- If you open a page directly, without entering from the login page, it uses a "Demo operator".
- Mock data (streams, workflows, models, faces, sync) is in `assets/js/data.js`; the Fleet viewer's map overlays and seabed mosaics are in `assets/js/map-data.js` (approximate places and routes).
- Sync moves along by itself: transfers progress every second (6× real time), folders finish, and an offline device comes back after about 25 seconds.
- The Faces page fakes the face check: SVG files, and files named like a logo, icon or screenshot, "have no face"; everything else, and every camera capture, passes. People you register (as small 192 px thumbnails) and built-in ones you remove are kept on this device in `localStorage` (`airov.faces`, `airov.faces.removed`), so the Fleet viewer counts them too.
- Map layer choices and the mosaic opacity are remembered on this device (`localStorage`, `airov.layers`).
- Wind, sea state, currents and rain come from smooth made-up fields in `map-data.js` (`MAP.wind`, `MAP.waves`, `MAP.current`, `MAP.rain`), shaped loosely like December weather, so the layers and each vehicle's *On site* conditions agree. Launch and recovery limits (`LIMITS` in `viewer.js`: waves 2.5 m, wind 30 kn, current 2 kn) stand in for each vessel's own.
- Satellites orbit 12× faster than real time so they visibly move, and the GEO belt is drawn at 1.5 Earth radii (it is really about 6.6). Air traffic and AIS vessels also move faster than real.
- A seabed mosaic opens as three simulated side-scan swaths with flagged targets (T1, T2 …).

**Assumption to confirm:** the *Pilot console* link only shows for pilots. *Fleet*, *Vision*, *Sync* and *Faces* show for every role.

## Folder structure

```
airov-prototype/
├─ index.html            → redirects to login.html
├─ login.html  pilot.html  viewer.html  vision.html  sync.html  faces.html
├─ src/styles.css        ← the single source of styles (design tokens + shared components)
├─ assets/
│  ├─ css/airov.css      ← compiled from src/styles.css (don't edit by hand)
│  ├─ fonts/             Archivo (UI), JetBrains Mono (IDs, telemetry)
│  ├─ img/               airov-logo.svg (light), airov-logo-reversed.svg (dark), airov-symbol.svg (A mark, light), airov-symbol-reversed.svg (A mark, dark), favicon.svg
│  ├─ js/
│  │  ├─ theme.js        colour mode (light / dark): loaded in <head>, remembers the choice and takes it along
│  │  ├─ app.js          session, header, toasts, copy, formatting
│  │  ├─ data.js         mock API data
│  │  ├─ map-data.js     Fleet viewer map overlays and seabed mosaics (mock)
│  │  ├─ feed.js         simulated video feed + sonar image
│  │  ├─ globe-gl.js     photo globe for the Fleet viewer (WebGL2)
│  │  └─ login.js  pilot.js  viewer.js  vision.js  sync.js  faces.js
│  └─ vendor/            d3, topojson-client, Natural Earth land data (for the globe)
│     └─ globe/          globe imagery, loaded only on the Fleet viewer (see below)
└─ package.json          Tailwind build scripts
```

## Changing styles

The pages use the compiled `assets/css/airov.css`. If you add or change Tailwind classes in the HTML or JS, rebuild it:

```bash
npm install
npm run dev     # rebuilds on every save
npm run build   # one-off, minified
```

## Design tokens (`src/styles.css`)

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `signature` | `#00338F` | `#00338F` | AIROV Signature Blue |
| `sea` | `#026BE3` | `#026BE3` | Primary buttons, *image* data |
| `electric` | `#00CCFF` | `#0079A8` | Focus, selection, signal |
| `aqua` | `#45D6C5` | `#00857A` | Live / healthy, *telemetry* data (light-mode live dots and globe markers use the brighter `#00A08E`) |
| `ice` | `#EAF2F5` | `#0B1E3F` | Text; hairlines and tints at low opacity (`border-ice/10`, `bg-ice/[0.06]`) |
| `abyss` | `#020A1C` | `#EAF2F5` | Page background |
| `trench` | `#051632` | `#FFFFFF` | Panels |
| `hull` | `#0A2049` | `#FFFFFF` | Raised controls, nodes |
| `warn` | `#F5B544` | `#875400` | Waiting states, *predictions* data |
| `alert` | `#FF7A85` | `#C8323F` | Errors, destructive actions |
| `mist` | `#8FA3BF` | `#5A6E8A` | *QC* data, neutral metadata |
| `shade` | `#000` | navy at 40% | Drop shadows (`shadow-shade/50`) |

The token names describe a role, so in light mode `ice` is the dark text colour and `abyss` is the light page.
Light-mode accents are deepened so text in them keeps at least 4.5:1 contrast on white, on Ice White and on their own pill tints.

## Light and dark mode

- `assets/js/theme.js` sets `data-color-mode="dark"` or `"light"` on `<html>` before the page paints. Dark is the default. The platform keeps a mode of its own, apart from the ASH website: every page has `data-own-mode` on `<html>`. The login page (and `index.html`, which leads to it) has `data-own-mode="dark"`: it always opens in dark, whatever mode the website is in, and a switch made there holds in that tab (`sessionStorage`). On the pages after it, the choice is saved on the device (`localStorage`: `airov.colorMode.platform`), and every link takes it along (`viewer.html#dark`), so it also stays where storage is blocked. A script that opens a page does the same with `AIROV.colorMode.carry(url)`.
- The tokens above are swapped under that attribute, so existing `bg-*`, `text-*` and `border-*` classes follow the mode on their own.
- `data-color-mode="dark"` on any element keeps it dark in light mode. Video players use this.
- For a one-off light-mode tweak, use the `light:` variant, e.g. `light:bg-sea/[0.07]`.
- Secondary text gets a little more opacity so even small text keeps at least 4.5:1 contrast (WCAG AA): `text-ice/35` … `text-ice/45` in both modes, and up to `text-ice/70` in light mode. The rules are near the end of `src/styles.css`.
- Canvas drawings can't read CSS tokens: the globe keeps its palettes in `viewer.js` (dark, light, and light over the satellite photo) and redraws when the mode changes (`AIROV.colorMode.subscribe`). Video feeds and sonar images stay as they are in both modes.
- The Fleet viewer globe is a photo of the Earth: at night (city lights) in dark mode, by day (Blue Marble, with clouds) in light mode. `globe-gl.js` paints it with WebGL on the same D3 projection the vehicle badges use. Until its images load, or where WebGL2 isn't available, the vector globe shows instead. Behind the globe, `.globe-backdrop` shows stars in dark mode (`assets/img/stars-*.png`) and a dot grid in light mode; both drift slightly as the globe turns. In light mode, soft, subtle clouds (`.globe-clouds`: low puffy clouds in `assets/img/clouds-near.png`, thin wispy high clouds in `clouds-far.png`, rendered from SVG fractal turbulence) also drift slowly left behind the globe in two layers; they are still when the system asks for reduced motion. Below `lg` the globe sticks under the header while the stream list scrolls beneath it. On a phone held on its side (the `sideways:` variant: 560 px wide or more, under 576 px tall) there is no room for both, so the list scrolls beside the globe.
- Selecting a vehicle, on the globe or in the stream list, opens its card in a panel docked on the right of the globe area, at every screen size. Cards stay open until closed (each card's X, or *Clear all* once two are open), so several can be compared. Up to 8 vehicles can be compared at once: selecting a 9th closes nothing and shows a message asking to close one first. Selecting a vehicle that is already open flashes its card. Hovering a card highlights its badge on the globe and its row in the list.
- The panel is 22rem wide, or 55% of the globe area when that is narrower (phones). The count (*3 vehicles selected*, or *8 vehicles selected (max)*) and *Clear all* (an icon button with a tooltip, like *Clear log* in Vision) sit at the top, the cards stack below, and the panel scrolls when they don't all fit. The globe slides left to stay centred beside it, and the zoom controls move with it; from `xl` the hint moves too, below `xl` it hides while the panel is open. The panel is a size container (`@container`): at 21rem and wider each card's stats sit in three columns, so values line up down the stack; narrower, they sit one per row.
- Active streams can be filtered by **Region** (the stream's `area` in `data.js`: Southeast Asia, East Asia, South Asia, Australia, Middle East & Africa, Europe, Americas), **Depth** (Shallow under 200 m, Mid-water 200–1,000 m, Deep over 1,000 m) and **Task** (the stream's `scene`: pipeline, riser or structure inspection, seabed survey). Tick any number of options in each menu; a stream shows if it matches one ticked option in every menu that has any. Each option shows how many streams it would leave. The live count, the list and the globe follow the filters and the search (vehicles that don't match dim on the globe). The eraser beside the chips clears the filters.

### Globe imagery

NASA Visible Earth (Earth at Night, Blue Marble, plus water, terrain and cloud maps), public domain, taken from the [three-globe](https://github.com/vasturiano/three-globe) example set (MIT). Each image is stored in `assets/vendor/globe/earth-*.js` as a data URL, because browsers won't let WebGL read plain image files when a page is opened from disk (`file://`). About 1.7 MB loads in dark mode and 2.4 MB in light mode.
- Logos swap with `logo-for-dark` (`airov-logo-reversed.svg`) and `logo-for-light` (`airov-logo.svg`).

## Map layers and seabed mosaics (Fleet viewer)

- **Layers** sits at the bottom left of the globe and opens the *Map layers* panel upwards. The button shows how many layers are on. Esc or the X closes the panel; it stays open while you drag the globe, so you can see each layer change.
- Layers come in six groups (18 layers):
  - **Survey**: Seabed mosaics.
  - **Sea & weather**: Wind (particles drift with the wind and leave short streaks: Ice under 15 kn, Electric 15–30 kn, Warn over 30 kn), Sea state (filled bands of wave height: 1.5–2.5 m, 2.5–4 m over the ROV launch limit, 4 m and more), Rain radar (light, moderate and heavy bands), Tropical cyclones (track, dashed 72 h forecast and a widening cone).
  - **Maritime**: AIS vessels (they drift along their shipping lanes), Offshore platforms, Ports & chokepoints (round = port, diamond = chokepoint), Submarine cables, Navigational warnings (Warn triangles; hover one to read its NAVAREA / NAVTEX notice).
  - **Air & space**: Air traffic (crew-change helicopters shuttle between heliports and fields, with a turning rotor; airliners are arrowheads pointing where they fly), Comms satellites (a LEO broadband shell just above the surface, and the GEO belt as a dashed ring with VSAT satellites as diamonds; both stay visible past the globe's edge, dimmer when behind it).
  - **Hazards**: Earthquakes (sized by magnitude; ones from the past day ripple), Gas flares & fires (glowing dots sized by fire power).
  - **Display**: Satellite imagery (the photo globe; off shows the plain vector map), Day and night (the night side shaded, the sun marked where it is overhead), Grid (every 10°), Vehicle names.
- Each row is a `switch` with what the layer shows, where its data comes from and how often it updates, and how many items it has. The whole row is clickable. Defaults: Seabed mosaics, Tropical cyclones, Offshore platforms and Satellite imagery on.
- Wind, Sea state and Rain radar show a key under their row while they're on, in the globe's colours for the current mode. Over the daytime photo those are bright, so the key shows them on a strip of sea colour.
- The panel's footer names the live data sources and has **Reset**, which goes back to the default layers.
- Layers draw on the globe canvas under the vehicle badges (satellites, air traffic and warnings on top of the other layers), in three palettes (in `viewer.js`): `GLOBE.dark`, `GLOBE.light` for the pale plain map, and `GLOBE.photo` for light mode with Satellite imagery on. The daytime photo has a deep blue sea, so `GLOBE.photo` uses bright inks, each on a thin navy casing that keeps it readable over cloud, ice and desert. Satellites past the globe's edge sit on the pale page, so they stay Sea Blue. `palette()` picks the set from what the last frame drew. Sea state and Rain radar are worked out once, the first time they're turned on (`d3.contours` on a 1° and a 0.5° grid).

## On site conditions (Fleet viewer)

- Each vehicle card has an **On site** row: wind (speed and the compass point it blows from), waves (significant wave height) and current, where the vehicle works.
- A pill compares them with launch and recovery limits (waves 2.5 m, wind 30 kn, current 2 kn): **Within limits** (aqua), **Near limit** (warn, 80% of any limit or more) or **Over limit** (alert). The value that sets the status takes the same colour; the pill's tooltip lists the limits.
- Vehicles near or over a limit are flagged in the stream list too, beside their name.
- The values come from the same fields as the Wind and Sea state layers, so the card and the globe agree.
- Under Seabed mosaics, each mosaic has **Locate** (turns and zooms the globe to it; its footprint pulses for a few seconds) and **View** (opens it), and one **Opacity** slider (`range`) sets how strongly every footprint shows. Hovering a mosaic, on the globe or in the list, highlights it; clicking it on the globe opens it.
- A footprint draws as its real rectangle, with its survey lines, once it's big enough to see; smaller than that, a marker turned to the survey heading stands in for it.
- The globe now zooms to 5× (it was 3×), so footprints can be seen; past that the imagery turns soft. Reset view eases the zoom back too.
- The mosaic dialog shows the mosaic with a scale bar and coordinates, and its survey lines, resolution, frequency, coverage, targets flagged, date, the vehicle that collected it and the source XTF file. **Locate** closes it and finds the footprint; **Analyse** opens Vision.

## Sync page

- The page heading says what Sync does and, beside it, how this site is linked: *Cloud-relayed* (warn pill; its tooltip says why) or direct. **Pause all**, beside *Add folder*, pauses every transfer and becomes *Resume all*. It follows the folders, also when they are paused or resumed one by one.
- Four key figures as flat, filled cards (`stat-strip`, `stat`), each with an icon for what it measures: this device (name and ID with Copy), version, uptime and overall sync (percent, what's left, and a `progress` bar that turns aqua at 100%).
- Shared folders: each row has its state (pill), path, a progress bar (Sea/Electric while syncing, aqua when up to date, warn when paused), size, how many devices share it and the current speed. Pause and Resume sit at the end of the row; a folder that is up to date has nothing to pause. **Add folder** asks for a name, a path and which devices to share with.
- Devices: status dot, name and site, short device ID, link (Relay, Direct · QUIC), speeds in and out, and a status pill. **Add device** checks the ID's format (8 groups of 7 letters and digits) and adds it as *Waiting* until the other site adds this one.
- Connectivity: Relay, Global discovery and Local discovery (On / Off pills), and the listen addresses (the count opens the list). When the link is relayed, a warn callout explains why and how to get a direct link.
- Recent events: newest first, each with a coloured dot (device, folder, system, problem), a plain sentence, how long ago and the event's name in the sync service's log (monospace), for whoever needs to look it up. Tabs: All, Devices, Folders, Problems.

## Faces page

- Two tabs pick the photo source. **Camera**: *Start camera* asks the browser for the camera, shows it mirrored with an oval face guide, and *Capture* takes a still (*Retake* starts again). If the camera can't open, the reason shows (blocked, none found, in use) with *Try again* and *Upload a photo instead*. **Upload photo**: a drop zone (drag a photo onto it, or choose one); *Replace* swaps it.
- Each photo is checked for a face before it can be registered: *Checking the photo for a face…*, then *Face found* (aqua) or *No face found in this photo* (warn). The first photo on each visit loads the face model first (*Loading the face model (first photo only)…*), as the real app does.
- Name is required; Role or note is optional. Register shows what's missing next to the field, or above the button for the photo.
- A person can be registered here or from the Fleet viewer (*Face detection* → *Register a face*): both add to the same list (`AIROV.addFace` in `data.js`).
- The registry lists everyone (photo or initials, role, date added, and how often they were seen this week), with search. Remove asks first.
- The Fleet viewer's Face detection panel links here (*Manage registered faces*), and so does Vision's Faces tab (*Manage faces*).

## Login page fits the window

- The login page is as tall as the window, and it only scrolls when the content really can't fit.
- The spacing in the entry panel (padding, gaps, role-card padding) shrinks smoothly as the window gets shorter, through one CSS variable, `--fit`. The comment above the entry panel in `login.html` gives the numbers.
- Side by side (from 1024 px wide): the full design from 928 px tall, still no scrolling down to 720 px. The page never gets shorter than 720 px, so in a shorter window the whole page scrolls, brand side and entry panel together, and nothing gets squashed.
- Stacked (narrower windows): the brand banner becomes a slim strip with the logo, and the headline shows only on windows at least 1280 px tall. The form fits without scrolling from about 840 px tall.

## Fleet status in the header

- Every app page's header shows how many vehicles are streaming now, after the nav: an aqua *27 live* pill, or *No active streams* (idle pill) when none are. It opens the Fleet viewer (on the Fleet viewer itself it is just a label).
- It shows from `lg` (1024 px) up, where the header has room.

## Visual hierarchy (15 Dec 2026)

The same hierarchy as Smart GeoRisk, so the eye goes first to what each page is for.

- **One blue button per view: its main action.** *Start session* on Pilot, *Run* in Vision, *Register person* on Faces, and the main action of each dialog. Buttons inside panels and cards are secondary: Fleet's *Watch stream* on each selected vehicle, Faces' *Start camera* and *Upload a photo instead*. A primary button you can't use yet turns neutral (`.btn-primary:disabled`), so the eye goes to what you can do; one that is busy (`aria-busy="true"`, the login's *Entering…*) keeps its colour. Vision's blue Save-name tick does the same when the name is empty.
- **Key figures as flat, filled cards** (`stat-strip` with `stat` cards): no border and no shadow, so they sit a level below the panels of work. By day they take the same fill as Pilot's *How streaming works* cards (chosen by the user on 16 Dec 2026): Sea Blue at 6% (`light:bg-sea/[0.06]`), with no outline, replacing the inset `#E3EBEE`; at night a 5% ice fill. The label sits above, with an icon for what the card measures at the top right (an 18px line icon in muted grey, thin stroke, no background; Sync: server, tag, clock, sync; Pilot: clock, activity, monitor, eye). The figure leads (large, semibold, in the logo colours: Electric Cyan at night, Signature Blue by day), a note can sit under it. A figure that blocks the work fills its card in its tone (`data-tone="alert"`); one that needs attention colours only the figure (`data-tone="warn"`). Sync's four figures use them, and Pilot's stream stats a step smaller (`text-2xl`), so the player keeps the lead.
- **Callouts are filled, like a toast** (`callout`, `callout-info`, `callout-warn`, `callout-alert`, `callout-ok`): no border, a soft fill in their tone and the icon (the first child) in a round badge. `callout-alert` is warm: a coral between alert and amber, on a peach fill by day. Sync's *Why relayed?* note and Faces' photo check use them.
- **Counts are one filled badge** (`count`) beside every label that has one: Vision's *Results* and *Log* tabs and node library groups, the *Shared folders*, *Devices* and *Registered people* titles, *Layers*, and Fleet's filter chips (two or more ticked: the menu's name and a count). On the selected tab or an active chip it turns Sea Blue by day, cyan-tinted at night.
- **Cards inside a panel are filled, not outlined:** Faces' registered people, Vision's models, faces and events, and Vision's log entries (in their status colour). Pilot's *How streaming works* steps are flat, filled cards too, a level below *Start session*.
- **The page lede** (`page-lede`, under `page-title`) is a step smaller (15 px) and quieter than panel titles: Sync, Faces and Pilot.

## App header on small screens

- The nav uses short labels at every width: *Pilot*, *Fleet*, *Vision*, *Sync*, *Faces*.
- Below 640 px the header shows the A symbol instead of the wordmark (`airov-symbol.svg` in light mode, `airov-symbol-reversed.svg` in dark, the same colours as the A in each wordmark), and the colour-mode switch becomes one button.
- Below 768 px the account button shows only the role icon. The full name is always in the account menu.
- Below 640 px the nav links are a little tighter (8 px side padding, 15 px text). Four links (every role but Pilot) fit from 390 px wide; with five, or on narrower phones, the nav scrolls sideways.

Shared component classes: `btn` (`btn-primary`, `btn-secondary`, `btn-ghost`, `btn-danger`, `btn-sm`, `btn-lg`, `btn-icon`),
`panel`, `field`, `field-label`, `value-box`, `pill` (`pill-live`, `pill-idle`, `pill-warn`, `pill-alert`), `live-dot`, `nav-link`, `tab`, `toggle` (`toggle-knob`, `toggle-on`/`toggle-off`), `dialog`,
`mode-switch` (`mode-switch-compact` shows one button on phones), `logo-for-dark`, `logo-for-light`, `tip-note` (the tooltip for text, see *Shared behaviour*),
`user-chip` (the account button in the header), `menu`, `menu-item`,
`switch` (compact on/off for lists of settings, such as Map layers), `group-label` (small uppercase label over a group of rows), `progress` (`data-tone="done"`, `"warn"`, `"alert"`), `range` (slider; set `--value` to fill it),
`stat-strip` (`stat`, `stat-value`, `stat-note`; `data-tone="alert"` or `"warn"`), `callout` (`callout-info`, `callout-warn`, `callout-alert`, `callout-ok`), `count`, `page-title`, `page-lede`.

## Browsers and devices

Checked in the three browser engines, Chromium (Chrome, Edge, Samsung Internet), WebKit (Safari, and every browser on iPhone) and Gecko (Firefox), from a 320 px phone to a 2560 px screen, upright and on its side. The oldest versions that work are the ones Tailwind CSS v4 supports: Chrome and Edge 111, Safari 16.4 (iPhone and iPad on iOS 16.4) and Firefox 128.

- **Touch screens** (`@media (pointer: coarse)`, at the end of `src/styles.css`): text fields are 16 px, so Safari doesn't zoom the page in when one is tapped, and small text links, switches and anything with the class `tap` take a finger-sized tap without looking any bigger.
- **Rows that don't fit** (`strip`): the header links scroll sideways on narrow screens. `initStrips` in `app.js` brings the current item into view and fades the edge that hides more.
- **Vision**: *Fit* always shows the whole workflow, down to a phone; the minimap hides when the window is too short for it. Below 1024 px there is no run panel, so a message says what a run found.
- **Pilot**: the *Prototype state* bar is fixed at the bottom left, so the page keeps room under its last row (`pb-24`) and *End session* stays clear of it on a phone.
- Each page's `format-detection` meta tag stops phones turning IDs and coordinates into phone links.
- **Zoom**: the Fleet globe and the Vision canvas zoom with a mouse wheel, a trackpad (by how far it scrolls, so it stays smooth) and a pinch on a touch screen.
- **Shortcuts** are written the way the computer shows them: *Ctrl+S*, or *⌘S* on a Mac (`AIROV.shortcut`).
- **If the browser takes the graphics context away** (a phone that was in the background), the plain vector globe stands in until the photo globe is back.

## Shared behaviour (`app.js`)

- **Lists that change every second** (Sync) are updated in place with `AIROV.morph`, never rebuilt: a press, the keyboard focus, a tooltip and selected text all survive an update, and progress bars move smoothly. Each item has a `data-key`.
- **Dialogs** open with `AIROV.openDialog`. In a dialog with fields, *Cancel* is a plain button (`type="button" data-dialog-close`), so Enter in a field presses the main button. In a question (*End this session?*), Esc always means no.
- **Tabs** (`role="tablist"`): ← → Home End move between them; Tab goes on to what the tab shows.
- **A field's message** goes as soon as you start to correct it.
- **Tooltips** have one look, and never the browser's own grey one (`title`). A button carries its words in `data-tip` (CSS only). Text carries them in `data-note`: what a value means, or a name that is cut short with … (with `data-note-cut`, so it shows only while the name is cut). `initNotes` places those: they wrap, stay inside the window, and a panel that scrolls can't cut them off.
- **Text people type** (names, notes, folders) is made safe with `AIROV.esc` before it goes into the page.

## Moving to Angular

1. Create the app (`ng new`). Add Tailwind v4 (`npm i tailwindcss @tailwindcss/postcss`), then copy `src/styles.css` into the app's `src/styles.css`.
   Point `@source` at your templates and update the font URLs.
2. Copy `assets/fonts`, `assets/img` and `assets/vendor/land-50m.js` (or load the JSON with `HttpClient`) into `public/`. For the globe, save the images in `assets/vendor/globe/` as normal JPEGs (decode the data URLs) and load them by URL.
3. Comments in the HTML mark the component boundaries: `<!-- ▼ app-header -->`, `<!-- ▼ app-stream-player -->` and so on. Each page JS file starts with its Angular mapping.

| Prototype | Angular |
| --- | --- |
| `login.html` + `login.js` | `LoginPage` with a Reactive Form, `SessionService` |
| `app.js` → `initShell` | `<app-header>` (with the fleet status pill, from `StreamsService.active$()`) + an auth guard |
| `app.js` → `initUserMenu` | `<app-user-menu>`: the account button opens a menu with the operator's name, role and Exit (CDK Menu: `cdkMenuTriggerFor`, `cdkMenu`, `cdkMenuItem`) |
| `theme.js` | `ThemeService` (a mode signal; an effect sets `data-color-mode` and saves the choice) + `<app-mode-switch>`; keep the first-paint part as a short script in `index.html` |
| `pilot.html` | `PilotConsolePage`, `<app-stream-player>`, `<app-session-panel>`, `PilotSessionService` |
| `viewer.html` | `FleetViewerPage`, `<app-fleet-globe>` (D3 badges over a WebGL photo globe from `globe-gl.js`), `<app-vehicle-compare>` (one `<app-vehicle-card>` per selected vehicle), `<app-stream-list>`, `<app-face-detection>`, `<app-watch-dialog>` |
| `viewer.html` → Map layers | `<app-map-layers [(layers)] [mosaics] (locate) (view) (reset)>`, `<app-layer-legend [layer]>`, `<app-mosaic-dialog [mosaic]>` (a tiled image viewer in production); overlay data from `MapOverlaysService`, `MetoceanService`, `NavWarningsService`, `AirTrafficService`, `SatellitesService`, `HazardsService`, `SurveyService` |
| `viewer.html` → On site | `<app-site-conditions [conditions] [limits]>` inside `<app-vehicle-card>`, from `MetoceanService` and the vessel's operating limits |
| `sync.html` + `sync.js` | `SyncPage`, `<app-sync-summary>`, `<app-sync-folders>`, `<app-sync-devices>`, `<app-sync-connectivity>`, `<app-sync-events>`, `SyncService` (the sync service's REST API or event stream) |
| `faces.html` + `faces.js` | `FacesPage`, `<app-face-capture>` (getUserMedia, drop zone), `<app-face-registry>`, `FacesService` |
| `vision.html` | `VisionEditorPage`, `<app-vision-sidebar>`, `<app-workflow-canvas>` (or a library such as Foblex Flow), `<app-run-panel>`, `WorkflowStore` |
| `feed.js` → `createFeed` | The real low-latency player (e.g. OvenPlayer for OME) |
| `data.js` | API services |
| `toast`, `copy` | `ToastService`, CDK `Clipboard` |
