import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../node_modules/three/build/three.module.js';
import {DesignerPage} from '../src/frontend/designer/DesignerPage.js';
import {ProjectBundleEditor} from '../src/frontend/designer/ProjectBundleEditor.js';
import {captureDesignerStandaloneView,exportDesignerStandaloneHtml,cancelDesignerStandaloneHtml,syncDesignerHtmlExportControls} from '../src/frontend/designer/standalone-export.js';
import {exportStandaloneHtml,STANDALONE_ENTRY} from '../src/frontend/tour/standalone-export.js';
import {validateBundle} from '../src/frontend/designer/project-bundle.js';
import {validateToolPageDefinition} from '../lib/page-generator/ToolPageDefinition.js';
import {syntheticPng,syntheticBoxGlb} from './synthetic-fixtures.mjs';

const definition=JSON.parse(await readFile('definitions/designer.page.json','utf8'));
const checkedDefinition=validateToolPageDefinition(definition,{componentNames:['BasicButton','Heading','Text','NumberInput','UploadButton','Dropdown','TextInput','YouTubePreview','DesignViewport','FrameViewport','SheetViewport']});
assert.equal(checkedDefinition.valid,true,JSON.stringify(checkedDefinition.errors));
const nodes=new Map(),parents=new Map();
const visit=(node,parent)=>{nodes.set(node.id,node);parents.set(node.id,parent);for(const child of node.children||[])visit(child,node.id);};visit(definition.root,null);
assert.equal(nodes.get('design-export-html').component,'BasicButton');
assert.equal(nodes.get('design-export-html').events.onClick,'file.export.html');
assert.equal(nodes.get('design-export-html-cancel').events.onClick,'file.export.html-cancel');
assert.equal(parents.get('design-export-html'),'design-primary-actions','direct export remains reachable when secondary file controls collapse');
const pageSource=await readFile('src/frontend/designer/DesignerPage.js','utf8');
assert(pageSource.includes("['file.export.html',()=>this.exportHtml()]"));
assert(pageSource.includes('this.htmlExportAbort?.abort()'),'route disposal cancels pending export');

const tourDefinition=JSON.parse(await readFile('definitions/tour.page.json','utf8'));
const code='export const syntheticExportFixture=true;',sha=createHash('sha256').update(code).digest('hex');
const runtime={format:'lumiere-standalone-runtime',version:1,entry:STANDALONE_ENTRY,definition:tourDefinition,modules:[{id:STANDALONE_ENTRY,path:'src/frontend/tour/standalone-entry.js',source:code,sha256:sha}],css:'html,body,#app{height:100%;margin:0}',licenses:[{name:'Synthetic test runtime',text:'Independently authored fixture; production runtime closure is verified separately.'}],sourceHashes:{'src/frontend/tour/standalone-entry.js':sha}};
const actualExporter=(project,options)=>exportStandaloneHtml(project,{...options,runtime});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
function fixture(){
 const page=new DesignerPage();
 page.store.execute({type:'floor.update',name:'一樓',height:3.6});
 page.store.execute({type:'floor.add',copy:true});
 page.store.execute({type:'floor.update',name:'二樓測試空間',height:3.2});
 const levelId=page.store.building.activeLevelId,png=syntheticPng(),image={close(){}};
 const camera=new THREE.PerspectiveCamera(45,1,.1,200);camera.position.set(7,8,9);
 const scene={mode:'scene',renderer:{},camera,controls:{target:new THREE.Vector3(0,1,0)},walk:{active:false},allFloors:false,roof:true,showLabels:false,interiorMode:'auto',streetMode:'auto',importedAssets:new Map([['table',{source:syntheticBoxGlb().buffer}]]),materialEntries:[{id:'oak',channel:'color',data:'data:image/png;base64,'+png.toString('base64'),tileMetres:1}]};
 page.views=[{mode:'plan'},scene];page.underlays.set(levelId,{name:'獨立合成底圖',source:new Blob([png],{type:'image/png'}),image,x:-3,z:-2,width:6,rotation:0,opacity:.4});
 page.reference={capture:async()=>null,stamp:()=>null,destroy(){}};page.projectBundle=new ProjectBundleEditor(page);
 const controls=new Map(['design-export-html','design-export-html-cancel','design-viewer'].map(id=>[id,{element:{hidden:false},disabled:false,setDisabled(value){this.disabled=value;}}]));
 page.control=id=>controls.get(id);page.messages=[];page.message=text=>page.messages.push(text);page.downloads=[];
 return {page,scene,controls,download:(blob,filename)=>page.downloads.push({blob,filename})};
}

// Real project capture and serializer preserve the current, second-floor bundle.
{
 const {page,scene,download}=fixture(),before=await page.projectBundle.capture();
 const result=await exportDesignerStandaloneHtml(page,{exporter:actualExporter,download});
 assert(result);assert.equal(page.downloads.length,1);assert.equal(page.htmlExportBusy,false);assert.equal(page.htmlExportAbort,null);
 const html=await result.blob.text(),payload=JSON.parse(html.match(/<script[^>]*id="lumiere-standalone-payload"[^>]*>([\s\S]*?)<\/script>/)[1]);
 assert.deepEqual(validateBundle(payload.project),validateBundle(before));
 assert.equal(payload.project.building.activeLevelId,'floor-2');assert.equal(payload.project.underlays[0].levelId,'floor-2');assert.equal(payload.project.assets[0].id,'table');assert.equal(payload.project.materials.materials.length,1);
 assert.deepEqual(payload.view.position,[7,11.6,9]);assert.deepEqual(payload.view.target,[0,4.6,0]);assert.equal(payload.view.levelId,'floor-2');assert.equal(payload.view.mode,'orbit');
 assert.deepEqual(scene.camera.position.toArray(),[7,8,9],'export cannot move the editing camera');
 assert.equal(payload.view.roof,true);assert.equal(payload.view.showLabels,false);
 assert.match(page.messages.at(-1),/已匯出單一 HTML/);
}
// World-coordinate whole-building and walk views must not receive a second elevation offset.
{
 const {page,scene}=fixture();scene.allFloors=true;assert.deepEqual(captureDesignerStandaloneView(page).position,[7,8,9]);
 scene.allFloors=false;scene.walk={active:true,body:{x:7,y:5.25,z:9},yaw:.7,pitch:-.2};scene.camera.position.set(7,5.25,9);
 const view=captureDesignerStandaloneView(page);assert.deepEqual(view.position,[7,5.25,9]);assert.equal(view.mode,'walk');assert.equal(view.yaw,.7);
 page.store.execute({type:'floor.select',id:'floor-1'});assert.equal(captureDesignerStandaloneView(page).levelId,'floor-2','physical walk floor takes precedence over the editor selected floor');
 delete scene.walk.body;assert.equal(captureDesignerStandaloneView(page),null,'missing walk data uses the viewer safe spawn');
 page.views=[{mode:'plan'}];assert.equal(captureDesignerStandaloneView(page),null,'no 3D camera cannot fabricate a viewpoint');
}
// A failed tour handoff after a UI refresh must restore the direct export control.
{
 const {page,controls}=fixture(),gate=deferred();page.projectBundle.capture=()=>gate.promise;
 const run=page.openViewer();syncDesignerHtmlExportControls(page);assert.equal(controls.get('design-export-html').disabled,true);
 gate.resolve(Promise.reject(Error('合成導覽失敗')));await run;assert.equal(controls.get('design-export-html').disabled,false);assert.equal(controls.get('design-viewer').disabled,false);
}
// One export at a time; cancel while asynchronous capture is pending and retry afterward.
{
 const {page,controls,download}=fixture(),pack=await page.projectBundle.capture(),gate=deferred();page.projectBundle.capture=()=>gate.promise;
 let generated=0;const exporter=async()=>{generated++;throw Error('should not run');};
 const first=exportDesignerStandaloneHtml(page,{exporter,download});
 assert.equal(controls.get('design-export-html').disabled,true);assert.equal(controls.get('design-export-html-cancel').element.hidden,false);
 assert.equal(await exportDesignerStandaloneHtml(page,{exporter,download}),null);
 cancelDesignerStandaloneHtml(page);gate.resolve(pack);assert.equal(await first,null);assert.equal(generated,0);assert.equal(page.downloads.length,0);
 assert.equal(page.htmlExportBusy,false);assert.equal(controls.get('design-export-html').disabled,false);assert.match(page.messages.at(-1),/已取消/);
 page.projectBundle.capture=async()=>pack;assert(await exportDesignerStandaloneHtml(page,{exporter:actualExporter,download}));assert.equal(page.downloads.length,1);
}
// Geometry edits during capture refuse a stale snapshot before generating a file.
{
 const {page,download}=fixture(),pack=await page.projectBundle.capture(),gate=deferred();page.projectBundle.capture=()=>gate.promise;
 let generated=false;const run=exportDesignerStandaloneHtml(page,{exporter:async()=>{generated=true;},download});
 page.store.execute({type:'addObject',assetId:'chair',x:1,z:1});gate.resolve(pack);assert.equal(await run,null);assert.equal(generated,false);assert.equal(page.downloads.length,0);assert.match(page.messages.at(-1),/設計或素材已變更/);
}
// Asset/underlay changes after packaging also refuse the late completed result.
{
 const {page,download}=fixture(),gate=deferred(),started=deferred();
 const run=exportDesignerStandaloneHtml(page,{exporter:async(project,options)=>{started.resolve();await gate.promise;return actualExporter(project,options);},download});
 await started.promise;page.underlays.values().next().value.opacity=.7;gate.resolve();assert.equal(await run,null);assert.equal(page.downloads.length,0);assert.match(page.messages.at(-1),/設計或素材已變更/);
}
// Route teardown cancels a generator even when the generator ignores its abort signal.
{
 const {page,download}=fixture(),gate=deferred(),started=deferred();
 const run=exportDesignerStandaloneHtml(page,{exporter:async()=>{started.resolve();await gate.promise;return {blob:new Blob(['late']),filename:'late.html'};},download});
 await started.promise;page.destroy();gate.resolve();assert.equal(await run,null);assert.equal(page.downloads.length,0);assert.equal(page.htmlExportBusy,false);
}
// IFC remains a deliberate refusal, and a generator error cannot leave the UI busy.
{
 const {page,download}=fixture();page.ifcSource=new Blob(['synthetic IFC bytes']);page.ifcName='fixture.ifc';let called=false;
 assert.equal(await exportDesignerStandaloneHtml(page,{exporter:async()=>{called=true;},download}),null);assert.equal(called,false);assert.equal(page.downloads.length,0);assert.match(page.messages.at(-1),/IFC/);
 page.ifcSource=null;assert.equal(await exportDesignerStandaloneHtml(page,{exporter:async()=>{throw Error('合成失敗');},download}),null);assert.equal(page.htmlExportBusy,false);assert.match(page.messages.at(-1),/合成失敗/);
 assert(await exportDesignerStandaloneHtml(page,{exporter:actualExporter,download}));
}
console.log('PASS designer standalone export: current full bundle and assets, second-floor view coordinates, B4A direct/cancel controls, busy deduplication, capture/generation races, route teardown, IFC refusal and retry.');
