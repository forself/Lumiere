import * as THREE from '../../../node_modules/three/build/three.module.js';
import {SceneSound} from './SceneSound.js';
import {floorElevation} from '../designer/building-model.js';
import {wallFrame} from '../designer/model.js';
import {openingStyle} from '../designer/openings.js';

// One audio implementation for authored scenes, tours and standalone pages.
// Only known state changes are sonified; a sink model does not imply running water.
export class SceneAudio {
 constructor(view,{engine=null}={}){
  this.view=view;this.engine=engine||new SceneSound({onChange:state=>view.options?.onSoundChange?.(state)});
  this.states=new Map();this.lastBody=null;this.travel=0;this.disposed=false;this.paused=null;
  this.forward=new THREE.Vector3();this.up=new THREE.Vector3();this.quaternion=new THREE.Quaternion();
  this.visibility=()=>this.update();globalThis.document?.addEventListener?.('visibilitychange',this.visibility);
 }
 getState(){return this.engine.getState();}
 resetTravel(){this.lastBody=null;this.travel=0;}
 async setEnabled(value){
  if(this.disposed||typeof value!=='boolean')return false;
  this.resetTravel();this.syncStates(false);const accepted=await this.engine.setEnabled(value);
  if(this.disposed)return false;this.update();const state=this.getState();return accepted||Boolean(value&&state.enabled&&state.paused);
 }
 setVolume(value){if(this.disposed||!Number.isFinite(value)||value<0||value>1)return false;return this.engine.setVolume(value);}
 setPaused(value){if(this.paused!==value){this.paused=value;this.resetTravel();this.engine.suspend(value);}}
 listener(position,quaternion){
  this.forward.set(0,0,-1).applyQuaternion(quaternion);this.up.set(0,1,0).applyQuaternion(quaternion);
  this.engine.setListener(position.toArray(),this.forward.toArray(),this.up.toArray());
 }
 approvedTravel(distance,position){
  if(!this.getState().active||!Number.isFinite(distance)||distance<=0){if(!this.getState().active)this.travel=0;return;}
  this.travel+=distance;if(this.travel>=.62){this.travel%=.62;this.engine.effect('step',[position.x,position.y-1.65+.04,position.z]);}
 }
 syncStates(play=this.getState().active){
  const building=this.view.building;if(!building?.levels)return;
  const next=new Map(),offset=this.view.allFloors||this.view.walk?.active?0:floorElevation(building,building.activeLevelId);
  for(const level of building.levels){
   const elevation=floorElevation(building,level.id)-offset;
   for(const opening of level.design.openings){
    const key=level.id+'/opening/'+opening.id,value=Boolean(opening.open),previous=this.states.get(key);next.set(key,value);
    if(play&&previous!==undefined&&previous!==value){const wall=level.design.walls.find(w=>w.id===opening.wallId);if(!wall)continue;const f=wallFrame(level.design,wall),motion=openingStyle(opening).motion;
     this.engine.effect(['slide','sash','double-slide','rollup'].includes(motion)?'slide':'door',[f.a.x+f.dx*f.length*opening.at,elevation+opening.sill+opening.height/2,f.a.z+f.dz*f.length*opening.at],{open:value});}
   }
   for(const object of level.design.objects){
    if(typeof object.deviceState?.power!=='boolean')continue;
    const key=level.id+'/device/'+object.id,value=object.deviceState.power,previous=this.states.get(key);next.set(key,value);
    if(play&&previous!==undefined&&previous!==value)this.engine.effect('switch',[object.x,elevation+object.elevation+object.height/2,object.z],{open:value});
   }
  }
  this.states=next;
 }
 update(){
  if(this.disposed)return;
  if(this.view.headset?.ownsFrames)return;
  this.setPaused(Boolean(globalThis.document?.hidden));
  const state=this.getState();this.syncStates(state.active);
  if(!state.enabled||this.paused||!this.view.camera)return;
  this.view.camera.getWorldQuaternion(this.quaternion);this.listener(this.view.camera.position,this.quaternion);
  const body=this.view.walk?.active&&this.view.walk.body;
  if(!body){this.resetTravel();return;}
  if(this.lastBody){const distance=Math.hypot(body.x-this.lastBody.x,body.z-this.lastBody.z),rise=Math.abs(body.y-this.lastBody.y);
   // Per-frame walking is bounded. A new placement / floor transfer resets cadence.
   if(distance<=.4&&rise<=.4)this.approvedTravel(distance,body);else this.travel=0;}
  this.lastBody={x:body.x,y:body.y,z:body.z};
 }
 updateXR({position,quaternion,travel=0,visible=true}={}){
  if(this.disposed)return;this.setPaused(Boolean(globalThis.document?.hidden||!visible));this.syncStates(this.getState().active);
  if(!position||!quaternion||this.paused||!this.getState().enabled)return;
  this.listener(position,quaternion);this.approvedTravel(travel,position);
 }
 destroy(){if(this.disposed)return;this.disposed=true;globalThis.document?.removeEventListener?.('visibilitychange',this.visibility);this.engine.destroy();this.states.clear();this.resetTravel();}
}
export default SceneAudio;
