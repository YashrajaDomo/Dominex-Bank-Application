#!/usr/bin/env node
// Copies services/_template/{common,events}.js into every service's src/ folder (each service stays self-contained).
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '..', 'services');
for (const svc of fs.readdirSync(dir)) {
  if (svc.startsWith('_') || !fs.existsSync(path.join(dir, svc, 'src'))) continue;
  for (const f of ['common.js', 'events.js']) {
    const target = path.join(dir, svc, 'src', f);
    if (f === 'common.js' || fs.existsSync(target)) {
      fs.copyFileSync(path.join(dir, '_template', f), target);
      console.log(`synced ${svc}/src/${f}`);
    }
  }
}
