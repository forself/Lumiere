import * as THREE from '../../../node_modules/three/build/three.module.js';
import {mergeGeometries} from '../../../node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

// Merge within a semantic entity, so its identity and transform remain editable.
export function batchSceneDocument(interior){
 const resources=[];let before=0,after=0;
 const roots=[...new Set([...interior.entityMap.values()].flatMap(entity=>entity.roots||[entity.group]).filter(Boolean))];
 for(const root of roots){
  root.updateWorldMatrix(true,true);const inverse=new THREE.Matrix4().copy(root.matrixWorld).invert(),batches=new Map();
  root.traverse(mesh=>{
   for(let node=mesh;node&&node!==root;node=node.parent)if(node.userData.dynamic)return;
   if(!mesh.isMesh||mesh.isInstancedMesh||mesh.userData.floor||Array.isArray(mesh.material)||mesh.material.transparent&&!mesh.material.userData.batchTransparent)return;
   const key=[mesh.material.uuid,mesh.castShadow,mesh.receiveShadow,mesh.renderOrder,Object.keys(mesh.geometry.attributes).sort().join(',')].join('|');
   if(!batches.has(key))batches.set(key,[]);batches.get(key).push(mesh);before++;
  });
  for(const meshes of batches.values()){
   if(meshes.length<2){after++;continue;}
   const parts=meshes.map(mesh=>{const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld));return geometry;});
   const geometry=mergeGeometries(parts,false);parts.forEach(part=>part.dispose());if(!geometry){after+=meshes.length;continue;}
   geometry.computeBoundingBox();geometry.computeBoundingSphere();const source=meshes[0],merged=new THREE.Mesh(geometry,source.material);
   merged.name='Entity material batch';merged.castShadow=source.castShadow;merged.receiveShadow=source.receiveShadow;merged.renderOrder=source.renderOrder;merged.userData={...source.userData};
   meshes.forEach(mesh=>mesh.removeFromParent());root.add(merged);resources.push(geometry);after++;
  }
 }
 const dispose=interior.dispose;let disposed=false;interior.dispose=()=>{if(disposed)return;disposed=true;resources.forEach(resource=>resource.dispose());dispose();};
 return {before,after,entities:roots.length};
}

export function entityGroup(interior,id){const entity=interior?.entityMap?.get(id);return entity?.group||entity?.roots?.[0]||null;}
export function entityLocalBounds(group){
 const bounds=new THREE.Box3(),box=new THREE.Box3(),matrix=new THREE.Matrix4();if(!group)return bounds;
 group.updateWorldMatrix(true,true);const inverse=new THREE.Matrix4().copy(group.matrixWorld).invert();
 group.traverse(mesh=>{if(!mesh.isMesh||!mesh.geometry)return;if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();if(!mesh.geometry.boundingBox)return;matrix.multiplyMatrices(inverse,mesh.matrixWorld);box.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);bounds.union(box);});return bounds;
}
export function documentHit(view,event){
 const rectangle=view.canvas.getBoundingClientRect(),ray=new THREE.Raycaster();view.camera.updateMatrixWorld(true);
 ray.setFromCamera(new THREE.Vector2((event.clientX-rectangle.left)/rectangle.width*2-1,-(event.clientY-rectangle.top)/rectangle.height*2+1),view.camera);
 const visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return true;};
 const hits=ray.intersectObject(view.interior.group,true).filter(hit=>hit.object.isMesh&&!hit.object.userData.ignorePicking&&visible(hit.object));
 const hit=hits.find(hit=>{for(let node=hit.object;node;node=node.parent)if(node.userData.sceneEntityId||node.userData.entityId)return true;return false;});
 if(hit){for(let node=hit.object;node;node=node.parent){const id=node.userData.sceneEntityId||node.userData.entityId;if(id){hit.entityId=id;break;}}}return {hit,ray};
}
export function installDocumentEditing(view,{isEditing,onSelect,onCommit,onContext,onPreview}={}){
 const listeners=[],canvas=view.canvas;let drag=null;
 const listen=(type,callback)=>{canvas.addEventListener(type,callback,{capture:true});listeners.push(()=>canvas.removeEventListener(type,callback,{capture:true}));};
 const render=()=>{view.requestRender?.(true);view.invalidate?.();};
 const cancel=()=>{if(drag){drag.group.position.copy(drag.before);drag.group.updateWorldMatrix(true,true);drag=null;render();}};
 listen('pointerdown',event=>{
  if(!isEditing?.()||event.button!==0||view.vr?.presenting||view.headset?.ownsFrames||view.phoneVR?.active||view.phoneVR?.pending)return;
  const {hit,ray}=documentHit(view,event);if(!hit)return;
  event.preventDefault();event.stopImmediatePropagation();onSelect?.(hit.entityId);
  const entity=view.interior.entityMap.get(hit.entityId),group=entityGroup(view.interior,hit.entityId);if(!entity?.editable||!group)return;
  const plane=new THREE.Plane(new THREE.Vector3(0,1,0),-hit.point.y),start=ray.ray.intersectPlane(plane,new THREE.Vector3());if(!start)return;
  drag={id:hit.entityId,group,before:group.position.clone(),worldBefore:group.getWorldPosition(new THREE.Vector3()),start,plane,pointerId:event.pointerId};canvas.setPointerCapture(event.pointerId);canvas.focus();
 });
 listen('pointermove',event=>{
  if(!drag||event.pointerId!==drag.pointerId)return;event.preventDefault();event.stopImmediatePropagation();
  const {ray}=documentHit(view,event),point=ray.ray.intersectPlane(drag.plane,new THREE.Vector3());if(!point)return;
  const target=drag.worldBefore.clone().add(point.sub(drag.start));target.x=Math.round(target.x*100)/100;target.z=Math.round(target.z*100)/100;
  drag.group.position.copy(drag.group.parent?drag.group.parent.worldToLocal(target):target);drag.group.updateWorldMatrix(true,true);onPreview?.(drag.id);render();
 });
 listen('pointerup',event=>{
  if(!drag||event.pointerId!==drag.pointerId)return;event.preventDefault();event.stopImmediatePropagation();
  const current=drag,position=current.group.position.clone(),moved=position.distanceTo(current.before)>.001;cancel();
  if(canvas.hasPointerCapture?.(event.pointerId))canvas.releasePointerCapture(event.pointerId);if(moved)onCommit?.({id:current.id,position:position.toArray()});
 });
 listen('pointercancel',cancel);listen('lostpointercapture',cancel);
 listen('contextmenu',event=>{if(!isEditing?.())return;event.preventDefault();event.stopImmediatePropagation();const {hit}=documentHit(view,event);if(hit){onSelect?.(hit.entityId);onContext?.(hit.entityId);}});
 return {cancel,destroy(){cancel();listeners.forEach(remove=>remove());}};
}
