import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {PhoneHandNavigation} from '../src/frontend/runtime/PhoneHandNavigation.js';

let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
let now=0,palms=0,accept=true;const actions=[],moves=[],teleports=[],progress=[];
const camera=new THREE.PerspectiveCamera(70,1,.05,100);camera.position.y=1.65;camera.updateMatrixWorld(true);
let panel=true;
const menu={hit(ray){if(!panel)return null;const p=ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),1.65),new THREE.Vector3());if(!p||Math.abs(p.x)>1||Math.abs(p.y-1.65)>.6)return null;return {id:p.x<-.05?'left':p.x>.05?'right':null,point:p};}};
const controls=new PhoneHandNavigation({now:()=>now,onPalm:()=>palms++,onAction:id=>actions.push(id),onProgress:(...args)=>progress.push(args),onMove:(direction,distance)=>moves.push({direction:direction.clone(),distance}),onTeleport:ray=>{teleports.push(ray);return accept;}});
const sample=(gesture,patch={})=>({active:true,tracking:true,gesture,handedness:'Right',confidence:.99,pointer:{x:.32,y:.5},timestamp:now,pointDirection:{x:0,y:0,z:-1},...patch});
const tick=(gesture,n=1,patch={})=>{for(let i=0;i<n;i++){now+=50;controls.receive(sample(gesture,patch));controls.update(.05,{camera,menu});}};
check(!controls.update(.05,{camera,menu}).consumed,'Disabled camera gestures leave gaze controller available');
controls.setEnabled(true);tick('palm',10);check(palms===1,'Held palm opens menu exactly once');
tick('fist',59);check(actions.length===0,'Fist dwell below three seconds cannot select');tick('fist',1);check(actions[0]==='left','Same hand/item fist three seconds selects');tick('fist',80,{pointer:{x:.68,y:.5}});check(actions.length===1,'Held fist cannot execute another item after moving or page change');
tick('point');tick('fist',30);tick('fist',30,{handedness:'Left'});check(actions.length===1,'Hand source change resets same-item timer');tick('fist',30,{handedness:'Left'});check(actions.length===2,'Replacement hand needs a fresh full three seconds');
tick('palm');tick('fist',80,{pointer:{x:.5,y:.5}});check(actions.length===2,'Menu gaps consume fist without selecting or teleporting');
panel=false;tick('fist');check(teleports.length===1,'Fist outside menu teleports using real camera ray');tick('fist',50);check(teleports.length===1,'Successful teleport consumes one fist');
tick('palm');accept=false;tick('fist');const attempts=teleports.length;for(let i=0;i<10;i++)controls.update(.016,{camera,menu});check(teleports.length===attempts,'A rejected target is cast at most once per camera frame');accept=true;tick('fist');check(teleports.length===attempts+1,'A fresh camera frame may correct an invalid floor aim');
tick('point',2);check(moves.length===2&&moves[0].direction.z<-.99,'Point uses estimated camera-axis direction, rotated into virtual world');check(Math.abs(moves[0].distance-.04)<1e-8,'Point speed is capped at 0.8m/s');
camera.rotation.y=Math.PI/2;tick('point');check(moves.at(-1).direction.x<-.99&&Math.abs(moves.at(-1).direction.z)<1e-6,'Camera yaw rotates estimated direction consistently');camera.rotation.y=0;
const beforeInvalid=moves.length;tick('point',1,{pointDirection:null});tick('point',1,{pointDirection:{x:0,y:1,z:0}});tick('point',1,{pointDirection:{x:NaN,y:0,z:-1}});check(moves.length===beforeInvalid,'Missing, vertical and nonfinite finger directions do not move');
controls.receive({active:false,tracking:true});controls.update(.05,{camera,menu});check(!controls.neutralRequired&&moves.length===beforeInvalid,'Gesture stabilization pauses movement without treating it as lost camera');
tick('point');controls.receive({active:false,tracking:false});const beforeLost=moves.length;tick('point',5);check(controls.neutralRequired&&moves.length===beforeLost,'Hand loss immediately stops and prevents automatic resume');
tick('palm');tick('point');check(!controls.neutralRequired&&moves.length===beforeLost+1,'Fresh palm explicitly rearms camera gesture navigation');
now+=451;controls.update(.05,{camera,menu});check(!controls.sample&&controls.neutralRequired,'Stale camera sample stops navigation');
tick('palm');tick('fist',10);const beforeUnsafe=actions.length;controls.update(.05,{camera,menu,safe:false});tick('fist',80);check(actions.length===beforeUnsafe&&controls.neutralRequired,'Unsafe viewer state cancels dwell and requires palm');
controls.setEnabled(false);check(!controls.sample&&!controls.fistLatched&&!controls.neutralRequired,'Disable clears transient gesture data');
controls.setEnabled(true);controls.receive(sample('point',{pointer:{x:1.2,y:.2}}));check(!controls.sample,'Invalid camera cursor cannot generate a scene ray');
// A CPU result may take 320ms and still satisfy the camera coordinator's
// 450ms capture-age budget. It must be usable on arrival, not instantly lost.
controls.receive(sample('palm',{timestamp:now-320}));check(controls.update(.05,{camera,menu}).tracking,'Camera-accepted 320ms palm is not rejected by a mismatched navigation timeout');
const beforeDelayed=moves.length;
controls.receive(sample('point',{timestamp:now-320}));check(controls.update(.05,{camera,menu}).tracking&&moves.length===beforeDelayed+1,'Camera-accepted 320ms point can move within the existing 450ms capture budget');
now+=131;controls.update(.05,{camera,menu});check(!controls.sample&&controls.neutralRequired&&moves.length===beforeDelayed+1,'Same delayed result cannot move after its original capture age exceeds 450ms');
console.log(`PASS phone hand navigation: ${checks} checks; real perspective rays, menu dwell, one-fist latch, camera-frame pacing, estimated direction transform and loss rearming.`);
