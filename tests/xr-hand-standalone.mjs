import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as vm from 'node:vm';
import {moduleReferences,rewriteModule,MODULE_PREFIX} from '../scripts/build-standalone-runtime.mjs';

assert.equal(typeof vm.SourceTextModule,'function','Run with node --experimental-vm-modules tests/xr-hand-standalone.mjs');
let checks=0;
const check=(value,label)=>{assert.ok(value,label);checks++;};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const root=new URL('../',import.meta.url);
const shared=['src/frontend/runtime/XRHandInput.js','src/frontend/runtime/XRHandMenu.js'];

// This fake supplies the DOM canvas surface used to paint a world-space menu.
// It does not simulate WebGL, joint recognition, browser permissions or hardware.
function canvas(){
 const gradient={addColorStop(){}};
 const context=new Proxy({measureText:text=>({width:String(text).length*12}),createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get:(object,key)=>key in object?object[key]:()=>{},set:(object,key,value)=>(object[key]=value,true)});
 return {width:1024,height:1024,getContext:()=>context};
}
class Session extends EventTarget{
 constructor(){super();this.visibilityState='visible';this.inputSources=[];this.ends=0;}
 async end(){if(!this.ends++){this.dispatchEvent(new Event('end'));}}
}

for(const spec of [
 {name:'native',file:'src/frontend/tour/standalone-runtime.json',consumer:'src/frontend/tour/TourHeadset.js',exported:'TourHeadset'},
 {name:'rich',file:'src/frontend/runtime/scene-document-runtime.json',consumer:'src/frontend/runtime/SceneNavigation.js',exported:'SceneNavigation'},
]){
 const manifest=JSON.parse(await readFile(new URL(spec.file,root),'utf8'));
 const byId=new Map(manifest.modules.map(module=>[module.id,module]));
 check(byId.size===manifest.modules.length,`${spec.name}: embedded module IDs are unique`);
 for(const path of [...shared,spec.consumer]){
  const matches=manifest.modules.filter(module=>module.path===path);
  check(matches.length===1,`${spec.name}: embeds ${path} exactly once`);
  const module=matches[0],original=await readFile(new URL(path,root));
  check(module.id===MODULE_PREFIX+path,`${spec.name}: canonical module ID for ${path}`);
  check(module.sha256===digest(original)&&manifest.sourceHashes[path]===digest(original),`${spec.name}: current source hash for ${path}`);
  const source=original.toString('utf8');
  check(module.source===rewriteModule(source,moduleReferences(source,path),path),`${spec.name}: actual embedded code matches current ${path}`);
 }
 for(const module of manifest.modules){
  for(const ref of moduleReferences(module.source,module.path)){
   check(ref.specifier.startsWith(MODULE_PREFIX)&&byId.has(ref.specifier),`${spec.name}: closed offline dependency ${module.path} -> ${ref.specifier}`);
  }
 }

 const requests=[],sessions=[],system=new EventTarget();
 system.isSessionSupported=async mode=>mode==='immersive-vr';
 system.requestSession=async(mode,options)=>{requests.push({mode,options});const session=new Session();sessions.push(session);return session;};
 const context=vm.createContext({console,performance,EventTarget,Event,DOMException,URL,Blob,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask,isSecureContext:true,navigator:{xr:system},document:{createElement:canvas,createElementNS:canvas},cancelAnimationFrame(){},requestAnimationFrame:()=>0});
 const instances=new Map();
 const embedded=id=>{
  if(instances.has(id))return instances.get(id);
  const module=byId.get(id);assert.ok(module,`${spec.name}: VM import is embedded: ${id}`);
  const instance=new vm.SourceTextModule(module.source,{context,identifier:id});
  instances.set(id,instance);return instance;
 };
 const entry=embedded(MODULE_PREFIX+spec.consumer);
 await entry.link(id=>embedded(id));await entry.evaluate();
 const THREE=embedded(MODULE_PREFIX+'node_modules/three/build/three.module.js').namespace;
 const HandInput=embedded(MODULE_PREFIX+shared[0]).namespace.XRHandInput;
 const Consumer=entry.namespace[spec.exported];
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),reference=new EventTarget(),xr=new THREE.EventDispatcher(),controllers=[new THREE.Group(),new THREE.Group()];
 Object.assign(xr,{getController:index=>controllers[index],getReferenceSpace:()=>reference,setReferenceSpaceType(){},setFramebufferScaleFactor(){},setFoveation(){},async setSession(session){this.isPresenting=Boolean(session);this.session=session;if(session)session.addEventListener('end',()=>{this.isPresenting=false;this.session=null;this.dispatchEvent({type:'sessionend'});});}});
 const renderer={xr,setAnimationLoop(fn){this.loop=fn;},render(){}};
 let consumer;
 if(spec.name==='rich'){
  const host={scene,renderer,perspectiveCamera:camera,camera,options:{},prepareVR:()=>({position:new THREE.Vector3(0,1.65,0),yaw:0}),restoreVR(){},floorAt:()=>0,canStand:()=>true,isHeadPoseSafe:()=>true,pickRayHit:()=>null,activateObject(){},getSoundState:()=>({enabled:false})};
  consumer=new Consumer(host,{xrSystem:system,secureContext:true});
  await consumer.detect();await consumer.enter();
  check(consumer.presenting,`${spec.name}: actual packaged consumer starts a controller-only session`);
 }else{
  const view={scene,renderer,camera,building:{activeLevelId:'ground'},design:{group:new THREE.Group()},controls:{enabled:true,target:new THREE.Vector3()},walk:{active:true,keys:new Set(),body:{x:0,y:1.65,z:0},yaw:0},options:{},frame(){},resize(){},prepareSceneForXR(){},resolveXRMove:(point,dx,dz)=>({...point,x:point.x+dx,z:point.z+dz})};
  consumer=new Consumer(view,()=>{});
  await consumer.refreshSupport();await consumer.enter();
  check(consumer.state==='active',`${spec.name}: actual packaged consumer starts a controller-only session`);
 }
 const hand=Object.values(consumer).find(value=>value instanceof HandInput);
 check(Boolean(hand),`${spec.name}: consumer constructs the embedded shared XRHandInput class`);
 let instancesDisposed=0;hand.jointMesh?.addEventListener('dispose',()=>instancesDisposed++);
 check(requests.length===1&&requests[0].mode==='immersive-vr',`${spec.name}: actual requestSession called once in immersive-vr`);
 const options=requests[0].options;
 check(options.requiredFeatures?.includes('local-floor'),`${spec.name}: actual request requires local-floor`);
 check(options.optionalFeatures?.includes('hand-tracking'),`${spec.name}: actual request asks for optional hand-tracking`);
 check(!options.requiredFeatures?.includes('hand-tracking'),`${spec.name}: controller-only devices remain supported`);
 await consumer.destroy();await Promise.resolve();
 check(sessions[0].ends===1,`${spec.name}: packaged lifecycle ends the session exactly once`);
 check(hand.disposed||hand.menu?.group.parent===null,`${spec.name}: packaged lifecycle releases the shared hand menu`);
 check(instancesDisposed===1,`${spec.name}: packaged lifecycle disposes hand instance GPU buffers exactly once`);
}
console.log(`PASS XR hand standalone: ${checks} assertions; both built packs execute their actual XR consumer with shared hand input, optional hand-tracking and a closed offline module graph. No hardware test implied.`);
