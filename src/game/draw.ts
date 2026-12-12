import type Phaser from 'phaser';
import { ITEMS, type ItemType } from '../sim/items';

type G = Phaser.GameObjects.Graphics;

/** Draw an item icon centred on (x, y) with radius r. Shared by stations and workers. */
export function drawItem(g: G, item: ItemType, x: number, y: number, r: number): void {
  const c = ITEMS[item].color;
  switch (item) {
    case 'scrap': {
      g.fillStyle(0x5f646b, 1);
      g.fillPoints(
        [
          { x: x - r, y: y + r * 0.3 },
          { x: x - r * 0.3, y: y - r },
          { x: x + r * 0.5, y: y - r * 0.6 },
          { x: x + r, y: y + r * 0.4 },
          { x: x + r * 0.1, y: y + r },
        ] as Phaser.Types.Math.Vector2Like[],
        true,
      );
      g.fillStyle(c, 1);
      g.fillPoints(
        [
          { x: x - r * 0.7, y: y + r * 0.2 },
          { x: x - r * 0.2, y: y - r * 0.7 },
          { x: x + r * 0.4, y: y - r * 0.4 },
          { x: x + r * 0.7, y: y + r * 0.3 },
          { x: x + r * 0.05, y: y + r * 0.7 },
        ] as Phaser.Types.Math.Vector2Like[],
        true,
      );
      break;
    }
    case 'plate':
      g.fillStyle(0x4a7a96, 1);
      g.fillRoundedRect(x - r, y - r, r * 2, r * 2, Math.max(1, r * 0.3));
      g.fillStyle(c, 1);
      g.fillRoundedRect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5, Math.max(1, r * 0.2));
      break;
    case 'gear':
      g.fillStyle(0xb07c12, 1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.fillCircle(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85, r * 0.32);
      }
      g.fillStyle(c, 1);
      g.fillCircle(x, y, r * 0.8);
      g.fillStyle(0xb07c12, 1);
      g.fillCircle(x, y, r * 0.3);
      break;
    case 'wire':
      g.lineStyle(Math.max(1.5, r * 0.35), c, 1);
      g.strokeCircle(x, y, r * 0.8);
      g.lineStyle(Math.max(1, r * 0.25), 0x9c3d1c, 1);
      g.strokeCircle(x, y, r * 0.4);
      break;
  }
}

/** Cheap deterministic hash for tile decoration. */
export function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
