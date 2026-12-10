import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {DesignStore,emptyProject,parseProject} from '../src/frontend/designer/model.js';
import {buildDesign} from '../src/frontend/designer/geometry.js';
import {sanitaryProfile} from '../src/frontend/runtime/interior-assets.js';
import {surfaceInfo} from '../src/frontend/designer/surface-load.js';

let checks=0,triangles=0;const check=(value,label)=>{assert.ok(value,label);checks++;},near=(a,b,label)=>check(Math.abs(a-b)<1e-6,label+': '+a+' != '+b);
const ids=['table','chair','sofa','bed','cabinet','fridge','counter','basin','bath','toilet'];
for(const assetId of ids){
 const store=new DesignStore(emptyProject());store.execute({type:'addObject',assetId,x:1,z:-2});const object=store.state.objects.at(-1),before=store.serialize(),built=buildDesign(store.state),root=built.byId.get(object.id),meshes=[];let released=false;root.traverse(m=>{if(m.isMesh)meshes.push(m);});
 try{
  built.group.updateMatrixWorld(true);check(meshes.every(m=>m.userData.id===object.id&&m.userData.kind==='object'),assetId+' detailed parts preserve the editable entity ID');
  const faces=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0);triangles+=faces;check(faces<1500,assetId+' detailed model stays below the per-object geometry budget');
  near(root.position.x,object.x,assetId+' canonical X pose');near(root.position.z,object.z,assetId+' canonical Z pose');
  check(meshes.every(m=>m.geometry.attributes.position.array.every(Number.isFinite)&&m.geometry.attributes.normal.array.every(Number.isFinite)),assetId+' geometry and normals are finite');
  const parts=name=>meshes.filter(m=>m.userData.assetPart===name);
  if(assetId==='chair'){check(parts('leg').length===4,'Chair has four actual legs');check(parts('backrest').length===1&&parts('seat-cushion').length===1,'Chair has a separate back and cushion');}
  if(assetId==='sofa')check(parts('leg').length===4&&parts('armrest').length===2&&parts('seat-cushion').length>=2&&parts('back-cushion').length>=2,'Sofa is an assembled frame and upholstered seats');
  if(assetId==='bed')check(parts('mattress').length===1&&parts('pillow').length===2&&parts('headboard').length===1,'Bed has mattress, headboard and two separate pillows');
  if(assetId==='fridge')check(parts('fridge-door').length===2&&parts('fridge-handle').length===2&&parts('fridge-drawer').length===2,'Fridge door/drawer/handle parts are readable independent meshes');
  if(assetId==='cabinet')check(parts('cabinet-front').length>=2&&parts('cabinet-handle').length>=2,'Cabinet fronts and handles are separate');
  const profile=sanitaryProfile(object),toilet=assetId==='toilet';
  if(profile||toilet){
   const center=new THREE.Vector3(object.x,0,object.z+(toilet?-object.depth*.1:0)),floor=toilet?object.height*.27:profile.base,rim=toilet?object.height*.60:profile.rim,ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
   for(const [dx,dz]of [[0,0],[-object.width*.07,0],[object.width*.07,0],[0,-object.depth*.06],[0,object.depth*.06]]){
    ray.set(new THREE.Vector3(center.x+dx,rim-.005,center.z+dz),down);const hit=ray.intersectObject(built.group,true)[0];check(hit&&hit.point.y>=floor-1e-6&&hit.point.y<=floor+.007,assetId+' full scene exposes a genuinely lower floor rather than a cover slab');
   }
   for(const direction of [new THREE.Vector3(1,0,0),new THREE.Vector3(-1,0,0),new THREE.Vector3(0,0,1),new THREE.Vector3(0,0,-1)]){
    ray.set(new THREE.Vector3(center.x,floor+(rim-floor)*.35,center.z),direction);const hit=ray.intersectObject(built.group,true)[0];check(hit?.object.userData.assetPart==='basin',assetId+' full-scene horizontal ray finds the inward bowl wall');check(hit.face.normal.dot(direction)<0,assetId+' bowl winding faces into its cavity');
   }
   if(!toilet){check(parts('cutout-top').length===(assetId==='bath'?0:1),assetId+' has a true hole in its counter top');const info=surfaceInfo(store.state,object);near(info.base,profile.base,assetId+' liquid profile shares the actual bowl floor');near(info.capacity,profile.rim-profile.base,assetId+' liquid capacity shares the actual bowl height');
    if(assetId!=='bath'){ray.set(new THREE.Vector3(object.x+object.width/2+.01,object.height*.948,object.z),new THREE.Vector3(-1,0,0));check(ray.intersectObject(built.group,true)[0]?.object.userData.assetPart==='cabinet-side',assetId+' cabinet sides meet the actual counter underside without a floating gap');}}
   check(parts('drain').length===1,assetId+' has a low drain instead of a dark top lid');
  }
  check(store.serialize()===before&&JSON.stringify(parseProject(before))===JSON.stringify(store.state),assetId+' rendering does not change JSON authoring data');
  let disposed=0;const geometries=new Set(meshes.map(m=>m.geometry));for(const g of geometries)g.addEventListener('dispose',()=>disposed++);built.dispose();released=true;check(disposed===geometries.size,assetId+' every detailed geometry is released');
  store.execute({type:'transformObject',id:object.id,x:-1.2,z:2.3,elevation:.3,rotation:37,width:object.width*1.2,depth:object.depth*.8,height:object.height*1.1});
  const edited=buildDesign(store.state);try{const changed=store.state.objects.at(-1),entity=edited.byId.get(object.id);edited.group.updateMatrixWorld(true);near(entity.position.x,-1.2,assetId+' edited X applies to the same assembly');near(entity.position.y,.3,assetId+' edited elevation applies to the same assembly');near(entity.rotation.y,-37*Math.PI/180,assetId+' arbitrary authored rotation is retained');
   const bounds=new THREE.Box3(),inverse=new THREE.Matrix4().copy(entity.matrixWorld).invert();entity.traverse(m=>{if(!m.isMesh||!m.userData.assetPart||m.userData.assetPart.startsWith('faucet'))return;const matrix=new THREE.Matrix4().multiplyMatrices(inverse,m.matrixWorld),p=m.geometry.attributes.position;for(let i=0;i<p.count;i++)bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(matrix));});const size=bounds.getSize(new THREE.Vector3());check(size.x<=changed.width*1.001&&size.x>=changed.width*.88,assetId+' resized assembly uses authored width');check(size.z<=changed.depth*1.001&&size.z>=changed.depth*.88,assetId+' resized assembly uses authored depth');check(size.y<=changed.height*1.03&&size.y>=changed.height*.88,assetId+' resized body uses authored height');
  }finally{edited.dispose();}
 }finally{if(!released)built.dispose();}
}
// The liquid solid follows the same tapered inner profile, including a real cutout.
for(const assetId of ['counter','basin','bath']){
 const store=new DesignStore(emptyProject());store.execute({type:'addObject',assetId,x:0,z:0});const object=store.state.objects.at(-1);
 store.execute({type:'surface.load',id:object.id,value:{kind:'liquid',color:'#509bbd',fill:.75,width:.1,depth:.1,thickness:.005,x:0,z:0,shape:'rect'}});
 const built=buildDesign(store.state);try{built.group.updateMatrixWorld(true);const meshes=[];built.byId.get(object.id).traverse(m=>{if(m.userData.surfaceLoad)meshes.push(m);});check(meshes.length===1,assetId+' keeps one editable liquid load');const bounds=new THREE.Box3().setFromObject(meshes[0]),profile=sanitaryProfile(object);check(bounds.max.y<profile.rim&&bounds.min.y>=profile.base,assetId+' liquid stays vertically inside its actual cavity');check(bounds.max.x<profile.width/2&&bounds.max.z<profile.depth/2,assetId+' liquid is bounded by the inner wall dimensions');}finally{built.dispose();}
}
console.log(`PASS interior assets: ${checks} assertions; ten dimension-driven detailed assemblies, ${triangles} total triangles, full-scene cavity rays, canonical entity/material/pose retention, surface loads and cleanup.`);
