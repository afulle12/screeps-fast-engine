'use strict';
// Where an optional official-engine install lives: SCREEPS_SIMULATOR_DIR, else ./sim.
const path = require('path');

function simulatorDir() {
  return path.resolve(process.env.SCREEPS_SIMULATOR_DIR || path.join(__dirname, '..', 'sim'));
}

module.exports = { simulatorDir };
