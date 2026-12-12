import Phaser from 'phaser';
import './style.css';
import { Sim } from './sim/sim';
import { GameScene } from './game/GameScene';
import { ISLAND_MAP, VIEW_H, VIEW_W } from './game/layout';
import { UIStore } from './ui/store';
import { mountHud } from './ui/hud';

// Starter island: a scrap pile, a crate and two Scoots. The player adds the rest.
const sim = new Sim(ISLAND_MAP, 42);
sim.placeStation('scrapPile', 4, 5);
sim.placeStation('crate', 11, 5);
sim.addWorker(6, 4);
sim.addWorker(6, 6);

const ui = new UIStore();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#bfe3f5',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: VIEW_W,
    height: VIEW_H,
  },
  scene: [],
});
game.scene.add('game', GameScene, true, { sim, ui });

mountHud(sim, ui);

// The HUD changes how much room the canvas has (hint text wraps, toolbar
// reflows), so refit the game whenever its container changes size.
new ResizeObserver(() => game.scale.refresh()).observe(document.getElementById('game')!);

if (import.meta.env.DEV) {
  // Handy for poking at the simulation from the browser console.
  Object.assign(window, { sim, ui, game });
}
