// FastEngine store capacity must follow captured and newly applied CARRY boosts.
'use strict';
const assert = require('assert');
const { FastEngine } = require('../tools/fastEngine');
function make(boost, script) {
  const engine = new FastEngine({ pathfinder: 'javascript', clock: 'model,step=0,base=0' });
  engine.init({ owner:'bot', gameTime:1000, memory:{}, modules:{main:script || 'exports.loop=()=>{};'}, rooms:[{
    roomName:'E1N1',owned:true,terrain:{data:Buffer.alloc(2500).toString('base64')},controller:{x:5,y:5,level:8},objects:[
      {type:'creep',x:10,y:10,attributes:{name:'hauler',body:[{type:'carry',hits:100,boost},{type:'move',hits:100}],store:{},ticksToLive:1500}},
      {type:'lab',x:11,y:10,attributes:{store:{energy:2000,KH2O:3000}}}
    ]}] });
  return engine;
}
for (const [boost, cap] of [[null,50],['KH',100],['KH2O',150],['XKH2O',200]]) {
  const engine=make(boost), creep=engine.creeps[0];
  assert.strictEqual(creep.store.getCapacity(),cap);
  creep.store._add('O',cap);
  assert.strictEqual(creep.store.getUsedCapacity(),cap);
  assert.strictEqual(creep.store.getFreeCapacity(),0);
}
const engine=make(null, `exports.loop=function(){const c=Game.creeps.hauler;
  Game.rooms.E1N1.find(FIND_MY_STRUCTURES).find(s=>s.structureType===STRUCTURE_LAB).boostCreep(c);};`);
engine.step();
assert.strictEqual(engine.creeps[0].body[0].boost,'KH2O');
assert.strictEqual(engine.creeps[0].store.getCapacity(),150);
assert.strictEqual(engine.creeps[0].storeCapacity,150);
console.log('fast engine carry boost: 5 passed');
