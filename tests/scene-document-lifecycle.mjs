import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {SceneDocumentPage} from '../src/frontend/runtime/SceneDocumentPage.js';
import {captureSceneDocument,instantiateSceneDocument} from '../src/frontend/runtime/scene-document.js';
import {captureDocumentView} from '../src/frontend/runtime/scene-document-export.js';
import {DynamicPageRenderer} from '../lib/page-generator/DynamicPageRenderer.js';
import {clearSceneDocumentSession} from '../src/frontend/runtime/scene-document-session.js';

clearSceneDocumentSession();
let checks=0;const issues=[];const check=(condition,label)=>{assert.ok(condition,label);checks++;};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture(name){const group=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());mesh.userData.sceneEntity={id:'item',label:'Generic item',kind:'object',editable:true};group.add(mesh);const doc=captureSceneDocument({group,interactions:[],colliders:[],floors:[],walkRects:[]},{name});mesh.geometry.dispose();mesh.material.dispose();return doc;}
const first=fixture('First synthetic scene'),second=fixture('Second synthetic scene'),third=fixture('Third synthetic scene');
function harness(document=first){
 const page=new SceneDocumentPage({document}),messages=[];page.message=value=>messages.push(value);page.sync=()=>{};page.options.onChange=()=>{};
 page.render=async()=>{page.renders=(page.renders||0)+1;};return {page,messages};
}
async function install(page){
 page.runtime=await instantiateSceneDocument(page.document);page.viewport={camera:new THREE.PerspectiveCamera(),orbit:{target:new THREE.Vector3()},state:{view:'overview',walking:false,lighting:'natural',palette:'warm'},getSoundState:()=>({volume:.45}),getVRStatus:()=>({presenting:false}),replaceInterior(next){page.runtime.dispose();this.interior=next;return true;},requestRender(){}};
 page.viewport.camera.position.set(2,2,2);page.viewport.camera.lookAt(0,0,0);
 page.pageRenderer={destroy(){page.runtime.dispose();}};
}
// Slow source resolution must not create a renderer after the page is abandoned.
const waiting=deferred(),late=harness(null).page;late.options.loadDocument=()=>waiting.promise;const mounting=late.mount({});late.destroy();waiting.resolve(first);await mounting;check(late.destroyed&&!late.runtime&&!late.renders,'Late source load after destruction does not create a runtime or viewport');
// A fulfilled instantiation yields once; destroy during it must release the graph.
const interrupted=harness(first).page,instantiating=interrupted.mount({});interrupted.destroy();await instantiating;check(!interrupted.renders&&interrupted.runtime?.group.children.length===0,'Destroy during instantiation releases its node graph before rendering');
const blank=harness(null).page;await blank.mount({});check(blank.renders===1&&!blank.runtime&&!blank.viewport,'Empty mount renders the loading UI without creating a scene engine');blank.destroy();
const {page,messages}=harness();await install(page);
try{
 const before=JSON.stringify(page.document);let read=false;await page.loadFile({size:11*1024*1024,text:async()=>{read=true;return '{}';}});check(!read&&JSON.stringify(page.document)===before,'Oversized files are rejected before reading or replacing');
 await page.loadFile({size:8,text:async()=>'{broken'});check(JSON.stringify(page.document)===before&&messages.at(-1).includes('未替換'),'Invalid JSON leaves the current live scene intact');
 const delayed=deferred(),slow=page.loadFile({size:100,text:()=>delayed.promise}),fast=page.loadFile({size:100,text:async()=>JSON.stringify(second)});await fast;const completed=page.document;delayed.resolve(JSON.stringify(third));await slow;
 if(completed.name==='Second synthetic scene'&&page.document.name!=='Second synthetic scene')issues.push({kind:'stale-file-replaces-newer',actual:page.document.name,expected:completed.name,detail:'An earlier slow file read replaces a newer completed load.'});else checks++;
 const preserved=page.document,oldRuntime=page.runtime,oldChildren=oldRuntime.group.children.length;page.viewport.replaceInterior=()=>{throw new Error('Synthetic viewport replacement rejection');};
 const past=page.past.length,future=page.future.length;let threw=false;try{await page.replaceDocument(first,{history:true});}catch{threw=true;}
 check(threw&&page.document===preserved&&oldRuntime.group.children.length===oldChildren&&!page.busy,'Failed viewport replacement leaves the canonical document and runtime intact');
 if(page.past.length!==past||page.future.length!==future)issues.push({kind:'failed-replace-corrupts-history',actual:{past:page.past.length,future:page.future.length},expected:{past,future},detail:'History was modified before viewport replacement succeeded.'});else checks++;
 const saved=captureDocumentView(page.viewport),exits=[];page.options.onViewChange=value=>exits.push(value);page.options.onExit=()=>exits.push('exit');await page.leave();check(exits.length===2&&exits[1]==='exit','Leaving captures the camera before calling the route callback');assert.deepEqual(exits[0],saved);checks++;
 page.destroy();check(page.destroyed&&page.runtime.group.children.length===0,'Page destruction releases current runtime through its viewport owner');page.destroy();check(page.destroyed,'Repeated destruction is harmless');
 const result=await page.commitEdit({id:'item',position:[4,0,0]});if(result!==false)issues.push({kind:'post-destroy-edit-success',actual:result,expected:false,detail:'commitEdit reports success after a destroyed page rejected and disposed the replacement runtime.'});else checks++;
 const orphan=harness(null).page,readGate=deferred(),reading=orphan.loadFile({size:100,text:()=>readGate.promise});orphan.destroy();readGate.resolve(JSON.stringify(first));await reading;check(!orphan.runtime&&!orphan.renders,'A late file read after destruction cannot mount a new engine');
}finally{page.runtime?.dispose();}

// Real Page.render command and callback wiring; replace only DOM/B4A mounting and
// the WebGL viewport, keeping the actual document/runtime/editor/page methods.
clearSceneDocumentSession();
const originalMethods=Object.fromEntries(['init','mount','getRenderer','destroy'].map(key=>[key,DynamicPageRenderer.prototype[key]]));
const elements=()=>({hidden:false,classList:{toggle(){}},setAttribute(){}});
class Control{constructor(options={}){this.value=options.value;this.options=options;this.element=elements();}setValue(value){this.value=value;}getValue(){return this.value;}setText(value){this.text=value;}setItems(value){this.items=value;}setDisabled(value){this.disabled=value;}}
class Canvas{constructor(){this.listeners=new Map();}addEventListener(type,fn){this.listeners.set(type,fn);}removeEventListener(type){this.listeners.delete(type);}getBoundingClientRect(){return {left:0,top:0,width:800,height:600};}}
let viewportCount=0,viewDisposals=0;
class FakeViewport{
 constructor(options){viewportCount++;this.options=options;this.interior=options.interior;this.state={ready:false,view:'overview',walking:false,lighting:'natural',palette:'warm',weather:'clear',timeOfDay:'noon'};this.canvas=new Canvas();this.camera=new THREE.PerspectiveCamera();this.camera.position.set(1,2,3);this.scene=new THREE.Scene();this.orbit={target:new THREE.Vector3()};}
 mount(){this.state.ready=true;this.options.onReady({viewport:this,interior:this.interior});return this;}
 getVRStatus(){return {supported:false,presenting:false};}getSoundState(){return {enabled:false,supported:true,volume:.45};}setView(value){this.state.view=value;return true;}setWalkMode(value){this.state.walking=value;}requestRender(){}invalidate(){}
 setWeather(value){this.state.weather=value;return true;}setTimeOfDay(value){this.state.timeOfDay=value;return true;}setPalette(value){this.state.palette=value;return true;}setLighting(value){this.state.lighting=value;return true;}
 destroy(){if(this.disposed)return;this.disposed=true;viewDisposals++;this.interior.dispose();}
}
DynamicPageRenderer.prototype.init=async function(){const hosts=new Map(),components=new Map();const visit=node=>{hosts.set(node.id,elements());if(node.type==='component')components.set(node.id,node.component==='SceneDocumentViewport'?this.options.factory.create(node.component,node.options):new Control(node.options));(node.children||[]).forEach(visit);};visit(this.options.definition.root);this.mock={hosts,components};return this;};
DynamicPageRenderer.prototype.mount=function(){for(const component of this.mock.components.values())component.mount?.();return this;};
DynamicPageRenderer.prototype.getRenderer=function(){return {getComponent:id=>this.mock.components.get(id),getHost:id=>this.mock.hosts.get(id),setState(){}};};
DynamicPageRenderer.prototype.destroy=function(){if(this.mockDestroyed)return;this.mockDestroyed=true;this.mock?.components.forEach(component=>component.destroy?.());};
try{
 const empty=new SceneDocumentPage({viewportClass:FakeViewport});await empty.mount({});check(!viewportCount&&!empty.viewport,'Actual empty render creates controls without a WebGL viewport');empty.destroy();
 const mounted=new SceneDocumentPage({document:first,viewportClass:FakeViewport});await mounted.mount({});check(mounted.viewport?.state.ready&&mounted.viewport===mounted.c('doc-scene'),'Actual onReady callback installs the mounted viewport');check(viewportCount===1,'Valid document makes exactly one viewport');
 const commands=mounted.pageRenderer.options.commandRegistry;commands.get('weather.choose')(null,'rain');commands.get('time.choose')(null,'dusk');check(mounted.viewport.state.weather==='rain'&&mounted.viewport.state.timeOfDay==='dusk','Registered UI commands reach the same current viewport');
 check(mounted.c('doc-status').text.includes('同一份場景'),'Ready status appears after supported sync viewport mount');
 mounted.viewport.options.onModeChange();mounted.viewport.options.onSoundChange();mounted.viewport.options.onVRChange();check(mounted.viewport===mounted.c('doc-scene'),'Early and later feature callbacks retain viewport identity');
 const actualRuntime=mounted.runtime;mounted.destroy();mounted.destroy();check(viewDisposals===1&&actualRuntime.group.children.length===0,'Page tears down the one viewport and its runtime exactly once');
 // Destroy during asynchronous B4A initialization still cleans prepared objects.
 const gate=deferred(),stubInit=DynamicPageRenderer.prototype.init;DynamicPageRenderer.prototype.init=async function(){await stubInit.call(this);await gate.promise;return this;};
 const latePrepared=new SceneDocumentPage({document:first,viewportClass:FakeViewport}),starting=latePrepared.mount({});await Promise.resolve();await Promise.resolve();latePrepared.destroy();gate.resolve();await starting;
 check(!latePrepared.viewport&&latePrepared.runtime.group.children.length===0&&viewDisposals===2,'Destroy during B4A initialization cannot install a late viewport or leak prepared components');
 DynamicPageRenderer.prototype.init=stubInit;
 class FailedViewport extends FakeViewport{mount(){this.state.error='Synthetic WebGL failure';this.options.onError({message:this.state.error});return this;}}
 const failedMount=new SceneDocumentPage({document:first,viewportClass:FailedViewport});await failedMount.mount({});
 if(failedMount.c('doc-status').text.includes('同一份場景')||!failedMount.c('doc-save').disabled)issues.push({kind:'failed-viewport-reports-ready',actual:{message:failedMount.c('doc-status').text,saveDisabled:failedMount.c('doc-save').disabled,ready:failedMount.viewport?.state.ready},expected:{ready:false,saveDisabled:true,message:'Synthetic WebGL failure'},detail:'An onError callback during synchronous mount is lost; page then announces success and enables actions for a viewport with ready=false.'});else checks++;
 failedMount.destroy();
}finally{for(const [key,method]of Object.entries(originalMethods))DynamicPageRenderer.prototype[key]=method;}
const resultReport={checks,issues};assert.deepEqual(issues,[],JSON.stringify(issues));clearSceneDocumentSession();console.log('PASS '+checks+' generic document assertions: '+"tests/scene-document-lifecycle.mjs");
