import * as THREE from '../../node_modules/three/build/three.module.js';

// Synthetic anatomical chains for tests/demonstrations, never a claimed device capture.
export function makeHandSource({gesture='palm',handedness='right',position=[.2,1.25,-.35],quaternion=[0,0,0,1],scale=1,thumb=true}={}){
 const source={handedness,targetRayMode:'tracked-pointer',hand:new Map(),poses:new Map(),tracked:true,gesture,position:new THREE.Vector3().fromArray(position),rotation:new THREE.Quaternion().fromArray(quaternion),scale,thumb};
 source.targetRaySpace={source};source.rayPose=null;
 source.setRay=(origin,direction)=>{const p=origin.isVector3?origin:new THREE.Vector3(...origin),d=direction.isVector3?direction:new THREE.Vector3(...direction);source.rayPose={transform:{position:{x:p.x,y:p.y,z:p.z},orientation:new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),d.clone().normalize())}};return source;};
 source.setGesture=value=>{
  source.gesture=value;const points=new Map([['wrist',new THREE.Vector3()]]),fingers=['index-finger','middle-finger','ring-finger','pinky-finger'],parts=['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'];
  fingers.forEach((finger,i)=>{const x=(i-1.5)*.02,straight=value==='palm'||value==='point'&&i===0||value==='unknown'&&i===1;
   const chain=straight?[[x*.5,0,-.02],[x,0,-.045],[x,0,-.075],[x,0,-.097],[x,0,-.117]]:[[x*.5,0,-.02],[x,0,-.045],[x,-.014,-.067],[x,-.032,-.05],[x,-.022,-.027]];parts.forEach((part,index)=>points.set(finger+'-'+part,new THREE.Vector3(...chain[index])));});
  if(source.thumb)for(const [i,part]of ['metacarpal','phalanx-proximal','phalanx-distal','tip'].entries())points.set('thumb-'+part,new THREE.Vector3(-.035-i*.014,.004,-.015-i*.008));
  source.poses.clear();for(const [name,point]of points){point.multiplyScalar(source.scale).applyQuaternion(source.rotation).add(source.position);if(!source.hand.has(name))source.hand.set(name,{jointName:name,source});source.poses.set(name,{transform:{position:{x:point.x,y:point.y,z:point.z},orientation:source.rotation.clone()},radius:.006*source.scale});}return source;
 };
 source.setGesture(gesture);return source;
}
export function createHandFrame(){return {
 getJointPose(joint){const source=joint?.source;return source?.tracked?source.poses.get(joint.jointName)||null:null;},
 getPose(space){return space?.source?.tracked?space.source.rayPose:null;}
};}
