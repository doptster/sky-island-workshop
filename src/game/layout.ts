/** Canvas size the game is designed for; Phaser scales it to fit the window. */
export const VIEW_W = 960;
export const VIEW_H = 640;
export const TILE = 48;

/** '#' is land. Week 1 has a single starter island. */
export const ISLAND_MAP = [
  '....#######.....',
  '..###########...',
  '.##############.',
  '.##############.',
  '################',
  '################',
  '.##############.',
  '.##############.',
  '..############..',
  '...##########...',
  '.....######.....',
];

export const MAP_W = ISLAND_MAP[0].length;
export const MAP_H = ISLAND_MAP.length;
export const ORIGIN_X = Math.round((VIEW_W - MAP_W * TILE) / 2);
export const ORIGIN_Y = 36;

/** Centre of a tile in canvas pixels. Accepts fractional tiles for moving workers. */
export const tileCenter = (x: number, y: number) => ({
  px: ORIGIN_X + x * TILE + TILE / 2,
  py: ORIGIN_Y + y * TILE + TILE / 2,
});

export const pixelToTile = (px: number, py: number) => ({
  x: Math.floor((px - ORIGIN_X) / TILE),
  y: Math.floor((py - ORIGIN_Y) / TILE),
});
