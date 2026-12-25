// Run the installed engine's NPC decision rules against FastEngine's independent world.
// No official processor, storage, worker, or physics is used by this adapter.
'use strict';
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const simPaths = require('./sim-paths');

function createNpcRunner(engine, api) {
  if (engine.pathfinderBackend !== 'native') throw new Error('NPC path decisions require the native pathfinder; JavaScript fallback is not exact');
  const simulator = simPaths.simulatorDir();
  const source = path.join(simulator, 'node_modules/@screeps/engine/src');
  const constants = require(path.join(simulator, 'node_modules/@screeps/common/lib/constants'));
  const lodash = require(require.resolve('lodash', { paths: [source] }));
  let npcPosition;
  const driver = { constants, pathFinder: { search: (origin, goal, options) => {
    const result = api.search(origin, goal, options);
    return { ...result, path: result.path.map(p => new npcPosition(p.x, p.y, p.roomName)) };
  } } };
  const utils = { getDriver: () => driver, dist: (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)),
    getDirection: api.direction, getOffsetsByDirection: api.offsets, roomNameToXY: api.roomNameToXY };
  const cache = new Map(), sources = [];
  function load(file) {
    file = path.resolve(file);
    if (file === path.join(source, 'utils.js')) return utils;
    if (cache.has(file)) return cache.get(file).exports;
    const allowed = path.join(source, 'processor') + path.sep;
    if (!file.startsWith(allowed)) throw new Error('Unexpected NPC rule dependency: ' + file);
    const code = fs.readFileSync(file, 'utf8'), mod = { exports: {} };
    cache.set(file, mod);
    sources.push([path.relative(source, file), code]);
    new Function('module', 'exports', 'require', code)(mod, mod.exports, request => {
      if (request === 'lodash') return lodash;
      if (!request.startsWith('.')) throw new Error('Unexpected NPC rule import: ' + request);
      return load(path.resolve(path.dirname(file), request + '.js'));
    });
    return mod.exports;
  }
  const invaderPretick = load(path.join(source, 'processor/intents/creeps/invaders/pretick.js'));
  const keeperPretick = load(path.join(source, 'processor/intents/creeps/keepers/pretick.js'));
  npcPosition = load(path.join(source, 'processor/common/fake-runtime.js')).RoomPosition;
  // Load lazy branches now so the provenance hash covers every rule that can execute.
  for (const name of ['findAttack', 'healer', 'shootAtWill']) load(path.join(source, 'processor/intents/creeps/invaders', name + '.js'));
  engine.npcRulesHash = createHash('sha256').update(JSON.stringify(sources.sort(([a], [b]) => a.localeCompare(b)))).digest('hex');

  return function run() {
    const allIntents = {};
    for (const room of engine.rooms.values()) {
      const creeps = engine.creeps.filter(c => c.pos.roomName === room.name);
      if (!creeps.some(c => (c.user === '2' || c.user === '3') && !c.spawning)) continue;
      const originals = new Map(), roomObjects = {};
      for (const o of [...room.structures, ...room.sources, ...room.minerals, ...creeps]) {
        originals.set(o.id, o);
        roomObjects[o.id] = { ...o, _id: o.id, room: room.name, type: o.type || o.structureType,
          x: o.pos.x, y: o.pos.y, ...(o.structureType === 'controller' ? { safeMode: o._safeMode } : {}),
          ...(o.memory_move ? { memory_move: structuredClone(o.memory_move) } : {}) };
      }
      const merge = (target, change) => {
        for (const [key, value] of Object.entries(change)) {
          if (value && typeof value === 'object' && !Array.isArray(value)) merge(target[key] ||= {}, value);
          else target[key] = value;
        }
      };
      const scope = { roomObjects, roomTerrain: room.terrain, roomController: room.controller ? roomObjects[room.controller.id] : null,
        gameTime: engine.gameTime, bulk: { update: (object, change) => merge(object, change) } };
      const npcs = [...creeps.filter(c => c.user === '3'), ...creeps.filter(c => c.user === '2' && !c.strongholdId)];
      for (const c of npcs) if (!c.spawning) {
        const intents = (c.user === '3' ? keeperPretick : invaderPretick)(roomObjects[c.id], scope);
        for (const [id, actions] of Object.entries(intents)) allIntents[id] = { ...actions, ...allIntents[id] };
      }
      for (const [id, original] of originals) for (const key of ['memory_move', 'memory_sourceId']) {
        if (roomObjects[id][key] !== undefined) original[key] = roomObjects[id][key];
      }
    }
    return allIntents;
  };
}

module.exports = { createNpcRunner };
