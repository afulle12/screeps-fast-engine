'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
let failed = 0;
for (const file of fs.readdirSync(__dirname).filter(f => f.endsWith('_harness.js')).sort()) {
  const r = spawnSync(process.execPath, [path.join(__dirname, file)], { encoding: 'utf8' });
  console.log((r.status ? 'FAIL ' : 'ok   ') + file);
  if (r.status) { failed++; console.log(r.stdout + r.stderr); }
}
process.exit(failed ? 1 : 0);
