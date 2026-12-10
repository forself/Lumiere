import * as THREE from '../../../node_modules/three/build/three.module.js';
import {buildDetailedInterior} from './interior-assets.js';
import {captureSceneDocument,validateSceneDocument} from './scene-document.js';

// Dimensions are metres; poses use world coordinates and YXZ Euler degrees.
// These are public generic assets, independent of any captured residence.
const PROFILES={
 table:{label:'桌子',width:1.4,depth:.8,height:.75,color:'#a98b65'},
 chair:{label:'椅子',width:.48,depth:.52,height:.88,color:'#96795a'},
 sofa:{label:'沙發',width:2.2,depth:.9,height:.88,color:'#b9b1a1'},
 bed:{label:'床',width:1.5,depth:2,height:1,color:'#aea18d'},
 cabinet:{label:'櫃子',width:1.2,depth:.45,height:1.8,color:'#baaa91'},
 fridge:{label:'冰箱',width:.9,depth:.72,height:1.8,color:'#bcc3c2'},
 counter:{label:'流理臺',width:1.8,depth:.65,height:.9,color:'#d3d0c5'},
 basin:{label:'洗手臺',width:.65,depth:.52,height:.85,color:'#f3f3ed'},
 bath:{label:'浴缸',width:.8,depth:1.7,height:.6,color:'#f3f3ed'},
 toilet:{label:'馬桶',width:.4,depth:.7,height:.78,color:'#f3f3ed'},
};
export const COMMON_SCENE_ASSETS=Object.freeze(Object.entries(PROFILES).map(([kind,{label,width,depth,height}])=>Object.freeze({kind,label,width,depth,height})));
const copy=value=>JSON.parse(JSON.stringify(value));
const fail=message=>{throw new Error('SceneDocument: '+message);};
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const vector=(value,limit=100000)=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=limit);
function options(value,allowed){if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key)))fail('unknown asset command');}
function idsFor(doc){
 const used=new Set(['nodes','geometries','materials','textures','entities','interactions'].flatMap(key=>doc[key].map(item=>item.id))),counts=new Map();
 return prefix=>{let n=counts.get(prefix)||0,id;do{id=prefix+'-'+(++n);}while(used.has(id));counts.set(prefix,n);used.add(id);return id;};
}
function freshDocument(input){return copy(validateSceneDocument(input));}
function ensureWorldRoot(doc,nextId,force=false){
 const root=doc.nodes.find(node=>node.parentId===null),identity=root.position.every(n=>n===0)&&root.quaternion.every((n,i)=>n===(i===3?1:0))&&root.scale.every(n=>n===1);
 if(identity&&!force)return root.id;
 const id=nextId('scene-root');root.parentId=id;
 doc.nodes.push({id,parentId:null,type:'group',name:'Scene',position:[0,0,0],quaternion:[0,0,0,1],scale:[1,1,1],visible:true,castShadow:false,receiveShadow:false,renderOrder:0,userData:{},geometryId:null,materialIds:[]});
 return id;
}
function expandBounds(doc,rects){
 for(const rect of rects){if(!doc.bounds)doc.bounds={minX:rect.minX,maxX:rect.maxX,minZ:rect.minZ,maxZ:rect.maxZ};else for(const [key,op] of [['minX',Math.min],['maxX',Math.max],['minZ',Math.min],['maxZ',Math.max]])doc.bounds[key]=op(doc.bounds[key],rect[key]);}
}
function remapTags(userData,nodeIds,entityIds,interactionIds){
 const result=copy(userData);
 for(const key of ['entityId','sceneEntityId','objectId'])if(entityIds.has(result[key]))result[key]=entityIds.get(result[key]);
 if(result.sceneEntity&&entityIds.has(result.sceneEntity.id))result.sceneEntity.id=entityIds.get(result.sceneEntity.id);
 if(interactionIds.has(result.interactionId))result.interactionId=interactionIds.get(result.interactionId);
 // Deliberately remap only documented identity fields, never arbitrary user data.
 return result;
}
function mergeAsset(doc,addition,nextId){
 const rootId=ensureWorldRoot(doc,nextId),maps=Object.fromEntries(['nodes','geometries','materials','textures','entities','interactions'].map(key=>[key,new Map()]));
 const resourceKey=record=>{const {id,...data}=record;return JSON.stringify(data);};
 for(const category of ['textures','geometries','materials']){
  const existing=new Map(doc[category].map(item=>[resourceKey(item),item.id]));
  for(const source of addition[category]){
   const record=copy(source);
   if(category==='materials')for(const [key,value] of Object.entries(record.props))if(maps.textures.has(value))record.props[key]=maps.textures.get(value);
   const key=resourceKey(record);let id=existing.get(key);
   if(!id){id=nextId('added-'+category.slice(0,-1));record.id=id;doc[category].push(record);existing.set(key,id);}
   maps[category].set(source.id,id);
  }
 }
 for(const key of ['nodes','entities','interactions'])for(const source of addition[key])maps[key].set(source.id,nextId('added-'+key.slice(0,-1)));
 for(const source of addition.nodes){
  const node=copy(source);node.id=maps.nodes.get(source.id);node.parentId=source.parentId===null?rootId:maps.nodes.get(source.parentId);node.geometryId=source.geometryId===null?null:maps.geometries.get(source.geometryId);node.materialIds=source.materialIds.map(id=>maps.materials.get(id));node.userData=remapTags(node.userData,maps.nodes,maps.entities,maps.interactions);doc.nodes.push(node);
 }
 for(const source of addition.entities)doc.entities.push({...copy(source),id:maps.entities.get(source.id),nodeIds:source.nodeIds.map(id=>maps.nodes.get(id))});
 const colliderStart=doc.colliders.length;
 for(const source of addition.colliders)doc.colliders.push({...copy(source),entityId:source.entityId===null?null:maps.entities.get(source.entityId)});
 for(const source of addition.interactions){
  const item=copy(source);item.id=maps.interactions.get(source.id);item.pivotId=maps.nodes.get(source.pivotId);item.colliderIndex=source.colliderIndex<0?-1:colliderStart+source.colliderIndex;item.pairedSlider=source.pairedSlider===null?null:maps.interactions.get(source.pairedSlider);item.rockerId=source.rockerId===null?null:maps.nodes.get(source.rockerId);item.indicatorId=source.indicatorId===null?null:maps.materials.get(source.indicatorId);
  if(item.faucet){for(const key of ['assemblyId','waterId','streamId','splashId'])item.faucet[key]=maps.nodes.get(source.faucet[key]);item.faucet.dropIds=source.faucet.dropIds.map(id=>maps.nodes.get(id));}doc.interactions.push(item);
 }
 expandBounds(doc,addition.colliders);return validateSceneDocument(doc);
}

/** Add a detailed, independently selectable assembly. Existing JSON is untouched. */
export function appendCommonAsset(input,command){
 options(command,['kind','label','position','rotation','scale']);
 if(!Object.hasOwn(PROFILES,command.kind))fail('unsupported common asset');
 const profile=PROFILES[command.kind],label=command.label??profile.label,position=command.position??[0,0,0],rotation=command.rotation??[0,0,0],scale=command.scale??[1,1,1];
 if(typeof label!=='string'||!label.trim()||label.length>300||!vector(position)||!vector(rotation,36000)||!vector(scale,1000)||scale.some(n=>n<.001))fail('invalid asset pose or label');
 const doc=freshDocument(input),nextId=idsFor(doc),group=new THREE.Group(),asset=new THREE.Group(),materials=new Map(),geometries=new Set(),base=new THREE.MeshStandardMaterial({color:profile.color,roughness:.68});
 materials.set('base',base);asset.name=label;asset.position.fromArray(position);asset.quaternion.setFromEuler(new THREE.Euler(...rotation.map(n=>n*Math.PI/180),'YXZ'));asset.scale.fromArray(scale);asset.userData.sceneEntity={id:'common-asset',label,kind:'object',editable:true};group.add(asset);
 const add=(parent,geometry,material,pose,id,type)=>{geometries.add(geometry);const mesh=new THREE.Mesh(geometry,material);mesh.position.fromArray(pose);mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData={objectId:id,elementType:type};parent.add(mesh);return mesh;};
 const box=(parent,w,h,d,x,y,z,material,id,type)=>add(parent,new THREE.BoxGeometry(w,h,d),material,[x,y,z],id,type);
 try{
  buildDetailedInterior(asset,{...profile,id:'common-asset',assetId:command.kind},null,{add,box,mat:base,materials});group.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(asset),collider={minX:bounds.min.x,maxX:bounds.max.x,minZ:bounds.min.z,maxZ:bounds.max.z,label,active:true,sceneEntityId:'common-asset'};
  const addition=captureSceneDocument({group,colliders:[collider],interactions:[]},{name:label});return mergeAsset(doc,addition,nextId);
 }finally{for(const geometry of geometries)geometry.dispose();for(const material of new Set(materials.values()))material.dispose();group.clear();}
}

/** Duplicate a canonical semantic assembly, including its independent pivots. */
export function duplicateSceneEntity(input,id,command={}){
 options(command,['offset']);const offset=command.offset??[1,0,0];if(!vector(offset))fail('invalid duplicate offset');
 const doc=freshDocument(input),entity=doc.entities.find(item=>item.id===id);if(!entity?.editable||entity.nodeIds.length!==1)fail('duplicate requires one editable canonical entity root');
 if(entity.binding&&['wall','opening'].includes(entity.binding.kind))fail('parametric wall/opening duplication requires its authoring compiler');
 const nodes=new Map(doc.nodes.map(node=>[node.id,node])),descendants=new Set(entity.nodeIds);let changed=true;while(changed){changed=false;for(const node of doc.nodes)if(descendants.has(node.parentId)&&!descendants.has(node.id)){descendants.add(node.id);changed=true;}}
 if(doc.entities.some(item=>item!==entity&&item.nodeIds.some(nodeId=>descendants.has(nodeId))))fail('duplicate requires an assembly without nested entity ownership');
 const nextId=idsFor(doc),nodeIds=new Map([...descendants].map(nodeId=>[nodeId,nextId('copied-node')])),entityId=nextId('copied-entity'),entityIds=new Map([[id,entityId]]),sourceItems=doc.interactions.filter(item=>descendants.has(item.pivotId)),interactionIds=new Map(sourceItems.map(item=>[item.id,nextId('copied-interaction')]));
 const requireNode=nodeId=>{if(!nodeIds.has(nodeId))fail('interaction references a component outside its assembly');return nodeIds.get(nodeId);};
 const sourceColliderIndices=new Set(doc.colliders.map((item,index)=>item.entityId===id?index:-1).filter(index=>index>=0));sourceItems.forEach(item=>{if(item.colliderIndex>=0)sourceColliderIndices.add(item.colliderIndex);});
 const colliderIndices=new Map();for(const index of sourceColliderIndices){const collider=copy(doc.colliders[index]);colliderIndices.set(index,doc.colliders.length);collider.entityId=entityId;collider.minX+=offset[0];collider.maxX+=offset[0];collider.minZ+=offset[2];collider.maxZ+=offset[2];doc.colliders.push(collider);}
 const sourceRoot=nodes.get(entity.nodeIds[0]),world=(nodeId)=>{const node=nodes.get(nodeId),local=new THREE.Matrix4().compose(new THREE.Vector3(...node.position),new THREE.Quaternion(...node.quaternion),new THREE.Vector3(...node.scale));return node.parentId?world(node.parentId).multiply(local):local;};
 // A translation in world space remains a local translation even under a
 // rotated, nonuniformly scaled parent; do not apply that parent's rotation twice.
 const localOffset=sourceRoot.parentId?new THREE.Vector3(...offset).applyMatrix4(world(sourceRoot.parentId).invert()).sub(new THREE.Vector3().applyMatrix4(world(sourceRoot.parentId).invert())):new THREE.Vector3(...offset);
 const rootId=sourceRoot.parentId===null?ensureWorldRoot(doc,nextId,true):null;
 for(const nodeId of descendants){const source=nodes.get(nodeId),node=copy(source);node.id=nodeIds.get(nodeId);node.parentId=nodeIds.get(source.parentId)||source.parentId||rootId;node.userData=remapTags(node.userData,nodeIds,entityIds,interactionIds);if(nodeId===sourceRoot.id)node.position=node.position.map((n,index)=>n+localOffset.getComponent(index));doc.nodes.push(node);}
 for(const source of sourceItems){
  const item=copy(source);item.id=interactionIds.get(source.id);item.pivotId=requireNode(source.pivotId);item.pairedSlider=interactionIds.get(source.pairedSlider)||null;item.colliderIndex=source.colliderIndex<0?-1:colliderIndices.get(source.colliderIndex);item.rockerId=source.rockerId===null?null:requireNode(source.rockerId);
  if(item.faucet){for(const key of ['assemblyId','waterId','streamId','splashId'])item.faucet[key]=requireNode(source.faucet[key]);item.faucet.dropIds=source.faucet.dropIds.map(requireNode);item.faucet.outlet.x+=offset[0];item.faucet.outlet.y+=offset[1];item.faucet.outlet.z+=offset[2];item.faucet.bottom+=offset[1];for(const key of ['minX','maxX'])item.faucet.sinkBounds[key]+=offset[0];for(const key of ['minZ','maxZ'])item.faucet.sinkBounds[key]+=offset[2];}doc.interactions.push(item);
 }
 doc.entities.push({...copy(entity),id:entityId,label:entity.label.slice(0,296)+'（複本）',nodeIds:entity.nodeIds.map(requireNode),binding:null});
 expandBounds(doc,[...colliderIndices.values()].map(index=>doc.colliders[index]));return validateSceneDocument(doc);
}
