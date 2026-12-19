// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Perspective: screen pixels per metre at 1 m ahead of the camera. */
export const FOCAL = 760;

/** How far ahead the ground is drawn, in metres. */
export const VIEW_DISTANCE = 3200;

/** The plane: speeds in m/s, angles in degrees, fuel in percent. */
export const PLANE = {
  /** Stall speed: below this the wing stops flying and the nose drops. */
  stallSpeed: 28,
  /** Cruise speed at throttle 0 and 1. */
  minSpeed: 30,
  maxSpeed: 76,
  /** How fast speed chases its throttle target (per second). */
  speedEase: 0.45,
  /** Pitch limits, degrees. Positive climbs. */
  pitchMin: -14,
  pitchMax: 20,
  /** Bank limits, degrees. */
  bankMax: 62,
  /** How fast bank and pitch ease toward the pilot's input (per second). */
  bankEase: 3.2,
  pitchEase: 2.6,
  /** Sink when slow, m/s per m/s under stall. */
  stallSink: 0.35,
  /** Extra sink while banked (the wing is busy turning, not lifting). */
  bankSink: 0.05,
  /** Fuel drain per second at throttle 0 and 1. */
  fuelDrainMin: 0.22,
  fuelDrainMax: 0.62,
  /** Takeoff roll: speed needed to lift off the strip. */
  liftoffSpeed: 30,
  /** Landing limits: vertical speed and bank at touchdown. */
  maxSinkTouchdown: 5.5,
  maxBankTouchdown: 22,
  maxSpeedTouchdown: 62,
};

/** Ring (target gate) geometry, metres. */
export const RING = { radius: 20, score: 100 };

/** The runway strip, metres. */
export const RUNWAY = { halfWidth: 16, length: 600, score: 400 };

/** Missions: name, seed, ring count, ring altitude band, terrain shape, fuel at start. */
export const MISSIONS = [
  {
    id: 0,
    name: 'Ring Run',
    seed: 1201,
    rings: 8,
    ringAltMin: 70,
    ringAltMax: 170,
    ringSpread: 190,
    ringGap: 480,
    valleyHalf: 9999,
    wallHeight: 0,
    fuel: 100,
    brief: 'Fly all 8 rings, then land on Pine Strip.',
    lake: { x: -380, z: 2600, rx: 240, rz: 200 },
  },
  {
    id: 1,
    name: 'Canyon Run',
    seed: 1202,
    rings: 10,
    ringAltMin: 55,
    ringAltMax: 120,
    ringSpread: 90,
    ringGap: 420,
    valleyHalf: 130,
    wallHeight: 190,
    runwayGap: 1500,
    fuel: 100,
    brief: 'Stay low through the canyon — 10 gates, ceiling 120 m.',
    lake: null,
  },
  {
    id: 2,
    name: 'Island Hop',
    seed: 1203,
    rings: 6,
    ringAltMin: 80,
    ringAltMax: 180,
    ringSpread: 220,
    ringGap: 520,
    valleyHalf: 9999,
    wallHeight: 0,
    fuel: 100,
    brief: 'Six rings, then land at Lake Strip. Refuel and fly home.',
    lake: { x: 420, z: 3750, rx: 300, rz: 260, island: { x: 420, z: 3750, rx: 90, rz: 78 } },
  },
];

/** Score bonuses at landing. */
export const SCORE = {
  ring: 100,
  landing: 400,
  centerlineMax: 100,
  softnessMax: 100,
  fuelPerPoint: 2,
  timeMax: 200,
  timePar: 150,
};

export const PALETTE = {
  backdrop: '#0d1526',
  skyDeep: '#12294f',
  skyTop: '#1c3a6e',
  skyMid: '#5d8fc4',
  skyLow: '#f2b06e',
  horizonGlow: '#ffd9a0',
  sun: '#ffe9b0',
  sunGlow: 'rgba(255, 214, 140, 0.55)',
  mountainFar: '#5b6f96',
  mountainNear: '#3d4f73',
  snow: '#eef3fa',
  fieldA: '#5d8a3c',
  fieldB: '#7fae4e',
  fieldC: '#c9a94f',
  fieldD: '#8a6f3f',
  fieldE: '#4c7a44',
  river: '#4f8fc4',
  riverBank: '#c2a878',
  road: '#9a7f57',
  roadEdge: '#6e5a3c',
  bridge: '#7d6248',
  rock: '#7d6a58',
  rockDark: '#5d4e40',
  towerWood: '#6e5138',
  lighthouseWhite: '#f2ede2',
  lighthouseRed: '#c23b2a',
  balloonRed: '#d84a3a',
  balloonAmber: '#f2a33c',
  balloonBlue: '#3f7fb5',
  houseWallA: '#f3e6c8',
  houseWallB: '#e8cfa5',
  houseWallC: '#d9b48f',
  houseWallD: '#c96f4a',
  roofRed: '#b34a32',
  roofSlate: '#5d6b7a',
  roofBrown: '#7a5230',
  barnRed: '#a83c2a',
  runway: '#3a3f47',
  runwayMark: '#f2f2e8',
  tree: '#2c5230',
  treeTop: '#3d7038',
  pineLight: '#569448',
  cloud: 'rgba(255, 250, 240, 0.92)',
  cloudShade: 'rgba(214, 206, 196, 0.85)',
  planeBody: '#e8542f',
  planeCream: '#f6ead2',
  planeDark: '#2c2f36',
  planeGlass: '#9fd8e8',
  ringNext: '#ffb02e',
  ringNextGlow: 'rgba(255, 176, 46, 0.5)',
  ringDone: '#58d68d',
  hudGlass: 'rgba(10, 18, 30, 0.72)',
  hudFrame: '#8fb8d8',
  hudText: '#eaf4ff',
  hudAmber: '#ffb02e',
  hudGreen: '#58d68d',
  hudRed: '#ff5a4e',
  panel: 'rgba(13, 21, 38, 0.88)',
  text: '#eef1f5',
  muted: '#a8b4c4',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'skyline-run.best';
