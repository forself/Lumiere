import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as vm from 'node:vm';
import {moduleReferences,rewriteModule,MODULE_PREFIX} from '../scripts/build-standalone-runtime.mjs';

assert.equal(typeof vm.SourceTextModule,'function','Run with node --experimental-vm-modules tests/navigation-fix-standalone.mjs');
const root=new URL('../',import.meta.url),phonePath='src/frontend/runtime/PhoneVR.js',collisionPath='src/frontend/runtime/scene-collision.js';
const digest=value=>createHash('sha256').update(value).digest('hex');let checks=0;
const check=(value,label)=>{assert.ok(value,label);checks++;};
for(const spec of [
 {name:'native',file:'src/frontend/tour/standalone-runtime.json',consumer:'src/frontend/tour/TourViewport.js'},
 {name:'rich',file:'src/frontend/runtime/scene-document-runtime.json',consumer:'src/frontend/runtime/SceneDocumentViewport.js'},
]){
 const runtime=JSON.parse(await readFile(new URL(spec.file,root),'utf8')),modules=new Map(runtime.modules.map(module=>[module.id,module]));
 check(modules.size===runtime.modules.length,`${spec.name}: packed module IDs are unique`);
 const fresh=async path=>{const packed=runtime.modules.filter(module=>module.path===path),raw=await readFile(new URL(path,root));check(packed.length===1,`${spec.name}: embeds ${path} once`);const module=packed[0];check(module.sha256===digest(raw)&&runtime.sourceHashes[path]===digest(raw),`${spec.name}: ${path} hash is current`);check(module.source===rewriteModule(raw.toString('utf8'),moduleReferences(raw.toString('utf8'),path),path),`${spec.name}: actual embedded ${path} matches current source`);return module;};
 await fresh(phonePath);await fresh(spec.consumer);
 check(moduleReferences(modules.get(MODULE_PREFIX+spec.consumer).source).some(ref=>ref.specifier===MODULE_PREFIX+phonePath),`${spec.name}: actual viewer consumes the shared phone core`);
 for(const module of modules.values())for(const ref of moduleReferences(module.source,module.path))check(ref.specifier.startsWith(MODULE_PREFIX)&&modules.has(ref.specifier),`${spec.name}: closed offline import ${module.path} -> ${ref.specifier}`);
 const context=vm.createContext({console,performance,EventTarget,Event,DOMException,URL,Blob,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask}),instances=new Map();
 const embedded=id=>{if(instances.has(id))return instances.get(id);const packed=modules.get(id);assert.ok(packed,'Only embedded modules may execute: '+id);const instance=new vm.SourceTextModule(packed.source,{context,identifier:id});instances.set(id,instance);return instance;};
 const evaluate=async path=>{const module=embedded(MODULE_PREFIX+path);if(module.status==='unlinked')await module.link(id=>embedded(id));if(module.status!=='evaluated')await module.evaluate();return module.namespace;};
 const {PhoneVR}=await evaluate(phonePath),T=embedded(MODULE_PREFIX+'node_modules/three/build/three.module.js').namespace;
 function fixture(){
  let now=0,moves=0;const window=new EventTarget(),document=new EventTarget(),screen={orientation:new EventTarget()},element=new EventTarget(),canvas=new EventTarget();document.hidden=false;screen.orientation.angle=0;screen.orientation.unlock=()=>{};element.getBoundingClientRect=()=>({width:1000,height:600});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1.6,.05,100);camera.position.set(0,1.65,0);scene.add(camera);camera.updateMatrixWorld(true);
  const renderer={domElement:canvas,xr:{enabled:true,isPresenting:false},autoClear:true,getSize:value=>value.set(1000,600),setSize(){},getViewport:value=>value.set(0,0,1000,600),setViewport(){},getScissor:value=>value.set(0,0,1000,600),setScissor(){},getScissorTest:()=>false,setScissorTest(){},getRenderTarget:()=>null,setRenderTarget(){}};
  const viewer=new PhoneVR({scene,camera,renderer,element,onMove:()=>{moves++;return true;},environment:{window,document,screen,DeviceOrientationEvent:{},DeviceMotionEvent:{},now:()=>now,setTimeout,clearTimeout}});
  const orientation=()=>{const event=new Event('deviceorientation');Object.assign(event,{alpha:0,beta:90,gamma:0});window.dispatchEvent(event);};
  const motion=(speed=0)=>{const event=new Event('devicemotion');Object.assign(event,{rotationRate:{alpha:speed,beta:0,gamma:0}});window.dispatchEvent(event);};
  return {viewer,orientation,motion,advance:ms=>{now+=ms;},update:()=>viewer.update(.05),moves:()=>moves};
 }
 const f=fixture();try{
  check(await f.viewer.enter(),`${spec.name}: actual embedded core enters gyro mode`);f.orientation();f.update();f.viewer.perform('walk');
  const oldOrientation=f.viewer.lastSensorAt;
  for(let i=0;i<25;i++){f.advance(100);f.motion();f.update();}
  check(f.viewer.lastSensorAt===oldOrientation,`${spec.name}: motion heartbeat does not fabricate orientation timestamps`);
  check(f.viewer.orientationFresh()&&f.viewer.sensor==='ready'&&f.viewer.getStatus().motion.stationaryHeartbeat,`${spec.name}: valid continuous still-motion evidence retains a previously verified pose`);
  check(f.viewer.walking&&f.moves()>20,`${spec.name}: a still head can continue explicitly started walking beyond the old 1500ms timeout`);
  const beforeLoss=f.moves();f.advance(401);f.update();check(f.viewer.sensor==='lost'&&!f.viewer.walking&&f.moves()===beforeLoss,`${spec.name}: loss of both streams stops movement`);
  f.advance(20);f.motion();f.update();check(!f.viewer.orientationFresh()&&!f.viewer.walking,`${spec.name}: late motion alone cannot revive a broken orientation chain`);
  f.orientation();f.update();check(f.viewer.sensor==='ready'&&!f.viewer.walking&&f.moves()===beforeLoss,`${spec.name}: fresh orientation recovers tracking without resuming walking`);
  f.viewer.perform('walk');f.update();check(f.moves()>beforeLoss,`${spec.name}: deliberate start works after recovery`);
  f.orientation();for(let i=0;i<17;i++){f.advance(100);f.motion(.2);f.update();}check(f.viewer.sensor==='lost'&&!f.viewer.walking,`${spec.name}: rotating motion cannot preserve a stale viewing angle`);
 }finally{f.viewer.destroy();}
 // Native authoring uses its own collision engine. Only require this helper in
 // a pack that actually consumes the rich SceneDocument navigation path.
 if(!modules.has(MODULE_PREFIX+collisionPath)){check(spec.name==='native','Rich viewer must contain the shared moving-door refinement');continue;}
 await fresh(collisionPath);const {dynamicColliderOverlap}=await evaluate(collisionPath);
 const viewportPath='src/frontend/runtime/SceneDocumentViewport.js',navigationPath='src/frontend/runtime/SceneNavigation.js';
 if(modules.has(MODULE_PREFIX+viewportPath))await fresh(viewportPath);if(modules.has(MODULE_PREFIX+navigationPath))await fresh(navigationPath);
 const {SceneDocumentViewport}=await evaluate(viewportPath),{SceneNavigation}=await evaluate(navigationPath);
 const group=new T.Group(),floor=new T.Mesh(new T.BoxGeometry(10,.1,10),new T.MeshBasicMaterial());floor.position.y=-.05;group.add(floor);
 const pivot=new T.Group(),leaf=new T.Mesh(new T.BoxGeometry(.06,2,1),new T.MeshBasicMaterial({transparent:true,opacity:.4}));leaf.position.set(0,1,-.5);pivot.rotation.y=Math.PI/4;pivot.add(leaf);group.add(pivot);group.updateWorldMatrix(true,true);
 const collider={active:true,entityId:'synthetic-door'},interior={group,floors:[floor],colliders:[collider],interactions:[{id:'synthetic-door',kind:'swing',pivot,collider}],walkRects:[{minX:-5,maxX:5,minZ:-5,maxZ:5}]};
 const updateBounds=()=>{group.updateWorldMatrix(true,true);const bounds=new T.Box3().setFromObject(pivot);Object.assign(collider,{minX:bounds.min.x,maxX:bounds.max.x,minZ:bounds.min.z,maxZ:bounds.max.z});};updateBounds();
 const view=Object.create(SceneDocumentViewport.prototype);Object.assign(view,{interior,metadata:{ceiling:3.3},bounds:new T.Box3().setFromObject(group),camera:new T.PerspectiveCamera(),collisionHeights:new Map([['synthetic-door',{min:0,max:2,owner:pivot,version:pivot.matrixWorld.elements.slice()}]])});view.camera.position.set(0,1.65,0);const hand={host:view,localPosition:new T.Vector3(0,1.8,0)};
 try{
  check(-.65>collider.minX-.18&&-.65<collider.maxX+.18&&-.05>collider.minZ-.18&&-.05<collider.maxZ+.18,`${spec.name}: regression point is inside the rotated door's old broad rectangle`);
  check(dynamicColliderOverlap(interior,collider,-.65,-.05,{radius:.18,minY:.08,maxY:1.77})===false,`${spec.name}: actual embedded helper clears the empty 45-degree corner`);
  check(dynamicColliderOverlap(interior,collider,-.35,-.35,{radius:.18,minY:.08,maxY:1.77})===true,`${spec.name}: actual embedded helper keeps the real leaf solid`);
  check(view.canStand(-.65,-.05,1.65)&&view.canOccupyPhone(-.65,-.05,0)&&SceneNavigation.prototype.canOccupyHand.call(hand,-.65,-.05,0),`${spec.name}: actual desktop, phone and tracked-hand consumers use the refinement`);
  check(!view.canStand(-.35,-.35,1.65)&&!view.canOccupyPhone(-.35,-.35,0)&&!SceneNavigation.prototype.canOccupyHand.call(hand,-.35,-.35,0),`${spec.name}: all three consumers retain panel collision`);
  pivot.position.y=2.2;updateBounds();check(view.canStand(-.35,-.35,1.65)&&view.canOccupyPhone(-.35,-.35,0),`${spec.name}: internal vertical motion clears an old owner-height cache`);
  pivot.position.y=0;pivot.rotation.y=0;updateBounds();check(!view.canStand(0,-.5,1.65),`${spec.name}: lowering and closing a door restores its collision immediately`);
  interior.interactions=[];pivot.rotation.y=Math.PI/4;updateBounds();check(!view.canStand(-.65,-.05,1.65),`${spec.name}: missing interaction mapping preserves conservative broad-phase collision`);
 }finally{group.traverse(object=>{object.geometry?.dispose();object.material?.dispose();});}
}
console.log(`PASS navigation fix standalone: ${checks} checks; actual packed phone heartbeat, real loss/recovery stops, closed fresh modules, rich rotated-panel clearance and solid-leaf collision. Hardware timing remains unverified.`);
