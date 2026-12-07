'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'open-kernel.js'), 'utf8');
function boot(storage = new Map()) {
  const context = vm.createContext({
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  });
  vm.runInContext(source, context, { filename: 'open-kernel.js' });
  return context.OpenKernel;
}

test('the seven default modules are enabled', () => {
  const kernel = boot();
  const names = Object.keys(kernel.MODULES);
  assert.equal(names.length, 7);
  for (const name of names) assert.equal(kernel.modOn(name), true, name);
});

test('a module setting is persisted and the other defaults are preserved', () => {
  const storage = new Map();
  boot(storage).setCfg({ modules: { mind: false } });
  const kernel = boot(storage);
  assert.equal(kernel.modOn('mind'), false);
  assert.equal(kernel.modOn('charter'), true);
});

test('bundle export and import restore selected configuration', () => {
  const kernel = boot();
  kernel.setCfg({ temperature: 0.4, modules: { reactions: false } });
  const bundle = kernel.buildBundle();
  const fresh = boot();
  assert.equal(fresh.importConfig(JSON.stringify(bundle)), true);
  assert.equal(fresh.getCfg().temperature, 0.4);
  assert.equal(fresh.modOn('reactions'), false);
});

test('an invalid configuration is rejected without changing the current settings', () => {
  const kernel = boot();
  kernel.setCfg({ temperature: 0.4 });
  assert.throws(() => kernel.importConfig('{"unrelated":true}'));
  assert.equal(kernel.getCfg().temperature, 0.4);
});
