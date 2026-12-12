import { ITEM_TYPES, emptyCounts, totalCount, type ItemCounts, type ItemType } from './items';
import { STATIONS, type StationType } from './stations';

/**
 * The factory simulation. Pure TypeScript, no Phaser: it advances in fixed
 * ticks (10 per second) and is deterministic for a given seed and sequence of
 * player actions, which keeps it testable and makes saves/leaderboards fair.
 */

export interface Point {
  x: number;
  y: number;
}

export type StationStatus = 'working' | 'waiting' | 'blocked' | 'storage';

export interface Station {
  id: number;
  type: StationType;
  x: number;
  y: number;
  /** Items delivered and ready to be consumed (or stored, for a crate). */
  input: ItemCounts;
  /** Finished items waiting for pickup. */
  output: ItemCounts;
  /** Deliveries a worker has promised but not yet dropped off. */
  incoming: ItemCounts;
  /** Output items a worker has claimed but not yet picked up. */
  reservedOut: ItemCounts;
  progress: number;
  working: boolean;
  status: StationStatus;
  produced: number;
}

export type WorkerState = 'idle' | 'toSource' | 'toDest';

export interface Job {
  /** -1 when the worker is already holding the item. */
  sourceId: number;
  destId: number;
  item: ItemType;
}

export interface Worker {
  id: number;
  kind: 'scoot';
  x: number;
  y: number;
  /** Position at the previous tick, for smooth rendering between ticks. */
  prevX: number;
  prevY: number;
  path: Point[];
  state: WorkerState;
  job: Job | null;
  carrying: ItemType | null;
  /** Tiles per tick. */
  speed: number;
  facing: 1 | -1;
  idleTicks: number;
  retryAt: number;
  delivered: number;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Extra cost so workers only use storage when no machine wants the item. */
const STORAGE_PENALTY = 1000;
/** How many candidate jobs a worker tries to path to before giving up. */
const MAX_JOB_TRIES = 6;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const manhattan = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export class Sim {
  readonly width: number;
  readonly height: number;
  tick = 0;
  readonly stations: Station[] = [];
  readonly workers: Worker[] = [];

  private readonly land: boolean[];
  private readonly grid: (Station | null)[];
  private readonly byId = new Map<number, Station>();
  private nextId = 1;
  private readonly rand: () => number;

  constructor(map: string[], seed = 1) {
    this.height = map.length;
    this.width = Math.max(...map.map((row) => row.length));
    this.land = new Array(this.width * this.height).fill(false);
    this.grid = new Array(this.width * this.height).fill(null);
    map.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) this.land[y * this.width + x] = row[x] === '#';
    });
    this.rand = mulberry32(seed);
  }

  // ---------------------------------------------------------------- queries

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  isLand(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.land[y * this.width + x];
  }

  stationAt(x: number, y: number): Station | null {
    return this.inBounds(x, y) ? this.grid[y * this.width + x] : null;
  }

  getStation(id: number): Station | undefined {
    return this.byId.get(id);
  }

  canPlace(x: number, y: number): boolean {
    return this.isLand(x, y) && !this.stationAt(x, y);
  }

  isWalkable(x: number, y: number): boolean {
    return this.isLand(x, y) && !this.stationAt(x, y);
  }

  /** Total items across all storage crates. */
  stock(): ItemCounts {
    const c = emptyCounts();
    for (const s of this.stations) {
      if (STATIONS[s.type].storageCap === undefined) continue;
      for (const t of ITEM_TYPES) c[t] += s.input[t];
    }
    return c;
  }

  // ---------------------------------------------------------------- actions

  placeStation(type: StationType, x: number, y: number): Station | null {
    if (!this.canPlace(x, y)) return null;
    const s: Station = {
      id: this.nextId++,
      type,
      x,
      y,
      input: emptyCounts(),
      output: emptyCounts(),
      incoming: emptyCounts(),
      reservedOut: emptyCounts(),
      progress: 0,
      working: false,
      status: STATIONS[type].storageCap !== undefined ? 'storage' : 'waiting',
      produced: 0,
    };
    this.stations.push(s);
    this.byId.set(s.id, s);
    this.grid[y * this.width + x] = s;
    return s;
  }

  removeStation(id: number): boolean {
    const s = this.byId.get(id);
    if (!s) return false;
    this.byId.delete(id);
    this.stations.splice(this.stations.indexOf(s), 1);
    this.grid[s.y * this.width + s.x] = null;

    // Cancel jobs that pointed at it, releasing the reservations on the other end.
    for (const w of this.workers) {
      const job = w.job;
      if (!job || (job.sourceId !== id && job.destId !== id)) continue;
      if (w.state === 'toSource') {
        if (job.sourceId === id) this.release(this.byId.get(job.destId), 'incoming', job.item);
        else this.release(this.byId.get(job.sourceId), 'reservedOut', job.item);
      } else if (job.destId !== id) {
        // Already holding the item and the destination still stands: carry on.
        continue;
      }
      // A removed destination while carrying: keep the item and find a new home.
      w.job = null;
      w.state = 'idle';
      w.path = [];
    }
    return true;
  }

  addWorker(x: number, y: number): Worker {
    const w: Worker = {
      id: this.nextId++,
      kind: 'scoot',
      x,
      y,
      prevX: x,
      prevY: y,
      path: [],
      state: 'idle',
      job: null,
      carrying: null,
      speed: 0.15,
      facing: 1,
      idleTicks: 0,
      retryAt: 0,
      delivered: 0,
    };
    this.workers.push(w);
    return w;
  }

  /** A walkable tile, searching outward from (x, y). */
  findFreeTile(x: number, y: number): Point | null {
    const seen = new Set<number>([y * this.width + x]);
    const queue: Point[] = [{ x, y }];
    while (queue.length) {
      const p = queue.shift()!;
      if (this.isWalkable(p.x, p.y)) return p;
      for (const [dx, dy] of DIRS) {
        const n = { x: p.x + dx, y: p.y + dy };
        const k = n.y * this.width + n.x;
        if (!this.inBounds(n.x, n.y) || seen.has(k)) continue;
        seen.add(k);
        queue.push(n);
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ tick

  step(): void {
    this.tick++;
    for (const s of this.stations) this.stepStation(s);
    for (const w of this.workers) this.stepWorker(w);
  }

  private stepStation(s: Station): void {
    const def = STATIONS[s.type];
    const r = def.recipe;
    if (!r) {
      s.status = 'storage';
      return;
    }
    if (!s.working) {
      for (const [item, n] of Object.entries(r.inputs) as [ItemType, number][]) {
        if (s.input[item] < n) {
          s.status = 'waiting';
          return;
        }
      }
      for (const [item, n] of Object.entries(r.inputs) as [ItemType, number][]) s.input[item] -= n;
      s.working = true;
      s.progress = 0;
    }
    if (s.progress < r.ticks) s.progress++;
    if (s.progress < r.ticks) {
      s.status = 'working';
      return;
    }
    const outs = Object.entries(r.outputs) as [ItemType, number][];
    if (outs.some(([item, n]) => s.output[item] + n > def.outputCap)) {
      s.status = 'blocked';
      return;
    }
    for (const [item, n] of outs) s.output[item] += n;
    s.working = false;
    s.progress = 0;
    s.produced++;
    s.status = 'working';
  }

  private stepWorker(w: Worker): void {
    w.prevX = w.x;
    w.prevY = w.y;
    if (w.state === 'idle' && !w.carrying && w.path.length === 0) w.idleTicks++;
    else w.idleTicks = 0;

    if (w.path.length > 0) {
      this.move(w);
      if (w.path.length > 0) return;
    }
    if (w.state === 'toSource') this.arriveAtSource(w);
    else if (w.state === 'toDest') this.arriveAtDest(w);
    else this.think(w);
  }

  private move(w: Worker): void {
    const t = w.path[0];
    if (!this.isWalkable(t.x, t.y)) {
      this.repath(w);
      return;
    }
    const dx = t.x - w.x;
    const dy = t.y - w.y;
    const d = Math.hypot(dx, dy);
    if (dx !== 0) w.facing = dx > 0 ? 1 : -1;
    if (d <= w.speed) {
      w.x = t.x;
      w.y = t.y;
      w.path.shift();
    } else {
      w.x += (dx / d) * w.speed;
      w.y += (dy / d) * w.speed;
    }
  }

  private repath(w: Worker): void {
    const goalId = w.state === 'toSource' ? w.job?.sourceId : w.state === 'toDest' ? w.job?.destId : undefined;
    const goal = goalId === undefined ? undefined : this.byId.get(goalId);
    const path = goal ? this.pathToStation(this.tileOf(w), goal) : null;
    if (path) w.path = path;
    else this.abortJob(w);
  }

  private think(w: Worker): void {
    if (this.tick < w.retryAt) return;
    if (w.carrying) {
      if (!this.assignDelivery(w)) w.retryAt = this.tick + 10;
      return;
    }
    if (this.assignJob(w)) return;
    w.retryAt = this.tick + 5;
    // Nothing to do: potter about now and then.
    if (this.rand() < 0.2) {
      const from = this.tileOf(w);
      const options = DIRS.map(([dx, dy]) => ({ x: from.x + dx, y: from.y + dy })).filter((p) =>
        this.isWalkable(p.x, p.y),
      );
      if (options.length) w.path = [options[Math.floor(this.rand() * options.length)]];
    }
  }

  private assignJob(w: Worker): boolean {
    const from = this.tileOf(w);
    const candidates: { src: Station; dst: Station; item: ItemType; score: number }[] = [];
    for (const src of this.stations) {
      for (const item of ITEM_TYPES) {
        if (src.output[item] - src.reservedOut[item] <= 0) continue;
        for (const dst of this.stations) {
          if (dst === src || !this.accepts(dst, item)) continue;
          const penalty = STATIONS[dst.type].storageCap !== undefined ? STORAGE_PENALTY : 0;
          candidates.push({ src, dst, item, score: manhattan(from, src) + manhattan(src, dst) + penalty });
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const c of candidates.slice(0, MAX_JOB_TRIES)) {
      const path = this.pathToStation(from, c.src);
      if (!path) continue;
      c.src.reservedOut[c.item]++;
      c.dst.incoming[c.item]++;
      w.job = { sourceId: c.src.id, destId: c.dst.id, item: c.item };
      w.state = 'toSource';
      w.path = path;
      return true;
    }
    return false;
  }

  private assignDelivery(w: Worker): boolean {
    const item = w.carrying!;
    const from = this.tileOf(w);
    const candidates = this.stations
      .filter((d) => this.accepts(d, item))
      .map((d) => ({
        d,
        score: manhattan(from, d) + (STATIONS[d.type].storageCap !== undefined ? STORAGE_PENALTY : 0),
      }))
      .sort((a, b) => a.score - b.score);
    for (const { d } of candidates.slice(0, MAX_JOB_TRIES)) {
      const path = this.pathToStation(from, d);
      if (!path) continue;
      d.incoming[item]++;
      w.job = { sourceId: -1, destId: d.id, item };
      w.state = 'toDest';
      w.path = path;
      return true;
    }
    return false;
  }

  private arriveAtSource(w: Worker): void {
    const job = w.job!;
    const src = this.byId.get(job.sourceId);
    const dst = this.byId.get(job.destId);
    if (!src || !dst || src.output[job.item] <= 0) {
      this.abortJob(w);
      return;
    }
    src.output[job.item]--;
    src.reservedOut[job.item]--;
    w.carrying = job.item;
    w.state = 'toDest';
    const path = this.pathToStation(this.tileOf(w), dst);
    if (path) {
      w.path = path;
    } else {
      // Holding the item now; drop the plan and look for another destination.
      this.release(dst, 'incoming', job.item);
      w.job = null;
      w.state = 'idle';
    }
  }

  private arriveAtDest(w: Worker): void {
    const job = w.job!;
    const dst = this.byId.get(job.destId);
    w.job = null;
    w.state = 'idle';
    if (!dst) return; // keep carrying; think() finds a new home
    dst.input[job.item]++;
    dst.incoming[job.item]--;
    w.carrying = null;
    w.delivered++;
  }

  private abortJob(w: Worker): void {
    const job = w.job;
    if (job) {
      if (w.state === 'toSource') this.release(this.byId.get(job.sourceId), 'reservedOut', job.item);
      this.release(this.byId.get(job.destId), 'incoming', job.item);
    }
    w.job = null;
    w.state = 'idle';
    w.path = [];
    w.retryAt = this.tick + 10;
  }

  private release(s: Station | undefined, field: 'incoming' | 'reservedOut', item: ItemType): void {
    if (s && s[field][item] > 0) s[field][item]--;
  }

  private accepts(s: Station, item: ItemType): boolean {
    const def = STATIONS[s.type];
    if (def.storageCap !== undefined) return totalCount(s.input) + totalCount(s.incoming) < def.storageCap;
    const need = def.recipe?.inputs[item];
    if (!need) return false;
    return s.input[item] + s.incoming[item] < def.inputCap;
  }

  private tileOf(w: Worker): Point {
    return { x: Math.round(w.x), y: Math.round(w.y) };
  }

  /**
   * Shortest walkable route from `from` to a tile next to the station.
   * Returns [] when already there, or null when unreachable.
   */
  pathToStation(from: Point, s: Station): Point[] | null {
    if (manhattan(from, s) === 1) return [];
    const W = this.width;
    const prev = new Map<number, number>();
    const startKey = from.y * W + from.x;
    prev.set(startKey, -1);
    const queue: Point[] = [from];
    while (queue.length) {
      const p = queue.shift()!;
      for (const [dx, dy] of DIRS) {
        const n = { x: p.x + dx, y: p.y + dy };
        const k = n.y * W + n.x;
        if (prev.has(k) || !this.isWalkable(n.x, n.y)) continue;
        prev.set(k, p.y * W + p.x);
        if (manhattan(n, s) === 1) {
          const path: Point[] = [];
          for (let c = k; c !== startKey; c = prev.get(c)!) path.unshift({ x: c % W, y: Math.floor(c / W) });
          return path;
        }
        queue.push(n);
      }
    }
    return null;
  }
}
