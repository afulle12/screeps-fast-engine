// Run a folder of bot modules in one synthetic room.
//   node examples/run.js [botDir] [ticks]
'use strict';
const fs = require('fs');
const path = require('path');
global._ = require('lodash');
const { FastEngine } = require('../tools/fastEngine');

const botDir = path.resolve(process.argv[2] || path.join(__dirname, 'bot'));
const ticks = Number(process.argv[3] || 30);

// Screeps modules require each other by bare name, so pass them all as source text.
const modules = {};
for (const file of fs.readdirSync(botDir)) {
  if (file.endsWith('.js')) modules[file.slice(0, -3)] = fs.readFileSync(path.join(botDir, file), 'utf8');
}

const engine = new FastEngine({ pathfinder: 'javascript' });
engine.init({
  gameTime: 1000,
  owner: 'bot',
  memory: {},
  modules,
  rooms: [{
    roomName: 'E1N1',
    owned: true,
    terrain: Buffer.alloc(2500), // all plain: 0 plain, 1 wall, 2 swamp; index y * 50 + x
    controller: { x: 40, y: 40, level: 3 },
    objects: [
      { type: 'source', x: 10, y: 10, attributes: { energy: 3000, energyCapacity: 3000 } },
      {
        type: 'creep', x: 20, y: 20,
        attributes: {
          name: 'worker',
          body: ['work', 'carry', 'move'].map(type => ({ type, hits: 100 })),
          store: {},
        },
      },
    ],
  }],
});

let errors = 0;
for (let i = 0; i < ticks; i++) {
  for (const line of engine.step().console || []) {
    if (line.level === 'error') errors++;
    console.log(line.message ?? line);
  }
}
const worker = engine.creeps[0];
console.log(`done: ${ticks} ticks, worker at ${worker.pos.x},${worker.pos.y}, energy ${worker.store.getUsedCapacity('energy')}, ${errors} errors`);
