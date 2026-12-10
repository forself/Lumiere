import * as THREE from '../../../node_modules/three/build/three.module.js';
import {RoundedBoxGeometry} from '../../../node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Public, dimension-driven assemblies. No project coordinates or private scene data.
export function sanitaryProfile(o){
 const {width:w,depth:d,height:h,assetId:id}=o;
 if(id==='counter')return {shape:'rect',base:h*.65,rim:h,width:w*.48,depth:d*.70,baseWidth:w*.384,baseDepth:d*.56,radius:Math.min(w*.025,d*.055)};
 if(id==='basin')return {shape:'ellipse',base:h*.65,rim:h,width:w*.76,depth:d*.62,baseWidth:w*.57,baseDepth:d*.465,radius:0};
 if(id==='bath')return {shape:'rect',base:h*.30,rim:h,width:w*.89,depth:d*.84,baseWidth:w*.76,baseDepth:d*.67,radius:Math.min(w,d)*.12};
 return null;
}
export function cavityPerimeter(width,depth,radius=0,ellipse=false){
 if(ellipse)return Array.from({length:40},(_,i)=>[width/2*Math.cos(i*Math.PI/20),depth/2*Math.sin(i*Math.PI/20)]);
 const r=Math.min(radius,width/3,depth/3),corners=[[width/2-r,depth/2-r,0],[-width/2+r,depth/2-r,Math.PI/2],[-width/2+r,-depth/2+r,Math.PI],[width/2-r,-depth/2+r,Math.PI*1.5]];
 return corners.flatMap(([x,z,start])=>Array.from({length:7},(_,i)=>[x+r*Math.cos(start+i*Math.PI/12),z+r*Math.sin(start+i*Math.PI/12)]));
}
export function cavityGeometry(rings,{ellipse=false,annulus=false}={}){
 const positions=[],uvs=[],indices=[],count=ellipse?40:28;
 for(const [w,d,y,r=.025]of rings)for(const [x,z]of cavityPerimeter(w,d,r,ellipse)){positions.push(x,y,z);uvs.push(x/rings[1][0]+.5,z/rings[1][1]+.5);}
 const band=(a,b)=>{for(let i=0;i<count;i++){const n=(i+1)%count,A=a*count+i,B=b*count+i,An=a*count+n,Bn=b*count+n;indices.push(A,B,Bn,A,Bn,An);}};
 for(let i=0;i<rings.length-1;i++)band(i,i+1);
 if(annulus)band(rings.length-1,0);else for(const [ring,up]of [[0,false],[rings.length-1,true]]){const center=positions.length/3;positions.push(0,rings[ring][2],0);uvs.push(.5,.5);for(let i=0;i<count;i++){const a=ring*count+i,b=ring*count+(i+1)%count;indices.push(...(up?[center,b,a]:[center,a,b]));}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
export function buildDetailedInterior(root,o,spec,ctx){
 const supported=['table','chair','sofa','bed','cabinet','fridge','counter','basin','bath','toilet'];if(!supported.includes(o.assetId))return false;
 const {add,box,mat,materials}=ctx,{width:w,depth:d,height:h}=o;
 const material=(id,options)=>{const key='interior-'+id;if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial(options));return materials.get(key);};
 const steel=material('steel',{color:'#bac5c4',metalness:.4,roughness:.38}),porcelain=material('porcelain',{color:'#f4f5f1',roughness:.28}),frame=material('frame',{color:'#92775a',roughness:.67}),cloth=material('cloth',{color:'#ece7da',roughness:.96}),seam=material('seam',{color:'#737b77',roughness:.85});
 const M=(geometry,m,x,y,z,part)=>{const mesh=add(root,geometry,m,[x,y,z],o.id,'object');mesh.userData.assetPart=part;return mesh;};
 const B=(a,b,c,x,y,z,m=mat,part='body',round=0)=>round?M(new RoundedBoxGeometry(a,b,c,1,Math.min(round,a/3,b/3,c/3)),m,x,y,z,part):(()=>{const mesh=box(root,a,b,c,x,y,z,m,o.id,'object');mesh.userData.assetPart=part;return mesh;})();
 const C=(radius,height,x,y,z,m=steel,part='hardware')=>M(new THREE.CylinderGeometry(radius,radius,height,16),m,x,y,z,part);
 const slab=(width,depth,top,thickness,hole,m)=>{
  const shape=new THREE.Shape();shape.moveTo(-width/2,-depth/2);shape.lineTo(width/2,-depth/2);shape.lineTo(width/2,depth/2);shape.lineTo(-width/2,depth/2);shape.closePath();
  const path=new THREE.Path(),points=cavityPerimeter(hole.width,hole.depth,hole.radius,hole.shape==='ellipse');points.forEach(([x,z],i)=>i?path.lineTo(x,z):path.moveTo(x,z));path.closePath();shape.holes.push(path);
  const g=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});g.rotateX(Math.PI/2);return M(g,m,0,top,0,'cutout-top');
 };
 const cabinet=(top,doors=2)=>{
  const t=Math.min(w,d,h)*.045;
  for(const x of [-w/2+t/2,w/2-t/2])B(t,top,d,x,top/2,0,mat,'cabinet-side');
  B(w,t,d,0,t/2,0,mat,'cabinet-base');B(w,top,t,0,top/2,d/2-t/2,mat,'cabinet-back');
  for(let i=0;i<doors;i++){const width=w/doors-t*.35,x=-w/2+w*(i+.5)/doors;B(width,top-t*1.4,t,x,top/2,-d/2+t/2,mat,'cabinet-front');B(t*.4,top*.18,t*.6,x+width*.32,top*.62,-d/2+t*.3,steel,'cabinet-handle');}
 };
 if(o.assetId==='table'||o.assetId==='chair'){
  const chair=o.assetId==='chair',top=chair?h*.52:h,t=Math.min(h*.08,d*.11,w*.11),leg=Math.min(w,d)*.075;
  B(w,t,d,0,top-t/2,0,mat,chair?'seat':'tabletop',t*.25);
  for(const x of [-w*.39,w*.39])for(const z of [-d*.39,d*.39])B(leg,top-t,leg,x,(top-t)/2,z,mat,'leg');
  if(chair){B(w*.9,h-top,d*.13,0,(h+top)/2,d*.435,mat,'backrest',Math.min(w,d)*.025);B(w*.82,t*.55,d*.72,0,top+t*.15,-d*.035,cloth,'seat-cushion',t*.2);}
  return true;
 }
 if(o.assetId==='sofa'){
  for(const x of [-w*.4,w*.4])for(const z of [-d*.34,d*.34])B(w*.035,h*.14,d*.07,x,h*.07,z,frame,'leg');
  B(w,h*.20,d,0,h*.23,0,frame,'frame',Math.min(w,d)*.025);
  const arm=Math.min(w*.08,d*.18),count=Math.max(2,Math.min(4,Math.round(w/.72))),inner=w-2*arm;
  for(const side of [-1,1])B(arm,h*.55,d,side*(w-arm)/2,h*.515,0,mat,'armrest',arm*.2);
  for(let i=0;i<count;i++){const width=inner/count*.985,x=-inner/2+inner*(i+.5)/count;B(width,h*.19,d*.78,x,h*.425,-d*.07,mat,'seat-cushion',Math.min(width,d)*.04);B(width,h*.48,d*.18,x,h*.76,d*.40,mat,'back-cushion',Math.min(width,d)*.04);}
  return true;
 }
 if(o.assetId==='bed'){
  B(w,h*.22,d,0,h*.18,0,frame,'bed-frame',Math.min(w,d)*.018);B(w*.96,h*.31,d*.94,0,h*.445,0,cloth,'mattress',Math.min(w,d)*.035);
  B(w,h*.86,d*.055,0,h*.57,d*.4725,mat,'headboard',Math.min(w,d)*.018);B(w*.945,h*.055,d*.65,0,h*.628,-d*.15,mat,'blanket',Math.min(w,d)*.016);
  for(const x of [-w*.24,w*.24])B(w*.4,h*.14,d*.2,x,h*.66,d*.30,cloth,'pillow',Math.min(w,d)*.04);return true;
 }
 if(o.assetId==='cabinet'){
  cabinet(h,Math.max(2,Math.min(4,Math.round(w/.55))));B(w,Math.min(h*.025,d*.06),d,0,h-Math.min(h*.025,d*.06)/2,0,mat,'cabinet-top');return true;
 }
 if(o.assetId==='fridge'){
  B(w*.98,h,d*.94,0,h/2,d*.03,mat,'appliance-body',Math.min(w,d)*.025);
  const thickness=d*.055,front=-d/2+thickness/2;
  for(const side of [-1,1]){B(w*.487,h*.64,thickness,side*w*.25,h*.67,front,mat,'fridge-door',Math.min(w,d)*.018);B(w*.026,h*.22,d*.055,side*w*.055,h*.66,-d/2+d*.0275,steel,'fridge-handle',w*.008);}
  for(const y of [h*.18,h*.045])B(w*.985,h*.125,thickness,0,y+h*.0625,front,mat,'fridge-drawer',Math.min(w,d)*.014);
  B(w*.88,h*.025,d*.025,0,h*.022,-d*.45,seam,'base-vent');return true;
 }
 if(o.assetId==='toilet'){
  const z=-d*.1,rim=h*.6,bottom=h*.27,under=h*.04;
  M(cavityGeometry([[w*.60,d*.43,under],[w*.95,d*.76,rim],[w*.67,d*.53,rim],[w*.46,d*.36,h*.4],[w*.28,d*.22,bottom]],{ellipse:true}),mat,0,0,z,'basin');
  M(cavityGeometry([[w*.99,d*.77,rim],[w*.99,d*.77,rim+h*.025],[w*.70,d*.55,rim+h*.025],[w*.70,d*.55,rim]],{ellipse:true,annulus:true}),porcelain,0,0,z,'seat-ring');
  B(w*.88,h*.76,d*.22,0,h*.62,d*.39,mat,'tank',Math.min(w,d)*.035);B(w*.6,h*.2,d*.22,0,h*.10,d*.26,mat,'rear-pedestal');C(Math.min(w,d)*.045,h*.006,0,h*.27+h*.003,z,steel,'drain');C(w*.055,h*.007,0,h*.996,d*.39,steel,'flush-button');return true;
 }
 const profile=sanitaryProfile(o),isTub=o.assetId==='bath',isCounter=o.assetId==='counter',ellipse=profile.shape==='ellipse',outerWidth=isTub?w:isCounter?w*.54:w*.88,outerDepth=isTub?d:isCounter?d*.82:d*.78;
 const outerBottom=isTub?h*.04:h*.61;
 const basin=M(cavityGeometry([[profile.baseWidth*.96,profile.baseDepth*.96,outerBottom,profile.radius],[outerWidth,outerDepth,h,profile.radius],[profile.width,profile.depth,h,profile.radius],[profile.baseWidth,profile.baseDepth,profile.base,profile.radius*.8]],{ellipse}),isCounter?steel:mat,0,0,0,'basin');basin.userData.cavity={bottom:profile.base,rim:h};
 C(Math.min(w,d)*.035,Math.min(h*.008,.006),0,profile.base+.002,0,steel,'drain');
 if(!isTub){
  cabinet(h-Math.min(h*.045,.045),isCounter?Math.max(2,Math.min(4,Math.round(w/.6))):2);
  slab(w,d,h,Math.min(h*.045,.045),{shape:profile.shape,width:isCounter?w*.50:w*.81,depth:isCounter?d*.75:d*.70,radius:profile.radius},mat);
  const base=new THREE.Vector3(0,h,d*.42),outlet=new THREE.Vector3(0,h+Math.min(h*.24,.20),0),curve=new THREE.QuadraticBezierCurve3(base.clone().add(new THREE.Vector3(0,Math.min(h*.2,.17),0)),base.clone().add(new THREE.Vector3(0,Math.min(h*.36,.28),-d*.1)),outlet);
  C(Math.min(w,d)*.027,Math.min(h*.2,.17),base.x,h+Math.min(h*.2,.17)/2,base.z,steel,'faucet-stem');M(new THREE.TubeGeometry(curve,12,Math.min(w,d)*.024,6,false),steel,0,0,0,'faucet-spout');
 }else{B(w*.2,h*.015,d*.12,0,h*.998,d*.39,steel,'tub-overflow');}
 return true;
}
