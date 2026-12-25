# Screeps FastEngine

Runs Screeps bot code in a single Node process, without a server. It is an
approximation of the game for quick experiments and tests, not the official engine.
This is an unofficial project; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Use

```sh
npm install
npm run example
npm test
```

To run your own bot, point the example at a folder of modules with a `main.js`:

```sh
node examples/run.js /path/to/your/bot 500
```

The example puts one creep and one source in a synthetic room, so most bots will need
their own room layout. Edit the `rooms` list in `examples/run.js`.

## API

- `new FastEngine(options)`: `pathfinder: 'javascript'`, `clock: 'real' | 'step' | 'model'`
- `engine.init(fixture)`: game time, owner, Memory, modules (name to source) and rooms
- `engine.step(n)`: run `n` ticks and return a snapshot, including console output
- `engine.creeps`, `engine.rooms`, `engine.memory`: current state

## Limits

- Results can differ from the live game. Check anything important on a real server.
- The native pathfinder and NPC behaviour need an official engine install. Set
  `SCREEPS_SIMULATOR_DIR` to a folder whose `node_modules` holds `@screeps/driver`,
  `@screeps/engine` and `@screeps/common`. Without it, a JavaScript pathfinder is used
  and NPCs are unavailable.
- The `model` clock was calibrated against one particular bot.
- Some source comments mention calibration and comparison tools that are not included.
