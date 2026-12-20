// DRUMPOST configuration: screen, flight constants, palettes and the season's
// headline counts. Every other module reads its numbers from here so the
// dossier outline shows one place where the game's scale is declared.

export const VIEW = {
  width: 1280,
  height: 720,
  focal: 620,          // perspective focal length in pixels
  nearPlane: 4,        // metres; polygons closer than this are clipped
  terrainStep: 44,     // metres between heightfield samples
  terrainRadius: 26,   // samples drawn around the aircraft in each direction
};

export const FLIGHT = {
  gravity: 9.81,
  stallKnots: 46,      // below this the nose drops and lift fades
  cruiseKnots: 96,
  maxKnots: 168,
  turnRate: 0.62,      // radians of heading per second at full bank
  pitchRate: 0.55,     // radians of pitch per second at full stick
  rollRate: 2.4,       // radians of bank per second toward the target bank
  maxBank: 1.05,       // radians, about 60 degrees
  maxPitch: 0.62,      // radians, about 36 degrees
  drumLitres: 22,      // fuel in one cargo drum
  burnPerSecond: 0.34, // litres per second at full throttle
  glideSink: 2.1,      // metres per second of sink with no power
};

export const SEASON = {
  valleys: 12,
  sortieKinds: 6,
  sorties: 72,         // 12 valleys x 6 sortie kinds
  aircraft: 5,
  refitSystems: 6,
  refitTiers: 6,
  refits: 36,          // 6 systems x 6 tiers
  stormFronts: 24,     // 12 valleys x 2 front scripts
  damageParts: 18,
  feats: 40,
};

export const SORTIE_KINDS = [
  { id: 'delivery',  name: 'Drum Delivery',    verb: 'Deliver the drums' },
  { id: 'rings',     name: 'Ring Run',         verb: 'Thread the rings on speed' },
  { id: 'lighthouse',name: 'Lighthouse Relief',verb: 'Light the beacons in sequence' },
  { id: 'divert',    name: 'Storm Divert',     verb: 'Beat the front or divert' },
  { id: 'survey',    name: 'Photo Survey',     verb: 'Frame each landmark in its band' },
  { id: 'night',     name: 'Night Beacon',     verb: 'Land by beacon light' },
];

export const PALETTE = {
  ink: '#16202b',
  paper: '#f6ead2',
  panel: 'rgba(18,28,40,0.88)',
  panelEdge: '#d8b25c',
  accent: '#ffb03a',
  good: '#7fe08a',
  bad: '#ff6b5e',
  warn: '#ffd23e',
  skyTop: '#2c4a72',
  skyLow: '#e8a56b',
  gaugeFace: '#101820',
  gaugeNeedle: '#ffb03a',
  gaugeText: '#f6ead2',
};

export const KEYS_HELP =
  'W/S pitch  A/D bank  Q/E rudder  Shift/Ctrl throttle  F flaps  G gear  ' +
  'X burn a drum  1/2 decide  C camera  M chart  P pause  Mouse aim + click';
