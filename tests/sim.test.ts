import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim';
import { ITEM_TYPES } from '../src/sim/items';

const FLAT = ['########', '########', '########', '########'];

function run(sim: Sim, ticks: number) {
  for (let i = 0; i < ticks; i++) sim.step();
}

/** Every reservation and stock count must stay non-negative and consistent. */
function expectConsistent(sim: Sim) {
  for (const s of sim.stations) {
    for (const t of ITEM_TYPES) {
      expect(s.input[t]).toBeGreaterThanOrEqual(0);
      expect(s.output[t]).toBeGreaterThanOrEqual(0);
      expect(s.incoming[t]).toBeGreaterThanOrEqual(0);
      expect(s.reservedOut[t]).toBeGreaterThanOrEqual(0);
      expect(s.reservedOut[t]).toBeLessThanOrEqual(s.output[t]);
    }
  }
  for (const w of sim.workers) {
    if (w.job) {
      expect(sim.getStation(w.job.destId)).toBeDefined();
      if (w.state === 'toSource') expect(sim.getStation(w.job.sourceId)).toBeDefined();
    }
  }
  // Promised deliveries equal the workers actually on their way.
  for (const s of sim.stations) {
    for (const t of ITEM_TYPES) {
      const onTheWay = sim.workers.filter((w) => w.job?.destId === s.id && w.job.item === t).length;
      expect(s.incoming[t]).toBe(onTheWay);
    }
  }
}

describe('Sim', () => {
  it('a scrap pile with nobody to empty it fills up and blocks', () => {
    const sim = new Sim(FLAT);
    const pile = sim.placeStation('scrapPile', 1, 1)!;
    run(sim, 200);
    expect(pile.output.scrap).toBe(3);
    expect(pile.status).toBe('blocked');
  });

  it('scoots run the chain scrap → smelter → crate', () => {
    const sim = new Sim(FLAT);
    sim.placeStation('scrapPile', 0, 1);
    const smelter = sim.placeStation('smelter', 3, 1)!;
    const crate = sim.placeStation('crate', 6, 1)!;
    sim.addWorker(1, 2);
    sim.addWorker(4, 2);
    run(sim, 600);
    expect(smelter.produced).toBeGreaterThan(5);
    expect(crate.input.plate).toBeGreaterThan(3);
    expectConsistent(sim);
  });

  it('prefers machines over storage for raw scrap', () => {
    const sim = new Sim(FLAT);
    sim.placeStation('scrapPile', 0, 1);
    sim.placeStation('smelter', 3, 1);
    const crate = sim.placeStation('crate', 6, 1)!;
    sim.addWorker(1, 2);
    run(sim, 150);
    // One slow worker and an always-hungry smelter: no scrap should be stored.
    expect(crate.input.scrap).toBe(0);
  });

  it('is deterministic for the same seed and actions', () => {
    const make = () => {
      const sim = new Sim(FLAT, 7);
      sim.placeStation('scrapPile', 0, 0);
      sim.placeStation('wireSpool', 4, 0);
      sim.placeStation('crate', 7, 3);
      sim.addWorker(2, 2);
      sim.addWorker(5, 3);
      run(sim, 800);
      return JSON.stringify({ s: sim.stations, w: sim.workers });
    };
    expect(make()).toBe(make());
  });

  it('stays consistent when stations are removed mid-job', () => {
    const sim = new Sim(FLAT, 3);
    sim.placeStation('scrapPile', 0, 1);
    const smelter = sim.placeStation('smelter', 3, 1)!;
    const cutter = sim.placeStation('cutter', 5, 2)!;
    sim.placeStation('crate', 7, 1);
    for (let i = 0; i < 4; i++) sim.addWorker(i * 2, 3);
    for (let i = 0; i < 400; i++) {
      sim.step();
      if (i === 120) sim.removeStation(smelter.id);
      if (i === 200) sim.placeStation('smelter', 3, 0);
      if (i === 300) sim.removeStation(cutter.id);
      expectConsistent(sim);
    }
  });

  it('workers re-route around a newly placed station', () => {
    const sim = new Sim(['#####', '#####', '#####']);
    sim.placeStation('scrapPile', 0, 1);
    const crate = sim.placeStation('crate', 4, 1)!;
    sim.addWorker(1, 1);
    run(sim, 40);
    sim.placeStation('smelter', 2, 1); // in the middle of the corridor
    run(sim, 400);
    expect(crate.input.plate + crate.input.scrap).toBeGreaterThan(0);
    expectConsistent(sim);
  });
});
