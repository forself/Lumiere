import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {captureSceneDocument,instantiateSceneDocument,editSceneEntity} from '../src/frontend/runtime/scene-document.js';

let checks=0;const near=(a,b,label)=>{assert.ok(Math.abs(a-b)<1e-8,`${label}: ${a} != ${b}`);checks++;};
const group=new THREE.Group();group.position.set(7,2,-4);group.rotation.set(.2,.6,-.1);group.scale.set(1.7,.8,1.3);
const fixture=new THREE.Group();fixture.position.set(1,1,2);fixture.userData.sceneEntity={id:'nested-fixture',label:'Nested fixture',kind:'object'};group.add(fixture);
const geometry=new THREE.BoxGeometry(1,1,1),material=new THREE.MeshStandardMaterial(),body=new THREE.Mesh(geometry,material);fixture.add(body);
const pivot=new THREE.Group(),water=new THREE.Group(),stream=new THREE.Mesh(geometry,material),drop=new THREE.Mesh(geometry,material),splash=new THREE.Mesh(geometry,material);fixture.add(pivot,water);water.add(stream,drop,splash);water.visible=false;
group.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(fixture),outlet=new THREE.Vector3(.2,.7,.3).applyMatrix4(fixture.matrixWorld);
const collider={minX:bounds.min.x,maxX:bounds.max.x,minZ:bounds.min.z,maxZ:bounds.max.z,label:'Fixture',active:true,sceneEntityId:'nested-fixture'};
const faucet={assembly:fixture,water,stream,drops:[drop],splash,sinkBounds:{minX:outlet.x-.3,maxX:outlet.x+.3,minZ:outlet.z-.2,maxZ:outlet.z+.2},outlet:{x:outlet.x,y:outlet.y,z:outlet.z},bottom:outlet.y-.5};
const source={group,colliders:[collider],interactions:[{id:'tap',label:'Tap',pivot,kind:'faucet',axis:'z',closed:0,opened:1,open:false,faucet}]};
let before,after;
try{
 const doc=captureSceneDocument(source),entity=doc.entities.find(e=>e.id==='nested-fixture'),node=doc.nodes.find(n=>n.id===entity.nodeIds[0]);before=await instantiateSceneDocument(doc);
 const oldWorld=before.entityMap.get(entity.id).group.matrixWorld.clone(),parentWorld=before.entityMap.get(entity.id).group.parent.matrixWorld.clone(),position=node.position.map((n,i)=>n+[.6,-.2,.3][i]),rotation=[15,47,-8],scale=[.9,1.2,1.5];
 const expectedWorld=parentWorld.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...position),new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map(n=>n*Math.PI/180),'YXZ')),new THREE.Vector3(...scale))),delta=expectedWorld.clone().multiply(oldWorld.clone().invert());
 const moved=editSceneEntity(doc,{id:entity.id,position,rotation,scale});after=await instantiateSceneDocument(moved);
 const actualWorld=after.entityMap.get(entity.id).group.matrixWorld;expectedWorld.elements.forEach((n,i)=>near(n,actualWorld.elements[i],'Nested entity world matrix'));
 const oldCollider=doc.colliders[0],corners=[[oldCollider.minX,0,oldCollider.minZ],[oldCollider.minX,0,oldCollider.maxZ],[oldCollider.maxX,0,oldCollider.minZ],[oldCollider.maxX,0,oldCollider.maxZ]].map(p=>new THREE.Vector3(...p).applyMatrix4(delta)),expectedBounds=new THREE.Box3().setFromPoints(corners),actualCollider=moved.colliders[0];
 for(const [key,n] of Object.entries({minX:expectedBounds.min.x,maxX:expectedBounds.max.x,minZ:expectedBounds.min.z,maxZ:expectedBounds.max.z}))near(n,actualCollider[key],'Nested collider '+key);
 const oldWater=doc.interactions[0].faucet,newWater=moved.interactions[0].faucet,expectedOutlet=new THREE.Vector3(oldWater.outlet.x,oldWater.outlet.y,oldWater.outlet.z).applyMatrix4(delta),expectedBottom=new THREE.Vector3(oldWater.outlet.x,oldWater.bottom,oldWater.outlet.z).applyMatrix4(delta);
 for(const axis of ['x','y','z'])near(expectedOutlet[axis],newWater.outlet[axis],'Nested faucet outlet '+axis);near(expectedBottom.y,newWater.bottom,'Nested faucet bottom follows actual outlet x/z');
 const report={passed:true,checks,nestedTranslatedRotatedScaledParent:true,worldCollidersAndFaucetTransform:true};console.log(JSON.stringify(report));
}finally{before?.dispose();after?.dispose();geometry.dispose();material.dispose();}
