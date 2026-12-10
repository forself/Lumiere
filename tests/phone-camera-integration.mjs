import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {PhoneVR} from '../src/frontend/runtime/PhoneVR.js';

let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
function fixture(factory){
 const phone=new PhoneVR({renderer:{},scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),cameraHandsFactory:factory,environment:{document:{hidden:false},window:{},screen:{}}});
 phone.active=true;phone.focused=true;phone.menu={setProgress(){}};phone.openMenu=()=>{phone.opened=(phone.opened||0)+1;phone.walking=false;return true;};return phone;
}
let created=0,destroyed=0,sample,status,startedFacing;
const phone=fixture(callbacks=>{created++;sample=callbacks.onSample;status=callbacks.onStatus;return {async start(options){startedFacing=options.facingMode;status({state:'tracking',active:true,pending:false,message:'本機辨識'});return true;},destroy(){destroyed++;}};});
check(created===0&&!phone.cameraHandsEnabled,'Phone VR does not acquire camera on construction/entry');
phone.walking=true;check(await phone.startCameraHands(),'Explicit camera start succeeds');check(created===1&&phone.cameraHandsEnabled&&!phone.walking,'Camera mode stops gaze walking and starts only one input');check(startedFacing==='environment','Goggles default to rear camera');
check(!await phone.startCameraHands()&&created===1,'Concurrent camera activation is rejected');
sample({active:true,tracking:true,gesture:'palm',handedness:'Right',timestamp:performance.now(),pointer:{x:.5,y:.5}});check(phone.handNavigation.sample?.gesture==='palm','Actual camera sample reaches navigation consumer');
phone.stopCameraHands();check(destroyed===1&&!phone.cameraHandsEnabled&&!phone.handNavigation.sample&&phone.opened===1,'Stop closes camera and restores a stopped menu');
sample({active:true,tracking:true,gesture:'point',timestamp:performance.now(),pointer:{x:.5,y:.5}});check(!phone.handNavigation.sample,'Late samples cannot revive a stopped camera');
await phone.switchCameraHands();check(phone.cameraFacing==='user'&&created===1,'Lens can be selected before requesting camera');
await phone.startCameraHands();check(startedFacing==='user','Explicit next start uses selected front camera');
await phone.switchCameraHands();check(phone.cameraFacing==='environment'&&created===3&&destroyed===2,'Active camera switch destroys old stream before new acquisition');
status({state:'error',active:false,pending:false,message:'相機已被其他程式占用'});check(!phone.cameraHandsEnabled&&!phone.handNavigation.enabled&&phone.message.includes('占用'),'Camera failure falls back without trapping the viewer');
const denied=fixture(()=>({start:async()=>false,destroy(){}}));check(!await denied.startCameraHands()&&!denied.cameraHandsEnabled&&denied.opened===1,'Permission refusal returns to usable gaze menu');
const throwing=fixture(()=>{throw Error('factory unavailable');});check(!await throwing.startCameraHands()&&!throwing.cameraHandsEnabled&&throwing.message.includes('factory'),'Synchronous model setup error rolls back camera mode');
let resolve,closed=0;const late=fixture(()=>({start:()=>new Promise(r=>resolve=r),destroy(){closed++;}})),pending=late.startCameraHands();late.stopCameraHands();resolve(true);check(!await pending&&closed===1&&!late.cameraHandsEnabled,'Late camera grant cannot re-enable gesture mode');
const hidden=fixture(()=>{throw Error('must not request');});hidden.document.hidden=true;check(!await hidden.startCameraHands(),'Hidden viewer never requests camera');hidden.document.hidden=false;hidden.focused=false;check(!await hidden.startCameraHands(),'Unfocused viewer never requests camera');
console.log(`PASS phone camera integration: ${checks} checks; explicit acquisition, rear/front control, sample wiring, permission/model refusal, stop/loss and late-result exclusion.`);
