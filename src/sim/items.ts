export const ITEM_TYPES = ['scrap', 'plate', 'gear', 'wire'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export type ItemCounts = Record<ItemType, number>;

export interface ItemDef {
  name: string;
  /** Colour used by both the canvas and the HUD. */
  color: number;
}

export const ITEMS: Record<ItemType, ItemDef> = {
  scrap: { name: 'Scrap', color: 0x9aa0a6 },
  plate: { name: 'Metal Plate', color: 0x8ecae6 },
  gear: { name: 'Gear', color: 0xf2b134 },
  wire: { name: 'Wire', color: 0xd9643a },
};

export const emptyCounts = (): ItemCounts => ({ scrap: 0, plate: 0, gear: 0, wire: 0 });

export const totalCount = (c: ItemCounts): number =>
  ITEM_TYPES.reduce((sum, t) => sum + c[t], 0);
