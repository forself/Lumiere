import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {dynamicColliderOverlap} from '../src/frontend/runtime/scene-collision.js';

let checks=0;const check=(actual,expected,label)=>{assert.equal(actual,expected,label);checks++;};
const material=new THREE.MeshBasicMaterial(),resources=[material];
function movingDoor({kind='swing',width=1,height=2,depth=.05}={}){
 const group=new THREE.Group(),pivot=new THREE.Group(),geometry=new THREE.BoxGeometry(width,height,depth),mesh=new THREE.Mesh(geometry,material),collider={};
 resources.push(geometry);mesh.position.set(width/2,height/2,0);pivot.add(mesh);group.add(pivot);
 const interior={group,interactions:[{kind,pivot,collider}]};return {group,pivot,geometry,mesh,collider,interior};
}
const body={radius:.18,minY:.08,maxY:1.77};
const test=(door,x,z,options=body)=>dynamicColliderOverlap(door.interior,door.collider,x,z,options);
try{
 const door=movingDoor();
 check(test(door,.6,0),true,'Closed door keeps its solid leaf');
 check(test(door,.6,.3),false,'Clear side of a closed door remains clear');
 check(test(door,1.18,0),true,'Body touching the leaf endpoint is blocked');
 check(test(door,1.181,0),false,'Body beyond the endpoint is clear');
 check(test(door,.5,0,{...body,radius:0}),true,'A point inside a solid box remains blocked');
 door.pivot.rotation.y=Math.PI/4;
 check(test(door,.68,-.05,{...body,radius:.08}),false,'45-degree door does not fill an empty AABB corner');
 check(test(door,.35,-.35,{...body,radius:.08}),true,'45-degree door still blocks its physical leaf');
 check(test(door,.05,-.68,{...body,radius:.08}),false,'The opposite AABB corner is also clear');
 door.pivot.rotation.y=Math.PI/2;
 check(test(door,0,-.7),true,'90-degree open leaf remains solid');
 check(test(door,.3,-.7),false,'The open doorway beside the leaf is clear');
 const ownerMatrix=door.group.matrixWorld.clone();door.pivot.rotation.y=0;
 check(test(door,.7,0),true,'Internal pivot animation updates cached footprint');
 check(door.group.matrixWorld.equals(ownerMatrix),true,'The owner matrix need not change for door animation');
 check(test(door,0,-.7),false,'Old internal-pivot location no longer blocks');

 door.mesh.material=new THREE.MeshBasicMaterial({transparent:true,opacity:0});resources.push(door.mesh.material);door.mesh.visible=false;
 check(test(door,.6,0),true,'Transparent and visually hidden physical leaves retain collision');
 door.mesh.visible=true;
 door.group.position.y=3;
 check(test(door,.6,0,{...body,minY:3.08,maxY:4.77}),true,'Raised-floor body is tested at its actual elevation');
 check(test(door,.6,0),false,'Raised door does not block a different floor');

 const cabinet=movingDoor({kind:'slide',width:.8,height:.5,depth:.3});cabinet.pivot.position.y=2.5;
 check(test(cabinet,.4,0),false,'High sliding cabinet stays above a normal body');
 check(test(cabinet,.4,0,{...body,maxY:2.8}),true,'A taller body still collides with the overhead cabinet');
 const beam=movingDoor({height:.2});beam.pivot.position.y=1.6;
 check(test(beam,.5,0,{...body,maxY:1.55}),false,'Nominal body below a low beam is clear');
 check(test(beam,.5,0),true,'Phone head clearance still rejects a low beam');
 check(test(beam,.5,0,{...body,minY:1.8,maxY:2}),true,'Vertical boundary touching is conservative');

 const nested=movingDoor();nested.group.position.set(4,3,-2);nested.group.rotation.y=Math.PI/3;nested.group.scale.set(2,.5,1.5);nested.pivot.rotation.y=Math.PI/4;
 const world=new THREE.Vector3(.6,1,0);nested.pivot.updateWorldMatrix(true,true);nested.pivot.localToWorld(world);
 check(test(nested,world.x,world.z,{...body,minY:3.08,maxY:4.77}),true,'Nested translated, rotated and scaled parents are respected');
 check(test(nested,.6,0),false,'A transformed door leaves no phantom collider at the old origin');
 const tilted=movingDoor({width:2,height:.1,depth:.1});tilted.mesh.position.set(0,0,0);tilted.pivot.rotation.z=Math.PI/4;
 check(test(tilted,-.5,0,{radius:.03,minY:.6,maxY:.8}),false,'Body-height clipping excludes the low side of a tilted box');
 check(test(tilted,.65,0,{radius:.03,minY:.6,maxY:.8}),true,'Body-height clipping retains the occupied high side');

 const parts=movingDoor();parts.pivot.remove(parts.mesh);
 for(const x of [0,1]){const geometry=new THREE.BoxGeometry(.1,2,.1),mesh=new THREE.Mesh(geometry,material);resources.push(geometry);mesh.position.set(x,1,0);parts.pivot.add(mesh);}
 check(test(parts,.5,0),false,'Separate mesh parts keep their intervening space');
 check(test(parts,1,0),true,'Separate mesh parts retain each solid part');
 const sparse=movingDoor();const disconnected=new THREE.BufferGeometry(),left=new THREE.BoxGeometry(.1,2,.1),right=new THREE.BoxGeometry(.1,2,.1);resources.push(disconnected,left,right);right.translate(1,0,0);
 const vertices=new Float32Array(left.attributes.position.array.length+right.attributes.position.array.length);vertices.set(left.attributes.position.array);vertices.set(right.attributes.position.array,left.attributes.position.array.length);disconnected.setAttribute('position',new THREE.BufferAttribute(vertices,3));sparse.mesh.geometry=disconnected;sparse.mesh.position.set(0,1,0);
 check(test(sparse,.5,0),true,'A nonconvex single mesh retains its conservative enclosing box');

 const edited=movingDoor();check(test(edited,.5,0),true,'Initial geometry bounds are cached');edited.geometry.translate(2,0,0);
 check(test(edited,.5,0),false,'Geometry version invalidates old cached local bounds');
 check(test(edited,2.5,0),true,'Updated geometry bounds protect the moved solid');
 const replaced=movingDoor();test(replaced,.5,0);replaced.mesh.geometry=new THREE.BoxGeometry(1,2,.05);resources.push(replaced.mesh.geometry);replaced.mesh.geometry.translate(3,0,0);
 check(test(replaced,.5,0),false,'A replaced geometry receives its own cached bounds');
 check(test(replaced,3.5,0),true,'A replacement solid is tested at its new location');

 const transformed=movingDoor();
 for(let index=0;index<48;index++){
  transformed.group.position.set(Math.sin(index)*100,Math.cos(index)*4,Math.cos(index*.7)*100);
  transformed.group.rotation.set(index*.13,index*.21,index*.09);transformed.group.scale.set(index%2?-1.5:.8,.6+index%3,.7+index%5);
  transformed.pivot.rotation.set(index*.07,index*.19,index*.11);transformed.pivot.position.set(.3,-.2,.4);transformed.pivot.updateWorldMatrix(true,true);
  const point=transformed.mesh.localToWorld(new THREE.Vector3((index%7-3)*.12,(index%9-4)*.19,(index%3-1)*.015));
  check(test(transformed,point.x,point.z,{radius:0,minY:point.y-.01,maxY:point.y+.01}),true,'A real interior point cannot become clear under nested affine transforms');
 }

 const shared=movingDoor(),other=movingDoor();shared.interior.interactions.push({kind:'slide',pivot:other.pivot,collider:shared.collider});
 check(test(shared,.5,0),null,'Multiple moving interactions sharing one collider retain the original broad phase');
 check(test(shared,5,5),null,'An ambiguous shared collider cannot produce a false-clear result');

 check(dynamicColliderOverlap(door.interior,{},.6,0,body),null,'Authored static collider is not refined from unrelated geometry');
 check(dynamicColliderOverlap({interactions:[{kind:'faucet',pivot:door.pivot,collider:door.collider}]},door.collider,.6,0,body),null,'Non-door interactions keep their original collider');
 check(dynamicColliderOverlap({interactions:[{kind:'swing',collider:door.collider}]},door.collider,.6,0,body),null,'Missing pivot falls back to AABB');
 const empty=movingDoor();empty.pivot.clear();check(test(empty,0,0),null,'A pivot without meshes cannot verify a clear destination');
 const missing=movingDoor();missing.mesh.geometry={attributes:{}};check(test(missing,0,0),null,'Missing mesh geometry cannot remove collision');
 const degenerate=movingDoor({depth:0});check(test(degenerate,.5,0),null,'A degenerate mesh falls back to the existing collider');
 const instanced=movingDoor();instanced.mesh.isInstancedMesh=true;check(test(instanced,.5,0),null,'Unsupported instance transforms fall back to AABB');
 const morphed=movingDoor();morphed.geometry.morphAttributes.position=[morphed.geometry.attributes.position.clone()];check(test(morphed,.5,0),null,'Potentially deformed geometry cannot verify a clear destination');
 const malformed=movingDoor();malformed.geometry.attributes.position.setX(0,NaN);check(test(malformed,.5,0),null,'Nonfinite geometry cannot verify a clear destination');
 const mixed=movingDoor();const bad=new THREE.Mesh(new THREE.BufferGeometry(),material);resources.push(bad.geometry);mixed.pivot.add(bad);
 check(test(mixed,.5,0),true,'A known solid hit remains blocked even with another unsupported mesh');
 check(test(mixed,5,5),null,'An unknown mesh prevents a verified-clear result');
 for(const options of [{...body,radius:-1},{...body,minY:2,maxY:1},{...body,maxY:NaN}])check(test(door,.5,0,options),null,'Invalid body dimensions retain the original collider');
 check(test(door,NaN,0),null,'Nonfinite positions retain the original collider');
 check(dynamicColliderOverlap(null,{},0,0,body),null,'Missing runtime retains the original collider');
 console.log(`scene-collision: ${checks} checks passed`);
}finally{for(const resource of new Set(resources))resource.dispose();}
