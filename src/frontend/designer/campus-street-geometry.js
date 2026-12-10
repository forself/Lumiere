import * as T from '../../../node_modules/three/build/three.module.js';
import {mergeGeometries} from '../../../node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

// Tileable, locally painted surfaces. Windows, sills, balcony rails and mortar
// have scale in metres rather than stretching a single image over the block.
function painted(key){
 if(typeof document==='undefined')return null; // Headless mesh inspection does not rasterize textures.
 const c=document.createElement('canvas');c.width=c.height=256;const p=c.getContext('2d');let seed=187311;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const rect=(x,y,w,h,color)=>{p.fillStyle=color;p.fillRect(x,y,w,h);};
 if(['pavers','brick','road','grass','hedge','bark'].includes(key)){
  const bg={pavers:'#b99785',brick:'#ac6248',road:'#55585a',grass:'#66834c',hedge:'#44613c',bark:'#766a56'}[key];rect(0,0,256,256,bg);
  for(let i=0;i<6500;i++){const l=rand()>.47?255:8;rect(rand()*256,rand()*256,1+rand()*3,key==='bark'?12:1+rand()*2,'rgba('+l+','+l+','+l+','+(rand()*.18)+')');}
  if(key==='brick'||key==='pavers'){for(let y=0;y<256;y+=32){rect(0,y,256,2,'#c7b5a2');for(let x=(y/32%2)*32;x<256;x+=64)rect(x,y,2,32,'#c7b5a2');}}
 }else if(key==='leaves'){
  for(let i=0;i<3800;i++){
   const a=rand()*Math.PI*2,r=Math.sqrt(rand()),edge=.86+.07*Math.cos(a*7)+.05*Math.sin(a*11),x=Math.cos(a)*r*113,y=Math.sin(a)*r*107;
   if(r>edge)continue;const light=27+12*rand()-y*.105-x*.04;
   p.fillStyle='hsl('+(91+rand()*29)+' 30% '+light+'%)';p.beginPath();p.ellipse(128+x,123+y,3+rand()*5,2+rand()*4,a,0,Math.PI*2);p.fill();
  }
 }else if(key==='sign'){
  c.width=768;c.height=160;rect(0,0,768,160,'#585951');p.fillStyle='#fff3d4';p.textAlign='center';p.font='bold 78px serif';p.fillText('國立臺北大學',384,94,710);p.font='21px sans-serif';p.fillText('NATIONAL TAIPEI UNIVERSITY',384,133);
 }else{
  const campus=key==='faculty',light=key==='tower1';rect(0,0,256,256,campus?'#ae6c55':light?'#c3b29a':'#b7a190');
  for(let y=0;y<256;y+=7){rect(0,y,256,1,'#cfb9a5');for(let x=y%2?0:11;x<256;x+=22)rect(x,y,1,7,'#c8ad98');}
  rect(0,0,256,11,'#e3dccb');rect(0,11,256,6,'#6e6860');
  for(let j=0;j<2;j++){const x=14+j*124;rect(x,33,104,151,'#605b53');rect(x+4,37,96,141,'#aeb8ad');
   const g=p.createLinearGradient(0,40,0,175);g.addColorStop(0,'#94acb2');g.addColorStop(.38,'#687f87');g.addColorStop(.41,'#43585e');g.addColorStop(1,'#34464a');p.fillStyle=g;p.fillRect(x+7,40,90,134);
   rect(x+50,39,3,138,'#d2c8b6');rect(x+5,88,94,3,'#b1b5aa');rect(x-2,180,110,7,'#ded3bd');rect(x,187,106,5,'#7a7166');}
  if(!campus){rect(4,151,248,8,'#c6c7bb');for(let x=8;x<252;x+=9)rect(x,156,2,52,'#737c77');rect(0,205,256,19,'#d8cbbc');rect(0,224,256,7,'#7c766a');}
 }
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function surface(ctx,key,color,pattern){
 const id='street/'+key;if(!ctx.materials.has(id)){const map=pattern?painted(pattern):null;
  const m=new T.MeshStandardMaterial({color,map,roughness:.86,side:T.DoubleSide});if(map)m.addEventListener('dispose',()=>map.dispose());ctx.materials.set(id,m);}
 return ctx.materials.get(id);
}
function walls(points,y0,y1,rows){
 const pos=[],uv=[];for(let i=0;i<points.length;i++){
  const [x,z]=points[i],[a,b]=points[(i+1)%points.length],n=Math.max(1,Math.round(Math.hypot(a-x,b-z)/5.4));
  pos.push(x,y0,z,x,y1,z,a,y0,b,a,y0,b,x,y1,z,a,y1,b);uv.push(0,0,0,rows,n,0,n,0,0,rows,n,rows);
 }const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}
function lid(points){const s=new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)));const g=new T.ShapeGeometry(s);g.rotateX(-Math.PI/2);return g;}
export function buildCampusStreet(root,o,s,ctx){
 if(!s.street)return false;
 const {width:w,depth:d,height:h}=o,sm=(k,col,pattern)=>surface(ctx,k,col,pattern);
 const paint=(k,p)=>sm(k,0xffffff,p),m=(k,col)=>sm(k,col),stone=m('trim','#cfc4b4'),metal=m('steel','#767f80'),shadow=m('shadow','#5c5c52');
 const mesh=(g,mat,x=0,y=0,z=0,parent=root)=>ctx.add(parent,g,mat,[x,y,z],o.id,'object');
 const box=(w,h,d,x,y,z,mat,parent=root)=>ctx.box(parent,w,h,d,x,y,z,mat,o.id,'object');
 const custom=o.materialId!==s.materialId?ctx.mat:null;
 const rod=(a,b,r1,r2,mat,parent=root)=>{const start=new T.Vector3(...a),end=new T.Vector3(...b),v=end.clone().sub(start),t=mesh(new T.CylinderGeometry(r2,r1,v.length(),7),mat,...start.clone().add(end).multiplyScalar(.5).toArray(),parent);t.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());};
 if(['street-asphalt','street-pavers','street-lawn','street-island'].includes(s.shape)){
  const road=s.shape==='street-asphalt',hedge=s.shape==='street-island',paver=s.shape==='street-pavers',g=new T.BoxGeometry(w,h,d),uv=g.attributes.uv,scale=paver?2.2:road?3.4:3;
  for(let i=0;i<uv.count;i++){const f=Math.floor(i/4);uv.setXY(i,uv.getX(i)*(f<2?d:w)/scale,uv.getY(i)*(f===2||f===3?d:h)/scale);}
  mesh(g,custom||paint(s.shape,road?'road':paver?'pavers':hedge?'hedge':'grass'),0,h/2,0);
  if(hedge)box(w+.23,.18,d+.1,0,.09,0,stone);
  if(road&&w>6&&d>8){if(w>12){for(const x of [-.13,.13])box(.105,.005,d,x,h+.01,0,m('yellow','#e6b34d'));}
   for(const x of (w>12?[-w*.25,w*.25]:[0]))for(let z=-d/2+2;z<d/2-1;z+=7)box(.12,.006,2.3,x,h+.013,z,m('white','#e8e4d5'));}
 }else if(s.ring&&!s.lodge){
  const ring=s.ring.map(([x,z])=>[x*w,z*d]),rows=s.floors,main=custom||paint(s.faculty?'faculty':s.way%2?'tower1':'tower2',s.faculty?'faculty':s.way%2?'tower1':'tower2');
  mesh(walls(ring,0,h,rows),main);mesh(lid(ring),stone,0,h+.04);
  for(let n=1;n<=rows;n+=s.faculty?2:3){const r=ring.map(([x,z])=>[x*1.018,z*1.018]);mesh(walls(r,n*h/rows-.22,n*h/rows,1),stone);mesh(lid(r),stone,0,n*h/rows);}
  // Projecting bays, balcony decks and colonnades give the elevation parallax at street level.
  for(let i=0;i<ring.length;i++){
   const [x,z]=ring[i],[a,b]=ring[(i+1)%ring.length],len=Math.hypot(a-x,b-z);if(len<11)continue;
   const angle=Math.atan2(b-z,a-x),nx=-(b-z)/len,nz=(a-x)/len,sg=((x+a)*nx+(z+b)*nz)>0?1:-1;
   const bays=Math.ceil(len/(s.faculty?11:8.5));
   for(let j=0;j<bays;j++){
    const cx=x+(a-x)*(j+.5)/bays,cz=z+(b-z)*(j+.5)/bays;
    const pier=box(s.faculty?1.1:.6,h+.3,.88,cx,h/2,cz,stone);pier.rotation.y=-angle;
    for(let floor=1;floor<rows;floor+=s.faculty?3:2){
     const wide=len/bays*.71,xx=cx+nx*sg*.53,zz=cz+nz*sg*.53,y=h*floor/rows;
     const slab=box(wide,.19,1.38,xx,y,zz,stone);slab.rotation.y=-angle;
     if(!s.faculty){const rail=box(wide,.58,.09,xx+nx*sg*.6,y+.54,zz+nz*sg*.6,metal);rail.rotation.y=-angle;}
    }
   }
  }
  const inset=ring.map(([x,z])=>[x*.86,z*.86]);mesh(walls(inset,h,h+1.5,1),stone);mesh(lid(inset),shadow,0,h+1.5);
 }else if(s.lodge){
  const g=new T.Group();root.add(g);g.rotation.y=-.996;
  const W=w*.59,D=d*.62,H=h*.77;
  const brick=custom||paint('masonry','brick'),edge=m('arch','#be9c78'),dark=m('tinted-glass','#41565a');
  // The recessed portal is an actual void under the arched face, not a decal.
  const arch=new T.Shape();const r=W*.27,sy=H*.35;arch.moveTo(-W/2,0);arch.lineTo(-r,0);arch.lineTo(-r,sy);arch.absarc(0,sy,r,Math.PI,0,true);arch.lineTo(r,0);arch.lineTo(W/2,0);arch.lineTo(W/2,H);arch.lineTo(-W/2,H);arch.closePath();
  const face=new T.ExtrudeGeometry(arch,{depth:.43,bevelEnabled:false,curveSegments:16});const uv=face.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/2,uv.getY(i)/2);
  for(const side of [-1,1]){mesh(face,brick,0,0,side*(D/2-.45),g);for(const x of [-1,1])box(W*.16,.48,D+.1,x*W*.412,.24,0,stone,g);}
  for(let i=0;i<17;i++){const a=Math.PI*(i+.5)/17;const block=box(r*Math.PI/17,.26,.53,(r+.13)*Math.cos(a),sy+(r+.13)*Math.sin(a),-D/2+.21,edge,g);block.rotation.z=a-Math.PI/2;}
  for(const z of [-D*.51,D*.51])box(W+.38,.25,.48,0,H*.77,z,stone,g);
  for(const x of [-1,1]){box(.48,H,D,x*(W/2-.24),H/2,0,brick,g);box(.52,H*.4,D*.55,x*(W/2-.22),H*.45,0,dark,g);}
  box(W+.28,.25,D+.32,0,H+.13,0,edge,g);
  for(const x of [-W*.39,W*.39])for(const z of [-D*.39,D*.39])rod([x,H,z],[x,h*1.24,z],.12,.1,metal,g);
  const curve=x=>h*1.15+.105*h*(2*x/W)**2;
  for(let i=0;i<12;i++){const x0=W*(i/12-.5)*1.19,x1=W*((i+1)/12-.5)*1.19,y0=curve(x0),y1=curve(x1);
   const v=box(Math.hypot(x1-x0,y1-y0)+.035,.2,D*1.23,(x0+x1)/2,(y0+y1)/2,0,metal,g);v.rotation.z=Math.atan2(y1-y0,x1-x0);}
 }else if(s.shape==='street-tree'){
  const bark=custom||paint('trunk','bark');rod([0,0,0],[.12,h*.65,.05],.25,.13,bark);
  const id=Number(o.id.match(/\d+/)?.[0]||1);
  for(let i=0;i<8;i++){const a=i*2.399+id,r=i===7?0:.27,dx=Math.sin(a)*w*r,dz=Math.cos(a)*d*r,y=h*(i===7?.87:.59+.15*(i%3)/2);
   if(i<5)rod([.08,h*.39,0],[dx,y,dz],.115,.045,bark);
   const leaf=paint('leaf-clusters','leaves');leaf.alphaTest=.42;leaf.roughness=1;
   for(let j=0;j<2;j++){const crown=mesh(new T.PlaneGeometry(w*.79,h*.54),leaf,dx,y,dz);crown.rotation.y=a+j*Math.PI/2;crown.rotation.z=.12*Math.sin(i);}
  }
 }else if(s.shape==='street-lamp'){
  rod([0,0,0],[0,h*.88,0],.13,.07,custom||metal);rod([0,h*.88,0],[w*.86,h,0],.075,.055,metal);box(.8,.12,.38,w*.86,h,0,shadow);
 }else if(s.shape==='street-campus-sign'){
  box(w,h,d,0,h/2,0,custom||stone);mesh(new T.PlaneGeometry(w*.94,h*.92),paint('campus-sign','sign'),0,h*.51,d*.51);
 }
 // Collapse repeated trim/foliage pieces into a few draw calls per editable item.
 root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert(),bins=new Map();
 root.traverse(ch=>{if(!ch.isMesh)return;const k=ch.material;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(ch);});
 for(const [mat,parts] of bins){if(parts.length<2)continue;const copies=parts.map(ch=>{let g=ch.geometry.index?ch.geometry.toNonIndexed():ch.geometry.clone();g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,ch.matrixWorld));return g;});
  const merged=mergeGeometries(copies);copies.forEach(g=>g.dispose());if(merged){parts.forEach(ch=>ch.removeFromParent());mesh(merged,mat);}}
 return true;
}
