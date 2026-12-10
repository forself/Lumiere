import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ASSETS} from '../src/frontend/designer/catalog.js';
import {CAMPUS_STREET_ASSETS,campusBuildings} from '../src/frontend/designer/campus-street-catalog.js';
import {isNtpuGate,ntpuStreetBuilding,ntpuView} from '../src/frontend/sources/ntpu-street.js';

const building=ntpuStreetBuilding(),objects=building.levels[0].design.objects;
assert.deepEqual(JSON.parse(await readFile(new URL('../demos/ntpu-sanxia-gate/ntpu-gate.building.json',import.meta.url),'utf8')),building);
assert.equal(ntpuView(building).mode,'walk');
assert.ok(isNtpuGate('台北大學門口'));
assert.ok(!isNtpuGate('台北商業大學門口'));
for(const asset of CAMPUS_STREET_ASSETS){
 assert.equal(ASSETS[asset.id],asset);
 assert.ok(objects.some(o=>o.assetId===asset.id),asset.id);
}
assert.equal(new Set(campusBuildings.map(b=>b.way)).size,15);
console.log('PASS NTpu Sanxia: %d registered assets, %d editable objects, portable example matches the generator.',CAMPUS_STREET_ASSETS.length,objects.length);
