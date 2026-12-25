'use strict';
module.exports.loop = function () {
  const creep = Game.creeps.worker;
  if (!creep) return;
  const source = creep.room.find(FIND_SOURCES)[0];
  if (creep.harvest(source) === ERR_NOT_IN_RANGE) creep.moveTo(source);
  if (Game.time % 5 === 0) console.log('tick', Game.time, 'energy', creep.store[RESOURCE_ENERGY]);
};
