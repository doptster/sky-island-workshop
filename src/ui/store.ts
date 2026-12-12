import type { StationType } from '../sim/stations';

export type Tool = 'select' | 'remove' | StationType;

/** Shared UI state between the Phaser scene and the HTML HUD. */
export class UIStore {
  tool: Tool = 'select';
  speed = 1;
  paused = false;
  selectedId: number | null = null;

  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  setTool(tool: Tool) {
    this.tool = tool;
    if (tool !== 'select') this.selectedId = null;
    this.emit();
  }

  select(id: number | null) {
    this.selectedId = id;
    this.emit();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.paused = false;
    this.emit();
  }

  togglePause() {
    this.paused = !this.paused;
    this.emit();
  }
}
