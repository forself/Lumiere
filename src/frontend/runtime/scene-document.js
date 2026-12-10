import * as THREE from '../../../node_modules/three/build/three.module.js';
import {RoundedBoxGeometry} from '../../../node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';

// A data-only, self-contained scene. No Three ObjectLoader or arbitrary constructors
// are used when reading an untrusted document.
export const SCENE_DOCUMENT_BYTES=10*1024*1024;
const MAX_NODES=12000,MAX_GEOMETRIES=6000,MAX_MATERIALS=1024,MAX_TEXTURES=128,MAX_TRIANGLES=1000000;
const BAD_KEYS=new Set(['__proto__','prototype','constructor']);
const MATERIAL_TYPES=new Set(['MeshStandardMaterial','MeshPhysicalMaterial','MeshBasicMaterial','LineBasicMaterial']);
const MATERIAL_NUMBERS=['opacity','roughness','metalness','emissiveIntensity','alphaTest','side','blending','depthFunc','polygonOffsetFactor','polygonOffsetUnits','clearcoat','clearcoatRoughness','ior','transmission','thickness','attenuationDistance','reflectivity','envMapIntensity','wireframeLinewidth','linewidth'];
const MATERIAL_BOOLS=['transparent','depthTest','depthWrite','colorWrite','vertexColors','flatShading','wireframe','polygonOffset','fog','toneMapped','premultipliedAlpha','alphaToCoverage'];
const MATERIAL_COLORS=['color','emissive','attenuationColor'];
const MATERIAL_TEXTURES=['map','emissiveMap','normalMap','roughnessMap','metalnessMap','alphaMap','aoMap','bumpMap'];
const ATTRIBUTE_TYPES={Float32Array,Uint8Array,Int8Array,Uint16Array,Int16Array,Uint32Array,Int32Array};
const GEOMETRY_KEYS={BoxGeometry:['width','height','depth','widthSegments','heightSegments','depthSegments'],PlaneGeometry:['width','height','widthSegments','heightSegments'],SphereGeometry:['radius','widthSegments','heightSegments','phiStart','phiLength','thetaStart','thetaLength'],CylinderGeometry:['radiusTop','radiusBottom','height','radialSegments','heightSegments','openEnded','thetaStart','thetaLength'],CircleGeometry:['radius','segments','thetaStart','thetaLength'],TorusGeometry:['radius','tube','radialSegments','tubularSegments','arc'],ConeGeometry:['radius','height','radialSegments','heightSegments','openEnded','thetaStart','thetaLength'],RoundedBoxGeometry:['width','height','depth','segments','radius']};
const fail=m=>{throw new Error('SceneDocument: '+m);};
const plain=o=>!!o&&typeof o==='object'&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const sameKeys=(o,keys)=>plain(o)&&Object.keys(o).sort().join(',')===keys.split(',').sort().join(',');
const finite=(n,limit=100000)=>Number.isFinite(n)&&Math.abs(n)<=limit;
const vector=(v,n=3,limit=100000)=>Array.isArray(v)&&v.length===n&&v.every(x=>finite(x,limit));
const text=(s,max=300)=>typeof s==='string'&&s.length<=max;
const clone=o=>JSON.parse(JSON.stringify(o));
function data(value,depth=0,budget={count:0}){
 if(++budget.count>200000||depth>16)fail('metadata exceeds its structural limit');
 if(value===null||typeof value==='boolean'||typeof value==='string'&&value.length<=20000||typeof value==='number'&&finite(value))return true;
 if(Array.isArray(value)){if(value.length>20000)fail('metadata array too large');value.forEach(v=>data(v,depth+1,budget));return true;}
 if(!plain(value))fail('only plain JSON values are accepted');
 for(const [key,v] of Object.entries(value)){if(BAD_KEYS.has(key)||key.length>150)fail('unsafe metadata key');data(v,depth+1,budget);}return true;
}
function encodeBytes(array){let binary='';const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength);for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
function decodeBytes(value,Type,maxValues=12000000){
 if(typeof value!=='string'||value.length%4||value.length>maxValues*Type.BYTES_PER_ELEMENT*4/3+4||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))fail('invalid binary attribute');
 const raw=atob(value);if(raw.length%Type.BYTES_PER_ELEMENT||raw.length/Type.BYTES_PER_ELEMENT>maxValues)fail('invalid attribute byte length');
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));return new Type(bytes.buffer);
}
function constructorGeometry(type,p){
 if(type==='RoundedBoxGeometry')return new RoundedBoxGeometry(...GEOMETRY_KEYS[type].map(k=>p[k]));
 return new THREE[type](...GEOMETRY_KEYS[type].map(k=>p[k]));
}
function attributesEqual(a,b,tolerance=0){
 const keys=Object.keys(a.attributes).sort();if(keys.join(',')!==Object.keys(b.attributes).sort().join(','))return false;
 for(const key of keys){const x=a.attributes[key],y=b.attributes[key];if(x.itemSize!==y.itemSize||x.normalized!==y.normalized||x.array.length!==y.array.length)return false;for(let i=0;i<x.array.length;i++)if(Math.abs(x.array[i]-y.array[i])>tolerance)return false;}
 const x=a.index?.array,y=b.index?.array;if(Boolean(x)!==Boolean(y)||x?.length!==y?.length)return false;if(x)for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;return true;
}
function roundedParameters(g){
 g.computeBoundingBox();const size=g.boundingBox.getSize(new THREE.Vector3()),position=g.attributes.position,normal=g.attributes.normal,rs=[];
 for(let i=0;i<Math.min(position.count,80);i++)for(const [axis,width] of [[0,size.x],[1,size.y],[2,size.z]]){const n=Math.abs(normal.array[i*3+axis]),x=Math.abs(position.array[i*3+axis]);if(n>.01&&n<.99){const r=(width/2-x)/(1-n);if(r>0&&finite(r))rs.push(r);}}
 rs.sort((a,b)=>a-b);if(!rs.length)return null;
 return {width:size.x,height:size.y,depth:size.z,segments:Math.max(1,((g.parameters?.widthSegments||5)-1)/2),radius:rs[Math.floor(rs.length/2)]};
}
function geometryRecord(g){
 if(g.drawRange.start!==0||g.drawRange.count!==Infinity)fail('partial geometry ranges must be baked first');
 const type=g.constructor.name==='RoundedBoxGeometry'?'RoundedBoxGeometry':g.type;
 let parameters=type==='RoundedBoxGeometry'?roundedParameters(g):GEOMETRY_KEYS[type]?Object.fromEntries(GEOMETRY_KEYS[type].map(k=>[k,g.parameters?.[k]])):null;
 if(parameters&&Object.values(parameters).every(x=>typeof x==='boolean'||Number.isFinite(x))){const sample=constructorGeometry(type,parameters);const equal=attributesEqual(g,sample,type==='RoundedBoxGeometry'?2e-6:0);sample.dispose();if(equal)return {kind:'primitive',type,parameters};}
 if(g.morphAttributes&&Object.keys(g.morphAttributes).length)fail('morph targets must be baked first');
 const attributes={};for(const [name,a] of Object.entries(g.attributes)){if(a.isInterleavedBufferAttribute||!Object.hasOwn(ATTRIBUTE_TYPES,a.array.constructor.name))fail('unsupported geometry attribute');attributes[name]={type:a.array.constructor.name,itemSize:a.itemSize,normalized:a.normalized,data:encodeBytes(a.array)};}
 return {kind:'buffer',attributes,index:g.index?{type:g.index.array.constructor.name,data:encodeBytes(g.index.array)}:null,groups:g.groups.map(({start,count,materialIndex})=>({start,count,materialIndex}))};
}
function materialRecord(m,textureId){
 if(!MATERIAL_TYPES.has(m.type))fail('unsupported material '+m.type);
 const props={};for(const key of MATERIAL_NUMBERS)if(Number.isFinite(m[key]))props[key]=m[key];for(const key of MATERIAL_BOOLS)if(typeof m[key]==='boolean')props[key]=m[key];for(const key of MATERIAL_COLORS)if(m[key]?.isColor)props[key]=m[key].toArray();for(const key of MATERIAL_TEXTURES)if(m[key])props[key]=textureId(m[key]);
 for(const key of ['normalScale'])if(m[key]?.isVector2)props[key]=m[key].toArray();
 return {type:m.type,name:m.name||'',props,userData:clone(m.userData||{})};
}
function defaultEncodeImage(image){
 if(image?.toDataURL)return image.toDataURL('image/png');
 if(image?.src?.startsWith('data:image/'))return image.src;
 if(typeof document==='undefined')fail('canvas texture capture requires a browser or encodeImage callback');
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);return canvas.toDataURL('image/png');
}
function defaultEntityKind(object,interior){
 if(object===interior.roof||object===interior.labels||object===interior.wallCaps)return 'assembly';
 if(object.userData.floor)return 'floor';if(object.userData.interactionId)return 'opening';if(object.userData.enclosure&&/牆|wall/i.test(object.name))return 'wall';return 'object';
}

/** Capture an actual render tree, grouping selectable entities without flattening it. */
export function captureSceneDocument(interior,{name=interior.group.name||'Scene',metadata={},bindings={},encodeImage=defaultEncodeImage,paletteModes=[]}={}){
 const source=interior.group,sourceColliders=interior.colliders||[],sourceInteractions=interior.interactions||[];if(!source?.isObject3D)fail('missing source group');source.updateMatrixWorld(true);
 const nodes=[],geometries=[],materials=[],textures=[],objectIds=new Map(),geometryIds=new Map(),materialIds=new Map(),textureIds=new Map(),geometryContents=new Map();
 const geometryId=g=>{if(!geometryIds.has(g)){const record=geometryRecord(g),key=JSON.stringify(record);let id=geometryContents.get(key);if(!id){id='geometry-'+(geometries.length+1);geometries.push({id,...record});geometryContents.set(key,id);}geometryIds.set(g,id);}return geometryIds.get(g);};
 const textureId=t=>{if(!textureIds.has(t)){const id='texture-'+(textures.length+1);textureIds.set(t,id);const image=encodeImage(t.image);textures.push({id,image,width:t.image?.width||1,height:t.image?.height||1,wrapS:t.wrapS,wrapT:t.wrapT,magFilter:t.magFilter,minFilter:t.minFilter,anisotropy:t.anisotropy,colorSpace:t.colorSpace||'',flipY:t.flipY,generateMipmaps:t.generateMipmaps,repeat:t.repeat.toArray(),offset:t.offset.toArray(),center:t.center.toArray(),rotation:t.rotation});}return textureIds.get(t);};
 const materialId=m=>{if(!materialIds.has(m)){const id='material-'+(materials.length+1);materialIds.set(m,id);materials.push({id,...materialRecord(m,textureId)});}return materialIds.get(m);};
 source.traverse(o=>{if(o.isSkinnedMesh||o.isInstancedMesh)fail('instances and skinning must be expanded first');objectIds.set(o,'node-'+(objectIds.size+1));});
 source.traverse(o=>{
  const type=o.isMesh?'mesh':o.isLineSegments?'line-segments':o.isLineLoop?'line-loop':o.isLine?'line':'group';if(o.isLight||o.isCamera||o.isSprite||o.isPoints)fail('unsupported scene node '+o.type);
  nodes.push({id:objectIds.get(o),parentId:objectIds.get(o.parent)||null,type,name:o.name||'',position:o.position.toArray(),quaternion:o.quaternion.toArray(),scale:o.scale.toArray(),visible:o.visible,castShadow:o.castShadow,receiveShadow:o.receiveShadow,renderOrder:o.renderOrder,userData:clone(o.userData||{}),geometryId:o.geometry?geometryId(o.geometry):null,materialIds:o.material?(Array.isArray(o.material)?o.material:[o.material]).map(materialId):[]});
 });
 const originals=new Map(nodes.map(n=>[n.id,n])),entities=[],ownership=new Map();
 // Explicit capture tags are supplied by a source adapter. Untagged direct child
 // assemblies and individual primitives remain editable rather than disappearing.
 const tagged=new Map();source.traverse(o=>{if(o===source)return;const tag=o.userData.sceneEntity;if(tag){const key=tag.id;if(!tagged.has(key))tagged.set(key,{...tag,objects:[]});tagged.get(key).objects.push(o);ownership.set(o,key);}});
 for(const o of source.children)if(!ownership.has(o)){const key='entity-'+objectIds.get(o);tagged.set(key,{id:key,label:o.name||'Object '+tagged.size,kind:defaultEntityKind(o,interior),editable:o!==interior.roof&&o!==interior.labels&&o!==interior.wallCaps,objects:[o]});ownership.set(o,key);}
 // Any unowned nested visible primitive gets its closest ancestor's owner.
 for(const [key,entry] of tagged){
  const roots=entry.objects.filter(o=>{for(let p=o.parent;p&&p!==source;p=p.parent)if(ownership.get(p)===key)return false;return true;});
  const byParent=new Map();for(const o of roots){const p=objectIds.get(o.parent);if(!byParent.has(p))byParent.set(p,[]);byParent.get(p).push(o);}
  let suffix=0;for(const [parentId,objects] of byParent){
   const id=byParent.size===1?key:key+'-'+(++suffix),bounds=new THREE.Box3();objects.forEach(o=>bounds.union(new THREE.Box3().setFromObject(o)));const anchor=bounds.isEmpty()?new THREE.Vector3():bounds.getCenter(new THREE.Vector3());anchor.y=bounds.isEmpty()?0:bounds.min.y;
   const parent=objects[0].parent;parent.updateWorldMatrix(true,false);anchor.applyMatrix4(new THREE.Matrix4().copy(parent.matrixWorld).invert());
   const wrapperId='entity-node-'+(entities.length+1),wrapper={id:wrapperId,parentId,type:'group',name:entry.label||objects[0].name||id,position:anchor.toArray(),quaternion:[0,0,0,1],scale:[1,1,1],visible:true,castShadow:false,receiveShadow:false,renderOrder:0,userData:{sceneEntityId:id},geometryId:null,materialIds:[]};nodes.push(wrapper);
   for(const o of objects){const node=originals.get(objectIds.get(o)),matrix=new THREE.Matrix4().makeTranslation(-anchor.x,-anchor.y,-anchor.z).multiply(o.matrix);const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();matrix.decompose(p,q,s);node.parentId=wrapperId;node.position=p.toArray();node.quaternion=q.toArray();node.scale=s.toArray();}
   entities.push({id,label:wrapper.name,kind:entry.kind||defaultEntityKind(objects[0],interior),nodeIds:[wrapperId],binding:bindings[id]||null,editable:entry.editable!==false});
  }
 }
 const allNodes=new Map(nodes.map(n=>[n.id,n])),entityForNode=id=>{for(let n=allNodes.get(id);n;n=allNodes.get(n.parentId))if(n.userData.sceneEntityId)return n.userData.sceneEntityId;return null;};
 const colliderIndex=new Map(sourceColliders.map((c,i)=>[c,i]));
 const colliders=sourceColliders.map(c=>({minX:c.minX,maxX:c.maxX,minZ:c.minZ,maxZ:c.maxZ,label:c.label||'',active:c.active!==false,entityId:c.sceneEntityId||null}));
 const interactions=sourceInteractions.map(item=>{const pivotId=objectIds.get(item.pivot),axis=item.axis||'y',offset=item.kind==='slide'?allNodes.get(pivotId).position['xyz'.indexOf(axis)]-item.pivot.position[axis]:0,index=colliderIndex.get(item.collider)??-1;if(index>=0)colliders[index].entityId=entityForNode(pivotId);return {id:item.id,label:item.label||item.id,pivotId,kind:item.kind,axis,closed:item.closed+offset,opened:item.opened+offset,open:!!item.open,defaultOpen:!!item.defaultOpen,progress:item.progress??(item.open?1:0),target:item.target??(item.open?1:0),pairedSlider:item.pairedSlider||null,roomId:item.roomId||null,colliderIndex:index,indicatorId:item.indicator?materialId(item.indicator):null,rockerId:item.rocker?objectIds.get(item.rocker):null,faucet:item.faucet?{assemblyId:objectIds.get(item.faucet.assembly),waterId:objectIds.get(item.faucet.water),streamId:objectIds.get(item.faucet.stream),dropIds:item.faucet.drops.map(o=>objectIds.get(o)),splashId:objectIds.get(item.faucet.splash),sinkBounds:clone(item.faucet.sinkBounds),outlet:clone(item.faucet.outlet),bottom:item.faucet.bottom}:null};});
 const palettes={};for(const mode of paletteModes){interior.setPalette?.(mode);palettes[mode]=Object.fromEntries([...materialIds].map(([m,id])=>[id,materialRecord(m,textureId).props]));}if(paletteModes.length)interior.setPalette?.(paletteModes[0]);
 const roomIds=[...new Set(sourceInteractions.filter(i=>i.kind==='light-switch').map(i=>i.roomId))];
 const doc={format:'lumiere-scene',version:1,units:'m',name,nodes,geometries,materials,textures,entities,interactions,colliders,floors:(interior.floors||[]).map(o=>objectIds.get(o)),roofId:objectIds.get(interior.roof)||null,labelsId:objectIds.get(interior.labels)||null,wallCapsId:objectIds.get(interior.wallCaps)||null,walkRects:clone(interior.walkRects||[]),bounds:clone(interior.bounds||null),lightRuns:clone(interior.lightRuns||[]),downlights:clone(interior.downlights||[]),lighting:{mode:'natural',roomStates:Object.fromEntries(roomIds.map(id=>[id,interior.getRoomLight?.(id)??true])),roomAliases:clone(metadata.roomAliases||{})},palettes,metadata:clone(metadata)};
 return validateSceneDocument(doc);
}

export function validateSceneDocument(doc){
 const fields='format,version,units,name,nodes,geometries,materials,textures,entities,interactions,colliders,floors,roofId,labelsId,wallCapsId,walkRects,bounds,lightRuns,downlights,lighting,palettes,metadata';
 if(!sameKeys(doc,fields)||doc.format!=='lumiere-scene'||doc.version!==1||doc.units!=='m'||!text(doc.name))fail('unsupported document');
 if(new TextEncoder().encode(JSON.stringify(doc)).byteLength>SCENE_DOCUMENT_BYTES)fail('plain scene JSON exceeds 10 MB');
 for(const [key,max] of [['nodes',MAX_NODES],['geometries',MAX_GEOMETRIES],['materials',MAX_MATERIALS],['textures',MAX_TEXTURES],['entities',MAX_NODES],['interactions',1000],['colliders',12000],['floors',2000],['walkRects',2000],['lightRuns',4000],['downlights',2000]])if(!Array.isArray(doc[key])||doc[key].length>max)fail(key+' limit');
 const ids=list=>{const set=new Set();for(const o of list){if(!plain(o)||!text(o.id,120)||!o.id||!/^[a-zA-Z0-9_.:-]+$/.test(o.id)||set.has(o.id))fail('invalid or duplicate id');set.add(o.id);}return set;};
 const nodeIds=ids(doc.nodes),geoIds=ids(doc.geometries),matIds=ids(doc.materials),texIds=ids(doc.textures),entityIds=ids(doc.entities),interactionIds=ids(doc.interactions),nodeMap=new Map(doc.nodes.map(n=>[n.id,n]));
 let triangles=0;const geometryCounts=new Map();
 for(const g of doc.geometries){
  if(g.kind==='primitive'){
   if(!sameKeys(g,'id,kind,type,parameters')||!Object.hasOwn(GEOMETRY_KEYS,g.type)||!sameKeys(g.parameters,GEOMETRY_KEYS[g.type].join(',')))fail('invalid primitive geometry');
   for(const [key,value] of Object.entries(g.parameters)){if(key==='openEnded'){if(typeof value!=='boolean')fail('invalid geometry flag');}else if(!finite(value,100000))fail('invalid primitive number');if(/Segments|segments/.test(key)&&(!Number.isInteger(value)||value<1||value>256))fail('geometry segment limit');}
   const sample=constructorGeometry(g.type,g.parameters),count=sample.index?.count||sample.attributes.position.count;geometryCounts.set(g.id,count);triangles+=count/3;sample.dispose();
  }else if(g.kind==='buffer'){
   if(!sameKeys(g,'id,kind,attributes,index,groups')||!plain(g.attributes)||!Object.hasOwn(g.attributes,'position')||!Array.isArray(g.groups)||g.groups.length>100)fail('invalid buffer geometry');let count=null;
   for(const [key,a] of Object.entries(g.attributes)){if(!['position','normal','uv','uv1','color','tangent'].includes(key)||!sameKeys(a,'type,itemSize,normalized,data')||!Object.hasOwn(ATTRIBUTE_TYPES,a.type)||!Number.isInteger(a.itemSize)||a.itemSize<1||a.itemSize>4||typeof a.normalized!=='boolean')fail('invalid buffer attribute');const values=decodeBytes(a.data,ATTRIBUTE_TYPES[a.type]);if(values.length%a.itemSize||values.some(v=>!finite(v)))fail('nonfinite buffer');const length=values.length/a.itemSize;if(key==='position')count=length;}
   if(!Number.isInteger(count)||count<1)fail('empty geometry');if(g.index){if(!sameKeys(g.index,'type,data')||!['Uint16Array','Uint32Array'].includes(g.index.type))fail('invalid indices');const values=decodeBytes(g.index.data,ATTRIBUTE_TYPES[g.index.type]);if(values.some(v=>v>=count))fail('index outside geometry');geometryCounts.set(g.id,values.length);triangles+=values.length/3;}else{geometryCounts.set(g.id,count);triangles+=count/3;}
   for(const a of Object.values(g.attributes))if(decodeBytes(a.data,ATTRIBUTE_TYPES[a.type]).length/a.itemSize!==count)fail('attribute length mismatch');
   for(const group of g.groups)if(!sameKeys(group,'start,count,materialIndex')||![group.start,group.count,group.materialIndex].every(Number.isSafeInteger)||group.start<0||group.count<0||group.materialIndex<0||group.materialIndex>15)fail('invalid geometry group');
  }else fail('unknown geometry kind');
  if(triangles>MAX_TRIANGLES)fail('triangle limit');
 }
 for(const t of doc.textures){if(!sameKeys(t,'id,image,width,height,wrapS,wrapT,magFilter,minFilter,anisotropy,colorSpace,flipY,generateMipmaps,repeat,offset,center,rotation')||typeof t.image!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(t.image)||t.image.length>8*1024*1024||![t.width,t.height].every(n=>Number.isInteger(n)&&n>0&&n<=8192)||![1000,1001,1002].includes(t.wrapS)||![1000,1001,1002].includes(t.wrapT)||![1003,1006].includes(t.magFilter)||![1003,1004,1005,1006,1007,1008].includes(t.minFilter)||!finite(t.anisotropy,16)||t.anisotropy<0||!['','srgb','srgb-linear'].includes(t.colorSpace)||typeof t.flipY!=='boolean'||typeof t.generateMipmaps!=='boolean'||![t.repeat,t.offset,t.center].every(v=>vector(v,2))||!finite(t.rotation))fail('invalid embedded texture');}
 const validateProps=props=>{if(!plain(props))fail('invalid material properties');for(const [key,value] of Object.entries(props)){if(MATERIAL_NUMBERS.includes(key)){if(!finite(value))fail('invalid material number');}else if(MATERIAL_BOOLS.includes(key)){if(typeof value!=='boolean')fail('invalid material flag');}else if(MATERIAL_COLORS.includes(key)){if(!vector(value)||value.some(v=>v<0))fail('invalid material color');}else if(MATERIAL_TEXTURES.includes(key)){if(!texIds.has(value))fail('unknown texture');}else if(key==='normalScale'){if(!vector(value,2))fail('invalid normal scale');}else fail('unknown material property');}};
 for(const m of doc.materials){if(!sameKeys(m,'id,type,name,props,userData')||!MATERIAL_TYPES.has(m.type)||!text(m.name))fail('invalid material');validateProps(m.props);data(m.userData);}
 let roots=0,sceneTriangles=0;for(const n of doc.nodes){if(!sameKeys(n,'id,parentId,type,name,position,quaternion,scale,visible,castShadow,receiveShadow,renderOrder,userData,geometryId,materialIds')||!['group','mesh','line','line-segments','line-loop'].includes(n.type)||!text(n.name)||!vector(n.position)||!vector(n.quaternion,4,1)||Math.abs(Math.hypot(...n.quaternion)-1)>1e-4||!vector(n.scale)||n.scale.some(v=>v<=0)||![n.visible,n.castShadow,n.receiveShadow].every(v=>typeof v==='boolean')||!Number.isInteger(n.renderOrder)||Math.abs(n.renderOrder)>10000||!Array.isArray(n.materialIds)||n.materialIds.length>16||n.materialIds.some(id=>!matIds.has(id)))fail('invalid graph node');if(n.type!=='group'&&(!geoIds.has(n.geometryId)||!n.materialIds.length)||n.type==='group'&&(n.geometryId!==null||n.materialIds.length))fail('node resource mismatch');if(n.type==='mesh'){const count=geometryCounts.get(n.geometryId);if(count%3)fail('mesh requires complete triangles');sceneTriangles+=count/3;if(sceneTriangles>MAX_TRIANGLES)fail('instantiated triangle limit');}if(n.parentId===null)roots++;else if(!nodeIds.has(n.parentId)||n.parentId===n.id)fail('unknown node parent');data(n.userData);let p=n,depth=0;while(p.parentId!==null){if(++depth>64)fail('node cycle or depth limit');p=nodeMap.get(p.parentId);}}
 if(roots!==1)fail('scene must have one graph root');
 const owned=new Set();for(const e of doc.entities){if(!sameKeys(e,'id,label,kind,nodeIds,binding,editable')||!text(e.label)||!['object','wall','floor','opening','assembly','detail','light'].includes(e.kind)||!Array.isArray(e.nodeIds)||!e.nodeIds.length||e.nodeIds.length>500||e.nodeIds.some(id=>!nodeIds.has(id)||owned.has(id))||typeof e.editable!=='boolean')fail('invalid entity');e.nodeIds.forEach(id=>owned.add(id));if(e.binding!==null){if(!plain(e.binding)||!['wall','opening','object'].includes(e.binding.kind)||!text(e.binding.id,120)||Object.keys(e.binding).some(k=>!['kind','id','levelId'].includes(k))||e.binding.levelId!==undefined&&!text(e.binding.levelId,120))fail('invalid authoring binding');}}
 const rect=(r,active=false)=>{const allowed=active?'minX,maxX,minZ,maxZ,label,active,entityId':'minX,maxX,minZ,maxZ';if(!sameKeys(r,allowed)||!['minX','maxX','minZ','maxZ'].every(k=>finite(r[k]))||r.minX>r.maxX||r.minZ>r.maxZ||active&&(!text(r.label)||typeof r.active!=='boolean'||r.entityId!==null&&!entityIds.has(r.entityId)))fail('invalid collision region');};doc.walkRects.forEach(r=>rect(r));doc.colliders.forEach(r=>rect(r,true));
 for(const i of doc.interactions){if(!sameKeys(i,'id,label,pivotId,kind,axis,closed,opened,open,defaultOpen,progress,target,pairedSlider,roomId,colliderIndex,indicatorId,rockerId,faucet')||!text(i.label)||!nodeIds.has(i.pivotId)||!['swing','slide','faucet','light-switch'].includes(i.kind)||!['x','y','z'].includes(i.axis)||![i.closed,i.opened,i.progress,i.target].every(v=>finite(v))||i.progress<0||i.progress>1||i.target<0||i.target>1||typeof i.open!=='boolean'||typeof i.defaultOpen!=='boolean'||!Number.isInteger(i.colliderIndex)||i.colliderIndex< -1||i.colliderIndex>=doc.colliders.length||i.pairedSlider!==null&&!interactionIds.has(i.pairedSlider)||i.roomId!==null&&!text(i.roomId,120)||i.indicatorId!==null&&!matIds.has(i.indicatorId)||i.rockerId!==null&&!nodeIds.has(i.rockerId))fail('invalid interaction');
  if(i.faucet!==null){const f=i.faucet;if(!sameKeys(f,'assemblyId,waterId,streamId,dropIds,splashId,sinkBounds,outlet,bottom')||![f.assemblyId,f.waterId,f.streamId,f.splashId,...f.dropIds].every(id=>nodeIds.has(id))||!Array.isArray(f.dropIds)||f.dropIds.length>16||!finite(f.bottom)||!sameKeys(f.outlet,'x,y,z')||!Object.values(f.outlet).every(v=>finite(v)))fail('invalid faucet');rect(f.sinkBounds);}
 }
 for(const id of [...doc.floors,doc.roofId,doc.labelsId,doc.wallCapsId])if(id!==null&&!nodeIds.has(id))fail('unknown special graph node');
 if(doc.bounds!==null)rect(doc.bounds);data(doc.lightRuns);data(doc.downlights);data(doc.metadata);
 if(!sameKeys(doc.lighting,'mode,roomStates,roomAliases')||!['natural','interior','mixed'].includes(doc.lighting.mode)||!plain(doc.lighting.roomStates)||Object.values(doc.lighting.roomStates).some(v=>typeof v!=='boolean')||!plain(doc.lighting.roomAliases)||Object.values(doc.lighting.roomAliases).some(v=>typeof v!=='string'))fail('invalid lighting');data(doc.lighting);
 if(!plain(doc.palettes)||Object.keys(doc.palettes).length>16)fail('invalid palette map');for(const [name,props] of Object.entries(doc.palettes)){if(!text(name,120)||!plain(props))fail('invalid palette');for(const [id,value] of Object.entries(props)){if(!matIds.has(id))fail('unknown palette material');validateProps(value);}}
 return doc;
}

async function defaultDecodeImage(uri,{flipY=false}={}){const match=uri.match(/^data:([^;]+);base64,(.+)$/),raw=atob(match[2]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));return createImageBitmap(new Blob([bytes],{type:match[1]}),{imageOrientation:flipY?'flipY':'none',premultiplyAlpha:'none',colorSpaceConversion:'none'});}
function applyMaterialProps(material,props,textures){for(const [key,value] of Object.entries(props)){if(MATERIAL_COLORS.includes(key))material[key].fromArray(value);else if(MATERIAL_TEXTURES.includes(key))material[key]=textures.get(value);else if(key==='normalScale')material[key].fromArray(value);else material[key]=value;}material.needsUpdate=true;}

/** Instantiate the same graph for preview, tour, VR and standalone output. */
export async function instantiateSceneDocument(input,{decodeImage=defaultDecodeImage}={}){
 const doc=validateSceneDocument(clone(input)),geometries=new Map(),materials=new Map(),textures=new Map(),images=[],nodeMap=new Map();let disposed=false;
 const dispose=()=>{if(disposed)return;disposed=true;geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());images.forEach(i=>i.close?.());nodeMap.forEach(n=>{n.removeFromParent();n.clear();});};
 try{
  for(const spec of doc.textures){const image=await decodeImage(spec.image,{flipY:spec.flipY,width:spec.width,height:spec.height});images.push(image);if(image.width!==spec.width||image.height!==spec.height)fail('decoded texture dimensions do not match its document');const texture=new THREE.Texture(image);for(const key of ['wrapS','wrapT','magFilter','minFilter','anisotropy','colorSpace','flipY','generateMipmaps','rotation'])texture[key]=spec[key];for(const key of ['repeat','offset','center'])texture[key].fromArray(spec[key]);texture.needsUpdate=true;textures.set(spec.id,texture);}
  for(const spec of doc.geometries){let geometry;if(spec.kind==='primitive')geometry=constructorGeometry(spec.type,spec.parameters);else{geometry=new THREE.BufferGeometry();for(const [name,a] of Object.entries(spec.attributes))geometry.setAttribute(name,new THREE.BufferAttribute(decodeBytes(a.data,ATTRIBUTE_TYPES[a.type]),a.itemSize,a.normalized));if(spec.index)geometry.setIndex(new THREE.BufferAttribute(decodeBytes(spec.index.data,ATTRIBUTE_TYPES[spec.index.type]),1));for(const g of spec.groups)geometry.addGroup(g.start,g.count,g.materialIndex);}geometries.set(spec.id,geometry);}
  for(const spec of doc.materials){const material=new THREE[spec.type]();material.name=spec.name;material.userData=clone(spec.userData);applyMaterialProps(material,spec.props,textures);materials.set(spec.id,material);}
  for(const spec of doc.nodes){const mats=spec.materialIds.map(id=>materials.get(id)),material=mats.length===1?mats[0]:mats,geometry=geometries.get(spec.geometryId),node=spec.type==='mesh'?new THREE.Mesh(geometry,material):spec.type==='line'?new THREE.Line(geometry,material):spec.type==='line-segments'?new THREE.LineSegments(geometry,material):spec.type==='line-loop'?new THREE.LineLoop(geometry,material):new THREE.Group();node.name=spec.name;node.position.fromArray(spec.position);node.quaternion.fromArray(spec.quaternion);node.scale.fromArray(spec.scale);node.visible=spec.visible;node.castShadow=spec.castShadow;node.receiveShadow=spec.receiveShadow;node.renderOrder=spec.renderOrder;node.userData=clone(spec.userData);nodeMap.set(spec.id,node);}
  let group;for(const spec of doc.nodes){const node=nodeMap.get(spec.id);if(spec.parentId===null)group=node;else nodeMap.get(spec.parentId).add(node);}group.updateMatrixWorld(true);
  const entityMap=new Map(doc.entities.map(e=>{const roots=e.nodeIds.map(id=>nodeMap.get(id)),bounds=new THREE.Box3();roots.forEach(r=>bounds.union(new THREE.Box3().setFromObject(r)));return [e.id,{...clone(e),roots,group:roots.length===1?roots[0]:null,bounds}];}));for(const e of entityMap.values())for(const root of e.roots)root.traverse(o=>{o.userData.sceneEntityId=e.id;o.userData.entityId=e.id;});
  const colliders=clone(doc.colliders),interactions=doc.interactions.map(spec=>{const item={...clone(spec),pivot:nodeMap.get(spec.pivotId),collider:spec.colliderIndex<0?{minX:0,maxX:0,minZ:0,maxZ:0,active:false}:colliders[spec.colliderIndex]};if(spec.indicatorId)item.indicator=materials.get(spec.indicatorId);if(spec.rockerId)item.rocker=nodeMap.get(spec.rockerId);if(spec.faucet){const f=spec.faucet;item.faucet={...clone(f),assembly:nodeMap.get(f.assemblyId),water:nodeMap.get(f.waterId),stream:nodeMap.get(f.streamId),drops:f.dropIds.map(id=>nodeMap.get(id)),splash:nodeMap.get(f.splashId)};}return item;});
  const rawLights=new Map(Object.entries(doc.lighting.roomStates)),canonical=id=>doc.lighting.roomAliases[id]||id;let lighting=doc.lighting.mode,elapsed=0;
  const getRoomLight=id=>rawLights.get(canonical(id))??false,getEffectiveRoomLight=id=>lighting!=='natural'&&getRoomLight(id);
  const roomMaterials=[...materials.values()].filter(m=>m.userData.roomId&&m.emissive),baseEmission=new Map(roomMaterials.map(m=>[m,m.name.startsWith('分區照明')?1.6:m.emissiveMap?1.35:m.emissiveIntensity||1.6]));
  const applyLights=()=>{for(const m of roomMaterials)m.emissiveIntensity=getEffectiveRoomLight(m.userData.roomId)?baseEmission.get(m):0;for(const item of interactions.filter(i=>i.kind==='light-switch')){item.open=getEffectiveRoomLight(item.roomId);if(item.indicator)item.indicator.emissiveIntensity=item.open?.06:.6;if(item.rocker)item.rocker.rotation.x=item.open?-.09:.09;}};
  const setRoomLight=(id,value)=>{id=canonical(id);if(!rawLights.has(id))return false;rawLights.set(id,Boolean(value));applyLights();return true;},setAllRoomLights=value=>{for(const id of rawLights.keys())rawLights.set(id,Boolean(value));applyLights();};
  const setObjectOpen=(id,value)=>{const item=interactions.find(i=>i.id===id);if(!item)return false;if(item.kind==='light-switch')return setRoomLight(item.roomId,value);item.open=Boolean(value);item.target=item.open?1:0;if(item.open&&item.pairedSlider){const peer=interactions.find(i=>i.id===item.pairedSlider);peer.open=false;peer.target=0;}return true;};
  const update=(dt=1)=>{if(disposed)return;elapsed+=Math.min(.06,Math.max(0,Number.isFinite(dt)?dt:0));for(const item of interactions){
   if(item.faucet){const f=item.faucet;f.water.updateWorldMatrix(true,false);const inverse=new THREE.Matrix4().copy(f.water.matrixWorld).invert(),localTop=new THREE.Vector3(f.outlet.x,f.outlet.y,f.outlet.z).applyMatrix4(inverse),localBottom=new THREE.Vector3(f.outlet.x,f.bottom,f.outlet.z).applyMatrix4(inverse),top=localTop.y,height=top-localBottom.y;f.water.visible=Boolean(item.open);if(item.open){const pulse=1+Math.sin(elapsed*16)*.055;f.stream.scale.x=pulse;f.stream.scale.z=pulse;const margin=Math.min(.011,height*.18);f.drops.forEach((drop,n)=>{const phase=(elapsed*2.8+n/f.drops.length)%1;drop.position.y=top-margin-phase*(height-2*margin);});const spread=.88+.12*Math.sin(elapsed*11);f.splash.scale.x=.017*spread;f.splash.scale.z=.017*spread;}}
   if(item.kind==='light-switch')continue;item.progress=THREE.MathUtils.lerp(item.progress,item.target,Math.min(1,Math.max(0,dt)*7));if(Math.abs(item.progress-item.target)<.001)item.progress=item.target;const value=THREE.MathUtils.lerp(item.closed,item.opened,item.progress);if(item.kind==='slide')item.pivot.position[item.axis]=value;else item.pivot.rotation[item.axis]=value;item.pivot.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(item.pivot);Object.assign(item.collider,{minX:b.min.x,maxX:b.max.x,minZ:b.min.z,maxZ:b.max.z});
  }};
  const runtime={document:doc,group,nodeMap,entityMap,textureMap:textures,materialMap:materials,roof:nodeMap.get(doc.roofId)||new THREE.Group(),labels:nodeMap.get(doc.labelsId)||new THREE.Group(),wallCaps:nodeMap.get(doc.wallCapsId)||new THREE.Group(),floors:doc.floors.map(id=>nodeMap.get(id)),colliders,interactions,walkRects:clone(doc.walkRects),bounds:clone(doc.bounds),lightRuns:clone(doc.lightRuns),downlights:clone(doc.downlights),update,setObjectOpen,resetObjects(){for(const item of interactions)if(item.kind!=='light-switch')setObjectOpen(item.id,item.defaultOpen);setAllRoomLights(true);},getRoomLight,getEffectiveRoomLight,setRoomLight,setAllRoomLights,setLighting(mode){if(!['natural','interior','mixed'].includes(mode))return false;lighting=mode;applyLights();return true;},setPalette(mode){if(!doc.palettes[mode])return false;for(const [id,props] of Object.entries(doc.palettes[mode]))applyMaterialProps(materials.get(id),props,textures);applyLights();return true;},setWallsTransparent(value){for(const material of materials.values())if(material.userData.batchTransparent){material.opacity=value?.2:1;material.depthWrite=!value;material.needsUpdate=true;}group.traverse(o=>{if(o.isMesh&&(Array.isArray(o.material)?o.material:[o.material]).some(m=>m.userData.batchTransparent))o.castShadow=!value;});},dispose};
  applyLights();update(0);return runtime;
 }catch(error){dispose();throw error;}
}

/** Pure JSON edits apply to the actual displayed entity, never another model. */
export function editSceneEntity(input,command,{recompile}={}){
 const doc=clone(validateSceneDocument(input));if(!plain(command)||Object.keys(command).some(k=>!['id','position','rotation','scale','delete','label'].includes(k)))fail('unknown edit command');const entity=doc.entities.find(e=>e.id===command.id);if(!entity||!entity.editable)fail('entity is not editable');
 if(entity.binding&&['wall','opening'].includes(entity.binding.kind)&&['position','rotation','scale','delete'].some(k=>Object.hasOwn(command,k))){if(typeof recompile!=='function')fail('parametric wall/opening edits require its authoring compiler');return validateSceneDocument(recompile(doc,entity,command));}
 const nodes=new Map(doc.nodes.map(n=>[n.id,n])),roots=entity.nodeIds.map(id=>nodes.get(id));if(roots.length!==1)fail('edit requires one canonical entity root');const root=roots[0],matrixWorld=(id,cache=new Map())=>{if(cache.has(id))return cache.get(id);const n=nodes.get(id),local=new THREE.Matrix4().compose(new THREE.Vector3(...n.position),new THREE.Quaternion(...n.quaternion),new THREE.Vector3(...n.scale)),world=n.parentId?matrixWorld(n.parentId,cache).clone().multiply(local):local;cache.set(id,world);return world;},before=matrixWorld(root.id);
 if(command.position!==undefined){if(!vector(command.position))fail('invalid entity position');root.position=[...command.position];}
 if(command.rotation!==undefined){if(!vector(command.rotation,3,36000))fail('invalid entity rotation');root.quaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(...command.rotation.map(n=>n*Math.PI/180),'YXZ')).toArray();}
 if(command.scale!==undefined){if(!vector(command.scale)||command.scale.some(n=>n<.001||n>1000))fail('invalid entity scale');root.scale=[...command.scale];}
 if(command.label!==undefined){if(!text(command.label)||!command.label.trim())fail('invalid entity label');entity.label=command.label;root.name=command.label;}
 const descendants=new Set(entity.nodeIds);let changed=true;while(changed){changed=false;for(const n of doc.nodes)if(descendants.has(n.parentId)&&!descendants.has(n.id)){descendants.add(n.id);changed=true;}}
 if(command.delete!==undefined&&typeof command.delete!=='boolean')fail('invalid delete flag');
 const delta=matrixWorld(root.id).multiply(before.clone().invert()),point=p=>new THREE.Vector3(...p).applyMatrix4(delta),rect=r=>{const points=[[r.minX,0,r.minZ],[r.minX,0,r.maxZ],[r.maxX,0,r.minZ],[r.maxX,0,r.maxZ]].map(point),b=new THREE.Box3().setFromPoints(points);r.minX=b.min.x;r.maxX=b.max.x;r.minZ=b.min.z;r.maxZ=b.max.z;};
 for(const i of doc.interactions)if(descendants.has(i.pivotId)&&i.faucet){const original=i.faucet.outlet,p=point([original.x,original.y,original.z]),bottom=point([original.x,i.faucet.bottom,original.z]);i.faucet.outlet={x:p.x,y:p.y,z:p.z};i.faucet.bottom=bottom.y;rect(i.faucet.sinkBounds);}
 for(const c of doc.colliders)if(c.entityId===entity.id)rect(c);
 if(command.delete){const removed=new Set(doc.interactions.filter(i=>descendants.has(i.pivotId)).map(i=>i.id));const removeCollider=new Set(doc.interactions.filter(i=>removed.has(i.id)).map(i=>i.colliderIndex).filter(i=>i>=0));doc.interactions=doc.interactions.filter(i=>!removed.has(i.id));for(const i of doc.interactions)if(removed.has(i.pairedSlider))i.pairedSlider=null;const kept=[],indexMap=new Map();doc.colliders.forEach((c,index)=>{if(c.entityId!==entity.id&&!removeCollider.has(index)){indexMap.set(index,kept.length);kept.push(c);}});doc.colliders=kept;for(const i of doc.interactions)i.colliderIndex=i.colliderIndex<0?-1:indexMap.get(i.colliderIndex)??-1;doc.nodes=doc.nodes.filter(n=>!descendants.has(n.id));doc.entities=doc.entities.filter(e=>e.id!==entity.id);doc.floors=doc.floors.filter(id=>!descendants.has(id));for(const key of ['roofId','labelsId','wallCapsId'])if(descendants.has(doc[key]))doc[key]=null;}
 return validateSceneDocument(doc);
}
