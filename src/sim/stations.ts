import type { ItemType } from './items';

export const STATION_TYPES = ['scrapPile', 'smelter', 'cutter', 'wireSpool', 'crate'] as const;
export type StationType = (typeof STATION_TYPES)[number];

export interface Recipe {
  inputs: Partial<Record<ItemType, number>>;
  outputs: Partial<Record<ItemType, number>>;
  /** Simulation ticks (10 per second) to finish one batch. */
  ticks: number;
}

export interface StationDef {
  name: string;
  icon: string;
  color: number;
  description: string;
  recipe?: Recipe;
  /** Set for storage stations: how many items they hold in total. */
  storageCap?: number;
  /** Max items of each input type held (including deliveries on the way). */
  inputCap: number;
  /** Max items of each output type waiting to be picked up. */
  outputCap: number;
}

export const STATIONS: Record<StationType, StationDef> = {
  scrapPile: {
    name: 'Scrap Pile',
    icon: '🔩',
    color: 0x8d8f99,
    description: 'Slowly digs up Scrap. Never runs out.',
    recipe: { inputs: {}, outputs: { scrap: 1 }, ticks: 30 },
    inputCap: 0,
    outputCap: 3,
  },
  smelter: {
    name: 'Smelter',
    icon: '🔥',
    color: 0xe07a5f,
    description: 'Scrap → Metal Plate',
    recipe: { inputs: { scrap: 1 }, outputs: { plate: 1 }, ticks: 25 },
    inputCap: 3,
    outputCap: 3,
  },
  cutter: {
    name: 'Cutter',
    icon: '⚙️',
    color: 0x6d9dc5,
    description: 'Metal Plate → 2 Gears',
    recipe: { inputs: { plate: 1 }, outputs: { gear: 2 }, ticks: 30 },
    inputCap: 3,
    outputCap: 4,
  },
  wireSpool: {
    name: 'Wire Spool',
    icon: '🧵',
    color: 0xb5838d,
    description: 'Scrap → Wire',
    recipe: { inputs: { scrap: 1 }, outputs: { wire: 1 }, ticks: 20 },
    inputCap: 3,
    outputCap: 3,
  },
  crate: {
    name: 'Storage Crate',
    icon: '📦',
    color: 0xc89f6b,
    description: 'Scoots bring spare items here.',
    storageCap: 60,
    inputCap: 0,
    outputCap: 0,
  },
};
