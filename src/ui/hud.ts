import type { Sim } from '../sim/sim';
import { ITEMS, ITEM_TYPES, type ItemType } from '../sim/items';
import { STATIONS, STATION_TYPES, type StationType } from '../sim/stations';
import type { Tool, UIStore } from './store';

const MAX_SCOOTS = 8;

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

const STATUS_TEXT = {
  working: 'Working',
  waiting: 'Waiting for input',
  blocked: 'Output full: needs a Scoot to collect',
  storage: 'Storing items',
} as const;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function itemChip(item: ItemType, count: number): HTMLElement {
  return el('span', { className: 'chip', title: ITEMS[item].name }, [
    el('span', { className: `swatch swatch-${item}` }),
    `${count}`,
  ]);
}

function recipeText(type: StationType): string {
  const r = STATIONS[type].recipe;
  if (!r) return 'Storage';
  const side = (m: Partial<Record<ItemType, number>>) =>
    (Object.entries(m) as [ItemType, number][]).map(([i, n]) => (n > 1 ? `${n} ${ITEMS[i].name}s` : ITEMS[i].name)).join(' + ');
  const ins = side(r.inputs);
  return ins ? `${ins} → ${side(r.outputs)}` : `→ ${side(r.outputs)}`;
}

/** The HTML parts of the game: top bar, toolbar, hint line and info panel. */
export function mountHud(sim: Sim, ui: UIStore): void {
  const stockEl = document.querySelector<HTMLElement>('#stock')!;
  const speedEl = document.querySelector<HTMLElement>('#speed')!;
  const toolbarEl = document.querySelector<HTMLElement>('#toolbar')!;
  const hintEl = document.querySelector<HTMLElement>('#hint')!;
  const infoEl = document.querySelector<HTMLElement>('#info')!;

  // Item colours come from the sim data so the canvas and HUD always match.
  const style = document.createElement('style');
  style.textContent = ITEM_TYPES.map((t) => `.swatch-${t}{background:${hex(ITEMS[t].color)}}`).join('\n');
  document.head.append(style);

  // ---- speed controls
  const pauseBtn = el('button', { className: 'speed-btn', title: 'Pause (Space)', textContent: '⏸' });
  pauseBtn.onclick = () => ui.togglePause();
  const speedBtns = [1, 2, 4].map((s) => {
    const b = el('button', { className: 'speed-btn', textContent: `${s}×`, title: `${s}× speed` });
    b.onclick = () => ui.setSpeed(s);
    return { s, b };
  });
  speedEl.append(pauseBtn, ...speedBtns.map((x) => x.b));

  // ---- toolbar
  type ToolDef = { tool: Tool; icon: string; name: string; sub: string; key: string };
  const toolDefs: ToolDef[] = [
    { tool: 'select', icon: '👆', name: 'Select', sub: 'Inspect machines', key: 'Esc' },
    ...STATION_TYPES.map((t, i) => ({
      tool: t,
      icon: STATIONS[t].icon,
      name: STATIONS[t].name,
      sub: recipeText(t),
      key: String(i + 1),
    })),
    { tool: 'remove', icon: '🧹', name: 'Remove', sub: 'Clear a tile', key: 'X' },
  ];
  const toolBtns = toolDefs.map((d) => {
    const b = el('button', { className: 'tool', title: `${d.name} (${d.key})` }, [
      el('span', { className: 'tool-icon', textContent: d.icon }),
      el('span', { className: 'tool-text' }, [
        el('span', { className: 'tool-name', textContent: d.name }),
        el('span', { className: 'tool-sub', textContent: d.sub }),
      ]),
      el('kbd', { textContent: d.key }),
    ]);
    b.onclick = () => ui.setTool(ui.tool === d.tool ? 'select' : d.tool);
    return { d, b };
  });
  const scootBtn = el('button', { className: 'tool tool-scoot', title: 'Add a Scoot worker' }, [
    el('span', { className: 'tool-icon', textContent: '🤖' }),
    el('span', { className: 'tool-text' }, [
      el('span', { className: 'tool-name', textContent: '+ Scoot' }),
      el('span', { className: 'tool-sub', textContent: 'Playtest helper' }),
    ]),
  ]);
  scootBtn.onclick = () => {
    if (sim.workers.length >= MAX_SCOOTS) return;
    const spot = sim.findFreeTile(8, 5);
    if (spot) sim.addWorker(spot.x, spot.y);
    refresh();
  };
  toolbarEl.append(...toolBtns.map((x) => x.b), scootBtn);

  // ---- keyboard
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'Escape') {
      ui.setTool('select');
      ui.select(null);
    } else if (e.key === ' ') {
      e.preventDefault();
      ui.togglePause();
    } else if (e.key.toLowerCase() === 'x') {
      ui.setTool('remove');
    } else {
      const n = Number(e.key);
      if (n >= 1 && n <= STATION_TYPES.length) ui.setTool(STATION_TYPES[n - 1]);
    }
  });

  // ---- rendering
  function renderControls() {
    for (const { d, b } of toolBtns) b.classList.toggle('active', ui.tool === d.tool);
    pauseBtn.classList.toggle('active', ui.paused);
    for (const { s, b } of speedBtns) b.classList.toggle('active', !ui.paused && ui.speed === s);
    document.body.classList.toggle('paused', ui.paused);
  }

  function renderStock() {
    const stock = sim.stock();
    stockEl.replaceChildren(
      el('span', { className: 'stock-label', textContent: 'Crate' }),
      ...ITEM_TYPES.map((t) => itemChip(t, stock[t])),
      el('span', { className: 'chip chip-scoots', title: 'Scoot workers' }, [`🤖 ${sim.workers.length}`]),
    );
    scootBtn.disabled = sim.workers.length >= MAX_SCOOTS;
  }

  function renderHint() {
    const has = (t: StationType) => sim.stations.some((s) => s.type === t);
    const count = (t: StationType) => sim.stations.filter((s) => s.type === t).length;
    const made = (t: StationType) => sim.stations.some((s) => s.type === t && s.produced > 0);
    let hint: string;
    if (!has('scrapPile')) hint = 'Place a 🔩 Scrap Pile: everything starts with scrap.';
    else if (!has('smelter')) hint = 'Your Scoots are hauling scrap to the crate. Pick 🔥 Smelter below and place it on the island.';
    else if (!made('smelter')) hint = 'The Smelter turns scrap into Metal Plates. Watch for the first plate.';
    else if (!has('cutter')) hint = 'Plates! Now place a ⚙️ Cutter: it turns each plate into 2 gears.';
    else if (!has('wireSpool')) hint = 'Add a 🧵 Wire Spool too. Gears and wire will become circuits next.';
    else if (count('scrapPile') < 2) hint = 'One Scrap Pile can\'t feed every machine. Place a second 🔩 Scrap Pile.';
    else if (sim.workers.length < 3) hint = 'Your first production chain is running! Machines showing a red ! need more Scoots.';
    else hint = 'Click a machine to see what it is doing. A red ! means its output is full; a grey ? means it is waiting for input.';
    if (hintEl.textContent !== hint) hintEl.textContent = hint;
  }

  // The panel's frame (header, buttons) is built once per selection so clicks on
  // its buttons are never lost to a re-render; only the body refreshes.
  let infoFor: number | null = null;
  const infoBody = el('div', { className: 'info-body' });

  function renderInfo() {
    const s = ui.selectedId === null ? undefined : sim.getStation(ui.selectedId);
    if (!s) {
      infoEl.classList.add('hidden');
      infoFor = null;
      return;
    }
    const def = STATIONS[s.type];
    if (infoFor !== s.id) {
      infoFor = s.id;
      const remove = el('button', { className: 'danger', textContent: 'Remove' });
      remove.onclick = () => {
        sim.removeStation(s.id);
        ui.select(null);
      };
      const close = el('button', { className: 'close', textContent: '×', title: 'Close' });
      close.onclick = () => ui.select(null);
      infoEl.replaceChildren(
        el('div', { className: 'info-head' }, [
          el('span', { className: 'info-icon', textContent: def.icon }),
          el('div', {}, [
            el('div', { className: 'info-name', textContent: def.name }),
            el('div', { className: 'muted', textContent: def.recipe ? recipeText(s.type) : def.description }),
          ]),
          close,
        ]),
        infoBody,
        remove,
      );
    }
    const rows: HTMLElement[] = [];
    const countRow = (label: string, c: Record<ItemType, number>) => {
      const items = ITEM_TYPES.filter((t) => c[t] > 0);
      rows.push(
        el('div', { className: 'info-row' }, [
          el('span', { className: 'info-label', textContent: label }),
          ...(items.length ? items.map((t) => itemChip(t, c[t])) : [el('span', { className: 'muted', textContent: 'empty' })]),
        ]),
      );
    };
    if (def.storageCap !== undefined) {
      countRow('Holds', s.input);
    } else {
      if (def.recipe && Object.keys(def.recipe.inputs).length) countRow('Input', s.input);
      countRow('Output', s.output);
      rows.push(
        el('div', { className: 'info-row' }, [
          el('span', { className: 'info-label', textContent: 'Made' }),
          `${s.produced} batch${s.produced === 1 ? '' : 'es'}`,
        ]),
      );
    }
    infoBody.replaceChildren(
      el('div', { className: `status status-${s.status}`, textContent: STATUS_TEXT[s.status] }),
      ...rows,
    );
    infoEl.classList.remove('hidden');
  }

  function refresh() {
    renderStock();
    renderHint();
    renderInfo();
  }

  ui.subscribe(() => {
    renderControls();
    renderInfo();
  });
  renderControls();
  refresh();
  setInterval(refresh, 200);
}
