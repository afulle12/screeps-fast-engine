// Fixture objects without an id must each get their own, in every room and on shared tiles.
'use strict';
const assert = require('assert');
const { FastEngine } = require('../tools/fastEngine');

const terrain = { data: Buffer.alloc(2500).toString('base64') };
const source = (extra = {}) => ({ type: 'source', x: 10, y: 10, attributes: { energy: 1000, energyCapacity: 3000, ...extra } });
const miner = (name) => ({ type: 'creep', x: 11, y: 10, attributes: { name, body: ['work', 'carry', 'move'], ticksToLive: 1500 } });
const dropped = (resourceType, amount) => ({ type: 'energy', x: 20, y: 20, attributes: { resourceType, amount, [resourceType]: amount } });

function make() {
  const engine = new FastEngine({ pathfinder: 'javascript' });
  engine.init({ owner: 'bot', gameTime: 1000, modules: { main: 'exports.loop=()=>{};' }, rooms: [
    { roomName: 'W0N1', owned: true, terrain, controller: { x: 25, y: 25, level: 8, downgrade: 200000 },
      objects: [source(), miner('first'), dropped('energy', 50), dropped('H', 70)] },
    { roomName: 'W1N1', owned: true, terrain, controller: { x: 25, y: 25, level: 8, downgrade: 200000 },
      objects: [source(), miner('second'), { ...source({ _id: 'explicit' }), x: 12 }] },
  ] });
  return engine;
}
const objects = (engine) => ['W0N1', 'W1N1'].flatMap((name) => {
  const room = engine.getRoom(name);
  return [...room.sources, ...room.dropped];
});

const engine = make(), all = objects(engine), ids = all.map((o) => o.id);
assert.strictEqual(new Set(ids).size, all.length, 'ids must be unique: ' + ids);
for (const object of all) assert.strictEqual(engine._getObjectById(object.id), object, object.id);
assert(ids.includes('explicit'), 'an id in the fixture is kept');
assert.deepStrictEqual(objects(make()).map((o) => o.id), ids, 'the same fixture always gets the same ids');

// With a shared id the second miner's intent resolved to the first room's source and did nothing.
engine._mainFn = () => {
  for (const [name, room] of [['first', 'W0N1'], ['second', 'W1N1']]) {
    const target = Game.rooms[room].find(FIND_SOURCES).find((s) => s.pos.x === 10);
    assert.strictEqual(Game.creeps[name].harvest(target), OK);
  }
};
engine.step();
for (const room of ['W0N1', 'W1N1']) assert.strictEqual(engine.getRoom(room).sources[0].energy, 998, room);
assert.deepStrictEqual(engine.creeps.map((c) => c.store.energy), [2, 2]);
console.log('PASS fixture objects without ids stay distinct');
