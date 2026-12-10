import * as THREE from '../../../node_modules/three/build/three.module.js';
import {captureSceneDocument} from '../../../src/frontend/runtime/scene-document.js';
import {buildInterior} from './plan-interior.js';
import {PLAN,X,Z,roomRects,solidWalls,windows} from './plan-data.js';
import {SPACE_VIEWS} from './navigation-spaces.js';

// This case adapter is opt-in. The reusable scene format and runtime do not
// import case coordinates, branding, or an original reference image.
export function classifyResidenceEntities(interior){
 const root=interior.group;root.updateMatrixWorld(true);
 const owned=new Map(),box=o=>new THREE.Box3().setFromObject(o),allNames=o=>{const names=[];o.traverse(n=>{if(n.name)names.push(n.name);});return names;};
 const set=(o,id,label,kind='object',editable=true)=>{if(o===root||owned.has(o))return false;o.userData.sceneEntity={id,label,kind,editable};owned.set(o,id);return true;};
 const within=(bounds,a,pad=.01)=>!bounds.isEmpty()&&bounds.min.x>=a.minX-pad&&bounds.max.x<=a.maxX+pad&&bounds.min.z>=a.minZ-pad&&bounds.max.z<=a.maxZ+pad;
 set(interior.roof,'building-ceiling','天花、燈槽與嵌燈','assembly',false);
 set(interior.labels,'building-labels','空間標示','detail',false);
 set(interior.wallCaps,'building-cut-caps','剖切牆頂','detail',false);
 const children=[...root.children];
 // Complete opening assemblies include actual moving leaves, stationary frames,
 // fixed panes, curtains, and thresholds. Their interactions keep the same IDs.
 for(const w of windows){
  const horizontal=w.axis==='x',region=horizontal?{minX:X(w.a-32),maxX:X(w.b+32),minZ:Z(w.line-35),maxZ:Z(w.line+15)}:{minX:X(w.line-15),maxX:X(w.line+15),minZ:Z(w.a-6),maxZ:Z(w.b+6)},id='opening-'+w.id;
  for(const o of children){if(owned.has(o))continue;const b=box(o),names=allNames(o);if(within(b,region,.015)&&(names.some(n=>n.startsWith(w.label))||o.userData.floor||o.isMesh&&o.material?.transparent||o.userData.dynamic))set(o,id,w.label,'opening');}
 }
 const furnitureFamilies=[
  ['asset-sofa','客廳沙發',names=>names.some(n=>/^沙發/.test(n))],
  ['asset-fridge','冰箱',names=>names.some(n=>/^冰箱/.test(n))],
  ['asset-massage','按摩椅',names=>names.some(n=>/^按摩椅/.test(n))],
  ['asset-child-bed','小孩房床',names=>names.some(n=>/^小孩房(?:床|1820)/.test(n))],
  ['asset-master-bed','主臥床',names=>names.some(n=>/^主臥(?:床頭$|床被|枕頭|床架|1820)/.test(n))],
 ];
 // Architectural names can contain a furniture word (e.g. a wall behind a
 // sofa). Match furniture only after excluding the source architecture flags.
 for(const o of children){if(owned.has(o)||o.userData.enclosure||o.userData.floor)continue;const names=allNames(o);for(const [id,label,match] of furnitureFamilies)if(match(names)){set(o,id,label);break;}}
 // Repeated chairs remain distinct instances even when their source labels match.
 for(const [index,o] of children.entries())if(!owned.has(o)&&o.isGroup&&o.name&&!o.userData.dynamic)set(o,'asset-group-'+index,o.name);
 for(const c of interior.colliders){if(c.active!==undefined)continue;if(/沙發/.test(c.label))c.sceneEntityId='asset-sofa';else if(/^冰箱/.test(c.label))c.sceneEntityId='asset-fridge';else if(/按摩椅/.test(c.label))c.sceneEntityId='asset-massage';else if(c.label==='小孩房')c.sceneEntityId='asset-child-bed';else if(c.label==='主臥')c.sceneEntityId='asset-master-bed';}
 const kitchen={minX:X(1348),maxX:X(1450),minZ:Z(430),maxZ:Z(950)};
 for(const o of children){if(owned.has(o)||o.userData.enclosure||o.userData.floor)continue;const b=box(o);if(within(b,kitchen,.01))set(o,'asset-kitchen-suite','廚房流理臺、爐具與排油煙機');}
 for(const c of interior.colliders)if(c.label&&/水槽下櫃|爐區及工作檯|洗碗機/.test(c.label))c.sceneEntityId='asset-kitchen-suite';
 // Static collider footprints provide assembly ownership for cabinet shells,
 // shelves, handles, bowls, and other unnamed helper meshes. Smaller footprints
 // win; architecture and room floors never become part of a furniture assembly.
 const staticFixtures=interior.colliders.map((c,index)=>({c,index})).filter(({c})=>c.active===undefined&&c.label&&!/牆|窗|門框|門楣|陽台外緣|欄杆|地坪|門檻/.test(c.label)).sort((a,b)=>(a.c.maxX-a.c.minX)*(a.c.maxZ-a.c.minZ)-(b.c.maxX-b.c.minX)*(b.c.maxZ-b.c.minZ));
 for(const {c,index} of staticFixtures){const existing=children.find(o=>owned.has(o)&&o.isGroup&&o.name===c.label&&within(box(o),c,.04));c.sceneEntityId=c.sceneEntityId||(existing?owned.get(existing):'asset-fixture-'+index);
  for(const o of children){if(owned.has(o)||o.userData.enclosure||o.userData.floor)continue;const b=box(o);if(within(b,c,.045))set(o,c.sceneEntityId,c.label);}
 }
 // Each faucet assembly and its separately animated water belongs to its nearby
 // fixture. Transforming the fixture then transforms both, rather than leaving
 // sound, water, or handles behind at the old location.
 for(const item of interior.interactions){
  if(item.faucet){const assembly=item.faucet.assembly,water=item.faucet.water;let id=owned.get(assembly),label=assembly.userData.sceneEntity?.label;
   if(!id){const c=staticFixtures.find(({c})=>within(box(assembly),c,.06))?.c;id=c?.sceneEntityId||'asset-'+item.id;label=c?.label||item.label;set(assembly,id,label);}
   set(water,id,label);continue;
  }
  if(!owned.has(item.pivot)){const prefix=staticFixtures.find(({c})=>item.label?.startsWith(c.label))?.c;if(prefix)set(item.pivot,prefix.sceneEntityId,prefix.label);else set(item.pivot,'interactive-'+item.id,item.label,item.kind==='light-switch'?'light':'opening');}
 }
 const wallNames=new Map(solidWalls.map(([label],index)=>[label,'wall-section-'+(index+1)]));
 for(const o of children){if(owned.has(o))continue;
  if(o.userData.floor){set(o,'floor-'+(owned.size+1),o.name||'地坪','floor',false);continue;}
  if(wallNames.has(o.name)){set(o,wallNames.get(o.name),o.name,'wall');for(const c of interior.colliders)if(c.label===o.name)c.sceneEntityId=wallNames.get(o.name);continue;}
  if(o.isGroup&&o.name){set(o,'asset-group-'+(owned.size+1),o.name);continue;}
  set(o,'detail-'+(owned.size+1),o.name||'附屬構件 '+(owned.size+1),o.userData.enclosure?'wall':'detail');
 }
 // Remove references to empty ownership groups (e.g. a source collider with no
 // independently rendered object) rather than creating invisible selectable IDs.
 const ids=new Set([...owned.values()]);for(const c of interior.colliders)if(c.sceneEntityId&&!ids.has(c.sceneEntityId))delete c.sceneEntityId;
 return {entities:ids.size,taggedRoots:owned.size};
}

export function createResidenceSceneDocument(options={}){
 const interior=buildInterior();
 try{
  classifyResidenceEntities(interior);
  return captureSceneDocument(interior,{name:'序光寓所',paletteModes:['warm','stone'],...options,metadata:{
   ceiling:PLAN.ceiling,spaces:SPACE_VIEWS,
   roomRects:roomRects.map(r=>({id:r.id,label:r.label,minX:X(r.rect[0]),maxX:X(r.rect[2]),minZ:Z(r.rect[1]),maxZ:Z(r.rect[3])})),
   roomAliases:{'dining-appliances':'dining','entry-coats':'entry','study-left':'study','storage-lower':'storage','storage-link':'storage','master-entry':'master','master-bath-extension':'master-bath'},
   source:{kind:'private-procedural-migration',coordinateUnits:'m',scaleMeasured:false},
   ...(options.metadata||{}),
  }});
 }finally{interior.dispose();}
}
