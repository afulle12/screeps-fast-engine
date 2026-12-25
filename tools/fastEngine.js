// tools/fastEngine.js
// In-process multi-room Screeps simulator.
// Behavioral coverage and observed speed are measured by test-production-parity.mjs.
'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const v8 = require('v8');
const simPaths = require('./sim-paths');

// Ensure all Screeps constants are installed (fixture globals + complete official constants)
require('../test/fixtures/screeps-globals').install();
const OFFICIAL_CONSTANTS = require('../docs/screeps-official/constants');
for (const [k, v] of Object.entries(OFFICIAL_CONSTANTS)) {
  if (!(k in global)) global[k] = v;
}

const OFFICIAL_BOOSTS = {
  work: {
    UO: { harvest: 3 },
    UHO2: { harvest: 5 },
    XUHO2: { harvest: 7 },
    LH: { build: 1.5, repair: 1.5 },
    LH2O: { build: 1.8, repair: 1.8 },
    XLH2O: { build: 2, repair: 2 },
    ZH: { dismantle: 2 },
    ZH2O: { dismantle: 3 },
    XZH2O: { dismantle: 4 },
    GH: { upgradeController: 1.5 },
    GH2O: { upgradeController: 1.8 },
    XGH2O: { upgradeController: 2 },
  },
  attack: {
    UH: { attack: 2 },
    UH2O: { attack: 3 },
    XUH2O: { attack: 4 },
  },
  ranged_attack: {
    KO: { rangedAttack: 2, rangedMassAttack: 2 },
    KHO2: { rangedAttack: 3, rangedMassAttack: 3 },
    XKHO2: { rangedAttack: 4, rangedMassAttack: 4 },
  },
  heal: {
    LO: { heal: 2, rangedHeal: 2 },
    LHO2: { heal: 3, rangedHeal: 3 },
    XLHO2: { heal: 4, rangedHeal: 4 },
  },
  carry: {
    KH: { capacity: 2 },
    KH2O: { capacity: 3 },
    XKH2O: { capacity: 4 },
  },
  move: {
    ZO: { fatigue: 2 },
    ZHO2: { fatigue: 3 },
    XZHO2: { fatigue: 4 },
  },
  tough: {
    GO: { damage: 0.7 },
    GHO2: { damage: 0.5 },
    XGHO2: { damage: 0.3 },
  },
};
global.BOOSTS = OFFICIAL_BOOSTS;

const CONTROLLER_STRUCTURES = {
  spawn: { 0: 0, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 2, 8: 3 },
  extension: { 0: 0, 1: 0, 2: 5, 3: 10, 4: 20, 5: 30, 6: 40, 7: 50, 8: 60 },
  link: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 2, 6: 3, 7: 4, 8: 6 },
  road: { 0: 2500, 1: 2500, 2: 2500, 3: 2500, 4: 2500, 5: 2500, 6: 2500, 7: 2500, 8: 2500 },
  constructedWall: { 1: 0, 2: 2500, 3: 2500, 4: 2500, 5: 2500, 6: 2500, 7: 2500, 8: 2500 },
  rampart: { 1: 0, 2: 2500, 3: 2500, 4: 2500, 5: 2500, 6: 2500, 7: 2500, 8: 2500 },
  storage: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 },
  tower: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2, 6: 2, 7: 3, 8: 6 },
  observer: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 1 },
  powerSpawn: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 1 },
  extractor: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1 },
  terminal: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1 },
  lab: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 3, 7: 6, 8: 10 },
  container: { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 5, 8: 5 },
  nuker: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 1 },
  factory: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 1, 8: 1 },
};
global.CONTROLLER_STRUCTURES = global.CONTROLLER_STRUCTURES || CONTROLLER_STRUCTURES;

const EXTENSION_ENERGY_CAPACITY = {
  0: 50, 1: 50, 2: 50, 3: 50, 4: 50, 5: 50, 6: 50, 7: 100, 8: 200,
};
global.EXTENSION_ENERGY_CAPACITY = global.EXTENSION_ENERGY_CAPACITY || EXTENSION_ENERGY_CAPACITY;

const CONTROLLER_LEVELS = {
  1: 200, 2: 45000, 3: 135000, 4: 405000, 5: 1215000, 6: 3645000, 7: 10935000,
};
global.CONTROLLER_LEVELS = global.CONTROLLER_LEVELS || CONTROLLER_LEVELS;

const CONTROLLER_MAX_UPGRADE_PER_TICK = 15;
global.CONTROLLER_MAX_UPGRADE_PER_TICK = global.CONTROLLER_MAX_UPGRADE_PER_TICK || CONTROLLER_MAX_UPGRADE_PER_TICK;

const CONTROLLER_DOWNGRADE_RESTORE = 100;
global.CONTROLLER_DOWNGRADE_RESTORE = global.CONTROLLER_DOWNGRADE_RESTORE || CONTROLLER_DOWNGRADE_RESTORE;

const REACTIONS = {
  H: { O: 'OH', L: 'LH', K: 'KH', U: 'UH', Z: 'ZH', G: 'GH' },
  O: { H: 'OH', L: 'LO', K: 'KO', U: 'UO', Z: 'ZO', G: 'GO' },
  Z: { K: 'ZK', H: 'ZH', O: 'ZO' },
  L: { U: 'UL', H: 'LH', O: 'LO' },
  K: { Z: 'ZK', H: 'KH', O: 'KO' },
  G: { H: 'GH', O: 'GO' },
  U: { L: 'UL', H: 'UH', O: 'UO' },
  OH: { UH: 'UH2O', UO: 'UHO2', ZH: 'ZH2O', ZO: 'ZHO2', KH: 'KH2O', KO: 'KHO2', LH: 'LH2O', LO: 'LHO2', GH: 'GH2O', GO: 'GHO2' },
  X: { UH2O: 'XUH2O', UO: 'XUHO2', LH2O: 'XLH2O', LHO2: 'XLHO2', KH2O: 'XKH2O', KHO2: 'XKHO2', ZH2O: 'XZH2O', ZHO2: 'XZHO2', GH2O: 'XGH2O', GHO2: 'XGHO2' },
  ZK: { UL: 'G' },
  UL: { ZK: 'G' },
  LH: { OH: 'LH2O' },
  ZH: { OH: 'ZH2O' },
  GH: { OH: 'GH2O' },
  KH: { OH: 'KH2O' },
  UH: { OH: 'UH2O' },
  LO: { OH: 'LHO2' },
  ZO: { OH: 'ZHO2' },
  KO: { OH: 'KHO2' },
  UO: { OH: 'UHO2' },
  GO: { OH: 'GHO2' },
  LH2O: { X: 'XLH2O' },
  KH2O: { X: 'XKH2O' },
  ZH2O: { X: 'XZH2O' },
  UH2O: { X: 'XUH2O' },
  GH2O: { X: 'XGH2O' },
  LHO2: { X: 'XLHO2' },
  UHO2: { X: 'XUHO2' },
  KHO2: { X: 'XKHO2' },
  ZHO2: { X: 'XZHO2' },
  GHO2: { X: 'XGHO2' },
};

const REACTION_TIME = {
  OH: 20, ZK: 5, UL: 5, G: 5, UH: 10, UH2O: 5, XUH2O: 60, UO: 10, UHO2: 5, XUHO2: 60,
  KH: 10, KH2O: 5, XKH2O: 60, KO: 10, KHO2: 5, XKHO2: 60, LH: 15, LH2O: 10, XLH2O: 65,
  LO: 10, LHO2: 5, XLHO2: 60, ZH: 20, ZH2O: 40, XZH2O: 160, ZO: 10, ZHO2: 5, XZHO2: 60,
  GH: 10, GH2O: 15, XGH2O: 80, GO: 10, GHO2: 30, XGHO2: 150,
};

function getReactionVariants(compound) {
  const result = [];
  for (const r1 in REACTIONS) {
    for (const r2 in REACTIONS[r1]) {
      if (REACTIONS[r1][r2] === compound) {
        result.push([r1, r2]);
      }
    }
  }
  return result;
}

const ORDER_BUY = 'buy';
const ORDER_SELL = 'sell';
global.REACTIONS = REACTIONS;
global.REACTION_TIME = REACTION_TIME;
global.ORDER_BUY = ORDER_BUY;
global.ORDER_SELL = ORDER_SELL;

const DELTA = {
  1: [0, -1],  // TOP
  2: [1, -1],  // TOP_RIGHT
  3: [1, 0],   // RIGHT
  4: [1, 1],   // BOTTOM_RIGHT
  5: [0, 1],   // BOTTOM
  6: [-1, 1],  // BOTTOM_LEFT
  7: [-1, 0],  // LEFT
  8: [-1, -1], // TOP_LEFT
};

const OBSTACLE_TYPES = new Set([
  'spawn', 'controller', 'constructedWall', 'extension', 'link', 'storage', 'tower',
  'observer', 'powerSpawn', 'powerBank', 'lab', 'terminal', 'nuker', 'factory',
  'invaderCore', 'terminalNode',
]);

const STRUCTURE_CAPACITIES = {
  spawn: 300,
  extension: 50,
  tower: 1000,
  storage: 1000000,
  container: 2000,
  link: 800,
  terminal: 300000,
  lab: 2000,
  nuker: 300000,
  powerSpawn: 5000,
  factory: 50000,
};

const STRUCTURE_HITS = {
  spawn: 5000,
  extension: 1000,
  road: 5000,
  constructedWall: 300000000,
  rampart: 300000000,
  link: 1500,
  storage: 10000,
  tower: 3000,
  observer: 500,
  powerSpawn: 5000,
  lab: 500,
  terminal: 3000,
  container: 250000,
  nuker: 1000,
  factory: 1000,
  terminalNode: 2000000,
};

const BODYPART_COST = {
  move: 50,
  work: 100,
  carry: 50,
  attack: 80,
  ranged_attack: 150,
  heal: 250,
  claim: 600,
  tough: 10,
};

const CONTROLLER_DOWNGRADE = {
  1: 20000,
  2: 10000,
  3: 20000,
  4: 40000,
  5: 80000,
  6: 120000,
  7: 150000,
  8: 200000,
};

// Game.map searches a 60 by 60 room window. Equal-cost entries bubble up,
// and removal prefers the right child on a tie. This affects chosen exits.
function findRoomRoute(map, from, to, opts) {
  if (from === to) return [];
  const valid = /^[WE]\d+[NS]\d+$/;
  if (!valid.test(from) || !valid.test(to)) return ERR_NO_PATH;
  const [sx, sy] = roomNameToXY(from), [tx, ty] = roomNameToXY(to);
  const start = { room: from, cost: 0, score: 0 };
  const queue = [start], seen = new Map([[from, start]]);
  while (queue.length) {
    const node = queue[0], tail = queue.pop();
    if (node.room === to) {
      const route = [];
      for (let n = node; n.parent; n = n.parent) route.push({ exit: n.exit, room: n.room });
      return route.reverse();
    }
    node.closed = true;
    if (queue.length) {
      let i = 0;
      while (i * 2 + 1 < queue.length) {
        let child = i * 2 + 1;
        if (child + 1 < queue.length && queue[child + 1].score <= queue[child].score) child++;
        if (tail.score < queue[child].score) break;
        queue[i] = queue[child];
        i = child;
      }
      queue[i] = tail;
    }
    const exits = map.describeExits(node.room);
    for (const dir in exits) {
      const room = exits[dir];
      const known = seen.get(room);
      if (known?.closed) continue;
      const [x, y] = roomNameToXY(room);
      if (x <= sx - 30 || x > sx + 30 || y <= sy - 30 || y > sy + 30) continue;
      const cost = node.cost + (Number(opts?.routeCallback?.(room, node.room)) || 1);
      if (cost === Infinity || (known && known.cost <= cost)) continue;
      const next = { room, parent: node, exit: +dir, cost, score: cost + Math.abs(tx - x) + Math.abs(ty - y) };
      seen.set(room, next);
      let i = known ? queue.indexOf(known) : queue.length;
      while (i && next.score <= queue[(i - 1) >> 1].score) {
        queue[i] = queue[(i - 1) >> 1];
        i = (i - 1) >> 1;
      }
      queue[i] = next;
    }
  }
  return ERR_NO_PATH;
}

function roomNameToXY(name) {
  let xx = parseInt(name.substr(1), 10);
  let verticalPos = 2;
  if (xx >= 100) verticalPos = 4;
  else if (xx >= 10) verticalPos = 3;
  let yy = parseInt(name.substr(verticalPos + 1), 10);
  let horizontalDir = name.charAt(0);
  let verticalDir = name.charAt(verticalPos);
  if (horizontalDir === 'W' || horizontalDir === 'w') xx = -xx - 1;
  if (verticalDir === 'N' || verticalDir === 'n') yy = -yy - 1;
  return [xx, yy];
}

function getRoomNameFromXY(x, y) {
  const h = x < 0 ? 'W' + (-x - 1) : 'E' + x;
  const v = y < 0 ? 'N' + (-y - 1) : 'S' + y;
  return `${h}${v}`;
}

function getObjRoomName(o) {
  if (!o) return '';
  if (o.pos && o.pos.roomName) return o.pos.roomName;
  if (typeof o.room === 'string') return o.room;
  if (o.room && o.room.name) return o.room.name;
  return '';
}

const FAST_STORE_RESOURCES = new Set([...(global.RESOURCES_ALL || []),
  'energy', 'power', 'ops', 'H', 'O', 'U', 'L', 'K', 'Z', 'X', 'G', 'OH',
  'ZK', 'UL', 'UH', 'UO', 'KH', 'KO', 'LH', 'LO', 'ZH', 'ZO', 'GH', 'GO',
  'UH2O', 'UHO2', 'KH2O', 'KHO2', 'LH2O', 'LHO2', 'ZH2O', 'ZHO2', 'GH2O', 'GHO2',
  'XUH2O', 'XUHO2', 'XKH2O', 'XKHO2', 'XLH2O', 'XLHO2', 'XZH2O', 'XZHO2', 'XGH2O', 'XGHO2',
  'silicon', 'metal', 'biomass', 'mist', 'utrium_bar', 'lemergium_bar', 'zynthium_bar', 'keanium_bar',
  'ghodium_melt', 'oxidant', 'reductant', 'purifier', 'battery', 'composite', 'crystal', 'liquid',
  'wire', 'switch', 'transistor', 'microchip', 'circuit', 'device', 'cell', 'phlegm',
  'tissue', 'muscle', 'organoid', 'organism', 'alloy', 'tube', 'fixtures', 'frame',
  'hydraulics', 'machine', 'condensate', 'concentrate', 'extract', 'spirit', 'emanation', 'essence'
]);

const fastStoreProxyHandler = {
  get(target, prop, receiver) {
    if (prop in target) {
      return Reflect.get(target, prop, receiver);
    }
    if (typeof prop === 'string' && FAST_STORE_RESOURCES.has(prop)) {
      return 0;
    }
    return undefined;
  },
  set(target, prop, value, receiver) {
    if (typeof prop === 'string' && FAST_STORE_RESOURCES.has(prop)) {
      const num = Math.max(0, Number(value) || 0);
      if (num > 0) {
        // The DB retains zero keys. When a resource returns, Store enumerates
        // it in its original position, which affects multi-resource suppliers.
        const restoreOrder = target._data[prop] === 0;
        target._data[prop] = num;
        target[prop] = num;
        if (restoreOrder) {
          let after = false;
          for (const key in target._data) {
            if (key === prop) after = true;
            else if (after && target._data[key] > 0) {
              delete target[key];
              target[key] = target._data[key];
            }
          }
        }
      } else {
        target._data[prop] = 0;
        delete target[prop];
      }
      return true;
    }
    return Reflect.set(target, prop, value, receiver);
  },
  deleteProperty(target, prop) {
    if (typeof prop === 'string' && FAST_STORE_RESOURCES.has(prop)) {
      delete target._data[prop];
      delete target[prop];
      return true;
    }
    return Reflect.deleteProperty(target, prop);
  }
};

class FastStore {
  constructor(capacity, initial = {}) {
    Object.defineProperty(this, '_capacity', { value: capacity, writable: true, configurable: true, enumerable: false });
    Object.defineProperty(this, '_data', { value: Object.assign({}, initial), writable: true, configurable: true, enumerable: false });
    for (const [k, v] of Object.entries(this._data)) {
      if (v > 0) {
        this[k] = v;
      }
    }
    return new Proxy(this, fastStoreProxyHandler);
  }

  getCapacity(resource) {
    if (typeof this._capacity === 'number') {
      return this._capacity;
    }
    if (typeof this._capacity === 'function') {
      return this._capacity(resource, this._data);
    }
    if (this._capacity && typeof this._capacity === 'object') {
      return resource ? (this._capacity[resource] ?? null) : null;
    }
    return null;
  }

  getUsedCapacity(resource) {
    if (resource) {
      return this._data[resource] || 0;
    }
    let total = 0;
    for (const k of Object.keys(this._data)) {
      total += this._data[k] || 0;
    }
    return total;
  }

  getFreeCapacity(resource) {
    if (typeof this._capacity === 'number') {
      let total = 0;
      for (const k of Object.keys(this._data)) {
        total += this._data[k] || 0;
      }
      return Math.max(0, this._capacity - total);
    }
    const cap = this.getCapacity(resource);
    if (cap === null) return null;
    return Math.max(0, cap - this.getUsedCapacity(resource));
  }

  _take(resource, amount) {
    const avail = this._data[resource] || 0;
    const actual = Math.min(avail, Math.max(0, amount));
    const next = avail - actual;
    if (actual > 0) {
      if (!FAST_STORE_RESOURCES.has(resource)) this._data[resource] = next;
      this[resource] = next;
    }
    return actual;
  }

  _add(resource, amount) {
    const free = this.getFreeCapacity(resource);
    const actual = free !== null ? Math.min(free, Math.max(0, amount)) : Math.max(0, amount);
    const next = (this._data[resource] || 0) + actual;
    if (actual > 0) {
      if (!FAST_STORE_RESOURCES.has(resource)) this._data[resource] = next;
      this[resource] = next;
    }
    return actual;
  }
}

class LinkStore extends FastStore {
  constructor(initial = {}) {
    super({ energy: 800 }, initial);
  }

  getCapacity(resource) {
    if (!resource) return null;
    return resource === 'energy' ? 800 : null;
  }

  getUsedCapacity(resource) {
    if (!resource) return this._data.energy || 0;
    return resource === 'energy' ? (this._data.energy || 0) : null;
  }

  getFreeCapacity(resource) {
    if (resource && resource !== 'energy') return null;
    return Math.max(0, 800 - (this._data.energy || 0));
  }
}

class LabStore extends FastStore {
  constructor(initial = {}) {
    super(null, initial);
  }

  getCapacity(resource) {
    if (!resource) return null;
    if (resource === 'energy') return 2000;
    const currentMineral = Object.keys(this._data).find(k => k !== 'energy' && this._data[k] > 0);
    if (currentMineral && currentMineral !== resource) return null;
    return 3000;
  }

  getUsedCapacity(resource) {
    if (!resource) {
      let total = 0;
      for (const k of Object.keys(this._data)) total += this._data[k] || 0;
      return total;
    }
    if (resource !== 'energy') {
      const currentMineral = Object.keys(this._data).find(k => k !== 'energy' && this._data[k] > 0);
      if (currentMineral && currentMineral !== resource) return null;
    }
    return this._data[resource] || 0;
  }

  getFreeCapacity(resource) {
    if (!resource) return null;
    const cap = this.getCapacity(resource);
    if (cap === null) return null;
    return Math.max(0, cap - (this._data[resource] || 0));
  }
}

function calcResourcesWeight(creep) {
  let remaining = creep.store.getUsedCapacity(), weight = 0;
  // movement.js fills live CARRY parts from the tail, including mixed boosts.
  for (let i = creep.body.length - 1; remaining > 0 && i >= 0; --i) {
    const part = creep.body[i];
    if (part.type !== 'carry' || !part.hits) continue;
    remaining -= 50 * (BOOSTS.carry[part.boost]?.capacity || 1);
    weight++;
  }
  return weight;
}

function calcBodyEffectiveness(body, bodyPartType, methodName, basePower, withoutOldHits) {
  let power = 0;
  for (const part of body) {
    if (!(part.hits || (!withoutOldHits && part._oldHits)) || part.type !== bodyPartType) {
      continue;
    }
    let partPower = basePower;
    if (part.boost && BOOSTS[bodyPartType]?.[part.boost]?.[methodName]) {
      partPower *= BOOSTS[bodyPartType][part.boost][methodName];
    }
    power += partPower;
  }
  return power;
}

function applyDamageToCreep(creep, rawDamage) {
  let damageReduce = 0;
  let damageEffective = rawDamage;

  if (creep.body.some((p) => !!p.boost)) {
    for (let i = 0; i < creep.body.length; i++) {
      if (damageEffective <= 0) break;
      const part = creep.body[i];
      let damageRatio = 1;
      if (part.boost && BOOSTS[part.type]?.[part.boost]?.damage) {
        damageRatio = BOOSTS[part.type][part.boost].damage;
      }
      const partHitsEffective = part.hits / damageRatio;
      damageReduce += Math.min(partHitsEffective, damageEffective) * (1 - damageRatio);
      damageEffective -= Math.min(partHitsEffective, damageEffective);
    }
  }

  const damage = rawDamage - Math.round(damageReduce);
  creep.hits -= damage;
}

function recalcCreepBody(creep) {
  let remHits = creep.hits;
  for (let i = creep.body.length - 1; i >= 0; i--) {
    creep.body[i]._oldHits = creep.body[i]._oldHits || creep.body[i].hits;
    if (remHits > 100) creep.body[i].hits = 100;
    else creep.body[i].hits = Math.max(0, remHits);
    remHits = Math.max(0, remHits - 100);
  }
  creep.storeCapacity = calcBodyEffectiveness(creep.body, 'carry', 'capacity', 50, true);
  // Stores retain their own capacity; body boosts and destroyed CARRY parts
  // must update it as well as the legacy storeCapacity property.
  if (creep.store) creep.store._capacity = creep.storeCapacity;
}

class RoomPosition {
  constructor(x, y, roomName) {
    this.x = x;
    this.y = y;
    this.roomName = roomName;
    if (apiCounting && activeClock && activeClock.counting && activeClock.apiDepth === 0) activeClock.countOp('roomPosition_new');
  }

  isEqualTo(other, y) {
    if (typeof other === 'number') return other === this.x && y === this.y;
    if (!other) return false;
    const p = other.pos || other;
    return this.x === p.x && this.y === p.y && this.roomName === p.roomName;
  }

  getRangeTo(other, y) {
    if (typeof other === 'number') return Math.max(Math.abs(other - this.x), Math.abs(y - this.y));
    const p = other.pos || other;
    if (!p || p.roomName !== this.roomName) return Infinity;
    return Math.max(Math.abs(p.x - this.x), Math.abs(p.y - this.y));
  }

  inRangeTo(other, range, distance) {
    if (distance !== undefined) return this.getRangeTo(other, range) <= distance;
    return this.getRangeTo(other) <= range;
  }

  isNearTo(other, y) {
    return this.getRangeTo(other, y) <= 1;
  }

  findInRange(type, range, opts) {
    let objects = [];
    if (typeof type === 'number') {
      const room = global.Game && global.Game.rooms && global.Game.rooms[this.roomName];
      if (room) objects = room.find(type, opts);
    } else if (Array.isArray(type)) {
      objects = opts && opts.filter ? type.filter(opts.filter) : type;
    }
    return (objects || []).filter((o) => this.inRangeTo(o, range));
  }

  findClosestByRange(type, opts) {
    let objects = [];
    if (typeof type === 'number') {
      const room = global.Game && global.Game.rooms && global.Game.rooms[this.roomName];
      if (room) objects = room.find(type, opts);
    } else if (Array.isArray(type)) {
      objects = opts && opts.filter ? type.filter(opts.filter) : type;
    }
    if (!objects || !objects.length) return null;
    let closest = null, min = Infinity;
    for (const o of objects) {
      const r = this.getRangeTo(o);
      if (r < min) { min = r; closest = o; }
    }
    return closest;
  }

  getDirectionTo(other) {
    const p = other.pos || other;
    if (!p) return 0;
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    if (dx === 0 && dy < 0) return 1;
    if (dx > 0 && dy < 0) return 2;
    if (dx > 0 && dy === 0) return 3;
    if (dx > 0 && dy > 0) return 4;
    if (dx === 0 && dy > 0) return 5;
    if (dx < 0 && dy > 0) return 6;
    if (dx < 0 && dy === 0) return 7;
    if (dx < 0 && dy < 0) return 8;
    return 0;
  }

  findPathTo(firstArg, secondArg, opts) {
    let targetPos;
    let options = opts;
    if (typeof firstArg === 'number') {
      targetPos = new RoomPosition(firstArg, secondArg, this.roomName);
    } else if (firstArg?.pos) {
      targetPos = firstArg.pos;
      options = secondArg;
    } else if (firstArg?.x !== undefined && firstArg?.y !== undefined) {
      targetPos = firstArg;
      options = secondArg;
    }
    if (!targetPos) return [];
    options = options || {};

    const room = global.Game?.rooms?.[this.roomName];
    if (!room) throw new Error(`Could not access room ${this.roomName}`);
    return room.findPath(this, targetPos, options);
  }

  findClosestByPath(type, opts) {
    let objects = [];
    if (typeof type === 'number') {
      const room = global.Game && global.Game.rooms && global.Game.rooms[this.roomName];
      if (room) objects = room.find(type, opts);
    } else if (Array.isArray(type)) {
      objects = opts && opts.filter ? type.filter(opts.filter) : type;
    }
    if (!objects || !objects.length) return null;
    const here = objects.find(o => this.isEqualTo(o));
    if (here) return here;
    // A single multi-goal search uses the room grid and the same tie-break as
    // the engine: the last object adjacent to the endpoint wins.
    const goals = objects.map(o => ({ pos: o.pos || o, range: 1 }));
    const { path } = PathFinder.search(this, goals, {
      maxRooms: 1, maxOps: opts?.maxOps,
      plainCost: opts?.ignoreRoads ? 1 : 2, swampCost: opts?.ignoreRoads ? 5 : 10,
      roomCallback: roomName => pathCosts(roomName, opts),
    });
    const end = path.length ? path[path.length - 1] : this;
    return objects.findLast(o => end.isNearTo(o)) || null;
  }

  look() {
    const room = global.Game?.rooms?.[this.roomName];
    return room ? room.lookAt(this.x, this.y) : [];
  }

  lookFor(type) {
    const room = global.Game?.rooms?.[this.roomName];
    return room ? room.lookForAt(type, this.x, this.y) : [];
  }

  createFlag(name, color, secondaryColor) {
    const room = global.Game?.rooms?.[this.roomName];
    return room ? room.createFlag(this.x, this.y, name, color, secondaryColor) : ERR_NOT_FOUND;
  }

  createConstructionSite(structureType, name) {
    if (global.Game && global.Game.rooms && global.Game.rooms[this.roomName]) {
      return global.Game.rooms[this.roomName].createConstructionSite(this.x, this.y, structureType, name);
    }
    return ERR_NOT_OWNER;
  }
}

class RoomTerrain {
  constructor(roomName) {
    this._roomName = roomName;
    const room = activeFastEngine?.getRoom(roomName);
    this._buffer = room ? room.terrain : Buffer.alloc(2500, activeFastEngine?._boundaryRooms?.has(roomName) ? 1 : 0);
  }
  get(x, y) {
    if (x < 0 || x > 49 || y < 0 || y > 49) return 0;
    return this._buffer[y * 50 + x] & 3;
  }
  getRawBuffer(destinationArray) {
    if (destinationArray) {
      if (destinationArray.length < 2500) return ERR_INVALID_ARGS;
      for (let i = 0; i < 2500; i++) destinationArray[i] = this._buffer[i];
      return destinationArray;
    }
    return new Uint8Array(this._buffer);
  }
}

function getVisualBucket(roomName) {
  const key = roomName || '';
  const map = activeFastEngine?._visuals;
  if (!map) return [];
  if (!map.has(key)) map.set(key, []);
  return map.get(key);
}

class RoomVisual {
  constructor(roomName) {
    this.roomName = roomName;
  }
  _push(entry) {
    getVisualBucket(this.roomName).push(JSON.stringify(entry));
    return this;
  }
  line(x1, y1, x2, y2, style) {
    if (x1 && typeof x1 === 'object') {
      style = x2;
      x2 = y1.x; y2 = y1.y;
      y1 = x1.y; x1 = x1.x;
    }
    return this._push({ t: 'l', x1, y1, x2, y2, s: style });
  }
  circle(x, y, style) {
    if (x && typeof x === 'object') {
      style = y; y = x.y; x = x.x;
    }
    return this._push({ t: 'c', x, y, s: style });
  }
  rect(x, y, w, h, style) {
    if (x && typeof x === 'object') {
      style = h; h = w; w = y; y = x.y; x = x.x;
    }
    return this._push({ t: 'r', x, y, w, h, s: style });
  }
  poly(points, style) {
    const pts = (points || []).map(p => (Array.isArray(p) ? p : [p.x, p.y]));
    return this._push({ t: 'p', points: pts, s: style });
  }
  text(text, x, y, style) {
    if (x && typeof x === 'object') {
      style = y; y = x.y; x = x.x;
    }
    return this._push({ t: 't', text: String(text), x, y, s: style });
  }
  clear() {
    if (activeFastEngine?._visuals) activeFastEngine._visuals.set(this.roomName || '', []);
    return this;
  }
  getSize() {
    const list = getVisualBucket(this.roomName);
    return list.length ? list.join('\n').length + 1 : 0;
  }
  export() {
    const list = getVisualBucket(this.roomName);
    return list.length ? list.join('\n') + '\n' : '';
  }
  import(val) {
    if (typeof val === 'string' && val.length) {
      const bucket = getVisualBucket(this.roomName);
      for (const line of val.split('\n')) {
        if (line.trim()) bucket.push(line);
      }
    }
    return this;
  }
}

class MapVisual {
  _bucket() {
    if (!activeFastEngine) return [];
    if (!activeFastEngine._mapVisuals) activeFastEngine._mapVisuals = [];
    return activeFastEngine._mapVisuals;
  }
  _push(entry) {
    this._bucket().push(JSON.stringify(entry));
    return this;
  }
  line(pos1, pos2, style) {
    return this._push({ t: 'l', p1: { x: pos1.x, y: pos1.y, n: pos1.roomName }, p2: { x: pos2.x, y: pos2.y, n: pos2.roomName }, s: style });
  }
  circle(pos, style) {
    return this._push({ t: 'c', p: { x: pos.x, y: pos.y, n: pos.roomName }, s: style });
  }
  rect(pos, width, height, style) {
    return this._push({ t: 'r', p: { x: pos.x, y: pos.y, n: pos.roomName }, w: width, h: height, s: style });
  }
  poly(points, style) {
    const pts = (points || []).map(p => ({ x: p.x, y: p.y, n: p.roomName }));
    return this._push({ t: 'p', points: pts, s: style });
  }
  text(text, pos, style) {
    return this._push({ t: 't', text: String(text), p: { x: pos.x, y: pos.y, n: pos.roomName }, s: style });
  }
  clear() {
    if (activeFastEngine) activeFastEngine._mapVisuals = [];
    return this;
  }
  getSize() {
    const list = this._bucket();
    return list.length ? list.join('\n').length + 1 : 0;
  }
  export() {
    const list = this._bucket();
    return list.length ? list.join('\n') + '\n' : '';
  }
  import(val) {
    if (typeof val === 'string' && val.length) {
      const bucket = this._bucket();
      for (const line of val.split('\n')) {
        if (line.trim()) bucket.push(line);
      }
    }
    return this;
  }
}

class RoomObject {
  constructor(x = 0, y = 0, roomName = '') {
    this.x = x;
    this.y = y;
    this.room = roomName ? (global.Game?.rooms?.[roomName] || null) : null;
    this.pos = new RoomPosition(x, y, roomName || (this.room?.name || ''));
    this.effects = [];
  }
}

function safeAssign(target, attrs) {
  if (!attrs) return target;
  for (const [k, v] of Object.entries(attrs)) {
    try {
      // Raw DB fields such as observer.observeRoom can shadow API methods.
      if (typeof target[k] !== 'function') target[k] = v;
    } catch (e) {
      // Ignore read-only getters defined on prototype chain
    }
  }
  return target;
}

function checkStructureAgainstController(structure) {
  const user = structure.user || structure.owner?.username;
  if (!user) return true;

  const room = (typeof structure.room === 'object' && structure.room) ? structure.room : (activeFastEngine?.getRoom(structure.room || structure.pos?.roomName) || null);
  const controller = room?.controller;
  const controllerUser = controller?.user || controller?.owner?.username;

  if (!controller || controller.level < 1 || controllerUser !== user) {
    return false;
  }

  const allowedTable = CONTROLLER_STRUCTURES[structure.structureType];
  if (!allowedTable) return true;

  let allowedRemaining = allowedTable[controller.level] || 0;
  if (allowedRemaining === 0) return false;

  if (allowedTable[8] === 1) {
    return allowedRemaining !== 0;
  }

  let foundSelf = false;
  const objectDist = Math.max(Math.abs(structure.x - controller.x), Math.abs(structure.y - controller.y));
  const structs = room?.structures || [];
  for (let i = 0; i < structs.length; i++) {
    const compareObj = structs[i];
    const compareUser = compareObj.user || compareObj.owner?.username;
    if (compareObj.structureType === structure.structureType && compareUser === user) {
      const compareDist = Math.max(Math.abs(compareObj.x - controller.x), Math.abs(compareObj.y - controller.y));
      if (compareDist < objectDist) {
        allowedRemaining--;
        if (allowedRemaining === 0) return false;
      } else if (!foundSelf && compareDist === objectDist) {
        if (structure === compareObj || structure.id === compareObj.id) {
          foundSelf = true;
        } else {
          allowedRemaining--;
          if (allowedRemaining === 0) return false;
        }
      }
    }
  }

  return true;
}

function structureRemains(s) {
  // Permanent border walls, controllers, portals, and keeper lairs have no hits field. Zero hits still means destroyed.
  return s.structureType === 'controller' || s.structureType === 'portal' || s.structureType === 'keeperLair' ||
    s.hits > 0 || (s.structureType === 'constructedWall' && s.hits === undefined);
}

// A controller someone else owns or has reserved keeps this user off the room's sources.
function heldByOther(controller, user) {
  return !!(controller && (controller.user && controller.user !== user ||
    controller.reservation && controller.reservation.user !== user));
}

class Structure extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this._intents = {};
    if (!this.pos) {
      this.pos = new RoomPosition(this.x, this.y, this.room?.name || attrs.room || '');
    }
  }
  destroy() {
    if (this.structureType === 'terminalNode' || this.structureType === 'controller' || this.structureType === 'portal' || this.structureType === 'keeperLair' || this.structureType === 'powerBank' || this.structureType === 'invaderCore') {
      return ERR_NOT_OWNER;
    }
    const isNeutral = ['road', 'container', 'constructedWall'].includes(this.structureType);
    if (isNeutral) {
      if (this.room?.controller?.user && !this.room.controller.my) return ERR_NOT_OWNER;
    } else if (!this.my) {
      return ERR_NOT_OWNER;
    }
    if (this.room?.engine?.creeps?.some(c => c.pos.roomName === this.pos.roomName && !c.my)) {
      return ERR_BUSY;
    }
    this._intents.destroy = {};
    const eng = this.room?.engine || activeFastEngine;
    if (eng) (eng._destroyIntents ||= []).push(this);
    return OK;
  }
  isActive() {
    return checkStructureAgainstController(this);
  }
  notifyWhenAttacked(enabled = true) {
    this.notifyWhenAttackedEnabled = enabled;
    return OK;
  }
}

// Fixtures use usernames as user IDs except for the two built-in NPCs.
function username(user) {
  return user === '2' ? 'Invader' : user === '3' ? 'Source Keeper' : user;
}

class OwnedStructure extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.owner = attrs.user ? { username: username(attrs.user) } : undefined;
    this.my = attrs.my !== undefined ? attrs.my : (attrs.user === (this.room?.engine?.options?.user || 'user'));
  }
}

class StructureContainer extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'container';
    this.type = 'container';
    this.nextDecayTime = attrs.nextDecayTime || 0;
  }
  get storeCapacity() {
    return this.store?.getCapacity() ?? 2000;
  }
  get ticksToDecay() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.nextDecayTime ? Math.max(0, this.nextDecayTime - time) : 0;
  }
}

class StructureRoad extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'road';
    this.type = 'road';
    this.nextDecayTime = attrs.nextDecayTime || 0;
  }
  get ticksToDecay() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.nextDecayTime ? Math.max(0, this.nextDecayTime - time) : 0;
  }
}

class StructureWall extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'constructedWall';
    this.type = 'constructedWall';
  }
}

class StructurePortal extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'portal';
    this.type = 'portal';
    this.destination = attrs.destination || null;
    this.decayTime = attrs.decayTime || 0;
    this._ticksToDecay = attrs.ticksToDecay;
  }
  get ticksToDecay() {
    if (this.decayTime) {
      const time = this.room?.engine?.gameTime || global.Game?.time || 0;
      return Math.max(0, this.decayTime - time);
    }
    return this._ticksToDecay;
  }
  set ticksToDecay(v) {
    this._ticksToDecay = v;
  }
}

class StructureTerminalNode extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'terminalNode';
    this.type = 'terminalNode';
    this.hitsMax = attrs.hitsMax || global.TERMINAL_NODE_HITS || 2000000;
    this.hits = attrs.hits !== undefined ? attrs.hits : this.hitsMax;
    this._active = attrs.active !== undefined ? !!attrs.active : true;
  }
  isActive() {
    return !!this._active;
  }
}

class StructurePowerBank extends Structure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'powerBank';
    this.power = attrs.power || 0;
    this.ticksToDecay = attrs.ticksToDecay || 0;
  }
}

class StructureController extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'controller';
    this.type = 'controller';
    this.level = attrs.level || 0;
    this.progress = attrs.progress || 0;
    this.downgradeTime = attrs.downgradeTime || 0;
    this.safeMode = attrs.safeMode || 0;
    this.safeModeAvailable = attrs.safeModeAvailable || 0;
    this.safeModeCooldown = attrs.safeModeCooldown || 0;
    this.reservation = attrs.reservation || null;
    this.isPowerEnabled = !!attrs.isPowerEnabled;
    this._sign = attrs.sign || null;
  }
  // Keep the processor record separate from the bot-visible API.
  get sign() {
    const sign = this._sign;
    if (!sign) return undefined;
    return { username: sign.username ?? username(sign.user), text: sign.text,
      time: sign.time, datetime: new Date(sign.datetime) };
  }
  get progressTotal() {
    return (this.level > 0 && this.level < 8) ? (CONTROLLER_LEVELS[this.level] || 0) : undefined;
  }
  get safeMode() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this._safeMode > time ? this._safeMode - time : undefined;
  }
  set safeMode(value) { this._safeMode = value || 0; }
  get safeModeCooldown() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this._safeModeCooldown > time ? this._safeModeCooldown - time : undefined;
  }
  set safeModeCooldown(value) { this._safeModeCooldown = value || 0; }
  get upgradeBlocked() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this._upgradeBlocked > time ? this._upgradeBlocked - time : undefined;
  }
  set upgradeBlocked(value) { this._upgradeBlocked = value || 0; }
  get ticksToDowngrade() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.downgradeTime ? Math.max(0, this.downgradeTime - time) : 0;
  }
  activateSafeMode() {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.safeMode > 0 || this.safeModeCooldown > 0) return ERR_BUSY;
    if (this.safeModeAvailable <= 0) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.activateSafeMode = {};
    return OK;
  }
  unclaim() {
    if (!this.my) return ERR_NOT_OWNER;
    this._intents.unclaim = {};
    return OK;
  }
}

class StructureExtension extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'extension';
    this.type = 'extension';
  }
  get energy() {
    return this.store?.energy || 0;
  }
  get energyCapacity() {
    return this.store?.getCapacity('energy') || (EXTENSION_ENERGY_CAPACITY[this.room?.controller?.level || 0] || 50);
  }
}

class StructureExtractor extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'extractor';
    this.type = 'extractor';
    this.cooldown = attrs.cooldown || 0;
  }
}

class StructureFactory extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'factory';
    this.type = 'factory';
    this.level = attrs.level;
    this.cooldownTime = attrs.cooldownTime || 0;
  }
  get storeCapacity() {
    return this.store?.getCapacity() ?? 50000;
  }
  get cooldown() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return (this.cooldownTime && this.cooldownTime > time) ? (this.cooldownTime - time) : 0;
  }
  produce(resourceType, amount) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.cooldown > 0) return ERR_TIRED;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    this._intents.produce = { resourceType, amount };
    return OK;
  }
}

class StructureInvaderCore extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'invaderCore';
    this.type = 'invaderCore';
    this.level = attrs.level || 0;
    this.ticksToDeploy = attrs.ticksToDeploy || 0;
    this.spawning = attrs.spawning || null;
  }
}

class StructureKeeperLair extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'keeperLair';
    this.type = 'keeperLair';
    this.ticksToSpawn = attrs.ticksToSpawn || 0;
  }
}

class StructureNuker extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'nuker';
    this.cooldownTime = attrs.cooldownTime || 0;
  }
  get cooldown() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return (this.cooldownTime && this.cooldownTime > time) ? (this.cooldownTime - time) : 0;
  }
  get energy() { return this.store?.energy || 0; }
  get energyCapacity() { return 300000; }
  get ghodium() { return this.store?.G || 0; }
  get ghodiumCapacity() { return 5000; }
  launchNuke(pos) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!(pos instanceof RoomPosition)) return ERR_INVALID_ARGS;
    const target = this.room.engine.getRoom(pos.roomName);
    const protectedRoom = room => room && (room.novice > Date.now() || room.respawnArea > Date.now());
    if (protectedRoom(this.room) || protectedRoom(target)) return ERR_INVALID_TARGET;
    if (this.cooldown > 0) return ERR_TIRED;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    const [sx, sy] = roomNameToXY(this.pos.roomName), [tx, ty] = roomNameToXY(pos.roomName);
    if (Math.max(Math.abs(sx - tx), Math.abs(sy - ty)) > (global.NUKE_RANGE || 10)) return ERR_NOT_IN_RANGE;
    if (this.energy < 300000 || this.ghodium < 5000) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.launchNuke = { x: pos.x, y: pos.y, roomName: pos.roomName || pos.room };
    return OK;
  }
}

class StructureObserver extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'observer';
  }
  observeRoom(roomName) {
    if (!this.my) return ERR_NOT_OWNER;
    if (typeof roomName !== 'string' || !/^[WE]\d+[NS]\d+$/.test(roomName)) return ERR_INVALID_ARGS;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (Game.map.getRoomLinearDistance(this.pos.roomName, roomName) > (global.OBSERVER_RANGE ?? 10) &&
        !activeEffect(this, global.PWR_OPERATE_OBSERVER ?? 7, Game.time)) return ERR_NOT_IN_RANGE;
    this._intents.observeRoom = { roomName };
    return OK;
  }
}

class StructurePowerSpawn extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'powerSpawn';
  }
  get energy() { return this.store?.energy || 0; }
  get energyCapacity() { return 5000; }
  get power() { return this.store?.power || 0; }
  get powerCapacity() { return 100; }
  processPower() {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (this.energy < 50 || this.power < 1) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.processPower = {};
    return OK;
  }
}

class StructureStorage extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'storage';
  }
  get storeCapacity() {
    return this.store?.getCapacity() ?? 1000000;
  }
}

class StructureTower extends OwnedStructure {
  get energy() { return this.store?.energy || 0; }
  get energyCapacity() { return this.store?.getCapacity('energy') ?? 1000; }
  attack(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!target || !target.hits) return ERR_INVALID_TARGET;
    if (this.store.getUsedCapacity('energy') < 10) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.attack = { targetId: target.id };
    this.room?.engine?._intentActors.add(this);
    return OK;
  }
  heal(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!target || (target.type !== 'creep' && target.type !== 'powerCreep')) return ERR_INVALID_TARGET;
    if (this.store.getUsedCapacity('energy') < 10) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.heal = { targetId: target.id };
    this.room?.engine?._intentActors.add(this);
    return OK;
  }
  repair(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    // The API accepts an undamaged structure. Resolution skips the repair.
    if (!(target instanceof Structure) || !target.hitsMax || target.structureType === 'terminalNode') return ERR_INVALID_TARGET;
    if (this.store.getUsedCapacity('energy') < 10) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.repair = { targetId: target.id };
    this.room?.engine?._intentActors.add(this);
    return OK;
  }
}

class StructureRampart extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'rampart';
    this.isPublic = !!attrs.isPublic;
    this.nextDecayTime = attrs.nextDecayTime || 0;
  }
  get ticksToDecay() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.nextDecayTime ? Math.max(0, this.nextDecayTime - time) : 0;
  }
  setPublic(isPublic) {
    this.isPublic = !!isPublic;
    return OK;
  }
}

class StructureLink extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'link';
    this.cooldown = attrs.cooldown || 0;
    this._intents = {};
  }
  get energy() { return this.store?.energy || 0; }
  get energyCapacity() { return 800; }
  transferEnergy(target, amount) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (amount !== undefined && amount < 0) return ERR_INVALID_ARGS;
    if (!target || !target.id || target.structureType !== 'link' || target === this) return ERR_INVALID_TARGET;
    if (!target.my) return ERR_NOT_OWNER;
    if (target.isActive && !target.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (this.cooldown > 0) return ERR_TIRED;
    if (this.energy === 0) return ERR_NOT_ENOUGH_ENERGY;
    if (!amount) {
      amount = Math.min(this.energy, target.store.getFreeCapacity('energy'));
    }
    if (this.energy < amount) return ERR_NOT_ENOUGH_ENERGY;
    if (target.store.getFreeCapacity('energy') < amount) return ERR_FULL;
    if (target.pos.roomName !== this.pos.roomName) return ERR_NOT_IN_RANGE;
    this._intents.transferEnergy = { targetId: target.id, amount };
    return OK;
  }
}

class StructureLab extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'lab';
    this.cooldownTime = attrs.cooldownTime || 0;
    this._intents = {};
  }
  get cooldown() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return (this.cooldownTime && this.cooldownTime > time) ? (this.cooldownTime - time) : 0;
  }
  get mineralType() {
    if (!this.store) return null;
    return Object.keys(this.store._data).find(k => k !== 'energy' && this.store._data[k] > 0) || null;
  }
  get mineralAmount() {
    if (!this.store) return 0;
    const type = this.mineralType;
    return type ? (this.store._data[type] || 0) : 0;
  }
  get mineralCapacity() { return 3000; }
  get energy() { return this.store?.energy || 0; }
  get energyCapacity() { return 2000; }
  runReaction(lab1, lab2) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.cooldown > 0) return ERR_TIRED;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!lab1 || !lab1.id || lab1.structureType !== 'lab' || lab1.id === this.id) return ERR_INVALID_TARGET;
    if (!lab2 || !lab2.id || lab2.structureType !== 'lab' || lab2.id === this.id) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(lab1) > 2 || this.pos.getRangeTo(lab2) > 2) return ERR_NOT_IN_RANGE;
    const reactionAmount = labReactionAmount(this);
    if (this.mineralAmount > this.mineralCapacity - reactionAmount) return ERR_FULL;
    if (lab1.mineralAmount < reactionAmount || lab2.mineralAmount < reactionAmount) return ERR_NOT_ENOUGH_RESOURCES;
    const product = REACTIONS[lab1.mineralType]?.[lab2.mineralType];
    if (!product || (this.mineralType && this.mineralType !== product)) return ERR_INVALID_ARGS;
    this._intents.runReaction = { lab1Id: lab1.id, lab2Id: lab2.id };
    return OK;
  }
  reverseReaction(lab1, lab2) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.cooldown > 0) return ERR_TIRED;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!lab1 || !lab1.id || lab1.structureType !== 'lab' || lab1.id === this.id) return ERR_INVALID_TARGET;
    if (!lab2 || !lab2.id || lab2.structureType !== 'lab' || lab2.id === this.id) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(lab1) > 2 || this.pos.getRangeTo(lab2) > 2) return ERR_NOT_IN_RANGE;
    if (lab1 === lab2) return ERR_INVALID_ARGS;
    const reactionAmount = labReactionAmount(this);
    if (!this.mineralType || this.mineralAmount < reactionAmount) return ERR_NOT_ENOUGH_RESOURCES;
    const variants = getReactionVariants(this.mineralType);
    const variant = variants.find(v =>
      (!lab1.mineralType || lab1.mineralType === v[0]) &&
      (!lab2.mineralType || lab2.mineralType === v[1])
    );
    if (!variant) return ERR_INVALID_ARGS;
    if ((lab1.mineralAmount + reactionAmount > lab1.mineralCapacity) ||
        (lab2.mineralAmount + reactionAmount > lab2.mineralCapacity)) {
      return ERR_FULL;
    }
    this._intents.reverseReaction = { lab1Id: lab1.id, lab2Id: lab2.id };
    return OK;
  }
  boostCreep(target, bodyPartsCount) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!target || target.type !== 'creep' || target.spawning) return ERR_INVALID_TARGET;
    if (!this.pos.isNearTo(target)) return ERR_NOT_IN_RANGE;
    if (this.energy < 20 || this.mineralAmount < 30) return ERR_NOT_ENOUGH_RESOURCES;
    const minType = this.mineralType;
    if (!minType) return ERR_NOT_ENOUGH_RESOURCES;
    const nonBoosted = target.body.filter(p => !p.boost && BOOSTS[p.type]?.[minType]);
    if (!nonBoosted.length) return ERR_NOT_FOUND;
    this._intents.boostCreep = { targetId: target.id, bodyPartsCount };
    return OK;
  }
  unboostCreep(target) {
    if (!target || target.type !== 'creep') return ERR_INVALID_TARGET;
    if (!this.my || !target.my) return ERR_NOT_OWNER;
    if (this.cooldown > 0) return ERR_TIRED;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!target.body.some(p => !!p.boost)) return ERR_NOT_FOUND;
    if (!this.pos.isNearTo(target)) return ERR_NOT_IN_RANGE;
    this._intents.unboostCreep = { targetId: target.id };
    return OK;
  }
}

function calcBodyCost(body) {
  return (body || []).reduce((sum, p) => sum + (BODYPART_COST[typeof p === 'string' ? p : p.type] || 0), 0);
}

function energySources(room, spawn, selected) {
  const usable = s => s && s.my && (s.structureType === 'spawn' || s.structureType === 'extension') && !s.off;
  if (selected) {
    const ids = new Set(selected.map(s => s?.id));
    const byId = new Map(room.structures.filter(usable).map(s => [s.id, s]));
    return [...ids].map(id => byId.get(id)).filter(Boolean);
  }
  const dist = s => Math.max(Math.abs(s.x - spawn.x), Math.abs(s.y - spawn.y));
  return room.structures.filter(usable).sort((a, b) =>
    (b.structureType === 'spawn') - (a.structureType === 'spawn') || dist(a) - dist(b));
}

function chargeEnergy(room, spawn, cost, selected) {
  const sources = energySources(room, spawn, selected);
  // Earlier actors may have spent the energy visible when the call was made.
  if (sources.reduce((sum, s) => sum + s.store.getUsedCapacity('energy'), 0) < cost) return false;
  for (const source of sources) {
    cost -= source.store._take('energy', cost);
    if (!cost) break;
  }
  return true;
}

// Keep insertion order even when an actor queues a different action first
// (e.g. move, then transfer). Overwriting an intent never changes that order.
function orderedIntents(actor) {
  return new Proxy({}, {
    set(intents, action, value) {
      actor.room?.engine?._intentActors.add(actor);
      intents[action] = value;
      return true;
    },
  });
}

class StructureSpawnSpawning {
  constructor(spawn, data) {
    Object.assign(this, data);
    Object.defineProperties(this, {
      remainingTime: { get: () => this.spawnTime - this.spawn.room.engine.gameTime },
      spawn: { value: spawn },
    });
  }
  cancel() {
    if (!this.spawn.my) return ERR_NOT_OWNER;
    this.spawn._intents.cancelSpawning = true;
    return OK;
  }
  setDirections(directions) {
    if (!this.spawn.my) return ERR_NOT_OWNER;
    if (!Array.isArray(directions) || !directions.length) return ERR_INVALID_ARGS;
    const dirs = [...new Set(directions.map(Number))];
    if (!dirs.length || dirs.some(d => !Number.isInteger(d) || d < 1 || d > 8)) return ERR_INVALID_ARGS;
    this.spawn._intents.setSpawnDirections = { directions: dirs };
    return OK;
  }
}

class StructureSpawn extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'spawn';
    this.type = 'spawn';
    this.spawning = attrs.spawning || null;
    this._intents = orderedIntents(this);
  }
  get energy() { return this.store?.energy || 0; }
  get energyCapacity() { return this.store?.getCapacity('energy') ?? 300; }
  set spawning(value) {
    this._spawning = value ? new StructureSpawnSpawning(this, value) : null;
  }
  get spawning() { return this._spawning; }
  get memory() {
    if (!global.Memory) return this._memory || {};
    if (!global.Memory.spawns) global.Memory.spawns = {};
    if (global.Memory.spawns[this.name] !== undefined) return global.Memory.spawns[this.name];
    if (this._memory !== undefined) return (global.Memory.spawns[this.name] = this._memory);
    return (global.Memory.spawns[this.name] = {});
  }
  set memory(val) {
    if (global.Memory) {
      if (!global.Memory.spawns) global.Memory.spawns = {};
      global.Memory.spawns[this.name] = val;
    } else {
      this._memory = val;
    }
  }
  canCreateCreep(body, name) {
    return this.spawnCreep(body, name || `Creep${this.room?.engine?.gameTime || 0}`, { dryRun: true });
  }
  spawnCreep(body, name, opts = {}) {
    if (!name || !opts || typeof opts !== 'object' || String(name).length > 100) return ERR_INVALID_ARGS;
    name = String(name);
    if (Object.hasOwn(Game.creeps, name)) return ERR_NAME_EXISTS;
    let directions;
    if (opts.directions !== undefined) {
      if (!Array.isArray(opts.directions)) return ERR_INVALID_ARGS;
      directions = [...new Set(opts.directions.map(Number))];
      if (!directions.length || directions.some(d => !Number.isInteger(d) || d < 1 || d > 8)) return ERR_INVALID_ARGS;
    }
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    // The game API reads last tick's off flag. The processor checks actual RCL.
    if (this.off) return ERR_RCL_NOT_ENOUGH;
    if (!Array.isArray(body) || !body.length || body.length > 50 ||
        body.some(part => !Object.hasOwn(BODYPART_COST, part))) return ERR_INVALID_ARGS;
    const selected = opts.energyStructures;
    if (selected && !Array.isArray(selected)) return ERR_INVALID_ARGS;
    const available = selected ? energySources(this.room, this, selected).reduce((sum, s) => sum + s.store.getUsedCapacity('energy'), 0) : this.room.energyAvailable;
    if (available < calcBodyCost(body)) return ERR_NOT_ENOUGH_ENERGY;
    if (opts.dryRun) return OK;
    Memory.creeps ||= {};
    Memory.creeps[name] = opts.memory || Memory.creeps[name] || {};
    const parts = body.map(type => ({ type, hits: 100 }));
    Game.creeps[name] = new Creep({ name, body: parts, pos: this.pos, room: this.room, my: true, _queued: true,
      user: this.user, spawning: true, hits: parts.length * 100, hitsMax: parts.length * 100,
      fatigue: 0, store: new FastStore(0) });
    this._intents.spawnCreep = { body: body.slice(), name, opts: { directions, energyStructures: selected?.slice() } };
    return OK;
  }
  createCreep(body, name, memory) {
    const res = this.spawnCreep(body, name, { memory });
    if (res === OK) return name;
    return res;
  }
  renewCreep(target) {
    if (this.spawning) return ERR_BUSY;
    if (!(target instanceof Creep) || target.spawning || target.body.some(p => p.type === 'claim')) return ERR_INVALID_TARGET;
    if (!this.my || !target.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!this.pos.isNearTo(target)) return ERR_NOT_IN_RANGE;
    const renewCost = Math.ceil(calcBodyCost(target.body) / 2.5 / target.body.length);
    if (this.room?.energyAvailable < renewCost) return ERR_NOT_ENOUGH_ENERGY;
    if (target.ticksToLive + Math.floor(600 / target.body.length) > 1500) return ERR_FULL;
    this._intents.renewCreep = { targetId: target.id };
    return OK;
  }
  recycleCreep(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!target || target.type !== 'creep') return ERR_INVALID_TARGET;
    if (!this.pos.isNearTo(target)) return ERR_NOT_IN_RANGE;
    this._intents.recycleCreep = { targetId: target.id };
    return OK;
  }
}
StructureSpawn.Spawning = StructureSpawnSpawning;

// Raw effects use absolute end ticks. Captures can encode the array as an
// object with numeric keys. The public API exposes a relative countdown.
function activeEffect(object, power, time) {
  return object.effects?.find(e => (e.power === power || e.effect === power) && e.endTime > time);
}

// All 19 Operator powers keyed by power id. POWER_INFO provides official numbers.
const CASTS = {
  2: { target: 'spawn', cooldown: 300, duration: 1000, range: 3, ops: 100 },
  3: { target: 'tower', cooldown: 10, duration: 100, range: 3, ops: 10 },
  4: { target: 'storage', cooldown: 800, duration: 1000, range: 3, ops: 100 },
  5: { target: 'lab', cooldown: 50, duration: 1000, range: 3, ops: 10 },
  6: { target: ['storage', 'terminal', 'container'], instant: true, cooldown: 50, range: 3, ops: 2 },
  7: { target: 'observer', cooldown: 400, duration: [200, 400, 600, 800, 1000], range: 3, ops: 10 },
  8: { target: 'terminal', cooldown: 500, duration: 1000, range: 3, ops: 100 },
  9: { target: 'spawn', cooldown: 5, duration: [10, 20, 30, 40, 50], range: 20, ops: 10 },
  10: { target: 'tower', cooldown: 0, duration: 5, range: 50, ops: 10 },
  11: { target: 'source', cooldown: 100, duration: [100, 200, 300, 400, 500], range: 3, ops: 100 },
  12: { self: true, cooldown: 20, duration: 50, ops: 100 },
  13: { target: 'source', cooldown: 100, duration: 300, range: 3, period: 15 },
  14: { target: 'mineral', cooldown: 100, duration: 100, range: 3, period: 10 },
  15: { target: 'terminal', cooldown: 8, duration: 10, range: 50, ops: 50 },
  16: { target: 'powerSpawn', cooldown: 800, duration: 1000, range: 3, ops: 200 },
  17: { target: ['constructedWall', 'rampart'], cooldown: 5, duration: [1, 2, 3, 4, 5], range: 3, ops: 5 },
  18: { target: 'controller', cooldown: 800, duration: 1000, range: 3, ops: 200 },
  19: { target: 'factory', cooldown: 800, duration: 1000, range: 3, ops: 100 },
};

function castInfo(id, level) {
  if (!Object.hasOwn(CASTS, id)) return null;
  const info = { ...CASTS[id], ...global.POWER_INFO?.[id] };
  const atLevel = value => Array.isArray(value) ? value[level - 1] : value;
  return { ...info, ops: atLevel(info.ops) || 0, duration: atLevel(info.duration), effect: atLevel(info.effect) };
}

// Attack, heal and repair share the official falloff. An operator's boost and an
// enemy's disruption then multiply it, in that order, before rounding down.
function towerAmount(tower, target, base, time) {
  const range = Math.max(Math.abs(target.x - tower.x), Math.abs(target.y - tower.y));
  let amount = base;
  if (range > 5) amount -= amount * 0.75 * (Math.min(range, 20) - 5) / 15;
  for (const [power, step] of [[global.PWR_OPERATE_TOWER ?? 3, 1], [global.PWR_DISRUPT_TOWER ?? 10, -1]]) {
    const effect = activeEffect({ effects: tower._actionEffects || tower.effects }, power, time);
    if (effect) amount *= global.POWER_INFO?.[power]?.effect[effect.level - 1] ?? (10 + step * effect.level) / 10;
  }
  return Math.floor(amount);
}

function labReactionAmount(lab) {
  const effect = activeEffect(lab, global.PWR_OPERATE_LAB ?? 5, lab.room.engine.gameTime);
  const bonus = effect ? (global.POWER_INFO?.[effect.power]?.effect[effect.level - 1] ?? 2 * effect.level) : 0;
  return (global.LAB_REACTION_AMOUNT ?? 5) + bonus;
}

function terminalMultiplier(terminal, time) {
  const effect = activeEffect(terminal, global.PWR_OPERATE_TERMINAL ?? 8, time);
  if (!effect) return 1;
  return global.POWER_INFO?.[effect.power]?.effect[effect.level - 1] ?? (10 - effect.level) / 10;
}

class StructureTerminal extends OwnedStructure {
  constructor(attrs = {}) {
    super(attrs);
    this.structureType = 'terminal';
    this.cooldownTime = attrs.cooldownTime || 0;
    this._intents = {};
  }
  get storeCapacity() {
    return this.store?.getCapacity() ?? 300000;
  }
  get cooldown() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return (this.cooldownTime && this.cooldownTime > time) ? (this.cooldownTime - time) : 0;
  }
  send(resourceType, amount, targetRoomName, description) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (activeEffect(this, global.PWR_DISRUPT_TERMINAL ?? 15, this.room?.engine?.gameTime || 0)) return ERR_INVALID_TARGET;
    if (!/^(W|E)\d+(N|S)\d+$/.test(targetRoomName)) return ERR_INVALID_ARGS;
    if (!amount || amount <= 0) return ERR_INVALID_ARGS;
    if (!this.store || (this.store[resourceType] || 0) < amount) return ERR_NOT_ENOUGH_RESOURCES;
    if (this.cooldown > 0) return ERR_TIRED;
    const range = global.Game.map.getRoomLinearDistance(this.pos.roomName, targetRoomName, true);
    const cost = Math.ceil(amount * (1 - Math.exp(-range / 30)));
    if (resourceType !== 'energy' && (this.store.energy || 0) < cost) return ERR_NOT_ENOUGH_RESOURCES;
    if (resourceType === 'energy' && (this.store.energy || 0) < amount + cost) return ERR_NOT_ENOUGH_RESOURCES;
    if (description && (typeof description !== 'string' || description.length > 100)) return ERR_INVALID_ARGS;
    this._intents.send = { resourceType, amount, targetRoomName, description };
    return OK;
  }
}

class ConstructionSite extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'constructionSite';
    this.progress = attrs.progress || 0;
    this.progressTotal = attrs.progressTotal || 0;
    this.structureType = attrs.structureType || 'road';
    this.owner = attrs.user ? { username: username(attrs.user) } : (attrs.owner || undefined);
    this.my = attrs.my !== undefined ? attrs.my : (attrs.user === (this.room?.engine?.options?.user || 'user'));
  }
  remove() {
    this._removed = true;
    return OK;
  }
}

class Source extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'source';
    this.energy = attrs.energy !== undefined ? attrs.energy : 3000;
    this.energyCapacity = attrs.energyCapacity || 3000;
    this.nextRegenerationTime = attrs.nextRegenerationTime || 0;
  }
  get ticksToRegeneration() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.nextRegenerationTime ? Math.max(0, this.nextRegenerationTime - time) : undefined;
  }
  set ticksToRegeneration(val) {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    this.nextRegenerationTime = (val && time) ? (time + val) : null;
  }
}

class Mineral extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'mineral';
    this.mineralAmount = attrs.mineralAmount !== undefined ? attrs.mineralAmount : 70000;
    this.mineralType = attrs.mineralType || 'H';
    this.density = attrs.density || 3;
    this.nextRegenerationTime = attrs.nextRegenerationTime || 0;
  }
  get ticksToRegeneration() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.nextRegenerationTime ? Math.max(0, this.nextRegenerationTime - time) : undefined;
  }
  set ticksToRegeneration(val) {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    this.nextRegenerationTime = (val && time) ? (time + val) : null;
  }
}

class Deposit extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'deposit';
    this.depositType = attrs.depositType || 'silicon';
    this.cooldownTime = attrs.cooldownTime || 0;
    this.harvested = attrs.harvested || 0;
    this.decayTime = attrs.decayTime || 0;
  }
  get cooldown() {
    return Math.max(0, this.cooldownTime - this.room.engine.gameTime);
  }
  get lastCooldown() {
    return Math.ceil(0.001 * Math.pow(this.harvested, 1.2));
  }
  get ticksToDecay() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.decayTime ? Math.max(0, this.decayTime - time) : 0;
  }
}

class Resource extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'energy';
    this.resourceType = attrs.resourceType || 'energy';
    this.amount = attrs.amount || 0;
  }
}

class Tombstone extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'tombstone';
    // The official API shows a dead power creep here too.
    this.creep = attrs.creep || { name: attrs.creepName, id: attrs.creepId, owner: { username: username(attrs.user) } };
    this.deathTime = attrs.deathTime || 0;
    this.decayTime = attrs.decayTime || 0;
  }
  get ticksToDecay() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.decayTime ? Math.max(0, this.decayTime - time) : 0;
  }
}

class Ruin extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'ruin';
    this.destroyTime = attrs.destroyTime || 0;
    this.decayTime = attrs.decayTime || 0;
  }
  get ticksToDecay() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.decayTime ? Math.max(0, this.decayTime - time) : 0;
  }
}

class Flag extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'flag';
    this.name = attrs.name || '';
    this.color = attrs.color || COLOR_WHITE || 10;
    this.secondaryColor = attrs.secondaryColor || this.color;
  }
  get memory() {
    if (!global.Memory) return this._memory || {};
    if (!global.Memory.flags) global.Memory.flags = {};
    if (global.Memory.flags[this.name] !== undefined) return global.Memory.flags[this.name];
    if (this._memory !== undefined) return (global.Memory.flags[this.name] = this._memory);
    return (global.Memory.flags[this.name] = {});
  }
  set memory(val) {
    if (global.Memory) {
      if (!global.Memory.flags) global.Memory.flags = {};
      global.Memory.flags[this.name] = val;
    } else {
      this._memory = val;
    }
  }
  remove() {
    const engine = this.room?.engine || activeFastEngine;
    if (engine) (engine._flagIntents ||= []).push({ action: 'remove', flag: this });
    return OK;
  }
  setColor(color, secondaryColor = color) {
    if (!COLORS_ALL.includes(color) || !COLORS_ALL.includes(secondaryColor)) return ERR_INVALID_ARGS;
    const engine = this.room?.engine || activeFastEngine;
    if (engine) (engine._flagIntents ||= []).push({ action: 'setColor', flag: this, color, secondaryColor });
    return OK;
  }
  setPosition(x, y) {
    let tx = x, ty = y, roomName = this.pos?.roomName || this.room?.name;
    if (x && typeof x === 'object') {
      const p = x.pos || x;
      tx = p.x; ty = p.y; roomName = p.roomName || roomName;
    }
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || tx < 0 || tx > 49 || ty < 0 || ty > 49 || !roomName) return ERR_INVALID_ARGS;
    const engine = this.room?.engine || activeFastEngine;
    if (engine) (engine._flagIntents ||= []).push({ action: 'setPosition', flag: this, x: tx, y: ty, roomName });
    return OK;
  }
}

class Nuke extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'nuke';
    this.launchRoomName = attrs.launchRoomName || '';
    this.landTime = attrs.landTime || 0;
  }
  get timeToLand() {
    const time = this.room?.engine?.gameTime || global.Game?.time || 0;
    return this.landTime ? Math.max(0, this.landTime - time) : 0;
  }
}

class PowerCreep extends RoomObject {
  constructor(attrs = {}) {
    super(attrs.x || 0, attrs.y || 0, attrs.room || attrs.pos?.roomName);
    safeAssign(this, attrs);
    this.type = 'powerCreep';
    this.name = attrs.name || '';
    this.className = attrs.className || 'operator';
    this.level = attrs.level || 0;
    this.hits = attrs.hits !== undefined ? attrs.hits : ((this.level + 1) * 1000);
    this.hitsMax = attrs.hitsMax || ((this.level + 1) * 1000);
    this.powers = attrs.powers || {};
    this.owner = attrs.owner || (attrs.user ? { username: username(attrs.user) } : undefined);
    this.shard = attrs.shard !== undefined ? attrs.shard : (this.room ? (global.Game?.shard?.name || 'shard3') : undefined);
    this.deleteTime = attrs.deleteTime;
    this.spawnCooldownTime = attrs.spawnCooldownTime;
    this.ticksToLive = attrs.ticksToLive !== undefined ? attrs.ticksToLive : (attrs.ageTime ? Math.max(0, attrs.ageTime - (this.room?.engine?.gameTime || 0)) : undefined);
    this.saying = attrs.saying;
    this._intents = orderedIntents(this);
  }
  static create(name, className) {
    if (!name || typeof name !== 'string' || name.length > 100) return ERR_INVALID_ARGS;
    if (className !== (global.POWER_CLASS?.OPERATOR || 'operator')) return ERR_INVALID_ARGS;
    const engine = activeFastEngine;
    if (!engine) return ERR_INVALID_ARGS;
    if (engine._powerAccounts.some(pc => pc.name === name)) return ERR_NAME_EXISTS;
    const id = `pc_${engine.gameTime}_${engine._powerAccounts.length}`;
    const pc = engine._unspawnedPowerCreep({
      id, name, level: 0, className, hitsMax: 1000, storeCapacity: 100, powers: {}, spawnCooldownTime: undefined,
    });
    engine._powerAccounts.push(pc);
    if (global.Game?.powerCreeps) global.Game.powerCreeps[name] = pc;
    return OK;
  }
  get carry() { return this.store; }
  get carryCapacity() { return this.store?.getCapacity() ?? 0; }
  // The cooldown after a death is 8 hours of real time, as in the official engine.
  spawn(powerSpawn) {
    if (this.room) return ERR_BUSY;
    if (powerSpawn?.structureType !== 'powerSpawn') return ERR_INVALID_TARGET;
    if (!this.my || !powerSpawn.my) return ERR_NOT_OWNER;
    if (!powerSpawn.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (this.spawnCooldownTime > Date.now()) return ERR_TIRED;
    (Memory.powerCreeps ||= {})[this.name] ||= {};
    powerSpawn.room.engine._powerSpawnIntents.push({ powerCreep: this, powerSpawn });
    return OK;
  }
  suicide() {
    if (!this.room) return ERR_BUSY;
    if (!this.my) return ERR_NOT_OWNER;
    this._intents.suicide = true;
    return OK;
  }
  delete(cancel = false) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.room) return ERR_BUSY;
    if (cancel) {
      this.deleteTime = undefined;
    } else {
      this.deleteTime = Date.now() + (global.POWER_CREEP_DELETE_COOLDOWN || 24 * 3600 * 1000);
    }
    return OK;
  }
  rename(name) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.room) return ERR_BUSY;
    if (!name || typeof name !== 'string' || name.length > 100) return ERR_INVALID_ARGS;
    const engine = activeFastEngine;
    if (engine && engine._powerAccounts.some(pc => pc !== this && pc.name === name)) return ERR_NAME_EXISTS;
    const oldName = this.name;
    this.name = name;
    if (global.Game?.powerCreeps) {
      delete global.Game.powerCreeps[oldName];
      global.Game.powerCreeps[name] = this;
    }
    return OK;
  }
  upgrade(power) {
    if (!this.my) return ERR_NOT_OWNER;
    const info = global.POWER_INFO?.[power];
    if (!info || info.className !== this.className) return ERR_INVALID_ARGS;
    const curLevel = this.powers[power]?.level || 0;
    if (curLevel >= info.level.length) return ERR_FULL;
    if (this.level >= (global.POWER_CREEP_MAX_LEVEL || 25)) return ERR_FULL;
    if (this.level < info.level[curLevel]) return ERR_FULL;
    const engine = activeFastEngine;
    const gplLevel = global.Game?.gpl?.level || 0;
    const usedLevels = (engine?._powerAccounts || [this]).reduce((sum, pc) => sum + (pc.level || 0) + 1, 0);
    if (usedLevels > gplLevel) return ERR_NOT_ENOUGH_RESOURCES;
    this.powers[power] = { level: curLevel + 1, cooldown: this.powers[power]?.cooldown || 0 };
    this.level = (this.level || 0) + 1;
    this.hitsMax = (this.level + 1) * 1000;
    if (this.hits !== undefined) this.hits = Math.min(this.hitsMax, this.hits + 1000);
    const newCap = (this.level + 1) * 100;
    this.storeCapacity = newCap;
    if (this.store) this.store._capacity = newCap;
    return OK;
  }
  enableRoom(controller) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.room) return ERR_BUSY;
    if (!controller || controller.structureType !== 'controller') return ERR_INVALID_TARGET;
    if (controller.safeMode && !controller.my) return ERR_INVALID_TARGET;
    if (!this.pos.isNearTo(controller)) return ERR_NOT_IN_RANGE;
    this._intents.enableRoom = { targetId: controller.id };
    return OK;
  }
  say(message, isPublic = false) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.room) return ERR_BUSY;
    this._intents.say = { message: String(message).slice(0, 10), isPublic: !!isPublic };
    return OK;
  }
  cancelOrder(methodName) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.room) return ERR_BUSY;
    if (this._intents && Object.hasOwn(this._intents, methodName)) {
      delete this._intents[methodName];
      return OK;
    }
    return ERR_NOT_FOUND;
  }
  notifyWhenAttacked(enabled) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.room) return ERR_BUSY;
    if (typeof enabled !== 'boolean') return ERR_INVALID_ARGS;
    this.notifyWhenAttackedEnabled = enabled;
    return OK;
  }
  get memory() {
    if (!this.my) return undefined;
    return (Memory.powerCreeps ||= {})[this.name] ||= {};
  }
  set memory(val) {
    if (this.my && global.Memory) {
      (global.Memory.powerCreeps ||= {})[this.name] = val;
    }
  }
  usePower(id, target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.room) return ERR_BUSY;
    const controller = this.room.controller;
    if (controller && id !== PWR_GENERATE_OPS && (!controller.isPowerEnabled || !controller.my && controller.safeMode)) return ERR_INVALID_ARGS;
    const power = this.powers[id];
    if (!power?.level) return ERR_NO_BODYPART;
    const info = castInfo(id, power.level);
    if (!info && id !== PWR_GENERATE_OPS) return ERR_INVALID_ARGS;
    if (power.cooldown > 0) return ERR_TIRED;
    if (info) {
      if (this.store.getUsedCapacity('ops') < info.ops) return ERR_NOT_ENOUGH_RESOURCES;
      if (!info.self) {
        if (!target) return ERR_INVALID_TARGET;
        if (!this.pos.inRangeTo(target, info.range)) return ERR_NOT_IN_RANGE;
        if (!info.instant && activeEffect(target, id, this.room.engine.gameTime)?.level > power.level) return ERR_FULL;
      }
    }
    this._intents.usePower = { power: id, targetId: target?.id };
    return OK;
  }
  // A power creep has no body or fatigue. Otherwise it moves and carries through the same API as a creep.
  _unavailable() { return !this.room ? ERR_BUSY : this.my ? OK : ERR_NOT_OWNER; }
  move(direction) { return this._unavailable() || Creep.prototype.move.call(this, direction); }
  moveTo(...args) { return this._unavailable() || Creep.prototype.moveTo.apply(this, args); }
  moveByPath(path) { return this._unavailable() || Creep.prototype.moveByPath.call(this, path); }
  transfer(...args) { return this._unavailable() || Creep.prototype.transfer.apply(this, args); }
  withdraw(...args) { return this._unavailable() || Creep.prototype.withdraw.apply(this, args); }
  drop(...args) { return this._unavailable() || Creep.prototype.drop.apply(this, args); }
  pickup(target) { return this._unavailable() || Creep.prototype.pickup.call(this, target); }
  renew(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (!this.room) return ERR_BUSY;
    if (!['powerBank', 'powerSpawn'].includes(target?.structureType)) return ERR_INVALID_TARGET;
    if (target.structureType === 'powerSpawn' && !target.isActive()) return ERR_RCL_NOT_ENOUGH;
    if (!this.pos.isNearTo(target)) return ERR_NOT_IN_RANGE;
    this._intents.renew = { targetId: target.id };
    return OK;
  }
}

class CostMatrix {
  constructor() {
    this._bits = new Uint8Array(2500);
  }

  set(xx, yy, val) {
    xx = xx | 0;
    yy = yy | 0;
    this._bits[xx * 50 + yy] = Math.min(Math.max(0, val), 255);
  }

  get(xx, yy) {
    xx = xx | 0;
    yy = yy | 0;
    return this._bits[xx * 50 + yy];
  }

  clone() {
    const c = new CostMatrix();
    c._bits.set(this._bits);
    return c;
  }

  serialize() {
    return Array.from(new Uint32Array(this._bits.buffer));
  }

  static deserialize(data) {
    const c = new CostMatrix();
    c._bits = new Uint8Array(new Uint32Array(data).buffer);
    return c;
  }
}

// The driver owns native terrain globally. Reinitialize when switching engine instances.
let nativeTerrainOwner = null;
let activeFastEngine = null;
// set once a count=1 clock exists; read by RoomPosition's constructor (declared above the clock code)
let apiCounting = false;
// screeps-server-mockup World.updateEnvTerrain pads missing rooms on the
// increasing coordinate side of each axis. These are terrain, not visible rooms.
function boundaryRooms(rooms) {
  const boundary = new Set();
  for (const name of rooms.keys()) {
    const match = /^([WE])(\d+)([NS])(\d+)$/.exec(name);
    if (!match) continue;
    const [, ew, x, ns, y] = match;
    for (const neighbor of [ew + (+x + 1) + ns + y, ew + x + ns + (+y + 1)]) {
      if (!rooms.has(neighbor)) boundary.add(neighbor);
    }
  }
  return boundary;
}

function initNativePathfinder(engine) {
  engine._boundaryRooms = boundaryRooms(engine.rooms);
  engine.pathfinderBackend = 'javascript';
  engine._nativePathfinder = null;
  delete engine.pathfinderError;
  if (engine.options.pathfinder === 'javascript') return;
  const driverDir = path.join(simPaths.simulatorDir(), 'node_modules/@screeps/driver');
  try {
    const native = require(path.join(driverDir, 'native/build/Release/native'));
    const factory = require(path.join(driverDir, 'lib/path-finder'));
    const terrains = [...engine.rooms.values()].map(r => ({ room: r.name, terrain: r.terrain }));
    const walls = Buffer.alloc(2500, 1);
    for (const room of engine._boundaryRooms) terrains.push({ room, terrain: walls });
    factory.init(native, terrains);
    engine._nativePathfinder = factory.create(native);
    engine._nativePathfinder.make({ RoomPosition });
    engine.pathfinderBackend = 'native';
    nativeTerrainOwner = engine;
    engine._nativeTerrainDirty = false;
  } catch (error) {
    // Absence/ABI mismatch is allowed for portable offline tests; replay reports the backend.
    engine.pathfinderError = String(error.message);
  }
}

// Mirrors makePathfindingGrid2 in @screeps/engine/src/game/rooms.js.
function pathCosts(roomName, opts = {}) {
  if (!global.Game?.rooms?.[roomName]) return undefined;
  const grid = getPathfindingGrid2(roomName, opts);
  if (typeof opts.costCallback !== 'function') return grid;
  const clone = grid.clone();
  const custom = opts.costCallback(roomName, clone);
  return custom instanceof CostMatrix ? custom : clone;
}

function getPathfindingGrid2(roomName, opts = {}) {
  const room = global.Game.rooms[roomName];
  const cacheKey = `${!!opts.ignoreCreeps}:${!!opts.ignoreDestructibleStructures}:${!!opts.ignoreRoads}`;
  if (room._pathfindingGridTick !== room.engine.gameTime) {
    room._pathfindingGridTick = room.engine.gameTime;
    room._pathfindingGrids = new Map();
  }
  if (room._pathfindingGrids.has(cacheKey)) return room._pathfindingGrids.get(cacheKey);
  const costs = new CostMatrix();
  const obstacles = new Set([...OBSTACLE_TYPES, 'portal']);
  for (const s of [...room.sources, ...room.minerals, ...(room.deposits || [])]) costs.set(s.x, s.y, 255);
  if (opts.ignoreDestructibleStructures) {
    for (const type of ['constructedWall', 'spawn', 'extension', 'link', 'storage', 'observer', 'tower', 'powerBank', 'powerSpawn', 'lab', 'terminal']) obstacles.delete(type);
  }
  const safeMode = room.controller?.my && room.controller.safeMode;
  for (const s of room.structures) {
    if (obstacles.has(s.structureType) || (!opts.ignoreDestructibleStructures && s.structureType === 'rampart' && !s.my && !s.isPublic)) costs.set(s.x, s.y, 255);
    if (!opts.ignoreRoads && s.structureType === 'road' && costs.get(s.x, s.y) < 255) costs.set(s.x, s.y, 1);
  }
  if (!opts.ignoreCreeps) for (const pc of room.powerCreeps) {
    if (!safeMode || pc.my) costs.set(pc.x, pc.y, 255);
  }
  if (!opts.ignoreCreeps) for (const c of room.engine.creeps) {
    if (c.pos.roomName === roomName && (!safeMode || c.my)) costs.set(c.pos.x, c.pos.y, 255);
  }
  if (!opts.ignoreDestructibleStructures) for (const cs of room.constructionSites) {
    if (cs.my && OBSTACLE_TYPES.has(cs.structureType)) costs.set(cs.x, cs.y, 255);
  }
  room._pathfindingGrids.set(cacheKey, costs);
  return costs;
}

const PathFinder = {
  CostMatrix,
  search(origin, goal, options = {}) {
    const engine = activeFastEngine;
    if (engine?._nativePathfinder) {
      if (nativeTerrainOwner !== engine || engine._nativeTerrainDirty) initNativePathfinder(engine);
      if (engine._nativePathfinder) return engine._nativePathfinder.search(origin, goal, options);
    }
    const goals = (Array.isArray(goal) ? goal : [goal]).map((g) => {
      if (g.pos) return { pos: g.pos, range: g.range || 0 };
      return { pos: g, range: 0 };
    });
    const maxOps = options.maxOps || 2000;
    const plainCost = options.plainCost || 1;
    const swampCost = options.swampCost || 5;
    const roomCallback = options.roomCallback;

    const startKey = `${origin.roomName}:${origin.x},${origin.y}`;
    const openSet = [{ pos: origin, cost: 0, priority: 0 }];
    const cameFrom = new Map();
    const gScore = new Map();
    gScore.set(startKey, 0);

    function heuristic(pos) {
      let minH = Infinity;
      for (const g of goals) {
        if (g.pos.roomName === pos.roomName) {
          const d = Math.max(Math.abs(g.pos.x - pos.x), Math.abs(g.pos.y - pos.y));
          if (d < minH) minH = d;
        } else {
          const [x1, y1] = roomNameToXY(pos.roomName);
          const [x2, y2] = roomNameToXY(g.pos.roomName);
          const dist = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 50;
          if (dist < minH) minH = dist;
        }
      }
      return minH;
    }

    let ops = 0;
    let closestNode = origin;
    let closestDist = heuristic(origin);

    const cmCache = new Map();
    const getRoomCostMatrix = (roomName) => {
      if (!cmCache.has(roomName)) {
        let cm = null;
        if (roomCallback) {
          cm = roomCallback(roomName, new CostMatrix());
        }
        cmCache.set(roomName, cm);
      }
      return cmCache.get(roomName);
    };

    while (openSet.length > 0 && ops < maxOps) {
      ops++;
      openSet.sort((a, b) => a.priority - b.priority);
      const current = openSet.shift();
      const currPos = current.pos;
      const currKey = `${currPos.roomName}:${currPos.x},${currPos.y}`;

      for (const g of goals) {
        if (currPos.roomName === g.pos.roomName) {
          const dist = Math.max(Math.abs(currPos.x - g.pos.x), Math.abs(currPos.y - g.pos.y));
          if (dist <= g.range) {
            const path = [];
            let traceKey = currKey;
            while (cameFrom.has(traceKey)) {
              const node = cameFrom.get(traceKey);
              path.unshift(node.curr);
              traceKey = node.fromKey;
            }
            return { path, ops, cost: current.cost, incomplete: false };
          }
          if (dist < closestDist) {
            closestDist = dist;
            closestNode = currPos;
          }
        }
      }

      const deltas = [
        [0, -1], [1, -1], [1, 0], [1, 1],
        [0, 1], [-1, 1], [-1, 0], [-1, -1],
      ];

      for (const [dx, dy] of deltas) {
        let nx = currPos.x + dx;
        let ny = currPos.y + dy;
        let nr = currPos.roomName;

        if (nx < 0 || nx > 49 || ny < 0 || ny > 49) {
          const [rx, ry] = roomNameToXY(currPos.roomName);
          let nrx = rx, nry = ry;
          if (nx < 0) { nrx--; nx = 49; }
          else if (nx > 49) { nrx++; nx = 0; }
          else if (ny < 0) { nry--; ny = 49; }
          else if (ny > 49) { nry++; ny = 0; }
          nr = getRoomNameFromXY(nrx, nry);
        }

        const roomObj = global.Game?.rooms?.[nr] || (global.Game?.map ? { terrain: global.Game.map.getRoomTerrain(nr) } : null);
        if (!roomObj) continue;

        const cm = getRoomCostMatrix(nr);
        if (cm === false) continue;
        const customCost = cm?.get(nx, ny) || 0;
        if (customCost === 255) continue;
        const tVal = roomObj.getTerrain ? roomObj.getTerrain().get(nx, ny) : (roomObj.terrain ? roomObj.terrain.get(nx, ny) : 0);
        if (!customCost && (tVal & 1)) continue;
        const tileCost = customCost || ((tVal & 2) ? swampCost : plainCost);

        const nKey = `${nr}:${nx},${ny}`;
        const tentativeG = current.cost + tileCost;
        if (!gScore.has(nKey) || tentativeG < gScore.get(nKey)) {
          gScore.set(nKey, tentativeG);
          const nextPos = new RoomPosition(nx, ny, nr);
          cameFrom.set(nKey, { curr: nextPos, fromKey: currKey });
          openSet.push({
            pos: nextPos,
            cost: tentativeG,
            priority: tentativeG + heuristic(nextPos),
          });
        }
      }
    }

    const path = [];
    let traceKey = `${closestNode.roomName}:${closestNode.x},${closestNode.y}`;
    while (cameFrom.has(traceKey)) {
      const node = cameFrom.get(traceKey);
      path.unshift(node.curr);
      traceKey = node.fromKey;
    }
    return { path, ops, cost: gScore.get(traceKey) || 0, incomplete: true };
  },
};

class RoomState {
  constructor(name, engine) {
    this.name = name;
    this.engine = engine;
    this.terrain = Buffer.alloc(2500, 0);
    this.controller = null;
    this.sources = [];
    this.minerals = [];
    this.deposits = [];
    this.powerCreeps = [];
    this.structures = [];
    this.constructionSites = [];
    this.dropped = [];
    this.tombstones = [];
    this.ruins = [];
    this.nukes = [];
    this.flags = [];
    this.visual = new RoomVisual(this.name);
    this._pathfindingGridTick = -1;
    this._pathfindingGrids = null;
  }

  get energyAvailable() {
    let energy = 0;
    for (const s of this.structures) {
      if ((s.structureType === 'spawn' || s.structureType === 'extension') && s.my && !s.off) {
        energy += s.store.getUsedCapacity('energy');
      }
    }
    return energy;
  }

  get energyCapacityAvailable() {
    let cap = 0;
    for (const s of this.structures) {
      if ((s.structureType === 'spawn' || s.structureType === 'extension') && s.my && !s.off) {
        cap += s.store.getCapacity('energy') || 0;
      }
    }
    return cap;
  }

  get memory() {
    if (!global.Memory) return this._memory || {};
    if (!global.Memory.rooms) global.Memory.rooms = {};
    if (global.Memory.rooms[this.name] !== undefined) return global.Memory.rooms[this.name];
    if (this._memory !== undefined) return (global.Memory.rooms[this.name] = this._memory);
    return (global.Memory.rooms[this.name] = {});
  }

  set memory(val) {
    if (global.Memory) {
      if (!global.Memory.rooms) global.Memory.rooms = {};
      global.Memory.rooms[this.name] = val;
    } else {
      this._memory = val;
    }
  }

  _refreshStructCache() {
    this._stCacheRef = this.structures;
    this._stCacheLen = this.structures.length;
    this._cachedTerminal = undefined;
    this._cachedStorage = undefined;
    const active = [];
    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      const t = s.structureType;
      if (s.my) {
        if (t === 'terminal') this._cachedTerminal = s;
        else if (t === 'storage') this._cachedStorage = s;
      }
      if (t === 'tower' || t === 'link' || t === 'factory' || t === 'lab' ||
          t === 'terminal' || t === 'nuker' || t === 'powerSpawn' || t === 'spawn') {
        active.push(s);
      }
    }
    this._cachedActiveStructs = active;
  }

  get _activeStructs() {
    if (this._stCacheRef !== this.structures || this._stCacheLen !== this.structures.length) this._refreshStructCache();
    return this._cachedActiveStructs;
  }

  get terminal() {
    if (this._stCacheRef !== this.structures || this._stCacheLen !== this.structures.length) this._refreshStructCache();
    return this._cachedTerminal;
  }

  get storage() {
    if (this._stCacheRef !== this.structures || this._stCacheLen !== this.structures.length) this._refreshStructCache();
    return this._cachedStorage;
  }

  find(type, filter) {
    let res = [];
    switch (type) {
      case 1: // FIND_EXIT_TOP
      case 3: // FIND_EXIT_RIGHT
      case 5: // FIND_EXIT_BOTTOM
      case 7: // FIND_EXIT_LEFT
      case 10: // FIND_EXIT
        for (let y = 0; y < 50; y++) {
          for (let x = 0; x < 50; x++) {
            const edge = type === 1 ? y === 0 : type === 3 ? x === 49 : type === 5 ? y === 49 : type === 7 ? x === 0 : (x === 0 || x === 49 || y === 0 || y === 49);
            if (edge && !(this.terrain[y * 50 + x] & 1)) res.push(new RoomPosition(x, y, this.name));
          }
        }
        break;
      case 101: // FIND_CREEPS
      case 'creeps':
        res = this.engine.creeps.filter((c) => c.pos.roomName === this.name && c.ticksToLive > 0);
        break;
      case 102: // FIND_MY_CREEPS
      case 'myCreeps':
        res = this.engine.creeps.filter((c) => c.pos.roomName === this.name && c.my && c.ticksToLive > 0);
        break;
      case 103: // FIND_HOSTILE_CREEPS
      case 'hostileCreeps':
        res = this.engine.creeps.filter((c) => c.pos.roomName === this.name && !c.my && c.ticksToLive > 0);
        break;
      case 104: // FIND_SOURCES_ACTIVE
        res = this.sources.filter((s) => s.energy > 0);
        break;
      case 105: // FIND_SOURCES
      case 'sources':
        res = this.sources;
        break;
      case 106: // FIND_DROPPED_RESOURCES
      case 'dropped':
        res = this.dropped;
        break;
      case 107: // FIND_STRUCTURES
      case 'structures':
        res = this.structures;
        break;
      case 108: // FIND_MY_STRUCTURES
      case 'myStructures':
        res = this.structures.filter((s) => s.my === true);
        break;
      case 109: // FIND_HOSTILE_STRUCTURES
      case 'hostileStructures':
        res = this.structures.filter((s) => s.my === false);
        break;
      case 110: // FIND_FLAGS
      case 'flags':
        res = this.flags || [];
        break;
      case 111: // FIND_CONSTRUCTION_SITES
      case 'constructionSites':
        res = this.constructionSites;
        break;
      case 112: // FIND_MY_SPAWNS
      case 'mySpawns':
        res = this.structures.filter((s) => s.structureType === 'spawn' && s.my);
        break;
      case 113: // FIND_HOSTILE_SPAWNS
      case 'hostileSpawns':
        res = this.structures.filter((s) => s.structureType === 'spawn' && s.my === false);
        break;
      case 114: // FIND_MY_CONSTRUCTION_SITES
        res = this.constructionSites.filter((cs) => cs.my);
        break;
      case 115: // FIND_HOSTILE_CONSTRUCTION_SITES
        res = this.constructionSites.filter((cs) => cs.my === false);
        break;
      case 116: // FIND_MINERALS
      case 'minerals':
        res = this.minerals;
        break;
      case 117: // FIND_NUKES
        res = this.nukes || [];
        break;
      case 118: // FIND_TOMBSTONES
      case 'tombstones':
        res = this.tombstones;
        break;
      case 119: // FIND_POWER_CREEPS
        res = this.powerCreeps || [];
        break;
      case 120: // FIND_MY_POWER_CREEPS
        res = (this.powerCreeps || []).filter((pc) => pc.my);
        break;
      case 121: // FIND_HOSTILE_POWER_CREEPS
        res = (this.powerCreeps || []).filter((pc) => !pc.my);
        break;
      case 122: // FIND_DEPOSITS
      case 'deposits':
        res = this.deposits || [];
        break;
      case 123: // FIND_RUINS
      case 'ruins':
        res = this.ruins || [];
        break;
      default:
        res = [];
    }

    if (filter) {
      if (typeof filter === 'function') res = res.filter(filter);
      else if (typeof filter === 'object' && filter.filter) {
        if (typeof filter.filter === 'function') res = res.filter(filter.filter);
        else if (typeof filter.filter === 'object') {
          res = res.filter((item) => {
            for (const [k, v] of Object.entries(filter.filter)) {
              if (item[k] !== v) return false;
            }
            return true;
          });
        }
      }
    }
    return res;
  }

  lookAt(x, y) {
    const list = [];
    const tVal = this.terrain[y * 50 + x];
    list.push({ type: 'terrain', terrain: (tVal & 1) ? 'wall' : (tVal & 2) ? 'swamp' : 'plain' });
    for (const c of this.engine.creeps) {
      if (c.pos.roomName === this.name && c.pos.x === x && c.pos.y === y && c.ticksToLive > 0) {
        list.push({ type: 'creep', creep: c });
      }
    }
    for (const s of this.structures) {
      if (s.x === x && s.y === y) list.push({ type: 'structure', structure: s });
    }
    for (const cs of this.constructionSites) {
      if (cs.x === x && cs.y === y) list.push({ type: 'constructionSite', constructionSite: cs });
    }
    for (const d of this.dropped) {
      if (d.x === x && d.y === y) list.push({ type: 'energy', energy: d, resource: d });
    }
    for (const t of this.tombstones) {
      if (t.x === x && t.y === y) list.push({ type: 'tombstone', tombstone: t });
    }
    for (const nuke of this.nukes) {
      if (nuke.x === x && nuke.y === y) list.push({ type: 'nuke', nuke });
    }
    return list;
  }

  lookForAt(type, x, y) {
    const all = this.lookAt(x, y);
    return all.filter((item) => item.type === type).map((item) => item[type]);
  }

  lookAtArea(top, left, bottom, right, asArray = false) {
    if (asArray) {
      const results = [];
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const items = this.lookAt(x, y);
          for (const item of items) results.push({ x, y, ...item });
        }
      }
      return results;
    }
    const results = {};
    for (let y = top; y <= bottom; y++) {
      results[y] = {};
      for (let x = left; x <= right; x++) results[y][x] = this.lookAt(x, y);
    }
    return results;
  }

  lookForAtArea(type, top, left, bottom, right, asArray = false) {
    if (asArray) {
      const results = [];
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const items = this.lookForAt(type, x, y);
          for (const item of items) results.push({ x, y, [type]: item });
        }
      }
      return results;
    }
    const results = {};
    for (let y = top; y <= bottom; y++) {
      results[y] = {};
      for (let x = left; x <= right; x++) results[y][x] = this.lookForAt(type, x, y);
    }
    return results;
  }

  findExitTo(otherRoomName) {
    return Game.map.findExit(this.name, otherRoomName);
  }

  findPath(fromPos, toPos, opts = {}) {
    if (fromPos.roomName !== this.name || fromPos.isEqualTo(toPos)) return opts.serialize ? '' : [];
    const res = PathFinder.search(fromPos, { pos: toPos, range: Math.max(1, opts.range || 0) }, {
      plainCost: opts.plainCost || (opts.ignoreRoads ? 1 : 2),
      swampCost: opts.swampCost || (opts.ignoreRoads ? 5 : 10),
      maxOps: opts.maxOps === undefined && fromPos.roomName !== toPos.roomName && (opts.maxRooms === undefined || opts.maxRooms > 1) ? 20000 : opts.maxOps,
      maxRooms: opts.maxRooms,
      roomCallback: roomName => pathCosts(roomName, opts),
    });
    if (!opts.range && ((res.path.length && res.path[res.path.length - 1].isNearTo(toPos) && !res.path[res.path.length - 1].isEqualTo(toPos)) || (!res.path.length && fromPos.isNearTo(toPos)))) res.path.push(toPos);
    const result = [];
    let prev = fromPos;
    for (const p of res.path) {
      if (p.roomName !== this.name) break;
      result.push({ x: p.x, y: p.y, dx: p.x - prev.x, dy: p.y - prev.y, direction: prev.getDirectionTo(p) });
      prev = p;
    }
    return opts.serialize ? serializePath(result) : result;
  }

  getEventLog(raw = false) {
    const log = this._eventLog || [];
    return raw ? JSON.stringify(log) : log.slice();
  }

  getPositionAt(x, y) {
    if (x < 0 || y < 0 || x > 49 || y > 49) return null;
    return new RoomPosition(x, y, this.name);
  }

  getTerrain() {
    return new RoomTerrain(this.name);
  }

  createFlag(x, y, name, color = COLOR_WHITE || 10, secondaryColor = color) {
    if (x && typeof x === 'object') {
      secondaryColor = color;
      color = name ?? (COLOR_WHITE || 10);
      name = y;
      const p = x.pos || x;
      x = p.x; y = p.y;
      if (secondaryColor === undefined) secondaryColor = color;
    }
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 49 || y < 0 || y > 49) return ERR_INVALID_ARGS;
    if (!COLORS_ALL.includes(color) || !COLORS_ALL.includes(secondaryColor)) return ERR_INVALID_ARGS;
    const engine = this.engine;
    const existingNames = new Set(Object.keys(global.Game?.flags || {}));
    for (const fi of engine._flagIntents || []) if (fi.action === 'create') existingNames.add(fi.flag.name);
    if (name !== undefined && name !== null && name !== '') {
      name = String(name);
      if (name.length > 60) return ERR_INVALID_ARGS;
      if (existingNames.has(name)) return ERR_NAME_EXISTS;
    } else {
      let i = 1;
      while (existingNames.has(`Flag${i}`)) i++;
      name = `Flag${i}`;
    }
    if (existingNames.size >= (global.FLAGS_LIMIT || 10000)) return ERR_FULL;
    const flag = new Flag({ x, y, room: this.name, name, color, secondaryColor });
    flag.room = this;
    (engine._flagIntents ||= []).push({ action: 'create', room: this, flag });
    return name;
  }

  createConstructionSite(x, y, structureType, name) {
    if (x && typeof x === 'object') {
      name = structureType;
      structureType = y;
      const p = x.pos || x;
      x = p.x; y = p.y;
    }
    const costs = global.CONSTRUCTION_COST || { spawn: 15000, extension: 3000, road: 300, constructedWall: 1, rampart: 1, link: 5000, storage: 30000, tower: 5000, observer: 8000, powerSpawn: 100000, extractor: 5000, lab: 50000, terminal: 100000, container: 5000, nuker: 100000, factory: 100000 };
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 49 || y < 0 || y > 49 || !costs[structureType]) return ERR_INVALID_ARGS;
    if (this.controller?.level > 0 && !this.controller.my) return ERR_NOT_OWNER;
    const pending = this.engine._constructionIntents || (this.engine._constructionIntents = []);
    const totalSites = Object.keys(global.Game?.constructionSites || {}).length + pending.length;
    if (totalSites >= (global.MAX_CONSTRUCTION_SITES || 100)) return ERR_FULL;
    const id = `site_${this.name}_${this.engine.gameTime}_${x}_${y}_${pending.length}`;
    let progressTotal = costs[structureType];
    if (structureType === 'road') {
      const terrain = this.terrain[y * 50 + x];
      if (terrain & 2) progressTotal *= (global.CONSTRUCTION_COST_ROAD_SWAMP_RATIO || 5);
      if (terrain & 1) progressTotal *= (global.CONSTRUCTION_COST_ROAD_WALL_RATIO || 150);
    }
    const site = {
      id,
      type: 'constructionSite',
      structureType,
      name: structureType === 'spawn' ? (name || `Spawn${this.engine.gameTime}`) : undefined,
      x,
      y,
      pos: new RoomPosition(x, y, this.name),
      progress: 0,
      progressTotal,
      user: this.engine.user,
      my: true,
      room: this,
    };
    pending.push({ room: this, site: new ConstructionSite(site) });
    return OK;
  }
}
RoomState.Terrain = RoomTerrain;

function serializePath(path) {
  if (!Array.isArray(path)) {
    throw new Error('path is not an array');
  }
  let result = '';
  if (!path.length) {
    return result;
  }
  if (path[0].x < 0 || path[0].y < 0) {
    throw new Error('path coordinates cannot be negative');
  }
  result += path[0].x > 9 ? path[0].x : '0' + path[0].x;
  result += path[0].y > 9 ? path[0].y : '0' + path[0].y;

  for (let i = 0; i < path.length; i++) {
    result += path[i].direction;
  }
  return result;
}

function deserializePath(path) {
  if (typeof path !== 'string') {
    throw new Error('`path` is not a string');
  }
  const result = [];
  if (!path.length) {
    return result;
  }
  let x = parseInt(path.substring(0, 2), 10);
  let y = parseInt(path.substring(2, 4), 10);
  if (Number.isNaN(x) || Number.isNaN(y)) {
    throw new Error('`path` is not a valid serialized path string');
  }

  for (let i = 4; i < path.length; i++) {
    const direction = parseInt(path.charAt(i), 10);
    const offset = DELTA[direction];
    if (!offset) {
      throw new Error('`path` is not a valid serialized path string');
    }
    const [dx, dy] = offset;
    if (i > 4) {
      x += dx;
      y += dy;
    }
    result.push({
      x,
      y,
      dx,
      dy,
      direction,
    });
  }
  return result;
}

RoomState.serializePath = serializePath;
RoomState.deserializePath = deserializePath;

function acceptsResource(target, resource) {
  if (!target?.store?.getCapacity(resource)) return false;
  return resource === 'energy' || !['spawn', 'extension', 'tower', 'link'].includes(target.structureType);
}

// PWR_FORTIFY or an invulnerability effect makes a target invalid for damage.
function isProtected(target) {
  return !!target.effects?.some((e) => (e.power === 17 || e.effect === 1001) && e.ticksRemaining > 0);
}

// Only structures that players can build can be dismantled.
const NOT_BUILDABLE = new Set(['controller', 'keeperLair', 'invaderCore', 'powerBank', 'portal', 'terminalNode']);

// The API accepts any creep or structure, even a controller. Resolution ignores one without hits.
function isAttackable(target) {
  return target instanceof Creep || target instanceof PowerCreep || target instanceof Structure;
}

class Creep {
  constructor(attrs) {
    safeAssign(this, attrs);
    this.owner = attrs.owner || { username: username(this.user) };
    this._intents = orderedIntents(this);
  }

  move(direction) {
    if (this.spawning) return ERR_BUSY;
    if (direction instanceof Creep) {
      if (!this.pos.isNearTo(direction.pos)) return ERR_NOT_IN_RANGE;
      const dx = Math.sign(direction.pos.x - this.pos.x), dy = Math.sign(direction.pos.y - this.pos.y);
      this._intents.move = { dx, dy, followId: direction.id };
      return OK;
    }
    if (this.fatigue > 0) return ERR_TIRED;
    if (this.body && !this.body.some((p) => p.type === 'move' && p.hits > 0)) return ERR_NO_BODYPART;
    const d = DELTA[direction];
    if (!d) return ERR_INVALID_ARGS;
    this._intents.move = { direction, dx: d[0], dy: d[1] };
    return OK;
  }

  get ticksToLive() {
    if (this.spawning) return this._queued ? 1500 : undefined;
    if (this._ageTime != null) {
      const time = this.room?.engine?.gameTime || global.Game?.time || 0;
      return Math.max(0, this._ageTime - time);
    }
    return this._ticksToLive !== undefined ? this._ticksToLive : 1500;
  }

  set ticksToLive(val) {
    this._ticksToLive = val;
    const time = this.room?.engine?.gameTime || global.Game?.time;
    if (time != null && val != null) {
      this._ageTime = time + val;
    }
  }

  get memory() {
    if (!global.Memory) return this._memory || {};
    if (!global.Memory.creeps) global.Memory.creeps = {};
    if (global.Memory.creeps[this.name] !== undefined) return global.Memory.creeps[this.name];
    if (this._memory !== undefined) return (global.Memory.creeps[this.name] = this._memory);
    return (global.Memory.creeps[this.name] = {});
  }

  set memory(val) {
    if (global.Memory) {
      if (!global.Memory.creeps) global.Memory.creeps = {};
      global.Memory.creeps[this.name] = val;
    } else {
      this._memory = val;
    }
  }

  moveTo(firstArg, secondArg, opts) {
    if (this.spawning) return ERR_BUSY;
    let targetPos;
    let options = opts;
    if (typeof firstArg === 'number') {
      targetPos = new RoomPosition(firstArg, secondArg, this.pos.roomName);
    } else if (firstArg?.pos) {
      targetPos = firstArg.pos;
      options = secondArg;
    } else if (firstArg?.x !== undefined && firstArg?.y !== undefined) {
      targetPos = firstArg;
      options = secondArg;
    }
    if (!targetPos) return ERR_INVALID_TARGET;
    options = options || {};
    if (this.fatigue > 0 && !options.visualizePathStyle) return ERR_TIRED;
    if (this.body && !this.getActiveBodyparts('move')) return ERR_NO_BODYPART;
    const reusePath = options.reusePath !== undefined ? options.reusePath : 5;
    const serializeMemory = options.serializeMemory !== undefined ? options.serializeMemory : true;

    if (this.pos.isEqualTo(targetPos)) return OK;

    const gameTime = this.room?.engine?.gameTime || global.Game?.time || 0;

    // Check cached path in memory._move
    if (reusePath && this.memory && typeof this.memory === 'object' && this.memory._move) {
      const _move = this.memory._move;
      if (gameTime > _move.time + parseInt(reusePath, 10) || _move.room !== this.pos.roomName) {
        delete this.memory._move;
      } else if (_move.dest && _move.dest.room === targetPos.roomName && _move.dest.x === targetPos.x && _move.dest.y === targetPos.y) {
        let path = typeof _move.path === 'string' ? deserializePath(_move.path) : _move.path;
        const idx = (path || []).findIndex(p => p.x === this.pos.x && p.y === this.pos.y);
        if (idx !== -1) {
          path.splice(0, idx + 1);
          _move.path = serializeMemory ? serializePath(path) : path;
        }
        // The official call does not plan again until the used-up path expires.
        if (!path || !path.length) return this.pos.isNearTo(targetPos) ? OK : ERR_NO_PATH;
        const res = this.moveByPath(path);
        if (res === OK) return OK;
      }
    }

    if (options.noPathFinding) return ERR_NOT_FOUND;

    const path = this.pos.findPathTo(targetPos, options);
    if (reusePath && this.memory && typeof this.memory === 'object') {
      this.memory._move = {
        dest: { x: targetPos.x, y: targetPos.y, room: targetPos.roomName },
        time: gameTime,
        path: serializeMemory ? serializePath(path) : path,
        room: this.pos.roomName,
      };
    }
    if (!path || path.length === 0) {
      return ERR_NO_PATH;
    }
    return this.move(path[0].direction);
  }

  moveByPath(path) {
    if (this.spawning) return ERR_BUSY;
    if (Array.isArray(path) && path[0] instanceof RoomPosition) {
      const next = path.findIndex((p) => p.isEqualTo(this.pos)) + 1;
      if ((next === 0 && !path[0].isNearTo(this.pos)) || next >= path.length) return ERR_NOT_FOUND;
      return this.move(this.pos.getDirectionTo(path[next]));
    }
    const steps = typeof path === 'string' ? deserializePath(path) : path;
    if (!Array.isArray(steps)) return ERR_INVALID_ARGS;
    const cur = steps.find((p) => p.x - p.dx === this.pos.x && p.y - p.dy === this.pos.y);
    return cur ? this.move(cur.direction) : ERR_NOT_FOUND;
  }

  pull(target) {
    if (!target || target.type !== 'creep') return ERR_INVALID_TARGET;
    if (!this.pos.isNearTo(target)) return ERR_NOT_IN_RANGE;
    this._intents.pull = { targetId: target.id };
    return OK;
  }

  // Same checks in the same order as Creep.prototype.harvest in the official game/creeps.js.
  harvest(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (!this.body.some((p) => p.type === 'work' && p.hits > 0)) return ERR_NO_BODYPART;
    if (!target || (target.type !== 'source' && target.type !== 'mineral' && target.type !== 'deposit')) {
      return ERR_INVALID_TARGET;
    }
    // Checked before range, so an empty source or mineral reports the same code from anywhere.
    if (target.type === 'source' && !target.energy || target.type === 'mineral' && !target.mineralAmount) return ERR_NOT_ENOUGH_RESOURCES;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    if (target.type === 'source' && heldByOther(this.room?.controller, this.user)) return ERR_NOT_OWNER;
    if (target.type === 'deposit' && target.cooldown) return ERR_TIRED;
    if (target.type === 'mineral') {
      const room = target.room || (target.pos ? global.Game?.rooms?.[target.pos.roomName] : null);
      const extractor = room?.structures?.find(s => s.structureType === 'extractor' && s.pos.isEqualTo(target.pos));
      if (!extractor) return ERR_NOT_FOUND;
      if (extractor.owner && !extractor.my) return ERR_NOT_OWNER;
      if (!extractor.isActive()) return ERR_RCL_NOT_ENOUGH;
      if (extractor.cooldown > 0) return ERR_TIRED;
    }
    this._intents.harvest = { targetId: target.id };
    return OK;
  }

  transfer(target, resourceType, amount) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (amount < 0 || !RESOURCES_ALL.includes(resourceType)) return ERR_INVALID_ARGS;
    if (target?.structureType === 'controller' && resourceType === 'energy') return this.upgradeController(target);
    if ((target instanceof Creep && target.spawning) || !acceptsResource(target, resourceType)) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    const avail = this.store.getUsedCapacity(resourceType);
    if (!avail) return ERR_NOT_ENOUGH_RESOURCES;
    const targetFree = target.store.getFreeCapacity(resourceType);
    if (!targetFree) return ERR_FULL;
    if (!amount) amount = Math.min(avail, targetFree);
    if (amount > avail) return ERR_NOT_ENOUGH_RESOURCES;
    if (amount > targetFree) return ERR_FULL;
    this._intents.transfer = { targetId: target.id, resourceType, amount: parseInt(amount, 10) };
    return OK;
  }

  withdraw(target, resourceType, amount) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (amount < 0 || !RESOURCES_ALL.includes(resourceType)) return ERR_INVALID_ARGS;
    if (!target?.store || ['creep', 'powerCreep', 'nuker', 'powerBank'].includes(target.type)) return ERR_INVALID_TARGET;
    if (this.room?.controller?.safeMode && !this.room.controller.my) return ERR_NOT_OWNER;
    if (target.my === false && target.pos.lookFor('structure').some(s => s.structureType === 'rampart' && !s.my && !s.isPublic)) return ERR_NOT_OWNER;
    const avail = target.store.getUsedCapacity(resourceType);
    if (!avail && target.type !== 'tombstone' && !acceptsResource(target, resourceType)) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    const free = this.store.getFreeCapacity(resourceType);
    if (!amount) amount = Math.min(free, avail);
    if (!free || amount > free) return ERR_FULL;
    if (!amount || amount > avail) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.withdraw = { targetId: target.id, resourceType, amount: parseInt(amount, 10) };
    return OK;
  }

  pickup(target) {
    if (this.spawning) return ERR_BUSY;
    if (!target || target.type !== 'energy') return ERR_INVALID_TARGET;
    if (this.store.getFreeCapacity(target.resourceType || 'energy') === 0) return ERR_FULL;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    this._intents.pickup = { targetId: target.id };
    return OK;
  }

  drop(resourceType, amount) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (!RESOURCES_ALL.includes(resourceType)) return ERR_INVALID_ARGS;
    const avail = this.store.getUsedCapacity(resourceType);
    if (!avail || amount > avail) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.drop = { resourceType, amount: parseInt(amount || avail, 10) };
    return OK;
  }

  // The official API reports a lost body part before it looks at the target or its range.
  _cannotUse(type) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    return this.body.some((p) => p.type === type && p.hits > 0) ? OK : ERR_NO_BODYPART;
  }

  _cannotWork() {
    return this._cannotUse('work') || (this.store.getUsedCapacity('energy') > 0 ? OK : ERR_NOT_ENOUGH_RESOURCES);
  }

  _enemySafeMode() {
    const controller = this.room?.controller;
    return !!(controller && !controller.my && controller.safeMode);
  }

  build(target) {
    const refused = this._cannotWork();
    if (refused) return refused;
    if (!target || target.type !== 'constructionSite') return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 3) return ERR_NOT_IN_RANGE;
    if (this._siteBlocked(target)) return ERR_INVALID_TARGET;
    this._intents.build = { targetId: target.id };
    return OK;
  }

  // An obstacle cannot be built under a creep or another obstacle. Safe mode ignores other players' creeps.
  _siteBlocked({ structureType, x, y }) {
    if (!OBSTACLE_TYPES.has(structureType)) return false;
    const here = (o) => o.x === x && o.y === y, room = this.room, controller = room.controller;
    if ([...room.structures, ...room.sources, ...room.minerals, ...room.deposits, ...room.powerCreeps]
      .some((o) => here(o) && (!o.structureType || OBSTACLE_TYPES.has(o.structureType)))) return true;
    const ownOnly = controller?.my && controller.safeMode;
    return room.engine.creeps.some((c) => c.pos.roomName === room.name && here(c.pos) && (c.my || !ownOnly));
  }

  repair(target) {
    const refused = this._cannotWork();
    if (refused) return refused;
    // The API accepts an undamaged structure. Resolution skips the repair.
    if (!(target instanceof Structure) || target.structureType === 'terminalNode') return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 3) return ERR_NOT_IN_RANGE;
    this._intents.repair = { targetId: target.id };
    return OK;
  }

  attack(target) {
    const refused = this._cannotUse('attack');
    if (refused) return refused;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    if (!isAttackable(target) || isProtected(target)) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    this._intents.attack = { targetId: target.id };
    return OK;
  }

  rangedAttack(target) {
    const refused = this._cannotUse('ranged_attack');
    if (refused) return refused;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    if (!isAttackable(target)) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 3) return ERR_NOT_IN_RANGE;
    if (isProtected(target)) return ERR_INVALID_TARGET;
    this._intents.rangedAttack = { targetId: target.id };
    return OK;
  }

  rangedMassAttack() {
    const refused = this._cannotUse('ranged_attack');
    if (refused) return refused;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    this._intents.rangedMassAttack = true;
    return OK;
  }

  heal(target) {
    const refused = this._cannotUse('heal');
    if (refused) return refused;
    if (!target || (target.type !== 'creep' && target.type !== 'powerCreep')) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    this._intents.heal = { targetId: target.id };
    return OK;
  }

  rangedHeal(target) {
    const refused = this._cannotUse('heal');
    if (refused) return refused;
    if (!target || (target.type !== 'creep' && target.type !== 'powerCreep')) return ERR_INVALID_TARGET;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    if (this.pos.getRangeTo(target) > 3) return ERR_NOT_IN_RANGE;
    this._intents.rangedHeal = { targetId: target.id };
    return OK;
  }

  dismantle(target) {
    const refused = this._cannotUse('work');
    if (refused) return refused;
    if (!(target instanceof Structure) || NOT_BUILDABLE.has(target.structureType)) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    if (isProtected(target)) return ERR_INVALID_TARGET;
    this._intents.dismantle = { targetId: target.id };
    return OK;
  }

  upgradeController(target) {
    const refused = this._cannotWork();
    if (refused) return refused;
    if (!target || target.type !== 'controller') return ERR_INVALID_TARGET;
    if (target.upgradeBlocked) return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 3) return ERR_NOT_IN_RANGE;
    if (!target.my) return ERR_NOT_OWNER;
    this._intents.upgradeController = { targetId: target.id };
    return OK;
  }

  claimController(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    const engine = this.room.engine;
    if (engine._claimedRooms >= Game.gcl.level) return ERR_GCL_NOT_ENOUGH;
    if (!target || target.structureType !== 'controller') return ERR_INVALID_TARGET;
    if (!this.body.some((p) => p.type === 'claim' && p.hits > 0)) return ERR_NO_BODYPART;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    if (target.level > 0 || (target.reservation && target.reservation.user !== this.user)) return ERR_INVALID_TARGET;
    engine._claimedRooms++;
    this._intents.claimController = { targetId: target.id };
    return OK;
  }

  reserveController(target) {
    if (this.spawning) return ERR_BUSY;
    if (!target || target.structureType !== 'controller') return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    if (!this.body.some((p) => p.type === 'claim' && p.hits > 0)) return ERR_NO_BODYPART;
    this._intents.reserveController = { targetId: target.id };
    return OK;
  }

  attackController(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (!target || target.structureType !== 'controller') return ERR_INVALID_TARGET;
    if (this._cannotUse('claim')) return ERR_NO_BODYPART;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    if (!target.user && !target.reservation) return ERR_INVALID_TARGET;
    if (target.upgradeBlocked) return ERR_TIRED;
    if (this._enemySafeMode()) return ERR_NO_BODYPART;
    if (target.effects?.some((e) => e.effect === 1001 && e.ticksRemaining > 0)) return ERR_INVALID_TARGET;
    this._intents.attackController = { targetId: target.id };
    return OK;
  }

  signController(target, text) {
    if (this.spawning) return ERR_BUSY;
    if (!target || target.structureType !== 'controller') return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    this._intents.signController = { targetId: target.id, text: ('' + text).slice(0, 100) };
    return OK;
  }

  generateSafeMode(target) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (!target || target.structureType !== 'controller') return ERR_INVALID_TARGET;
    if (this.pos.getRangeTo(target) > 1) return ERR_NOT_IN_RANGE;
    const cost = global.SAFE_MODE_COST || 1000;
    if ((this.store?.getUsedCapacity('G') || 0) < cost) return ERR_NOT_ENOUGH_RESOURCES;
    this._intents.generateSafeMode = { targetId: target.id };
    return OK;
  }

  cancelOrder(methodName) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this._intents && Object.hasOwn(this._intents, methodName)) {
      delete this._intents[methodName];
      return OK;
    }
    return ERR_NOT_FOUND;
  }

  suicide() {
    this._intents.suicide = true;
    return OK;
  }

  notifyWhenAttacked(enabled) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    if (typeof enabled !== 'boolean') return ERR_INVALID_ARGS;
    this.notifyWhenAttackedEnabled = enabled;
    return OK;
  }

  say(message, isPublic = false) {
    if (!this.my) return ERR_NOT_OWNER;
    if (this.spawning) return ERR_BUSY;
    this._intents.say = { message: String(message).slice(0, 10), isPublic: !!isPublic };
    return OK;
  }

  get carry() { return this.store; }
  get carryCapacity() { return this.store?.getCapacity() ?? 0; }
  get saying() { return this._saying; }
  set saying(v) { this._saying = v; }

  getActiveBodyparts(type) {
    return this.body.filter((p) => p.type === type && p.hits > 0).length;
  }
}

const Store = FastStore;
const Room = RoomState;

const RawMemory = {
  _segments: {},
  _activeSegments: [],
  _publicSegments: new Set(),
  _defaultPublicSegment: null,
  _foreignSegments: {},
  _requestedForeign: null,
  _parsed: null,
  segments: {},
  foreignSegment: null,
  get interShardSegment() {
    return InterShardMemory.getLocal();
  },
  set interShardSegment(value) {
    InterShardMemory.setLocal(value);
  },
  get() {
    return JSON.stringify(this._parsed || global.Memory || {});
  },
  set(value) {
    try {
      this._parsed = JSON.parse(value);
      global.Memory = this._parsed;
    } catch (e) {}
  },
  getSegment(id) {
    return this._segments[id] || '';
  },
  setSegment(id, value) {
    this._segments[id] = String(value);
    if (id in this.segments) this.segments[id] = String(value);
  },
  setActiveSegments(ids) {
    if (!Array.isArray(ids)) throw new Error('ids must be an array');
    if (ids.length > 10) throw new Error('Only 10 memory segments can be active at the same time');
    this._activeSegments = ids.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 99);
  },
  setActiveForeignSegment(username, id) {
    if (username === null) {
      this._requestedForeign = null;
      return;
    }
    this._requestedForeign = { username: String(username), id: id !== undefined ? Number(id) : null };
  },
  setDefaultPublicSegment(id) {
    if (id === null) {
      this._defaultPublicSegment = null;
      return;
    }
    const n = Number(id);
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error(`"${id}" is not a valid segment id`);
    this._defaultPublicSegment = n;
  },
  setPublicSegments(ids) {
    if (!Array.isArray(ids)) throw new Error('ids must be an array');
    this._publicSegments = new Set(ids.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 99));
  },
  _commitTick() {
    if (!this._activeSegments.length && !this._requestedForeign && !this.foreignSegment) {
      let hasOwnSeg = false;
      for (const _ in this.segments) { hasOwnSeg = true; break; }
      if (!hasOwnSeg) return;
    }
    for (const [id, val] of Object.entries(this.segments)) {
      if (typeof val === 'string') {
        if (val.length > 102400) continue;
        this._segments[id] = val;
      }
    }
    const nextSegments = {};
    for (const id of this._activeSegments) {
      if (id in this._segments) nextSegments[id] = this._segments[id];
    }
    this.segments = nextSegments;
    if (this._requestedForeign) {
      const { username, id } = this._requestedForeign;
      const userMap = this._foreignSegments[username];
      const segId = id !== null ? id : userMap?._default;
      if (userMap && segId !== undefined && segId !== null && segId in userMap) {
        this.foreignSegment = { username, id: segId, data: userMap[segId] };
      } else {
        this.foreignSegment = null;
      }
    } else {
      this.foreignSegment = null;
    }
  },
};

const InterShardMemory = {
  _local: '',
  _remote: {},
  getLocal() {
    return this._local;
  },
  setLocal(value) {
    this._local = String(value);
  },
  getRemote(shard) {
    return this._remote[shard] || null;
  },
};

global.RoomObject = RoomObject;
global.Structure = Structure;
global.OwnedStructure = OwnedStructure;
global.StructureContainer = StructureContainer;
global.StructureRoad = StructureRoad;
global.StructureWall = StructureWall;
global.StructurePortal = StructurePortal;
global.StructureTerminalNode = StructureTerminalNode;
global.StructurePowerBank = StructurePowerBank;
global.StructureController = StructureController;
global.StructureExtension = StructureExtension;
global.StructureExtractor = StructureExtractor;
global.StructureFactory = StructureFactory;
global.StructureInvaderCore = StructureInvaderCore;
global.StructureKeeperLair = StructureKeeperLair;
global.StructureLab = StructureLab;
global.StructureLink = StructureLink;
global.StructureNuker = StructureNuker;
global.StructureObserver = StructureObserver;
global.StructurePowerSpawn = StructurePowerSpawn;
global.StructureRampart = StructureRampart;
global.StructureSpawn = StructureSpawn;
global.StructureStorage = StructureStorage;
global.StructureTerminal = StructureTerminal;
global.StructureTower = StructureTower;
global.ConstructionSite = ConstructionSite;
global.Source = Source;
global.Mineral = Mineral;
global.Deposit = Deposit;
global.Resource = Resource;
global.Tombstone = Tombstone;
global.Ruin = Ruin;
global.Flag = Flag;
global.Nuke = Nuke;
global.PowerCreep = PowerCreep;
global.RoomPosition = RoomPosition;
global.RoomVisual = RoomVisual;
global.MapVisual = MapVisual;
global.Room = RoomState;
global.Creep = Creep;
global.Store = FastStore;
global.PathFinder = PathFinder;
global.RawMemory = RawMemory;
global.InterShardMemory = InterShardMemory;

// Resolve from the engine's package first. The host simulator also installs
// lodash 4, whose sum(object) returns zero instead of summing store values.
function loadBotLodash() {
  const engineDir = path.join(simPaths.simulatorDir(), 'node_modules/@screeps/engine');
  try {
    return require(require.resolve('lodash', { paths: [engineDir] }));
  } catch {
    try { return require('lodash'); } catch { return undefined; }
  }
}
if (!global._) global._ = loadBotLodash();

class ModuleLoader {
  constructor(modules = {}, basePath = path.resolve(__dirname, '..')) {
    this.modules = modules;
    this.basePath = basePath;
    this._cache = {};
  }

  load(name) {
    return this.require(name);
  }

  require(name) {
    if (!name) throw new Error('Cannot require empty module name');
    let clean = name;
    if (clean.startsWith('./') || clean.startsWith('.\\')) {
      clean = clean.slice(2);
    }
    if (clean.endsWith('.js')) {
      clean = clean.slice(0, -3);
    }

    if (this._cache[clean]) {
      return this._cache[clean].exports;
    }

    // Check virtual modules
    if (this.modules && (this.modules[clean] !== undefined || this.modules[clean + '.js'] !== undefined)) {
      const code = this.modules[clean] ?? this.modules[clean + '.js'];
      const mod = { exports: {} };
      this._cache[clean] = mod;
      if (typeof code === 'function') {
        mod.exports = code;
      } else if (typeof code === 'string') {
        const fn = new Function('module', 'exports', 'require', '__filename', '__dirname', code);
        fn(mod, mod.exports, (dep) => this.require(dep), clean, '');
      } else {
        mod.exports = code;
      }
      return mod.exports;
    }

    if (this.strict && clean !== 'lodash') throw new Error(`Module not in frozen replay: ${clean}`);

    // Try filesystem root module
    const filePath = path.join(this.basePath, clean + '.js');
    if (fs.existsSync(filePath)) {
      const mod = { exports: {} };
      this._cache[clean] = mod;
      const code = fs.readFileSync(filePath, 'utf8');
      const fn = new Function('module', 'exports', 'require', '__filename', '__dirname', code);
      fn(mod, mod.exports, (dep) => this.require(dep), clean, this.basePath);
      return mod.exports;
    }

    if (clean === 'lodash' && global._) return global._;
    return require(name);
  }
}

function capturedMarketOrders(market = {}) {
  const orders = new Map();
  for (const order of market.orders || []) orders.set(order.id, { ...order });
  for (const order of market.myOrders || []) orders.set(order.id, { ...order, mine: true });
  return [...orders.values()];
}

// Official _create-energy routes newly dropped resources into a container on the tile first.
function createDroppedResource(engine, room, x, y, amount, resourceType = 'energy') {
  amount = Math.round(amount);
  if (amount <= 0) return;
  const container = room.structures.find(s => s.structureType === 'container' && s.x === x && s.y === y && s.hits > 0);
  if (container) {
    const stored = Math.min(amount, container.store.getFreeCapacity(resourceType));
    container.store._add(resourceType, stored);
    amount -= stored;
  }
  if (amount <= 0) return;
  let drop = room.dropped.find(d => d.x === x && d.y === y && d.resourceType === resourceType);
  if (!drop) {
    drop = { id: `drop_${room.name}_${engine.gameTime}_${x}_${y}_${resourceType}`, type: 'energy',
      resourceType, x, y, room: room.name, pos: new RoomPosition(x, y, room.name), amount: 0 };
    room.dropped.push(drop);
  }
  drop.amount += amount;
  drop[resourceType] = drop.amount;
}

// ---- Engine clock --------------------------------------------------------------
// The bot decides what to run from Game.cpu.getUsed(): the kernel admits a section
// only if "used + estimate" fits the tick budget, and the governor reads the bucket.
// By default getUsed() is the host's wall clock, so two runs of identical code on
// identical inputs schedule differently and drift apart (measured 2026-11-05: first
// divergence at tick 350). Two virtual modes remove the host from the loop:
//   step   getUsed() = reads so far this tick x stepMs. A pure activity proxy: the
//          kernel reads the clock around every section it runs.
//   model  getUsed() = tickBase + accepted intents x intentCost + reads x stepMs.
//          intentCost is the game's own 0.2 CPU per intent; tickBase is the amortised
//          Memory serialisation the engine never performs (live 0.72 CPU/tick,
//          memory.saveReport 2026-11-05); stepMs is calibrated so the mean tick matches
//          live (tools/fast-clock-calibrate.mjs).
// Select with options.clock (object or "model,step=0.01") or FASTENGINE_CLOCK. The
// default is "real", which changes nothing. Virtual modes also give the bot a
// deterministic Date for the duration of its loop. Unmodelled: pathfinding and
// Room.find cost, so a change that only makes the bot slower in JS shows no delta.
const INTENT_CPU = 0.2;
// stepMs fitted by tools/fast-clock-calibrate.mjs on the 2026-10-21 live-capture fixture with the
// bot at 2026-11-05, cpuLimit 20, bucket 10000, target mean tick 17.4 CPU (live: median 16.9, mean
// without the three largest ticks 17.4): about 410 reads and 31 billed intents per tick (refitted
// 2026-11-05 after intents were billed by the official rule, see FREE_INTENTS). Refit after the
// bot's clock-read pattern changes a lot (tools/fast-clock-calibrate.mjs <module dir> --mode ...).
const CLOCK_DEFAULTS = {
  step: { stepMs: 0.0428, intentCost: INTENT_CPU, tickBase: 0 },
  model: { stepMs: 0.0252, intentCost: INTENT_CPU, tickBase: 0.72 },
  // model with ops=1: counted API calls (about 1.0 CPU per tick) are charged, so the reads carry less
  modelOps: { stepMs: 0.02295 },
};
const CLOCK_ALIASES = { step: 'stepMs', intent: 'intentCost', base: 'tickBase', date: 'virtualDate', epoch: 'epochMs', count: 'countApi', ops: 'chargeOps', opscale: 'opScale' };
const MARKET_INTENTS = ['deal', 'createOrder', 'cancelOrder', 'changeOrderPrice', 'extendOrder'];
// The official runtime (@screeps/driver runtime.js, intents.set) charges 0.2 CPU for an
// intent only when that object has not already queued the same intent this tick, and
// never for say or pull. Repeating a call overwrites; it is not billed twice.
const FREE_INTENTS = { say: true, pull: true };
// count=1 only records JSON calls at least this long (characters); the cost is per kilobyte
const JSON_COUNT_MIN = 2000;
// ops=1 charges counted API calls (count=1) at these costs, measured in the official engine on
// 2026-11-05 with tools/clock-microbench.mjs (median of 12 ticks, ms per call on the dev host).
// js: runs inside the isolate, which executes JavaScript 2.13x slower than live (arith loop, same
// run), so it is scaled by opScale (default 1/2.13). native: C++ work whose rate matches live
// (JSON 9.7 us/KB against live 9.3 us/KB from memory.saveReport), charged unscaled.
// Left out on purpose, no stable per-call cost: moveTo and PathFinder.search (cost is per op and
// depends on path reuse), findClosestByPath, creep action wrappers (their intent is billed instead).
const DEFAULT_OP_SCALE = 1 / 2.13;
const OP_COSTS = {
  getObjectById: { ms: 0.000367 },
  find_first: { ms: 0.0027 },
  find_repeat: { ms: 0.0006 },
  store_getUsedCapacity: { ms: 0.00111 },
  store_getFreeCapacity: { ms: 0.00158 },
  store_getCapacity: { ms: 0.00111 },
  pos_getRangeTo: { ms: 0.00043 },
  pos_isNearTo: { ms: 0.00043 },
  pos_inRangeTo: { ms: 0.00043 },
  pos_findInRange: { ms: 0.0435 },
  pos_findClosestByRange: { ms: 0.0045 },
  roomPosition_new: { ms: 0.00053 },
  room_lookForAt: { ms: 0.00028 },
  getAllOrders_orders: { ms: 0.0055, native: true },
  json_stringify_kchars: { ms: 0.0097, native: true },
  json_parse_kchars: { ms: 0.018, native: true },
};
let activeClock = null;
let intentCountingInstalled = false;

function parseClockSpec(spec) {
  let given = {};
  if (typeof spec === 'string' && spec.trim()) {
    const parts = spec.trim().split(',');
    given.mode = parts[0].trim();
    for (const part of parts.slice(1)) {
      const [key, value] = part.split('=');
      given[CLOCK_ALIASES[key.trim()] || key.trim()] = Number(value);
    }
  } else if (spec && typeof spec === 'object') given = { ...spec };
  const mode = given.mode || 'real';
  if (!['real', 'step', 'model'].includes(mode)) throw new Error('FastEngine clock mode must be real, step or model, got ' + mode);
  const out = { mode, virtualDate: given.virtualDate === undefined ? 1 : given.virtualDate, epochMs: given.epochMs ?? Date.UTC(2026, 10, 5) };
  Object.assign(out, CLOCK_DEFAULTS[mode] || {});
  if (mode === 'model' && given.chargeOps && given.stepMs === undefined) out.stepMs = CLOCK_DEFAULTS.modelOps.stepMs;
  for (const key of ['stepMs', 'intentCost', 'tickBase']) {
    if (given[key] !== undefined) out[key] = given[key];
    if (mode !== 'real' && !(typeof out[key] === 'number' && isFinite(out[key]) && out[key] >= 0)) throw new Error('FastEngine clock ' + key + ' must be a number >= 0');
  }
  out.virtualDate = !!out.virtualDate;
  out.chargeOps = mode !== 'real' && !!given.chargeOps;
  if (out.chargeOps && mode !== 'model') throw new Error('FastEngine clock ops=1 needs mode model (step charges reads only)');
  out.opScale = given.opScale === undefined ? DEFAULT_OP_SCALE : given.opScale;
  if (!(typeof out.opScale === 'number' && isFinite(out.opScale) && out.opScale > 0)) throw new Error('FastEngine clock opScale must be a number > 0');
  out.countApi = mode !== 'real' && (!!given.countApi || out.chargeOps);
  return out;
}

// A Date whose clock is the game's. new Date() and Date.now() follow the game time;
// everything else (parse, UTC, prototype, instanceof) is the real Date.
function makeVirtualDate(RealDate, nowFn) {
  function VirtualDate(...args) {
    if (!new.target) return new RealDate(nowFn()).toString();
    return Reflect.construct(RealDate, args.length ? args : [nowFn()], new.target);
  }
  VirtualDate.prototype = RealDate.prototype;
  VirtualDate.now = nowFn;
  VirtualDate.parse = RealDate.parse;
  VirtualDate.UTC = RealDate.UTC;
  return VirtualDate;
}

class EngineClock {
  constructor(spec) {
    const s = parseClockSpec(spec);
    this.mode = s.mode;
    this.virtual = s.mode !== 'real';
    this.stepMs = s.stepMs;
    this.intentCost = s.intentCost;
    this.tickBase = s.tickBase;
    this.virtualDate = s.virtualDate;
    this.epochMs = s.epochMs;
    this.countApi = s.countApi;
    this.chargeOps = s.chargeOps;
    this.opScale = s.opScale;
    this.tickOpsCost = 0;
    this.counting = false;
    this.tickCalls = 0;
    this.tickIntents = 0;
    this.apiDepth = 0;
    this.tickOps = Object.create(null);
    this.findSeen = new Set();
    this.opTotals = Object.create(null);
    this.totals = { ticks: 0, calls: 0, intents: 0, used: 0, opsCost: 0 };
  }
  beginTick() {
    this.tickCalls = 0;
    this.tickIntents = 0;
    this.seenIntents = new WeakMap();
    this.apiDepth = 0;
    this.tickOps = Object.create(null);
    this.tickOpsCost = 0;
    this.findSeen.clear();
    activeClock = this;
  }
  // Count-only API accounting (count=1): how many of each engine call the bot made this tick.
  countOp(key, n = 1) {
    if (!this.counting) return;
    this.tickOps[key] = (this.tickOps[key] || 0) + n;
    if (this.chargeOps) {
      const cost = OP_COSTS[key];
      if (cost) this.tickOpsCost += n * cost.ms * (cost.native ? 1 : this.opScale);
    }
  }
  // Bill one accepted intent the way the official runtime does (see FREE_INTENTS).
  countIntent(object, name) {
    if (!this.counting || FREE_INTENTS[name]) return;
    let seen = this.seenIntents.get(object);
    if (!seen) this.seenIntents.set(object, (seen = new Set()));
    if (seen.has(name)) return;
    seen.add(name);
    this.tickIntents++;
  }
  value() {
    if (this.mode === 'step') return this.tickCalls * this.stepMs;
    return this.tickBase + this.tickIntents * this.intentCost + this.tickCalls * this.stepMs + this.tickOpsCost;
  }
  // Game.cpu.getUsed(): a read advances a virtual clock, never the host's.
  read(realStart) {
    if (!this.virtual) return performance.now() - (realStart || performance.now());
    this.tickCalls++;
    return this.value();
  }
  // CPU for the bucket at the end of the tick; not itself a read.
  tickUsed(realStart) {
    return this.virtual ? this.value() : performance.now() - realStart;
  }
  endTick(used) {
    this.totals.ticks++;
    this.totals.calls += this.tickCalls;
    this.totals.intents += this.tickIntents;
    this.totals.used += used;
    this.totals.opsCost += this.tickOpsCost;
    for (const key in this.tickOps) this.opTotals[key] = (this.opTotals[key] || 0) + this.tickOps[key];
  }
  runMain(fn, gameTime) {
    const RealDate = global.Date;
    this.counting = true;
    if (this.virtual && this.virtualDate) global.Date = makeVirtualDate(RealDate, () => this.epochMs + gameTime * 3000);
    const stringify = JSON.stringify, parse = JSON.parse;
    if (this.countApi) {
      // only large payloads are counted: the cost is per kilobyte, small calls are noise
      JSON.stringify = (...a) => { const r = stringify.apply(JSON, a); if (typeof r === 'string' && r.length >= JSON_COUNT_MIN) { this.countOp('json_stringify_calls'); this.countOp('json_stringify_kchars', r.length / 1000); } return r; };
      JSON.parse = (...a) => { if (typeof a[0] === 'string' && a[0].length >= JSON_COUNT_MIN) { this.countOp('json_parse_calls'); this.countOp('json_parse_kchars', a[0].length / 1000); } return parse.apply(JSON, a); };
    }
    try {
      return fn();
    } finally {
      this.counting = false;
      global.Date = RealDate;
      JSON.stringify = stringify;
      JSON.parse = parse;
    }
  }
  // Market intents live on Game.market, which is rebuilt each tick.
  wrapMarket(market) {
    if (!this.virtual || !market || market.__clockWrapped) return;
    for (const name of MARKET_INTENTS) {
      const original = market[name];
      if (typeof original !== 'function') continue;
      market[name] = function (...args) {
        const result = original.apply(this, args);
        // market calls are queued with intents.push, which bills every call
        if (result === 0 && activeClock && activeClock.counting) activeClock.tickIntents++;
        return result;
      };
    }
    if (this.countApi && typeof market.getAllOrders === 'function') {
      const original = market.getAllOrders;
      market.getAllOrders = function (...args) {
        const result = original.apply(this, args);
        if (activeClock && activeClock.counting) { activeClock.countOp('getAllOrders'); activeClock.countOp('getAllOrders_orders', Array.isArray(result) ? result.length : 0); }
        return result;
      };
    }
    Object.defineProperty(market, '__clockWrapped', { value: true });
  }
  stats() {
    const t = this.totals, n = t.ticks || 1;
    const out = { mode: this.mode, ticks: t.ticks, meanCalls: t.calls / n, meanIntents: t.intents / n, meanUsed: t.used / n, stepMs: this.stepMs, intentCost: this.intentCost, tickBase: this.tickBase };
    if (this.countApi) { out.meanOps = {}; for (const key in this.opTotals) out.meanOps[key] = this.opTotals[key] / n; }
    if (this.chargeOps) { out.meanOpsCost = t.opsCost / n; out.opScale = this.opScale; }
    return out;
  }
}

// Bill an intent when an action method that queues one returns OK, by the official rule
// (EngineClock.countIntent). Found by source, so a new action method is covered without a list.
function installIntentCounting() {
  if (intentCountingInstalled) return;
  intentCountingInstalled = true;
  const classes = [Creep, PowerCreep, Structure, OwnedStructure, StructureController, StructureFactory, StructureNuker,
    StructureObserver, StructurePowerSpawn, StructureTower, StructureLink, StructureLab, StructureSpawn, StructureTerminal];
  for (const cls of classes) {
    for (const name of Object.getOwnPropertyNames(cls.prototype)) {
      if (name === 'constructor') continue;
      const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, name);
      const fn = descriptor && descriptor.value;
      const queued = typeof fn === 'function' && !fn.__intentCounted ? /this\._intents\.([A-Za-z]+)\s*=/.exec(fn.toString()) : null;
      if (!queued) continue;
      const intentName = queued[1];
      const wrapped = function (...args) {
        const clock = activeClock;
        if (clock && clock.countApi) clock.apiDepth++;
        let result;
        try {
          result = fn.apply(this, args);
        } finally {
          if (clock && clock.countApi) clock.apiDepth--;
        }
        if ((result === 0 || result === undefined) && clock && !(intentName === 'spawnCreep' && args[2]?.dryRun)) clock.countIntent(this, intentName);
        return result;
      };
      wrapped.__intentCounted = true;
      cls.prototype[name] = wrapped;
    }
  }
}

// Count-only API accounting (clock option count=1). A call is the bot's own only at depth 0:
// engine code reached through another counted call (a creep action asking getRangeTo, find
// asking find) is part of that call's cost and is not counted again.
let apiCountingInstalled = false;
function installApiCounting() {
  if (apiCountingInstalled) return;
  apiCountingInstalled = true;
  apiCounting = true;
  const wrapCount = (target, name, key) => {
    const fn = target[name];
    if (typeof fn !== 'function' || fn.__apiCounted) return;
    const wrapped = function (...args) {
      const clock = activeClock;
      if (!clock || !clock.countApi) return fn.apply(this, args);
      if (clock.apiDepth === 0) clock.countOp(key);
      clock.apiDepth++;
      try {
        return fn.apply(this, args);
      } finally {
        clock.apiDepth--;
      }
    };
    wrapped.__apiCounted = true;
    target[name] = wrapped;
  };
  const find = RoomState.prototype.find;
  RoomState.prototype.find = function (type, filter) {
    const clock = activeClock;
    if (!clock || !clock.countApi) return find.call(this, type, filter);
    if (clock.apiDepth === 0) {
      const seenKey = this.name + '|' + type;
      if (clock.findSeen.has(seenKey)) clock.countOp('find_repeat');
      else { clock.findSeen.add(seenKey); clock.countOp('find_first'); }
    }
    clock.apiDepth++;
    try {
      return find.call(this, type, filter);
    } finally {
      clock.apiDepth--;
    }
  };
  RoomState.prototype.find.__apiCounted = true;
  for (const name of ['lookForAt', 'lookFor', 'lookAt', 'lookForAtArea', 'getTerrain', 'findPath', 'findExitTo']) wrapCount(RoomState.prototype, name, 'room_' + name);
  for (const name of ['getRangeTo', 'isNearTo', 'inRangeTo', 'getDirectionTo', 'findInRange', 'findClosestByRange', 'findClosestByPath', 'lookFor']) wrapCount(RoomPosition.prototype, name, 'pos_' + name);
  for (const name of ['moveTo', 'moveByPath']) wrapCount(Creep.prototype, name, 'creep_' + name);
  for (const cls of [FastStore, LinkStore, LabStore]) for (const name of ['getUsedCapacity', 'getFreeCapacity', 'getCapacity']) if (Object.prototype.hasOwnProperty.call(cls.prototype, name)) wrapCount(cls.prototype, name, 'store_' + name);
  const search = PathFinder.search;
  PathFinder.search = function (...args) {
    const clock = activeClock;
    const result = search.apply(this, args);
    if (clock && clock.countApi && clock.counting) { clock.countOp('pathfinder_search'); clock.countOp('pathfinder_ops', (result && result.ops) || 0); }
    return result;
  };
  PathFinder.search.__apiCounted = true;
}

// Fields that API methods add to a game object during the player loop. Every
// other field that appears there was attached by the bot.
const API_FIELDS = new Set(['_intents', '_memory', '_removed', 'notifyWhenAttackedEnabled']);

class FastEngine {
  constructor(options = {}) {
    this.options = options;
    this._clock = new EngineClock(options.clock !== undefined ? options.clock : process.env.FASTENGINE_CLOCK);
    if (this._clock.virtual) installIntentCounting();
    this._intentActors = new Set();
    if (this._clock.countApi) installApiCounting();
    this.primaryRoomName = options.roomName || 'W0N1';
    this.gameTime = options.gameTime || 1000;
    this.rooms = new Map();
    this.creeps = [];
    this.modules = options.modules || {};
    this.consoleBuffer = [];
    this.memory = JSON.parse(JSON.stringify(options.memory || {}));
    this._mainFn = null;
    this.market = options.market || {};
    this.credits = options.market?.credits ?? options.credits ?? 0;
    this.marketOrders = capturedMarketOrders(options.market);
    this.marketHistory = options.market?.history || {};
    this.incomingTransactions = options.market?.incomingTransactions ? options.market.incomingTransactions.slice() : [];
    this.outgoingTransactions = options.market?.outgoingTransactions ? options.market.outgoingTransactions.slice() : [];
    this.globalIntents = { deal: [] };

    const primary = new RoomState(this.primaryRoomName, this);
    this.rooms.set(this.primaryRoomName, primary);
  }

  getRoom(roomName) {
    if (!roomName) return this.rooms.get(this.roomName) || null;
    return this.rooms.get(roomName) || null;
  }

  getOrCreateRoom(roomName) {
    let r = this.rooms.get(roomName);
    if (!r) {
      r = new RoomState(roomName, this);
      this.rooms.set(roomName, r);
    }
    return r;
  }

  get roomName() {
    return this.primaryRoomName || this.rooms.keys().next().value || 'W0N1';
  }
  set roomName(val) {
    this.primaryRoomName = val;
    this.getOrCreateRoom(val);
  }

  get terrain() {
    return this.getOrCreateRoom(this.roomName).terrain;
  }
  set terrain(val) {
    this.getOrCreateRoom(this.roomName).terrain = val;
  }

  get structures() {
    const all = [];
    for (const r of this.rooms.values()) all.push(...r.structures);
    return all;
  }
  get sources() {
    const all = [];
    for (const r of this.rooms.values()) all.push(...r.sources);
    return all;
  }
  get constructionSites() {
    const all = [];
    for (const r of this.rooms.values()) all.push(...r.constructionSites);
    return all;
  }
  set constructionSites(val) {
    for (const r of this.rooms.values()) r.constructionSites = [];
    for (const cs of val) {
      const rn = cs.pos?.roomName || cs.room || this.roomName;
      this.getOrCreateRoom(rn).constructionSites.push(cs);
    }
  }
  get dropped() {
    const all = [];
    for (const r of this.rooms.values()) all.push(...r.dropped);
    return all;
  }
  set dropped(val) {
    for (const r of this.rooms.values()) r.dropped = [];
    for (const d of val) {
      const rn = d.pos?.roomName || d.room || this.roomName;
      this.getOrCreateRoom(rn).dropped.push(d);
    }
  }
  get tombstones() {
    const all = [];
    for (const r of this.rooms.values()) all.push(...r.tombstones);
    return all;
  }
  set tombstones(val) {
    for (const r of this.rooms.values()) r.tombstones = [];
    for (const t of val) {
      const rn = t.pos?.roomName || t.room || this.roomName;
      this.getOrCreateRoom(rn).tombstones.push(t);
    }
  }
  get controller() {
    const r = this.getRoom(this.roomName);
    return r ? r.controller : null;
  }
  set controller(val) {
    const r = this.getOrCreateRoom(this.roomName);
    r.controller = val;
  }

  setTerrain(terrainData, roomName = this.roomName) {
    this._nativeTerrainDirty = true;
    const room = this.getOrCreateRoom(roomName);
    if (Buffer.isBuffer(terrainData)) {
      room.terrain = terrainData;
    } else if (typeof terrainData === 'string') {
      room.terrain = Buffer.from(terrainData, 'base64');
    }
  }

  init(fixture) {
    // Replay may supply the oracle's exact tables. Small offline fixtures need no external install.
    if (fixture.constants) Object.assign(global, fixture.constants);
    this.environment = fixture.environment || {};
    this._constructionIntents = [];
    this._marketIntents = [];
    this._npcRunner = null;
    this._objectTickSequence = 0;
    this._timedEffects = [];
    this._generatedIds = new Map();
    this._powerAccounts = [];
    this._powerSpawnIntents = [];
    this._scriptedOpponents = fixture.scriptedOpponents;
    this._intentActors.clear();
    delete this.npcRulesHash;
    if (fixture.gameTime) this.gameTime = fixture.gameTime;
    if (fixture.capturedAtTick) this.gameTime = fixture.capturedAtTick;
    this.user = fixture.owner || fixture.username || 'bot';
    this.cpuBucket = fixture.cpuBucket ?? 10000;
    if (fixture.memory) this.memory = JSON.parse(JSON.stringify(fixture.memory));
    if (fixture.modules) this.modules = fixture.modules;
    if (fixture.market) {
      this.market = fixture.market;
      this.credits = fixture.market.credits ?? this.credits ?? 0;
      this.marketOrders = capturedMarketOrders(fixture.market);
      this.marketHistory = fixture.market.history || {};
      this.incomingTransactions = fixture.market.incomingTransactions ? fixture.market.incomingTransactions.slice() : [];
      this.outgoingTransactions = fixture.market.outgoingTransactions ? fixture.market.outgoingTransactions.slice() : [];
    }

    this.rooms.clear();
    this.creeps = [];

    // Pre-bind globals so modules evaluate in full Screeps global environment
    this._bindGlobals();

    // Module loader
    this.loader = new ModuleLoader(this.modules);
    this.loader.strict = !!this.options.strictModules;

    if (this.modules && (this.modules.main || this.modules['main.js'])) {
      try {
        const modExports = this.loader.load('main');
        this._mainFn = typeof modExports === 'function' ? modExports : (typeof modExports?.loop === 'function' ? modExports.loop : null);
      } catch (err) {
        this.consoleBuffer.push({ level: 'error', message: `Failed to compile main: ${err.stack || err}` });
      }
    } else {
      try {
        const modExports = this.loader.load('main');
        this._mainFn = typeof modExports === 'function' ? modExports : (typeof modExports?.loop === 'function' ? modExports.loop : null);
      } catch (e) {}
    }

    const C = {
      SPAWN_ENERGY_CAPACITY: 300,
      EXTENSION_ENERGY_CAPACITY: { 1: 50, 2: 50, 3: 50, 4: 50, 5: 50, 6: 50, 7: 100, 8: 200 },
      TOWER_CAPACITY: 1000,
      LINK_CAPACITY: 800,
      POWER_SPAWN_ENERGY_CAPACITY: 5000,
      POWER_SPAWN_POWER_CAPACITY: 100,
      NUKER_ENERGY_CAPACITY: 300000,
      NUKER_GHODIUM_CAPACITY: 5000,
      LAB_ENERGY_CAPACITY: 2000,
      LAB_MINERAL_CAPACITY: 3000,
      SPAWN_HITS: 5000,
    };

    const roomList = fixture.rooms || (fixture.world ? [fixture.world] : []);
    for (const roomDef of roomList) {
      const rName = roomDef.roomName || roomDef.name || 'W0N1';
      const rState = this.getOrCreateRoom(rName);
      rState.novice = roomDef.roomInfo?.novice || 0;
      rState.respawnArea = roomDef.roomInfo?.respawnArea || 0;
      if (!this.primaryRoomName) this.primaryRoomName = rName;

      if (roomDef.terrain) {
        if (Buffer.isBuffer(roomDef.terrain)) {
          rState.terrain = roomDef.terrain;
        } else if (typeof roomDef.terrain === 'string') {
          rState.terrain = Buffer.from(roomDef.terrain, 'base64');
        } else if (roomDef.terrain.data) {
          rState.terrain = Buffer.from(roomDef.terrain.data, 'base64');
        }
      }

      const rcl = roomDef.controller?.level ?? 8;
      if (roomDef.controller) {
        const c = roomDef.controller;
        const level = c.level !== undefined ? c.level : (c.my ? 1 : 0);
        const ctrlId = String(c.id || c._id || `controller_${rName}`);
        const isOwned = !!c.my || (level > 0 && c.user !== undefined ? c.user === this.user : (level > 0 && roomDef.owned !== false));
        const downgradeTicks = c.downgrade || c.ticksToDowngrade || (level > 0 ? (CONTROLLER_DOWNGRADE[level] || 20000) : 0);
        const ctrl = new StructureController({
          id: ctrlId,
          type: 'controller',
          structureType: 'controller',
          x: c.x ?? 25,
          y: c.y ?? 25,
          room: rName,
          pos: new RoomPosition(c.x ?? 25, c.y ?? 25, rName),
          level,
          progress: c.progress || 0,
          progressTotal: c.progressTotal || (level > 0 ? 1000000 : 0),
          downgradeTime: c.downgradeTime || (level > 0 ? (this.gameTime + downgradeTicks) : 0),
          my: isOwned,
          user: isOwned ? this.user : c.user,
          isPowerEnabled: !!c.isPowerEnabled,
          reservation: c.reservation || undefined,
          sign: c.sign || undefined,
          safeMode: c.safeMode || 0,
          safeModeAvailable: c.safeModeAvailable || 0,
          safeModeCooldown: c.safeModeCooldown || 0,
          _tickOrder: -1,
          upgradeBlocked: c.upgradeBlocked || 0,
          ...(c.effects ? { effects: structuredClone(c.effects) } : {}),
        });
        ctrl.room = rState;
        rState.controller = ctrl;
        rState.structures.push(ctrl);
      }

      const objects = roomDef.objects || [];
      for (const o of objects) {
        this._ingestObject(o, rState, rcl, roomDef.owned !== false, C);
      }
    }

    // Support flat objects array if fixture.objects is present
    if (Array.isArray(fixture.objects) && roomList.length === 0) {
      if (fixture.terrain) {
        if (typeof fixture.terrain === 'object' && !Buffer.isBuffer(fixture.terrain)) {
          for (const [rn, tData] of Object.entries(fixture.terrain)) {
            this.setTerrain(tData, rn);
          }
        } else {
          this.setTerrain(fixture.terrain, this.primaryRoomName);
        }
      }
      for (const o of fixture.objects) {
        const rn = o.pos?.roomName || o.room || this.primaryRoomName;
        const rState = this.getOrCreateRoom(rn);
        this._ingestObject(o, rState, 8, true, C);
      }
    }

    // Accounts whose power creep is not in any room. Those in a room are room objects.
    for (const { _id, ...account } of fixture.powerCreeps || []) this._powerAccounts.push(this._unspawnedPowerCreep({ ...account, id: _id }));

    initNativePathfinder(this);

    // Post-bind globals so Game is fully populated
    this._bindGlobals();
  }

  // Fixture objects may omit an id. Several of one type can share a tile, such as
  // dropped resources, so repeats are numbered in fixture order.
  _generateId(type, roomName, x, y) {
    const id = `obj_${type}_${roomName}_${x}_${y}`, repeat = this._generatedIds.get(id) || 0;
    this._generatedIds.set(id, repeat + 1);
    return repeat ? `${id}_${repeat}` : id;
  }

  _ingestObject(o, rState, rcl = 8, roomOwned = true, C = {}) {
    const rawAttrs = o.attributes || o;
    const type = o.type || rawAttrs.type || rawAttrs.structureType;
    if (type === 'controller' && rState.controller) {
      return;
    }

    const x = o.x !== undefined ? o.x : rawAttrs.x;
    const y = o.y !== undefined ? o.y : rawAttrs.y;
    const id = String(o._id || rawAttrs._id || o.id || rawAttrs.id || this._generateId(type, rState.name, x, y));

    const neverOwned = new Set([
      'controller', 'source', 'mineral', 'deposit', 'constructedWall', 'road', 'container',
      'portal', 'tombstone', 'ruin', 'energy', 'resource', 'keeperLair', 'powerBank', 'nuke',
    ]);
    const ownable = !neverOwned.has(type);
    const user = rawAttrs.user || (ownable && roomOwned ? this.user : undefined);
    const my = rawAttrs.my !== undefined ? !!rawAttrs.my : (ownable ? user === this.user : undefined);

    const baseAttrs = {
      ...rawAttrs,
      id,
      type,
      x,
      y,
      room: rState.name,
      pos: new RoomPosition(x, y, rState.name),
      user,
      my,
      _tickOrder: type === 'spawn' ? Number.MAX_SAFE_INTEGER : this._objectTickSequence++,
    };
    if (rawAttrs.effects) {
      const effects = [];
      for (const e of Object.values(rawAttrs.effects)) {
        const endTime = e.endTime ?? this.gameTime + e.ticksRemaining;
        if (endTime <= this.gameTime) continue;
        const effect = { power: e.power, effect: e.effect, level: e.level, ticksRemaining: endTime - this.gameTime };
        Object.defineProperty(effect, 'endTime', { value: endTime });
        effects.push(effect);
      }
      baseAttrs.effects = effects;
      if (effects.length) this._timedEffects.push(effects);
    }
    delete baseAttrs._needsUser;
    delete baseAttrs._scanId;

    if (type === 'nuke') {
      const nukeId = o._id || rawAttrs._id || o.id || rawAttrs.id || `${id}_${rState.name}_${baseAttrs._tickOrder}`;
      const nuke = new Nuke({ id: String(nukeId), x, y, room: rState.name, landTime: rawAttrs.landTime ?? (this.gameTime + (rawAttrs.timeToLand || 0)),
        launchRoomName: rawAttrs.launchRoomName || '', _tickOrder: baseAttrs._tickOrder });
      nuke.room = rState;
      rState.nukes.push(nuke);
      return;
    }

    if (type === 'source') {
      const cap = rawAttrs.energyCapacity ?? 3000;
      const nextRegen = rawAttrs.nextRegenerationTime ?? (rawAttrs.ticksToRegeneration ? (this.gameTime + rawAttrs.ticksToRegeneration) : null);
      const s = new Source({
        ...baseAttrs,
        energy: rawAttrs.energy ?? cap,
        energyCapacity: cap,
        nextRegenerationTime: nextRegen,
      });
      s.room = rState;
      rState.sources.push(s);
      return;
    }

    if (type === 'mineral') {
      const nextRegen = rawAttrs.nextRegenerationTime ?? (rawAttrs.ticksToRegeneration ? (this.gameTime + rawAttrs.ticksToRegeneration) : null);
      const m = new Mineral({
        ...baseAttrs,
        mineralType: rawAttrs.mineralType || 'H',
        mineralAmount: rawAttrs.mineralAmount ?? 70000,
        density: rawAttrs.density || 3,
        nextRegenerationTime: nextRegen,
      });
      m.room = rState;
      rState.minerals.push(m);
      return;
    }

    if (type === 'powerCreep') {
      // A captured room object has no power account in the mock driver.
      const pc = new PowerCreep({ ...baseAttrs, user: rawAttrs.user,
        my: rawAttrs.user === this.user, store: new FastStore(rawAttrs.storeCapacity, rawAttrs.store) });
      pc.room = rState;
      if (pc.ageTime) pc.ticksToLive = pc.ageTime - this.gameTime;
      if (rawAttrs._powerAccount && pc.my) {
        this._powerAccounts.push(pc);
        for (const power of Object.values(pc.powers)) {
          power.cooldown = Math.max(0, (power.cooldownTime || 0) - this.gameTime);
        }
      }
      rState.powerCreeps.push(pc);
      return;
    }

    if (type === 'deposit') {
      const d = new Deposit({
        ...baseAttrs,
        depositType: rawAttrs.depositType || 'silicon',
        cooldownTime: rawAttrs.cooldownTime ?? (rawAttrs.cooldown ? this.gameTime + rawAttrs.cooldown : 0),
        cooldown: rawAttrs.cooldown || 0,
        lastCooldown: rawAttrs.lastCooldown || 0,
        decayTime: rawAttrs.decayTime || (this.gameTime + (rawAttrs._ticksToDecay || 50000)),
      });
      d.room = rState;
      rState.deposits.push(d);
      return;
    }

    if (type === 'energy' || type === 'resource') {
      const resType = rawAttrs.resourceType || 'energy';
      const amount = rawAttrs.amount ?? rawAttrs[resType] ?? rawAttrs.energy ?? 0;
      const res = new Resource({
        ...baseAttrs,
        resourceType: resType,
        amount,
      });
      res.room = rState;
      rState.dropped.push(res);
      return;
    }

    if (type === 'constructionSite') {
      const cs = new ConstructionSite({
        ...baseAttrs,
        structureType: rawAttrs.structureType || 'extension',
        progress: rawAttrs.progress || 0,
        progressTotal: rawAttrs.progressTotal || (rawAttrs.structureType === 'extension' ? 3000 : 300),
      });
      cs.room = rState;
      rState.constructionSites.push(cs);
      return;
    }

    if (type === 'flag') {
      const fl = new Flag({
        ...baseAttrs,
        name: o.name || rawAttrs.name || id,
        color: rawAttrs.color || COLOR_WHITE || 10,
        secondaryColor: rawAttrs.secondaryColor || rawAttrs.color || COLOR_WHITE || 10,
      });
      fl.room = rState;
      (rState.flags ||= []).push(fl);
      return;
    }

    if (type === 'tombstone') {
      const tb = new Tombstone({
        ...baseAttrs,
        deathTime: rawAttrs.deathTime || this.gameTime,
        // A missing timer expires on the first processed tick (tombstones/tick).
        decayTime: rawAttrs.decayTime ?? (rawAttrs._ticksToDecay ? this.gameTime + rawAttrs._ticksToDecay : 0),
        creepName: rawAttrs.creepName || id,
        store: new FastStore(null, rawAttrs.store || {}),
      });
      tb.room = rState;
      rState.tombstones.push(tb);
      return;
    }

    if (type === 'ruin') {
      const rn = new Ruin({
        ...baseAttrs,
        destroyTime: rawAttrs.destroyTime || this.gameTime,
        decayTime: rawAttrs.decayTime || (this.gameTime + (rawAttrs._ticksToDecay || 500)),
        store: new FastStore(null, rawAttrs.store || {}),
      });
      rn.room = rState;
      rState.ruins.push(rn);
      return;
    }

    if (type === 'creep') {
      const body = (rawAttrs.body || []).map((p) => ({
        type: String(p.type || p).toLowerCase(),
        hits: typeof p.hits === 'number' ? p.hits : 100,
        boost: p.boost || null,
      }));
      const storeCap = rawAttrs.storeCapacity ?? calcBodyEffectiveness(body, 'carry', 'capacity', 50, true);
      const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : {});
      const ttl = rawAttrs.ticksToLive !== undefined ? rawAttrs.ticksToLive : 1500;
      const ageTime = rawAttrs.ageTime || (this.gameTime + ttl);
      const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : (body.length * 100);
      const hitsMax = rawAttrs.hitsMax || (body.length * 100);

      const creep = new Creep({
        ...baseAttrs,
        name: o.name || rawAttrs.name || id,
        body,
        store: new FastStore(storeCap, initialStore),
        storeCapacity: storeCap,
        hits,
        hitsMax,
        fatigue: rawAttrs.fatigue || 0,
        ticksToLive: Math.max(0, ageTime - this.gameTime),
        _ageTime: ageTime,
        spawning: !!rawAttrs.spawning,
        user: rawAttrs.user || this.user,
        my: rawAttrs.my !== undefined ? !!rawAttrs.my : ((rawAttrs.user || this.user) === this.user),
        ...(rawAttrs.memory !== undefined ? { memory: rawAttrs.memory } : {}),
        _intents: {},
      });
      creep.room = rState;
      this.creeps.push(creep);
      return;
    }

    // Structure types
    const structAttrs = {
      ...baseAttrs,
      structureType: type,
      name: o.name || rawAttrs.name || id,
      _intents: {},
    };

    let st;
    switch (type) {
      case 'spawn': {
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 5000;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : { energy: 300 });
        st = new StructureSpawn({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 5000,
          store: new FastStore(300, initialStore),
          spawning: rawAttrs.spawning || null,
        });
        break;
      }
      case 'extension': {
        const cap = C.EXTENSION_ENERGY_CAPACITY?.[rcl] ?? (rcl >= 8 ? 200 : rcl === 7 ? 100 : 50);
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 1000;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : { energy: cap });
        st = new StructureExtension({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 1000,
          store: new FastStore(cap, initialStore),
        });
        break;
      }
      case 'tower': {
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 3000;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : { energy: 1000 });
        st = new StructureTower({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 3000,
          store: new FastStore(1000, initialStore),
        });
        break;
      }
      case 'link': {
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 1500;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : {});
        st = new StructureLink({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 1500,
          store: new FastStore(800, initialStore),
          cooldown: rawAttrs.cooldown || 0,
        });
        break;
      }
      case 'storage': {
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 10000;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : {});
        st = new StructureStorage({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 10000,
          store: new FastStore(1000000, initialStore),
        });
        break;
      }
      case 'terminal': {
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 3000;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : {});
        st = new StructureTerminal({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 3000,
          store: new FastStore(300000, initialStore),
          cooldownTime: rawAttrs.cooldownTime || (rawAttrs.cooldown ? this.gameTime + rawAttrs.cooldown : 0),
        });
        break;
      }
      case 'lab': {
        const hits = typeof rawAttrs.hits === 'number' ? rawAttrs.hits : 500;
        const storeData = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : {});
        st = new StructureLab({
          ...structAttrs,
          hits,
          hitsMax: rawAttrs.hitsMax || 500,
          store: new LabStore(storeData),
          // Older snapshots keep this DB field independently of the public store getter.
          _capturedMineralAmount: rawAttrs.mineralAmount,
          cooldownTime: rawAttrs.cooldownTime || (rawAttrs.cooldown ? this.gameTime + rawAttrs.cooldown : 0),
        });
        break;
      }
      case 'rampart': {
        const hitsMax = rawAttrs.hitsMax || 300000000;
        st = new StructureRampart({
          ...structAttrs,
          hits: rawAttrs.hits || 1,
          hitsMax,
          store: new FastStore(null, {}),
          nextDecayTime: rawAttrs.nextDecayTime || (this.gameTime + (rawAttrs._ticksToDecay || 100)),
          isPublic: !!rawAttrs.isPublic,
        });
        break;
      }
      case 'road': {
        st = new StructureRoad({
          ...structAttrs,
          my: undefined,
          user: undefined,
          hits: rawAttrs.hits || 5000,
          hitsMax: rawAttrs.hitsMax || 5000,
          store: new FastStore(null, {}),
          nextDecayTime: rawAttrs.nextDecayTime || (rawAttrs._ticksToDecay ? (this.gameTime + rawAttrs._ticksToDecay) : null),
        });
        break;
      }
      case 'container': {
        st = new StructureContainer({
          ...structAttrs,
          my: undefined,
          user: undefined,
          hits: rawAttrs.hits || 250000,
          hitsMax: rawAttrs.hitsMax || 250000,
          store: new FastStore(2000, rawAttrs.store || {}),
          nextDecayTime: rawAttrs.nextDecayTime || (rawAttrs._ticksToDecay ? (this.gameTime + rawAttrs._ticksToDecay) : null),
        });
        break;
      }
      case 'constructedWall': {
        st = new StructureWall({
          ...structAttrs,
          my: undefined,
          user: undefined,
          hits: rawAttrs.hits,
          hitsMax: rawAttrs.hitsMax || 300000000,
          store: new FastStore(null, {}),
        });
        break;
      }
      case 'powerSpawn': {
        st = new StructurePowerSpawn({
          ...structAttrs,
          hits: rawAttrs.hits || 5000,
          hitsMax: rawAttrs.hitsMax || 5000,
          store: new FastStore({ energy: 5000, power: 100 }, rawAttrs.store || {}),
        });
        break;
      }
      case 'nuker': {
        st = new StructureNuker({
          ...structAttrs,
          hits: rawAttrs.hits || 1000,
          hitsMax: rawAttrs.hitsMax || 1000,
          store: new FastStore({ energy: 300000, G: 5000 }, rawAttrs.store || {}),
          cooldownTime: rawAttrs.cooldownTime || (rawAttrs.cooldown ? this.gameTime + rawAttrs.cooldown : 0),
        });
        break;
      }
      case 'factory': {
        st = new StructureFactory({
          ...structAttrs,
          hits: rawAttrs.hits || 1000,
          hitsMax: rawAttrs.hitsMax || 1000,
          store: new FastStore(50000, rawAttrs.store || {}),
          level: rawAttrs.level,
          cooldownTime: rawAttrs.cooldownTime || (rawAttrs.cooldown ? this.gameTime + rawAttrs.cooldown : 0),
        });
        break;
      }
      case 'powerBank': {
        st = new StructurePowerBank(structAttrs);
        break;
      }
      case 'observer': {
        st = new StructureObserver({
          ...structAttrs,
          hits: rawAttrs.hits || 500,
          hitsMax: rawAttrs.hitsMax || 500,
        });
        break;
      }
      case 'extractor': {
        st = new StructureExtractor({
          ...structAttrs,
          hits: rawAttrs.hits || 500,
          hitsMax: rawAttrs.hitsMax || 500,
        });
        break;
      }
      case 'portal': {
        rState._hasPortals = true;
        st = new StructurePortal({
          ...structAttrs,
          my: undefined,
          user: undefined,
          destination: rawAttrs.destination ? (rawAttrs.destination.shard ? rawAttrs.destination : new RoomPosition(rawAttrs.destination.x, rawAttrs.destination.y, rawAttrs.destination.roomName || rawAttrs.destination.room)) : null,
          decayTime: rawAttrs.decayTime || (rawAttrs.ticksToDecay ? this.gameTime + rawAttrs.ticksToDecay : 0),
          ticksToDecay: rawAttrs.ticksToDecay,
        });
        break;
      }
      case 'keeperLair': {
        st = new StructureKeeperLair({
          ...structAttrs,
          user: rawAttrs.user || '3',
          my: false,
          ticksToSpawn: rawAttrs.ticksToSpawn ?? (rawAttrs.nextSpawnTime ? Math.max(0, rawAttrs.nextSpawnTime - this.gameTime) : 0),
          nextSpawnTime: rawAttrs.nextSpawnTime || (rawAttrs.ticksToSpawn ? this.gameTime + rawAttrs.ticksToSpawn : 0),
        });
        break;
      }
      case 'invaderCore': {
        st = new StructureInvaderCore({
          ...structAttrs,
          user: rawAttrs.user || '2',
          my: false,
          hits: rawAttrs.hits ?? (global.INVADER_CORE_HITS || 100000),
          hitsMax: rawAttrs.hitsMax || (global.INVADER_CORE_HITS || 100000),
          level: rawAttrs.level || 0,
          ticksToDeploy: rawAttrs.ticksToDeploy || 0,
          spawning: rawAttrs.spawning || null,
        });
        break;
      }
      case 'terminalNode': {
        this._hasTerminalNodeFeature = true;
        rState._hasTerminalNodeFeature = true;
        const hitsMax = rawAttrs.hitsMax || global.TERMINAL_NODE_HITS || 2000000;
        st = new StructureTerminalNode({
          ...structAttrs,
          my: undefined,
          user: undefined,
          hits: rawAttrs.hits !== undefined ? rawAttrs.hits : hitsMax,
          hitsMax,
          active: rawAttrs.active !== undefined ? !!rawAttrs.active : true,
        });
        break;
      }
      default: {
        const cap = STRUCTURE_CAPACITIES[type] || null;
        const initialStore = rawAttrs.store || (rawAttrs.energy ? { energy: rawAttrs.energy } : {});
        const hitsMax = STRUCTURE_HITS[type] || 5000;
        st = new Structure({
          ...structAttrs,
          hits: rawAttrs.hits || hitsMax,
          hitsMax: rawAttrs.hitsMax || hitsMax,
          store: new FastStore(cap, initialStore),
        });
        break;
      }
    }
    st.room = rState;
    rState.structures.push(st);
  }

  _bindGlobals() {
    activeFastEngine = this;
    const self = this;
    global.RoomObject = RoomObject;
    global.Structure = Structure;
    global.OwnedStructure = OwnedStructure;
    global.StructureContainer = StructureContainer;
    global.StructureRoad = StructureRoad;
    global.StructureWall = StructureWall;
    global.StructurePortal = StructurePortal;
    global.StructureTerminalNode = StructureTerminalNode;
    global.StructurePowerBank = StructurePowerBank;
    global.StructureController = StructureController;
    global.StructureExtension = StructureExtension;
    global.StructureExtractor = StructureExtractor;
    global.StructureFactory = StructureFactory;
    global.StructureInvaderCore = StructureInvaderCore;
    global.StructureKeeperLair = StructureKeeperLair;
    global.StructureLab = StructureLab;
    global.StructureLink = StructureLink;
    global.StructureNuker = StructureNuker;
    global.StructureObserver = StructureObserver;
    global.StructurePowerSpawn = StructurePowerSpawn;
    global.StructureRampart = StructureRampart;
    global.StructureSpawn = StructureSpawn;
    global.StructureStorage = StructureStorage;
    global.StructureTerminal = StructureTerminal;
    global.StructureTower = StructureTower;
    global.ConstructionSite = ConstructionSite;
    global.Source = Source;
    global.Mineral = Mineral;
    global.Deposit = Deposit;
    global.Resource = Resource;
    global.Tombstone = Tombstone;
    global.Ruin = Ruin;
    global.Flag = Flag;
    global.Nuke = Nuke;
    global.PowerCreep = PowerCreep;
    global.RoomPosition = RoomPosition;
    global.RoomVisual = RoomVisual;
    global.MapVisual = MapVisual;
    global.Room = RoomState;
    global.Creep = Creep;
    global.Store = FastStore;
    global.PathFinder = PathFinder;
    global.RawMemory = RawMemory;
    global.InterShardMemory = InterShardMemory;

    if (!global._) global._ = loadBotLodash();

    RawMemory._parsed = this.memory;
    global.Memory = this.memory;

    const visibleRooms = {};
    const occupied = new Set();
    for (const c of this.creeps) {
      if (c.my && (c.spawning || c.ticksToLive > 0)) occupied.add(c.pos.roomName);
    }
    this._claimedRooms = 0;
    for (const r of this.rooms.values()) {
      if (r.controller?.my) this._claimedRooms++;
      // The official driver's room query includes the owner's tombstones
      // until decay, even after the last living creep has left the room.
      if (r.controller?.my || r._observedTick === this.gameTime || occupied.has(r.name) ||
          r.structures.some(s => s.my) || r.tombstones.some(t => t.user === this.user) ||
          r.powerCreeps.some(pc => pc.my)) visibleRooms[r.name] = r;
    }

    if (!this._resources) {
      this._resources = Object.assign({ pixel: 0, cpuUnlock: 0, accessKey: 0 }, this.environment.resources || {});
    }
    if (!this._shardState) {
      this._shardState = Object.assign({ name: 'shard3', type: 'normal', ptr: false, access: true, accessTime: undefined }, this.environment.shard || {});
    }
    if (!this._cpuState) {
      this._cpuState = {
        unlocked: !!this.environment.cpuUnlocked,
        unlockedTime: this.environment.cpuUnlockedTime,
        shardLimits: Object.assign({ [this._shardState.name]: this.options.cpuLimit || 20 }, this.environment.shardLimits || {}),
      };
    }

    global.Game = {
      time: this.gameTime,
      rooms: visibleRooms,
      creeps: {},
      structures: {},
      spawns: {},
      constructionSites: {},
      flags: {},
      resources: this._resources,
      getObjectById: (id) => {
        if (self._clock.countApi) self._clock.countOp('getObjectById');
        // Structures are already indexed for the player loop.
        return self._inPlayerLoop && Object.hasOwn(global.Game.structures, id) ? global.Game.structures[id] : self._getObjectById(id);
      },
      notify: (message, groupInterval) => {
        self.consoleBuffer.push({ level: 'log', message: `[Game.notify] ${message}` });
      },
      shard: {
        get name() { return self._shardState.name; },
        get type() { return self._shardState.type; },
        get ptr() { return self._shardState.ptr; },
        get access() { return self._shardState.access; },
        get accessTime() { return self._shardState.accessTime; },
        activateAccess() {
          if ((self._resources.accessKey || 0) < 1) return ERR_NOT_ENOUGH_RESOURCES;
          self._resources.accessKey -= 1;
          self._shardState.access = true;
          self._shardState.accessTime = Math.max(Date.now(), self._shardState.accessTime || 0) + 24 * 3600 * 1000;
          return OK;
        },
      },
      gcl: this.environment.gcl || (this.environment.gcl = { level: 10, progress: 50000, progressTotal: 100000 }),
      gpl: this.environment.gpl || (this.environment.gpl = { level: 5, progress: 1000, progressTotal: 10000 }),
      powerCreeps: {},
      cpu: {
        limit: this.options.cpuLimit || 20,
        tickLimit: this.options.cpuTickLimit || 500,
        get bucket() { return self.cpuBucket ?? 10000; },
        set bucket(v) { self.cpuBucket = v; },
        get unlocked() { return self._cpuState.unlocked; },
        get unlockedTime() { return self._cpuState.unlockedTime; },
        get shardLimits() { return self._cpuState.shardLimits; },
        getUsed: () => self._clock.read(self._tickStartTime),
        getHeapStatistics: () => v8.getHeapStatistics(),
        halt: () => { self._halted = true; return OK; },
        setShardLimits(limits) {
          if (!limits || typeof limits !== 'object') return ERR_INVALID_ARGS;
          let sum = 0;
          for (const [k, v] of Object.entries(limits)) {
            if (typeof v !== 'number' || v < 0) return ERR_INVALID_ARGS;
            sum += v;
          }
          if (sum > (self.options.cpuLimit || 20)) return ERR_INVALID_ARGS;
          self._cpuState.shardLimits = { ...limits };
          return OK;
        },
        unlock() {
          if (self._cpuState.unlocked && !self._cpuState.unlockedTime) return ERR_FULL;
          if ((self._resources.cpuUnlock || 0) < 1) return ERR_NOT_ENOUGH_RESOURCES;
          self._resources.cpuUnlock -= 1;
          self._cpuState.unlocked = true;
          self._cpuState.unlockedTime = Math.max(Date.now(), self._cpuState.unlockedTime || 0) + 24 * 3600 * 1000;
          return OK;
        },
        generatePixel() {
          const cost = global.PIXEL_CPU_COST || 10000;
          const curBucket = self.cpuBucket ?? 10000;
          if (curBucket < cost) return ERR_NOT_ENOUGH_RESOURCES;
          self.cpuBucket = curBucket - cost;
          self._resources.pixel = (self._resources.pixel || 0) + 1;
          return OK;
        },
      },
      market: {
        get credits() { return self.credits; },
        set credits(val) { self.credits = val; },
        get incomingTransactions() { return self.incomingTransactions; },
        get outgoingTransactions() { return self.outgoingTransactions; },
        get orders() {
          const map = {};
          for (const o of self.marketOrders) {
            if (o.mine) map[o.id] = o;
          }
          return map;
        },
        calcTransactionCost(amount, room1, room2) {
          const dist = global.Game.map.getRoomLinearDistance(room1, room2, true);
          return Math.ceil(amount * (1 - Math.exp(-dist / 30)));
        },
        getOrderById(id) {
          const o = self.marketOrders.find(item => item.id === id);
          return o ? JSON.parse(JSON.stringify(o)) : null;
        },
        getAllOrders(filter) {
          let list = self.marketOrders.filter(o => o.active !== false);
          if (filter) {
            if (typeof filter === 'function') list = list.filter(filter);
            else if (typeof filter === 'object') {
              list = list.filter(item => {
                for (const [k, v] of Object.entries(filter)) {
                  if (item[k] !== v) return false;
                }
                return true;
              });
            }
          }
          return list;
        },
        deal(orderId, amount, targetRoomName) {
          const order = self.marketOrders.find(o => o.id === orderId);
          if (!order) return ERR_INVALID_ARGS;
          if (!amount || amount <= 0) return ERR_INVALID_ARGS;
          if (!targetRoomName) return ERR_INVALID_ARGS;
          const room = self.getRoom(targetRoomName);
          const terminal = room?.terminal;
          if (!terminal) return ERR_NOT_OWNER;
          if (activeEffect(terminal, global.PWR_DISRUPT_TERMINAL ?? 15, self.gameTime)) return ERR_INVALID_TARGET;
          const transferCost = this.calcTransactionCost(amount, targetRoomName, order.roomName);
          if ((terminal.store.energy || 0) < transferCost) return ERR_NOT_ENOUGH_RESOURCES;
          if (terminal.cooldown > 0) return ERR_TIRED;
          if (order.type === 'buy') {
            if (order.resourceType !== 'energy' && (terminal.store[order.resourceType] || 0) < amount) return ERR_NOT_ENOUGH_RESOURCES;
            if (order.resourceType === 'energy' && (terminal.store.energy || 0) < amount + transferCost) return ERR_NOT_ENOUGH_RESOURCES;
          }
          if (order.type === 'sell' && self.credits < amount * order.price) {
            return ERR_NOT_ENOUGH_RESOURCES;
          }
          self.globalIntents.deal.push({ orderId, amount, targetRoomName });
          return OK;
        },
        getHistory(resourceType) {
          if (resourceType) {
            return (self.marketHistory[resourceType] || []).slice();
          }
          const all = [];
          for (const list of Object.values(self.marketHistory || {})) {
            if (Array.isArray(list)) all.push(...list);
          }
          return all;
        },
        cancelOrder(orderId) {
          const order = self.marketOrders.find(o => o.id === orderId && o.mine);
          if (!order) return ERR_INVALID_ARGS;
          (self._marketIntents ||= []).push({ action: 'cancel', orderId });
          return OK;
        },
        createOrder(params) {
          if (!params || !['buy', 'sell'].includes(params.type) || !RESOURCES_ALL.includes(params.resourceType) || !(params.price > 0) || !(params.totalAmount > 0)) return ERR_INVALID_ARGS;
          if (!self.getRoom(params.roomName)?.terminal) return ERR_NOT_OWNER;
          if (self.credits < params.price * params.totalAmount * 0.05) return ERR_NOT_ENOUGH_RESOURCES;
          (self._marketIntents ||= []).push({ action: 'create', params: { ...params } });
          return OK;
        },
        changeOrderPrice(orderId, newPrice) {
          const order = self.marketOrders.find(o => o.id === orderId && o.mine);
          if (!order || !(newPrice > 0)) return ERR_INVALID_ARGS;
          (self._marketIntents ||= []).push({ action: 'price', orderId, newPrice });
          return OK;
        },
        extendOrder(orderId, addAmount) {
          const order = self.marketOrders.find(o => o.id === orderId && o.mine);
          if (!order || !(addAmount > 0)) return ERR_INVALID_ARGS;
          (self._marketIntents ||= []).push({ action: 'extend', orderId, addAmount });
          return OK;
        }
      },
      map: {
        visual: self._mapVisual || (self._mapVisual = new MapVisual()),
        describeExits(roomName) {
          if (self.environment.exits && roomName in self.environment.exits) return self.environment.exits[roomName];
          const room = self.rooms.get(roomName);
          if (!room) return null;
          const [x, y] = roomNameToXY(roomName);
          const exits = {};
          if (room.find(1).length) exits[1] = getRoomNameFromXY(x, y - 1);
          if (room.find(3).length) exits[3] = getRoomNameFromXY(x + 1, y);
          if (room.find(5).length) exits[5] = getRoomNameFromXY(x, y + 1);
          if (room.find(7).length) exits[7] = getRoomNameFromXY(x - 1, y);
          return exits;
        },
        getRoomStatus(roomName) {
          if (!/^[WE]\d+[NS]\d+$/.test(roomName)) return undefined;
          const room = self.rooms.get(roomName);
          if (room?.novice > Date.now()) return { status: 'novice', timestamp: room.novice };
          if (room?.respawnArea > Date.now()) return { status: 'respawn', timestamp: room.respawnArea };
          return { status: room ? 'normal' : 'closed', timestamp: null };
        },
        isRoomAvailable(roomName) {
          const st = this.getRoomStatus(roomName);
          return !!st && st.status !== 'closed';
        },
        getTerrainAt(x, y, roomName) {
          if (x && typeof x === 'object') {
            roomName = x.roomName;
            y = x.y;
            x = x.x;
          }
          const t = this.getRoomTerrain(roomName).get(x, y);
          if (t === TERRAIN_MASK_WALL) return 'wall';
          if (t === TERRAIN_MASK_SWAMP) return 'swamp';
          return 'plain';
        },
        hasTerminalConnection(roomName1, roomName2) {
          if (!/^[WE]\d+[NS]\d+$/.test(roomName1) || !/^[WE]\d+[NS]\d+$/.test(roomName2)) return false;
          // Without any terminalNode object (every captured fixture so far), all rooms are connected, as in
          // engine 4.3.4. This comes before the world edge: a fixture's world size can be smaller than its rooms.
          const snap = self._activeTerminalNodes;
          if (!snap) return true;
          const half = this.getWorldSize() / 2;
          const inWorld = (x, y) => x >= -half && x < half && y >= -half && y < half;
          const [x1, y1] = roomNameToXY(roomName1);
          const [x2, y2] = roomNameToXY(roomName2);
          if (!inWorld(x1, y1) || !inWorld(x2, y2)) return false;
          if (roomName1 === roomName2) return true;
          if (Math.abs(x1 - x2) + Math.abs(y1 - y2) === 1) return true;
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          const targetNeighbors = new Set();
          for (const [dx, dy] of dirs) {
            const nx = x2 + dx, ny = y2 + dy;
            if (!inWorld(nx, ny)) continue;
            const nr = getRoomNameFromXY(nx, ny);
            if (snap.has(nr)) targetNeighbors.add(nr);
          }
          if (!targetNeighbors.size) return false;
          const visited = new Set();
          const queue = [];
          for (const [dx, dy] of dirs) {
            const nx = x1 + dx, ny = y1 + dy;
            if (!inWorld(nx, ny)) continue;
            const nr = getRoomNameFromXY(nx, ny);
            if (snap.has(nr)) {
              if (targetNeighbors.has(nr)) return true;
              visited.add(nr);
              queue.push([nx, ny]);
            }
          }
          for (let i = 0; i < queue.length; i++) {
            const [cx, cy] = queue[i];
            for (const [dx, dy] of dirs) {
              const nx = cx + dx, ny = cy + dy;
              if (!inWorld(nx, ny)) continue;
              const nr = getRoomNameFromXY(nx, ny);
              if (visited.has(nr) || !snap.has(nr)) continue;
              if (targetNeighbors.has(nr)) return true;
              visited.add(nr);
              queue.push([nx, ny]);
            }
          }
          return false;
        },
        getRoomLinearDistance(room1, room2, continuous = false) {
          const [x1, y1] = roomNameToXY(room1);
          const [x2, y2] = roomNameToXY(room2);
          let dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
          if (continuous) { const size = this.getWorldSize(); dx = Math.min(size - dx, dx); dy = Math.min(size - dy, dy); }
          return Math.max(dx, dy);
        },
        getRoomTerrain(roomName) {
          return new RoomTerrain(roomName);
        },
        findExit(fromRoom, toRoom, opts) {
          const route = this.findRoute(fromRoom, toRoom, opts);
          if (!Array.isArray(route)) return route;
          return route.length ? route[0].exit : ERR_INVALID_ARGS;
        },
        findRoute(fromRoom, toRoom, opts) {
          fromRoom = fromRoom?.name || fromRoom;
          toRoom = toRoom?.name || toRoom;
          return findRoomRoute(this, fromRoom, toRoom, opts);
        },
        getWorldSize() {
          return self.environment.worldSize || 100;
        },
      },
    };

    for (const pc of this._powerAccounts) Game.powerCreeps[pc.name] = pc;
    for (const c of this.creeps) {
      c.room = visibleRooms[c.pos.roomName] || this.getRoom(c.pos.roomName);
      if (c.my && (c.spawning || c.ticksToLive > 0)) global.Game.creeps[c.name] = c;
    }
    for (const r of this.rooms.values()) {
      for (const s of r.structures) {
        s.room = visibleRooms[r.name] || r;
        global.Game.structures[s.id] = s;
        if (s.structureType === 'spawn' && s.my) global.Game.spawns[s.name || s.id] = s;
      }
      for (const cs of r.constructionSites) {
        cs.room = visibleRooms[r.name] || r;
        if (cs.my) global.Game.constructionSites[cs.id] = cs;
      }
      for (const f of r.flags || []) {
        f.room = visibleRooms[r.name] || r;
        global.Game.flags[f.name] = f;
      }
    }
    this._idIndex = null;
  }

  _buildIdIndex() {
    const map = new Map();
    const put = (o) => {
      if (o.id !== undefined) map.set(o.id, o);
      if (o._id !== undefined && o._id !== o.id) map.set(o._id, o);
    };
    for (const c of this.creeps) put(c);
    for (const r of this.rooms.values()) {
      if (r.controller) put(r.controller);
      for (const s of r.sources) put(s);
      for (const m of r.minerals) put(m);
      for (const d of r.deposits) put(d);
      for (const pc of r.powerCreeps) put(pc);
      for (const st of r.structures) put(st);
      for (const cs of r.constructionSites) put(cs);
      for (const t of r.tombstones) put(t);
      for (const ruin of r.ruins) put(ruin);
      for (const d of r.dropped) put(d);
      for (const nuke of r.nukes) put(nuke);
    }
    this._idIndex = map;
    return map;
  }

  _getObjectById(id) {
    const map = this._idIndex || this._buildIdIndex();
    return map.get(id) || null;
  }

  _unspawnedPowerCreep({ id, name, level, className, hitsMax, storeCapacity, powers, spawnCooldownTime }) {
    const pc = new PowerCreep({ id, name, user: this.user, my: true, level, className, hitsMax, storeCapacity, _powerAccount: true,
      powers: Object.fromEntries(Object.entries(powers || {}).map(([power, info]) => [power, { level: info.level, cooldown: 0 }])),
      store: new FastStore(storeCapacity, {}), ageTime: undefined, ticksToLive: NaN, spawnCooldownTime });
    for (const field of ['x', 'y', 'pos', 'room', 'hits', 'effects']) pc[field] = undefined;
    return pc;
  }

  // Official spawnPowerCreep.js: free of charge, once per power spawn, and only onto a clear tile.
  // The power creep appears on the power spawn after every room has been processed.
  _resolvePowerSpawns() {
    const used = new Set();
    for (const { powerCreep: pc, powerSpawn } of this._powerSpawnIntents) {
      const room = powerSpawn.room;
      if (pc.room || used.has(powerSpawn) || !room.structures.includes(powerSpawn)) continue;
      if (room.powerCreeps.some((other) => other.x === powerSpawn.x && other.y === powerSpawn.y)) continue;
      used.add(powerSpawn);
      Object.assign(pc, { x: powerSpawn.x, y: powerSpawn.y, room, pos: new RoomPosition(powerSpawn.x, powerSpawn.y, room.name),
        hits: pc.hitsMax, effects: [], ageTime: this.gameTime + (global.POWER_CREEP_LIFE_TIME ?? 5000), spawnCooldownTime: undefined });
      room.powerCreeps.push(pc);
    }
    this._powerSpawnIntents = [];
  }

  // Official _diePowerCreep.js: a tombstone takes the whole store, even on a container,
  // and the account stays in Game.powerCreeps without a room until it is spawned again.
  _killPowerCreep(pc) {
    const room = pc.room, { id, name, user, my, level, className } = pc;
    const powers = Object.fromEntries(Object.entries(pc.powers).map(([power, info]) => [power, { level: info.level }]));
    room.powerCreeps.splice(room.powerCreeps.indexOf(pc), 1);
    const tombstone = new Tombstone({
      id: `tombstone_${this.gameTime}_${id}`, _createdTick: this.gameTime, x: pc.x, y: pc.y, room: room.name, user,
      deathTime: this.gameTime, decayTime: this.gameTime + (global.TOMBSTONE_DECAY_POWER_CREEP ?? 500),
      creep: { id, name, my, level, className, powers, owner: { username: username(user) },
        ticksToLive: pc.ageTime - this.gameTime, hits: 0, hitsMax: level * 1000 },
      store: new FastStore(null, Object.fromEntries(Object.entries(pc.store._data).filter(([, amount]) => amount > 0))),
    });
    tombstone.room = room;
    room.tombstones.push(tombstone);
    const account = this._powerAccounts.indexOf(pc);
    if (account < 0) return;
    const { hitsMax, storeCapacity } = pc;
    this._powerAccounts[account] = this._unspawnedPowerCreep({ id, name, level, className, hitsMax, storeCapacity, powers,
      spawnCooldownTime: Date.now() + (global.POWER_CREEP_SPAWN_COOLDOWN ?? 8 * 3600 * 1000) });
  }

  _attackStructure(creep, target, damage, room) {
    if (activeEffect(target, global.PWR_FORTIFY ?? 17, this.gameTime)) return;
    target.hits -= damage;
    this._recordEvent(room, global.EVENT_ATTACK || 1, creep?.id, { targetId: target.id, damage, attackType: global.EVENT_ATTACK_TYPE_MELEE || 1 });
    if (target.structureType === 'powerBank' &&
        !(room.controller?.user === creep.user && room.controller._safeMode > this.gameTime)) {
      creep._damageToApply = (creep._damageToApply || 0) + damage * (global.POWER_BANK_HIT_BACK ?? 0.5);
    }
    if (target.hits <= 0) this._destroyStructure(target);
  }

  _destroyStructure(target) {
    const room = this.getRoom(getObjRoomName(target));
    if (!room || !room.structures.includes(target)) return;
    room.structures = room.structures.filter(s => s !== target);
    this._recordEvent(room, global.EVENT_OBJECT_DESTROYED || 2, target.id, { type: target.structureType });
    const ruinStructure = { id: target.id, type: target.structureType, hits: 0, hitsMax: target.hitsMax, ...(target.user ? { user: target.user } : {}) };
    Object.defineProperty(ruinStructure, 'structureType', { value: target.structureType, enumerable: false });
    const ruin = new Ruin({ id: `ruin_${this.gameTime}_${target.id}`, x: target.x, y: target.y, room: room.name,
      _createdTick: this.gameTime,
      user: target.user, destroyTime: this.gameTime,
      decayTime: this.gameTime + (global.RUIN_DECAY_STRUCTURES?.[target.structureType] || global.RUIN_DECAY || 500),
      structure: ruinStructure,
      store: new FastStore(null, target.store?._data || {}) });
    ruin.room = room;
    room.ruins.push(ruin);
    if (this._idIndex) {
      this._idIndex.delete(target.id);
      this._idIndex.set(ruin.id, ruin);
    }
  }

  _blockedBySafeMode(creep) {
    const controller = this.getRoom(creep.pos.roomName)?.controller;
    return controller && controller.user !== creep.user && controller._safeMode > this.gameTime;
  }

  _tickNukes(onlyRoom, onlyNuke) {
    for (const room of onlyRoom ? [onlyRoom] : this.rooms.values()) {
      if (room.novice > Date.now() || room.respawnArea > Date.now()) { room.nukes = []; continue; }
      for (const nuke of onlyNuke ? [onlyNuke] : room.nukes) if (this.gameTime === nuke.landTime - 1) {
        // The official impact clears the entire room, regardless of blast distance or ramparts.
        this.creeps = this.creeps.filter(c => c.pos.roomName !== room.name);
        for (const pc of room.powerCreeps) pc.hits = 0;
        room.constructionSites = [];
        room.dropped = [];
        // Fresh corpses/ruins are queued bulk inserts, absent from the official room object table.
        room.tombstones = room.tombstones.filter(t => t._createdTick === this.gameTime);
        room.ruins = room.ruins.filter(r => r._createdTick === this.gameTime);
        for (const s of room.structures) if (s.structureType === 'spawn') s.spawning = null;
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
          let damage = Math.max(Math.abs(dx), Math.abs(dy)) === 0 ? (global.NUKE_DAMAGE?.[0] || 10000000) : (global.NUKE_DAMAGE?.[2] || 5000000);
          const objects = room.structures.filter(s => s.x === nuke.x + dx && s.y === nuke.y + dy);
          const rampart = objects.find(s => s.structureType === 'rampart');
          if (rampart) {
            const hits = rampart.hits;
            rampart.hits -= damage;
            damage -= hits;
          }
          if (damage > 0) for (const s of objects) if (s !== rampart && s.hits) s.hits -= damage;
        }
        // Nuke destruction leaves neither ruins nor corpse resources.
        room.structures = room.structures.filter(structureRemains);
        const controller = room.controller;
        if (controller) {
          if (controller._safeMode > this.gameTime) {
            controller.safeMode = this.gameTime;
            controller.safeModeCooldown = 0;
          }
          const invulnerable = controller.effects?.some(e => e.effect === (global.EFFECT_INVULNERABILITY || 1001) && e.endTime > this.gameTime);
          if (controller.user && !invulnerable && !controller._upgradeBlocked || controller._upgradeBlocked && controller._upgradeBlocked < this.gameTime) {
            controller.upgradeBlocked = this.gameTime + (global.CONTROLLER_NUKE_BLOCKED_UPGRADE || 200);
          }
        }
      }
      room.nukes = room.nukes.filter(n => this.gameTime < n.landTime);
    }
  }

  _isObstacleAt(x, y, creepUser = 'bot', roomName = this.roomName, ignorePowerCreeps = false) {
    if (x < 0 || x > 49 || y < 0 || y > 49) return true;
    const room = this.getRoom(roomName);
    if (!room) return true;
    const terrainVal = room.terrain[y * 50 + x];
    const isTerrainWall = (terrainVal & 1) === 1;

    if (!ignorePowerCreeps && room.powerCreeps.some(pc => pc.x === x && pc.y === y)) return true;
    let hasRoad = false;
    for (const s of room.structures) {
      if (s.x === x && s.y === y) {
        if (s.structureType === 'road') hasRoad = true;
        else if (s.structureType === 'rampart') {
          if (!s.isPublic && s.user && s.user !== creepUser) return true;
        }
        else if (OBSTACLE_TYPES.has(s.structureType)) return true;
      }
    }
    if (room.controller && room.controller.x === x && room.controller.y === y) {
      return true;
    }
    for (const cs of room.constructionSites) {
      if (cs.x === x && cs.y === y && cs.user === creepUser && OBSTACLE_TYPES.has(cs.structureType)) {
        return true;
      }
    }
    return isTerrainWall && !hasRoad;
  }

  step(ticks = 1) {
    for (let i = 0; i < ticks; i++) {
      this._stepSingleTick();
    }
    return this.getSnapshot();
  }

  // Mean reads, intents and CPU per tick under the engine clock (see EngineClock).
  clockStats() {
    return this._clock.stats();
  }

  _transferFee(from, to, amount) {
    // The official mock's main driver connects before fixture rooms are added.
    // Only an explicit paired environment uses its (sometimes tiny) wrap size.
    const size = this.environment.processorWorldSize ?? Game.map.getWorldSize();
    const [x1, y1] = roomNameToXY(from.pos.roomName);
    const [x2, y2] = roomNameToXY(to.pos.roomName);
    const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    const range = Math.max(Math.min(dx, size - dx), Math.min(dy, size - dy));
    return Math.ceil(amount * (1 - Math.exp(-range / 30)));
  }

  // Creeps drop first, then transfer and withdraw. Power creeps withdraw, transfer, then drop.
  _resolveCarry(creep) {
    this._resolveDrop(creep);
    this._resolveTransfer(creep);
    this._resolveWithdraw(creep);
    this._resolvePickup(creep);
  }

  _resolveDrop(creep) {
    if (creep._intents.drop) {
      const intent = creep._intents.drop;
      // An earlier action may have used part of the amount. Then nothing is dropped.
      const taken = creep.store.getUsedCapacity(intent.resourceType) >= intent.amount ? creep.store._take(intent.resourceType, intent.amount) : 0;
      if (taken > 0) {
        const room = this.getOrCreateRoom(creep.pos.roomName);
        createDroppedResource(this, room, creep.pos.x, creep.pos.y, taken, intent.resourceType);
      }
    }
  }

  _resolveTransfer(creep) {
    if (creep._intents.transfer) {
      const intent = creep._intents.transfer;
      const target = this._getObjectById(intent.targetId);
      if (target && target.store && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
        const avail = creep.store.getUsedCapacity(intent.resourceType);
        const free = target.store.getFreeCapacity(intent.resourceType);
        const amount = avail >= intent.amount ? Math.min(intent.amount, free) : 0;
        if (amount > 0) {
          creep.store._take(intent.resourceType, amount);
          target.store._add(intent.resourceType, amount);
          if (this._onTransfer) {
            this._onTransfer(creep, target, intent.resourceType, amount);
          }
        }
      }
    }
  }

  _resolveWithdraw(creep) {
    if (creep._intents.withdraw) {
      const intent = creep._intents.withdraw;
      const target = this._getObjectById(intent.targetId);
      if (target && target.store && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
        const avail = target.store.getUsedCapacity(intent.resourceType);
        const free = creep.store.getFreeCapacity(intent.resourceType);
        const amount = Math.min(intent.amount, avail, free);
        if (amount > 0) {
          target.store._take(intent.resourceType, amount);
          creep.store._add(intent.resourceType, amount);
        }
      }
    }
  }

  _resolvePickup(creep) {
    if (creep._intents.pickup) {
      const intent = creep._intents.pickup;
      const target = this._getObjectById(intent.targetId);
      if (target && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
        const res = target.resourceType || 'energy';
        const free = creep.store.getFreeCapacity(res);
        const amount = Math.min(target.amount, free);
        if (amount > 0) {
          target.amount -= amount;
          target[res] = target.amount;
          creep.store._add(res, amount);
        }
      }
    }
  }

  _resolveSpawn(st, r) {
    if (st._intents?.cancelSpawning && st.spawning) {
      const name = st.spawning.name;
      this.creeps = this.creeps.filter(c => !(c.name === name && c.spawning));
      st.spawning = null;
    }
    if (st._intents?.setSpawnDirections && st.spawning) {
      st.spawning.directions = st._intents.setSpawnDirections.directions;
    }
    if (st._intents?.spawnCreep) {
      const { body, name, opts } = st._intents.spawnCreep;
      const cost = calcBodyCost(body);
      if (!st.spawning && st.isActive() && !r.nukes.some(n => n.landTime === this.gameTime + 1) && chargeEnergy(r, st, cost, opts.energyStructures)) {
        let needTime = body.length * 3;
        const opSpawn = activeEffect(st, global.PWR_OPERATE_SPAWN ?? 2, this.gameTime);
        if (opSpawn) {
          const mult = global.POWER_INFO?.[global.PWR_OPERATE_SPAWN ?? 2]?.effect?.[opSpawn.level - 1] ?? 1;
          needTime = Math.max(1, Math.floor(needTime * mult));
        }
        st.spawning = {
          name,
          needTime,
          spawnTime: this.gameTime + needTime,
          directions: opts?.directions || null,
        };

        const bodyParts = body.map(p => ({
          type: typeof p === 'string' ? p : p.type,
          hits: 100,
          boost: null
        }));
        const storeCap = calcBodyEffectiveness(bodyParts, 'carry', 'capacity', 50, true);

        const newCreep = new Creep({
          id: `creep_${name}_${this.gameTime}`,
          type: 'creep',
          name,
          room: r,
          x: st.x,
          y: st.y,
          pos: new RoomPosition(st.x, st.y, r.name),
          user: st.user,
          my: st.my,
          body: bodyParts,
          hits: bodyParts.length * 100,
          hitsMax: bodyParts.length * 100,
          _ageTime: null,
          fatigue: 0,
          store: new FastStore(storeCap, {}),
          storeCapacity: storeCap,
          spawning: true,
        });
        this.creeps.push(newCreep);
      }
    }
    if (st._intents?.renewCreep) {
      const { targetId } = st._intents.renewCreep;
      const target = this._getObjectById(targetId);
      if (target && target.type === 'creep' && !st.spawning && !target.spawning && getObjRoomName(target) === r.name && Math.max(Math.abs(target.x - st.x), Math.abs(target.y - st.y)) <= 1) {
        const renewCost = Math.ceil(calcBodyCost(target.body) / 2.5 / target.body.length);
        const renewTime = Math.floor(600 / target.body.length);
        if (target.ticksToLive + renewTime <= 1500 && chargeEnergy(r, st, renewCost)) {
          target.ticksToLive = Math.min(1500, target.ticksToLive + renewTime);
          if (target.body.some(p => !!p.boost)) {
            target.body.forEach(p => { p.boost = null; });
            recalcCreepBody(target);
          }
        }
      }
    }
    if (st._intents?.recycleCreep) {
      const { targetId } = st._intents.recycleCreep;
      const target = this._getObjectById(targetId);
      if (target && target.type === 'creep' && !target.spawning && getObjRoomName(target) === r.name && Math.max(Math.abs(target.x - st.x), Math.abs(target.y - st.y)) <= 1) {
        // recycle-creep invokes the normal death path with a full refund.
        if (target.user === st.user) {
          target._recycled = true;
          target.hits = 0;
          target._intents = {};
        }
      }
    }
    st._intents = orderedIntents(st);
  }

  // The official runtime builds new game objects every tick, so a field the bot
  // attaches to a creep, structure or room is gone on the next one. These objects
  // persist here: note their fields before the loop and drop the additions after it.
  _recordObjectFields() {
    const fields = new Map();
    const add = (object) => { fields.set(object, Object.keys(object)); };
    const addList = (list) => { if (list) for (let i = 0; i < list.length; i++) add(list[i]); };
    addList(this.creeps);
    addList(this._powerAccounts);
    const rooms = global.Game?.rooms ? Object.values(global.Game.rooms) : [...this.rooms.values()];
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      add(r);
      if (r.controller) add(r.controller);
      addList(r.structures);
      addList(r.constructionSites);
      addList(r.sources);
      addList(r.minerals);
      addList(r.deposits);
      addList(r.powerCreeps);
      addList(r.dropped);
      addList(r.tombstones);
      addList(r.ruins);
      addList(r.nukes);
      addList(r.flags);
    }
    return fields;
  }

  _dropBotFields(fields) {
    for (const [object, before] of fields) {
      const after = Object.keys(object);
      if (after.length === before.length && after[after.length - 1] === before[before.length - 1]) continue;
      const known = new Set(before);
      // Last added first, which lets V8 keep the object's fast layout.
      for (let i = after.length - 1; i >= 0; i--) {
        if (!known.has(after[i]) && !API_FIELDS.has(after[i])) delete object[after[i]];
      }
    }
  }

  _recordEvent(room, event, objectId, data = {}) {
    if (!room) return;
    if (!room._nextEventLog) room._nextEventLog = [];
    room._nextEventLog.push({ event, objectId, data });
  }

  // Official power-creeps/usePower.js: a cast replaces an equal or weaker effect.
  _resolveCast(pc) {
    const intent = pc._intents.usePower, id = intent?.power, power = pc.powers[id];
    const info = power && castInfo(id, power.level);
    if (!info || !this._powerAccounts.includes(pc) || pc.store.getUsedCapacity('ops') < info.ops) return;
    const room = pc.room;
    if (id === (global.PWR_SHIELD ?? 12)) {
      const existing = room.structures.find(s => s.structureType === 'rampart' && s.x === pc.x && s.y === pc.y);
      if (existing) return;
      const shieldHits = info.effect || (5000 * power.level);
      const rampart = new StructureRampart({
        id: `shield_${this.gameTime}_${pc.id}`, x: pc.x, y: pc.y, room: room.name,
        user: pc.user, my: pc.my, hits: shieldHits, hitsMax: shieldHits,
        store: new FastStore(null, {}), nextDecayTime: this.gameTime + info.duration, _shieldEndTime: this.gameTime + info.duration,
      });
      rampart.room = room;
      room.structures.push(rampart);
      if (info.ops) pc.store._take('ops', info.ops);
      power.cooldownTime = this.gameTime + info.cooldown;
      this._recordEvent(room, global.EVENT_POWER || 11, pc.id, { targetId: rampart.id, power: id });
      return;
    }
    const target = this._getObjectById(intent.targetId);
    const allowed = Array.isArray(info.target) ? info.target : [info.target];
    if (!target || !allowed.includes(target.structureType || target.type)) return;
    if (id === (global.PWR_OPERATE_EXTENSION ?? 6)) {
      const extensions = room.structures.filter(s => s.structureType === 'extension' && s.my && s.isActive() && s.store.getFreeCapacity('energy') > 0);
      const totalCap = room.structures.filter(s => s.structureType === 'extension' && s.my && s.isActive()).reduce((sum, s) => sum + (s.store.getCapacity('energy') || 0), 0);
      let budget = Math.min(target.store.getUsedCapacity('energy'), Math.floor(totalCap * (info.effect || 0.2)));
      for (const ext of extensions) {
        if (budget <= 0) break;
        const need = Math.min(budget, ext.store.getFreeCapacity('energy'));
        if (need > 0) {
          target.store._take('energy', need);
          ext.store._add('energy', need);
          budget -= need;
        }
      }
      if (info.ops) pc.store._take('ops', info.ops);
      power.cooldownTime = this.gameTime + info.cooldown;
      this._recordEvent(room, global.EVENT_POWER || 11, pc.id, { targetId: target.id, power: id });
      return;
    }
    if (activeEffect(target, id, this.gameTime)?.level > power.level) return;
    const effect = { effect: id, power: id, level: power.level, ticksRemaining: info.duration };
    Object.defineProperty(effect, 'endTime', { value: this.gameTime + info.duration });
    if (!target.effects) target.effects = [];
    const previous = target.effects.findIndex(e => (e.power === id || e.effect === id));
    if (previous >= 0) target.effects.splice(previous, 1);
    target.effects.push(effect);
    if (!this._timedEffects.includes(target.effects)) this._timedEffects.push(target.effects);
    if (id === (global.PWR_OPERATE_STORAGE ?? 4) && target.store) {
      target.store._capacity = (global.STORAGE_CAPACITY || 1000000) + (info.effect || 0);
    }
    if (id === (global.PWR_OPERATE_FACTORY ?? 19)) {
      target.level = power.level;
    }
    if (info.ops) pc.store._take('ops', info.ops);
    power.cooldownTime = this.gameTime + info.cooldown;
    this._recordEvent(room, global.EVENT_POWER || 11, pc.id, { targetId: target.id, power: id });
  }

  // Official power-creeps/intents.js: a power, the carrying, then a renewal, all from the tile held before moving.
  _resolvePowerCreep(pc) {
    if (pc._intents.say) {
      pc.saying = pc._intents.say.message;
    } else {
      pc.saying = undefined;
    }
    if (pc._intents.enableRoom) {
      const target = this._getObjectById(pc._intents.enableRoom.targetId);
      if (target && target.structureType === 'controller' && pc.pos.isNearTo(target) && (!target.safeMode || target.my)) {
        target.isPowerEnabled = true;
      }
    }
    if (pc._intents.usePower?.power === global.PWR_GENERATE_OPS) {
      const power = pc.powers[PWR_GENERATE_OPS];
      const info = global.POWER_INFO?.[PWR_GENERATE_OPS] ?? { cooldown: 50, effect: [1, 2, 4, 6, 8] };
      const amount = info.effect[power.level - 1];
      const excess = amount - pc.store._add('ops', amount);
      if (excess) createDroppedResource(this, pc.room, pc.x, pc.y, excess, 'ops');
      power.cooldownTime = this.gameTime + info.cooldown;
      this._recordEvent(pc.room, global.EVENT_POWER || 11, pc.id, { targetId: pc.id, power: PWR_GENERATE_OPS });
    } else this._resolveCast(pc);
    this._resolveWithdraw(pc);
    this._resolveTransfer(pc);
    this._resolveDrop(pc);
    this._resolvePickup(pc);
    if (!pc._intents.renew) return;
    const target = this._getObjectById(pc._intents.renew.targetId);
    if (!target || !pc.pos.isNearTo(target) || target.structureType === 'powerSpawn' && !target.isActive()) return;
    pc.ageTime = this.gameTime + (global.POWER_CREEP_LIFE_TIME ?? 5000);
  }

  _stepSingleTick() {
    this._tickStartTime = performance.now();
    this._clock.beginTick();
    if (!this._visuals) this._visuals = new Map();
    else if (this._visuals.size) this._visuals.clear();
    if (this._mapVisuals?.length) this._mapVisuals.length = 0;
    if (this._halted) {
      this._halted = false;
      if (this._moduleLoader && this._moduleLoader.cache) {
        this._moduleLoader.cache.clear();
        try {
          const mod = this._moduleLoader.require('main');
          if (mod && typeof mod.loop === 'function') this._mainFn = mod.loop;
        } catch {}
      }
    }
    if (this._hasTerminalNodeFeature) {
      const activeNodes = new Set();
      for (const room of this.rooms.values()) {
        if (!room._hasTerminalNodeFeature) continue;
        for (const st of room.structures) {
          if (st.structureType === 'terminalNode' && st.isActive()) activeNodes.add(room.name);
        }
      }
      this._activeTerminalNodes = activeNodes;
    } else {
      this._activeTerminalNodes = null;
    }
    // _oldHits is an intra-tick allowance, never a persistent active body part.
    for (const creep of this.creeps) for (const part of creep.body) delete part._oldHits;
    this._bindGlobals();
    this._clock.wrapMarket(global.Game && global.Game.market);

    const earlyImpacts = new Map();
    for (const room of this.rooms.values()) if (!(room.novice > Date.now() || room.respawnArea > Date.now())) {
      for (const nuke of room.nukes) if (nuke.landTime === this.gameTime + 1) {
        earlyImpacts.set(room.name, Math.min(earlyImpacts.get(room.name) ?? Infinity, nuke._tickOrder ?? Number.MAX_SAFE_INTEGER));
      }
    }
    for (const creep of this.creeps) creep._nukeBeforeTick = (earlyImpacts.get(creep.pos.roomName) ?? Infinity) < (creep._tickOrder ?? Number.MAX_SAFE_INTEGER);

    // 1. Run player loop
    if (this._mainFn) {
      const bookkeepingStart = performance.now();
      const objectFields = this._recordObjectFields();
      this._tickStartTime += performance.now() - bookkeepingStart;
      const origLog = console.log;
      console.log = (...args) => {
        this.consoleBuffer.push({ level: 'log', message: args.map(String).join(' ') });
      };
      try {
        this._inPlayerLoop = true;
        this._clock.runMain(() => this._mainFn(), this.gameTime);
      } catch (err) {
        this.consoleBuffer.push({ level: 'error', message: String(err.stack || err) });
      } finally {
        this._inPlayerLoop = false;
        console.log = origLog;
      }
      const cleanupStart = performance.now();
      this._dropBotFields(objectFields);
      this._tickStartTime += performance.now() - cleanupStart;
    }

    // Sync Memory from global.Memory and RawMemory
    this.memory = RawMemory._parsed || global.Memory || this.memory;

    if (this.creeps.some(c => (c.user === '2' || c.user === '3') && !c.spawning)) {
      if (!this._npcRunner) {
        try {
          this._npcRunner = require('./fastEngineNpc').createNpcRunner(this, {
            search: (origin, goal, options) => PathFinder.search(origin, goal, options),
            direction: (dx, dy) => Object.keys(DELTA).map(Number).find(d => DELTA[d][0] === Math.sign(dx) && DELTA[d][1] === Math.sign(dy)) || 0,
            offsets: direction => DELTA[direction], roomNameToXY,
          });
        } catch (error) {
          throw new Error('NPC simulation requires installed official NPC rules (SCREEPS_SIMULATOR_DIR): ' + error.message);
        }
      }
      for (const [id, actions] of Object.entries(this._npcRunner())) {
        const creep = this._getObjectById(id);
        if (!creep) continue;
        for (const [name, intent] of Object.entries(actions)) {
          if (creep._intents[name]) continue;
          if (name === 'move') {
            const delta = DELTA[intent.direction];
            if (delta) creep._intents.move = { direction: intent.direction, dx: delta[0], dy: delta[1] };
          } else creep._intents[name] = { ...intent, targetId: intent.id };
        }
      }
    }

    // Opt-in role replay policy mirrors the separate diagnostic user's loop.
    for (const user of this._scriptedOpponents || []) {
      for (const c of this.creeps) if (c.user === user) c.heal(c);
      for (const r of this.rooms.values()) for (const st of r.structures) {
        if (st.user !== user || st.structureType !== 'tower' || !st.isActive() || st.store.energy < 10) continue;
        const target = this.creeps.find(c => c.user !== user && c.pos.roomName === r.name);
        if (target) st._intents.attack = { targetId: target.id };
      }
    }

    // CPU measurement and bucket update
    const cpuLimit = this.options.cpuLimit || 20;
    const cpuUsed = this._clock.tickUsed(this._tickStartTime);
    this._clock.endTick(cpuUsed);
    this.cpuBucket = Math.min(10000, Math.max(0, (this.cpuBucket ?? 10000) + cpuLimit - Math.floor(cpuUsed)));

    for (const { room, site } of this._constructionIntents || []) room.constructionSites.push(site);
    this._constructionIntents = [];

    // 2. Resolve Intents in Official Engine Order
    const priorities = {
      rangedHeal: ['heal'],
      attackController: ['rangedHeal', 'heal'],
      dismantle: ['attackController', 'rangedHeal', 'heal'],
      repair: ['dismantle', 'attackController', 'rangedHeal', 'heal'],
      build: ['repair', 'dismantle', 'attackController', 'rangedHeal', 'heal'],
      attack: ['build', 'repair', 'dismantle', 'attackController', 'rangedHeal', 'heal'],
      harvest: ['attack', 'build', 'repair', 'dismantle', 'attackController', 'rangedHeal', 'heal'],
      rangedMassAttack: ['build', 'repair', 'rangedHeal'],
      rangedAttack: ['rangedMassAttack', 'build', 'repair', 'rangedHeal'],
    };

    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      for (const [action, suppressedBy] of Object.entries(priorities)) {
        if (creep._intents[action] && suppressedBy.some((s) => !!creep._intents[s])) {
          delete creep._intents[action];
        }
      }
    }

    // The processor iterates actors in first-intent order. A renewal can
    // consume energy before a later supplier refills the same spawn.
    const movingPowerCreeps = [];
    for (const actor of this._intentActors) {
      if (actor.structureType === 'spawn') this._resolveSpawn(actor, actor.room);
      else if (actor.type === 'creep' && actor.ticksToLive > 0 && !actor.spawning) this._resolveCarry(actor);
      // A tower commanded before the cast acts without the new boost.
      else if (actor.structureType === 'tower') actor._actionEffects = [...actor.effects];
      else if (actor.type === 'powerCreep') {
        this._resolvePowerCreep(actor);
        if (actor._intents.move) movingPowerCreeps.push(actor);
      }
    }
    this._intentActors.clear();
    for (const r of this.rooms.values()) {
      r.dropped = r.dropped.filter((d) => d.amount > 0);
    }

    // E. Heal & Ranged Heal
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      if (this._blockedBySafeMode(creep)) continue;
      if (creep._intents.heal) {
        const target = this._getObjectById(creep._intents.heal.targetId);
        if (target && (target.type === 'creep' || target.type === 'powerCreep') && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const healPower = calcBodyEffectiveness(creep.body, 'heal', 'heal', 12);
          target._healToApply = (target._healToApply || 0) + healPower;
        }
      }
      if (creep._intents.rangedHeal) {
        const target = this._getObjectById(creep._intents.rangedHeal.targetId);
        if (target && (target.type === 'creep' || target.type === 'powerCreep') && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 3) {
          const healPower = calcBodyEffectiveness(creep.body, 'heal', 'rangedHeal', 4);
          target._healToApply = (target._healToApply || 0) + healPower;
        }
      }
    }

    // E2. Dismantle
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      if (this._blockedBySafeMode(creep)) continue;
      const intent = creep._intents.dismantle;
      if (intent) {
        let target = this._getObjectById(intent.targetId);
        if (target && target.hits > 0 && target.structureType && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const room = this.getOrCreateRoom(creep.pos.roomName);
          const rampart = room.structures.find((s) => s.structureType === 'rampart' && s.x === target.x && s.y === target.y);
          if (rampart && rampart.hits > 0 && rampart !== target) {
            target = rampart;
          }
          const dismantlePower = calcBodyEffectiveness(creep.body, 'work', 'dismantle', 50);
          const amount = Math.min(dismantlePower, target.hits);
          const energyGain = Math.floor(amount * 0.005);
          if (amount > 0) {
            target.hits -= amount;
            if (target.hits <= 0) this._destroyStructure(target);
            if (energyGain > 0) {
              const free = creep.store.getFreeCapacity('energy');
              const taken = Math.min(energyGain, free);
              creep.store._add('energy', taken);
              if (energyGain > taken) {
                const overflow = energyGain - taken;
                createDroppedResource(this, room, creep.pos.x, creep.pos.y, overflow, 'energy');
              }
            }
          }
        }
      }
    }

    // F. Attack
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      if (this._blockedBySafeMode(creep)) continue;
      const intent = creep._intents.attack;
      if (intent) {
        let target = this._getObjectById(intent.targetId);
        if (target && target.hits > 0 && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const room = this.getOrCreateRoom(creep.pos.roomName);
          const rampart = room.structures.find((s) => s.structureType === 'rampart' && s.x === target.x && s.y === target.y);
          if (rampart && rampart.hits > 0 && rampart !== target) {
            target = rampart;
          }

          const attackPower = calcBodyEffectiveness(creep.body, 'attack', 'attack', 30);
          if (target.type === 'creep') {
            target._damageToApply = (target._damageToApply || 0) + attackPower;
            const attackerOnRampart = room.structures.some((s) => s.structureType === 'rampart' && s.x === creep.pos.x && s.y === creep.pos.y && s.hits > 0);
            const protectedAttacker = room.controller?.user === creep.user && room.controller._safeMode > this.gameTime;
            if (!attackerOnRampart && !protectedAttacker) {
              const counterAttack = calcBodyEffectiveness(target.body, 'attack', 'attack', 30);
              if (counterAttack > 0) {
                creep._damageToApply = (creep._damageToApply || 0) + counterAttack;
              }
            }
          } else if (target.type === 'powerCreep') {
            target._damageToApply = (target._damageToApply || 0) + attackPower;
          } else {
            this._attackStructure(creep, target, attackPower, room);
          }
        }
      }
    }

    // G. Ranged Attack & Ranged Mass Attack
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      if (this._blockedBySafeMode(creep)) continue;
      const room = this.getOrCreateRoom(creep.pos.roomName);

      if (creep._intents.rangedAttack) {
        let target = this._getObjectById(creep._intents.rangedAttack.targetId);
        if (target && target.hits > 0 && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 3) {
          const rampart = room.structures.find((s) => s.structureType === 'rampart' && s.x === target.x && s.y === target.y);
          if (rampart && rampart.hits > 0 && rampart !== target) {
            target = rampart;
          }
          const attackPower = calcBodyEffectiveness(creep.body, 'ranged_attack', 'rangedAttack', 10);
          if (target.type === 'creep' || target.type === 'powerCreep') {
            target._damageToApply = (target._damageToApply || 0) + attackPower;
          } else {
            this._attackStructure(creep, target, attackPower, room);
          }
        }
      }

      if (creep._intents.rangedMassAttack) {
        const attackPower = calcBodyEffectiveness(creep.body, 'ranged_attack', 'rangedMassAttack', 10);
        if (attackPower > 0) {
          const distanceRates = { 0: 1, 1: 1, 2: 0.4, 3: 0.1 };
          const hostileCreeps = this.creeps.filter((c) => c.pos.roomName === room.name && c.user !== creep.user && c.ticksToLive > 0 && !c.spawning);
          const hostileStructures = room.structures.filter((s) => s.user && s.user !== creep.user && s.hits > 0);
          const allTargets = [...hostileCreeps, ...room.powerCreeps.filter((pc) => pc.user !== creep.user), ...hostileStructures];

          for (let target of allTargets) {
            const dist = Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y));
            if (dist > 3) continue;

            if (target.structureType !== 'rampart') {
              const rampart = room.structures.find((s) => s.structureType === 'rampart' && s.x === target.x && s.y === target.y);
              if (rampart && rampart.hits > 0) {
                continue;
              }
            }

            const targetPower = Math.round(attackPower * distanceRates[dist]);
            if (targetPower > 0) {
              if (target.type === 'creep' || target.type === 'powerCreep') {
                target._damageToApply = (target._damageToApply || 0) + targetPower;
              } else {
                target.hits -= targetPower;
                if (target.hits <= 0) this._destroyStructure(target);
              }
            }
          }
        }
      }
    }

    // H. Harvest
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      const intent = creep._intents.harvest;
      if (intent) {
        const target = this._getObjectById(intent.targetId);
        if (target && target.type === 'source' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const harvestPower = calcBodyEffectiveness(creep.body, 'work', 'harvest', 2);
          const harvested = heldByOther(creep.room?.controller, creep.user) ? 0 : Math.min(target.energy, harvestPower);
          if (harvested > 0) {
            target.energy -= harvested;
            const free = creep.store.getFreeCapacity('energy');
            const taken = Math.min(harvested, free);
            creep.store._add('energy', taken);
            if (harvested > taken) {
              const overflow = harvested - taken;
              const room = this.getOrCreateRoom(creep.pos.roomName);
              createDroppedResource(this, room, creep.pos.x, creep.pos.y, overflow, 'energy');
            }
          }
        } else if (target && target.type === 'mineral' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const room = this.getOrCreateRoom(creep.pos.roomName);
          const extractor = room.structures.find((s) => s.structureType === 'extractor' && s.x === target.x && s.y === target.y && (!s.user || s.user === creep.user));
          if (extractor && extractor.isActive() && (extractor.cooldown || 0) <= 0 && target.mineralAmount > 0) {
            const harvestPower = calcBodyEffectiveness(creep.body, 'work', 'harvest', 1);
            const harvested = Math.min(target.mineralAmount, harvestPower);
            if (harvested > 0) {
              target.mineralAmount -= harvested;
              const resType = target.mineralType;
              const free = creep.store.getFreeCapacity(resType);
              const taken = Math.min(harvested, free);
              creep.store._add(resType, taken);
              if (harvested > taken) {
                const overflow = harvested - taken;
                createDroppedResource(this, room, creep.pos.x, creep.pos.y, overflow, resType);
              }
              extractor._cooldown = 5;
            }
          }
        } else if (target && target.type === 'deposit' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          if (!target.cooldownTime || target.cooldownTime <= this.gameTime) {
            const harvestPower = calcBodyEffectiveness(creep.body, 'work', 'harvest', 1);
            if (harvestPower > 0) {
              const resType = target.depositType;
              const free = creep.store.getFreeCapacity(resType);
              const taken = Math.min(harvestPower, free);
              creep.store._add(resType, taken);
              if (harvestPower > taken) {
                const overflow = harvestPower - taken;
                const room = this.getOrCreateRoom(creep.pos.roomName);
                createDroppedResource(this, room, creep.pos.x, creep.pos.y, overflow, resType);
              }
              target.harvested = (target.harvested || 0) + harvestPower;
              const cooldown = Math.ceil(0.001 * Math.pow(target.harvested, 1.2));
              if (cooldown > 1) {
                target.cooldownTime = this.gameTime + cooldown;
              }
              target.decayTime = this.gameTime + 50000;
            }
          }
        }
      }
    }

    // I. Repair
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      const intent = creep._intents.repair;
      if (intent) {
        const target = this._getObjectById(intent.targetId);
        if (target && target.hitsMax && target.hits < target.hitsMax && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 3) {
          const workParts = creep.getActiveBodyparts('work');
          const repairPower = workParts * 100;
          const repairEnergyRemaining = creep.store.getUsedCapacity('energy') * 100;
          const repairHitsMax = target.hitsMax - target.hits;
          const repairEffect = Math.min(repairPower, repairEnergyRemaining, repairHitsMax);
          const repairCost = Math.min(creep.store.getUsedCapacity('energy'), Math.ceil(repairEffect / 100));

          const boostedParts = creep.body.map((p) => {
            if (p.type === 'work' && p.hits > 0 && p.boost && BOOSTS.work?.[p.boost]?.repair > 0) {
              return (BOOSTS.work[p.boost].repair - 1) * 100;
            }
            return 0;
          }).sort((a, b) => b - a).slice(0, repairEffect);
          const boostedEffect = Math.min(Math.floor(repairEffect + boostedParts.reduce((a, b) => a + b, 0)), repairHitsMax);

          if (repairCost > 0 && boostedEffect > 0) {
            target.hits += boostedEffect;
            creep.store._take('energy', repairCost);
          }
        }
      }
    }

    // J. Build
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      const intent = creep._intents.build;
      if (intent) {
        const target = this._getObjectById(intent.targetId);
        if (target && target.type === 'constructionSite' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 3) {
          const workParts = creep.getActiveBodyparts('work');
          const buildPower = workParts * 5;
          const buildRemaining = target.progressTotal - target.progress;
          const energyAvail = creep.store.getUsedCapacity('energy');
          const buildEffect = Math.min(buildPower, buildRemaining, energyAvail);

          const boostedParts = creep.body.map((p) => {
            if (p.type === 'work' && p.hits > 0 && p.boost && BOOSTS.work?.[p.boost]?.build > 0) {
              return (BOOSTS.work[p.boost].build - 1) * 5;
            }
            return 0;
          }).sort((a, b) => b - a).slice(0, buildEffect);
          const boostedEffect = Math.min(Math.floor(buildEffect + boostedParts.reduce((a, b) => a + b, 0)), buildRemaining);

          if (buildEffect > 0 && boostedEffect > 0) {
            target.progress += boostedEffect;
            creep.store._take('energy', buildEffect);
          }
        }
      }
    }

    // Process completed construction sites in all rooms
    for (const room of this.rooms.values()) {
      const remainingSites = [];
      for (const site of room.constructionSites) {
        if (site.progress >= site.progressTotal) {
          const type = site.structureType;
          const hitsMax = STRUCTURE_HITS[type] || 5000;
          const cap = STRUCTURE_CAPACITIES[type] || null;
          // Completed sites disappear. A cached build target must no longer resolve.
          const structureId = `built_${site.id}_${this.gameTime}`;
          const newStruct = type === 'tower'
            ? new StructureTower({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: hitsMax,
                hitsMax,
                store: new FastStore(cap, { energy: 0 }),
                user: site.user,
                my: site.user === this.user,
                _intents: {},
              })
            : type === 'rampart'
            ? new StructureRampart({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: 1,
                hitsMax: (room.controller && room.controller.user === site.user) ? (RAMPART_HITS_MAX[room.controller.level] || 0) : 0,
                store: new FastStore(null, {}),
                nextDecayTime: this.gameTime + 100,
                isPublic: false,
                user: site.user,
                my: site.user === this.user,
              })
            : type === 'link'
            ? new StructureLink({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: hitsMax,
                hitsMax,
                store: new LinkStore({ energy: 0 }),
                cooldown: 0,
                user: site.user,
                my: site.user === this.user,
                _intents: {},
              })
            : type === 'lab'
            ? new StructureLab({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: hitsMax,
                hitsMax,
                store: new LabStore({ energy: 0 }),
                cooldownTime: 0,
                user: site.user,
                my: site.user === this.user,
                _intents: {},
              })
            : type === 'terminal'
            ? new StructureTerminal({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: hitsMax,
                hitsMax,
                store: new FastStore(300000, { energy: 0 }),
                cooldownTime: 0,
                user: site.user,
                my: site.user === this.user,
                _intents: {},
              })
            : type === 'extension'
            ? new StructureExtension({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: hitsMax,
                hitsMax,
                store: new FastStore(EXTENSION_ENERGY_CAPACITY[room.controller?.level || 0] || 50, { energy: 0 }),
                user: site.user,
                my: site.user === this.user,
                _intents: {},
              })
            : new Structure({
                id: structureId,
                type,
                structureType: type,
                x: site.x,
                y: site.y,
                room: room.name,
                pos: new RoomPosition(site.x, site.y, room.name),
                hits: type === 'constructedWall' ? 1 : hitsMax, // a new wall starts at WALL_HITS (1), as in the official engine
                hitsMax,
                store: new FastStore(cap, { energy: 0 }),
                nextDecayTime: type === 'road' ? this.gameTime + 1000 : undefined,
                ...(['road', 'container', 'constructedWall'].includes(type) ? {} : { user: site.user, my: site.user === this.user }),
              });
          newStruct.room = room;
          room.structures.push(newStruct);
        } else {
          remainingSites.push(site);
        }
      }
      room.constructionSites = remainingSites;
    }

    // K. UpgradeController
    for (const creep of this.creeps) {
      if (creep.ticksToLive <= 0 || creep.spawning) continue;
      const intent = creep._intents.upgradeController;
      if (intent) {
        const target = this._getObjectById(intent.targetId);
        if (target && target.type === 'controller' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 3) {
          if (target._upgradeBlocked > this.gameTime) continue;
          if (target.level === 0 || (target.user && target.user !== creep.user)) continue;

          target._upgraded = target._upgraded || 0;

          const workParts = creep.getActiveBodyparts('work');
          const buildPower = workParts * 1;
          const energyAvail = creep.store.getUsedCapacity('energy');
          let buildEffect = Math.min(buildPower, energyAvail);

          if (target.level === 8) {
            const opCtrl = activeEffect(target, global.PWR_OPERATE_CONTROLLER ?? 18, this.gameTime);
            const bonus = opCtrl ? (global.POWER_INFO?.[global.PWR_OPERATE_CONTROLLER ?? 18]?.effect?.[opCtrl.level - 1] || 0) : 0;
            const limit = CONTROLLER_MAX_UPGRADE_PER_TICK + bonus;
            if (target._upgraded >= limit) {
              continue;
            }
            buildEffect = Math.min(buildEffect, limit - target._upgraded);
          }

          const boostedParts = creep.body.map((p) => {
            if (p.type === 'work' && p.hits > 0 && p.boost && BOOSTS.work?.[p.boost]?.upgradeController > 0) {
              return BOOSTS.work[p.boost].upgradeController - 1;
            }
            return 0;
          }).sort((a, b) => b - a).slice(0, buildEffect);
          const boostedEffect = Math.floor(buildEffect + boostedParts.reduce((a, b) => a + b, 0));

          if (buildEffect > 0 && boostedEffect > 0) {
            if (target.level < 8) {
              const nextLevelProgress = CONTROLLER_LEVELS[target.level];
              if (target.progress + boostedEffect >= nextLevelProgress &&
                  (target.downgradeTime + CONTROLLER_DOWNGRADE_RESTORE >= this.gameTime + (CONTROLLER_DOWNGRADE[target.level] || 20000))) {
                target.progress = target.progress + boostedEffect - nextLevelProgress;
                target.level++;
                target.downgradeTime = this.gameTime + Math.floor((CONTROLLER_DOWNGRADE[target.level] || 20000) / 2);
                if (target.level === 8) {
                  target.progress = 0;
                }
                target.safeModeAvailable = (target.safeModeAvailable || 0) + 1;
                // Update extensions in room to new capacity
                if (target.room?.structures) {
                  for (const s of target.room.structures) {
                    if (s.structureType === 'extension' && s.store) {
                      s.store._capacity = EXTENSION_ENERGY_CAPACITY[target.level] || 50;
                    }
                  }
                }
              } else {
                target.progress += boostedEffect;
              }
            }
            target._upgraded += buildEffect;
            creep.store._take('energy', buildEffect);
            target._didUpgradeThisTick = true;
            this._recordEvent(target.room, global.EVENT_UPGRADE_CONTROLLER || 9, creep.id, { amount: boostedEffect, energySpent: buildEffect });
          }
        }
      }
    }

    // The official processor runs suicide before all controller actions.
    for (const creep of this.creeps) {
      if (creep._intents.say) {
        creep._saying = typeof creep._intents.say === 'object' ? creep._intents.say.message : String(creep._intents.say).slice(0, 10);
      } else {
        creep._saying = undefined;
      }
      if (creep.ticksToLive <= 0 || creep.spawning || creep._intents.suicide) continue;
      if (creep._intents.claimController) {
        const target = this._getObjectById(creep._intents.claimController.targetId);
        if (target && target.type === 'controller' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const claimParts = creep.getActiveBodyparts('claim');
          if (claimParts > 0 && (!target.user || target.level === 0)) {
            if (!target.reservation || target.reservation.user === creep.user) {
              target.user = creep.user;
              target.owner = { username: username(creep.user) };
              target.my = creep.my;
              target.level = 1;
              target.progress = 0;
              target.downgradeTime = this.gameTime + 20000;
              target.reservation = null;
            }
          }
        }
      }
      if (creep._intents.reserveController) {
        const target = this._getObjectById(creep._intents.reserveController.targetId);
        if (target && target.type === 'controller' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const claimParts = creep.getActiveBodyparts('claim');
          if (claimParts > 0 && !target.user && (!target.reservation || target.reservation.user === creep.user)) {
            if (!target.reservation) {
              target.reservation = { user: creep.user, username: username(creep.user), endTime: this.gameTime + 1 };
            }
            target.reservation.endTime = Math.min(this.gameTime + (global.CONTROLLER_RESERVE_MAX || 5000), target.reservation.endTime + claimParts * 1);
            this._recordEvent(target.room, global.EVENT_RESERVE_CONTROLLER || 8, creep.id, { amount: claimParts });
          }
        }
      }
      if (creep._intents.attackController) {
        const target = this._getObjectById(creep._intents.attackController.targetId);
        if (target && target.type === 'controller' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          const claimParts = creep.getActiveBodyparts('claim');
          if (claimParts > 0) {
            if (target.reservation && target.reservation.user !== creep.user) {
              target.reservation.endTime -= claimParts * 1;
              if (target.reservation.endTime <= this.gameTime) {
                target.reservation = null;
              }
            } else if (target.user && target.user !== creep.user) {
              if (target.downgradeTime) {
                target.downgradeTime = Math.max(0, target.downgradeTime - claimParts * 300);
              }
              target.upgradeBlocked = this.gameTime + 1000;
            }
            this._recordEvent(target.room, global.EVENT_ATTACK_CONTROLLER || 3, creep.id, {});
          }
        }
      }
      if (creep._intents.signController) {
        const { targetId, text } = creep._intents.signController;
        const target = this._getObjectById(targetId);
        if (target && target.type === 'controller' && getObjRoomName(target) === creep.pos.roomName && Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1) {
          target._sign = text ? { user: creep.user, text, time: this.gameTime, datetime: Date.now() } : null;
        }
      }
      if (creep._intents.generateSafeMode) {
        const target = this._getObjectById(creep._intents.generateSafeMode.targetId);
        const cost = global.SAFE_MODE_COST || 1000;
        if (target && target.type === 'controller' && getObjRoomName(target) === creep.pos.roomName &&
            Math.max(Math.abs(target.x - creep.pos.x), Math.abs(target.y - creep.pos.y)) <= 1 &&
            creep.store.getUsedCapacity('G') >= cost) {
          creep.store._take('G', cost);
          target.safeModeAvailable = (target.safeModeAvailable || 0) + 1;
        }
      }
    }

    // Controller activateSafeMode / unclaim and Structure.destroy intents
    for (const r of this.rooms.values()) {
      const ctrl = r.controller;
      if (ctrl && ctrl._intents) {
        if (ctrl._intents.activateSafeMode && ctrl.my && ctrl.safeModeAvailable > 0 && !(ctrl.safeMode > 0) && !(ctrl.safeModeCooldown > 0)) {
          ctrl.safeModeAvailable--;
          ctrl.safeMode = this.gameTime + (global.SAFE_MODE_DURATION || 20000);
          ctrl.safeModeCooldown = this.gameTime + (global.SAFE_MODE_COOLDOWN || 50000);
        }
        if (ctrl._intents.unclaim && ctrl.my) {
          ctrl.user = undefined;
          ctrl.owner = undefined;
          ctrl.my = false;
          ctrl.level = 0;
          ctrl.progress = 0;
          ctrl.downgradeTime = 0;
          ctrl.safeMode = 0;
          ctrl.safeModeCooldown = 0;
          ctrl.safeModeAvailable = 0;
          ctrl.isPowerEnabled = false;
        }
        ctrl._intents = {};
      }
    }
    if (this._destroyIntents?.length) {
      for (const st of this._destroyIntents) {
        if (st._intents?.destroy) {
          delete st._intents.destroy;
          this._destroyStructure(st);
        }
      }
      this._destroyIntents.length = 0;
    }

    // L. Tower Intents
    for (const r of this.rooms.values()) {
      for (const st of r._activeStructs) {
        if (st.structureType === 'tower' && st.store.getUsedCapacity('energy') >= 10) {
          // Official towers/intents.js runs one action: heal, then repair, then attack.
          if (st._intents.heal) {
            const target = this._getObjectById(st._intents.heal.targetId);
            if (target && target.hits && getObjRoomName(target) === r.name) {
              st.store._take('energy', 10);
              const amount = towerAmount(st, target, 400, this.gameTime);
              target._healToApply = (target._healToApply || 0) + amount;
            }
          } else if (st._intents.repair) {
            const target = this._getObjectById(st._intents.repair.targetId);
            if (target && target.hits < target.hitsMax && getObjRoomName(target) === r.name) {
              st.store._take('energy', 10);
              const amount = towerAmount(st, target, 800, this.gameTime);
              target.hits = Math.min(target.hitsMax, target.hits + amount);
            }
          } else if (st._intents.attack) {
            let target = this._getObjectById(st._intents.attack.targetId);
            if (target && target.hits > 0 && getObjRoomName(target) === r.name) {
              const rampart = r.structures.find((s) => s.structureType === 'rampart' && s.x === target.x && s.y === target.y);
              if (rampart && rampart.hits > 0 && rampart !== target) {
                target = rampart;
              }
              st.store._take('energy', 10);
              const amount = towerAmount(st, target, 600, this.gameTime);
              if (target.type === 'creep' || target.type === 'powerCreep') {
                target._damageToApply = (target._damageToApply || 0) + amount;
              } else {
                target.hits -= amount;
                if (target.hits <= 0) this._destroyStructure(target);
              }
            }
          }
          st._intents = {};
        }
        if (st._actionEffects) delete st._actionEffects;
      }
    }

    // Link Intents
    for (const r of this.rooms.values()) {
      for (const st of r._activeStructs) {
        if (st.structureType === 'link' && st._intents?.transferEnergy) {
          const { targetId, amount } = st._intents.transferEnergy;
          const target = this._getObjectById(targetId);
          if (target && target.structureType === 'link' && st.cooldown <= 0) {
            const free = target.store.getFreeCapacity('energy');
            const avail = st.store.getUsedCapacity('energy');
            const transferAmount = Math.min(amount || avail, avail, free);
            if (transferAmount > 0) {
              st.store._take('energy', transferAmount);
              const loss = Math.ceil(transferAmount * 0.03);
              target.store._add('energy', transferAmount - loss);
              st.cooldown += Math.max(Math.abs(target.x - st.x), Math.abs(target.y - st.y));
            }
          }
          st._intents = {};
        }
      }
    }

    // Factory intents (official processor/intents/factories/produce.js). produce()
    // used to record the intent and nothing ever carried it out, so no factory
    // made anything. Needs the COMMODITIES table (fixture.constants or globals).
    const commodities = typeof COMMODITIES !== 'undefined' ? COMMODITIES : null;
    for (const r of this.rooms.values()) {
      for (const st of r._activeStructs) {
        if (st.structureType !== 'factory' || !st._intents || !st._intents.produce) continue;
        const { resourceType } = st._intents.produce;
        delete st._intents.produce;
        const recipe = commodities && commodities[resourceType];
        if (!recipe || st.cooldown > 0) continue;
        if (recipe.level && (st.level || 0) !== recipe.level) continue;
        let enough = true;
        for (const c in recipe.components) if ((st.store._data[c] || 0) < recipe.components[c]) enough = false;
        if (!enough) continue;
        let net = recipe.amount;
        for (const c in recipe.components) net -= recipe.components[c];
        if (net > 0 && st.store.getFreeCapacity() < net) continue;
        for (const c in recipe.components) st.store._take(c, recipe.components[c]);
        st.store._add(resourceType, recipe.amount);
        st.cooldownTime = this.gameTime + (recipe.cooldown || 0);
      }
    }

    // Lab Intents
    for (const r of this.rooms.values()) {
      for (const st of r._activeStructs) {
        if (st.structureType === 'lab') {
          if (st._intents?.runReaction) {
            const { lab1Id, lab2Id } = st._intents.runReaction;
            const lab1 = this._getObjectById(lab1Id);
            const lab2 = this._getObjectById(lab2Id);
            if (lab1 && lab2 && st.cooldown <= 0) {
              const m1 = lab1.mineralType;
              const m2 = lab2.mineralType;
              const product = REACTIONS[m1]?.[m2];
              const amount = labReactionAmount(st);
              if (product && lab1.mineralAmount >= amount && lab2.mineralAmount >= amount &&
                  (!st.mineralType || st.mineralType === product) && st.mineralAmount + amount <= st.mineralCapacity) {
                lab1.store._take(m1, amount);
                lab2.store._take(m2, amount);
                st.store._add(product, amount);
                st.cooldownTime = this.gameTime + (global.REACTION_TIME[product] || 5);
              }
            }
          } else if (st._intents?.reverseReaction) {
            const { lab1Id, lab2Id } = st._intents.reverseReaction;
            const lab1 = this._getObjectById(lab1Id);
            const lab2 = this._getObjectById(lab2Id);
            if (lab1 && lab2 && st.cooldown <= 0) {
              const compound = st.mineralType;
              const amount = labReactionAmount(st);
              if (compound && st.mineralAmount >= amount && lab1.mineralAmount + amount <= lab1.mineralCapacity &&
                  lab2.mineralAmount + amount <= lab2.mineralCapacity) {
                const variants = getReactionVariants(compound);
                const variant = variants.find(v =>
                  (!lab1.mineralType || lab1.mineralType === v[0]) &&
                  (!lab2.mineralType || lab2.mineralType === v[1])
                );
                if (variant) {
                  st.store._take(compound, amount);
                  lab1.store._add(variant[0], amount);
                  lab2.store._add(variant[1], amount);
                  st.cooldownTime = this.gameTime + (global.REACTION_TIME[compound] || 5);
                }
              }
            }
          } else if (st._intents?.boostCreep) {
            const { targetId, bodyPartsCount } = st._intents.boostCreep;
            const target = this._getObjectById(targetId);
            const mineralType = st.mineralType;
            if (target && target.type === 'creep' && !target.spawning && mineralType) {
              let nonBoosted = target.body.filter(p => !p.boost && BOOSTS[p.type]?.[mineralType]);
              if (nonBoosted.length > 0) {
                if (nonBoosted[0].type !== 'tough') {
                  nonBoosted.reverse();
                }
                if (bodyPartsCount) {
                  nonBoosted = nonBoosted.slice(0, bodyPartsCount);
                }
                while (st.store.getUsedCapacity(mineralType) >= 30 && st.store.getUsedCapacity('energy') >= 20 && nonBoosted.length > 0) {
                  nonBoosted[0].boost = mineralType;
                  st.store._take(mineralType, 30);
                  st.store._take('energy', 20);
                  nonBoosted.shift();
                }
                recalcCreepBody(target);
              }
            }
          } else if (st._intents?.unboostCreep) {
            const { targetId } = st._intents.unboostCreep;
            const target = this._getObjectById(targetId);
            if (target && target.type === 'creep') {
              target.body.forEach(p => { p.boost = null; });
              recalcCreepBody(target);
            }
          }
          st._intents = {};
        }
      }
    }

    // Terminal Intents
    for (const r of this.rooms.values()) {
      for (const st of r._activeStructs) {
        if (st.structureType === 'terminal' && st._intents?.send) {
          const { resourceType, amount, targetRoomName, description } = st._intents.send;
          if (st.cooldown <= 0 && !activeEffect(st, global.PWR_DISRUPT_TERMINAL ?? 15, this.gameTime) &&
              global.Game.map.hasTerminalConnection(st.pos.roomName, targetRoomName)) {
            const destRoom = this.getRoom(targetRoomName);
            const destTerminal = destRoom?.terminal;
            if (destTerminal) {
              const actualAmount = Math.min(amount, destTerminal.store.getFreeCapacity());
              if (actualAmount > 0 && st.store.getUsedCapacity(resourceType) >= amount) {
                const multiplier = terminalMultiplier(st, this.gameTime);
                const cost = Math.ceil(this._transferFee(st, destTerminal, actualAmount) * multiplier);
                const needed = resourceType === 'energy' ? actualAmount + cost : cost;
                if (st.store.getUsedCapacity('energy') >= needed) {
                  st.store._take(resourceType, actualAmount);
                  st.store.energy -= cost;
                  destTerminal.store._add(resourceType, actualAmount);
                  st.cooldownTime = this.gameTime + Math.round(10 * multiplier);
                  const tx = {
                    time: this.gameTime,
                    sender: { username: 'bot' },
                    recipient: { username: destTerminal.user || 'bot' },
                    resourceType,
                    amount: actualAmount,
                    from: st.pos.roomName,
                    to: targetRoomName,
                    description: description || undefined,
                  };
                  this.outgoingTransactions.push(tx);
                  this.incomingTransactions.push(tx);
                }
              }
            }
          }
          st._intents = {};
        }
      }
    }

    // Nuker intents commit once, after validating the same launch prerequisites again.
    for (const r of this.rooms.values()) for (const st of r._activeStructs) if (st.structureType === 'nuker') {
      const intent = st._intents.launchNuke;
      if (intent && st.isActive() && st.cooldown <= 0 && st.energy >= st.energyCapacity && st.ghodium >= st.ghodiumCapacity && !(r.novice > Date.now() || r.respawnArea > Date.now())) {
        const [sx, sy] = roomNameToXY(r.name), [tx, ty] = roomNameToXY(intent.roomName);
        if (Math.max(Math.abs(sx - tx), Math.abs(sy - ty)) <= (global.NUKE_RANGE || 10)) {
          st.store._take('energy', st.energyCapacity);
          st.store._take('G', st.ghodiumCapacity);
          st.cooldownTime = this.gameTime + (global.NUKER_COOLDOWN || 100000);
          const target = this.getOrCreateRoom(intent.roomName);
          const nuke = new Nuke({ id: `nuke_${r.name}_${st.id}_${this.gameTime}`, x: intent.x, y: intent.y, room: target.name,
            landTime: this.gameTime + (global.NUKE_LAND_TIME || 50000), launchRoomName: r.name, _tickOrder: this._objectTickSequence++ });
          nuke.room = target;
          target.nukes.push(nuke);
        }
      }
      st._intents = {};
    }

    // Power processing consumes power and 50 energy per power (boosted by PWR_OPERATE_POWER) and advances GPL.
    for (const r of this.rooms.values()) for (const st of r._activeStructs) {
      if (st.structureType !== 'powerSpawn') continue;
      if (st._intents?.processPower && st.my && r.controller?.my && r.controller.level >= 8) {
        const opPow = activeEffect(st, global.PWR_OPERATE_POWER ?? 16, this.gameTime);
        const bonus = opPow ? (global.POWER_INFO?.[global.PWR_OPERATE_POWER ?? 16]?.effect?.[opPow.level - 1] || 0) : 0;
        const maxAmount = 1 + bonus;
        const amount = Math.min(maxAmount, st.store.power || 0, Math.floor((st.store.energy || 0) / (global.POWER_SPAWN_ENERGY_RATIO || 50)));
        if (amount >= 1) {
          st.store._take('power', amount);
          st.store._take('energy', amount * (global.POWER_SPAWN_ENERGY_RATIO || 50));
          const gpl = this.environment.gpl || (this.environment.gpl = { level: 0, progress: 0, progressTotal: 1000 });
          gpl.progress = (gpl.progress || 0) + amount;
          while (gpl.progressTotal > 0 && gpl.progress >= gpl.progressTotal) {
            gpl.progress -= gpl.progressTotal;
            gpl.level = (gpl.level || 0) + 1;
            const mult = global.POWER_LEVEL_MULTIPLY || 1000;
            const pow = global.POWER_LEVEL_POW || 2;
            gpl.progressTotal = Math.pow(gpl.level + 1, pow) * mult - Math.pow(gpl.level, pow) * mult;
          }
        }
      }
      st._intents = {};
    }

    // Spawns tick: complete spawning when gameTime >= spawnTime - 1
    for (const r of this.rooms.values()) {
      for (const st of r._activeStructs) {
        if (st.structureType === 'spawn' && st.spawning) {
          if (activeEffect(st, global.PWR_DISRUPT_SPAWN ?? 9, this.gameTime)) {
            st.spawning.spawnTime++;
            continue;
          }
          if (this.gameTime >= st.spawning.spawnTime - 1) {
            const spawningCreep = this.creeps.find(c => c.name === st.spawning.name && c.spawning);
            if (spawningCreep) {
              let directions = [1, 2, 3, 4, 5, 6, 7, 8];
              if (st.spawning.directions && Array.isArray(st.spawning.directions) && st.spawning.directions.length > 0) {
                directions = st.spawning.directions;
              }
              let placed = false;
              for (const dir of directions) {
                const [dx, dy] = DELTA[dir];
                const nx = st.x + dx;
                const ny = st.y + dy;
                if (!this._isObstacleAt(nx, ny, st.user, r.name) && !this.creeps.some(c => c.pos.x === nx && c.pos.y === ny && c.pos.roomName === r.name && !c.spawning)) {
                  spawningCreep.pos.x = nx;
                  spawningCreep.pos.y = ny;
                  spawningCreep.x = nx;
                  spawningCreep.y = ny;
                  spawningCreep.spawning = false;
                  const life = spawningCreep.body.some(p => p.type === 'claim') ? 600 : 1500;
                  spawningCreep._ageTime = this.gameTime + life;
                  placed = true;
                  break;
                }
              }
              if (placed) {
                st.spawning = null;
              } else {
                st.spawning.spawnTime = this.gameTime + 1;
              }
            } else {
              st.spawning = null;
            }
          }
        }
      }
    }

    // Global Intents (Market Deal)
    if (this.globalIntents?.deal) {
      for (const deal of this.globalIntents.deal) {
        const order = this.marketOrders.find(o => o.id === deal.orderId);
        if (!order) continue;
        const targetRoom = this.getRoom(deal.targetRoomName);
        const targetTerminal = targetRoom?.terminal;
        if (!targetTerminal || targetTerminal.cooldown > 0) continue;
        if (activeEffect(targetTerminal, global.PWR_DISRUPT_TERMINAL ?? 15, this.gameTime)) continue;
        if (!global.Game.map.hasTerminalConnection(deal.targetRoomName, order.roomName)) continue;
        const orderRoom = this.getRoom(order.roomName);
        const orderTerminal = orderRoom?.structures.find(s => s.structureType === 'terminal');
        // Official global-intent resolution requires both counterpart terminals in the world.
        if (!orderTerminal) continue;

        const [x1, y1] = roomNameToXY(deal.targetRoomName);
        const [x2, y2] = roomNameToXY(order.roomName);
        const range = global.Game.map.getRoomLinearDistance(deal.targetRoomName, order.roomName, true);
        let dealAmount = Math.min(deal.amount, order.remainingAmount ?? order.amount ?? 0);
        const transferCost = Math.ceil(dealAmount * (1 - Math.exp(-range / 30)));
        if (targetTerminal.store.getUsedCapacity('energy') < transferCost) continue;

        if (order.type === 'buy') {
          dealAmount = Math.min(dealAmount, targetTerminal.store.getUsedCapacity(order.resourceType));
          if (order.resourceType === 'energy') {
            if (targetTerminal.store.getUsedCapacity('energy') < dealAmount + transferCost) {
              dealAmount = Math.max(0, targetTerminal.store.getUsedCapacity('energy') - transferCost);
            }
          }
          if (orderTerminal) {
            const orderFreeSpace = orderTerminal.store.getFreeCapacity();
            dealAmount = Math.min(dealAmount, orderFreeSpace);
          }
          if (dealAmount > 0) {
            targetTerminal.store._take(order.resourceType, dealAmount);
            targetTerminal.store._take('energy', transferCost);
            if (orderTerminal) {
              orderTerminal.store._add(order.resourceType, dealAmount);
            }
            targetTerminal.cooldownTime = this.gameTime + 10;
            order.amount = (order.amount || 0) - dealAmount;
            if (order.remainingAmount !== undefined) order.remainingAmount -= dealAmount;
            this.credits += dealAmount * order.price;
          }
        } else if (order.type === 'sell') {
          const freeSpace = targetTerminal.store.getFreeCapacity();
          dealAmount = Math.min(dealAmount, freeSpace);
          const maxAffordable = Math.floor(this.credits / order.price);
          dealAmount = Math.min(dealAmount, maxAffordable);
          if (orderTerminal) {
            dealAmount = Math.min(dealAmount, orderTerminal.store.getUsedCapacity(order.resourceType));
          }
          if (dealAmount > 0) {
            targetTerminal.store._take('energy', transferCost);
            targetTerminal.store._add(order.resourceType, dealAmount);
            if (orderTerminal) {
              orderTerminal.store._take(order.resourceType, dealAmount);
            }
            targetTerminal.cooldownTime = this.gameTime + 10;
            order.amount = (order.amount || 0) - dealAmount;
            if (order.remainingAmount !== undefined) order.remainingAmount -= dealAmount;
            this.credits -= dealAmount * order.price;
          }
        }
      }
      this.globalIntents.deal = [];
    }

    // Global market intents and public availability are committed at the tick boundary.
    for (const intent of this._marketIntents || []) {
      const order = this.marketOrders.find(o => o.id === intent.orderId && o.mine);
      if (intent.action === 'cancel' && order) this.marketOrders = this.marketOrders.filter(o => o !== order);
      if (intent.action === 'create') {
        const params = intent.params;
        const price = Math.round(params.price * 1000) / 1000;
        const fee = Math.ceil(price * 1000 * params.totalAmount * 0.05) / 1000;
        if (!this.getRoom(params.roomName)?.terminal || this.credits < fee) continue;
        this.credits -= fee;
        this.marketOrders.push({ ...params, price, id: `market_${this.gameTime}_${this.marketOrders.length}`, mine: true,
          active: false, amount: 0, remainingAmount: params.totalAmount, created: this.gameTime });
      }
      if (intent.action === 'price' && order) {
        const price = Math.round(intent.newPrice * 1000) / 1000;
        const fee = Math.ceil(Math.max(0, price - order.price) * 1000 * order.remainingAmount * 0.05) / 1000;
        if (this.credits >= fee) { this.credits -= fee; order.price = price; }
      }
      if (intent.action === 'extend' && order) {
        const fee = Math.ceil(order.price * 1000 * intent.addAmount * 0.05) / 1000;
        if (this.credits >= fee) { this.credits -= fee; order.remainingAmount += intent.addAmount; order.totalAmount = (order.totalAmount || 0) + intent.addAmount; }
      }
    }
    this._marketIntents = [];
    for (const order of this.marketOrders) if (order.mine) {
      const terminal = this.getRoom(order.roomName)?.terminal;
      if (order.type === 'sell') {
        order.amount = Math.min(terminal?.store[order.resourceType] || 0, order.remainingAmount ?? order.amount ?? 0);
        order.active = order.amount > 0;
      } else {
        order.amount = Math.min(Math.floor(this.credits / order.price), order.remainingAmount ?? order.amount ?? 0);
        if (terminal) order.amount = Math.min(order.amount, terminal.store.getFreeCapacity());
        order.active = !!terminal && order.amount > 0;
      }
    }

    // Dropped resource decay (processor.js:350 - runs before movement execution)
    for (const r of this.rooms.values()) {
      for (const d of r.dropped) {
        const decay = Math.ceil(d.amount / 1000);
        d.amount -= decay;
        d.energy = d.amount;
      }
      r.dropped = r.dropped.filter((d) => d.amount > 0);
    }

    // M. Movement (Exact Official Engine Rules from movement.js)
    const resultingMoves = new Map(); // creep -> { x, y, roomName }
    const pulledBy = new Map(), pulling = new Map();
    for (const puller of this.creeps) {
      const target = this._getObjectById(puller._intents.pull?.targetId);
      const move = target?._intents.move;
      if (!target || !move || puller.spawning || target.spawning || !puller.pos.isNearTo(target.pos)) continue;
      if (target.pos.x + move.dx !== puller.pos.x || target.pos.y + move.dy !== puller.pos.y) continue;
      let parent = puller, cycle = target === puller;
      while (pulledBy.has(parent) && !cycle) { parent = pulledBy.get(parent); cycle = parent === target; }
      if (!cycle) { pulledBy.set(target, puller); pulling.set(puller, target); }
    }
    // Match creeps/_add-fatigue: new fatigue goes to the head of a pull train;
    // MOVE recovery removes existing own fatigue first, then helps the head.
    for (const creep of this.creeps) creep._simFatigue = creep.fatigue;
    function addFatigue(creep, delta) {
      if (delta < 0 && creep._simFatigue > 0) {
        const resting = Math.min(creep._simFatigue, -delta);
        creep._simFatigue -= resting; delta += resting;
        creep.fatigue = Math.max(0, creep._simFatigue);
      }
      while (pulledBy.has(creep)) creep = pulledBy.get(creep);
      creep._simFatigue += delta;
      creep.fatigue = Math.max(0, creep._simFatigue);
    }

    for (const room of this.rooms.values()) {
      const roomCreeps = this.creeps.filter((c) => c.pos.roomName === room.name && !c.spawning && c.ticksToLive > 0);
      const matrix = {}; // 'x,y' -> array of creeps
      const affectedCnt = {}; // 'x,y' -> count

      for (const creep of roomCreeps) {
        creep._oldFatigue = creep.fatigue;
        const intent = creep._intents.move;
        if (!intent) continue;

        if (!pulledBy.has(creep) && (creep.fatigue > 0 || !creep.body.some((p) => p.type === 'move' && p.hits > 0))) continue;

        const newX = creep.pos.x + intent.dx;
        const newY = creep.pos.y + intent.dy;
        if (this._isObstacleAt(newX, newY, creep.user, room.name, true)) continue;

        const key = `${newX},${newY}`;
        if (!matrix[key]) matrix[key] = [];
        matrix[key].push(creep);
        affectedCnt[key] = (affectedCnt[key] || 0) + 1;
      }

      for (const pc of movingPowerCreeps) {
        if (pc.room !== room) continue;
        const { dx, dy } = pc._intents.move, key = `${pc.x + dx},${pc.y + dy}`;
        if (this._isObstacleAt(pc.x + dx, pc.y + dy, pc.user, room.name, true)) continue;
        (matrix[key] ||= []).push(pc);
        affectedCnt[key] = (affectedCnt[key] || 0) + 1;
      }

      const newMatrix = {}; // 'x,y' -> winning creep
      for (const key of Object.keys(matrix)) {
        const group = matrix[key];
        const [tx, ty] = key.split(',').map(Number);
        let winner = group[0];

        if (group.length > 1) {
          const rates = group.map((object) => {
            const body = object.body || [];
            const moves = body.filter((p) => p.type === 'move' && p.hits > 0).length;
            const bodyWeight = body.filter((p) => p.type !== 'move' && p.type !== 'carry').length;
            const resWeight = object.body ? calcResourcesWeight(object) : 0;
            const weight = Math.max(1, bodyWeight + resWeight);

            const fromKey = `${object.pos.x},${object.pos.y}`;
            let rate1 = affectedCnt[fromKey] || 0;
            if (matrix[fromKey] && matrix[fromKey].some((other) => other.pos.x === tx && other.pos.y === ty)) {
              rate1 = 100;
            }

            return {
              object,
              rate1,
              rate2: pulledBy.has(object) ? 1 : 0,
              rate3: pulling.has(object) ? 1 : 0,
              rate4: moves / weight,
            };
          });

          rates.sort((a, b) => b.rate1 - a.rate1 || b.rate2 - a.rate2 || b.rate3 - a.rate3 || b.rate4 - a.rate4);
          winner = rates[0].object;
        }

        newMatrix[key] = winner;
        resultingMoves.set(winner, { x: tx, y: ty, roomName: room.name });
      }

      // Blocked dependency chain elimination (removeFromMatrix)
      const occupants = new Map();
      for (const c of [...roomCreeps, ...room.powerCreeps]) {
        occupants.set(`${c.pos.x},${c.pos.y}`, c);
      }

      function removeFromMatrix(destKey) {
        const object = newMatrix[destKey];
        if (!object) return;
        delete newMatrix[destKey];
        resultingMoves.delete(object);

        const fromKey = `${object.pos.x},${object.pos.y}`;
        if (newMatrix[fromKey]) {
          removeFromMatrix(fromKey);
        }
      }

      for (const destKey of Object.keys(newMatrix)) {
        const winner = newMatrix[destKey];
        const occupant = occupants.get(destKey);
        if (occupant && occupant !== winner && !resultingMoves.has(occupant)) {
          removeFromMatrix(destKey);
        }
      }
    }

    // Execute successful moves & compute fatigue
    for (const [creep, dest] of resultingMoves.entries()) {
      if (creep._nukeBeforeTick || creep.body && creep._intents.suicide) continue;
      const room = this.getOrCreateRoom(dest.roomName);
      const wasAtEdge = (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49);
      const isAtEdge = (dest.x === 0 || dest.x === 49 || dest.y === 0 || dest.y === 49);

      creep.pos.x = dest.x;
      creep.pos.y = dest.y;
      creep.x = dest.x;
      creep.y = dest.y;

      // Enemy construction site stomp (movement.js:225)
      const enemySiteIdx = room.constructionSites.findIndex((cs) => cs.x === dest.x && cs.y === dest.y && cs.user !== creep.user);
      if (enemySiteIdx !== -1) {
        const enemySite = room.constructionSites[enemySiteIdx];
        room.constructionSites.splice(enemySiteIdx, 1);
        if (enemySite.progress > 1) {
          const dropAmount = Math.floor(enemySite.progress / 2);
          createDroppedResource(this, room, dest.x, dest.y, dropAmount, 'energy');
        }
      }

      if (!creep.body) {
        const road = room.structures.find((s) => s.structureType === 'road' && s.x === dest.x && s.y === dest.y);
        if (road) road._movementWear = (road._movementWear || 0) + (global.ROAD_WEAROUT_POWER_CREEP ?? 100);
      } else if (isAtEdge && !wasAtEdge) {
        creep.fatigue = creep._simFatigue = 0;
      } else {
        const tVal = room.terrain[dest.y * 50 + dest.x];
        let fatigueRate = 2; // Plain
        if ((tVal & 2) === 2) fatigueRate = 10; // Swamp

        const road = room.structures.find((s) => s.structureType === 'road' && s.x === dest.x && s.y === dest.y);
        if (road) {
          fatigueRate = 1;
          road._movementWear = (road._movementWear || 0) + creep.body.length;
        }

        const nonMoveNonCarry = creep.body.filter((p) => p.type !== 'move' && p.type !== 'carry').length;
        const resWeight = calcResourcesWeight(creep);
        const moveWeight = nonMoveNonCarry + resWeight;

        addFatigue(creep, moveWeight * fatigueRate);
      }
    }

    // N. Post-movement creep tick: heal/damage resolution, fatigue decay, TTL decay, death & tombstones
    for (const creep of this.creeps) {
      if (creep.spawning) continue;
      if (creep._nukeBeforeTick && !creep._intents.suicide) continue;

      // Official creeps/tick.js recovers fatigue before damage and healing change
      // the body, so a MOVE part healed from zero this tick does not help yet.
      const moves = calcBodyEffectiveness(creep.body, 'move', 'fatigue', 1);
      if (moves > 0) {
        addFatigue(creep, -2 * moves);
      }

      const oldHits = creep.hits;

      if (creep._damageToApply) {
        applyDamageToCreep(creep, creep._damageToApply);
        delete creep._damageToApply;
      }

      if (creep._healToApply) {
        creep.hits += creep._healToApply;
        delete creep._healToApply;
      }

      if (creep.hits > creep.hitsMax) {
        creep.hits = creep.hitsMax;
      }

      if (creep.hits > 0 && creep.hits !== oldHits) {
        recalcCreepBody(creep);

        if (creep.hits < oldHits) {
          const usedSpace = creep.store.getUsedCapacity();
          if (usedSpace > creep.storeCapacity) {
            const dropAmount = Math.min(creep.store.getUsedCapacity('energy'), usedSpace - creep.storeCapacity);
            if (dropAmount > 0) {
              creep.store._take('energy', dropAmount);
              const room = this.getOrCreateRoom(creep.pos.roomName);
              createDroppedResource(this, room, creep.pos.x, creep.pos.y, dropAmount, 'energy');
            }
          }
        }
      }

      const suicided = !!creep._intents.suicide;
      creep._intents = orderedIntents(creep);

      if (suicided) creep.hits = 0;
      if (creep.hits <= 0 || (!creep.spawning && creep.ticksToLive <= 1)) {
        const room = this.getOrCreateRoom(creep.pos.roomName);
        const decayTime = creep.tombstoneDecay || creep.body.length * 5;
        const tombStore = {};
        if (!(suicided && creep.user === '2') && !creep.userSummoned && !creep.strongholdId) {
          const lifeTime = creep.body.some(p => p.type === 'claim') ? 600 : 1500;
          const lifeRate = ((creep._recycled ? 1 : 0.2) * creep.ticksToLive) / lifeTime;
          const resources = { energy: 0 };
          creep.body.forEach((p) => {
            if (p.boost) {
              resources[p.boost] = (resources[p.boost] || 0) + 30 * lifeRate;
              resources.energy += 20 * lifeRate;
            }
            resources.energy += Math.min(125, (BODYPART_COST[p.type] || 50) * lifeRate);
          });
          const container = room.structures.find(s => s.structureType === 'container' && s.x === creep.x && s.y === creep.y && s.hits > 0);
          for (const [resource, amount] of [...Object.entries(resources).map(([k, v]) => [k, Math.floor(v)]), ...Object.entries(creep.store._data)]) {
            if (amount <= 0) continue;
            const stored = container ? Math.min(amount, container.store.getFreeCapacity(resource)) : 0;
            if (stored) container.store._add(resource, stored);
            if (amount > stored) tombStore[resource] = (tombStore[resource] || 0) + amount - stored;
          }
        }

        const tombstone = new Tombstone({
          id: `tombstone_${this.gameTime}_${creep.id}`,
          _createdTick: this.gameTime,
          type: 'tombstone',
          x: creep.pos.x,
          y: creep.pos.y,
          room: creep.pos.roomName,
          deathTime: this.gameTime,
          decayTime: this.gameTime + decayTime,
          creepId: creep.id,
          creepName: creep.name,
          user: creep.user,
          store: new FastStore(null, tombStore),
        });
        tombstone.room = room;
        room.tombstones.push(tombstone);
      }
    }
    this.creeps = this.creeps.filter((c) => c.hits > 0 && (c.spawning || c.ticksToLive > 1));

    // Official power-creeps/tick.js. Deaths wait until every room has been processed.
    for (const room of this.rooms.values()) for (const pc of room.powerCreeps) {
      pc.hits = Math.min(pc.hitsMax, pc.hits - (pc._damageToApply || 0) + (pc._healToApply || 0));
      delete pc._damageToApply;
      delete pc._healToApply;
    }

    // O. Road & rampart wearout progression & decay
    for (const room of this.rooms.values()) {
      const aliveStructures = [];
      // Impact and structure decay share the official room object's insertion order.
      const tickObjects = room.nukes.length ? [...room.structures, ...room.nukes].sort((a, b) => (a._tickOrder ?? Number.MAX_SAFE_INTEGER) - (b._tickOrder ?? Number.MAX_SAFE_INTEGER)) : room.structures;
      let activeStructures = new Set(room.structures);
      for (const st of tickObjects) {
        if (st.type === 'nuke') {
          if (room.nukes.includes(st)) {
            room.structures = room.structures.filter(s => activeStructures.has(s));
            this._tickNukes(room, st);
            activeStructures = new Set(room.structures);
          }
          continue;
        }
        if (!activeStructures.has(st)) continue;
        if (st.structureType === 'road') {
          if (!st.nextDecayTime || this.gameTime >= (st.nextDecayTime - 1)) {
            const tVal = room.terrain[st.y * 50 + st.x];
            const decayHits = (tVal & 1) === 1 ? 15000 : ((tVal & 2) === 2 ? 500 : 100);
            st.hits -= decayHits;
            st.nextDecayTime = this.gameTime + 1000;
          }
          if (st._movementWear) {
            st.nextDecayTime -= st._movementWear;
            delete st._movementWear;
          }
        } else if (st.structureType === 'container') {
          if (!st.nextDecayTime || this.gameTime >= (st.nextDecayTime - 1)) {
            st.hits = (st.hits || 0) - 5000;
            const decayTime = (room.controller && room.controller.level > 0) ? 500 : 100;
            st.nextDecayTime = this.gameTime + decayTime;
            if (st.hits <= 0) for (const [resource, amount] of Object.entries(st.store._data)) createDroppedResource(this, room, st.x, st.y, amount, resource);
          }
        } else if (st.structureType === 'rampart') {
          if (st._shieldEndTime && this.gameTime >= st._shieldEndTime - 1) {
            st.hits = 0;
          } else {
            if (room.controller && st.user !== '2') {
              st.hitsMax = st.user === room.controller.user ? (RAMPART_HITS_MAX[room.controller.level] || 0) : 0;
            }
            if (!st.nextDecayTime || this.gameTime >= (st.nextDecayTime - 1)) {
              st.hits = (st.hits || 0) - 300;
              st.nextDecayTime = this.gameTime + 100;
            }
          }
        } else if (st.structureType === 'observer' && st._intents?.observeRoom) {
          const target = this.rooms.get(st._intents.observeRoom.roomName);
          if (target && st.my) target._observedTick = this.gameTime + 1;
          delete st._intents.observeRoom;
        } else if (st.structureType === 'link') {
          if (st.cooldown > 0) {
            st.cooldown--;
          }
        } else if (st.structureType === 'terminalNode') {
          const repair = global.TERMINAL_NODE_REPAIR_PER_TICK || 400;
          if (st.hits < st.hitsMax) {
            st.hits = Math.min(st.hitsMax, st.hits + repair);
          }
          if (!st._active && st.hits >= st.hitsMax) {
            st._active = true;
          }
        } else if (st.structureType === 'keeperLair') {
          if (st.ticksToSpawn > 0) st.ticksToSpawn--;
        } else if (st.structureType === 'storage' && st.store) {
          const opStorage = activeEffect(st, global.PWR_OPERATE_STORAGE ?? 4, this.gameTime);
          const bonus = opStorage ? (global.POWER_INFO?.[global.PWR_OPERATE_STORAGE ?? 4]?.effect?.[opStorage.level - 1] || 0) : 0;
          st.store._capacity = (global.STORAGE_CAPACITY || 1000000) + bonus;
        }
        if (structureRemains(st)) {
          aliveStructures.push(st);
        } else activeStructures.delete(st);
      }
      room.structures = aliveStructures.filter(s => activeStructures.has(s) && structureRemains(s));
      // Regrow a destroyed terminalNode once neither a node nor its ruin exists in the room.
      if (room._hasTerminalNodeFeature &&
          !room.structures.some(s => s.structureType === 'terminalNode') &&
          !room.ruins.some(ruin => (ruin.structure?.structureType || ruin.structure?.type) === 'terminalNode')) {
        const repair = global.TERMINAL_NODE_REPAIR_PER_TICK || 400;
        const hitsMax = global.TERMINAL_NODE_HITS || 2000000;
        let rx = 1, ry = 1;
        outer: for (let y = 1; y < 49; y++) {
          for (let x = 1; x < 49; x++) {
            if ((room.terrain[y * 50 + x] & 1) === 1) {
              rx = x; ry = y; break outer;
            }
          }
        }
        const node = new StructureTerminalNode({
          id: `terminalNode_${room.name}_${this.gameTime}`,
          x: rx, y: ry, room: room.name, hits: repair, hitsMax, active: false,
        });
        node.room = room;
        room.structures.push(node);
      }
    }

    // P. Tombstones decay
    for (const room of this.rooms.values()) {
      const aliveTombstones = [];
      for (const t of room.tombstones) {
        if (this.gameTime >= t.decayTime - 1) {
          for (const res of Object.keys(t.store._data)) {
            const amount = t.store._data[res];
            if (amount > 0) {
              createDroppedResource(this, room, t.x, t.y, amount, res);
            }
          }
        } else {
          aliveTombstones.push(t);
        }
      }
      room.tombstones = aliveTombstones;
      const aliveRuins = [];
      for (const ruin of room.ruins) {
        if (this.gameTime >= ruin.decayTime - 1) {
          for (const [resource, amount] of Object.entries(ruin.store._data)) createDroppedResource(this, room, ruin.x, ruin.y, amount, resource);
        } else aliveRuins.push(ruin);
      }
      room.ruins = aliveRuins;
    }

    // Q. Controller downgrade timer restore
    for (const room of this.rooms.values()) {
      if (room.controller && room.controller._didUpgradeThisTick) {
        room.controller.downgradeTime = Math.min(
          room.controller.downgradeTime + CONTROLLER_DOWNGRADE_RESTORE + 1,
          this.gameTime + (CONTROLLER_DOWNGRADE[room.controller.level] || 20000) + 1
        );
        delete room.controller._didUpgradeThisTick;
      }
      delete room.controller?._upgraded;
    }

    // The processor totals energy before recalculating the next tick's off flags.
    // Cache the allocation until structure membership or the controller changes.
    for (const room of this.rooms.values()) {
      const level = room.controller?.level || 0;
      let total = 0, count = 0, added = false;
      for (const st of room.structures) {
        if (st.structureType !== 'spawn' && st.structureType !== 'extension') continue;
        count++;
        if (st.off === undefined) added = true;
        if (!st.off) total += st.store.getUsedCapacity('energy');
      }
      if (!count) continue;
      const refresh = added || room._energyCount !== count || room._energyLevel !== level || room._energyOwner !== room.controller?.user;
      if (refresh || total < 300) {
        for (const st of room.structures) {
          if (st.structureType !== 'spawn' && st.structureType !== 'extension') continue;
          if (refresh) st.off = !st.isActive();
          if (st.structureType === 'spawn' && !st.off && !st.tutorial && total < 300 && st.store.energy < 300) {
            st.store._add('energy', 1);
          }
        }
        room._energyCount = count;
        room._energyLevel = level;
        room._energyOwner = room.controller?.user;
      }
    }

    // Dormant remote rooms start processing when a creep arrives, on the next tick.
    for (const room of this.rooms.values()) {
      if (room.sources.length && (room._sourcesActive || global.Game.rooms[room.name] ||
          room.controller?.reservation || this.creeps.some(c => c.pos.roomName === room.name))) {
        room._sourcesActive = true;
        for (const s of room.sources) {
          // Regeneration precedes capacity adjustment. A full source keeps its timer.
          if (s.energy < s.energyCapacity) {
            if (!s.nextRegenerationTime) s.nextRegenerationTime = this.gameTime + 300;
            if (activeEffect(s, global.PWR_DISRUPT_SOURCE ?? 11, this.gameTime)) s.nextRegenerationTime++;
            if (this.gameTime >= s.nextRegenerationTime - 1) {
              s.energy = s.energyCapacity;
              s.nextRegenerationTime = null;
            }
            const regen = activeEffect(s, global.PWR_REGEN_SOURCE ?? 13, this.gameTime);
            const info = regen && global.POWER_INFO?.[regen.power];
            if (regen && (regen.endTime - this.gameTime - 1) % (info?.period ?? 15) === 0) {
              const bonus = info?.effect[regen.level - 1] ?? 50 * regen.level;
              s.energy = Math.min(s.energyCapacity, s.energy + bonus);
            }
          }
          if (!room.controller) s.energyCapacity = global.SOURCE_ENERGY_KEEPER_CAPACITY || 4000;
          else if (room.controller.user || room.controller.reservation) s.energyCapacity = 3000;
          else if (s.energyCapacity !== 1500) {
            s.energyCapacity = 1500;
            s.energy = Math.min(s.energy, 1500);
          }
        }
      }

      if (room.deposits.length) room.deposits = room.deposits.filter(d => !d.decayTime || this.gameTime <= d.decayTime);

      // Mineral regeneration (minerals/tick.js) + PWR_REGEN_MINERAL
      for (const m of room.minerals) {
        if (m.mineralAmount > 0) {
          const regen = activeEffect(m, global.PWR_REGEN_MINERAL ?? 14, this.gameTime);
          const info = regen && global.POWER_INFO?.[regen.power];
          if (regen && (regen.endTime - this.gameTime - 1) % (info?.period ?? 10) === 0) {
            const bonus = info?.effect?.[regen.level - 1] ?? 2 * regen.level;
            m.mineralAmount += bonus;
          }
        } else {
          if (!m.nextRegenerationTime) {
            m.nextRegenerationTime = this.gameTime + 50000;
          }
          if (this.gameTime >= m.nextRegenerationTime - 1) {
            const density = typeof MINERAL_DENSITY !== 'undefined' ? MINERAL_DENSITY : { 1: 15000, 2: 35000, 3: 70000, 4: 100000 };
            m.mineralAmount = density[m.density] || 70000;
            m.nextRegenerationTime = null;
          }
        }
      }

      // Extractor cooldown decrement (extractors/tick.js)
      for (const st of room.structures) {
        if (st.structureType === 'extractor') {
          if (st.cooldown > 0) {
            st.cooldown--;
          }
          if (st._cooldown) {
            st.cooldown = st._cooldown;
            delete st._cooldown;
          }
        }
      }
    }

    this._resolvePowerSpawns();

    // A power creep that dies on a room edge leaves its tombstone there, before crossing.
    const powerCreeps = [...this.rooms.values()].flatMap((room) => room.powerCreeps).filter((pc) => {
      const dying = pc._intents.suicide || pc.hits <= 0 || this.gameTime >= pc.ageTime - 1;
      if (dying) this._killPowerCreep(pc);
      return !dying;
    });

    // Intra-shard portal teleportation & Inter-room border transition (creeps/tick.js:52-78)
    for (const creep of [...this.creeps, ...powerCreeps]) {
      if (creep.spawning || creep.ticksToLive <= 0 || creep.user === '2' || creep.user === '3') continue;
      const curRoom = this.getRoom(creep.pos.roomName);
      if (curRoom?._hasPortals) {
        const portal = curRoom.structures.find(s => s.structureType === 'portal' && s.x === creep.pos.x && s.y === creep.pos.y);
        if (portal && portal.destination && !portal.destination.shard) {
          const destRoom = this.getRoom(portal.destination.roomName || portal.destination.room);
          if (destRoom) {
            const dx = portal.destination.x, dy = portal.destination.y;
            creep.pos.x = dx; creep.pos.y = dy; creep.pos.roomName = destRoom.name;
            creep.x = dx; creep.y = dy;
            if (creep.type === 'powerCreep') {
              creep.room.powerCreeps.splice(creep.room.powerCreeps.indexOf(creep), 1);
              destRoom.powerCreeps.push(creep);
            }
            creep.room = destRoom;
            continue;
          }
        }
      }
      if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
        const [rx, ry] = roomNameToXY(creep.pos.roomName);
        let nrx = rx, nry = ry;
        let nx = creep.pos.x, ny = creep.pos.y;
        if (creep.pos.x === 0) { nrx--; nx = 49; }
        else if (creep.pos.y === 0) { nry--; ny = 49; }
        else if (creep.pos.x === 49) { nrx++; nx = 0; }
        else if (creep.pos.y === 49) { nry++; ny = 0; }

        const nextRoomName = getRoomNameFromXY(nrx, nry);
        const targetRoom = this.getRoom(nextRoomName);
        if (targetRoom) {
          const tVal = targetRoom.terrain[ny * 50 + nx];
          if ((tVal & 1) === 0) { // passable border
            this._recordEvent(curRoom, global.EVENT_EXIT || 10, creep.id, { room: nextRoomName, x: nx, y: ny });
            creep.pos.x = nx;
            creep.pos.y = ny;
            creep.pos.roomName = nextRoomName;
            creep.x = nx;
            creep.y = ny;
            if (creep.type === 'powerCreep') {
              creep.room.powerCreeps.splice(creep.room.powerCreeps.indexOf(creep), 1);
              targetRoom.powerCreeps.push(creep);
            }
            creep.room = targetRoom;
          }
        }
      }
    }

    // Resolve Flag intents (create, remove, setColor, setPosition)
    if (this._flagIntents?.length) {
      for (const fi of this._flagIntents) {
        if (fi.action === 'create') {
          (fi.room.flags ||= []).push(fi.flag);
        } else if (fi.action === 'remove') {
          const room = fi.flag.room || this.getRoom(fi.flag.pos?.roomName);
          if (room && room.flags) room.flags = room.flags.filter(f => f !== fi.flag);
        } else if (fi.action === 'setColor') {
          fi.flag.color = fi.color;
          fi.flag.secondaryColor = fi.secondaryColor;
        } else if (fi.action === 'setPosition') {
          const oldRoom = fi.flag.room || this.getRoom(fi.flag.pos?.roomName);
          const newRoom = this.getOrCreateRoom(fi.roomName);
          if (oldRoom && oldRoom !== newRoom && oldRoom.flags) {
            oldRoom.flags = oldRoom.flags.filter(f => f !== fi.flag);
          }
          fi.flag.x = fi.x;
          fi.flag.y = fi.y;
          fi.flag.pos = new RoomPosition(fi.x, fi.y, fi.roomName);
          fi.flag.room = newRoom;
          if (newRoom && !(newRoom.flags || []).includes(fi.flag)) {
            (newRoom.flags ||= []).push(fi.flag);
          }
        }
      }
      this._flagIntents.length = 0;
    }

    for (const room of this.rooms.values()) {
      if (room._nextEventLog?.length) {
        room._eventLog = room._nextEventLog;
        room._nextEventLog = null;
      } else if (room._eventLog?.length) {
        room._eventLog = [];
      }
    }
    RawMemory._commitTick();

    for (const pc of powerCreeps) if (pc.ageTime) pc.ticksToLive = pc.ageTime - this.gameTime - 1;
    for (const pc of this._powerAccounts) {
      pc._intents = orderedIntents(pc);
      for (const power of Object.values(pc.powers)) power.cooldown = Math.max(0, (power.cooldownTime || 0) - this.gameTime - 1);
    }
    this.gameTime++;
    for (const effects of this._timedEffects) {
      for (let i = effects.length - 1; i >= 0; --i) {
        if (--effects[i].ticksRemaining <= 0) effects.splice(i, 1);
      }
    }
  }

  getSnapshot() {
    const objects = [];
    for (const r of this.rooms.values()) {
      if (r.controller) {
        objects.push({
          id: r.controller.id,
          type: 'controller',
          x: r.controller.x,
          y: r.controller.y,
          room: r.name,
          level: r.controller.level,
          progress: r.controller.progress,
          ...(r.controller.downgradeTime ? { downgradeTime: r.controller.downgradeTime } : {}),
          ...(r.controller.user ? { user: r.controller.user } : {}),
          ...(r.controller.reservation ? { reservation: r.controller.reservation } : {}),
          ...(r.controller._safeMode ? { safeMode: r.controller._safeMode } : {}),
          ...(r.controller._safeModeCooldown ? { safeModeCooldown: r.controller._safeModeCooldown } : {}),
          ...(r.controller._upgradeBlocked ? { upgradeBlocked: r.controller._upgradeBlocked } : {}),
          ...(r.controller._sign ? { sign: r.controller._sign } : {}),
        });
      }
      for (const d of r.deposits) objects.push({ id: d.id, type: 'deposit', room: r.name, x: d.x, y: d.y,
        depositType: d.depositType, cooldown: d.cooldown, cooldownTime: d.cooldownTime, decayTime: d.decayTime, harvested: d.harvested });
      for (const pc of r.powerCreeps) objects.push({ id: pc.id, type: 'powerCreep', room: r.name, x: pc.x, y: pc.y,
        name: pc.name, ...(pc._powerAccount ? { powers: pc.powers, ageTime: pc.ageTime } : {}), user: pc.user, hits: pc.hits, hitsMax: pc.hitsMax, level: pc.level, ticksToLive: pc.ticksToLive, store: { ...pc.store._data } });
      for (const nuke of r.nukes) objects.push({ id: nuke.id, type: 'nuke', x: nuke.x, y: nuke.y, room: r.name,
        landTime: nuke.landTime, launchRoomName: nuke.launchRoomName });
      for (const s of r.sources) {
        objects.push({
          id: s.id,
          type: 'source',
          x: s.x,
          y: s.y,
          room: r.name,
          energy: s.energy,
          energyCapacity: s.energyCapacity,
          ...(s.nextRegenerationTime ? { nextRegenerationTime: s.nextRegenerationTime } : {}),
        });
      }
      for (const m of r.minerals) {
        objects.push({
          id: m.id,
          type: 'mineral',
          x: m.x,
          y: m.y,
          room: r.name,
          mineralType: m.mineralType,
          mineralAmount: m.mineralAmount,
          density: m.density,
          ...(m.nextRegenerationTime ? { nextRegenerationTime: m.nextRegenerationTime } : {}),
        });
      }
      for (const cs of r.constructionSites) {
        objects.push({
          id: cs.id,
          type: 'constructionSite',
          structureType: cs.structureType,
          x: cs.x,
          y: cs.y,
          room: r.name,
          progress: cs.progress,
          progressTotal: cs.progressTotal,
          user: cs.user,
        });
      }
      for (const t of r.tombstones) {
        const storeObj = {};
        for (const k of Object.keys(t.store._data)) {
          storeObj[k] = t.store._data[k];
        }
        objects.push({
          id: t.id,
          type: 'tombstone',
          x: t.x,
          y: t.y,
          room: r.name,
          user: t.user,
          deathTime: t.deathTime,
          decayTime: t.decayTime,
          creepName: t.creepName,
          store: storeObj,
        });
      }
      for (const ruin of r.ruins) objects.push({ id: ruin.id, type: 'ruin', room: r.name, x: ruin.x, y: ruin.y,
        ...(ruin.user ? { user: ruin.user } : {}), destroyTime: ruin.destroyTime, decayTime: ruin.decayTime,
        structure: ruin.structure, store: { ...ruin.store._data } });
      const NO_STORE = new Set(['road', 'rampart', 'constructedWall', 'wall', 'extractor', 'portal', 'observer']);
      for (const st of r.structures) {
        if (st.structureType === 'controller') continue; // Already emitted above with controller fields.
        let storeObj;
        if (st.store && !NO_STORE.has(st.structureType)) {
          storeObj = {};
          const storeData = st.store._data || st.store;
          for (const k of Object.keys(storeData)) {
            storeObj[k] = storeData[k];
          }
        }
        objects.push({
          id: st.id,
          name: st.name,
          type: st.structureType,
          structureType: st.structureType,
          x: st.x,
          y: st.y,
          room: r.name,
          hits: st.hits,
          hitsMax: st.hitsMax,
          ...(st.user !== undefined ? { user: st.user } : {}),
          ...(storeObj !== undefined ? { store: storeObj } : {}),
          ...(st.structureType === 'link' && st.cooldown !== undefined ? { cooldown: st.cooldown } : {}),
          ...(st.structureType === 'factory' && st.level !== undefined ? { level: st.level } : {}),
          ...(st.structureType === 'powerBank' ? { decayTime: st.decayTime } : {}),
          ...(st._capturedMineralAmount !== undefined ? { mineralAmount: st._capturedMineralAmount } : {}),
          ...(st.structureType === 'extractor' ? { cooldown: st.cooldown || 0 } : {}),
          ...(st.cooldownTime !== undefined ? { cooldownTime: st.cooldownTime } : {}),
          ...(st.mineralType !== undefined ? { mineralType: st.mineralType } : {}),
          ...(st.spawning ? { spawning: st.spawning } : {}),
          ...(st.structureType === 'rampart' ? { isPublic: st.isPublic, nextDecayTime: st.nextDecayTime } : {}),
          ...(['road', 'container'].includes(st.structureType) ? { nextDecayTime: st.nextDecayTime } : {}),
        });
      }
      for (const d of r.dropped) {
        objects.push({
          id: d.id,
          type: 'energy',
          resourceType: d.resourceType,
          amount: d.amount,
          energy: d.amount,
          [d.resourceType]: d.amount,
          x: d.x,
          y: d.y,
          room: r.name,
        });
      }
    }

    for (const c of this.creeps) {
      const storeObj = {};
      for (const k of Object.keys(c.store._data)) {
        storeObj[k] = c.store._data[k];
      }
      objects.push({
        id: c.id,
        name: c.name,
        type: 'creep',
        x: c.pos.x,
        y: c.pos.y,
        room: c.pos.roomName,
        hits: c.hits,
        hitsMax: c.hitsMax,
        fatigue: c.fatigue,
        user: c.user,
        body: c.body,
        store: storeObj,
        spawning: c.spawning || false,
        ...(c.spawning ? {} : (c.ticksToLive !== undefined ? { ticksToLive: c.ticksToLive } : {})),
      });
    }

    return {
      tick: this.gameTime,
      objects,
      console: this.consoleBuffer.splice(0, this.consoleBuffer.length),
    };
  }
}

module.exports = {
  FastEngine,
  EngineClock,
  parseClockSpec,
  INTENT_CPU,
  OP_COSTS,
  DEFAULT_OP_SCALE,
  CLOCK_DEFAULTS,
  FastStore,
  RoomPosition,
  CostMatrix,
  PathFinder,
  calcResourcesWeight,
  roomNameToXY,
  getRoomNameFromXY,
};
