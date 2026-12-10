import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as vm from 'node:vm';
import {moduleReferences,rewriteModule,MODULE_PREFIX} from '../scripts/build-standalone-runtime.mjs';

assert.equal(typeof vm.SourceTextModule,'function','Run with node --experimental-vm-modules tests/phone-vr-standalone.mjs');
let checks=0;
const check=(value,label)=>{assert.ok(value,label);checks++;};
const near=(a,b,label)=>check(Math.abs(a-b)<1e-7,`${label}: ${a} != ${b}`);
const root=new URL('../',import.meta.url),core='src/frontend/runtime/PhoneVR.js';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

for(const spec of [
 {name:'native',file:'src/frontend/tour/standalone-runtime.json',consumer:'src/frontend/tour/TourViewport.js'},
 {name:'rich',file:'src/frontend/runtime/scene-document-runtime.json',consumer:'src/frontend/runtime/SceneDocumentViewport.js'},
]){
 const manifest=JSON.parse(await readFile(new URL(spec.file,root),'utf8'));
 const modules=new Map(manifest.modules.map(module=>[module.id,module]));
 check(modules.size===manifest.modules.length,`${spec.name}: embedded IDs are unique`);
 for(const path of [core,spec.consumer]){
  const matches=manifest.modules.filter(module=>module.path===path),original=await readFile(new URL(path,root));
  check(matches.length===1,`${spec.name}: embeds ${path} exactly once`);
  const module=matches[0],source=original.toString('utf8');
  check(module.id===MODULE_PREFIX+path&&module.sha256===digest(original)&&manifest.sourceHashes[path]===digest(original),`${spec.name}: embedded ${path} source hash is current`);
  check(module.source===rewriteModule(source,moduleReferences(source,path),path),`${spec.name}: embedded ${path} is the actual rewritten source`);
 }
 check(moduleReferences(modules.get(MODULE_PREFIX+spec.consumer).source).some(ref=>ref.specifier===MODULE_PREFIX+core),`${spec.name}: actual viewer imports the shared phone core`);
 for(const module of manifest.modules)for(const ref of moduleReferences(module.source,module.path))check(modules.has(ref.specifier)&&ref.specifier.startsWith(MODULE_PREFIX),`${spec.name}: closed offline dependency ${module.path} -> ${ref.specifier}`);

 // Evaluate the real embedded core and its Three dependency. These tests fake
 // browser events and renderer calls, not sensor hardware or optical comfort.
 const context=vm.createContext({console,performance,EventTarget,Event,DOMException,URL,Blob,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask});
 const instances=new Map(),embedded=id=>{
  if(instances.has(id))return instances.get(id);
  const source=modules.get(id);assert.ok(source,`${spec.name}: VM imports only embedded modules`);
  const module=new vm.SourceTextModule(source.source,{context,identifier:id});instances.set(id,module);return module;
 };
 const entry=embedded(MODULE_PREFIX+core);await entry.link(id=>embedded(id));await entry.evaluate();
 const {PhoneVR}=entry.namespace,T=embedded(MODULE_PREFIX+'node_modules/three/build/three.module.js').namespace;
 function fixture(permission){
  let now=0;const window=new EventTarget(),document=new EventTarget(),screen={orientation:new EventTarget()},element=new EventTarget(),canvas=new EventTarget();
  document.hidden=false;document.fullscreenElement=null;screen.orientation.angle=0;screen.orientation.unlock=()=>{};
  const rectangle={width:1200,height:600};element.getBoundingClientRect=()=>({...rectangle});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,2,.05,500);camera.position.set(0,1.65,0);scene.add(camera);camera.updateMatrixWorld(true);
  const size=new T.Vector2(900,500),viewport=new T.Vector4(4,5,700,400),scissor=new T.Vector4(6,7,600,300),draws=[],moves=[];
  let scissorTest=false,target=null;
  const setVector=(vector,args)=>args.length===1?vector.copy(args[0]):vector.set(...args);
  const renderer={domElement:canvas,xr:{enabled:true,isPresenting:false},autoClear:true,getSize:v=>v.copy(size),setSize(w,h){size.set(w,h);viewport.set(0,0,w,h);},getViewport:v=>v.copy(viewport),setViewport(...args){setVector(viewport,args);},getScissor:v=>v.copy(scissor),setScissor(...args){setVector(scissor,args);},getScissorTest:()=>scissorTest,setScissorTest:value=>{scissorTest=value;},getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},clear(){},render(scene,eye){draws.push({eye,viewport:viewport.clone(),position:eye.getWorldPosition(new T.Vector3()),projection:eye.projectionMatrix.clone()});}};
  let permissions=0;const Orientation=permission?{requestPermission:()=>{permissions++;return Promise.resolve(permission);}}:undefined;
  const viewer=new PhoneVR({scene,camera,renderer,element,onMove:(direction,distance)=>{moves.push({direction:direction.clone(),distance});camera.position.addScaledVector(direction,distance);return true;},onTeleport:()=>true,onInteract:()=>true,onAction:()=>true,environment:{window,document,screen,DeviceOrientationEvent:Orientation,now:()=>now,setTimeout,clearTimeout}});
  const tick=(count=1,dt=.05)=>{for(let i=0;i<count;i++){now+=dt*1000;viewer.update(dt);}};
  const aim=id=>{viewer.menu.group.updateWorldMatrix(true,true);const r=viewer.menu.rects.find(item=>item.id===id);assert.ok(r,'actual menu item '+id);camera.lookAt(new T.Vector3(r.x+r.width/2,r.y+r.height/2,.012).applyMatrix4(viewer.menu.group.matrixWorld));const angles=new T.Euler().setFromQuaternion(camera.quaternion,'YXZ');viewer.touchPitch=angles.x;viewer.touchYaw=angles.y;};
  const orientation=(alpha=0,beta=90,gamma=0)=>{const event=new Event('deviceorientation');Object.assign(event,{alpha,beta,gamma});window.dispatchEvent(event);};
  return {viewer,camera,scene,renderer,window,document,screen,rectangle,size,viewport,scissor,draws,moves,tick,aim,orientation,permissions:()=>permissions,advance:ms=>{now+=ms;}};
 }

 const f=fixture();const original={position:f.camera.position.clone(),quaternion:f.camera.quaternion.clone(),fov:f.camera.fov,aspect:f.camera.aspect,size:f.size.clone(),viewport:f.viewport.clone(),scissor:f.scissor.clone()};
 try{
  check(await f.viewer.enter(),`${spec.name}: actual packed phone core starts without navigator.xr`);
  check(f.viewer.getStatus().mode==='touch'&&f.viewer.getStatus().sensor==='unavailable',`${spec.name}: missing sensor API is explicit touch mode`);
  check(!f.viewer.walking&&!f.viewer.getStatus().distortion.enabled,`${spec.name}: no automatic walking or uncalibrated lens warp`);
  f.viewer.render();check(f.draws.length===2&&f.draws[0].eye!==f.draws[1].eye,`${spec.name}: two real eye cameras are rendered`);
  near(f.draws[1].position.distanceTo(f.draws[0].position),.064,`${spec.name}: eyes have the actual 64 mm separation`);
  check(!f.draws[0].projection.equals(f.draws[1].projection),`${spec.name}: eye projection matrices differ`);
  check(f.draws[0].viewport.x===0&&f.draws[0].viewport.z===600&&f.draws[1].viewport.x===600&&f.draws[1].viewport.z===600,`${spec.name}: eyes occupy distinct screen halves`);

  f.aim('settings');f.tick(65);check(f.viewer.menuPage==='settings',`${spec.name}: real gaze dwell opens settings`);
  f.aim('back');f.tick(65);check(f.viewer.menuPage==='main'&&f.viewer.active,`${spec.name}: gaze returns to main menu`);
  f.tick(80);check(f.viewer.active,`${spec.name}: unchanged gaze cannot chain from back to exit in the same slot`);
  f.aim('walk');f.tick(65);check(!f.viewer.menu.group.visible&&f.viewer.walking,`${spec.name}: actual gaze starts walking and closes menu`);
  const before=f.moves.length;f.tick(5);check(f.moves.length>before,`${spec.name}: start-walk gaze does not require an extra head turn`);
  f.window.dispatchEvent(new Event('blur'));const stopped=f.moves.length;f.tick(80);check(f.moves.length===stopped&&!f.viewer.walking,`${spec.name}: blurred window cannot keep walking or trigger gaze`);
  f.window.dispatchEvent(new Event('focus'));check(!f.viewer.walking&&f.viewer.menu.group.visible,`${spec.name}: focus return requires a fresh deliberate action`);
  f.rectangle.width=640;f.rectangle.height=1200;f.screen.orientation.angle=90;f.screen.orientation.dispatchEvent(new Event('change'));
  check(f.size.x===640&&f.size.y===1200,`${spec.name}: rotation measures and resizes the real canvas`);near(f.camera.aspect,640/2/1200,`${spec.name}: per-eye aspect follows rotation`);
  check(!f.viewer.walking,`${spec.name}: screen rotation stops movement`);
  f.viewer.exit();
  check(f.camera.position.equals(original.position)&&f.camera.quaternion.equals(original.quaternion),`${spec.name}: exit restores the desktop camera pose`);
  near(f.camera.fov,original.fov,`${spec.name}: exit restores desktop FOV`);near(f.camera.aspect,original.aspect,`${spec.name}: exit restores desktop aspect`);
  check(f.size.equals(original.size)&&f.viewport.equals(original.viewport)&&f.scissor.equals(original.scissor)&&f.renderer.xr.enabled,`${spec.name}: exit restores size, viewport, scissor and XR renderer state`);
  check(f.scene.children.length===1&&f.viewer.listeners.length===0,`${spec.name}: no phone menu or sensor listeners remain`);
 }finally{f.viewer.destroy();}

 const g=fixture('granted');try{
  check(await g.viewer.enter()&&g.permissions()===1,`${spec.name}: actual embedded permission API is requested once`);
  check(g.viewer.getStatus().sensor==='waiting',`${spec.name}: granted permission is not reported as active sensor data`);
  g.orientation();g.tick();check(g.viewer.getStatus().sensor==='ready',`${spec.name}: finite orientation event activates gyro mode`);
  g.viewer.perform('walk');g.tick(2);check(g.moves.length>0,`${spec.name}: valid sensor pose can drive approved movement`);
  const n=g.moves.length;g.advance(1600);g.tick();check(!g.viewer.walking&&g.moves.length===n&&g.viewer.getStatus().sensor==='lost',`${spec.name}: stale gyro stops virtual movement`);
  g.orientation(null,90,0);g.tick();check(!g.viewer.walking&&g.moves.length===n,`${spec.name}: null orientation cannot resume movement`);
  g.window.dispatchEvent(new Event('blur'));g.orientation();g.tick(80);check(!g.viewer.walking&&g.moves.length===n,`${spec.name}: fresh sensor events cannot bypass lost focus`);
  g.document.hidden=true;g.document.dispatchEvent(new Event('visibilitychange'));g.tick();check(!g.viewer.walking,`${spec.name}: hidden document cancels movement`);
 }finally{g.viewer.destroy();}
 const denied=fixture('denied');try{check(await denied.viewer.enter()&&denied.viewer.getStatus().mode==='touch'&&denied.viewer.getStatus().sensor==='denied',`${spec.name}: denied gyro is explicitly a touch fallback`);}finally{denied.viewer.destroy();}
}
console.log(`PASS phone VR standalone: ${checks} assertions; actual code from both built packs, distinct stereo cameras, offline closure, real gaze transitions, orientation/focus/resize stops and renderer restoration. No Android hardware or optical validation implied.`);
