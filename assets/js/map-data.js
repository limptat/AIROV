/* ──────────────────────────────────────────────────────────────────────────
   AIROV map overlays for the Fleet viewer (mock data, prototype)

   Angular: replace with services that call the real feeds
     MAP.cables, MAP.ports      → static reference data (e.g. a GeoJSON asset)
     MAP.platforms              → OffshoreAssetsService
     MAP.lanes (AIS vessels)    → AisService.vesselsInView$()   (positions move along the lanes here)
     MAP.quakes                 → HazardsService.earthquakes$() (e.g. USGS M4.5+, past 7 days)
     MAP.storms                 → HazardsService.storms$()      (tropical cyclone tracks and forecasts)
     MAP.flares                 → HazardsService.flares$()      (gas flares and fires, e.g. NASA VIIRS, past 24 h)
     MAP.wind / waves / current → MetoceanService               (e.g. NOAA GFS winds, WAVEWATCH III waves, ocean currents)
     MAP.rain                   → MetoceanService.radar$()      (precipitation, e.g. RainViewer, every 10 min)
     MAP.warnings               → NavWarningsService            (NAVAREA / NAVTEX navigational warnings)
     MAP.flights                → AirTrafficService             (ADS-B: offshore helicopters and airliners)
     MAP.satellites             → SatellitesService             (orbits from TLEs, e.g. CelesTrak; comms satellites only)
     MOSAICS                    → SurveyService.mosaics()       (side-scan sonar mosaics made from XTF files)

   Routes and places are approximate and only for the prototype.
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const { rng } = window.AIROV;

  /* Submarine cables: approximate routes as [lon, lat] waypoints */
  const cables = [
    { name: 'SEA-ME-WE 6', route: [[103.8, 1.2], [97, 5.5], [80, 6.5], [72.8, 18.9], [58, 23], [56.3, 26.4], [51, 14], [43.3, 12.6], [38, 21], [32.5, 29.9], [32.3, 31.3], [22, 34], [12, 37], [5.4, 43.2]] },
    { name: 'Asia-America Gateway', route: [[103.8, 1.2], [110, 6], [114.2, 22.2], [121, 18], [144.7, 13.4], [-158, 21.3], [-122.5, 37.7]] },
    { name: 'MAREA', route: [[-75.9, 36.8], [-40, 41], [-2.9, 43.3]] },
    { name: 'JUPITER', route: [[139.9, 34.9], [160, 38], [-160, 40], [-123.9, 45.9]] },
    { name: 'Indigo', route: [[103.8, 1.2], [106, -6], [115, -12], [115.8, -32], [125, -36], [140, -40], [151.2, -33.9]] },
    { name: 'SJC2', route: [[103.8, 1.2], [109, 10.5], [114.2, 22.2], [121.5, 25.1], [127, 33], [139.9, 34.9]] },
    { name: 'AAE-1', route: [[103.8, 1.2], [100.3, 6], [97, 7.5], [80, 7], [67, 24.8], [56.3, 26.4], [45, 12.8], [38, 21], [32.5, 29.9], [29.9, 31.2]] },
    { name: '2Africa (west)', route: [[-5.6, 36], [-17, 14.7], [-4, 4], [3.4, 6.4], [9, -1], [12.3, -6], [13.2, -8.8], [18.4, -33.9]] },
    { name: '2Africa (east)', route: [[18.4, -33.9], [31, -29.9], [40.6, -15], [39.7, -4], [45, 2], [51, 12], [43.3, 12.6], [38.6, 20]] },
    { name: 'EllaLink', route: [[-38.5, -3.7], [-25, 15], [-16, 28], [-9.1, 38.7]] },
    { name: 'Southern Cross NEXT', route: [[151.2, -33.9], [174.7, -36.8], [178.4, -18.1], [-172, -13.8], [-158, 21.3], [-118.2, 33.9]] },
    { name: 'Hibernia Express', route: [[-63.6, 44.6], [-40, 50], [-10, 52], [-3, 53.4]] },
    { name: 'North Sea Connect', route: [[5.3, 60.4], [3, 57.5], [1.7, 52.5], [3.5, 51.5]] },
  ];

  /* Ports and chokepoints */
  const ports = [
    { name: 'Singapore', lon: 103.84, lat: 1.26, kind: 'port' },
    { name: 'Port Klang', lon: 101.39, lat: 3.0, kind: 'port' },
    { name: 'Labuan', lon: 115.24, lat: 5.28, kind: 'port' },
    { name: 'Shanghai', lon: 121.8, lat: 31.2, kind: 'port' },
    { name: 'Busan', lon: 129.04, lat: 35.1, kind: 'port' },
    { name: 'Hong Kong', lon: 114.17, lat: 22.3, kind: 'port' },
    { name: 'Rotterdam', lon: 4.05, lat: 51.95, kind: 'port' },
    { name: 'Aberdeen', lon: -2.08, lat: 57.14, kind: 'port' },
    { name: 'Stavanger', lon: 5.73, lat: 58.97, kind: 'port' },
    { name: 'Houston', lon: -95.0, lat: 29.6, kind: 'port' },
    { name: 'Port Fourchon', lon: -90.2, lat: 29.1, kind: 'port' },
    { name: 'Macaé', lon: -41.78, lat: -22.38, kind: 'port' },
    { name: 'Dampier', lon: 116.7, lat: -20.66, kind: 'port' },
    { name: 'Darwin', lon: 130.84, lat: -12.46, kind: 'port' },
    { name: 'Jebel Ali', lon: 55.03, lat: 25.0, kind: 'port' },
    { name: 'Ras Laffan', lon: 51.55, lat: 25.92, kind: 'port' },
    { name: 'Lagos', lon: 3.38, lat: 6.42, kind: 'port' },
    { name: 'Luanda', lon: 13.23, lat: -8.79, kind: 'port' },
    { name: 'Strait of Malacca', lon: 100.5, lat: 3.4, kind: 'chokepoint' },
    { name: 'Strait of Hormuz', lon: 56.4, lat: 26.5, kind: 'chokepoint' },
    { name: 'Bab-el-Mandeb', lon: 43.4, lat: 12.6, kind: 'chokepoint' },
    { name: 'Suez Canal', lon: 32.35, lat: 30.5, kind: 'chokepoint' },
    { name: 'Strait of Gibraltar', lon: -5.6, lat: 35.95, kind: 'chokepoint' },
    { name: 'Panama Canal', lon: -79.7, lat: 9.1, kind: 'chokepoint' },
    { name: 'Lombok Strait', lon: 115.75, lat: -8.7, kind: 'chokepoint' },
    { name: 'Taiwan Strait', lon: 119.5, lat: 24.3, kind: 'chokepoint' },
    { name: 'Bosporus', lon: 29.05, lat: 41.1, kind: 'chokepoint' },
    { name: 'Cape of Good Hope', lon: 18.5, lat: -34.4, kind: 'chokepoint' },
  ];

  /* Offshore platforms: clusters in the main producing basins */
  const basins = [
    [3, 57, 2.2, 22], [-91, 27.4, 2.4, 24], [51.5, 26.5, 1.8, 18], [101.5, 8, 1.2, 10], [104.5, 5.2, 1.3, 10],
    [114.5, 6, 1, 8], [116, -20, 1.6, 8], [119.5, 38.8, 1, 6], [5.5, 4, 1.4, 10], [11.5, -7, 1.3, 8],
    [-41, -23.5, 1.6, 10], [50.5, 40.2, 0.9, 6], [-50.5, 46.6, 0.6, 3], [108, 8, 1, 5], [128.5, -11, 1, 4],
  ];
  const r1 = rng('platforms');
  const platforms = basins.flatMap(([lon, lat, spread, n]) => Array.from({ length: n }, () => ({
    lon: lon + (r1() - 0.5) * 2 * spread, lat: lat + (r1() - 0.5) * 1.4 * spread,
  })));

  /* Shipping lanes: AIS vessels are spread along these and drift slowly along them */
  const lanes = [
    [[-5.6, 36], [12, 37.5], [32.3, 31.3], [32.5, 29.9], [38, 21], [43.4, 12.6], [57, 13], [76, 7], [95, 6], [100.5, 3.4], [103.8, 1.2], [109, 8], [114.2, 22.2], [121.8, 31.2], [129, 35]],
    [[56.4, 26.5], [60, 22], [72.8, 18.9], [80, 6.5]],
    [[103.8, 1.2], [107, -6], [115.75, -8.7], [116.7, -20.6], [114, -32], [130, -38], [151.2, -33.9]],
    [[4.05, 51.95], [-5, 49.5], [-20, 45], [-50, 41], [-74, 40.5]],
    [[-79.7, 9.1], [-110, 18], [-150, 25], [170, 33], [140, 35]],
    [[-95, 29.6], [-85, 25], [-80, 24.5], [-70, 33], [-50, 40], [-10, 44], [-5.6, 36]],
    [[-5.6, 36], [-17, 14.7], [3.38, 6.2], [13.2, -8.8], [18.5, -34.4], [40, -25], [55, -5], [57, 13]],
    [[-41.8, -22.4], [-38.5, -3.7], [-30, 15], [-17, 28], [-5.6, 36]],
    [[121.8, 31.2], [140, 34.9], [180, 45], [-150, 48], [-123.9, 47]],
    [[103.8, 1.2], [110, 3], [115.2, 5.3], [119.5, 10], [121, 14.5]],
    [[4.05, 51.95], [3, 56], [5.7, 59]],
  ];
  const r2 = rng('ais');
  const vessels = Array.from({ length: 640 }, (_, i) => ({
    lane: i % lanes.length,
    t: r2(), // 0 … 1 along the lane
    off: [(r2() - 0.5) * 2.2, (r2() - 0.5) * 2.2], // spread either side of the lane, degrees
    speed: (0.4 + r2()) * 0.000006 * (r2() < 0.5 ? 1 : -1),
  }));

  /* Earthquakes, M4.5+ over the past 7 days (mock) */
  const r3 = rng('quakes');
  const quakeSeeds = [[142, 38], [141, 31], [125, 7], [127, -2], [120, -9], [100, -1], [96, 3], [158, 53], [-178, -18], [-174, -22], [167, -15], [-72, -33], [-77, -10], [-90, 13], [-155, 19], [27, 37], [70, 36], [86, 28], [-120, 36], [152, -6]];
  const quakes = quakeSeeds.flatMap(([lon, lat], i) => Array.from({ length: i % 3 === 0 ? 3 : 2 }, () => ({
    lon: lon + (r3() - 0.5) * 3, lat: lat + (r3() - 0.5) * 3,
    mag: +(4.5 + r3() ** 2 * 2.4).toFixed(1), hoursAgo: Math.round(r3() * 160),
  })));

  /* Tropical cyclones: past track and the forecast cone ([lon, lat] points) */
  const storms = [
    { name: 'Typhoon Pabuk', category: 'Category 2', track: [[140, 9], [137.5, 10.6], [135, 12], [132.6, 13.1], [130.4, 14.3]], forecast: [[130.4, 14.3], [128, 15.8], [125.6, 17.6], [123.4, 19.8]] },
    { name: 'Cyclone Mandous', category: 'Severe cyclonic storm', track: [[90.5, 8.2], [89.4, 9.4], [88.4, 10.8], [87.6, 12]], forecast: [[87.6, 12], [86.6, 13.6], [85.8, 15.2], [85.3, 17]] },
  ];

  /* Seabed mosaics: side-scan sonar mosaics made from survey lines (XTF files).
     A footprint is a rectangle lengthKm × widthKm around its centre, turned to `heading` degrees. */
  const MOSAICS = [
    { id: 'msc-kikeh-pl12', name: 'Kikeh PL-12 route', field: 'Kikeh', region: 'Sabah, Malaysia', lat: 5.86, lon: 114.66, heading: 140, lengthKm: 96, widthKm: 9, lines: 23, res: 0.25, freq: '400 kHz', area: 864, acquired: '10 Dec 2026', by: 'Kikeh ROV-2', file: 'KK_PL12_merged.xtf', size: '18.4 GB', targets: 7 },
    { id: 'msc-natuna-a', name: 'Natuna Block A site', field: 'Natuna Sea Block A', region: 'Riau Islands, Indonesia', lat: 4.62, lon: 108.92, heading: 15, lengthKm: 48, widthKm: 30, lines: 41, res: 0.5, freq: '230 kHz', area: 1440, acquired: '8 Dec 2026', by: 'Natuna ROV-3', file: 'NAT_A_site_v2.xtf', size: '26.1 GB', targets: 12 },
    { id: 'msc-donghae-1', name: 'Donghae-1 decommissioning', field: 'Donghae-1', region: 'East Sea, South Korea', lat: 35.06, lon: 129.76, heading: 140, lengthKm: 30, widthKm: 22, lines: 18, res: 0.1, freq: '900 kHz', area: 660, acquired: '5 Dec 2026', by: 'Donghae ROV-1', file: 'DH1_decom_hf.xtf', size: '9.7 GB', targets: 31 },
    { id: 'msc-buzios-r3', name: 'Búzios riser corridor', field: 'Búzios', region: 'Santos Basin, Brazil', lat: -24.4, lon: -41.9, heading: 35, lengthKm: 70, widthKm: 8, lines: 15, res: 0.5, freq: '120 kHz', area: 560, acquired: '29 Nov 2026', by: 'Búzios ROV-3', file: 'BZ_riser_corr.xtf', size: '12.2 GB', targets: 4 },
  ];

  /* ── Metocean (mock) ──────────────────────────────────────────────────────
     Smooth, made-up fields, so the Wind, Sea state and Rain layers and each vehicle's "On site" conditions agree.
     Shapes follow the real world loosely for December: trade winds and westerlies, the north-east monsoon over the
     South China Sea, a stormy North Atlantic, the Southern Ocean swell, and winds wrapping round each cyclone. */
  const D = Math.PI / 180;
  const gauss = (x, y, cx, cy, r) => Math.exp(-(((x - cx) * Math.cos(cy * D)) ** 2 + (y - cy) ** 2) / (r * r));
  // Shortest signed longitude difference, degrees
  const dLon = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
  const VORTICES = [
    { at: storms[0].track.at(-1), vmax: 33, rm: 1.3 }, // Typhoon Pabuk
    { at: storms[1].track.at(-1), vmax: 26, rm: 1.2 }, // Cyclone Mandous
  ];

  /** Surface wind at a place, m/s: { u: toward east, v: toward north } */
  function wind(lon, lat) {
    const p = lat * D, l = lon * D;
    let u = -5.5 * Math.cos(3 * p) + 2 * Math.sin(3 * l - 2 * p + 0.4);
    let v = 2.2 * Math.sin(2 * l + 1.3 * p) * Math.cos(p) + 1.5 * Math.sin(3 * p - 1.5 * l + 0.7);
    u += 6 * gauss(lon, lat, 0, -52, 12) + 4 * gauss(dLon(lon, 120), lat, 0, -52, 14) + 4 * gauss(dLon(lon, -110), lat, 0, -55, 14);
    // North-east monsoon (blows toward the south-west)
    const mon = gauss(lon, lat, 114, 13, 9);
    u -= 2.6 * mon; v -= 2.4 * mon;
    // North Atlantic winter storms
    const atl = gauss(lon, lat, -10, 59, 11);
    u += 10 * atl; v += 4.5 * atl;
    // Cyclones: winds turn anticlockwise round the eye in the northern hemisphere
    VORTICES.forEach(({ at: [cx, cy], vmax, rm }) => {
      const dx = dLon(lon, cx) * Math.cos(cy * D), dy = lat - cy;
      const r = Math.hypot(dx, dy);
      if (r > 14 || r < 1e-6) return;
      const speed = (r < rm ? vmax * (r / rm) : vmax * (rm / r) ** 0.62) * (1 - r / 14);
      const turn = cy >= 0 ? 1 : -1;
      u += (-dy / r) * speed * turn - (dx / r) * speed * 0.25; // a little inflow toward the eye
      v += (dx / r) * speed * turn - (dy / r) * speed * 0.25;
    });
    return { u, v };
  }

  /** Significant wave height, m: wind sea plus swell */
  function waves(lon, lat) {
    const { u, v } = wind(lon, lat);
    const sp = Math.hypot(u, v);
    const swell = 1.7 * gauss(0, lat, 0, -50, 12) + 0.8 * gauss(lon, lat, -25, 52, 16) + 0.5 * gauss(0, lat, 0, 45, 10);
    // No waves under the sea ice round Antarctica and in the high Arctic
    const open = Math.min(1, Math.max(0, (lat + 64) / 5)) * Math.min(1, Math.max(0, (78 - lat) / 5));
    return Math.min(9, 0.3 + 0.021 * sp * sp + swell) * open;
  }

  /** Surface current, knots: { speed, toward (degrees from north) } */
  function current(lon, lat) {
    const l = lon * D, p = lat * D;
    let speed = 0.2 + 0.75 * (0.5 + 0.5 * Math.sin(5.3 * l + 4.1 * p + 1.1)) ** 2;
    // Western boundary currents: Kuroshio, Gulf Stream, Agulhas, Brazil, Leeuwin
    speed += 2.1 * gauss(lon, lat, 135, 32, 4) + 2.4 * gauss(lon, lat, -76, 34, 4) + 1.8 * gauss(lon, lat, 30, -34, 4) + 0.8 * gauss(lon, lat, -42, -25, 5) + 0.6 * gauss(lon, lat, 113, -28, 5);
    const toward = ((Math.atan2(Math.sin(l * 3.7 + 0.5), Math.cos(p * 5.1 - l)) / D) + 360) % 360;
    return { speed, toward };
  }

  // Rain radar: showers grouped into cells (along the ITCZ, over the monsoon, round each cyclone, on Atlantic fronts)
  const r4 = rng('rain');
  const rainSeeds = [
    [114, 6, 7, 26], [108, 4, 5, 14], [100, 2, 5, 10], [126, 8, 6, 12], [150, -6, 10, 14], [95, -4, 7, 10],
    [-15, 56, 9, 22], [-35, 48, 8, 12], [5, 4, 8, 10], [-50, 5, 10, 10], [-150, 8, 18, 14], [-100, 10, 10, 8],
    [storms[0].track.at(-1)[0], storms[0].track.at(-1)[1], 3, 30], [storms[1].track.at(-1)[0], storms[1].track.at(-1)[1], 2.6, 24],
  ];
  const rain = rainSeeds.flatMap(([lon, lat, spread, n]) => Array.from({ length: n }, () => {
    const a = r4() * Math.PI * 2, d = Math.sqrt(r4()) * spread;
    return { lon: lon + Math.cos(a) * d / Math.cos(lat * D), lat: lat + Math.sin(a) * d * 0.7, r: 0.5 + r4() * 1.6, mm: +(0.5 + r4() ** 2 * 14).toFixed(1) };
  }));

  /* Navigational warnings in force (NAVAREA / NAVTEX), near where the fleet works */
  const warnings = [
    { id: 'NAVAREA XI 412/26', lon: 112.3, lat: 4.6, text: 'Rig move: jack-up from Kasawari to Bintulu, 14–16 Dec. Keep 2 nm clear.' },
    { id: 'NAVAREA XI 418/26', lon: 114.9, lat: 6.2, text: 'ROV and diving operations at Gumusut-Kakap. Pass at slow speed.' },
    { id: 'NAVAREA XI 405/26', lon: 108.6, lat: 4.4, text: 'Seismic survey vessel towing 8 km streamers. Give a wide berth.' },
    { id: 'NAVAREA XI 399/26', lon: 104.3, lat: 1.5, text: 'Cable repair ship restricted in her ability to manoeuvre.' },
    { id: 'NAVAREA XI 421/26', lon: 125.6, lat: -10.6, text: 'Pipelay operations, Bayu-Undan. 500 m exclusion zone.' },
    { id: 'NAVAREA X 233/26', lon: 116.1, lat: -20.3, text: 'Drifting buoy reported adrift. Keep a sharp lookout.' },
    { id: 'NAVAREA XI 430/26', lon: 129.8, lat: 35.6, text: 'Decommissioning works at Donghae-1. Heavy-lift vessel on site.' },
    { id: 'NAVTEX L 118', lon: 2.4, lat: 58.6, text: 'Gale warning, Utsira South. South-westerly 8 to severe gale 9.' },
    { id: 'NAVTEX O 096', lon: -2.9, lat: 60.5, text: 'Survey operations west of Shetland. Towed array astern.' },
    { id: 'NAVAREA IV 1290/26', lon: -89.6, lat: 27.9, text: 'Mobile drilling unit on location, Mississippi Canyon.' },
    { id: 'NAVAREA V 402/26', lon: -41.6, lat: -24.2, text: 'FPSO tow in progress to the Búzios field.' },
    { id: 'NAVAREA II 512/26', lon: 4.8, lat: 3.6, text: 'Unlit wellhead reported. Navigate with caution.' },
  ];

  /* Gas flares and fires (past 24 h): flares at producing fields, a few land fires */
  const r5 = rng('flares');
  const flareSeeds = [[51.5, 26.5, 1.6, 12], [5.5, 4.4, 1.4, 14], [-91, 27.8, 2, 8], [101.5, 7.5, 1.2, 6], [114.5, 5.6, 0.8, 5], [11.6, -6.6, 1, 6], [50, 29.5, 1.2, 8], [-4, 12, 9, 22], [22, -10, 8, 18], [102, -2, 2, 6]];
  const flares = flareSeeds.flatMap(([lon, lat, spread, n]) => Array.from({ length: n }, () => ({
    lon: lon + (r5() - 0.5) * 2 * spread, lat: lat + (r5() - 0.5) * 1.4 * spread, frp: Math.round(8 + r5() ** 2 * 240),
  })));

  /* Air traffic (ADS-B): crew-change helicopters between heliports and the fields, and airliners on long routes */
  const r6 = rng('flights');
  const heliRoutes = [
    [[-2.2, 57.2], [1.6, 57.6]], [[-2.2, 57.2], [-1.2, 60.4]], [[5.6, 58.9], [2.6, 58.8]], [[5.6, 58.9], [2.2, 56.5]],
    [[115.2, 5.3], [114.4, 6.2]], [[116.0, 5.9], [115.0, 6.1]], [[114.0, 4.4], [112.1, 4.5]], [[103.9, 1.3], [105.6, 3.9]],
    [[-90.2, 29.1], [-89.2, 28.2]], [[-90.2, 29.1], [-90.6, 27.3]], [[-41.8, -22.4], [-42.5, -24.9]], [[116.7, -20.7], [115.2, -19.9]],
    [[51.5, 25.3], [51.9, 26.3]], [[3.4, 6.5], [5.1, 3.3]], [[13.2, -8.8], [11.2, -7.6]], [[130.8, -12.4], [128.8, -10.6]],
  ];
  const airRoutes = [
    [[103.99, 1.36], [151.18, -33.94]], [[103.99, 1.36], [-0.45, 51.47]], [[113.9, 22.3], [-122.4, 37.6]], [[139.8, 35.6], [-118.4, 33.9]],
    [[55.36, 25.25], [103.99, 1.36]], [[-73.8, 40.6], [-0.45, 51.47]], [[2.5, 49.0], [-43.2, -22.8]], [[121.8, 31.1], [8.56, 50.0]],
    [[100.7, 13.7], [55.36, 25.25]], [[101.7, 2.74], [139.8, 35.6]], [[-118.4, 33.9], [151.18, -33.94]], [[28.2, -26.1], [55.36, 25.25]],
  ];
  const flights = [
    ...Array.from({ length: 34 }, (_, i) => ({ kind: 'heli', route: heliRoutes[i % heliRoutes.length], t: r6(), speed: (0.6 + r6() * 0.4) * 0.00004 })),
    ...Array.from({ length: 96 }, (_, i) => ({ kind: 'jet', route: airRoutes[i % airRoutes.length], t: r6(), speed: (0.7 + r6() * 0.3) * 0.0000045 * (i % 2 ? 1 : -1) })),
  ];
  flights.forEach((f) => { f.at = d3Interp(f.route[0], f.route[1]); });
  // Great-circle interpolation without d3 (this file loads on pages without d3 too)
  function d3Interp(a, b) {
    const [l0, p0] = [a[0] * D, a[1] * D], [l1, p1] = [b[0] * D, b[1] * D];
    const A = [Math.cos(p0) * Math.cos(l0), Math.cos(p0) * Math.sin(l0), Math.sin(p0)];
    const B = [Math.cos(p1) * Math.cos(l1), Math.cos(p1) * Math.sin(l1), Math.sin(p1)];
    const w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))) || 1e-9;
    return (t) => {
      const k0 = Math.sin((1 - t) * w) / Math.sin(w), k1 = Math.sin(t * w) / Math.sin(w);
      const x = k0 * A[0] + k1 * B[0], y = k0 * A[1] + k1 * B[1], z = k0 * A[2] + k1 * B[2];
      return [Math.atan2(y, x) / D, Math.atan2(z, Math.hypot(x, y)) / D];
    };
  }

  /* Comms satellites: a LEO broadband shell (low, fast) and GEO VSAT satellites over the equator.
     Each LEO satellite has an orbit (inclination, node) and a phase that advances with time. */
  const r7 = rng('sats');
  const shells = [{ inc: 53, n: 260 }, { inc: 70, n: 60 }, { inc: 97.6, n: 70 }];
  const satellites = shells.flatMap(({ inc, n }) => {
    const planes = Math.round(Math.sqrt(n) * 1.4);
    return Array.from({ length: n }, (_, i) => ({
      orbit: 'leo', inc: inc * D, node: ((i % planes) / planes) * Math.PI * 2 + r7() * 0.05,
      phase: r7() * Math.PI * 2, rate: (Math.PI * 2) / (95 * 60) * (0.98 + r7() * 0.04), // rad per second (real period ≈ 95 min)
    }));
  });
  const geo = [-150, -125, -101, -97, -75, -61, -43, -30, -15, -5, 7, 13, 19, 28, 39, 45, 57, 64, 76, 83, 91, 100, 105, 113, 122, 128, 134, 144, 154, 164, 172]
    .map((lon) => ({ orbit: 'geo', lon }));

  window.AIROV = {
    ...window.AIROV,
    MAP: { cables, ports, platforms, lanes, vessels, quakes, storms, flares, rain, warnings, flights, satellites, geo, wind, waves, current },
    MOSAICS,
  };
})();
