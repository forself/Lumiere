// Read-only contract/source checks; no renderer or imported scene is executed.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>readFile(path.join(root,file));
const contract=JSON.parse(await read('capabilities/shared-scene-runtime.json'));
assert.equal(contract.contractKind,'project-owned-conceptual-capability');
assert.equal(contract.id,'lumiere.shared-scene-runtime');
assert.equal(contract.scope,'#/scene');
assert.equal(contract.registration.route,'/scene');
assert.equal(contract.source,'src/frontend/runtime/SceneDocumentViewport.js');
assert.equal(contract.pageSource,'src/frontend/runtime/SceneDocumentPage.js');
assert.deepEqual(contract.registration.components,['BasicButton','Heading','Text','UploadButton','Dropdown','NumberInput','SceneDocumentViewport','SceneDocumentMiniMap']);
assert.equal(contract.limits.sceneJsonBytes,10*1024*1024);
assert.equal(contract.rendering.pixelRatioMaximum,1.25);
assert.equal(contract.rendering.desktopFpsMaximum,30);
assert.equal(contract.rendering.ambientOcclusion.resolutionScale,.5);
assert.equal(contract.rendering.ambientOcclusion.samples,12);
assert.equal(contract.rendering.shadowUpdateIntervalMs,100);
const required=[
 'src/frontend/runtime/SceneDocumentPage.js','src/frontend/runtime/SceneDocumentViewport.js','src/frontend/runtime/SceneDocumentMiniMap.js',
 'src/frontend/runtime/scene-document.js','src/frontend/runtime/document-editing.js','src/frontend/runtime/scene-document-add.js',
 'src/frontend/runtime/scene-document-session.js','src/frontend/runtime/scene-document-export.js','src/frontend/runtime/scene-document-standalone-entry.js',
 'src/frontend/runtime/scene-lighting-profile.js','src/frontend/runtime/interior-assets.js','src/frontend/runtime/SceneRenderCore.js',
 'src/frontend/runtime/SceneEnvironment.js','src/frontend/runtime/SceneSound.js','src/frontend/runtime/SceneAudio.js','src/frontend/runtime/SceneNavigation.js',
 'src/frontend/public-app.js','scripts/build-scene-document-runtime.mjs'
];
for(const file of required)assert(Object.hasOwn(contract.implementationHashes,file),'Missing shared runtime evidence: '+file);
for(const [file,expected] of Object.entries(contract.implementationHashes)){
 assert.match(file,/^(?:src\/frontend\/|scripts\/|tests\/|docs\/|package\.json$)[A-Za-z0-9_./-]*$/);
 assert(!file.split('/').includes('..'),'Hash path escapes project');assert.match(expected,/^[a-f0-9]{64}$/);
 const source=await read(file);assert.equal(createHash('sha256').update(source).digest('hex'),expected,'Stale shared runtime capability hash: '+file);
 if(file.startsWith('src/frontend/runtime/'))assert(!/序光寓所|from\s*['"][^'"]*(?:\/scene\/(?:plan-|navigation-spaces|extract-residence)|\/components\/SceneViewport)/.test(source.toString()),'Public runtime references a private case: '+file);
}
for(const file of contract.validation){const source=await read(file);if(file.startsWith('tests/'))assert(!/from\s*['"][^'"]*\/scene\/(?:plan-|extract-residence)/.test(source.toString()),'Generic regression depends on private source: '+file);}
const codec=(await read('src/frontend/runtime/scene-document.js')).toString();
for(const [key,constant] of Object.entries({nodes:'MAX_NODES',geometries:'MAX_GEOMETRIES',materials:'MAX_MATERIALS',textures:'MAX_TEXTURES',triangles:'MAX_TRIANGLES'}))assert(new RegExp('\\b'+constant+'\\s*=\\s*'+contract.limits[key]+'\\b').test(codec),'Codec limit differs from its contract: '+key);
const app=(await read('src/frontend/public-app.js')).toString();assert.match(app,/path:'\/scene',exact:true,component:SceneDocumentPage/);
const pkg=JSON.parse(await read('package.json'));assert.match(pkg.scripts['check:standalone'],/build-scene-document-runtime\.mjs --check/);assert.match(pkg.scripts['check:scene-runtime'],/tests\/scene-document-codec\.mjs/);assert.match(pkg.scripts['check:scene-runtime'],/tests\/scene-document-lifecycle\.mjs/);
console.log(`PASS shared scene contract: ${Object.keys(contract.implementationHashes).length} exact source hashes, public registration, codec/render budgets and generic validation sources.`);
