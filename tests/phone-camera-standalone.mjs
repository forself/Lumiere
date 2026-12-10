import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as vm from 'node:vm';
import * as THREE from '../node_modules/three/build/three.module.js';
import {moduleReferences,rewriteModule,MODULE_PREFIX} from '../scripts/build-standalone-runtime.mjs';
import {PHONE_HAND_FILES,validateRuntimeAssets} from '../src/frontend/runtime/phone-hand-assets.js';
import {createStandaloneHtml} from '../src/frontend/tour/standalone-export.js';
import {createSceneDocumentHtml} from '../src/frontend/runtime/scene-document-export.js';
import {captureSceneDocument} from '../src/frontend/runtime/scene-document.js';
import {BuildingStore} from '../src/frontend/designer/building-model.js';
import {emptyProject} from '../src/frontend/designer/model.js';

assert.equal(typeof vm.SourceTextModule,'function','Run with node --experimental-vm-modules tests/phone-camera-standalone.mjs');
let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
const root=new URL('../',import.meta.url),digest=b=>createHash('sha256').update(b).digest('hex');
const paths=['PhoneVR.js','PhoneCameraHands.js','PhoneHandNavigation.js','phone-hand-assets.js','phone-hand-inference.js','phone-hand-worker.js'].map(name=>'src/frontend/runtime/'+name);

function anatomicalResult(T,gesture){
 const world=Array.from({length:21},()=>({x:0,y:0,z:0}));
 for(let finger=0;finger<4;finger++){
  const x=(finger-1.5)*.02,straight=gesture==='palm'||gesture==='point'&&finger===0;
  const chain=straight?[[x,-.045,0],[x,-.073,0],[x,-.097,0],[x,-.122,0]]:[[x,-.045,0],[x,-.066,.018],[x,-.052,.029],[x,-.026,.014]];
  chain.forEach((p,index)=>{const point=new T.Vector3(...p).applyAxisAngle(new T.Vector3(1,0,0),-Math.PI/2);world[5+finger*4+index]={x:point.x,y:point.y,z:point.z};});
 }
 return {landmarks:[world.map(p=>({x:.5+p.x*2,y:.6+p.y*2,z:p.z*2}))],worldLandmarks:[world],handedness:[[{categoryName:'Right',score:.95}]]};
}
function publicProject(){
 const store=new BuildingStore(emptyProject());store.execute({type:'addRoom',x:-3,z:-3,width:6,depth:6});
 return {format:'lumiere-project',version:2,building:store.building,assets:[],underlays:[],materials:{format:'lumiere-materials',version:2,materials:[]},ifc:null,sheets:null,frame:{format:'lumiere-frame-2d',version:1,name:'Synthetic',nodes:[],members:[],displacementLimitMm:10},reference:null,captureContext:null};
}
function publicDocument(){
 const group=new THREE.Group(),roof=new THREE.Group(),labels=new THREE.Group(),wallCaps=new THREE.Group(),material=new THREE.MeshStandardMaterial(),geometry=new THREE.BoxGeometry(6,.1,6),floor=new THREE.Mesh(geometry,material);
 floor.position.y=-.05;floor.userData.floor=true;group.add(floor,roof,labels,wallCaps);group.updateMatrixWorld(true);
 try{return captureSceneDocument({group,roof,labels,wallCaps,floors:[floor],interactions:[],colliders:[],walkRects:[{minX:-3,maxX:3,minZ:-3,maxZ:3}]},{name:'Synthetic camera export'});}finally{geometry.dispose();material.dispose();}
}

for(const spec of [{name:'native',file:'src/frontend/tour/standalone-runtime.json'},{name:'rich',file:'src/frontend/runtime/scene-document-runtime.json'}]){
 const runtime=JSON.parse(await readFile(new URL(spec.file,root),'utf8')),modules=new Map(runtime.modules.map(module=>[module.id,module]));
 validateRuntimeAssets(runtime.assets);check(runtime.assets.phoneHands.packageVersion==='1.3.0',`${spec.name}: pinned local inference assets are embedded`);
 for(const known of PHONE_HAND_FILES){
  const asset=runtime.assets.phoneHands.files.find(file=>file.id===known.id),bytes=Buffer.from(asset.base64,'base64'),source=await readFile(new URL(known.path,root));
  check(asset.mime===known.mime&&bytes.length===known.bytes&&digest(bytes)===known.sha256,`${spec.name}: embedded ${known.id} matches the pinned byte count and SHA-256`);
  check(bytes.equals(source),`${spec.name}: ${known.id} matches the installed local asset exactly`);
 }
 check(runtime.licenses.some(license=>license.name.includes('MediaPipe')&&license.text.includes('Apache')),`${spec.name}: packaged license attribution is retained`);
 for(const path of paths){
  const module=modules.get(MODULE_PREFIX+path),bytes=await readFile(new URL(path,root)),source=bytes.toString('utf8');
  check(module?.sha256===digest(bytes)&&runtime.sourceHashes[path]===digest(bytes),`${spec.name}: ${path} source hash is current`);
  check(module.source===rewriteModule(source,moduleReferences(source,path),path),`${spec.name}: ${path} contains actual rewritten source`);
 }
 for(const module of runtime.modules)for(const ref of moduleReferences(module.source,module.path))check(ref.specifier.startsWith(MODULE_PREFIX)&&modules.has(ref.specifier),`${spec.name}: closed camera/runtime import ${module.path}`);

 const context=vm.createContext({console,performance,EventTarget,Event,AbortController,DOMException,URL,Blob,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask});
 const instances=new Map(),embedded=id=>{if(instances.has(id))return instances.get(id);assert.ok(modules.has(id),'VM import must be embedded');const instance=new vm.SourceTextModule(modules.get(id).source,{context,identifier:id});instances.set(id,instance);return instance;};
 const entry=embedded(MODULE_PREFIX+paths[0]);await entry.link(id=>embedded(id));await entry.evaluate();
 const {PhoneCameraHands,mapPhoneHandPointer}=embedded(MODULE_PREFIX+paths[1]).namespace,{PhoneHandNavigation}=embedded(MODULE_PREFIX+paths[2]).namespace,T=embedded(MODULE_PREFIX+'node_modules/three/build/three.module.js').namespace;
 let clock=0,next=0,cameraRequests=0,closed=0,stopped=0;const timers=new Map(),window=new EventTarget(),document=new EventTarget(),orientation=new EventTarget(),track=new EventTarget(),samples=[];
 document.hidden=false;track.readyState='live';track.getSettings=()=>({facingMode:'environment',width:640,height:480});track.stop=()=>{stopped++;track.readyState='ended';};const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};
 const video={videoWidth:640,videoHeight:480,readyState:4,currentTime:0,style:{},setAttribute(){},play:async()=>{},pause(){},remove(){}};
 const camera=new T.PerspectiveCamera(70,1,.05,100);camera.position.y=1.65;camera.updateMatrixWorld(true);let panel=false,palms=0;const actions=[],moves=[],teleports=[];
 const navigation=new PhoneHandNavigation({now:()=>clock,onPalm:()=>palms++,onAction:id=>actions.push(id),onProgress(){},onMove:(direction,distance)=>moves.push({direction:direction.clone(),distance}),onTeleport:ray=>{teleports.push(ray.clone());return true;}});navigation.setEnabled(true);
 const input=new PhoneCameraHands({onSample:sample=>{samples.push(sample);navigation.receive(sample);},inferenceFactory:async()=>({processFrame:async()=>anatomicalResult(T,'palm'),close(){closed++;}}),environment:{window,document,navigator:{mediaDevices:{getUserMedia:async constraints=>{cameraRequests++;check(constraints.audio===false,`${spec.name}: packaged input never requests microphone`);return stream;}}},screen:{orientation},now:()=>clock,createVideo:()=>video,setTimeout:(fn,delay)=>{const id=++next;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id)}});
 const menu={hit:()=>panel?{id:'home'}:null};
 const feed=(gesture,count=1)=>{for(let i=0;i<count;i++){clock+=50;input.accept(anatomicalResult(T,gesture),clock);navigation.update(.05,{camera,menu});}};
 try{
  check(cameraRequests===0&&timers.size===0,`${spec.name}: constructing actual embedded input has no camera or timer side effect`);
  check(await input.start()&&cameraRequests===1,`${spec.name}: explicit start opens one local camera`);
  feed('palm',5);check(palms===1&&samples.at(-1).active,`${spec.name}: actual 21-point classification and debounce open palm once`);
  panel=true;feed('fist',64);check(actions.length===1&&actions[0]==='home',`${spec.name}: real camera samples drive same-item three-second menu selection`);
  panel=false;feed('fist',20);check(teleports.length===0,`${spec.name}: the menu-consumed fist cannot also teleport`);
  feed('palm',5);feed('fist',5);check(teleports.length===1,`${spec.name}: a fresh fist outside the panel can teleport once`);
  feed('fist',20);check(teleports.length===1,`${spec.name}: held fist never repeats successful teleport`);
  feed('point',5);check(moves.length>0&&moves.at(-1).direction.z<-.99,`${spec.name}: estimated image-depth direction is mapped to THREE camera forward`);
  const before=moves.length;clock+=50;input.accept({landmarks:[],handedness:[]},clock);navigation.update(.05,{camera,menu});feed('point',8);
  check(moves.length===before&&navigation.neutralRequired,`${spec.name}: real hand loss blocks old point pose until a new palm`);
  feed('palm',5);feed('point',5);check(moves.length>before,`${spec.name}: a fresh stable palm rearms movement`);
  for(const [rotation,x,y]of [[0,.2,.3],[90,.7,.2],[180,.8,.7],[270,.3,.8]]){const p=mapPhoneHandPointer({x:.2,y:.3},{rotation,mirror:true});check(Math.abs(p.x-(1-x))<1e-8&&Math.abs(p.y-y)<1e-8,`${spec.name}: embedded cursor rotation ${rotation} and mirror agree`);}
  document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));check(!input.active&&stopped===1&&closed===1&&timers.size===0,`${spec.name}: hidden page closes camera, inference and timers`);
  document.hidden=false;window.dispatchEvent(new Event('focus'));check(cameraRequests===1&&!input.active,`${spec.name}: focus cannot silently reopen the camera`);
  input.destroy();check(stopped===1&&closed===1,`${spec.name}: destroy does not double-stop camera or inference`);
 }finally{input.destroy();}

 const view={view:'walk',walking:false,position:[0,1.65,0],quaternion:[0,0,0,1],target:[0,1.65,-1],fov:62,zoom:1,lighting:'natural',palette:'warm',soundVolume:.45,weather:'clear',timeOfDay:'noon'};
 const html=spec.name==='native'?await createStandaloneHtml(publicProject(),{runtime}):await createSceneDocumentHtml(publicDocument(),view,runtime);
 const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1].replaceAll('&#39;',"'").replaceAll('&amp;','&'),script=csp.match(/(?:^|;)\s*script-src\s+([^;]+)/)[1].trim().split(/\s+/);
 check(script.includes("'wasm-unsafe-eval'")&&!script.includes("'unsafe-eval'")&&!script.includes("'unsafe-inline'"),`${spec.name}: CSP permits only the required WASM compile extension`);
 check(csp.includes('worker-src blob:')&&/connect-src (?:blob: data:|data: blob:);/.test(csp)&&!/(?:https?:|\*)/.test(csp),`${spec.name}: exported worker runs locally without external network permission`);
 const payload=JSON.parse([...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].find(match=>match[1].includes('application/json'))[2]);validateRuntimeAssets(payload.assets);
 for(const asset of runtime.assets.phoneHands.files)check(payload.assets.phoneHands.files.find(file=>file.id===asset.id).base64===asset.base64,`${spec.name}: actual HTML retains complete ${asset.id} bytes`);
 check(!('cameraStream' in payload)&&!('cameraPermission' in payload),`${spec.name}: exported data does not claim to carry a camera stream or permission`);
}
console.log(`PASS phone camera standalone: ${checks} assertions; both actual packs, pinned local code/WASM/model/licenses, real 21-point camera-input/navigation classes in VM, camera-loss cleanup and self-contained HTML CSP. Camera/model callbacks are synthetic; no Android hardware validation implied.`);
