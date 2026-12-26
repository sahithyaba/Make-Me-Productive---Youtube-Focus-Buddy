const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require('node:path').join(__dirname, '..', 'popup.js'), 'utf8');
const before = { filteredCount: 2, educationalCount: 3, totalVideos: 5, educationalPercentage: 60 };
const live = { filteredCount: 4, educationalCount: 6, totalVideos: 10, educationalPercentage: 70,
  productivityScore: 77, watchTime: { educational: 120 } };

async function popup({ enabled = false, earlyUpdate = false } = {}) {
  const elements = new Map();
  const timers = new Map();
  let domReady, storageChanged, saved, timerId = 0;
  const get = id => {
    if (!elements.has(id)) elements.set(id, {
      style: {}, checked: false, textContent: '',
      querySelector: () => get('loaderMessage'),
      addEventListener: (type, handler) => { get(id)[type] = handler; }
    });
    return elements.get(id);
  };
  const update = (value, namespace = 'local') =>
    storageChanged({ videoStats: { newValue: value } }, namespace);
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const runTimers = async () => {
    for (const [id, fn] of timers) { timers.delete(id); fn(); }
    await flush();
  };
  vm.runInNewContext(source, {
    document: { getElementById: get, addEventListener: (_, handler) => { domReady = handler; } },
    chrome: {
      storage: {
        sync: { get: (_, cb) => cb({ distractionFilterEnabled: enabled }),
          set: (data, cb) => { saved = data.distractionFilterEnabled; cb(); } },
        local: { get: (_, cb) => cb({ videoStats: before }) },
        onChanged: { addListener: handler => { storageChanged = handler; } }
      },
      runtime: { onMessage: { addListener() {} } },
      tabs: { query: (_, cb) => cb([]) }
    },
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id),
    console
  });
  domReady();
  if (earlyUpdate) update(live);
  await runTimers();
  return { get, update, runTimers, flush, saved: () => saved };
}

test('enabling focus with no YouTube tabs saves and dismisses the loader', async () => {
  const { get, saved } = await popup();
  const toggle = get('toggleFilter');
  toggle.checked = true;
  toggle.change();
  assert.equal(saved(), true);
  assert.equal(get('loaderContainer').style.display, 'none');
  assert.equal(toggle.disabled, false);
});

test('refreshes every popup metric from local videoStats', async () => {
  const { get, update } = await popup({ enabled: true });
  update(live, 'sync');
  assert.equal(Number(get('totalVideos').textContent), 5);
  update(live);
  for (const id of ['filteredCount', 'educationalCount', 'totalVideos']) {
    assert.equal(Number(get(id).textContent), live[id]);
  }
  assert.equal(get('educationalTime').textContent, '2 min');
  assert.equal(get('educationalProgress').style.width, '70%');
  assert.equal(get('educationalPercentage').textContent, '70%');
  assert.equal(get('productivityScore').textContent, '77%');
});

test('keeps a live update that arrived while the popup was opening', async () => {
  const { get } = await popup({ enabled: true, earlyUpdate: true });
  assert.equal(Number(get('totalVideos').textContent), 10);
});

test('does not display old stats while focus is off', async () => {
  const { get, update } = await popup();
  update(live);
  assert.equal(Number(get('totalVideos').textContent), 0);
});
