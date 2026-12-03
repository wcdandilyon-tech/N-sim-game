/* Loads the browser game scripts into a Node VM context for headless testing. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILES = ['util.js', 'data.js', 'text.js', 'world.js', 'events.js', 'parser.js', 'engine.js'];

function load(seed, opts) {
  const store = {};
  const ctx = { console, Math, Date, JSON };
  if (opts && opts.online) {
    ctx.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    ctx.navigator = { onLine: true };
    ctx.console = Object.assign({}, console, { warn: () => {} }); // expected fallback warnings
  }
  if (opts && opts.globals) Object.assign(ctx, opts.globals);
  ctx.globalThis = ctx;
  if (opts && opts.windowSelf) ctx.window = ctx; // behave like a browser page (window === global)
  vm.createContext(ctx);
  for (const f of FILES.concat(opts && opts.online ? ['online.js'] : [])) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
    vm.runInContext(code, ctx, { filename: f });
  }
  const NS = ctx.NS;
  if (seed != null) NS.U.random = NS.U.seeded(seed);
  return NS;
}

module.exports = { load };
