import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {PhoneHandPreview} from '../src/frontend/runtime/PhoneHandPreview.js';
import {PhoneVR} from '../src/frontend/runtime/PhoneVR.js';

let checks=0;const check=(value,label)=>{assert.ok(value,label);checks++;},near=(a,b,label)=>check(Math.abs(a-b)<1e-7,label);
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.style={};this.children=[];this.listeners=new Map();this.calls=[];this.attrs={};}
 setAttribute(name,value){this.attrs[name]=value;}
 appendChild(child){child.parentNode=this;this.children.push(child);}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
 removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
 dispatch(type,event={}){for(const fn of this.listeners.get(type)||[])fn(event);}
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
 getContext(){if(this.noContext)return null;return this.context||=Object.fromEntries(['clearRect','save','restore','translate','scale','rotate','drawImage','beginPath','moveTo','lineTo','stroke','arc','fill','fillRect','fillText'].map(name=>[name,(...args)=>this.calls.push([name,...args])]));}
}
function dom(){const document={hidden:false,body:new Element('body'),createElement:tag=>new Element(tag)},parent=new Element('div');document.body.appendChild(parent);return {document,parent};}
const points=Array.from({length:21},(_,index)=>({x:.2+index*.01,y:.3+index*.01,z:0}));
let clock=0,destroyCalls=0;const {document,parent}=dom(),video={readyState:2,videoWidth:640,videoHeight:480},metadata={videoWidth:640,videoHeight:480,requestedFacingMode:'environment',reportedFacingMode:null,rotation:90,mirrored:true,trackLabel:'Local test camera'};
let diagnostics={metadata,detectedCount:1,selectedHandedness:'Left',rawGesture:'palm',stableGesture:'unknown',lastInferenceMs:116,lastFrameAgeMs:35,processedFrames:3,staleFrames:1,hands:[{index:0,handedness:'Left',confidence:.96,confidenceKind:'handedness-score',rawGesture:'palm',rejectionReason:null,landmarks:points}]};
const input={getVideoElement:()=>video,getStatus:()=>({state:'stabilizing',message:'手勢穩定中',metadata}),getDiagnostics:()=>diagnostics,destroy(){destroyCalls++;}};
let closed=0;const preview=new PhoneHandPreview({document,parent,now:()=>clock,onClose:()=>closed++});
check(!preview.visible&&preview.root.parentNode===parent,'Preview begins hidden within the supplied fullscreen container');
preview.setInput(input);check(preview.show(),'Explicit show succeeds with DOM');
check(preview.canvas.calls.filter(call=>call[0]==='drawImage').length===1,'Preview draws the existing video without requesting another source');
check(preview.canvas.calls.find(call=>call[0]==='drawImage')[1]===video,'The exact input video is reused');
check(preview.canvas.calls.filter(call=>call[0]==='arc').length===21,'All 21 diagnostic joints are rendered');
check(preview.canvas.calls.filter(call=>call[0]==='lineTo').length===21,'Finger and palm bones connect the diagnostic joints');
check(preview.canvas.width===270&&preview.canvas.height===360,'Portrait rotation retains the full frame aspect ratio');
const arc=preview.canvas.calls.find(call=>call[0]==='arc');near(arc[1],81,'Landmark X follows rotation then mirror');near(arc[2],72,'Landmark Y follows rotation without screen-angle double rotation');
check(preview.canvas.calls.some(call=>call[0]==='scale'&&call[1]===-1)&&preview.canvas.calls.some(call=>call[0]==='rotate'&&call[1]===Math.PI/2),'Video receives the same rotation/mirror as the joints');
check(preview.text.textContent.includes('要求後鏡頭')&&preview.text.textContent.includes('未回報（無法確認）'),'Unknown actual camera is not falsely labeled rear camera');
check(preview.text.textContent.includes('左右手分類分數 96.0%')&&preview.text.textContent.includes('不是手勢可靠度'),'Handedness classification is distinguished from gesture confidence');
check(preview.text.textContent.includes('116 ms')&&preview.text.textContent.includes('35 ms')&&preview.text.textContent.includes('3 幀'),'Latency, frame age and processed frames are visible');
check(preview.text.textContent.includes('原始姿勢：張掌')&&preview.text.textContent.includes('穩定姿勢：未支援姿勢'),'Raw and stable poses remain distinct');
clock=50;preview.update();check(preview.canvas.calls.filter(call=>call[0]==='drawImage').length===1,'Preview is throttled below 12fps');
clock=84;preview.update();check(preview.canvas.calls.filter(call=>call[0]==='drawImage').length===2,'A new eligible frame updates the preview');
let stopped=0;for(const type of ['pointerdown','pointermove','pointerup','touchstart','touchmove','touchend','click'])preview.root.dispatch(type,{stopPropagation(){stopped++;}});
check(stopped===7,'Preview pointer/touch events cannot bubble into scene movement');
preview.closeButton.dispatch('click',{stopPropagation(){}});check(closed===1,'Close uses the viewer callback rather than targeting the world');
preview.hide();clock=200;preview.update();check(preview.canvas.calls.filter(call=>call[0]==='drawImage').length===2,'Hidden preview does no image work');
diagnostics={...diagnostics,selectedHandedness:null,rawGesture:'unknown',hands:[{...diagnostics.hands[0],rawGesture:'unknown',rejectionReason:'landmarks-out-of-bounds'}]};preview.show();
check(preview.text.textContent.includes('landmarks-out-of-bounds')&&preview.canvas.calls.filter(call=>call[0]==='arc').length===63,'Rejected raw joints and their reason remain inspectable');
diagnostics={...diagnostics,hands:[{...diagnostics.hands[0],rejectionReason:'out-of-frame'}]};clock+=84;preview.update();
check(preview.text.textContent.includes('請讓手腕和全部手指入鏡'),'Out-of-frame rejection gives plain instructions rather than requiring camera knowledge');
diagnostics={...diagnostics,hands:[{...diagnostics.hands[0],rejectionReason:'unsupported-gesture'}]};clock+=84;preview.update();
check(preview.text.textContent.includes('手已偵測，但尚未對應'),'Detected unsupported posture is distinct from an absent hand');
diagnostics={...diagnostics,detectedCount:0,hands:[],resultAt:1000};clock+=84;preview.update();
check(preview.text.textContent.includes('模型目前沒有偵測到手'),'Zero detected hands is explicitly visible');
diagnostics={...diagnostics,resultAt:1200,waitingForFrame:true,inFlightAgeMs:2500};clock+=200;preview.update();
check(preview.text.textContent.includes('5.0 次／秒')&&preview.text.textContent.includes('已等待 2500 ms'),'Actual result cadence and slow in-flight inference are visible');
preview.clear();check(!preview.visible&&!preview.input&&!preview.sample&&preview.text.textContent.includes('已停止'),'Stopping clears video/diagnostic references and hides the display');
check(destroyCalls===0,'Preview does not own or stop the shared camera/model');
const root=preview.root;preview.destroy();check(!parent.children.includes(root)&&[...root.listeners.values()].every(set=>!set.size),'Destroy removes panel and its event listeners');
const absent=new PhoneHandPreview({document:{},parent:null});check(!absent.show()&&!absent.update(),'Missing DOM gracefully disables inspection');absent.destroy();
const blank=dom(),contextless=new PhoneHandPreview({...blank,now:()=>clock});contextless.context=null;contextless.setInput(input);check(contextless.show()&&contextless.text.textContent.includes('640 × 480'),'Status still works when canvas context is unavailable');contextless.destroy();

const ui=dom(),canvas=new Element('canvas'),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(75,1,.1,100);camera.position.y=1.65;scene.add(camera);let callbacks,current,destroys=0;const moves=[],teleports=[],actions=[];
const phone=new PhoneVR({renderer:{domElement:canvas},scene,camera,element:ui.parent,environment:{document:ui.document,window:{},screen:{},now:()=>clock},onMove:(direction,distance)=>{moves.push([direction,distance]);return true;},onTeleport:ray=>{teleports.push(ray);return true;},onAction:id=>actions.push(id),cameraHandsFactory:options=>{callbacks=options;current={getVideoElement:()=>video,getDiagnostics:()=>diagnostics,getStatus:()=>({active:true,pending:false,state:'tracking',message:'相機辨識中',metadata}),async start(){options.onStatus(this.getStatus());return true;},destroy(){destroys++;}};return current;}});
phone.active=true;phone.focused=true;phone.mode='touch';phone.createUI();
try{
 check(await phone.startCameraHands()&&phone.handPreview.visible,'Enabling camera automatically opens the diagnostic preview');
 check(phone.handPreview.root.parentNode===ui.parent,'Phone inspection stays in the same fullscreen container');
 check(phone.getStatus().cameraHands.previewOpen&&!phone.menu.group.visible,'Open inspection is explicit in status and hides the actionable menu');
 const point={active:true,tracking:true,gesture:'point',handedness:'right',timestamp:clock,pointer:{x:.5,y:.5},pointDirection:{x:0,y:0,z:-1}};
 callbacks.onSample(point);phone.walking=true;phone.update(.05);check(!phone.handNavigation.sample&&!moves.length&&!phone.walking&&!teleports.length,'Inspection blocks hand and gaze movement while allowing visual diagnosis');
 check(!phone.reticle.visible,'Inspection hides the actionable world cursor');
 phone.setHandPreviewVisible(false);check(phone.handNavigation.neutralRequired&&phone.menu.group.visible,'Closing inspection returns stopped and requires a fresh palm');
 phone.closeMenu();callbacks.onSample({...point,gesture:'fist'});phone.update(.05);check(!teleports.length&&phone.handNavigation.neutralRequired,'A held fist cannot teleport immediately after inspection');
 callbacks.onSample({...point,gesture:'palm'});phone.update(.05);check(!phone.handNavigation.neutralRequired&&phone.menu.group.visible,'A fresh palm deliberately rearms navigation');
 phone.closeMenu();callbacks.onSample(point);phone.update(.05);check(moves.length===1,'Hand walking resumes only after closing inspection and rearming');
 phone.handNavigation.neutralRequired=true;callbacks.onStatus({state:'no-hand',active:true,pending:false,message:'未找到可靠手部'});check(phone.statusText.textContent.includes('未找到可靠手部'),'Rearm text does not hide a no-hand failure');
 phone.handNavigation.neutralRequired=true;callbacks.onStatus({state:'loading',active:false,pending:true,message:'正在載入模型'});check(phone.statusText.textContent.includes('正在載入模型'),'Rearm text does not hide model loading');
 const oldCallbacks=callbacks;phone.stopCameraHands();check(!phone.handPreview.visible&&!phone.handPreview.input&&destroys===1,'Stopping releases diagnostic input without another stream');
 await phone.startCameraHands();const freshInput=phone.handPreview.input;oldCallbacks.onDiagnostics({lastError:'late old diagnostic'});oldCallbacks.onSample(point);oldCallbacks.onStatus({state:'error',active:false,pending:false,message:'old error'});
 check(phone.cameraHandsEnabled&&phone.handPreview.input===freshInput&&!phone.handPreview.diagnostics.lastError,'Old input callbacks cannot alter a newer preview/session');
 callbacks.onStatus({state:'error',active:false,pending:false,message:'相機被其他程式占用'});check(!phone.cameraHandsEnabled&&!phone.handPreview.visible&&phone.statusText.textContent.includes('占用'),'A real camera failure closes inspection and remains visible in HUD');
 const panel=phone.handPreview.root;phone.destroy();check(!ui.parent.children.includes(panel),'Viewer destruction removes inspection DOM');
}finally{phone.destroy();}
console.log(`phone-hand-preview: ${checks} checks passed`);
