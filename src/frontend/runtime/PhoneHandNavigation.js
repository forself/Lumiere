import * as THREE from '../../../node_modules/three/build/three.module.js';

// Keep the same capture-age ceiling as PhoneCameraHands. A result accepted by
// its 450ms gate must not be rejected on arrival by a shorter navigation gate.
const MAX_CAMERA_SAMPLE_AGE_MS=450;

/** Camera-image cursor and estimated finger direction; never a metric hand pose. */
export class PhoneHandNavigation {
 constructor({now=()=>performance.now(),onPalm,onAction,onProgress,onTeleport,onMove}={}){Object.assign(this,{now,onPalm,onAction,onProgress,onTeleport,onMove});this.enabled=false;this.sample=null;this.fistLatched=false;this.neutralRequired=false;this.reset();}
 reset(){this.sample=null;this.hand=null;this.gesture=null;this.dwell=null;this.elapsed=0;this.palmShown=false;this.ray=null;this.lastTeleportStamp=null;this.onProgress?.(null,0);}
 setEnabled(value){this.enabled=!!value;this.reset();this.fistLatched=false;this.neutralRequired=false;}
 lose(){if(this.gesture==='point'||this.gesture==='fist')this.neutralRequired=true;this.reset();}
 receive(sample){
  if(!this.enabled)return;
  if(!sample?.active||!['palm','fist','point'].includes(sample.gesture)){if(sample?.tracking){this.sample=null;this.dwell=null;this.elapsed=0;this.onProgress?.(null,0);}else this.lose();return;}
  if(!Number.isFinite(sample.timestamp)||!Number.isFinite(sample.pointer?.x)||!Number.isFinite(sample.pointer?.y)||sample.pointer.x<0||sample.pointer.x>1||sample.pointer.y<0||sample.pointer.y>1){this.lose();return;}
  if(this.hand!==sample.handedness||this.gesture!==sample.gesture){this.dwell=null;this.elapsed=0;this.palmShown=false;this.onProgress?.(null,0);}
  this.hand=sample.handedness;this.gesture=sample.gesture;this.sample=sample;
  if(sample.gesture!=='fist')this.fistLatched=false;
  if(sample.gesture==='palm')this.neutralRequired=false;
 }
 update(dt,{camera,menu,safe=true}={}){
  if(!this.enabled)return {consumed:false,tracking:false};
  const delta=THREE.MathUtils.clamp(Number.isFinite(dt)?dt:0,0,.05),sample=this.sample;
  if(!safe||!sample||this.now()-sample.timestamp>MAX_CAMERA_SAMPLE_AGE_MS||this.now()<sample.timestamp-50){if(sample)this.lose();return {consumed:true,tracking:false};}
  camera.updateWorldMatrix(true,false);
  const cast=new THREE.Raycaster();cast.setFromCamera(new THREE.Vector2(sample.pointer.x*2-1,1-sample.pointer.y*2),camera);this.ray=cast.ray.clone();
  if(sample.gesture==='palm'){
   if(!this.palmShown){this.palmShown=true;this.onPalm?.();}
   this.onProgress?.(null,0);return {consumed:true,tracking:true,ray:this.ray};
  }
  if(this.neutralRequired){this.onProgress?.(null,0);return {consumed:true,tracking:true,ray:this.ray,needsPalm:true};}
  const hit=menu?.hit(this.ray),panel=!!hit;
  if(sample.gesture==='fist'){
   if(panel){
    const id=hit.id;if(!id||this.fistLatched){this.dwell=null;this.elapsed=0;this.onProgress?.(null,0);}
    else{if(id!==this.dwell){this.dwell=id;this.elapsed=0;}this.elapsed+=delta;this.onProgress?.(id,this.elapsed/3);if(this.elapsed>=3-1e-7){this.fistLatched=true;this.onAction?.(id);}}
   }else{this.dwell=null;this.elapsed=0;this.onProgress?.(null,0);if(!this.fistLatched&&this.lastTeleportStamp!==sample.timestamp){this.lastTeleportStamp=sample.timestamp;if(this.onTeleport?.(this.ray.clone())===true)this.fistLatched=true;}}
  }else if(sample.gesture==='point'){
   this.dwell=null;this.elapsed=0;this.onProgress?.(null,0);
   const direction=sample.pointDirection;
   if(!panel&&direction&&[direction.x,direction.y,direction.z].every(Number.isFinite)){
    const local=new THREE.Vector3(direction.x,direction.y,direction.z);if(local.length()>.5){local.normalize().applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));local.y=0;if(local.length()>.15&&delta>0)this.onMove?.(local.normalize(),.8*delta);}
   }
  }
  return {consumed:true,tracking:true,ray:this.ray};
 }
}
