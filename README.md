# AIROV prototype

Clickable prototype of the AIROV remote operations platform, built with HTML and Tailwind CSS v4.
It is set up so the pages can be converted into Angular later.

## Open it

Double-click `index.html` (or `login.html`). Everything works offline from the folder.
You don't need a server, internet access or a build step.

## Pages

| Page | What it covers |
| --- | --- |
| `login.html` | Operator name, password (with Show / Hide), Remember me for 14 days, and role (Pilot or Viewer). Logging in opens the Pilot console or the Fleet viewer. |
| `pilot.html` | No session → session open, waiting for the encoder → live → player error. Shows the stream key (hidden by default, with Show and Copy), the session details and an End session confirmation. |
| `viewer.html` | Globe of live ROV streams (drag, zoom, select), a panel to compare the selected vehicles, a stream list with search and Region, Depth and Task filters (vehicles that don't match dim on the globe), the watch player and face detection (on/off, register a face). |
| `vision.html` | Workflow editor: workflow list, node library (click or drag to add), a canvas (pan, zoom, move nodes, connect ports, delete, undo/redo), an editable workflow type (menu at the canvas's top left, with an *Enter new type* field for any other type), a minimap, and Run with Log, Results and Stream tabs. |

**Things to try**
- Switch between light and dark with the sun / moon buttons in the header (or at the top of the entry panel). The choice is remembered and applies to every page and open tab.
- Log in as a Pilot, then start a session. The encoder "connects" after 5 seconds.
- In Vision, set Confidence filter → Min confidence to `0.1`, then run again. Results go from 1 detection to 2.
- In Vision, drag from an output port to an input port. Ports only connect when they carry the same data type (the port colours show the type).

**Prototype-only behaviour** (remove or replace for production)
- The Pilot console has a dashed "Prototype state" bar for switching between session states.
- Video feeds and sonar images are drawn on a canvas. They stand in for the real player and real data.
- If you open a page directly, without logging in, it uses a "Demo operator".
- The login page accepts any password. It isn't checked or stored anywhere.
- *Remember me for 14 days* keeps the operator's name and role (never the password) in `localStorage` with an expiry, so opening the platform (`index.html`) goes straight to the Pilot console or Fleet viewer until it expires; *Log out* forgets it. In production this would be a long-lived session token from the sign-in service. Saving the password itself is left to the browser's password manager (the field uses `autocomplete="current-password"`).
- Mock data (streams, workflows, models, faces) is in `assets/js/data.js`.

**Assumption to confirm:** the *Pilot console* link only shows for pilots. *Fleet viewer* and *Vision* show for both roles.

## Folder structure

```
airov-prototype/
├─ index.html            → redirects to login.html
├─ login.html  pilot.html  viewer.html  vision.html
├─ src/styles.css        ← the single source of styles (design tokens + shared components)
├─ assets/
│  ├─ css/airov.css      ← compiled from src/styles.css (don't edit by hand)
│  ├─ fonts/             Archivo (UI), JetBrains Mono (IDs, telemetry)
│  ├─ img/               airov-logo.svg (light), airov-logo-reversed.svg (dark), airov-symbol.svg (A mark, light), airov-symbol-reversed.svg (A mark, dark), favicon.svg
│  ├─ js/
│  │  ├─ theme.js        colour mode (light / dark): loaded in <head>, remembers the choice
│  │  ├─ app.js          session, header, toasts, copy, formatting
│  │  ├─ data.js         mock API data
│  │  ├─ feed.js         simulated video feed + sonar image
│  │  ├─ globe-gl.js     photo globe for the Fleet viewer (WebGL2)
│  │  └─ login.js  pilot.js  viewer.js  vision.js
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

- `assets/js/theme.js` sets `data-color-mode="dark"` or `"light"` on `<html>` before the page paints. Dark is the default; the choice is saved in `localStorage` (`airov.colorMode`).
- The tokens above are swapped under that attribute, so existing `bg-*`, `text-*` and `border-*` classes follow the mode on their own.
- `data-color-mode="dark"` on any element keeps it dark in light mode. Video players use this.
- For a one-off light-mode tweak, use the `light:` variant, e.g. `light:bg-sea/[0.07]`.
- Secondary text gets a little more opacity so even small text keeps at least 4.5:1 contrast (WCAG AA): `text-ice/35` … `text-ice/45` in both modes, and up to `text-ice/70` in light mode. The rules are near the end of `src/styles.css`.
- Canvas drawings can't read CSS tokens: the globe keeps a light and a dark palette in `viewer.js` and redraws when the mode changes (`AIROV.colorMode.subscribe`). Video feeds and sonar images stay as they are in both modes.
- The Fleet viewer globe is a photo of the Earth: at night (city lights) in dark mode, by day (Blue Marble, with clouds) in light mode. `globe-gl.js` paints it with WebGL on the same D3 projection the vehicle badges use. Until its images load, or where WebGL2 isn't available, the vector globe shows instead. Behind the globe, `.globe-backdrop` shows stars in dark mode (`assets/img/stars-*.png`) and a dot grid in light mode; both drift slightly as the globe turns. In light mode, soft, subtle clouds (`.globe-clouds`: low puffy clouds in `assets/img/clouds-near.png`, thin wispy high clouds in `clouds-far.png`, rendered from SVG fractal turbulence) also drift slowly left behind the globe in two layers; they are still when the system asks for reduced motion. Below `lg` the globe sticks under the header while the stream list scrolls beneath it.
- Selecting a vehicle, on the globe or in the stream list, opens its card in a panel docked on the right of the globe area, at every screen size. Cards stay open until closed (each card's X, or *Clear all* once two are open), so several can be compared. Up to 8 vehicles can be compared at once: selecting a 9th closes nothing and shows a message asking to close one first. Selecting a vehicle that is already open flashes its card. Hovering a card highlights its badge on the globe and its row in the list.
- The panel is 22rem wide, or 55% of the globe area when that is narrower (phones). The count (*3 vehicles selected*, or *8 vehicles selected (max)*) and *Clear all* (an icon button with a tooltip, like *Clear log* in Vision) sit at the top, the cards stack below, and the panel scrolls when they don't all fit. The globe slides left to stay centred beside it, and the zoom controls move with it; from `xl` the hint moves too, below `xl` it hides while the panel is open. The panel is a size container (`@container`): at 21rem and wider each card's stats sit in three columns, so values line up down the stack; narrower, they sit one per row.
- Active streams can be filtered by **Region** (the stream's `area` in `data.js`: Southeast Asia, East Asia, South Asia, Australia, Middle East & Africa, Europe, Americas), **Depth** (Shallow under 200 m, Mid-water 200–1,000 m, Deep over 1,000 m) and **Task** (the stream's `scene`: pipeline, riser or structure inspection, seabed survey). Tick any number of options in each menu; a stream shows if it matches one ticked option in every menu that has any. Each option shows how many streams it would leave. The live count, the list and the globe follow the filters and the search (vehicles that don't match dim on the globe). The eraser beside the chips clears the filters.

### Globe imagery

NASA Visible Earth (Earth at Night, Blue Marble, plus water, terrain and cloud maps), public domain, taken from the [three-globe](https://github.com/vasturiano/three-globe) example set (MIT). Each image is stored in `assets/vendor/globe/earth-*.js` as a data URL, because browsers won't let WebGL read plain image files when a page is opened from disk (`file://`). About 1.7 MB loads in dark mode and 2.4 MB in light mode.
- Logos swap with `logo-for-dark` (`airov-logo-reversed.svg`) and `logo-for-light` (`airov-logo.svg`).

## App header on small screens

- The nav uses short labels at every width: *Pilot*, *Fleet*, *Vision*.
- Below 640 px the header shows the A symbol instead of the wordmark (`airov-symbol.svg` in light mode, `airov-symbol-reversed.svg` in dark, the same colours as the A in each wordmark), and the colour-mode switch becomes one button.
- Below 768 px the account button shows only the role icon. The full name is always in the account menu.
- Everything fits from 360 px wide; on narrower phones the nav scrolls sideways.

Shared component classes: `btn` (`btn-primary`, `btn-secondary`, `btn-ghost`, `btn-danger`, `btn-sm`, `btn-lg`, `btn-icon`),
`panel`, `field`, `field-label`, `value-box`, `pill` (`pill-live`, `pill-idle`, `pill-warn`, `pill-alert`), `live-dot`, `nav-link`, `tab`, `toggle` (`toggle-knob`, `toggle-on`/`toggle-off`), `dialog`,
`mode-switch` (`mode-switch-compact` shows one button on phones), `logo-for-dark`, `logo-for-light`,
`user-chip` (the account button in the header), `menu`, `menu-item`.

## Moving to Angular

1. Create the app (`ng new`). Add Tailwind v4 (`npm i tailwindcss @tailwindcss/postcss`), then copy `src/styles.css` into the app's `src/styles.css`.
   Point `@source` at your templates and update the font URLs.
2. Copy `assets/fonts`, `assets/img` and `assets/vendor/land-50m.js` (or load the JSON with `HttpClient`) into `public/`. For the globe, save the images in `assets/vendor/globe/` as normal JPEGs (decode the data URLs) and load them by URL.
3. Comments in the HTML mark the component boundaries: `<!-- ▼ app-header -->`, `<!-- ▼ app-stream-player -->` and so on. Each page JS file starts with its Angular mapping.

| Prototype | Angular |
| --- | --- |
| `login.html` + `login.js` | `LoginPage` with a Reactive Form, `SessionService` |
| `app.js` → `initShell` | `<app-header>` + an auth guard |
| `app.js` → `initUserMenu` | `<app-user-menu>`: the account button opens a menu with the operator's name, role and Exit (CDK Menu: `cdkMenuTriggerFor`, `cdkMenu`, `cdkMenuItem`) |
| `theme.js` | `ThemeService` (a mode signal; an effect sets `data-color-mode` and saves the choice) + `<app-mode-switch>`; keep the first-paint part as a short script in `index.html` |
| `pilot.html` | `PilotConsolePage`, `<app-stream-player>`, `<app-session-panel>`, `PilotSessionService` |
| `viewer.html` | `FleetViewerPage`, `<app-fleet-globe>` (D3 badges over a WebGL photo globe from `globe-gl.js`), `<app-vehicle-compare>` (one `<app-vehicle-card>` per selected vehicle), `<app-stream-list>`, `<app-face-detection>`, `<app-watch-dialog>` |
| `vision.html` | `VisionEditorPage`, `<app-vision-sidebar>`, `<app-workflow-canvas>` (or a library such as Foblex Flow), `<app-run-panel>`, `WorkflowStore` |
| `feed.js` → `createFeed` | The real low-latency player (e.g. OvenPlayer for OME) |
| `data.js` | API services |
| `toast`, `copy` | `ToastService`, CDK `Clipboard` |
