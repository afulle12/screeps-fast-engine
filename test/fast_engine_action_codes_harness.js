// Creep action return codes follow the official 4.3.4 check order: a lost body part is reported
// before the target or its range, so a crippled attacker is not told to keep closing in.
'use strict';
const assert = require('assert');
const { FastEngine } = require('../tools/fastEngine');
const [NO_PART, RANGE, TARGET, RESOURCES] = [-12, -9, -7, -6];
function run(expression, { parts = 100, energy = 50, safeMode = 0, x = 11, effects } = {}) {
  const engine = new FastEngine({ pathfinder: 'javascript', clock: 'model,step=0,base=0' });
  const types = ['attack', 'ranged_attack', 'heal', 'work', 'claim', 'carry', 'move'];
  const foreign = { user: '4', my: false };
  engine.init({ owner: 'bot', gameTime: 1000, memory: {}, rooms: [
    { roomName: 'E1N1', owned: true, terrain: { data: Buffer.alloc(2500).toString('base64') },
      controller: { x: 5, y: 5, level: 8, downgrade: 200000 }, objects: [] },
    { roomName: 'E2N1', owned: false, terrain: { data: Buffer.alloc(2500).toString('base64') },
      controller: { x: 12, y: 10, level: 8, downgrade: 200000, user: '4', safeMode }, objects: [
        { type: 'creep', x: 10, y: 10, attributes: { name: 'c', user: 'bot', my: true, hits: 700, hitsMax: 700, store: energy ? { energy } : {},
          ticksToLive: 1500, body: types.map((type) => ({ type, hits: ['carry', 'move'].includes(type) ? 100 : parts })) } },
        { type: 'extension', x, y: 10, attributes: { hits: 500, hitsMax: 1000, store: {}, ...(effects ? { effects } : {}), ...foreign } },
        { type: 'creep', x, y: 11, attributes: { name: 'e', hits: 50, hitsMax: 100, store: {}, ticksToLive: 1500,
          body: [{ type: 'move', hits: 50 }], ...foreign } }] }],
    modules: { main: `exports.loop=function(){const c=Game.creeps.c;const s=c.room.find(FIND_STRUCTURES).find(s=>s.structureType==='extension');
      const e=c.room.find(FIND_HOSTILE_CREEPS)[0];console.log('R'+(${expression}));};` } });
  const { console: log } = engine.step();
  assert.deepStrictEqual(log.filter((e) => e.level === 'error'), []);
  return Number(log.find((e) => e.message[0] === 'R').message.slice(1));
}
const far = { x: 20 };
for (const call of ['c.attack(s)', 'c.rangedAttack(s)', 'c.heal(e)', 'c.rangedHeal(e)', 'c.dismantle(s)', 'c.repair(s)',
  'c.build(null)', 'c.upgradeController(null)', 'c.attack(null)', 'c.heal(null)']) {
  assert.strictEqual(run(call, { ...far, parts: 0 }), NO_PART, call + ' without a working part');
}
for (const call of ['c.attack(s)', 'c.rangedAttack(s)', 'c.heal(e)', 'c.rangedHeal(e)', 'c.dismantle(s)', 'c.repair(s)']) {
  assert.strictEqual(run(call, far), RANGE, call + ' out of range');
  assert.strictEqual(run(call), 0, call + ' in range');
}
for (const call of ['c.repair(s)', 'c.build(null)', 'c.upgradeController(null)']) {
  assert.strictEqual(run(call, { ...far, energy: 0 }), RESOURCES, call + ' without energy');
}
for (const call of ['c.attack(s)', 'c.rangedAttack(s)', 'c.rangedMassAttack()', 'c.heal(e)', 'c.rangedHeal(e)', 'c.dismantle(s)']) {
  assert.strictEqual(run(call, { safeMode: 1500 }), NO_PART, call + ' in an enemy safe mode room');
}
const effects = [{ power: 17, effect: 17, level: 1, endTime: 1100 }];
for (const call of ['c.attack(s)', 'c.rangedAttack(s)', 'c.dismantle(s)']) {
  assert.strictEqual(run(call, { effects }), TARGET, call + ' on a fortified structure');
  assert.strictEqual(run(call, { effects: [{ ...effects[0], endTime: 999 }] }), 0, call + ' after fortify ends');
}

// moveTo with a used-up cached path waits for it to expire instead of planning again.
const spent = "(c.memory._move={dest:{x:20,y:10,room:'E2N1'},time:Game.time,path:'',room:'E2N1'},c.moveTo(20,10,{reusePath:2}))";
assert.strictEqual(run(spent), -2, 'used-up path');
assert.strictEqual(run(spent.replace('time:Game.time', 'time:Game.time-3')), 0, 'expired path');
// moveByPath accepts positions that start next to the creep or contain it, and steps that leave its tile.
const P = (...xy) => '[' + xy.map(([a, b]) => `new RoomPosition(${a},${b},'E2N1')`).join() + ']';
assert.strictEqual(run('c.moveByPath(' + P([10, 9], [10, 8]) + ')'), 0);
assert.strictEqual(run('c.moveByPath(' + P([9, 9], [10, 10], [10, 9]) + ')'), 0);
assert.strictEqual(run('c.moveByPath(' + P([9, 9], [10, 10]) + ')'), -5, 'already at the end');
assert.strictEqual(run('c.moveByPath(' + P([15, 15]) + ')'), -5, 'path starts elsewhere');
assert.strictEqual(run('c.moveByPath([{x:10,y:9,dx:0,dy:-1,direction:TOP}])'), 0);
assert.strictEqual(run('c.moveByPath([{x:10,y:8,dx:0,dy:-1,direction:TOP}])'), -5, 'no step from this tile');
console.log('fast_engine_action_codes_harness: ok');
