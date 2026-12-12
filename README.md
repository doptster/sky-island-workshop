# Sky Island Workshop

A cozy automation game: little robot workers carry parts between machines on a
floating island, building up a factory that eventually builds its own workers.

Built with Phaser 3, TypeScript and Vite.

## Run it

```powershell
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Simulation tests (Vitest) |
| `npm run build` | Type-check and build to `dist/` |

## Controls

| Key | Action |
|---|---|
| `1`–`5` | Pick a machine to build |
| `X` | Remove tool |
| `Esc` / right-click | Back to Select |
| `Space` | Pause |

Click a machine in Select mode to see its status. A red **!** means its output
is full and it needs a Scoot to collect; a grey **?** means it is waiting for input.

## Layout

| Path | Contents |
|---|---|
| `src/sim/` | The simulation: pure TypeScript, no Phaser. Fixed 10 ticks/second, deterministic per seed |
| `src/game/` | Phaser scene: drawing the island, machines and workers; mouse input |
| `src/ui/` | HTML HUD (top bar, toolbar, hint, info panel) and the shared UI state |
| `tests/` | Simulation tests |

Machines, recipes and items are data in `src/sim/stations.ts` and `src/sim/items.ts`.

## Roadmap

- **Week 1 (done):** island grid, placing machines, Scoots hauling items, first production chain
- **Week 2:** orders and the Dock, coins, the remaining stations
- **Week 3:** belts, research tree, Hauler and Tinker bots, Bot Forge
- **Week 4:** offline progress, saving, decorations, sound, tutorial
- **Week 5–6:** balancing, ad SDK hooks, polish, release on CrazyGames and itch.io
