// Pull-follow intents, shared fatigue and blocked trains in FastEngine.
'use strict';
const assert=require('assert');
const {FastEngine}=require('../tools/fastEngine');
function make(boost,blocked=false) {
  const engine=new FastEngine({pathfinder:'javascript',clock:'model,step=0,base=0'});
  const parts=(n,type,boost)=>Array.from({length:n},()=>({type,hits:100,boost}));
  engine.init({gameTime:1000,owner:'bot',memory:{},modules:{main:`exports.loop=function(){const a=Game.creeps.a,b=Game.creeps.b;a.pull(b);a.move(RIGHT);b.move(a);};`},rooms:[{
    roomName:'E1N1',owned:true,terrain:{data:Buffer.alloc(2500).toString('base64')},controller:{x:5,y:5,level:8},objects:[
      {type:'creep',x:11,y:10,attributes:{name:'a',body:parts(25,'move',boost),store:{}}},
      {type:'creep',x:10,y:10,attributes:{name:'b',body:[...parts(44,'work'),...parts(1,'move')],store:{}}},
      ...(blocked?[{type:'constructedWall',x:12,y:10,attributes:{hits:1000}}]:[])
    ]}]});return engine;
}
let e=make();e.step();
assert.deepStrictEqual(e.creeps.map(c=>c.pos.x),[12,11]);
assert.deepStrictEqual(e.creeps.map(c=>c.fatigue),[36,0]);
e.step();assert.deepStrictEqual(e.creeps.map(c=>c.pos.x),[12,11]);
assert.deepStrictEqual(e.creeps.map(c=>c.fatigue),[0,0]);
e.step();assert.deepStrictEqual(e.creeps.map(c=>c.pos.x),[13,12]);
e=make('ZO');e.step(3);assert.deepStrictEqual(e.creeps.map(c=>c.pos.x),[14,13]);
assert.deepStrictEqual(e.creeps.map(c=>c.fatigue),[0,0]);
e=make(null,true);e.step(3);assert.deepStrictEqual(e.creeps.map(c=>c.pos.x),[11,10]);
assert.deepStrictEqual(e.creeps.map(c=>c.fatigue),[0,0]);
console.log('fast engine pull: 4 passed');
