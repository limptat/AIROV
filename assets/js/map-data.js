/* ──────────────────────────────────────────────────────────────────────────
   AIROV map overlays for the Fleet viewer (mock data, prototype)

   Angular: replace with services that call the real feeds
     MAP.cables, MAP.ports      → static reference data (e.g. a GeoJSON asset)
     MAP.lanes (AIS vessels)    → AisService.vesselsInView$()   (positions move along the lanes here)
     MAP.wind / waves / current → MetoceanService               (e.g. NOAA GFS winds, wave model, ocean currents)
     MAP.rain                   → MetoceanService.radar$()      (precipitation, RainViewer, every 10 min)
     MAP.flights                → AirTrafficService             (ADS-B: commercial, private, private jets, military)
     MAP.transit                → TransitService                (operators' GPS feeds: buses, trams, trains)
     MAP.satellites             → SatellitesService             (orbits from TLEs, e.g. CelesTrak)
     MAP.cameras, MAP.news      → SurveillanceService           (public CCTV and live news channels)
     MAP.quakes                 → HazardsService.earthquakes$() (e.g. USGS M4.5+, past 7 days)
     MAP.fires                  → HazardsService.fires$()       (e.g. NASA FIRMS / VIIRS, past 24 h)
     MAP.storms, MAP.severe     → HazardsService.weather$()     (tropical cyclones, severe weather alert areas)
     MAP.conflicts, MAP.nuclear → ThreatsService                (conflict zones, nuclear facilities)
     MAP.incidents, MAP.events  → ThreatsService                (GDACS disaster alerts, GDELT events)
     MOSAICS                    → SurveyService.mosaics()       (side-scan sonar mosaics made from XTF files)

   Everything here is sample data for the prototype. Places are approximate or made up; the conflict zones, nuclear
   facilities, incidents and events are placeholders spread over broad regions, not real positions.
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
  const quakes = quakeSeeds.flatMap(([lon, lat], i) => Array.from({ length: i < 16 ? 2 : 1 }, () => ({
    lon: lon + (r3() - 0.5) * 3, lat: lat + (r3() - 0.5) * 3,
    mag: +(4.5 + r3() ** 2 * 2.4).toFixed(1), hoursAgo: Math.round(r3() * 160),
  })));

  /* Tropical cyclones: past track and the forecast cone ([lon, lat] points) */
  const storms = [
    { name: 'Typhoon Pabuk', category: 'Category 2', track: [[140, 9], [137.5, 10.6], [135, 12], [132.6, 13.1], [130.4, 14.3]], forecast: [[130.4, 14.3], [128, 15.8], [125.6, 17.6], [123.4, 19.8]] },
    { name: 'Cyclone Mandous', category: 'Severe cyclonic storm', track: [[90.5, 8.2], [89.4, 9.4], [88.4, 10.8], [87.6, 12]], forecast: [[87.6, 12], [86.6, 13.6], [85.8, 15.2], [85.3, 17]] },
  ];

  /* Severe weather alert areas (thunderstorms, floods, heat, high wind): [lon, lat, radius in degrees] */
  const severe = [[-97, 35, 4], [-88, 32, 3], [-58, -31, 4], [-48, -20, 3], [2, 49, 2.5], [12, 45, 2], [22, 40, 2.5], [36, -2, 3], [30, -20, 3.5], [47, -19, 2.5], [77, 12, 3], [90, 24, 2.5], [102, 15, 3], [107, 16, 2], [113, 24, 3], [121, 14, 2.5], [134, -15, 4], [151, -30, 3], [172, -41, 2.5]]
    .map(([lon, lat, r]) => ({ lon, lat, r }));

  /* Seabed mosaics: side-scan sonar mosaics made from survey lines (XTF files).
     A survey follows a route lengthKm long, centred on lon / lat, that starts out at `heading` − bend/2 and turns `bend`
     degrees along the way. Its strips run beside that route: from … to (0 … 1 along it), `at` km to the side, `widthKm` wide, sailed in `lanes`.
     `contacts`: things found on the seabed, marked on the globe once it is close enough. */
  const MOSAICS = [
    { id: 'msc-kikeh-pl12', name: 'Kikeh PL-12 route', field: 'Kikeh', region: 'Sabah, Malaysia', lat: 5.86, lon: 114.66, heading: 70, bend: -62, lengthKm: 96, strips: [{ from: 0, to: 1, at: 0, widthKm: 8, lanes: 4 }, { from: 0.62, to: 0.94, at: -11, widthKm: 2.6, lanes: 1 }], lines: 23, res: 0.25, freq: '400 kHz', area: 848, acquired: '10 Dec 2026', time: '14:14', by: 'Kikeh ROV-2', file: 'KK_PL12_merged.xtf', size: '18.4 GB', contacts: 1202 },
    { id: 'msc-natuna-a', name: 'Natuna Block A site', field: 'Natuna Sea Block A', region: 'Riau Islands, Indonesia', lat: 4.62, lon: 108.92, heading: 75, bend: 0, lengthKm: 48, strips: [{ from: 0, to: 1, at: 0, widthKm: 26, lanes: 8 }], lines: 41, res: 0.5, freq: '230 kHz', area: 1248, acquired: '8 Dec 2026', time: '09:32', by: 'Natuna ROV-3', file: 'NAT_A_site_v2.xtf', size: '26.1 GB', contacts: 846 },
    { id: 'msc-donghae-1', name: 'Donghae-1 decommissioning', field: 'Donghae-1', region: 'East Sea, South Korea', lat: 35.32, lon: 130.02, heading: 60, bend: 0, lengthKm: 30, strips: [{ from: 0, to: 1, at: 0, widthKm: 14, lanes: 7 }, { from: 0.1, to: 0.55, at: 10.5, widthKm: 4, lanes: 2 }], lines: 18, res: 0.1, freq: '900 kHz', area: 474, acquired: '5 Dec 2026', time: '16:05', by: 'Donghae ROV-1', file: 'DH1_decom_hf.xtf', size: '9.7 GB', contacts: 612 },
    { id: 'msc-buzios-r3', name: 'Búzios riser corridor', field: 'Búzios', region: 'Santos Basin, Brazil', lat: -24.4, lon: -41.9, heading: 55, bend: 44, lengthKm: 70, strips: [{ from: 0, to: 1, at: 0, widthKm: 6, lanes: 3 }], lines: 15, res: 0.5, freq: '120 kHz', area: 420, acquired: '29 Nov 2026', time: '11:48', by: 'Búzios ROV-3', file: 'BZ_riser_corr.xtf', size: '12.2 GB', contacts: 418 },
  ];

  /* Names on the plain map: [name, lon, lat]. Countries and seas on the globe, towns once it is close */
  const places = {
    country: [['MALAYSIA', 102.3, 4.2], ['INDONESIA', 113.5, -1.2], ['PHILIPPINES', 122.5, 12.5], ['VIETNAM', 107.8, 14.5], ['THAILAND', 101, 15.8], ['MYANMAR', 96, 21], ['CHINA', 104, 34], ['MONGOLIA', 103.5, 46.8], ['TAIWAN', 121, 23.7], ['SOUTH KOREA', 127.9, 36.4], ['JAPAN', 138.2, 36.4], ['INDIA', 79, 22], ['SRI LANKA', 80.7, 7.6], ['PAKISTAN', 69.3, 30], ['IRAN', 54, 32.5], ['SAUDI ARABIA', 44.5, 24], ['OMAN', 56.5, 20.8], ['KAZAKHSTAN', 67, 48], ['RUSSIA', 95, 62], ['TÜRKİYE', 35, 39], ['EGYPT', 30, 26.6], ['NIGERIA', 8, 9.6], ['ANGOLA', 17.6, -12.3], ['KENYA', 37.9, 0.5], ['TANZANIA', 34.8, -6.3], ['SOUTH AFRICA', 24, -29.5], ['ALGERIA', 2.6, 28], ['NORWAY', 9.5, 61.5], ['UNITED KINGDOM', -1.6, 52.8], ['FRANCE', 2.4, 46.6], ['SPAIN', -3.7, 40], ['GERMANY', 10.3, 51], ['ITALY', 12.6, 42.8], ['UKRAINE', 31.3, 49], ['GREENLAND', -41, 73], ['CANADA', -103, 57], ['UNITED STATES', -99, 39.5], ['MEXICO', -102.3, 23.8], ['COLOMBIA', -73, 4], ['PERU', -75, -9.5], ['BRAZIL', -52, -10], ['ARGENTINA', -65, -35], ['CHILE', -71, -27], ['AUSTRALIA', 134, -25], ['PAPUA NEW GUINEA', 143.8, -6.4], ['NEW ZEALAND', 172, -42.6]],
    sea: [['South China Sea', 113, 13.5], ['Bay of Bengal', 88.5, 14], ['Philippine Sea', 133, 18], ['Java Sea', 111.5, -5], ['Timor Sea', 127, -11.5], ['Coral Sea', 153, -16], ['East Sea', 134.5, 40], ['Arabian Sea', 64, 15], ['Indian Ocean', 78, -20], ['Pacific Ocean', -160, 5], ['North Atlantic Ocean', -40, 35], ['South Atlantic Ocean', -16, -20], ['North Sea', 3, 56.4], ['Mediterranean Sea', 18, 35], ['Gulf of Mexico', -91, 25], ['Gulf of Guinea', 3.5, 1.5]],
    town: [['Kota Kinabalu', 116.07, 5.98], ['Labuan', 115.24, 5.28], ['Kudat', 116.84, 6.88], ['Bandar Seri Begawan', 114.94, 4.9], ['Miri', 113.99, 4.4], ['Bintulu', 113.04, 3.17], ['Sandakan', 118.12, 5.84], ['Sipitang', 115.55, 5.08], ['Kota Belud', 116.43, 6.35], ['Ranai', 108.39, 3.95], ['Pulau Laut', 107.98, 4.72], ['Singapore', 103.85, 1.3], ['Kerteh', 103.45, 4.52], ['Busan', 129.08, 35.18], ['Ulsan', 129.31, 35.54], ['Pohang', 129.37, 36.03], ['Gyeongju', 129.21, 35.84], ['Tsushima', 129.29, 34.2], ['Rio de Janeiro', -43.2, -22.91], ['Cabo Frio', -42.02, -22.88], ['Macaé', -41.79, -22.37], ['Arraial do Cabo', -42.03, -22.97], ['Aberdeen', -2.1, 57.15], ['Stavanger', 5.73, 58.97], ['Lerwick', -1.14, 60.15], ['Karratha', 116.85, -20.74], ['Darwin', 130.84, -12.46], ['Port Fourchon', -90.2, 29.11], ['Doha', 51.53, 25.29], ['Port Harcourt', 7.01, 4.78], ['Luanda', 13.23, -8.84]],
  };

  /* ── Metocean (mock) ──────────────────────────────────────────────────────
     Smooth, made-up fields, so the Wind and Rain radar layers and each vehicle's "On site" conditions agree.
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

  /* Active fires (past 24 h): grass and forest fires, and gas flares at producing fields. `frp`: fire power, MW */
  const r5 = rng('fires');
  const fireSeeds = [[-4, 11, 10, 130], [22, -9, 9, 150], [28, 8, 7, 90], [-56, -12, 7, 100], [102, 17, 5, 70], [104, -2, 3, 30], [80, 22, 5, 50], [134, -14, 6, 60], [146, -32, 4, 30], [-100, 20, 4, 26], [-120, 40, 3, 20], [51.5, 27.5, 2, 22], [5.5, 4.6, 1.2, 14], [48, 31, 2, 26], [66, 62, 5, 22]];
  const fires = fireSeeds.flatMap(([lon, lat, spread, n]) => Array.from({ length: n }, () => {
    const a = r5() * Math.PI * 2, d = Math.sqrt(r5()) * spread;
    return { lon: lon + Math.cos(a) * d, lat: lat + Math.sin(a) * d * 0.75, frp: Math.round(8 + r5() ** 3 * 240) };
  }));

  /* Big cities: [lon, lat, weight]. Air traffic flies between them; transit, cameras, news and events gather round them */
  const cities = [
    [103.9, 1.4, 5], [101.7, 3.1, 4], [106.8, -6.2, 4], [100.6, 13.8, 5], [106.7, 10.8, 3], [121, 14.6, 3], [114.1, 22.4, 5], [113.4, 23.2, 5], [121.4, 31.2, 6], [116.4, 39.9, 6],
    [104, 30.6, 4], [121.5, 25.1, 3], [127, 37.5, 5], [139.7, 35.7, 6], [135.5, 34.7, 4], [77.2, 28.6, 5], [72.9, 19.1, 5], [77.6, 13, 4], [67, 24.9, 2], [90.4, 23.8, 2],
    [55.3, 25.2, 5], [51.5, 25.3, 4], [46.7, 24.7, 3], [51.4, 35.7, 2], [35.2, 32, 2], [31.3, 30, 3], [29, 41, 6], [23.7, 38, 3], [12.5, 41.9, 4], [9.2, 45.5, 4],
    [2.3, 48.9, 6], [-0.1, 51.5, 7], [4.9, 52.4, 5], [8.6, 50.1, 6], [13.4, 52.5, 3], [-3.7, 40.4, 5], [-9.1, 38.7, 3], [10.7, 59.9, 3], [18.1, 59.3, 3], [21, 52.2, 3],
    [28, -26.2, 3], [36.8, -1.3, 2], [38.8, 9, 2], [3.4, 6.5, 2], [-7.6, 33.6, 2], [-74, 40.7, 7], [-84.4, 33.7, 7], [-87.6, 41.9, 7], [-96.8, 32.8, 6], [-104.9, 39.7, 5],
    [-118.2, 34.1, 6], [-122.3, 37.7, 5], [-122.3, 47.5, 4], [-80.2, 25.8, 5], [-79.4, 43.7, 4], [-99.1, 19.4, 4], [-74.1, 4.7, 3], [-46.6, -23.6, 5], [-58.4, -34.6, 3], [-70.7, -33.4, 2],
    [151.2, -33.9, 4], [145, -37.8, 4], [153, -27.5, 3], [115.9, -32, 2], [174.8, -36.9, 2],
  ];
  const cityWeight = cities.reduce((n, c) => n + c[2], 0);
  const pickCity = (r) => { let k = r() * cityWeight; return cities.find((c) => (k -= c[2]) <= 0) || cities[0]; };
  // `n` points scattered round the cities, `spread` degrees out
  const roundCities = (seed, n, spread, more = () => ({})) => {
    const r = rng(seed);
    return Array.from({ length: n }, () => {
      const c = pickCity(r), a = r() * Math.PI * 2, d = r() ** 1.6 * spread;
      return { lon: c[0] + (Math.cos(a) * d) / Math.cos(c[1] * D), lat: c[1] + Math.sin(a) * d, ...more(r) };
    });
  };
  // `n` points scattered over regions given as [lon, lat, spread, n]
  const overRegions = (seed, regions, more = () => ({})) => {
    const r = rng(seed);
    return regions.flatMap(([lon, lat, spread, n]) => Array.from({ length: n }, () => ({
      lon: lon + (r() - 0.5) * 2 * spread, lat: lat + (r() - 0.5) * 1.3 * spread, ...more(r),
    })));
  };

  /* Air traffic (ADS-B) in four kinds. Each aircraft flies the great circle from A to B (unit vectors, `w` radians
     apart); `t` runs 0 … 1. `back`: it turns round at the end (crew-change helicopters, patrols, light aircraft). */
  const r6 = rng('flights');
  const vec = ([lon, lat]) => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
  function flight(kind, from, to, { back = false, heli = false, pace = 1 } = {}) {
    const A = vec(from), B = vec(to);
    const w = Math.max(0.004, Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))));
    return { kind, A, B, w, sin: Math.sin(w), t: r6() * (back ? 2 : 1), back, heli, speed: ((0.8 + r6() * 0.4) * 0.0000055 * pace) / w };
  }
  const heliRoutes = [
    [[-2.2, 57.2], [1.6, 57.6]], [[-2.2, 57.2], [-1.2, 60.4]], [[5.6, 58.9], [2.6, 58.8]], [[5.6, 58.9], [2.2, 56.5]],
    [[115.2, 5.3], [114.4, 6.2]], [[116.0, 5.9], [115.0, 6.1]], [[114.0, 4.4], [112.1, 4.5]], [[103.9, 1.3], [105.6, 3.9]],
    [[-90.2, 29.1], [-89.2, 28.2]], [[-90.2, 29.1], [-90.6, 27.3]], [[-41.8, -22.4], [-42.5, -24.9]], [[116.7, -20.7], [115.2, -19.9]],
    [[51.5, 25.3], [51.9, 26.3]], [[3.4, 6.5], [5.1, 3.3]], [[13.2, -8.8], [11.2, -7.6]], [[130.8, -12.4], [128.8, -10.6]],
  ];
  // Most airliners fly within their region: the next city is picked by its weight and how near it is
  const reach = (a, b) => Math.exp(-Math.hypot(dLon(a[0], b[0]) * Math.cos(((a[1] + b[1]) / 2) * D), a[1] - b[1]) / 24) + 0.03;
  const nextFrom = new Map(cities.map((a) => {
    let sum = 0;
    return [a, cities.map((b) => [b, (sum += a === b ? 0 : b[2] * reach(a, b))])];
  }));
  function cityPair() {
    const a = pickCity(r6), row = nextFrom.get(a), k = r6() * row.at(-1)[1];
    return [a, row.find(([, upTo]) => upTo >= k)[0]];
  }
  const near = (c, d) => { const a = r6() * Math.PI * 2; return [c[0] + (Math.cos(a) * d) / Math.cos(c[1] * D), c[1] + Math.sin(a) * d]; };
  const patrols = [[-74, 36], [-120, 34], [-5, 55], [15, 55], [28, 44], [35, 34], [52, 27], [77, 30], [118, 22], [128, 34], [142, 40], [150, -24], [104, 3], [-157, 21], [10, 36], [30, 62], [-60, -35]];
  const flights = [
    ...Array.from({ length: 5733 }, () => flight('commercial', ...cityPair())),
    ...Array.from({ length: 34 }, (_, i) => flight('commercial', ...heliRoutes[i % heliRoutes.length], { back: true, heli: true, pace: 0.35 })),
    ...Array.from({ length: 382 }, () => { const c = pickCity(r6); return flight('private', near(c, r6() * 2), near(c, 2 + r6() * 4), { back: true, pace: 0.45 }); }),
    ...Array.from({ length: 40 }, () => flight('jets', ...cityPair(), { pace: 1.1 })),
    ...Array.from({ length: 34 }, (_, i) => { const c = patrols[i % patrols.length]; return flight('military', near(c, 1 + r6() * 3), near(c, 3 + r6() * 5), { back: true }); }),
  ];

  /* Transit: buses, trams and trains on operators' GPS feeds, close round each city (shown once zoomed in) */
  const transit = roundCities('transit', 1840, 0.9, (r) => ({ phase: r() * Math.PI * 2, reach: 0.02 + r() * 0.06 }));

  /* All satellites: positions as unit vectors, so 18,556 of them can be placed on every frame.
     A satellite is at cos(u)·P + sin(u)·Q, where u = phase + rate × time. `alt` is in globe radii (1 = the surface).
     Low orbits by shell [inclination °, how many, lowest, highest, group], then navigation (medium orbit) and the GEO belt,
     which really sits at 6.6 radii: medium and GEO orbits are drawn much closer in, so they stay on screen.
     Groups (each has a colour in viewer.js): 0 broadband, 1 other working satellites, 2 no longer working, 3 navigation. */
  const r7 = rng('sats');
  const GEO_ALT = 1.3;
  const shells = [
    [53, 9200, 1.05, 1.09, 0], [43, 2700, 1.05, 1.08, 0], [70, 1100, 1.06, 1.1, 1], [97.6, 3100, 1.05, 1.13, 1], [87.9, 660, 1.15, 1.16, 0], [74, 720, 1.09, 1.18, 2], [30, 346, 1.05, 1.12, 1],
    [56, 140, 1.22, 1.24, 3], [0.6, 590, GEO_ALT, GEO_ALT, 1],
  ];
  const count = shells.reduce((n, sh) => n + sh[1], 0);
  const satellites = { count, P: new Float32Array(count * 3), Q: new Float32Array(count * 3), phase: new Float32Array(count), rate: new Float32Array(count), alt: new Float32Array(count), group: new Uint8Array(count) };
  let k = 0;
  shells.forEach(([inc, n, lo, hi, group]) => {
    const geo = lo === GEO_ALT, i = inc * D, planes = Math.round(Math.sqrt(n) * 1.4);
    for (let j = 0; j < n; j++, k++) {
      const node = geo ? r7() * Math.PI * 2 : ((j % planes) / planes) * Math.PI * 2 + r7() * 0.08;
      satellites.P.set([Math.cos(node), Math.sin(node), 0], k * 3);
      satellites.Q.set([-Math.sin(node) * Math.cos(i), Math.cos(node) * Math.cos(i), Math.sin(i)], k * 3);
      satellites.phase[k] = r7() * Math.PI * 2;
      // Radians a second: about 95 minutes round in low orbit, 12 hours for navigation; GEO keeps its place over the ground
      satellites.rate[k] = geo ? 0 : ((Math.PI * 2) / (lo > 1.2 ? 43200 : 5700)) * (0.98 + r7() * 0.04);
      satellites.alt[k] = lo + r7() * (hi - lo);
      satellites.group[k] = group;
    }
  });

  /* Surveillance: public CCTV cameras and live news channels */
  const cameras = roundCities('cctv', 412, 2.4);
  const news = cities.filter((_, i) => i % 2 === 0).map(([lon, lat]) => ({ lon, lat }));

  /* Threat (placeholders, see the note at the top): conflict zones as areas, nuclear facilities, GDACS disaster alerts
     (`level` 0 green, 1 orange, 2 red) and GDELT events */
  const conflicts = [[36, 48.5, 3], [34.8, 32, 1.4], [30, 14.5, 4], [2, 15.5, 4.5], [28.5, -1, 2.5], [45, 15.5, 2.5], [96, 21.5, 3], [45.5, 4, 3], [38, 35, 2], [-72.4, 18.9, 1.2], [14, 12.8, 2.2], [40, -12, 1.6], [31, 8, 2.6], [67, 32.5, 3], [21.5, 6.5, 2.6]]
    .map(([lon, lat, r]) => ({ lon, lat, r }));
  const nuclear = overRegions('nuclear', [[3, 47, 4.5, 11], [15, 50, 4, 5], [16, 60, 3, 4], [-1, 53.5, 1.6, 3], [34, 52, 6, 6], [78, 20, 6, 5], [118, 32, 5, 8], [128, 36, 1.6, 4], [138, 36, 2.4, 5], [-78, 39, 5, 8], [-89, 40, 4, 4], [-58, -33, 3, 1]]);
  const incidents = overRegions('gdacs', [[122, 12, 6, 14], [104, 12, 6, 10], [90, 24, 5, 9], [75, 28, 6, 8], [112, 30, 7, 9], [138, 36, 4, 6], [128, -5, 7, 9], [36, 0, 8, 12], [22, -12, 9, 9], [-1, 12, 8, 7], [25, 40, 5, 6], [-90, 15, 5, 6], [-65, -15, 9, 8], [-98, 34, 7, 4]],
    (r) => { const v = r(); return { level: v < 0.76 ? 0 : v < 0.94 ? 1 : 2 }; });
  const events = roundCities('gdelt', 968, 7);

  window.AIROV = {
    ...window.AIROV,
    MAP: { cables, ports, lanes, vessels, wind, waves, current, rain, flights, transit, satellites, cameras, news, quakes, fires, storms, severe, conflicts, nuclear, incidents, events, places },
    MOSAICS,
  };
})();
