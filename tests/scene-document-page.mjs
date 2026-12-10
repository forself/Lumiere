import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {SceneDocumentPage,sceneDocumentDefinition} from '../src/frontend/runtime/SceneDocumentPage.js';
import {captureSceneDocument,instantiateSceneDocument,validateSceneDocument} from '../src/frontend/runtime/scene-document.js';
import {entityGroup,entityLocalBounds,installDocumentEditing,batchSceneDocument} from '../src/frontend/runtime/document-editing.js';
import {captureDocumentView,restoreDocumentView,validateDocumentView,createSceneDocumentHtml} from '../src/frontend/runtime/scene-document-export.js';
import {NumberInput} from '../lib/ui_components/form/NumberInput/NumberInput.js';
import {validateToolPageDefinition} from '../lib/page-generator/ToolPageDefinition.js';
import {clearSceneDocumentSession} from '../src/frontend/runtime/scene-document-session.js';

clearSceneDocumentSession();
let checks=0;const issues=[];const check=(value,label)=>{assert.ok(value,label);checks++;};
const near=(a,b,label)=>check(Math.abs(a-b)<1e-6,`${label}: ${a} vs ${b}`);
const copy=value=>JSON.parse(JSON.stringify(value));
function fixture(){
 const group=new THREE.Group(),material=new THREE.MeshStandardMaterial({color:'#628cab'}),floor=new THREE.Mesh(new THREE.BoxGeometry(12,.1,12),material);floor.position.y=-.05;floor.userData.floor=true;floor.userData.sceneEntity={id:'floor',label:'Generic Floor',kind:'floor',editable:false};group.add(floor);
 const item=new THREE.Group();item.name='Generic test seat';item.userData.sceneEntity={id:'seat',label:'Generic Seat',kind:'object',editable:true};const a=new THREE.Mesh(new THREE.BoxGeometry(2,.25,1),material);a.position.y=.75;const b=new THREE.Mesh(new THREE.BoxGeometry(2,1,.15),material);b.position.set(0,1.25,.425);item.add(a,b);group.add(item);
 const door=new THREE.Group();door.position.set(-3,0,0);door.userData.sceneEntity={id:'door',label:'Generic Door',kind:'opening',editable:true};door.userData.dynamic=true;const leaf=new THREE.Mesh(new THREE.BoxGeometry(.1,2,1),material);leaf.position.set(0,1,.5);door.add(leaf);group.add(door);
 const roof=new THREE.Group(),labels=new THREE.Group(),wallCaps=new THREE.Group();roof.name='Generic Roof';group.add(roof,labels,wallCaps);
 const collider={minX:-3.05,maxX:-2.95,minZ:0,maxZ:1,active:true,sceneEntityId:'door'};
 const interior={group,roof,labels,wallCaps,floors:[floor],colliders:[collider],walkRects:[{minX:-6,maxX:6,minZ:-6,maxZ:6}],interactions:[{id:'door-toggle',pivot:door,kind:'swing',axis:'y',closed:0,opened:Math.PI/2,open:false,defaultOpen:false,progress:0,target:0,collider}],bounds:{minX:-6,maxX:6,minZ:-6,maxZ:6}};
 const document=captureSceneDocument(interior,{name:'Generic testing scene',metadata:{spaces:{overview:{position:[7,6,8],target:[0,1,0]},room:{position:[0,1.65,3],target:[0,1.65,0]}}}});
 group.traverse(o=>o.geometry?.dispose());material.dispose();return document;
}
class Canvas{
 constructor(){this.handlers=new Map();this.captured=null;}
 addEventListener(type,fn){if(!this.handlers.has(type))this.handlers.set(type,new Set());this.handlers.get(type).add(fn);}
 removeEventListener(type,fn){this.handlers.get(type)?.delete(fn);}
 fire(type,event={}){for(const fn of this.handlers.get(type)||[])fn({clientX:400,clientY:300,button:0,pointerId:1,preventDefault(){},stopImmediatePropagation(){},...event});}
 getBoundingClientRect(){return {left:0,top:0,width:800,height:600};}setPointerCapture(id){this.captured=id;}hasPointerCapture(id){return this.captured===id;}releasePointerCapture(){this.captured=null;}focus(){}
}
function viewport(runtime){
 const camera=new THREE.PerspectiveCamera(62,4/3,.05,1000);camera.position.set(7,6,8);camera.lookAt(0,1,0);camera.updateMatrixWorld(true);
 return {interior:runtime,scene:new THREE.Scene(),camera,orbit:{target:new THREE.Vector3(0,1,0)},state:{ready:true,view:'overview',walking:false,lighting:'mixed',palette:'warm',weather:'rain',timeOfDay:'dusk'},volume:.2,updates:[],
 requestRender(){},invalidate(){},replaceInterior(next){this.interior.dispose();this.interior=next;return true;},getSoundState(){return {enabled:false,volume:this.volume};},getVRStatus(){return {supported:false,presenting:false};},
 setView(value){this.state.view=value;return true;},setWalkMode(value){this.state.walking=value;},setWeather(value){this.state.weather=value;},setTimeOfDay(value){this.state.timeOfDay=value;},setLighting(value){this.state.lighting=value;},setPalette(value){this.state.palette=value;},setSoundVolume(value){this.volume=value;},canStand(){return true;},syncAngles(){}};
}
const original=fixture(),page=new SceneDocumentPage({document:original,editing:true});
page.runtime=await instantiateSceneDocument(original);page.viewport=viewport(page.runtime);const controls=new Map(),notifications=[],changes=[];page.options.onChange=value=>changes.push(value);page.message=value=>notifications.push(value);page.sync=()=>{};
page.c=id=>{if(!controls.has(id))controls.set(id,{value:null,setValue(value){this.value=value;},getValue(){return this.value;},setText(value){this.text=value;}});return controls.get(id);};
try{
 check(validateToolPageDefinition(sceneDocumentDefinition(original)).valid,'Document scene uses a valid registered B4A definition');
 const none=new SceneDocumentPage();check(none.document===null&&!none.runtime&&!none.viewport,'Empty page has no private scene default and creates no engine');
 const unchanged=JSON.stringify(original);page.select('seat');check(page.selected==='seat'&&page.propertiesOpen,'Selecting an actual entity opens its property editor');near(page.c('doc-width').getValue(),2,'Actual mesh width');near(page.c('doc-depth').getValue(),1,'Actual mesh depth');
 Object.entries({x:1.25,y:.4,z:-1.75,yaw:37,pitch:12,roll:-4,width:3,height:2,depth:1.5}).forEach(([key,value])=>page.c('doc-'+key).setValue(value));check(await page.applyProperties(),'Move/rotate/resize transaction succeeds');
 const transformed=entityGroup(page.runtime,'seat'),extent=entityLocalBounds(transformed).getSize(new THREE.Vector3()).multiply(transformed.scale);assert.deepEqual(transformed.position.toArray(),[1.25,.4,-1.75]);checks++;near(extent.x,3,'Resized width');near(extent.y,2,'Resized height');near(extent.z,1.5,'Resized depth');
 const angles=new THREE.Euler().setFromQuaternion(transformed.quaternion,'YXZ');near(angles.y*180/Math.PI,37,'Yaw');near(angles.x*180/Math.PI,12,'Pitch');near(angles.z*180/Math.PI,-4,'Roll');check(page.past.length===1&&page.future.length===0,'Whole user transaction creates one undo item');check(JSON.stringify(original)===unchanged,'Edits do not mutate original JSON');
 const edited=copy(page.document);await page.history(-1);assert.deepEqual(page.document,original);checks++;await page.history(1);assert.deepEqual(page.document,edited);checks++;check(changes.length===3,'Changes are reported after edit, undo and redo');
 let download;page.download=(blob,name)=>{download={blob,name};};page.saveJson();check(download.name.endsWith('.json'),'JSON export is downloaded');const saved=JSON.parse(await download.blob.text());validateSceneDocument(saved);check(saved.metadata.savedView.weather==='rain'&&saved.metadata.savedView.timeOfDay==='dusk'&&saved.metadata.savedView.soundVolume===.2,'JSON export retains weather, time and volume');
 const savedRuntime=await instantiateSceneDocument(saved);assert.deepEqual(entityGroup(savedRuntime,'seat').position.toArray(),[1.25,.4,-1.75]);checks++;near(entityLocalBounds(entityGroup(savedRuntime,'seat')).getSize(new THREE.Vector3()).multiply(entityGroup(savedRuntime,'seat').scale).x,3,'Exported canonical geometry retains size');savedRuntime.dispose();
 page.select('floor');const readonly=JSON.stringify(page.document);check(!(await page.commitEdit({id:'floor',position:[99,0,0]})),'Read-only architecture refuses transformation');check(JSON.stringify(page.document)===readonly,'Read-only edit cannot alter document');
 page.select('seat');await page.removeSelected();check(!page.document.entities.some(e=>e.id==='seat')&&!entityGroup(page.runtime,'seat'),'Delete removes actual runtime entity');await page.history(-1);check(!!entityGroup(page.runtime,'seat'),'Undo restores deleted geometry');await page.history(1);check(!entityGroup(page.runtime,'seat'),'Redo removes geometry again');
 const invalidView={...captureDocumentView(page.viewport),quaternion:[0,0,0,0]};assert.throws(()=>validateDocumentView(invalidView));checks++;
 for(const patch of [{extra:true},{soundVolume:-1},{weather:'__proto__'},{timeOfDay:'constructor'},{zoom:0},{fov:180},{position:[1,2,Infinity]}]){assert.throws(()=>validateDocumentView({...captureDocumentView(page.viewport),...patch}));checks++;}
 const view=captureDocumentView(page.viewport);page.viewport.camera.position.set(0,0,0);page.viewport.state.weather='clear';restoreDocumentView(page.viewport,view);assert.deepEqual(page.viewport.camera.position.toArray(),view.position);checks++;check(page.viewport.state.weather==='rain'&&page.viewport.volume===.2,'View restore applies environment and volume without enabling sound');
 const oldView=copy(view);delete oldView.weather;delete oldView.timeOfDay;restoreDocumentView(page.viewport,oldView);check(page.viewport.state.weather==='clear'&&page.viewport.state.timeOfDay==='noon','Old view stays backward compatible');
 const definition=sceneDocumentDefinition(original),find=(node,id)=>node.id===id?node:(node.children||[]).map(n=>find(n,id)).find(Boolean),numberOptions=find(definition.root,'doc-y').options;
 const format=NumberInput.prototype._formatValue.call({options:{precision:0,...numberOptions}},1.65);if(Math.abs(Number(format)-1.65)>.00001)issues.push({kind:'number-precision',actual:format,expected:'1.65',detail:'Transform field display rounds fractional meters; blur can then change the value.'});
 const canStandCalls=[];page.viewport.canStand=(...args)=>{canStandCalls.push(args);return true;};restoreDocumentView(page.viewport,{...view,walking:true,position:[1,8.65,1]});if(canStandCalls.at(-1)?.[2]!==8.65)issues.push({kind:'saved-walk-height',actual:canStandCalls.at(-1),expected:[1,1,8.65],detail:'Walk view restoration checks floor/collision at the current camera height instead of the saved floor.'});
 // Real THREE rays verify pointer-to-world movement rather than a mocked hit.
 const nested=await instantiateSceneDocument(original),seat=entityGroup(nested,'seat'),parent=new THREE.Group();parent.rotation.y=Math.PI/2;seat.removeFromParent();nested.group.add(parent);parent.add(seat);nested.group.updateMatrixWorld(true);
 const canvas=new Canvas(),camera=new THREE.OrthographicCamera(-4,4,3,-3,.1,30);camera.position.set(0,10,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
 const commits=[],viewEdit={canvas,camera,interior:nested,requestRender(){},invalidate(){}},binding=installDocumentEditing(viewEdit,{isEditing:()=>true,onSelect(){},onCommit:value=>commits.push(value)});
 const start=seat.getWorldPosition(new THREE.Vector3()),localStart=seat.position.clone();canvas.fire('pointerdown');canvas.fire('pointermove',{clientX:500});const moved=seat.getWorldPosition(new THREE.Vector3());canvas.fire('pointerup',{clientX:500});
 check(commits.length===1,'An actual ray-driven drag produces one canonical command');near(seat.position.distanceTo(localStart),0,'Preview transform is reverted before committing');
 if(Math.abs(moved.x-start.x-1)>.001||Math.abs(moved.z-start.z)>.001)issues.push({kind:'nested-drag-coordinate-space',actual:moved.toArray(),expected:[start.x+1,start.y,start.z],detail:'World-space drag delta is added directly to parent-local group.position.'});
 const beforeCancel=commits.length;canvas.fire('pointerdown');canvas.fire('pointermove',{clientX:450});canvas.fire('pointercancel');canvas.fire('pointerup',{clientX:450});check(commits.length===beforeCancel&&seat.position.distanceTo(localStart)<1e-6,'Pointer cancellation restores geometry and commits nothing');binding.destroy();check([...canvas.handlers.values()].every(set=>!set.size),'Editing listeners are removed');nested.dispose();
 // Batched immutable meshes stay selectable as one semantic entity; dynamic door stays unmerged.
 const batching=await instantiateSceneDocument(original),beforeBounds=entityLocalBounds(entityGroup(batching,'seat'));const stats=batchSceneDocument(batching),afterBounds=entityLocalBounds(entityGroup(batching,'seat'));check(stats.after<stats.before,'Entity batching reduces draw meshes');check(beforeBounds.min.distanceTo(afterBounds.min)<1e-6&&beforeBounds.max.distanceTo(afterBounds.max)<1e-6,'Entity batching preserves geometry extent');check(batching.interactions[0].pivot.parent!==null,'Dynamic door pivot survives batching');batching.dispose();
 const runtime={format:'lumiere-standalone-runtime',version:1,entry:'lumiere-offline/src/frontend/runtime/scene-document-standalone-entry.js',modules:[{path:'src/frontend/runtime/scene-document-standalone-entry.js',id:'lumiere-offline/src/frontend/runtime/scene-document-standalone-entry.js',source:'export const ready=true;',sha256:'a'.repeat(64)}],css:'body{margin:0}',sourceHashes:{'src/frontend/runtime/scene-document-standalone-entry.js':'a'.repeat(64)},licenses:[{name:'test fixture',text:'Synthetic fixture'}]};
 const hostile=copy(original);hostile.name='</script><script>globalThis.injected=1</script>';const html=await createSceneDocumentHtml(hostile,view,runtime);check(!html.includes('</script><script>globalThis.injected'),'Hostile scene title stays inert in HTML');check(html.includes('Content-Security-Policy')&&!html.includes('https://'),'Standalone HTML contains CSP and no remote resource requirement');
 const resumed=new SceneDocumentPage();check(resumed.document?.name===page.document.name&&resumed.document!==page.document,'Returning to the page resumes an isolated copy of the user-selected scene');clearSceneDocumentSession();check(!new SceneDocumentPage().document,'Clearing the tab session restores the empty public loader');
 const result={checks,issues};assert.deepEqual(issues,[],JSON.stringify(issues));console.log('PASS '+checks+' generic document assertions: '+"tests/scene-document-page.mjs");
}finally{page.runtime?.dispose();page.selectionHelper?.geometry.dispose();page.selectionHelper?.material.dispose();clearSceneDocumentSession();}
