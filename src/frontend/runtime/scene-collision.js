import * as THREE from '../../../node_modules/three/build/three.module.js';

const localBounds=new WeakMap();
const EDGES=[[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];
const EPSILON=1e-10;

function boundsFor(mesh){
 const geometry=mesh.geometry,position=geometry?.attributes?.position;
 if(!position||!position.count||mesh.isSkinnedMesh||mesh.isInstancedMesh||Object.values(geometry.morphAttributes||{}).some(values=>values.length))return null;
 const version=position.version??position.data?.version??0,array=position.array??position.data?.array;
 let cached=localBounds.get(geometry);
 if(!cached||cached.position!==position||cached.version!==version||cached.count!==position.count||cached.array!==array){
  let bounds;try{bounds=new THREE.Box3().setFromBufferAttribute(position);}catch{return null;}
  if(!bounds||![...bounds.min.toArray(),...bounds.max.toArray()].every(Number.isFinite))return null;
  const size=bounds.getSize(new THREE.Vector3());
  if(size.x<=EPSILON||size.y<=EPSILON||size.z<=EPSILON)return null;
  cached={position,version,count:position.count,array,bounds:bounds.clone()};localBounds.set(geometry,cached);
 }
 return cached.bounds;
}

function convexHull(points){
 points.sort((a,b)=>a.x-b.x||a.z-b.z);
 const unique=points.filter((point,index)=>!index||point.x!==points[index-1].x||point.z!==points[index-1].z);
 if(unique.length<3)return null;
 const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x),lower=[],upper=[];
 for(const point of unique){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),point)<=0)lower.pop();lower.push(point);}
 for(let index=unique.length-1;index>=0;index--){const point=unique[index];while(upper.length>1&&cross(upper.at(-2),upper.at(-1),point)<=0)upper.pop();upper.push(point);}
 const hull=lower.slice(0,-1).concat(upper.slice(0,-1));
 if(hull.length<3)return null;
 let area=0;for(let index=1;index<hull.length-1;index++)area+=cross(hull[0],hull[index],hull[index+1]);
 return Number.isFinite(area)&&area>EPSILON*EPSILON?hull:null;
}

function circleTouches(hull,radius){
 let inside=true;
 for(let index=0;index<hull.length;index++){
  const a=hull[index],b=hull[(index+1)%hull.length],dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz;
  if(dx*-a.z-dz*-a.x < -EPSILON)inside=false;
  const t=length?Math.max(0,Math.min(1,(-a.x*dx-a.z*dz)/length)):0;
  const distance=(a.x+t*dx)**2+(a.z+t*dz)**2;
  if(distance<=radius*radius+Number.EPSILON*Math.max(1,distance,radius*radius)*32)return true;
 }
 return inside;
}

function footprint(mesh,bounds,x,z,minY,maxY){
 const matrix=mesh.matrixWorld,elements=matrix.elements;
 if(!elements.every(Number.isFinite)||elements[3]!==0||elements[7]!==0||elements[11]!==0||elements[15]!==1)return null;
 const corners=[];
 for(let index=0;index<8;index++)corners.push(new THREE.Vector3(index&1?bounds.max.x:bounds.min.x,index&2?bounds.max.y:bounds.min.y,index&4?bounds.max.z:bounds.min.z).applyMatrix4(matrix));
 if(corners.some(point=>!point.toArray().every(Number.isFinite)))return null;
 const low=Math.min(...corners.map(point=>point.y)),high=Math.max(...corners.map(point=>point.y));
 if(high<minY||low>maxY)return [];
 const points=corners.filter(point=>point.y>=minY&&point.y<=maxY);
 for(const [start,end] of EDGES){
  const a=corners[start],b=corners[end];
  for(const height of [minY,maxY])if((a.y<height&&b.y>height)||(a.y>height&&b.y<height))points.push(a.clone().lerp(b,(height-a.y)/(b.y-a.y)));
 }
 // Project the box's intersection with the body-height slab, rather than its
 // full silhouette. Every actual mesh point remains inside this enclosure.
 return convexHull(points.map(point=>({x:point.x-x,z:point.z-z})));
}

/**
 * Refine a registered moving door's broad-phase rectangle with its actual
 * transformed mesh boxes. null means the caller must retain its AABB result.
 * Static/authored colliders are deliberately outside this derived test.
 */
export function dynamicColliderOverlap(interior,collider,x,z,{radius=.18,minY,maxY}={}){
 if(!collider||typeof collider!=='object'||![x,z,radius,minY,maxY].every(Number.isFinite)||radius<0||minY>maxY)return null;
 const matches=interior?.interactions?.filter(item=>item.collider===collider&&(item.kind==='swing'||item.kind==='slide'));
 if(matches?.length!==1)return null;
 const interaction=matches[0];
 const pivot=interaction?.pivot;if(!pivot?.isObject3D)return null;
 try{pivot.updateWorldMatrix(true,true);}catch{return null;}
 let meshCount=0,unsupported=false,overlap=false;
 pivot.traverse(mesh=>{
  if(!mesh.isMesh||overlap)return;meshCount++;
  const bounds=boundsFor(mesh);if(!bounds){unsupported=true;return;}
  const hull=footprint(mesh,bounds,x,z,minY,maxY);
  if(hull===null){unsupported=true;return;}
  if(hull.length&&circleTouches(hull,radius))overlap=true;
 });
 return overlap?true:!meshCount||unsupported?null:false;
}
