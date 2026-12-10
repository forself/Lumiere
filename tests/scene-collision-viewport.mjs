import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {SceneDocumentViewport} from '../src/frontend/runtime/SceneDocumentViewport.js';
import {SceneNavigation} from '../src/frontend/runtime/SceneNavigation.js';

let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
const group=new THREE.Group(),floor=new THREE.Mesh(new THREE.BoxGeometry(10,.1,10),new THREE.MeshBasicMaterial());floor.position.y=-.05;group.add(floor);
const pivot=new THREE.Group(),door=new THREE.Mesh(new THREE.BoxGeometry(.06,2,1),new THREE.MeshBasicMaterial({transparent:true,opacity:.4}));door.position.set(0,1,-.5);pivot.add(door);pivot.rotation.y=Math.PI/4;group.add(pivot);group.updateWorldMatrix(true,true);
const collider={active:true,entityId:'door'},interaction={id:'door',kind:'swing',pivot,collider};
const updateBounds=()=>{group.updateWorldMatrix(true,true);const b=new THREE.Box3().setFromObject(pivot);Object.assign(collider,{minX:b.min.x,maxX:b.max.x,minZ:b.min.z,maxZ:b.max.z});};updateBounds();
const view=Object.create(SceneDocumentViewport.prototype);Object.assign(view,{interior:{group,floors:[floor],colliders:[collider],interactions:[interaction],walkRects:[{minX:-5,maxX:5,minZ:-5,maxZ:5}]},metadata:{ceiling:3.3},bounds:new THREE.Box3().setFromObject(group),camera:new THREE.PerspectiveCamera(),collisionHeights:new Map([['door',{min:0,max:2,owner:pivot,version:pivot.matrixWorld.elements.slice()}]]),state:{walking:true},requestRender(){},addSoundTravel(){}});view.perspectiveCamera=view.camera;view.camera.position.set(-.9,1.65,-.05);
const hand={host:view,localPosition:new THREE.Vector3(0,1.8,0)};
const broad=(x,z)=>x>collider.minX-.18&&x<collider.maxX+.18&&z>collider.minZ-.18&&z<collider.maxZ+.18;
try{
 check(broad(-.65,-.05),'Regression point lies inside rotated leaf broad AABB');
 check(view.canStand(-.65,-.05,1.65),'Desktop can stand beside a half-open leaf rather than its empty bounding corner');
 check(view.canOccupyPhone(-.65,-.05,0),'Phone head check preserves the same clear doorway corner');
 check(SceneNavigation.prototype.canOccupyHand.call(hand,-.65,-.05,0),'Tracked head check preserves the clear doorway corner');
 check(!view.canStand(-.35,-.35,1.65)&&!view.canOccupyPhone(-.35,-.35,0)&&!SceneNavigation.prototype.canOccupyHand.call(hand,-.35,-.35,0),'All three modes still block the actual door panel');
 view.moveWorld(.45,0);check(Math.abs(view.camera.position.x+.45)<1e-8,'Swept desktop movement traverses a formerly phantom-blocked doorway corner');
 pivot.visible=false;check(!view.canStand(-.35,-.35,1.65),'Visual visibility does not disable a solid door');pivot.visible=true;
 pivot.rotation.y=0;updateBounds();check(!view.canStand(0,-.5,1.65),'Closed glass door continues to block traversal');
 pivot.rotation.y=Math.PI/2;updateBounds();check(!view.canStand(-.5,0,1.65),'Fully open door still collides at its real location');
 pivot.rotation.y=Math.PI/4;pivot.position.y=2.2;updateBounds();check(view.canStand(-.35,-.35,1.65)&&view.canOccupyPhone(-.35,-.35,0),'Raised moving panel clears body despite an old aggregate owner-height cache');
 pivot.position.y=0;updateBounds();check(!view.canStand(-.35,-.35,1.65),'Internal panel lowering is immediately solid again');
 const authored={minX:2,maxX:2.2,minZ:-2,maxZ:2,active:true,entityId:null};view.interior.colliders.push(authored);check(!view.canStand(2.1,0,1.65),'Authored static collision rectangles retain their original behavior');
 view.interior.interactions=[];check(!view.canStand(-.65,-.05,1.65),'Unmapped geometry retains conservative original AABB collision');view.interior.interactions=[interaction];
 floor.position.y=3.95;pivot.position.y=4;view.camera.position.y=5.65;updateBounds();
 check(view.canStand(-.65,-.05,5.65)&&view.canOccupyPhone(-.65,-.05,4)&&SceneNavigation.prototype.canOccupyHand.call(hand,-.65,-.05,4),'The fix also works on a raised floor with tracked head clearance');
 check(!view.canStand(-.35,-.35,5.65),'Raised floor does not make its solid door passable');
 console.log(`PASS collision viewport integration: ${checks} checks; desktop, phone and tracked hands agree on real moving-door clearance, swept movement, raised floors and conservative fallback.`);
}finally{group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
