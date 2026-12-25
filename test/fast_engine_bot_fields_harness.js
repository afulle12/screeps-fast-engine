// Fields the bot attaches to game objects last one tick, as in the official runtime.
'use strict';
const assert = require('assert');
const { FastEngine } = require('../tools/fastEngine');
const terrain = { data: Buffer.alloc(2500).toString('base64') };
function make(main, objects) {
  const engine = new FastEngine({ pathfinder: 'javascript', clock: 'model,step=0,base=0' });
  engine.init({ owner: 'bot', gameTime: 1000, memory: {}, modules: { main }, rooms: [{ roomName: 'E1N1', owned: true, terrain,
    controller: { x: 5, y: 5, level: 8, downgrade: 200000 }, objects }] });
  return engine;
}
function clean(snapshot) {
  assert.deepStrictEqual(snapshot.console.filter(e => e.level === 'error'), []);
  return snapshot;
}

// The towerDrain mismatch: towers share the healing of one creep through an
// estimate stored on it. A leftover estimate kept the second tower idle.
{
  const engine = make(`exports.loop=function(){
    const c=Game.creeps.patient;
    for(const t of Game.rooms.E1N1.find(FIND_MY_STRUCTURES).filter(s=>s.structureType===STRUCTURE_TOWER)){
      if((c._estHits||c.hits)>=c.hitsMax)break;
      if(t.heal(c)===OK)c._estHits=(c._estHits||c.hits)+100;
    }};`, [
    { type: 'creep', x: 2, y: 25, attributes: { name: 'patient', body: Array(10).fill('move'), hits: 950, store: {}, ticksToLive: 1500 } },
    { type: 'tower', x: 40, y: 25, attributes: { hits: 3000, store: { energy: 500 } } },
    { type: 'tower', x: 44, y: 25, attributes: { hits: 3000, store: { energy: 500 } } },
  ]);
  const energy = () => engine.getRoom('E1N1').structures.filter(s => s.structureType === 'tower').map(s => s.store.energy);
  clean(engine.step());
  assert.strictEqual(engine.creeps[0].hits, 1000);
  assert.deepStrictEqual(energy(), [490, 500]);
  engine.creeps[0].hits = 448;
  clean(engine.step());
  assert.strictEqual(engine.creeps[0].hits, 648, 'both towers heal the newly damaged creep');
  assert.deepStrictEqual(energy(), [480, 490]);
}

// Every kind of object the bot can reach, including its rooms.
{
  const engine = make(`exports.loop=function(){
    const room=Game.rooms.E1N1,seen=[room,room.controller,...Object.values(Game.creeps)];
    for(const type of [FIND_STRUCTURES,FIND_SOURCES,FIND_MINERALS,FIND_DROPPED_RESOURCES,FIND_TOMBSTONES,FIND_RUINS,FIND_CONSTRUCTION_SITES,FIND_FLAGS])seen.push(...room.find(type));
    Memory.kinds=[...new Set(seen.map(o=>o.structureType||o.type||'room'))].sort();
    Memory.leftover=seen.filter(o=>'_botA' in o||'_botB' in o).length;
    for(const o of seen){o._botA=Game.time;o._botB={big:true};}
    Memory.sameTick=seen.every(o=>o._botA===Game.time);
  };`, [
    { type: 'creep', x: 10, y: 10, attributes: { name: 'mine', body: ['move'], store: {}, ticksToLive: 1500 } },
    { type: 'creep', x: 12, y: 10, attributes: { name: 'theirs', user: 'enemy', my: false, body: ['move'], store: {}, ticksToLive: 1500 } },
    { type: 'container', x: 20, y: 20, attributes: { hits: 250000, store: { energy: 5 } } },
    { type: 'road', x: 21, y: 20, attributes: { hits: 5000 } },
    { type: 'source', x: 30, y: 30, attributes: { energy: 3000 } },
    { type: 'mineral', x: 31, y: 30, attributes: { mineralType: 'H', mineralAmount: 100 } },
    { type: 'energy', x: 32, y: 30, attributes: { amount: 500, resourceType: 'energy' } },
    { type: 'constructionSite', x: 33, y: 30, attributes: { structureType: 'road', progress: 0, progressTotal: 300 } },
  ]);
  clean(engine.step());
  for (const kind of ['room', 'controller', 'creep', 'container', 'road', 'source', 'mineral', 'energy']) {
    assert(engine.memory.kinds.includes(kind), 'fixture must expose a ' + kind);
  }
  assert.strictEqual(engine.memory.sameTick, true, 'fields stay readable during their own tick');
  clean(engine.step(2));
  assert.strictEqual(engine.memory.leftover, 0);
  const objects = [...engine.rooms.values()].flatMap(r => [r, r.controller, ...r.structures, ...r.sources, ...r.minerals, ...r.dropped, ...r.constructionSites]);
  for (const o of [...objects, ...engine.creeps]) assert(!('_botA' in o) && !('_botB' in o));
}

// Actions and settings recorded by the API on the same objects still work, and
// a throwing loop leaves nothing behind either.
{
  const engine = make(`exports.loop=function(){
    const c=Game.creeps.mine;c._botA=1;c.notifyWhenAttacked(false);c.move(RIGHT);
    if(Game.time===1001)throw new Error('expected');};`, [
    { type: 'creep', x: 10, y: 10, attributes: { name: 'mine', body: ['move'], store: {}, ticksToLive: 1500 } }]);
  clean(engine.step());
  assert.strictEqual(engine.creeps[0].x, 11);
  assert.strictEqual(engine.creeps[0].notifyWhenAttackedEnabled, false);
  const failed = engine.step();
  assert(failed.console.some(e => e.level === 'error' && e.message.includes('expected')));
  assert(!('_botA' in engine.creeps[0]));
}
console.log('fast engine bot fields: 3 passed');
