import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {SceneAudio} from '../src/frontend/runtime/SceneAudio.js';
import {BuildingStore} from '../src/frontend/designer/building-model.js';
import {sampleProject} from '../src/frontend/designer/model.js';

let checks=0;const check=(value,label)=>{assert.ok(value,label);checks++;};
const beforeDocument=globalThis.document,events=new Map();globalThis.document={hidden:false,addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:(name,fn)=>{if(events.get(name)===fn)events.delete(name);}};
const engine={enabled:false,paused:false,volume:.45,effects:[],poses:[],getState(){return {enabled:this.enabled,paused:this.paused,active:this.enabled&&!this.paused,supported:true,volume:this.volume};},async setEnabled(value){this.enabled=value;return true;},setVolume(value){this.volume=value;return true;},suspend(value){this.paused=value;return Promise.resolve(true);},effect(kind,position,options){if(this.getState().active)this.effects.push({kind,position,options});},setListener(position,forward,up){this.poses.push({position,forward,up});},destroy(){this.destroyed=true;}};
const store=new BuildingStore(sampleProject()),view={building:store.building,allFloors:true,camera:new THREE.PerspectiveCamera(),walk:{active:false},options:{}};
const audio=new SceneAudio(view,{engine});
try{
 audio.update();check(!engine.enabled&&engine.poses.length===0,'Scene audio never unlocks from drawing');
 await audio.setEnabled(true);check(engine.enabled&&engine.effects.length===0,'Explicit enable establishes a silent state baseline');
 store.execute({type:'toggleOpening',id:'door-1'});view.building=store.building;audio.update();check(engine.effects.at(-1).kind==='door','Actual native door transition generates door audio');
 const count=engine.effects.length;audio.update();check(engine.effects.length===count,'Drawing the same state does not replay an effect');
 store.execute({type:'openingStyle',id:'door-1',styleId:'door-glass-sash'});view.building=store.building;audio.update();store.execute({type:'toggleOpening',id:'door-1'});view.building=store.building;audio.update();check(engine.effects.at(-1).kind==='slide','Sliding native opening shares the sliding sound');
 const pose=engine.poses.at(-1);check(new THREE.Vector3(...pose.forward).distanceTo(new THREE.Vector3(0,0,-1))<1e-9,'Listener follows actual camera orientation');
 view.walk={active:true,body:{x:0,y:1.65,z:0}};audio.update();
 for(let i=0;i<7;i++){view.walk.body={x:(i+1)*.1,y:1.65,z:0};audio.update();}
 check(engine.effects.filter(e=>e.kind==='step').length===1,'Only accumulated body translation creates a footstep');
 const steps=engine.effects.length;for(let i=0;i<10;i++)audio.update();check(engine.effects.length===steps,'Stationary or blocked body creates no footsteps');
 view.walk.body={x:20,y:4.95,z:0};audio.update();check(engine.effects.length===steps,'Floor transfer or teleport does not synthesize a step');
 document.hidden=true;events.get('visibilitychange')();check(engine.paused,'Hidden document pauses audio without requiring a new render frame');
 document.hidden=false;events.get('visibilitychange')();check(!engine.paused,'Visible document resumes the enabled engine');
 const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2);audio.updateXR({position:new THREE.Vector3(2,4.95,3),quaternion:q,travel:.7});
 check(engine.poses.at(-1).forward[0]<-.999,'XR listener uses head-world orientation');check(engine.effects.at(-1).position[1]>3,'XR footsteps use their current floor rather than y=0');
 audio.updateXR({visible:false});check(engine.paused,'Hidden XR session pauses all spatial sources');
 await audio.setEnabled(false);check(!engine.enabled,'Mute is explicit and does not queue old events');
 check(audio.setVolume(.2)&&engine.volume===.2,'Volume can change without enabling');
 audio.destroy();audio.destroy();check(engine.destroyed&&events.size===0,'Audio cleanup removes its own visibility listener');
 console.log(`PASS scene audio: ${checks} assertions; common native state transitions, actual travel cadence, world listener/floor, user-gesture unlock, hidden/XR pause and cleanup.`);
}finally{audio.destroy();if(beforeDocument===undefined)delete globalThis.document;else globalThis.document=beforeDocument;}
