// test/fixtures/screeps-globals.js
// Purpose: One authoritative copy of the Screeps engine constants the harnesses stub.
// API: require("./fixtures/screeps-globals").install([names]) -- defines those globals.
'use strict';

// Values here are the real engine constants. Harnesses used to declare these
// inline, which let them drift: FIND_MY_SPAWNS was spelled 1, 3, 105, 112 and
// 'mySpawns' in five different harnesses, and LOOK_STRUCTURES was 'structures'
// in three and 'structure' (the real value) in two. Mocks keyed on a wrong
// token still match themselves, so the tests stayed green while diverging from
// the engine they claim to model. Fix a value here, not in a harness.
const CONSTANTS = {
  OK: 0,
  ERR_NOT_OWNER: -1,
  ERR_NO_PATH: -2,
  ERR_NAME_EXISTS: -3,
  ERR_BUSY: -4,
  ERR_NOT_FOUND: -5,
  ERR_NOT_ENOUGH_ENERGY: -6,
  ERR_NOT_ENOUGH_RESOURCES: -6,
  ERR_NOT_ENOUGH_EXTENSIONS: -6,
  ERR_INVALID_TARGET: -7,
  ERR_FULL: -8,
  ERR_NOT_IN_RANGE: -9,
  ERR_INVALID_ARGS: -10,
  ERR_TIRED: -11,
  ERR_NO_BODYPART: -12,
  ERR_RCL_NOT_ENOUGH: -14,
  ERR_GCL_NOT_ENOUGH: -15,

  FIND_EXIT_TOP: 1,
  FIND_EXIT_RIGHT: 3,
  FIND_EXIT_BOTTOM: 5,
  FIND_EXIT_LEFT: 7,
  FIND_EXIT: 10,
  FIND_CREEPS: 101,
  FIND_MY_CREEPS: 102,
  FIND_HOSTILE_CREEPS: 103,
  FIND_SOURCES_ACTIVE: 104,
  FIND_SOURCES: 105,
  FIND_DROPPED_RESOURCES: 106,
  FIND_STRUCTURES: 107,
  FIND_MY_STRUCTURES: 108,
  FIND_HOSTILE_STRUCTURES: 109,
  FIND_FLAGS: 110,
  FIND_CONSTRUCTION_SITES: 111,
  FIND_MY_SPAWNS: 112,
  FIND_HOSTILE_SPAWNS: 113,
  FIND_MY_CONSTRUCTION_SITES: 114,
  FIND_HOSTILE_CONSTRUCTION_SITES: 115,
  FIND_MINERALS: 116,
  FIND_NUKES: 117,
  LOOK_NUKES: 'nuke',
  NUKE_LAND_TIME: 50000,
  NUKER_COOLDOWN: 100000,
  NUKE_RANGE: 10,
  NUKE_DAMAGE: { 0: 10000000, 2: 5000000 },
  CONTROLLER_NUKE_BLOCKED_UPGRADE: 200,
  FIND_TOMBSTONES: 118,
  FIND_POWER_CREEPS: 119,
  FIND_MY_POWER_CREEPS: 120,
  FIND_HOSTILE_POWER_CREEPS: 121,
  FIND_DEPOSITS: 122,
  FIND_RUINS: 123,

  TOP: 1,
  TOP_RIGHT: 2,
  RIGHT: 3,
  BOTTOM_RIGHT: 4,
  BOTTOM: 5,
  BOTTOM_LEFT: 6,
  LEFT: 7,
  TOP_LEFT: 8,

  LOOK_CREEPS: 'creep',
  LOOK_ENERGY: 'energy',
  LOOK_RESOURCES: 'resource',
  LOOK_SOURCES: 'source',
  LOOK_MINERALS: 'mineral',
  LOOK_DEPOSITS: 'deposit',
  LOOK_STRUCTURES: 'structure',
  LOOK_FLAGS: 'flag',
  LOOK_CONSTRUCTION_SITES: 'constructionSite',
  LOOK_NUKES: 'nuke',
  LOOK_TERRAIN: 'terrain',
  LOOK_TOMBSTONES: 'tombstone',
  LOOK_POWER_CREEPS: 'powerCreep',
  LOOK_RUINS: 'ruin',

  MOVE: 'move',
  WORK: 'work',
  CARRY: 'carry',
  ATTACK: 'attack',
  RANGED_ATTACK: 'ranged_attack',
  TOUGH: 'tough',
  HEAL: 'heal',
  CLAIM: 'claim',
  BODYPART_COST: {
    move: 50,
    work: 100,
    attack: 80,
    carry: 50,
    heal: 250,
    ranged_attack: 150,
    tough: 10,
    claim: 600,
  },

  STRUCTURE_SPAWN: 'spawn',
  STRUCTURE_EXTENSION: 'extension',
  STRUCTURE_ROAD: 'road',
  STRUCTURE_WALL: 'constructedWall',
  STRUCTURE_RAMPART: 'rampart',
  STRUCTURE_KEEPER_LAIR: 'keeperLair',
  STRUCTURE_PORTAL: 'portal',
  STRUCTURE_CONTROLLER: 'controller',
  STRUCTURE_LINK: 'link',
  STRUCTURE_STORAGE: 'storage',
  STRUCTURE_TOWER: 'tower',
  STRUCTURE_OBSERVER: 'observer',
  STRUCTURE_POWER_BANK: 'powerBank',
  STRUCTURE_POWER_SPAWN: 'powerSpawn',
  STRUCTURE_EXTRACTOR: 'extractor',
  STRUCTURE_LAB: 'lab',
  STRUCTURE_TERMINAL: 'terminal',
  STRUCTURE_CONTAINER: 'container',
  STRUCTURE_NUKER: 'nuker',
  STRUCTURE_FACTORY: 'factory',
  STRUCTURE_INVADER_CORE: 'invaderCore',

  RESOURCE_ENERGY: 'energy',
  RESOURCE_POWER: 'power',
  RESOURCE_OPS: 'ops',
  RESOURCE_HYDROGEN: 'H',
  RESOURCE_OXYGEN: 'O',
  RESOURCE_UTRIUM: 'U',
  RESOURCE_LEMERGIUM: 'L',
  RESOURCE_KEANIUM: 'K',
  RESOURCE_ZYNTHIUM: 'Z',
  RESOURCE_CATALYST: 'X',
  RESOURCE_GHODIUM: 'G',
  RESOURCE_HYDROXIDE: 'OH',
  RESOURCE_ZYNTHIUM_KEANITE: 'ZK',
  RESOURCE_UTRIUM_LEMERGITE: 'UL',
  RESOURCE_UTRIUM_HYDRIDE: 'UH',
  RESOURCE_UTRIUM_OXIDE: 'UO',
  RESOURCE_KEANIUM_HYDRIDE: 'KH',
  RESOURCE_KEANIUM_OXIDE: 'KO',
  RESOURCE_LEMERGIUM_HYDRIDE: 'LH',
  RESOURCE_LEMERGIUM_OXIDE: 'LO',
  RESOURCE_ZYNTHIUM_HYDRIDE: 'ZH',
  RESOURCE_ZYNTHIUM_OXIDE: 'ZO',
  RESOURCE_GHODIUM_HYDRIDE: 'GH',
  RESOURCE_GHODIUM_OXIDE: 'GO',
  RESOURCE_UTRIUM_ACID: 'UH2O',
  RESOURCE_UTRIUM_ALKALIDE: 'UHO2',
  RESOURCE_KEANIUM_ACID: 'KH2O',
  RESOURCE_KEANIUM_ALKALIDE: 'KHO2',
  RESOURCE_LEMERGIUM_ACID: 'LH2O',
  RESOURCE_LEMERGIUM_ALKALIDE: 'LHO2',
  RESOURCE_ZYNTHIUM_ACID: 'ZH2O',
  RESOURCE_ZYNTHIUM_ALKALIDE: 'ZHO2',
  RESOURCE_GHODIUM_ACID: 'GH2O',
  RESOURCE_GHODIUM_ALKALIDE: 'GHO2',
  RESOURCE_CATALYZED_UTRIUM_ACID: 'XUH2O',
  RESOURCE_CATALYZED_UTRIUM_ALKALIDE: 'XUHO2',
  RESOURCE_CATALYZED_KEANIUM_ACID: 'XKH2O',
  RESOURCE_CATALYZED_KEANIUM_ALKALIDE: 'XKHO2',
  RESOURCE_CATALYZED_LEMERGIUM_ACID: 'XLH2O',
  RESOURCE_CATALYZED_LEMERGIUM_ALKALIDE: 'XLHO2',
  RESOURCE_CATALYZED_ZYNTHIUM_ACID: 'XZH2O',
  RESOURCE_CATALYZED_ZYNTHIUM_ALKALIDE: 'XZHO2',
  RESOURCE_CATALYZED_GHODIUM_ACID: 'XGH2O',
  RESOURCE_CATALYZED_GHODIUM_ALKALIDE: 'XGHO2',

  RESOURCE_SILICON: 'silicon',
  RESOURCE_METAL: 'metal',
  RESOURCE_BIOMASS: 'biomass',
  RESOURCE_MIST: 'mist',

  RESOURCE_UTRIUM_BAR: 'utrium_bar',
  RESOURCE_LEMERGIUM_BAR: 'lemergium_bar',
  RESOURCE_ZYNTHIUM_BAR: 'zynthium_bar',
  RESOURCE_KEANIUM_BAR: 'keanium_bar',
  RESOURCE_GHODIUM_MELT: 'ghodium_melt',
  RESOURCE_OXIDANT: 'oxidant',
  RESOURCE_REDUCTANT: 'reductant',
  RESOURCE_PURIFIER: 'purifier',
  RESOURCE_BATTERY: 'battery',
  RESOURCE_COMPOSITE: 'composite',
  RESOURCE_CRYSTAL: 'crystal',
  RESOURCE_LIQUID: 'liquid',
  RESOURCE_WIRE: 'wire',
  RESOURCE_SWITCH: 'switch',
  RESOURCE_TRANSISTOR: 'transistor',
  RESOURCE_MICROCHIP: 'microchip',
  RESOURCE_CIRCUIT: 'circuit',
  RESOURCE_DEVICE: 'device',
  RESOURCE_CELL: 'cell',
  RESOURCE_PHLEGM: 'phlegm',
  RESOURCE_TISSUE: 'tissue',
  RESOURCE_MUSCLE: 'muscle',
  RESOURCE_ORGANOID: 'organoid',
  RESOURCE_ORGANISM: 'organism',
  RESOURCE_ALLOY: 'alloy',
  RESOURCE_TUBE: 'tube',
  RESOURCE_FIXTURES: 'fixtures',
  RESOURCE_FRAME: 'frame',
  RESOURCE_HYDRAULICS: 'hydraulics',
  RESOURCE_MACHINE: 'machine',
  RESOURCE_CONDENSATE: 'condensate',
  RESOURCE_CONCENTRATE: 'concentrate',
  RESOURCE_EXTRACT: 'extract',
  RESOURCE_SPIRIT: 'spirit',
  RESOURCE_EMANATION: 'emanation',
  RESOURCE_ESSENCE: 'essence',

  ORDER_SELL: 'sell',
  ORDER_BUY: 'buy',

  SUBSCRIPTION_TOKEN: 'token',
  PIXEL: 'pixel',
  ACCESS_KEY: 'accessKey',
  CPU_UNLOCK: 'cpuUnlock',

  TERRAIN_MASK_WALL: 1,
  TERRAIN_MASK_SWAMP: 2,
  TERRAIN_MASK_LAVA: 4,

  COLOR_RED: 1,

  OBSTACLE_OBJECT_TYPES: [
    'spawn',
    'creep',
    'powerCreep',
    'source',
    'mineral',
    'deposit',
    'controller',
    'constructedWall',
    'extension',
    'link',
    'storage',
    'tower',
    'observer',
    'powerSpawn',
    'powerBank',
    'lab',
    'terminal',
    'nuker',
    'factory',
    'invaderCore',
  ],

  CREEP_SPAWN_TIME: 3,
  CREEP_LIFE_TIME: 1500,
  CREEP_CLAIM_LIFE_TIME: 600,
  CARRY_CAPACITY: 50,
  HARVEST_POWER: 2,

  // Source economics. A regular source holds 3000 and refills 300 ticks after
  // it empties, so its ceiling is 10 energy/tick no matter how much WORK sits
  // on it -- the single most load-bearing number in harvester body sizing.
  ENERGY_REGEN_TIME: 300,
  SOURCE_ENERGY_CAPACITY: 3000,
  SOURCE_ENERGY_NEUTRAL_CAPACITY: 1500,
  SOURCE_ENERGY_KEEPER_CAPACITY: 4000,
  LINK_CAPACITY: 800,
  CONTAINER_CAPACITY: 2000,
  // renewCreep adds floor(600/parts * ratio) ticks and bills
  // ceil(bodyCost/2.5/parts) energy, both per renewing tick.
  SPAWN_RENEW_RATIO: 1.2,
  HARVEST_MINERAL_POWER: 1,
  HARVEST_DEPOSIT_POWER: 1,
  UPGRADE_CONTROLLER_POWER: 1,
  ATTACK_POWER: 30,
  RANGED_ATTACK_POWER: 10,
  RANGED_ATTACK_DISTANCE_RATE: { 0: 1, 1: 1, 2: 0.4, 3: 0.1 },
  HEAL_POWER: 12,
  RANGED_HEAL_POWER: 4,
  CONTROLLER_MAX_UPGRADE_PER_TICK: 15,
  BUILD_POWER: 5,
  REPAIR_POWER: 100,
  REPAIR_COST: 0.01,
  DEPOSIT_EXHAUST_MULTIPLY: 0.001,
  DEPOSIT_EXHAUST_POW: 1.2,
  LAB_BOOST_MINERAL: 30,
  LAB_BOOST_ENERGY: 20,
  LAB_UNBOOST_MINERAL: 15,
  // Only the WORK rows the economics evaluator reads. Values are the live game
  // multipliers; anything absent here would silently read as "no boost".
  BOOSTS: {
    work: {
      UO: { harvest: 3 },
      UHO2: { harvest: 5 },
      XUHO2: { harvest: 7 },
      LH: { build: 1.5, repair: 1.5 },
      LH2O: { build: 1.8, repair: 1.8 },
      XLH2O: { build: 2, repair: 2 },
      GH: { upgradeController: 1.5 },
      GH2O: { upgradeController: 1.8 },
      XGH2O: { upgradeController: 2 },
    },
    // The combat rows the SK attacker's overmatch check reads. Live game
    // multipliers, same as above: a missing row reads as "no boost", which
    // would make a boosted killer assess itself as unboosted and run from a
    // fight it wins.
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
    tough: {
      GO: { damage: 0.7 },
      GHO2: { damage: 0.5 },
      XGHO2: { damage: 0.3 },
    },
    // The deposit-wave planner reads these: a missing row would read as "no
    // boost" and rank a reshaped body as crawling at a quarter speed.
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
  },
  SPAWN_ENERGY_CAPACITY: 300,
  ENERGY_DECAY: 1000,
  LAB_REACTION_AMOUNT: 5,
  POWER_LEVEL_MULTIPLY: 1000,
  POWER_LEVEL_POW: 2,

  // energy_manager_harness declared PWR_REGEN_SOURCE as 19, which is actually
  // PWR_OPERATE_FACTORY. It read consistently there only because the harness
  // also built POWER_INFO from the same wrong constant.
  PWR_GENERATE_OPS: 1,
  PWR_OPERATE_SPAWN: 2,
  PWR_OPERATE_TOWER: 3,
  PWR_OPERATE_STORAGE: 4,
  PWR_OPERATE_LAB: 5,
  PWR_OPERATE_EXTENSION: 6,
  PWR_OPERATE_OBSERVER: 7,
  PWR_OPERATE_TERMINAL: 8,
  TERMINAL_COOLDOWN: 10,
  PWR_DISRUPT_SPAWN: 9,
  PWR_DISRUPT_TOWER: 10,
  PWR_DISRUPT_SOURCE: 11,
  PWR_SHIELD: 12,
  PWR_REGEN_SOURCE: 13,
  PWR_REGEN_MINERAL: 14,
  PWR_DISRUPT_TERMINAL: 15,
  PWR_OPERATE_POWER: 16,
  PWR_FORTIFY: 17,
  PWR_OPERATE_CONTROLLER: 18,
  PWR_OPERATE_FACTORY: 19,

  EFFECT_INVULNERABILITY: 1001,
  EFFECT_COLLAPSE_TIMER: 1002,

  EXTENSION_ENERGY_CAPACITY: { 0: 50, 1: 50, 2: 50, 3: 50, 4: 50, 5: 50, 6: 50, 7: 100, 8: 200 },
  RAMPART_HITS_MAX: {
    2: 300000,
    3: 1000000,
    4: 3000000,
    5: 10000000,
    6: 30000000,
    7: 100000000,
    8: 300000000,
  },
};

// RESOURCES_ALL is derived so it can never disagree with the table above.
CONSTANTS.RESOURCES_ALL = Object.keys(CONSTANTS)
  .filter((name) => name.indexOf('RESOURCE_') === 0)
  .map((name) => CONSTANTS[name])
  .filter((value, index, all) => all.indexOf(value) === index);

// Deliberately absent, because a partially-correct table is worse than none and
// harnesses legitimately narrow these to keep a scenario readable:
//   COMMODITIES, REACTIONS, REACTION_TIME, POWER_INFO, CONTROLLER_STRUCTURES
// Declare those in the harness that needs them.

function install(names) {
  const wanted = names || Object.keys(CONSTANTS);
  const missing = wanted.filter((name) => !(name in CONSTANTS));
  if (missing.length) {
    throw new Error('screeps-globals has no value for: ' + missing.join(', '));
  }

  for (const name of wanted) global[name] = CONSTANTS[name];
  return CONSTANTS;
}

module.exports = { CONSTANTS, install };
