import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,webcrypto} from 'node:crypto';
import vm from 'node:vm';
import {buildPhoneHandAssets} from '../scripts/build-phone-hand-assets.mjs';
import {PHONE_HAND_FILES,PHONE_HAND_ASSET_BYTES,validateRuntimeAssets,validatePhoneHandAssets} from '../src/frontend/runtime/phone-hand-assets.js';
import {PHONE_HAND_WORKER_SOURCE} from '../src/frontend/runtime/phone-hand-worker.js';
import {createPhoneHandInference} from '../src/frontend/runtime/phone-hand-inference.js';
const root=fileURLToPath(new URL('../',import.meta.url));let checks=0;
const ok=(value,label)=>{assert.ok(value,label);checks++;},equal=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const assets=await buildPhoneHandAssets(root);
equal(validatePhoneHandAssets(assets),assets,'Pinned local assets build into the exact data-only schema.');
ok(Buffer.byteLength(JSON.stringify(assets))<PHONE_HAND_ASSET_BYTES,'Full CPU runtime/model/notices fit the bounded asset budget.');
for(const known of PHONE_HAND_FILES){const file=assets.files.find(file=>file.id===known.id),raw=Buffer.from(file.base64,'base64');equal(raw.length,known.bytes,known.id+' byte count');equal(createHash('sha256').update(raw).digest('hex'),known.sha256,known.id+' exact upstream SHA256');}
const text=id=>Buffer.from(assets.files.find(file=>file.id===id).base64,'base64').toString('utf8');
ok(/Apache License/.test(text('license'))&&/Version 2\.0/.test(text('license')),'Complete Apache license is retained.');
ok(text('notice').length>1300000&&/Copyright/.test(text('notice')),'Upstream third party NOTICE is complete, not truncated to license-text cap.');
ok(WebAssembly.validate(Buffer.from(assets.files.find(file=>file.id==='wasm').base64,'base64')),'Shipped runtime is an actual valid WebAssembly module.');
const model=Buffer.from(assets.files.find(file=>file.id==='model').base64,'base64');ok(model.includes(Buffer.from('hand_landmarks_detector.tflite'))&&model.includes(Buffer.from('hand_detector.tflite')),'Official task contains both actual TFLite hand models.');
for(const mutate of [a=>a.files.push(a.files[0]),a=>a.files[0].id='external',a=>a.files[0].url='https://bad.invalid/code.js',a=>a.files[0].sha256='0'.repeat(64),a=>a.files[0].base64=a.files[0].base64.slice(1),a=>a.files[0].base64='-'.repeat(a.files[0].base64.length),a=>a.packageVersion='latest',a=>a.extra=true]){const bad=structuredClone(assets);mutate(bad);assert.throws(()=>validatePhoneHandAssets(bad));checks++;}
assert.throws(()=>validateRuntimeAssets({phoneHands:assets,other:{}}));checks++;
equal(validateRuntimeAssets(undefined),undefined,'Old non-camera runtime fixtures remain valid.');

// Execute the real authored worker control flow. The detector alone is faked:
// actual CPU/WASM inference is separately exercised by the browser smoke page.
let workerHandler,closedBitmaps=0,taskClosed=0,fetches=0,imports=0,initOptions;
const events=[],urls=[],fakeSelf={fetch:async()=>{fetches++;return {ok:true};},importScripts:()=>{imports++;},postMessage:value=>events.push(value),close:()=>{},Vision:{HandLandmarker:{createFromOptions:async(fileset,options)=>{initOptions=options;return {detectForVideo:(bitmap,timestamp)=>({landmarks:[Array.from({length:21},()=>({x:.5,y:.5,z:0}))],handedness:[[{categoryName:'Right',score:.99}]],timestamp}),close:()=>taskClosed++};}}}};
const workerContext={self:fakeSelf,Blob,Uint8Array,URL:{createObjectURL:()=>{const url='blob:test-'+urls.length;urls.push(url);return url;},revokeObjectURL:url=>events.push({revoke:url})},Set,Error,String};
vm.runInNewContext(PHONE_HAND_WORKER_SOURCE,workerContext);workerHandler=fakeSelf.onmessage;
await workerHandler({data:{type:'init',id:1,assets:{vision:new ArrayBuffer(1),loader:new ArrayBuffer(1),wasm:new ArrayBuffer(1),model:new ArrayBuffer(1)}}});
equal(events.find(event=>event.id===1)?.type,'ready','Worker initialization really awaits task creation.');equal(initOptions.baseOptions.delegate,'CPU','CPU delegate is explicit.');equal(initOptions.numHands,2,'Both hands may be returned for right-hand preference.');equal(imports,1,'Only the pinned Vision blob is imported.');
await assert.rejects(()=>fakeSelf.fetch('https://bad.invalid/upload'));checks++;equal(fetches,0,'External worker fetch never reaches the original network API.');
await fakeSelf.fetch(urls[2]);equal(fetches,1,'Only a created WASM blob can reach fetch.');assert.throws(()=>fakeSelf.importScripts('https://bad.invalid/code.js'));checks++;
await workerHandler({data:{type:'frame',id:2,bitmap:{close:()=>closedBitmaps++},timestamp:8}});equal(events.find(event=>event.id===2)?.result.landmarks[0].length,21,'Actual worker protocol returns the task landmarks.');equal(closedBitmaps,1,'Transferred frame closes after processing.');
await workerHandler({data:{type:'close'}});equal(taskClosed,1,'Worker close disposes its detector.');equal(events.filter(event=>event.revoke).length,3,'Every worker asset blob URL is released.');

// Exercise factory resource ownership and cancellation, not just string checks.
const globals=['Worker','createImageBitmap','ImageBitmap','document','location','fetch','crypto'],saved=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
const set=(key,value)=>Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
let terminated=0,frames=0,bitmaps=0,ready=true;const instances=[];
class Bitmap{close(){bitmaps++;}}
class WorkerFixture{constructor(){this.sent=[];instances.push(this);}postMessage(message){this.sent.push(message);if(message.type==='init'&&ready)queueMicrotask(()=>this.onmessage?.({data:{id:message.id,type:'ready'}}));if(message.type==='frame'){frames++;this.frame=message;}}terminate(){terminated++;}}
try{
 set('Worker',WorkerFixture);set('createImageBitmap',async()=>new Bitmap());set('ImageBitmap',Bitmap);set('crypto',webcrypto);set('location',{protocol:'http:'});set('document',{getElementById:()=>null});
 set('fetch',async(url,options)=>{ok(options.redirect==='error'&&options.credentials==='same-origin','Local asset fetch cannot redirect or share credentials externally.');return new Response(await fs.readFile(path.join(root,url.slice(1))));});
 const adapter=await createPhoneHandInference();const frame=adapter.processFrame({},0);await Promise.resolve();await Promise.resolve();
 await assert.rejects(()=>adapter.processFrame({},1),/一張影像/);checks++;
 const active=instances.at(-1),message=active.frame;ok(message.bitmap instanceof Bitmap,'Only one Bitmap is transferred to the worker.');
 active.onmessage({data:{id:message.id,type:'result',result:{landmarks:[],handedness:[]}}});equal(await frame,{landmarks:[],handedness:[]},'Factory forwards the real result shape.');adapter.close();adapter.close();equal(terminated,1,'Factory cleanup terminates once.');await assert.rejects(()=>adapter.processFrame({},2),/停止/);checks++;
 ready=false;const abortController=new AbortController(),start=createPhoneHandInference({signal:abortController.signal});while(instances.length<2)await new Promise(resolve=>setTimeout(resolve,5));abortController.abort();await assert.rejects(()=>start,/停止/);checks++;equal(terminated,2,'Abort while WASM starts terminates its worker immediately.');
 const already=new AbortController();already.abort();await assert.rejects(()=>createPhoneHandInference({signal:already.signal}),error=>error.name==='AbortError');checks++;equal(instances.length,2,'Already aborted start cannot create a worker.');
 // Offline must use embedded bytes even on file: and never fetch the old app.
 ready=true;set('location',{protocol:'file:'});set('document',{getElementById:id=>id==='scene-document-payload'?{textContent:JSON.stringify({assets:{phoneHands:assets}})}:null});set('fetch',()=>{throw Error('Offline network forbidden');});const offline=await createPhoneHandInference();offline.close();equal(terminated,3,'Complete embedded assets initialize without network or a server.');
 const corrupt=structuredClone(assets),first=corrupt.files[0];first.base64=(first.base64[0]==='A'?'B':'A')+first.base64.slice(1);set('document',{getElementById:id=>id==='scene-document-payload'?{textContent:JSON.stringify({assets:{phoneHands:corrupt}})}:null});await assert.rejects(()=>createPhoneHandInference(),/驗證失敗/);checks++;equal(instances.length,3,'A matching manifest claim cannot execute changed vendor bytes.');
}finally{for(const key of globals){const descriptor=saved.get(key);if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
console.log(`PASS camera hand assets/inference ownership: ${checks} checks; pinned actual model/WASM, complete licenses, bounded offline bundle, closed network worker, single frame and immediate abort.`);
