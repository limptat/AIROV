/* ──────────────────────────────────────────────────────────────────────────
   AIROV mock data (prototype)
   Angular: replace with services that call the real API
     STREAMS        → StreamsService.active$()
     NODE_TYPES     → VisionCatalogService.nodeTypes()
     WORKFLOWS      → WorkflowsService.list() / get(id)
     MODELS, FACES  → ModelsService, FacesService
     SYNC           → SyncService (Sync page)
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const minutesAgo = (m) => Date.now() - m * 60_000;

  /* Live ROV streams. Positions are real offshore fields (approximate); other values are illustrative.
     area: the broad region used by the Fleet viewer's Region filter. scene: what the ROV is doing (its Task filter). */
  const STREAMS = [
    { id: 'rov-4f797eba-9b51-4c2e-8f3a-1d2c3b4a5e6f', name: 'Kikeh ROV-2',        field: 'Kikeh',             region: 'Sabah, Malaysia', area: 'Southeast Asia',       lat: 6.33,   lon: 114.17,  depth: 1320, heading: 214, pilot: 'A. Rahman', started: minutesAgo(42),  bitrate: 4.8, scene: 'pipeline' },
    { id: 'rov-2b074e71-a9e4-4d10-9c55-7a1b2c3d4e5f', name: 'Gumusut ROV-1',      field: 'Gumusut-Kakap',     region: 'Sabah, Malaysia', area: 'Southeast Asia',       lat: 6.05,   lon: 115.02,  depth: 1180, heading: 96,  pilot: 'J. Tan',    started: minutesAgo(118), bitrate: 5.1, scene: 'riser' },
    { id: 'rov-cd919c46-0dc3-4b7e-a2f1-3c4d5e6f7a8b', name: 'Natuna ROV-3',       field: 'Natuna Sea Block A', region: 'Riau Islands, Indonesia', area: 'Southeast Asia', lat: 4.02, lon: 108.21,  depth: 145,  heading: 330, pilot: 'D. Putra',  started: minutesAgo(16),  bitrate: 4.2, scene: 'seabed' },
    { id: 'rov-9059aaf9-2457-4a8c-b3e2-5d6e7f8a9b0c', name: 'Bayu-Undan ROV-1',   field: 'Bayu-Undan',        region: 'Timor Sea', area: 'Southeast Asia',             lat: -10.95, lon: 125.45,  depth: 82,   heading: 12,  pilot: 'S. Wong',   started: minutesAgo(73),  bitrate: 3.9, scene: 'structure' },
    { id: 'rov-c1b710db-065a-4f3d-8e7c-6f7a8b9c0d1e', name: 'Ichthys ROV-2',      field: 'Ichthys',           region: 'Browse Basin, Australia', area: 'Australia', lat: -13.92, lon: 123.31, depth: 250,  heading: 181, pilot: 'M. Ellis',  started: minutesAgo(205), bitrate: 5.0, scene: 'pipeline' },
    { id: 'rov-130dba79-f97c-4b21-9d8e-7a8b9c0d1e2f', name: 'Donghae ROV-1',      field: 'Donghae-1',         region: 'East Sea, South Korea', area: 'East Asia', lat: 35.48,  lon: 129.98,  depth: 152,  heading: 58,  pilot: 'H. Kim',    started: minutesAgo(9),   bitrate: 4.6, scene: 'seabed' },
    { id: 'rov-8cc542f6-787d-4e19-a0b1-8b9c0d1e2f3a', name: 'Erawan ROV-4',       field: 'Erawan',            region: 'Gulf of Thailand', area: 'Southeast Asia',      lat: 9.08,   lon: 101.35,  depth: 71,   heading: 270, pilot: 'P. Chai',   started: minutesAgo(54),  bitrate: 4.4, scene: 'structure' },
    { id: 'rov-713a4f0c-1c4e-4a7b-b2c3-9c0d1e2f3a4b', name: 'Johan Sverdrup ROV-2', field: 'Johan Sverdrup',  region: 'North Sea, Norway', area: 'Europe',     lat: 58.85,  lon: 2.61,    depth: 118,  heading: 140, pilot: 'I. Berg',   started: minutesAgo(31),  bitrate: 5.3, scene: 'riser' },
    { id: 'rov-15ec0df2-a2d8-4c5f-9e6a-0d1e2f3a4b5c', name: 'Mars ROV-1',         field: 'Mars',              region: 'Gulf of Mexico, USA', area: 'Americas',   lat: 28.17,  lon: -89.22,  depth: 896,  heading: 305, pilot: 'L. Moreau', started: minutesAgo(167), bitrate: 4.9, scene: 'pipeline' },
    { id: 'rov-758e3ac4-3016-4b8d-a7f9-1e2f3a4b5c6d', name: 'Búzios ROV-3',       field: 'Búzios',            region: 'Santos Basin, Brazil', area: 'Americas',  lat: -24.88, lon: -42.53,  depth: 2104, heading: 22,  pilot: 'R. Costa',  started: minutesAgo(88),  bitrate: 4.7, scene: 'seabed' },
    { id: 'rov-02ff349d-4f87-4aa3-9c2b-9d9f2ae75e2e', name: 'Kasawari ROV-1',      field: 'Kasawari',          region: 'Sarawak, Malaysia', area: 'Southeast Asia',               lat: 4.48,   lon: 112.07,  depth: 108,  heading: 67,  pilot: 'N. Aziz',     started: minutesAgo(27),  bitrate: 4.6, scene: 'structure' },
    { id: 'rov-8be9794d-3c95-4d20-819e-d6b6e7158a80', name: 'Malampaya ROV-1',     field: 'Malampaya',         region: 'Palawan, Philippines', area: 'Southeast Asia',            lat: 11.53,  lon: 119.05,  depth: 820,  heading: 120, pilot: 'M. Santos',   started: minutesAgo(64),  bitrate: 4.3, scene: 'pipeline' },
    { id: 'rov-8eca7365-7965-40fe-8d31-7c68022dd18d', name: 'Lan Tay ROV-2',       field: 'Lan Tay',           region: 'Nam Con Son Basin, Vietnam', area: 'Southeast Asia',      lat: 7.78,   lon: 108.42,  depth: 125,  heading: 18,  pilot: 'T. Nguyen',   started: minutesAgo(12),  bitrate: 4.1, scene: 'riser' },
    { id: 'rov-26af91d1-a71d-4a49-9552-da89dab4fcb8', name: 'Jangkrik ROV-2',      field: 'Jangkrik',          region: 'Kutei Basin, Indonesia', area: 'Southeast Asia',          lat: -0.62,  lon: 117.85,  depth: 430,  heading: 79,  pilot: 'B. Santoso',  started: minutesAgo(95),  bitrate: 4.5, scene: 'seabed' },
    { id: 'rov-afa2d07c-1121-414d-8fde-5639132a29cf', name: 'Liwan ROV-1',         field: 'Liwan 3-1',         region: 'South China Sea, China', area: 'East Asia',          lat: 19.60,  lon: 115.10,  depth: 1480, heading: 170, pilot: 'W. Chen',     started: minutesAgo(142), bitrate: 5.2, scene: 'pipeline' },
    { id: 'rov-5f062fe2-ac84-4b6a-aa32-241c4f7b56bf', name: 'Pluto ROV-1',         field: 'Pluto',             region: 'Carnarvon Basin, Australia', area: 'Australia',      lat: -19.94, lon: 115.18,  depth: 850,  heading: 255, pilot: 'K. Brooks',   started: minutesAgo(38),  bitrate: 4.8, scene: 'riser' },
    { id: 'rov-ad1885a3-7130-40c4-b974-497269842a22', name: 'Mumbai High ROV-3',   field: 'Mumbai High',       region: 'Arabian Sea, India', area: 'South Asia',              lat: 19.40,  lon: 71.30,   depth: 75,   heading: 272, pilot: 'K. Patel',    started: minutesAgo(81),  bitrate: 3.8, scene: 'structure' },
    { id: 'rov-622de24c-1cfa-413b-ad1e-96f04a35dec1', name: 'KG-D6 ROV-1',         field: 'KG-D6',             region: 'Krishna-Godavari Basin, India', area: 'South Asia',   lat: 16.30,  lon: 82.50,   depth: 1200, heading: 279, pilot: 'S. Reddy',    started: minutesAgo(22),  bitrate: 4.4, scene: 'seabed' },
    { id: 'rov-d8d12f24-91df-4dbe-a472-6041ac374eed', name: 'North Field ROV-2',   field: 'North Field',       region: 'Offshore Qatar', area: 'Middle East & Africa',                  lat: 26.30,  lon: 51.90,   depth: 60,   heading: 69,  pilot: 'F. Al-Thani', started: minutesAgo(57),  bitrate: 4.0, scene: 'structure' },
    { id: 'rov-59441da7-2c8d-4f9a-b940-85f1607fa717', name: 'Zohr ROV-1',          field: 'Zohr',              region: 'Mediterranean Sea, Egypt', area: 'Middle East & Africa',        lat: 32.95,  lon: 31.95,   depth: 1450, heading: 102, pilot: 'O. Hassan',   started: minutesAgo(133), bitrate: 4.9, scene: 'pipeline' },
    { id: 'rov-790f143c-783e-48c5-8938-600d475df378', name: 'Egina ROV-2',         field: 'Egina',             region: 'Niger Delta, Nigeria', area: 'Middle East & Africa',            lat: 3.28,   lon: 5.07,    depth: 1600, heading: 103, pilot: 'C. Okafor',   started: minutesAgo(46),  bitrate: 4.7, scene: 'riser' },
    { id: 'rov-f2f8068d-3830-4b6e-9457-f3f26d83a382', name: 'Kaombo ROV-1',        field: 'Kaombo',            region: 'Block 32, Angola', area: 'Middle East & Africa',                lat: -7.55,  lon: 11.20,   depth: 1950, heading: 40,  pilot: 'J. Silva',    started: minutesAgo(188), bitrate: 5.0, scene: 'seabed' },
    { id: 'rov-46c79355-b753-448b-9b0f-4e74196e5ce0', name: 'Coral Sul ROV-1',     field: 'Coral',             region: 'Rovuma Basin, Mozambique', area: 'Middle East & Africa',        lat: -10.60, lon: 40.95,   depth: 2000, heading: 137, pilot: 'A. Mondlane', started: minutesAgo(19),  bitrate: 4.2, scene: 'riser' },
    { id: 'rov-9a7bbd4e-61f3-4bb3-9ac3-1b486deb0cdb', name: 'Clair ROV-1',         field: 'Clair Ridge',       region: 'West of Shetland, UK', area: 'Europe',            lat: 60.72,  lon: -2.53,   depth: 140,  heading: 235, pilot: 'G. Fraser',   started: minutesAgo(102), bitrate: 5.1, scene: 'structure' },
    { id: 'rov-740275e8-432b-4a1e-8636-5aed472529bd', name: 'Liza ROV-2',          field: 'Liza',              region: 'Stabroek Block, Guyana', area: 'Americas',          lat: 8.10,   lon: -57.20,  depth: 1750, heading: 77,  pilot: 'D. Ramdin',   started: minutesAgo(69),  bitrate: 4.6, scene: 'pipeline' },
    { id: 'rov-00006ce7-c917-4557-b78e-a681461a6d02', name: 'Hibernia ROV-1',      field: 'Hibernia',          region: 'Grand Banks, Canada', area: 'Americas',             lat: 46.75,  lon: -48.78,  depth: 80,   heading: 202, pilot: 'E. Walsh',    started: minutesAgo(35),  bitrate: 3.9, scene: 'structure' },
    { id: 'rov-2efbdeeb-4ecd-4a62-b752-718232053676', name: 'Marlim ROV-2',        field: 'Marlim',            region: 'Campos Basin, Brazil', area: 'Americas',            lat: -22.40, lon: -40.10,  depth: 850,  heading: 350, pilot: 'P. Almeida',  started: minutesAgo(154), bitrate: 4.8, scene: 'seabed' },
  ];

  /* ── Vision: data types carried between nodes ───────────────────────── */
  // Colours are CSS tokens, so they follow the colour mode (see src/styles.css).
  const PORT_TYPES = {
    image:       { label: 'image',       color: 'var(--color-sea)' },
    telemetry:   { label: 'telemetry',   color: 'var(--color-aqua)' },
    predictions: { label: 'predictions', color: 'var(--color-warn)' },
    pings:       { label: 'pings',       color: 'var(--color-mist)' },
    qc:          { label: 'qc',          color: 'var(--color-mist)' },
    text:        { label: 'text',        color: 'var(--color-ice)' },
  };

  /* Node categories, in library order */
  const CATEGORIES = [
    { id: 'inputs',        label: 'Inputs',             color: 'var(--color-sea)' },
    { id: 'qc',            label: 'QC (deterministic)', color: 'var(--color-mist)' },
    { id: 'models',        label: 'Models',             color: 'var(--color-electric)' },
    { id: 'visualization', label: 'Visualisation',      color: 'var(--color-aqua)' },
    { id: 'filters',       label: 'Filters',            color: 'var(--color-warn)' },
    { id: 'outputs',       label: 'Outputs',            color: 'var(--color-ice)' },
    { id: 'utilities',     label: 'Utilities',          color: 'var(--color-mist)' },
    { id: 'llm',           label: 'LLM / AI text',      color: 'var(--color-electric)' },
  ];

  const p = (id, type = id) => ({ id, type });

  /* Every node in the library. `in`/`out` are ports; `params` are editable settings. */
  const NODE_TYPES = {
    // Inputs
    'image-input':       { cat: 'inputs', title: 'Image input',        out: [p('image')] },
    'stream-input':      { cat: 'inputs', title: 'Stream input',       out: [p('image'), p('telemetry')], params: [{ id: 'stream', label: 'Stream', value: 'Kikeh ROV-2', kind: 'text' }] },
    'hydro-telemetry':   { cat: 'inputs', title: 'Hydro telemetry',    out: [p('telemetry')] },
    'survey-line-event': { cat: 'inputs', title: 'Survey line event',  out: [p('telemetry')] },
    'xtf-file':          { cat: 'inputs', title: 'XTF file',           out: [p('image'), p('telemetry'), p('pings')], preview: 'sonar', meta: '512 pings, 1024 samples' },
    'segy-file':         { cat: 'inputs', title: 'SEG-Y file',         out: [p('image'), p('telemetry')] },
    'navigation-file':   { cat: 'inputs', title: 'Navigation file',    out: [p('telemetry')] },
    'coda-watch':        { cat: 'inputs', title: 'Coda watch folder',  out: [p('image'), p('telemetry')] },
    // QC
    'xtf-qc':            { cat: 'qc', title: 'XTF QC',            in: [p('image'), p('telemetry')], out: [p('image'), p('telemetry'), p('qc')] },
    'segy-qc':           { cat: 'qc', title: 'SEG-Y QC',          in: [p('image')], out: [p('image'), p('qc')] },
    'nav-qc':            { cat: 'qc', title: 'Navigation QC',     in: [p('telemetry')], out: [p('telemetry'), p('qc')] },
    'gain-normalise':    { cat: 'qc', title: 'Gain normalise',    in: [p('image')], out: [p('image')] },
    'slant-range':       { cat: 'qc', title: 'Slant-range correct', in: [p('image'), p('telemetry')], out: [p('image')] },
    'ping-gap':          { cat: 'qc', title: 'Ping gap check',    in: [p('pings')], out: [p('qc')] },
    // Models
    'sss-detector':      { cat: 'models', title: 'SSS detector',       sub: 'RT-DETR', in: [p('image'), p('telemetry')], out: [p('predictions'), p('image')] },
    'sam-refine':        { cat: 'models', title: 'SAM 2.1 mask refine', in: [p('image'), p('predictions')], out: [p('predictions'), p('image')] },
    'yolo':              { cat: 'models', title: 'Object detector',    sub: 'YOLO v11', in: [p('image')], out: [p('predictions')] },
    'pipeline-tracker':  { cat: 'models', title: 'Pipeline tracker',   in: [p('image'), p('telemetry')], out: [p('predictions')] },
    'debris-classifier': { cat: 'models', title: 'Debris classifier',  in: [p('image'), p('predictions')], out: [p('predictions')] },
    'face-match':        { cat: 'models', title: 'Face match',         in: [p('image')], out: [p('predictions')] },
    'depth-estimator':   { cat: 'models', title: 'Depth estimator',    in: [p('image')], out: [p('image')] },
    'anomaly-scorer':    { cat: 'models', title: 'Anomaly scorer',     in: [p('image'), p('telemetry')], out: [p('predictions')] },
    // Visualization
    'bounding-box':      { cat: 'visualization', title: 'Bounding box', in: [p('image'), p('predictions')], out: [p('image')] },
    'mask-overlay':      { cat: 'visualization', title: 'Mask overlay', in: [p('image'), p('predictions')], out: [p('image')] },
    'mosaic':            { cat: 'visualization', title: 'Mosaic',       in: [p('image'), p('telemetry')], out: [p('image')] },
    'heatmap':           { cat: 'visualization', title: 'Heatmap',      in: [p('predictions')], out: [p('image')] },
    'track-line':        { cat: 'visualization', title: 'Track line',   in: [p('telemetry')], out: [p('image')] },
    'label':             { cat: 'visualization', title: 'Label',        in: [p('image'), p('predictions')], out: [p('image')] },
    'waterfall':         { cat: 'visualization', title: 'Waterfall',    in: [p('pings')], out: [p('image')] },
    // Filters
    'confidence-filter': { cat: 'filters', title: 'Confidence filter', in: [p('predictions')], out: [p('predictions')], params: [{ id: 'min', label: 'Min confidence', value: 0.2, kind: 'number', step: 0.05, min: 0, max: 1 }] },
    'class-filter':      { cat: 'filters', title: 'Class filter',      in: [p('predictions')], out: [p('predictions')] },
    'area-filter':       { cat: 'filters', title: 'Area filter',       in: [p('predictions')], out: [p('predictions')] },
    'region-filter':     { cat: 'filters', title: 'Region filter',     in: [p('predictions'), p('telemetry')], out: [p('predictions')] },
    'dedupe':            { cat: 'filters', title: 'Dedupe',            in: [p('predictions')], out: [p('predictions')] },
    // Outputs
    'candidate-review':  { cat: 'outputs', title: 'Candidate review', in: [p('predictions'), p('telemetry')] },
    'save-result':       { cat: 'outputs', title: 'Save result',      in: [p('predictions')] },
    'webhook':           { cat: 'outputs', title: 'Webhook',          in: [p('predictions')] },
    'geojson-export':    { cat: 'outputs', title: 'GeoJSON export',   in: [p('predictions'), p('telemetry')] },
    'report-pdf':        { cat: 'outputs', title: 'PDF report',       in: [p('image'), p('text')] },
    'event-log':         { cat: 'outputs', title: 'Event log',        in: [p('predictions')] },
    'alert':             { cat: 'outputs', title: 'Alert',            in: [p('predictions')] },
    'stream-out':        { cat: 'outputs', title: 'Stream out',       in: [p('image')] },
    // Utilities
    'delay':             { cat: 'utilities', title: 'Delay', in: [p('image')], out: [p('image')], params: [{ id: 'ms', label: 'Delay (ms)', value: 250, kind: 'number', step: 50, min: 0, max: 5000 }] },
    // LLM / AI text
    'summarise':         { cat: 'llm', title: 'Summarise detections', in: [p('predictions')], out: [p('text')] },
    'describe-image':    { cat: 'llm', title: 'Describe image',       in: [p('image')], out: [p('text')] },
    'classify-text':     { cat: 'llm', title: 'Classify text',        in: [p('text')], out: [p('predictions')] },
    'report-writer':     { cat: 'llm', title: 'Report writer',        in: [p('predictions'), p('telemetry')], out: [p('text')] },
    'ask':               { cat: 'llm', title: 'Ask about results',    in: [p('predictions')], out: [p('text')] },
    'translate':         { cat: 'llm', title: 'Translate',            in: [p('text')], out: [p('text')] },
  };

  /* Saved workflows. Node positions are canvas coordinates. */
  const WORKFLOWS = [
    {
      id: 'subsea-survey', name: 'Subsea survey', kind: 'Object detection', version: 3, published: true,
      nodes: [
        { id: 'n1', type: 'xtf-file',          x: 40,   y: 150 },
        { id: 'n2', type: 'xtf-qc',            x: 296,  y: 250 },
        { id: 'n3', type: 'sss-detector',      x: 552,  y: 110 },
        { id: 'n4', type: 'confidence-filter', x: 808,  y: 10 },
        { id: 'n5', type: 'bounding-box',      x: 1064, y: 60 },
        { id: 'n6', type: 'sam-refine',        x: 808,  y: 250 },
        { id: 'n7', type: 'candidate-review',  x: 1064, y: 290 },
      ],
      edges: [
        ['n1.image', 'n2.image'], ['n1.telemetry', 'n2.telemetry'],
        ['n2.image', 'n3.image'], ['n2.telemetry', 'n3.telemetry'],
        ['n3.predictions', 'n4.predictions'],
        ['n3.image', 'n5.image'], ['n4.predictions', 'n5.predictions'],
        ['n3.image', 'n6.image'], ['n4.predictions', 'n6.predictions'],
        ['n6.predictions', 'n7.predictions'], ['n2.telemetry', 'n7.telemetry'],
      ],
    },
    {
      id: 'vessel-detector', name: 'Vessel detector', kind: 'Object detection', version: 1, published: true,
      nodes: [
        { id: 'n1', type: 'stream-input',      x: 40,  y: 120 },
        { id: 'n2', type: 'yolo',              x: 320, y: 60 },
        { id: 'n3', type: 'confidence-filter', x: 590, y: 60 },
        { id: 'n4', type: 'bounding-box',      x: 860, y: 140 },
        { id: 'n5', type: 'alert',             x: 860, y: 0 },
      ],
      edges: [['n1.image', 'n2.image'], ['n2.predictions', 'n3.predictions'], ['n1.image', 'n4.image'], ['n3.predictions', 'n4.predictions'], ['n3.predictions', 'n5.predictions']],
    },
    {
      id: 'test', name: 'Test', kind: 'Segmentation', version: 0, published: false,
      nodes: [
        { id: 'n1', type: 'image-input',  x: 60,  y: 120 },
        { id: 'n2', type: 'yolo',         x: 330, y: 40 },
        { id: 'n3', type: 'sam-refine',   x: 600, y: 120 },
        { id: 'n4', type: 'mask-overlay', x: 870, y: 120 },
      ],
      edges: [['n1.image', 'n2.image'], ['n1.image', 'n3.image'], ['n2.predictions', 'n3.predictions'], ['n3.image', 'n4.image'], ['n3.predictions', 'n4.predictions']],
    },
  ];

  const MODELS = [
    { name: 'SSS detector',      arch: 'RT-DETR',         version: 'v2.3',      status: 'Deployed' },
    { name: 'SAM 2.1',           arch: 'Segment Anything', version: '2.1 large', status: 'Deployed' },
    { name: 'Object detector',   arch: 'YOLO v11',        version: '11m',       status: 'Deployed' },
    { name: 'Pipeline tracker',  arch: 'U-Net',           version: 'v1.4',      status: 'Deployed' },
    { name: 'Debris classifier', arch: 'ViT-B/16',        version: 'v0.9',      status: 'Training' },
    { name: 'Face match',        arch: 'ArcFace',         version: 'r100',      status: 'Deployed' },
    { name: 'Depth estimator',   arch: 'Depth Anything',  version: 'v2 small',  status: 'Deployed' },
    { name: 'Anomaly scorer',    arch: 'PatchCore',       version: 'v1.1',      status: 'Paused' },
  ];

  // People that face detection looks for. Faces registered on the Faces page are kept on this device (localStorage,
  // airov.faces) and added here, so every page sees them.
  const FACES = [
    { id: 'face-jtan', name: 'J. Tan', note: 'Diver supervisor', added: '12 Nov 2026', seen: 3 },
    { id: 'face-arahman', name: 'A. Rahman', note: 'ROV pilot, Kikeh', added: '2 Dec 2026', seen: 0 },
  ];
  try {
    const removed = JSON.parse(localStorage.getItem('airov.faces.removed') || '[]') || [];
    const added = (JSON.parse(localStorage.getItem('airov.faces') || '[]') || []).filter((f) => f?.id && f?.name);
    FACES.splice(0, FACES.length, ...added, ...FACES.filter((f) => !removed.includes(f.id)));
  } catch {}
  // Registers a person: on top of the list, and kept on this device for the other pages
  function addFace({ name, note = '', photo = null }) {
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const person = { id: `face-${AIROV.uuid().slice(0, 8)}`, name, note, added: today, seen: 0, photo, mine: true };
    FACES.unshift(person);
    try { localStorage.setItem('airov.faces', JSON.stringify([person, ...(JSON.parse(localStorage.getItem('airov.faces') || '[]') || [])])); } catch {}
    return person;
  }

  /* Data sync between sites (Sync page). Each site runs a sync device; folders are shared between devices.
     Angular: SyncService (status$, folders$, devices$, events$). status: 'synced' | 'syncing' | 'paused' | 'error'. */
  const SYNC = {
    device: { name: 'KL operations centre', id: 'UDLPD5O-WVVFFTQ-3M5ZK2A-7RJXH4N-CQ2LBVE-9TSE6GW-PK4D7YA-MHN3XQF', version: 'v2.1.5', started: minutesAgo(27 * 60 + 12) },
    connectivity: {
      mode: 'relayed', relay: true, globalDiscovery: true, localDiscovery: true,
      listen: ['tcp://0.0.0.0:22000', 'quic://0.0.0.0:22000', 'relay://sg-relay-1:22067'],
    },
    devices: [
      { id: 'K7QF2MD-…-A9XP', name: 'Kikeh FPSO', site: 'Sabah, Malaysia', link: 'Relay', status: 'syncing', down: 38.4, up: 1.2, lastSeen: 'now' },
      { id: 'N3VT8RA-…-Q2LM', name: 'Natuna support vessel', site: 'Natuna Sea', link: 'Direct · QUIC', status: 'online', down: 0, up: 0.4, lastSeen: 'now' },
      { id: 'D9HC4WE-…-T7KB', name: 'Donghae survey vessel', site: 'East Sea, South Korea', link: 'Relay', status: 'syncing', down: 12.7, up: 0.3, lastSeen: 'now' },
      { id: '463B873-…-172E', name: 'Aberdeen backup', site: 'Aberdeen, UK', link: '—', status: 'offline', down: 0, up: 0, lastSeen: '2 h ago' },
    ],
    folders: [
      { id: 'recordings', label: 'ROV recordings', path: '/data/airov/recordings', devices: 3, sizeGB: 412, status: 'syncing', progress: 64, rate: 38.4 },
      { id: 'xtf', label: 'XTF survey lines', path: '/data/airov/survey/xtf', devices: 2, sizeGB: 66.4, status: 'syncing', progress: 91, rate: 12.7 },
      { id: 'results', label: 'Vision results', path: '/data/airov/vision/results', devices: 4, sizeGB: 3.8, status: 'synced', progress: 100, rate: 0 },
      { id: 'faces', label: 'Face registry', path: '/data/airov/faces', devices: 4, sizeGB: 0.02, status: 'synced', progress: 100, rate: 0 },
      { id: 'models', label: 'Model weights', path: '/data/airov/models', devices: 2, sizeGB: 8.9, status: 'paused', progress: 37, rate: 0 },
    ],
    // kind: device | folder | system | error. type: the event's name in the sync service's log.
    events: [
      { kind: 'folder', type: 'StateChanged', text: 'XTF survey lines started syncing from Donghae survey vessel', ago: 3 },
      { kind: 'device', type: 'DeviceConnected', text: 'Donghae survey vessel connected through the relay', ago: 4 },
      { kind: 'folder', type: 'FolderCompletion', text: 'Vision results is up to date on every device', ago: 11 },
      { kind: 'error', type: 'FolderErrors', text: 'Model weights paused: not enough free space on Aberdeen backup', ago: 38 },
      { kind: 'device', type: 'DeviceDisconnected', text: 'Aberdeen backup went offline', ago: 121 },
      { kind: 'system', type: 'ListenAddressesChanged', text: 'Listening on 3 addresses (TCP, QUIC and relay)', ago: 1631 },
      { kind: 'system', type: 'Starting', text: 'Sync service started (v2.1.5)', ago: 1632 },
    ],
  };

  window.AIROV = { ...(window.AIROV || {}), STREAMS, PORT_TYPES, CATEGORIES, NODE_TYPES, WORKFLOWS, MODELS, FACES, addFace, SYNC };
})();
