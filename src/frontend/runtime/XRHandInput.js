import * as THREE from '../../../node_modules/three/build/three.module.js';
import {XRHandMenu} from './XRHandMenu.js';

const FINGERS=['index-finger','middle-finger','ring-finger','pinky-finger'];
const PARTS=['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'];
const JOINTS=['wrist','thumb-metacarpal','thumb-phalanx-proximal','thumb-phalanx-distal','thumb-tip',...FINGERS.flatMap(f=>PARTS.map(part=>f+'-'+part))];
const BONES=[['wrist','thumb-metacarpal'],['thumb-metacarpal','thumb-phalanx-proximal'],['thumb-phalanx-proximal','thumb-phalanx-distal'],['thumb-phalanx-distal','thumb-tip'],...FINGERS.flatMap(f=>[['wrist',f+'-metacarpal'],...PARTS.slice(0,-1).map((part,i)=>[f+'-'+part,f+'-'+PARTS[i+1]])])];
const finite=v=>v&&['x','y','z'].every(k=>Number.isFinite(v[k]));
const quaternion=q=>q&&['x','y','z','w'].every(k=>Number.isFinite(q[k]));
const clampDt=dt=>THREE.MathUtils.clamp(Number.isFinite(dt)?dt:0,0,.05);

// Joint-chain ratios and bend angles are independent of hand size.
export function classifyHand(joints){
 const wrist=joints.get('wrist');if(!wrist)return null;const states=[];
 for(const finger of FINGERS){
  const points=PARTS.slice(1).map(part=>joints.get(finger+'-'+part));if(points.some(p=>!p))return null;
  const [base,middle,distal,tip]=points,segments=[middle.clone().sub(base),distal.clone().sub(middle),tip.clone().sub(distal)],length=segments.reduce((n,v)=>n+v.length(),0);if(length<1e-6||segments.some(v=>v.length()<1e-7))return null;
  const ratio=base.distanceTo(tip)/length,cos1=segments[0].clone().normalize().dot(segments[1].clone().normalize()),cos2=segments[1].clone().normalize().dot(segments[2].clone().normalize()),bend=Math.min(cos1,cos2),wristRatio=tip.distanceTo(wrist)/Math.max(1e-7,base.distanceTo(wrist));
  states.push(ratio>.88&&cos1>.75&&cos2>.7?'straight':(ratio<.78&&bend<.65||wristRatio<.95&&bend<.6)?'curled':'unknown');
 }
 if(states.every(s=>s==='straight'))return 'palm';if(states.every(s=>s==='curled'))return 'fist';if(states[0]==='straight'&&states.slice(1).every(s=>s==='curled'))return 'point';return 'unknown';
}

export class XRHandInput {
 constructor({scene,getMenuItems,onAction,pickTeleport,onTeleport,onMove}={}){
  this.scene=scene;this.getMenuItems=getMenuItems;this.onAction=onAction;this.pickTeleport=pickTeleport;this.onTeleport=onTeleport;this.onMove=onMove;this.menu=new XRHandMenu({scene});this.ray=new THREE.Ray();this.disposed=false;this.resources=[];
  this.visuals=new THREE.Group();this.visuals.name='裸手關節與指向';this.visuals.userData.xrHandUI=true;this.visuals.matrixAutoUpdate=false;scene?.add(this.visuals);
  const material=new THREE.MeshBasicMaterial({color:0x8ae4ee,depthTest:false,toneMapped:false}),sphere=new THREE.SphereGeometry(.006,6,4);this.jointMesh=new THREE.InstancedMesh(sphere,material,JOINTS.length);this.jointMesh.frustumCulled=false;this.jointMesh.renderOrder=1003;this.visuals.add(this.jointMesh);this.resources.push(this.jointMesh,sphere,material);
  const boneGeometry=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(BONES.length*6),3)),boneMaterial=new THREE.LineBasicMaterial({color:0x62c4dc,depthTest:false,toneMapped:false});this.bones=new THREE.LineSegments(boneGeometry,boneMaterial);this.bones.frustumCulled=false;this.bones.renderOrder=1003;this.visuals.add(this.bones);this.resources.push(boneGeometry,boneMaterial);
  const rayGeometry=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3)),rayMaterial=new THREE.LineBasicMaterial({color:0xffcc52,depthTest:false,toneMapped:false});this.beam=new THREE.Line(rayGeometry,rayMaterial);this.beam.frustumCulled=false;this.beam.renderOrder=1004;this.visuals.add(this.beam);this.resources.push(rayGeometry,rayMaterial);
  const ringGeometry=new THREE.RingGeometry(.105,.16,28),ringMaterial=new THREE.MeshBasicMaterial({color:0x73f5b3,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});this.target=new THREE.Mesh(ringGeometry,ringMaterial);this.target.rotation.x=-Math.PI/2;this.target.renderOrder=1004;this.visuals.add(this.target);this.resources.push(ringGeometry,ringMaterial);this.reset();
 }
 clearDwell(){this.dwellId=null;this.dwellTime=0;this.dwellFired=false;this.menu.setProgress(null,0);}
 clearGesture(){this.candidate=null;this.candidateTime=0;this.gesture=null;this.palmShown=false;this.fistLatched=false;this.clearDwell();}
 sample(source,frame,referenceSpace,rig){
  const joints=new Map(),poses=new Map();
  for(const name of JOINTS){let joint,pose;try{joint=source.hand.get(name);if(joint)pose=frame.getJointPose(joint,referenceSpace);}catch{}if(!finite(pose?.transform?.position))continue;const p=new THREE.Vector3().copy(pose.transform.position);if(rig)p.applyMatrix4(rig.matrixWorld);if(!finite(p))continue;joints.set(name,p);poses.set(name,pose);}
  const gesture=classifyHand(joints);return gesture?{source,joints,poses,gesture}:null;
 }
 aim(sample,frame,referenceSpace,rig){
  let pose;try{if(sample.source.targetRaySpace)pose=frame.getPose?.(sample.source.targetRaySpace,referenceSpace);}catch{}
  if(!finite(pose?.transform?.position)||!quaternion(pose?.transform?.orientation))pose=sample.poses.get('wrist');if(!finite(pose?.transform?.position)||!quaternion(pose?.transform?.orientation))return false;
  this.ray.origin.copy(pose.transform.position);this.ray.direction.set(0,0,-1).applyQuaternion(new THREE.Quaternion().copy(pose.transform.orientation));if(rig){this.ray.origin.applyMatrix4(rig.matrixWorld);this.ray.direction.transformDirection(rig.matrixWorld);}this.ray.direction.normalize();return finite(this.ray.origin)&&finite(this.ray.direction)&&this.ray.direction.lengthSq()>.99;
 }
 drawHand(sample){
  this.scene?.updateWorldMatrix?.(true,false);this.visuals.matrix.copy(this.scene?.matrixWorld||new THREE.Matrix4()).invert();this.visuals.matrixWorldNeedsUpdate=true;this.visuals.visible=true;
  let count=0;const matrix=new THREE.Matrix4();for(const point of sample.joints.values()){matrix.makeTranslation(point.x,point.y,point.z);this.jointMesh.setMatrixAt(count++,matrix);}this.jointMesh.count=count;this.jointMesh.instanceMatrix.needsUpdate=true;
  const data=this.bones.geometry.attributes.position.array;let segment=0;for(const [a,b] of BONES){const first=sample.joints.get(a),second=sample.joints.get(b);if(!first||!second)continue;first.toArray(data,segment*6);second.toArray(data,segment*6+3);segment++;}this.bones.geometry.setDrawRange(0,segment*2);this.bones.geometry.attributes.position.needsUpdate=true;
 }
 drawRay(end,color){const data=this.beam.geometry.attributes.position.array;this.ray.origin.toArray(data,0);end.toArray(data,3);this.beam.geometry.attributes.position.needsUpdate=true;this.beam.material.color.set(color);this.beam.visible=true;}
 call(callback,...args){try{return callback?.(...args);}catch(error){this.lastError=String(error?.message||error);return false;}}
 update({dt,frame,referenceSpace,session,rig,headPosition,headQuaternion,safe}={}){
  if(this.disposed)return {active:false};if(safe!==true||session?.visibilityState!=='visible'||!frame?.getJointPose||!referenceSpace||!finite(headPosition)||!quaternion(headQuaternion)){this.reset();return {active:false};}
  rig?.updateWorldMatrix?.(true,false);const sources=Array.from(session.inputSources||[]).filter(source=>source?.hand?.get).sort((a,b)=>(a.handedness==='right'?0:a.handedness==='left'?1:2)-(b.handedness==='right'?0:b.handedness==='left'?1:2));let sample;
  for(const source of sources){sample=this.sample(source,frame,referenceSpace,rig);if(sample)break;}if(!sample){this.reset();return {active:false};}if(this.source!==sample.source){this.reset();this.source=sample.source;}
  const delta=clampDt(dt),raw=sample.gesture;this.drawHand(sample);this.target.visible=false;this.beam.visible=false;
  if(raw!==this.candidate){this.candidate=raw;this.candidateTime=0;this.gesture=null;this.palmShown=false;this.clearDwell();}else this.candidateTime+=delta;if(this.candidateTime>=.15-1e-7)this.gesture=raw;
  if(raw!=='fist')this.clearDwell();if(this.gesture&&this.gesture!=='fist')this.fistLatched=false;
  if(this.gesture==='palm'&&!this.palmShown){this.palmShown=true;const position=new THREE.Vector3().copy(headPosition).add(new THREE.Vector3(0,-.1,-1.3).applyQuaternion(new THREE.Quaternion().copy(headQuaternion))),items=this.call(this.getMenuItems)||[];this.menu.show(items,position,new THREE.Quaternion().copy(headQuaternion));}
  let aiming;
  if(raw==='point'){const distal=sample.joints.get('index-finger-phalanx-distal'),tip=sample.joints.get('index-finger-tip');this.ray.origin.copy(tip);this.ray.direction.copy(tip).sub(distal);aiming=this.ray.direction.lengthSq()>1e-10;if(aiming)this.ray.direction.normalize();}
  else aiming=this.aim(sample,frame,referenceSpace,rig);
  if(!aiming){this.clearDwell();return {active:true};}const hit=this.menu.hit(this.ray),end=hit.point||this.ray.at(2.5,new THREE.Vector3());this.drawRay(end,this.gesture==='point'?0x7aefbd:0xffcc52);
  if(this.gesture==='fist'&&raw==='fist'){
   if(hit.panel){if(hit.item){
    if(this.fistLatched){if(this.dwellId!==hit.item){this.clearDwell();this.menu.setProgress(hit.item,0);}return {active:true};}
    if(this.dwellId!==hit.item){this.clearDwell();this.dwellId=hit.item;}else this.dwellTime+=delta;this.menu.setProgress(hit.item,this.dwellTime/3);if(this.dwellTime>=3-1e-7&&!this.dwellFired){this.dwellFired=true;this.fistLatched=true;if(hit.item==='close')this.menu.hide();else this.call(this.onAction,hit.item);}}else this.clearDwell();return {active:true};}
   this.clearDwell();const picked=this.call(this.pickTeleport,this.ray);if(finite(picked)){const point=new THREE.Vector3().copy(picked);if(picked.levelId!==undefined)point.levelId=picked.levelId;this.target.position.copy(point).add(new THREE.Vector3(0,.025,0));this.target.visible=true;this.drawRay(point,0x73f5b3);if(!this.fistLatched){this.fistLatched=true;this.call(this.onTeleport,point);}}
  }else if(this.gesture==='point'&&raw==='point'&&!hit.panel){const direction=this.ray.direction.clone();direction.y=0;if(direction.length()>.15&&delta>0)this.call(this.onMove,direction.normalize(),.8*delta);}
  return {active:true};
 }
 reset(){this.source=null;this.clearGesture();this.menu.hide();this.visuals.visible=false;this.beam.visible=false;this.target.visible=false;}
 destroy(){if(this.disposed)return;this.reset();this.disposed=true;this.menu.destroy();this.visuals.removeFromParent();this.resources.forEach(resource=>resource.dispose());this.resources=[];this.visuals.clear();}
}
