// Fatigue recovery uses the body from before this tick's damage and healing.
'use strict';
const assert = require('assert');
const { FastEngine } = require('../tools/fastEngine');
const HEALTHY = { heal: 100, move: 100, tough: 100 };
function make(main, hits, partHits, extra = []) {
  const engine = new FastEngine({ pathfinder: 'javascript', clock: 'model,step=0,base=0' });
  const types = ['tough', 'move', 'move', 'move', 'move', 'move', 'heal', 'heal', 'heal', 'heal'];
  engine.init({ owner: 'bot', gameTime: 1000, memory: {}, modules: { main }, rooms: [{ roomName: 'E1N1', owned: true,
    terrain: { data: Buffer.alloc(2500).toString('base64') }, controller: { x: 5, y: 5, level: 8, downgrade: 200000 }, objects: [
      { type: 'creep', x: 10, y: 22, attributes: { name: 'drain', hits, store: {}, ticksToLive: 1500,
        body: types.map((type, i) => ({ type, hits: partHits ? partHits[i] : HEALTHY[type] })) } },
      { type: 'tower', x: 40, y: 17, attributes: { hits: 3000, store: { energy: 500 } } },
      { type: 'tower', x: 44, y: 17, attributes: { hits: 3000, store: { energy: 500 } } }, ...extra] }] });
  return engine;
}
function step(engine) {
  assert.deepStrictEqual(engine.step().console.filter(e => e.level === 'error'), []);
  const c = engine.creeps[0];
  return [c.hits, c.fatigue];
}

// Official 4.3.4 values from the towerDrain role world at ticks 82705283 and
// 82705284: one MOVE part works at 448 hits, three once healed to 696.
{
  const engine = make(`exports.loop=function(){const c=Game.creeps.drain;c.heal(c);
    if(Game.time===1000)c.move(RIGHT);
    for(const t of Game.rooms.E1N1.find(FIND_MY_STRUCTURES))if(t.structureType===STRUCTURE_TOWER)t.heal(c);};`,
  448, [0, 0, 0, 0, 0, 48, 100, 100, 100, 100]);
  assert.deepStrictEqual(step(engine), [696, 8]);
  assert.strictEqual(engine.creeps[0].x, 11);
  assert.deepStrictEqual(step(engine), [944, 2]);
}

// The reverse: MOVE parts destroyed this tick still recover fatigue once.
{
  const engine = make(`exports.loop=function(){if(Game.time===1000)Game.creeps.drain.move(RIGHT);};`, 1000, null);
  engine.creeps[0]._damageToApply = 552;
  assert.deepStrictEqual(step(engine), [448, 0]);
}
console.log('fast engine heal fatigue: 2 passed');
