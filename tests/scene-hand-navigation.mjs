import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {SceneNavigation} from '../src/frontend/runtime/SceneNavigation.js';
import {SceneDocumentViewport} from '../src/frontend/runtime/SceneDocumentViewport.js';

let checks=0;
const check=(value,label)=>{assert.ok(value,label);checks++;};
const near=(a,b,label)=>check(Math.abs(a-b)<1e-7,`${label}: ${a} != ${b}`);
const scene=new THREE.Scene(),group=new THREE.Group();scene.add(group);
const geometry=new THREE.BoxGeometry(10,.1,10),material=new THREE.MeshBasicMaterial();
const floor=new THREE.Mesh(geometry,material);floor.position.y=-.05;group.add(floor);
const wallGeometry=new THREE.BoxGeometry(.2,2.5,6),wall=new THREE.Mesh(wallGeometry,material);wall.position.set(1.1,1.25,0);group.add(wall);
const controllers=[new THREE.Group(),new THREE.Group()];
const manager=new THREE.EventDispatcher();Object.assign(manager,{getController:index=>controllers[index],setReferenceSpaceType(){},setFramebufferScaleFactor(){},setFoveation(){}});
const host={scene,renderer:{xr:manager},perspectiveCamera:new THREE.PerspectiveCamera(),options:{},
  bounds:new THREE.Box3(new THREE.Vector3(-5,0,-5),new THREE.Vector3(5,3.3,5)),
  metadata:{ceiling:3.3},interior:{group,floors:[floor],walkRects:[{minX:-5,maxX:5,minZ:-5,maxZ:5}],colliders:[{minX:1,maxX:1.2,minZ:-3,maxZ:3}]},
  soundTravel:0,travels:[],addSoundTravel(distance){this.travels.push(distance);},
  getSoundState(){return {enabled:false};},setSoundEnabled(value){this.soundEnabled=value;return true;},
  getHomeView(){return {position:[-2,1.65,0],yaw:0};},
  floorAt:SceneDocumentViewport.prototype.floorAt,canStand:SceneDocumentViewport.prototype.canStand,isHeadPoseSafe:SceneDocumentViewport.prototype.isHeadPoseSafe};
group.updateMatrixWorld(true);
const nav=new SceneNavigation(host,{xrSystem:null,secureContext:true});
function position(x=0,y=0,z=0){nav.rig.rotation.set(0,0,0);nav.rig.position.set(x,y,z);nav.localPosition.set(.25,1.8,.1);nav.localQuaternion.identity();nav.rig.updateMatrixWorld(true);nav.headWorld.copy(nav.localPosition).applyMatrix4(nav.rig.matrixWorld);}
nav.presenting=true;nav.session={visibilityState:'visible',inputSources:[]};position();
try{
  const down=new THREE.Ray(new THREE.Vector3(-2,1.2,0),new THREE.Vector3(0,-1,0));
  const destination=nav.pickHandTeleport(down);check(destination instanceof THREE.Vector3,'Hand ray resolves a real floor mesh');near(destination.y,0,'Target height is the surface, not the viewer eye');
  const eyeHeight=nav.localPosition.y;check(nav.teleportHand(destination),'Approved hand teleport is applied');near(nav.headWorld.x,-2,'Teleport compensates tracked head X offset');near(nav.headWorld.z,0,'Teleport compensates tracked head Z offset');near(nav.headWorld.y,eyeHeight,'Teleport preserves physical standing height');
  check(!nav.teleportHand(new THREE.Vector3(-2,3,0)),'Invented floor heights are rejected');check(!nav.teleportHand(new THREE.Vector3(1.1,0,0)),'A wall destination cannot be occupied');
  check(nav.pickHandTeleport(new THREE.Ray(new THREE.Vector3(0,1.2,0),new THREE.Vector3(1,-.3,0).normalize()))===null,'The first wall hit blocks a floor behind it');
  check(nav.pickHandTeleport(new THREE.Ray(new THREE.Vector3(0,-1,0),new THREE.Vector3(0,1,0)))===null,'Floor underside cannot be a teleport destination');
  check(nav.pickHandTeleport(new THREE.Ray(new THREE.Vector3(6,1,0),new THREE.Vector3(0,-1,0)))===null,'No floor means no target');
  const furniture=new THREE.Mesh(new THREE.BoxGeometry(1,.7,1),material);furniture.position.set(-2,.35,0);group.add(furniture);group.updateMatrixWorld(true);
  check(nav.pickHandTeleport(down)===null,'Furniture is not skipped to select the floor below it');furniture.removeFromParent();furniture.geometry.dispose();
  const overhead=new THREE.Mesh(new THREE.BoxGeometry(1,.25,1),material);overhead.position.set(-2,1.725,0);group.add(overhead);group.updateMatrixWorld(true);
  host.interior.colliders.push({minX:-2.5,maxX:-1.5,minZ:-.5,maxZ:.5,entityId:'beam'});host.collisionHeights=new Map([['beam',{min:1.6,max:1.85,owner:overhead,version:overhead.matrixWorld.elements.slice()}]]);
  check(!nav.teleportHand(destination),'Actual tracked head height rejects a low overhead obstacle');host.interior.colliders.pop();host.collisionHeights.clear();overhead.removeFromParent();overhead.geometry.dispose();
  position();for(let i=0;i<50;i++)nav.moveHand(new THREE.Vector3(1,0,0),.04);
  check(nav.headWorld.x<=.82,'Continuous finger movement cannot tunnel through a wall');near(nav.headWorld.y,eyeHeight,'Finger walking retains real tracked head height');check(host.travels.length>0,'Only approved finger travel reaches spatial footsteps');
  const before=nav.headWorld.clone();nav.session.visibilityState='hidden';check(!nav.moveHand(new THREE.Vector3(-1,0,0),.04)&&!nav.teleportHand(destination),'Hidden sessions reject hand move and teleport');near(nav.headWorld.distanceTo(before),0,'Hidden hand input never changes the rig');nav.session.visibilityState='visible';
  const upper=new THREE.Mesh(geometry,material);upper.position.set(0,2.95,0);group.add(upper);host.interior.floors.push(upper);group.updateMatrixWorld(true);
  const high=nav.pickHandTeleport(new THREE.Ray(new THREE.Vector3(-2,4,0),new THREE.Vector3(0,-1,0)));check(high&&Math.abs(high.y-3)<1e-7,'Target keeps the actual upper-floor height');check(nav.teleportHand(high),'An approved modeled upper floor can be reached');near(nav.rig.position.y,3,'Upper-floor teleport places the rig on the correct floor');near(nav.headWorld.y,3+eyeHeight,'Upper-floor teleport keeps physical eye height');
  upper.removeFromParent();host.interior.floors.pop();group.updateMatrixWorld(true);position(-2);const previous=nav.headWorld.clone();check(nav.handAction('left'),'Hand menu turn action is available');near(nav.headWorld.distanceTo(previous),0,'Snap turn preserves tracked world head position');
  check(nav.handAction('home')&&nav.homeRequested,'Home is routed through normal VR calibration');check(nav.handAction('sound')&&host.soundEnabled===true,'Menu sound action uses the existing sound service');
  nav.homeRequested=false;const source={hand:{},targetRayMode:'tracked-pointer'};controllers[0].dispatchEvent({type:'connected',data:source});controllers[0].dispatchEvent({type:'selectstart'});controllers[0].dispatchEvent({type:'squeezestart'});check(nav.selectQueue.size===0&&!nav.homeRequested,'Browser hand select/squeeze events do not also activate controller actions');
  let resets=0;const actualHands=nav.hands;nav.hands={reset(){resets++;},update(){throw Error('hidden frame must not update hand input');}};nav.session.visibilityState='hidden';nav.update(.016,{getViewerPose:()=>null});check(resets===1,'Hidden/tracking-loss frame resets hand dwell and movement immediately');nav.hands=actualHands;
  position(-2);nav.homeRequested=false;nav.needsCalibration=false;nav.sticksArmed=true;
  const stick={handedness:'left',targetRayMode:'tracked-pointer',gamepad:{mapping:'xr-standard',axes:[0,0,1,0]}};
  nav.session={visibilityState:'visible',inputSources:[stick]};let handActive=true;
  nav.hands={update:()=>({active:handActive}),reset(){}};
  const trackedFrame={getViewerPose:()=>({transform:{position:{x:.25,y:1.8,z:.1},orientation:{x:0,y:0,z:0,w:1}}})},initialX=nav.headWorld.x;
  nav.update(.05,trackedFrame);near(nav.headWorld.x,initialX,'Hand tracking suppresses a held controller stick');check(!nav.sticksArmed,'Hand input disarms the actual controller stick');
  handActive=false;nav.update(.05,trackedFrame);near(nav.headWorld.x,initialX,'Losing the hand does not resume a still-held controller');
  stick.gamepad.axes[2]=0;nav.update(.05,trackedFrame);check(nav.sticksArmed,'The real controller must return to neutral to rearm');
  stick.gamepad.axes[2]=1;nav.update(.05,trackedFrame);check(nav.headWorld.x>initialX,'Controller walking resumes after a real neutral transition');nav.hands=actualHands;
  console.log(`PASS scene hand navigation: ${checks} checks; actual floor raycasts, first-hit occlusion, body collision, raised floors, physical head offsets, menu actions and tracking loss.`);
}finally{nav.session=null;nav.destroy();geometry.dispose();wallGeometry.dispose();material.dispose();}
