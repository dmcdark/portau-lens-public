'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function test() {
  const calls = [];
  const window = {
    __TAURI_INTERNALS__: {
      async invoke(command, body) {
        calls.push([command, body]);
        return body?.flag;
      },
    },
    addEventListener() {},
  };
  window.top = window;
  const scope = { window, location: { origin: 'https://example.org' }, TextEncoder };
  const bridge = fs.readFileSync('src-tauri/src/bridge.js', 'utf8');
  vm.runInNewContext(bridge, scope);
  assert.equal(window.portauDesktop, undefined);
  scope.location.origin = 'https://tauri.localhost';
  vm.runInNewContext(bridge, scope);
  const api = window.portauDesktop;
  assert.equal(await api.compact(true), true);
  assert.equal(await api.pin(false), false);

  const id = 'a7e0890f-f098-4e41-81ba-22efefca3601';
  const metadata = { schema: 'portau-live-label-v1', note: '校对\n手牌' };
  const png = new Uint8Array([137,80,78,71,13,10,26,10]);
  for (const attach of [true,false]) {
    await api.saveLiveLabel({ id, metadata, png: attach ? png.buffer : null });
    const [cmd, bytes] = calls.at(-1);
    assert.equal(cmd, 'save_live_label');
    const split = bytes.indexOf(10);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes.slice(0,split))), { id, metadata });
    assert.deepEqual([...bytes.slice(split+1)], attach ? [...png] : []);
  }

  // The system chooser must be requested during the original click.
  const elements = new Map();
  const doc = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {});
      return elements.get(id);
    },
    createElement() { return { getContext() { return {}; } }; },
  };
  let requested = 0;
  const mediaDevices = { async getDisplayMedia() { requested++; throw Error('cancelled'); } };
  Object.assign(scope, { document: doc, navigator: { mediaDevices }, setTimeout, clearTimeout });
  vm.runInNewContext(fs.readFileSync('dist/capture.js','utf8'),scope);
  scope.installCapture({ stale() {}, stopped() {} });
  const start = doc.getElementById('captureStart');
  const pending = start.onclick();
  assert.equal(requested,1);
  await pending;
  assert.equal(start.disabled,false);
  assert.match(doc.getElementById('captureStatus').textContent,/cancelled/);
  assert.equal(elements.has('saveOriginals'),false,'offline capture must not request original image storage');
  let resolveFirst,resolveSecond;
  mediaDevices.getDisplayMedia=()=>new Promise(resolve=>{resolveFirst=resolve});
  const first=start.onclick();
  assert.equal(start.textContent,'取消抓取');
  await start.onclick();
  mediaDevices.getDisplayMedia=()=>new Promise(resolve=>{resolveSecond=resolve});
  const second=start.onclick();
  const track={stop(){this.stopped=true}};
  resolveFirst({getTracks:()=>[track]});
  await first;
  assert.equal(track.stopped,true);
  assert.equal(start.textContent,'取消抓取');
  await start.onclick();
  const later={stop(){this.stopped=true}};
  resolveSecond({getTracks:()=>[later]});
  await second;
  assert.equal(later.stopped,true);
  assert.equal(start.ariaPressed,'false');
  console.log('PASS portable desktop binary messages, system picker and cancellation');
}

test().catch(err => { console.error(err); process.exitCode = 1; });
