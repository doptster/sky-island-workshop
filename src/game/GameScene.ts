import Phaser from 'phaser';
import type { Sim, Station, Worker } from '../sim/sim';
import { ITEM_TYPES, totalCount, type ItemType } from '../sim/items';
import { STATIONS } from '../sim/stations';
import type { UIStore } from '../ui/store';
import { drawItem, hash2 } from './draw';
import { MAP_H, MAP_W, ORIGIN_X, ORIGIN_Y, TILE, VIEW_H, VIEW_W, pixelToTile, tileCenter } from './layout';

/** 10 simulation ticks per second at 1× speed. */
const TICK_MS = 100;
const MAX_STEPS_PER_FRAME = 60;

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const UI_FONT = '"Nunito", "Segoe UI", system-ui, sans-serif';
const RES = Math.min(2, window.devicePixelRatio || 1);

const DEPTH = {
  sky: 0,
  cloudsBack: 1,
  island: 2,
  grid: 3,
  stations: 4,
  overlay: 5,
  bubbles: 6,
  hover: 7,
  workers: 8,
  workerText: 9,
};

interface StationView {
  container: Phaser.GameObjects.Container;
  bubble: Phaser.GameObjects.Text;
  label: Phaser.GameObjects.Text;
}

interface WorkerView {
  gfx: Phaser.GameObjects.Graphics;
  zzz: Phaser.GameObjects.Text;
}

interface Cloud {
  g: Phaser.GameObjects.Graphics;
  speed: number;
}

export class GameScene extends Phaser.Scene {
  private sim!: Sim;
  private ui!: UIStore;
  private acc = 0;

  private stationViews = new Map<number, StationView>();
  private workerViews = new Map<number, WorkerView>();
  private overlay!: Phaser.GameObjects.Graphics;
  private hover!: Phaser.GameObjects.Graphics;
  private ghost!: Phaser.GameObjects.Text;
  private gridGfx!: Phaser.GameObjects.Graphics;
  private clouds: Cloud[] = [];
  private hoverTile: { x: number; y: number } | null = null;

  constructor() {
    super('game');
  }

  init(data: { sim: Sim; ui: UIStore }) {
    this.sim = data.sim;
    this.ui = data.ui;
  }

  create() {
    this.drawSky();
    this.makeClouds();
    this.drawIsland();

    this.gridGfx = this.add.graphics().setDepth(DEPTH.grid).setVisible(false);
    this.drawGrid();
    this.overlay = this.add.graphics().setDepth(DEPTH.overlay);
    this.hover = this.add.graphics().setDepth(DEPTH.hover);
    this.ghost = this.add
      .text(0, 0, '', { fontFamily: EMOJI_FONT, fontSize: '24px', resolution: RES })
      .setOrigin(0.5)
      .setAlpha(0.6)
      .setDepth(DEPTH.hover)
      .setVisible(false);

    this.input.mouse?.disableContextMenu();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.hoverTile = pixelToTile(p.worldX, p.worldY);
    });
    this.input.on('gameout', () => {
      this.hoverTile = null;
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p));

    this.ui.subscribe(() => this.gridGfx.setVisible(this.ui.tool !== 'select'));
  }

  update(time: number, delta: number) {
    if (!this.ui.paused) {
      this.acc += Math.min(delta, 250) * this.ui.speed;
      let steps = 0;
      while (this.acc >= TICK_MS && steps < MAX_STEPS_PER_FRAME) {
        this.sim.step();
        this.acc -= TICK_MS;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
    }
    const alpha = this.ui.paused ? 1 : Phaser.Math.Clamp(this.acc / TICK_MS, 0, 1);

    this.updateClouds(delta);
    this.syncStations();
    this.drawStationOverlays();
    this.syncWorkers(alpha, time);
    this.drawHover();
  }

  // ------------------------------------------------------------- input

  private onPointerDown(p: Phaser.Input.Pointer) {
    if (p.rightButtonDown()) {
      this.ui.setTool('select');
      this.ui.select(null);
      return;
    }
    const t = pixelToTile(p.worldX, p.worldY);
    const tool = this.ui.tool;
    const existing = this.sim.stationAt(t.x, t.y);
    if (tool === 'select') {
      this.ui.select(existing ? existing.id : null);
    } else if (tool === 'remove') {
      if (existing) this.sim.removeStation(existing.id);
    } else if (this.sim.canPlace(t.x, t.y)) {
      const s = this.sim.placeStation(tool, t.x, t.y);
      if (s) this.popIn(s.id);
    }
  }

  private popIn(id: number) {
    this.syncStations();
    const v = this.stationViews.get(id);
    if (!v) return;
    v.container.setScale(0.4);
    this.tweens.add({ targets: v.container, scale: 1, duration: 260, ease: 'Back.Out' });
  }

  // ------------------------------------------------------------ backdrop

  private drawSky() {
    const g = this.add.graphics().setDepth(DEPTH.sky);
    g.fillGradientStyle(0x7cc6f2, 0x7cc6f2, 0xdff3ff, 0xdff3ff, 1);
    g.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  private makeClouds() {
    for (let i = 0; i < 8; i++) {
      const g = this.add.graphics().setDepth(DEPTH.cloudsBack);
      const scale = 0.6 + Math.random() * 0.9;
      g.fillStyle(0xffffff, 0.55 + Math.random() * 0.3);
      g.fillEllipse(0, 0, 90 * scale, 34 * scale);
      g.fillEllipse(-30 * scale, 6 * scale, 60 * scale, 26 * scale);
      g.fillEllipse(32 * scale, 5 * scale, 70 * scale, 28 * scale);
      g.fillEllipse(6 * scale, -12 * scale, 50 * scale, 30 * scale);
      g.setPosition(Math.random() * VIEW_W, 20 + Math.random() * (VIEW_H - 40));
      this.clouds.push({ g, speed: 6 + Math.random() * 10 });
    }
  }

  private updateClouds(delta: number) {
    for (const c of this.clouds) {
      c.g.x += (c.speed * delta) / 1000;
      if (c.g.x > VIEW_W + 80) {
        c.g.x = -80;
        c.g.y = 20 + Math.random() * (VIEW_H - 40);
      }
    }
  }

  private drawIsland() {
    const g = this.add.graphics().setDepth(DEPTH.island);
    const land = (x: number, y: number) => this.sim.isLand(x, y);

    // Cliffs and hanging rocks first, so the grass sits on top.
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (!land(x, y) || land(x, y + 1)) continue;
        const px = ORIGIN_X + x * TILE;
        const py = ORIGIN_Y + (y + 1) * TILE;
        g.fillStyle(0xa47148, 1);
        g.fillRect(px, py, TILE, 14);
        g.fillStyle(0x7c5234, 1);
        g.fillRect(px, py + 10, TILE, 8);
        const h = hash2(x, y);
        const tipX = px + 10 + (h % 28);
        const len = 10 + (h % 22);
        g.fillTriangle(tipX - 9, py + 17, tipX + 9, py + 17, tipX, py + 17 + len);
      }
    }

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (!land(x, y)) continue;
        const px = ORIGIN_X + x * TILE;
        const py = ORIGIN_Y + y * TILE;
        g.fillStyle((x + y) % 2 ? 0x9bd67e : 0x93ce76, 1);
        g.fillRect(px, py, TILE, TILE);

        // Darker rim on edges that face the sky.
        g.fillStyle(0x6fae5a, 1);
        if (!land(x - 1, y)) g.fillRect(px, py, 4, TILE);
        if (!land(x + 1, y)) g.fillRect(px + TILE - 4, py, 4, TILE);
        if (!land(x, y - 1)) g.fillRect(px, py, TILE, 4);
        if (!land(x, y + 1)) g.fillRect(px, py + TILE - 4, TILE, 4);

        const h = hash2(x, y);
        if (h % 7 === 0) {
          g.fillStyle(h % 2 ? 0xffffff : 0xff9ebb, 1);
          g.fillCircle(px + 10 + (h % 26), py + 10 + ((h >>> 5) % 26), 2.5);
        } else if (h % 5 === 0) {
          const tx = px + 10 + (h % 26);
          const ty = py + 14 + ((h >>> 5) % 22);
          g.fillStyle(0x76b95f, 1);
          g.fillTriangle(tx - 4, ty, tx - 1, ty - 7, tx + 1, ty);
          g.fillTriangle(tx, ty, tx + 3, ty - 6, tx + 5, ty);
        }
      }
    }
  }

  private drawGrid() {
    const g = this.gridGfx;
    g.lineStyle(1, 0xffffff, 0.35);
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (!this.sim.isLand(x, y)) continue;
        g.strokeRect(ORIGIN_X + x * TILE + 0.5, ORIGIN_Y + y * TILE + 0.5, TILE - 1, TILE - 1);
      }
    }
  }

  // ------------------------------------------------------------ stations

  private syncStations() {
    const alive = new Set<number>();
    for (const s of this.sim.stations) {
      alive.add(s.id);
      if (!this.stationViews.has(s.id)) this.stationViews.set(s.id, this.makeStationView(s));
    }
    for (const [id, v] of this.stationViews) {
      if (alive.has(id)) continue;
      v.container.destroy();
      v.bubble.destroy();
      v.label.destroy();
      this.stationViews.delete(id);
      if (this.ui.selectedId === id) this.ui.select(null);
    }
  }

  private makeStationView(s: Station): StationView {
    const def = STATIONS[s.type];
    const { px, py } = tileCenter(s.x, s.y);
    const bg = this.add.graphics();
    bg.fillStyle(0x000000, 0.18);
    bg.fillRoundedRect(-20, -17, 42, 42, 10);
    bg.fillStyle(Phaser.Display.Color.ValueToColor(def.color).darken(25).color, 1);
    bg.fillRoundedRect(-21, -21, 42, 42, 10);
    bg.fillStyle(def.color, 1);
    bg.fillRoundedRect(-21, -21, 42, 38, 10);
    bg.fillStyle(0xffffff, 0.18);
    bg.fillRoundedRect(-17, -18, 34, 10, 5);
    const icon = this.add
      .text(0, -2, def.icon, { fontFamily: EMOJI_FONT, fontSize: '22px', resolution: RES })
      .setOrigin(0.5);
    const container = this.add.container(px, py, [bg, icon]).setDepth(DEPTH.stations);

    const bubble = this.add
      .text(px + 17, py - 18, '', {
        fontFamily: UI_FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: RES,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.bubbles);
    const label = this.add
      .text(px + 14, py + 15, '', {
        fontFamily: UI_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#5b3d1f',
        strokeThickness: 3,
        resolution: RES,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.bubbles);
    return { container, bubble, label };
  }

  private drawStationOverlays() {
    const g = this.overlay;
    g.clear();
    for (const s of this.sim.stations) {
      const v = this.stationViews.get(s.id);
      if (!v) continue;
      const def = STATIONS[s.type];
      const { px, py } = tileCenter(s.x, s.y);

      if (this.ui.selectedId === s.id) {
        g.lineStyle(3, 0xffe066, 1);
        g.strokeRoundedRect(px - 24, py - 24, 48, 48, 12);
      }

      if (def.storageCap !== undefined) {
        const n = totalCount(s.input);
        v.label.setText(n ? String(n) : '');
        v.bubble.setText('');
        continue;
      }

      const r = def.recipe!;
      if (s.working) {
        g.fillStyle(0x000000, 0.3);
        g.fillRoundedRect(px - 17, py + 12, 34, 5, 2);
        g.fillStyle(s.status === 'blocked' ? 0xef476f : 0x7bd389, 1);
        g.fillRoundedRect(px - 17, py + 12, Math.max(2, (34 * s.progress) / r.ticks), 5, 2);
      }

      // Finished items waiting for pickup, in a row above the machine.
      const outs = expand(s.output);
      outs.slice(0, 4).forEach((item, i) => drawItem(g, item, px - 12 + i * 8, py - 27, 4));
      // Delivered inputs, stacked down the left side.
      const ins = expand(s.input);
      ins.slice(0, 4).forEach((item, i) => drawItem(g, item, px - 27, py - 12 + i * 8, 3.5));

      const needsInput = Object.keys(r.inputs).length > 0;
      if (s.status === 'blocked') {
        g.fillStyle(0xef476f, 1);
        g.fillCircle(px + 17, py - 18, 8);
        v.bubble.setText('!');
      } else if (s.status === 'waiting' && needsInput) {
        g.fillStyle(0x8d99ae, 1);
        g.fillCircle(px + 17, py - 18, 8);
        v.bubble.setText('?');
      } else {
        v.bubble.setText('');
      }
    }
  }

  // ------------------------------------------------------------- workers

  private syncWorkers(alpha: number, time: number) {
    for (const w of this.sim.workers) {
      let v = this.workerViews.get(w.id);
      if (!v) {
        v = {
          gfx: this.add.graphics().setDepth(DEPTH.workers),
          zzz: this.add
            .text(0, 0, 'z', {
              fontFamily: UI_FONT,
              fontSize: '13px',
              fontStyle: 'bold',
              color: '#3d5a80',
              resolution: RES,
            })
            .setOrigin(0.5)
            .setDepth(DEPTH.workerText),
        };
        this.workerViews.set(w.id, v);
      }
      this.drawWorker(v, w, alpha, time);
    }
  }

  private drawWorker(v: WorkerView, w: Worker, alpha: number, time: number) {
    const x = Phaser.Math.Linear(w.prevX, w.x, alpha);
    const y = Phaser.Math.Linear(w.prevY, w.y, alpha);
    const { px, py } = tileCenter(x, y);
    const moving = w.x !== w.prevX || w.y !== w.prevY;
    const sleepy = w.idleTicks > 60;
    const bob = moving ? Math.abs(Math.sin(time / 80 + w.id)) * 4 : Math.sin(time / 500 + w.id) * 1.2;
    const by = py - bob;
    const f = w.facing;
    const g = v.gfx;
    g.clear();

    g.fillStyle(0x000000, 0.16);
    g.fillEllipse(px, py + 15, 26, 8);

    // Antenna
    g.lineStyle(2, 0x3d5a80, 1);
    g.lineBetween(px, by - 11, px + 3 * f, by - 19);
    g.fillStyle(w.carrying ? 0x7bd389 : 0xffd166, 1);
    g.fillCircle(px + 3 * f, by - 20, 3);

    // Wheels
    g.fillStyle(0x3d5a80, 1);
    g.fillCircle(px - 6, by + 12, 3.5);
    g.fillCircle(px + 6, by + 12, 3.5);

    // Body and face screen
    g.fillStyle(0x3d5a80, 1);
    g.fillRoundedRect(px - 13, by - 12, 26, 24, 8);
    g.fillStyle(0x7ed6c1, 1);
    g.fillRoundedRect(px - 11, by - 10, 22, 20, 7);
    g.fillStyle(0x24344d, 1);
    g.fillRoundedRect(px - 8, by - 7, 16, 9, 3);
    g.fillStyle(0x9ff7e8, 1);
    if (sleepy) {
      g.fillRect(px - 5 + f, by - 3, 4, 1.5);
      g.fillRect(px + 1 + f, by - 3, 4, 1.5);
    } else {
      g.fillCircle(px - 3 + f * 1.5, by - 3, 2);
      g.fillCircle(px + 3 + f * 1.5, by - 3, 2);
    }

    // Arms up and the item held overhead while carrying.
    if (w.carrying) {
      g.lineStyle(2, 0x3d5a80, 1);
      g.lineBetween(px - 11, by, px - 8, by - 20);
      g.lineBetween(px + 11, by, px + 8, by - 20);
      drawItem(g, w.carrying as ItemType, px, by - 25, 7);
    }

    v.zzz.setVisible(sleepy);
    if (sleepy) {
      const t = (time / 1200 + w.id * 0.37) % 1;
      v.zzz.setPosition(px + 12 + t * 6, by - 16 - t * 14).setAlpha(1 - t);
    }
  }

  // -------------------------------------------------------------- hover

  private drawHover() {
    const g = this.hover;
    g.clear();
    this.ghost.setVisible(false);
    const t = this.hoverTile;
    if (!t || !this.sim.inBounds(t.x, t.y)) {
      this.input.setDefaultCursor('default');
      return;
    }
    const tool = this.ui.tool;
    const existing = this.sim.stationAt(t.x, t.y);
    const { px, py } = tileCenter(t.x, t.y);
    const rect = () => g.strokeRoundedRect(px - 23, py - 23, 46, 46, 10);

    if (tool === 'select') {
      if (existing) {
        g.lineStyle(2, 0xffffff, 0.9);
        rect();
      }
      this.input.setDefaultCursor(existing ? 'pointer' : 'default');
    } else if (tool === 'remove') {
      if (existing) {
        g.lineStyle(3, 0xef476f, 1);
        rect();
      }
      this.input.setDefaultCursor(existing ? 'pointer' : 'not-allowed');
    } else {
      if (!this.sim.isLand(t.x, t.y)) {
        this.input.setDefaultCursor('not-allowed');
        return;
      }
      const ok = this.sim.canPlace(t.x, t.y);
      g.lineStyle(3, ok ? 0x7bd389 : 0xef476f, 1);
      rect();
      if (ok) {
        this.ghost.setText(STATIONS[tool].icon).setPosition(px, py - 2).setVisible(true);
      }
      this.input.setDefaultCursor(ok ? 'pointer' : 'not-allowed');
    }
  }
}

function expand(c: Record<ItemType, number>): ItemType[] {
  const out: ItemType[] = [];
  for (const t of ITEM_TYPES) for (let i = 0; i < c[t]; i++) out.push(t);
  return out;
}
