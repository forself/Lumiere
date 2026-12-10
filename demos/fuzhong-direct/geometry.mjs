import {buildContext} from './context-buildings.mjs';
// 平面輪廓取自本次 OSM；外觀以 2025-05 四方向街景估計。
export function buildScene(T,map,{textures=true}={}) {
 const scene=new T.Scene();scene.background=new T.Color('#cfdce1');scene.fog=new T.Fog('#cfdce1',130,340);
 const colliders=[],surfaces=[],landmarks=[],bounds=map.bounds;
 const material=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.88,...extra});
 const concrete=material('#adafa8'),light=material('#d5d7d0'),dark=material('#35413e'),steel=material('#899897',{metalness:.5,roughness:.4}),leaf=[material('#4b7140'),material('#385c38'),material('#61824e')],bark=material('#726854'),grass=material('#6c8550');
 function mesh(g,m,name,solid=false,floor=false){const o=new T.Mesh(g,m);o.name=name;o.castShadow=o.receiveShadow=true;scene.add(o);if(solid)colliders.push(o);if(floor)surfaces.push(o);return o;}
 function box(x,y,z,w,h,d,m,name,solid=false,floor=false,angle=0){const o=mesh(new T.BoxGeometry(w,h,d),m,name,solid,floor);o.position.set(x,y+h/2,z);o.rotation.y=angle;return o;}
 function segment(a,b,width,height,y,m,name,solid=false,floor=false){const dx=b.x-a.x,dz=b.z-a.z;return box((a.x+b.x)/2,y,(a.z+b.z)/2,Math.hypot(dx,dz),height,width,m,name,solid,floor,-Math.atan2(dz,dx));}
 function poly(points,height,y,m,name,solid=false,floor=false,holes=[]){const sh=new T.Shape(points.slice(0,-1).map(p=>new T.Vector2(p.x,-p.z)));for(const h of holes){if(h.length<4)continue;const path=new T.Path(h.slice(0,-1).map(p=>new T.Vector2(p.x,-p.z)));sh.holes.push(path);}const g=new T.ExtrudeGeometry(sh,{depth:height,bevelEnabled:false});g.rotateX(-Math.PI/2);const o=mesh(g,m,name,solid,floor);o.position.y=y;const id=name.match(/OSM (?:relation )?(\d+)/);if(id)o.userData[name.includes('relation')?'osmRelationId':'osmWayId']=Number(id[1]);return o;}
 function label(text,x,y,z,w,h,angle=0,bg='#234c63',fg='#f8f5e8'){if(typeof document==='undefined')return;const cv=document.createElement('canvas');cv.width=1024;cv.height=192;const a=cv.getContext('2d');a.fillStyle=bg;a.fillRect(0,0,1024,192);a.fillStyle=fg;a.textAlign='center';a.textBaseline='middle';a.font='bold 82px "Microsoft JhengHei",sans-serif';a.fillText(text,512,96,990);const tx=new T.CanvasTexture(cv);tx.colorSpace=T.SRGBColorSpace;const o=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tx}),'標示：'+text);o.position.set(x,y,z);o.rotation.y=angle;}
 function tex(kind){if(!textures||typeof document==='undefined')return null;const cv=document.createElement('canvas');cv.width=cv.height=256;const a=cv.getContext('2d');let seed=71;const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  a.fillStyle=kind==='road'?'#5e6060':'#bcbfb7';a.fillRect(0,0,256,256);
  if(kind==='road')for(let i=0;i<16000;i++){const v=70+rand()*55;a.fillStyle=`rgb(${v},${v},${v})`;a.fillRect(rand()*256,rand()*256,1,1);}else{a.strokeStyle='#8d938f';a.lineWidth=1;for(let i=0;i<=256;i+=32){a.beginPath();a.moveTo(i,0);a.lineTo(i,256);a.stroke();a.beginPath();a.moveTo(0,i);a.lineTo(256,i);a.stroke();}}
  const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(kind==='road'?12:8,kind==='road'?4:8);t.colorSpace=T.SRGBColorSpace;return t;}
 const asphalt=material('#e1e3df',{map:tex('road')}),tile=material('#f0f0e8',{map:tex('tile')}),white=material('#edece0'),yellow=material('#e1bc37'),red=material('#b14b43');
 // 府中路中心線，+U 沿東南、+V 朝店面側。
 const theta=Math.atan2(40.31991956548203,64.18133847149792),c=Math.cos(theta),s=Math.sin(theta),roadZ=18.298;
 const roadAt=(u,v=0)=>({x:u*c-v*s,z:roadZ+u*s+v*c});
 // 出口3地表入口位置有 OSM 點位依據，踏階寬深與局部高程屬示意。
 const top={x:-.6759116123,z:-27.351198888},d={x:.733,z:.680};const norm=Math.hypot(d.x,d.z);d.x/=norm;d.z/=norm;const n={x:-d.z,z:d.x};
 const stairAt=(l,v=0)=>({x:top.x+d.x*l+n.x*v,z:top.z+d.z*l+n.z*v});
 const hole=[stairAt(-.14,-1.7),stairAt(5.65,-1.7),stairAt(5.65,1.7),stairAt(-.14,1.7)];hole.push(hole[0]);
 const base=[{x:bounds.minX-35,z:bounds.minZ-35},{x:bounds.maxX+35,z:bounds.minZ-35},{x:bounds.maxX+35,z:bounds.maxZ+35},{x:bounds.minX-35,z:bounds.maxZ+35}];base.push(base[0]);
 poly(base,.25,-.25,material('#b7b9ab'),'區域基底地面',false,true,[hole]);
 for(const r of map.roads){if(r.tags?.area==='yes'||Number(r.tags?.layer)<0||['steps','corridor'].includes(r.tags?.highway))continue;
  const vehicle=['unclassified','secondary','tertiary','primary','residential'].includes(r.tags?.highway);if(vehicle){const w=r.osmWayId===111447446?18:r.displayWidthMetres||14;for(const [a,b]of r.segments)segment(a,b,w,.035,0,asphalt,r.tags.name||'道路',false,true);}
 }
 const plaza=map.areas.find(a=>a.osmRelationId===16780476);if(plaza)poly(plaza.points,.18,0,tile,'府中廣場｜OSM relation 16780476',false,true,[...(plaza.holes||[]),hole]);
 for(const a of map.areas.filter(a=>a.tags?.landuse==='grass'))poly(a.points,.17,0,grass,'來源草地',false,true,a.holes||[]);
 for(const r of map.roads){if(Number(r.tags?.layer)<0||r.tags?.area==='yes'||!['footway','pedestrian'].includes(r.tags?.highway))continue;for(const [a,b]of r.segments){if(r.osmWayId===218099544)continue;segment(a,b,2.5,.18,0,tile,'地面步道',false,true);}}
 for(const v of [-10.2,10.2]){const a=roadAt(-87,v),b=roadAt(5,v);segment(a,b,2.1,.18,0,tile,'府中路側人行道',false,true);segment(roadAt(-87,v>0?9.2:-9.2),roadAt(5,v>0?9.2:-9.2),.12,.02,.18,red,'紅色路緣線');}
 for(const v of [-.14,.14])segment(roadAt(-86,v),roadAt(3,v),.10,.018,.05,yellow,'府中路雙黃線');
 for(let u=-85;u<1;u+=6)for(const v of [-4.5,4.5])segment(roadAt(u,v),roadAt(Math.min(u+2.8,2),v),.11,.018,.05,white,'車道白色虛線');
 // 廣場地面格線以局部幾何增強可讀性，與碰撞解耦。
 for(let z=-51;z<-10;z+=4)segment({x:-25,z},{x:15,z},.025,.008,.185,material('#949b92'),'廣場鋪面分格');
 // 依地圖原輪廓建立周邊校準量體，外觀與窗格估計。
 const facadeTrace=buildContext(T,{...map,streetViewCamera:{x:-25.075,z:10.074},buildings:map.buildings.filter(b=>b.tags?.building!=='transportation')},{scene,colliders,surfaces,box,segment,poly,material,label});
 // 照片南側街屋缺精確 OSM 建物輪廓：只保留推估外殼和店面。
 const shopNames=['街角商店','餐飲店','生活用品','天喜日式食館','服飾店','手作工坊'];
 for(let i=0;i<6;i++){const u=-64+i*7.1,p=roadAt(u,16.5),front=roadAt(u,11.48),height=[12,16,13,11,9.5,7.2][i],m=material(['#c4c1b4','#b6aaa2','#c8c6bc','#dadbd3','#dcdbce','#b8b8ad'][i]);box(p.x,0,p.z,7.0,height,10,m,'照片可見街屋外殼（平面推估）',true,false,-theta);
  box(front.x,.18,front.z,5.9,2.6,.13,material('#405e60',{roughness:.3}),'街屋櫥窗',false,false,-theta);label(shopNames[i],front.x+.09*s,3.3,front.z-.09*c,6.7,.75,Math.PI-theta,['#6c4a42','#294f54','#dad8cb','#f1f0df','#e4e3d8','#6a6250'][i],i===2||i===3||i===4?'#4d493c':'#eee9d8');
  for(let y=4.7;y<height-1;y+=3.1)for(const du of [-1.8,1.8]){const q=roadAt(u+du,11.4);box(q.x,y,q.z,1.4,1.65,.16,material('#557072'),'街屋二樓窗',false,false,-theta);}
 }
 // 地表可見入口示意；不虛構地下大廳與月台。
 for(let i=0;i<12;i++){const l=i*.36,p=stairAt(l),a=stairAt(l-.23),b=stairAt(l+.23);segment(a,b,3.2,.18,.18-i*.16-.18,concrete,`出口3示意踏階 ${i+1}`,false,true);}
 segment(stairAt(3.85),stairAt(5.55),3.2,.18,-1.76,concrete,'出口3局部樓梯底平台',false,true);
 for(const v of [-1.7,1.7]){segment(stairAt(-.10,v),stairAt(5.7,v),.22,2,-1.58,light,'站口側牆',true);segment(stairAt(-.1,v),stairAt(5.7,v),.06,.85,.4,steel,'站口扶手');for(let l=0;l<5.6;l+=.8){const p=stairAt(l,v);box(p.x,.4,p.z,.045,.85,.045,steel,'站口欄杆直柱');}}
 segment(stairAt(5.65,-1.7),stairAt(5.65,1.7),.25,2.1,-1.58,light,'未建模站內界線',true);const sp=stairAt(-.4,-2.2);box(sp.x,.18,sp.z,.11,3.1,.11,steel,'捷運出口標示柱',true);label('BL06 府中站 ③',sp.x,3.05,sp.z,3.4,.6,0,'#1c5287');
 landmarks.push({name:'府中站3號出口',x:top.x,z:top.z},{name:'府中廣場',x:-13,z:-37},{name:'板橋區公所',x:6,z:-69},{name:'永豐銀行',x:24,z:-21},{name:'府中路',x:-32,z:-1});
 // 地面照片可見的階梯狀花臺、低矮樹籬、長椅與白色活動花盆。
 for(const [x,z,w,depth]of [[-6,-12,25,3.2],[7,-19,14,3.0],[-13,-43,22,2.6]]){box(x,.18,z,w,.43,depth,light,'廣場低矮花臺',true);box(x,.61,z,w-.4,.24,depth-.4,leaf[0],'花臺矮灌木',true);}
 function tree(x,z,h=5.2,r=2.6){const trunk=mesh(new T.CylinderGeometry(.20,.34,h,8),bark,'廣場行道樹幹',true);trunk.position.set(x,.18+h/2,z);for(let i=0;i<7;i++){const a=i*2.399,o=mesh(new T.SphereGeometry(1,9,6),leaf[i%3],'樹冠');o.scale.set(r*.78,r*.52,r*.7);o.position.set(x+Math.sin(a)*r*.46,h+.45+(i%3)*.25,z+Math.cos(a)*r*.44);}}
 for(const [x,z,h,r]of [[-20,-20,5.5,3],[-8,-16,6.2,3.4],[10,-12,6.1,3.1],[10,-36,5.8,3.0],[-19,-55,5.5,3.1],[-38,-43,5.5,3.1],[-48,-35,5.8,3],[-39,-67,6,3.8],[9,-49,6,3.1],[-13,-61,5.5,3.1]])tree(x,z,h,r);
 for(let u=-68;u<5;u+=11){const p=roadAt(u,10.3);tree(p.x,p.z,5.8,1.65);}
 for(let u=-46;u<7;u+=2.8){const p=roadAt(u,-10.1);box(p.x,.18,p.z,1.25,.45,.6,white,'白色活動花盆',true,false,-theta);box(p.x,.63,p.z,1.0,.36,.4,leaf[2],'盆栽灌木');}
 for(const x of [-20,-12,0,9]){box(x,.18,-6,1.8,.45,.48,dark,'廣場長椅座面',true);box(x,.63,-6.23,1.8,.50,.07,dark,'廣場長椅椅背',true);}
 for(const [x,z]of [[-34,-11],[-12,1],[14,15],[-29,-50]]){box(x,.18,z,.16,6.9,.16,steel,'人行道街燈柱',true);box(x-.45,7.05,z,.95,.13,.20,light,'街燈燈頭');}
 // 路口標線：每道斑馬線為單一群組，各條白線不具碰撞。
 const crossing=new T.Group();crossing.name='府中路路口行人穿越道';scene.add(crossing);for(let i=0;i<11;i++){const p=roadAt(3,-7.2+i*1.35),o=box(p.x,.052,p.z,3.2,.018,.45,white,'行穿白帶',false,false,-theta);crossing.attach(o);}
 // 只有來源可見的公車量體，保持固定，不模擬未知交通流。
 const busP=roadAt(2,4.7);box(busP.x,.30,busP.z,9.8,2.7,2.45,material('#a84c35'),'街景公車示意',true,false,-theta);const windshield=roadAt(6.86,4.7);box(windshield.x,1.3,windshield.z,.10,1.3,2.2,material('#274148'),'公車前窗',false,false,-theta);
 const hemi=new T.HemisphereLight('#eff5ff','#797768',2.5);scene.add(hemi);const sun=new T.DirectionalLight('#fff6df',2.3);sun.position.set(-44,70,25);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-100,right:100,top:120,bottom:-90,far:240});sun.shadow.normalBias=.045;scene.add(sun);
 const sequence=(a,b,step=.08)=>{const length=Math.hypot(b.x-a.x,b.z-a.z),count=Math.ceil(length/step);return Array.from({length:count+1},(_,i)=>({x:a.x+(b.x-a.x)*i/count,z:a.z+(b.z-a.z)*i/count}));};
 const validationRoutes=[{name:'府中路中央車道',points:sequence(roadAt(-68,1.0),roadAt(-12,1.0)),expectedStartGround:.035,expectedEndGround:.035},{name:'觀測點至廣場',points:sequence({x:-25.075,z:10.074},{x:-25.075,z:-38}),expectedStartGround:.035,expectedEndGround:.18},{name:'出口3階梯',points:sequence(stairAt(-.4),stairAt(5.20)),expectedStartGround:.18,expectedEndGround:-1.58}];
 // 靜態裝飾依材質合併；碰撞體、可站立面與來源輪廓仍各自保留。
 scene.updateMatrixWorld(true);const protectedMeshes=new Set([...colliders,...surfaces]),groups=new Map();let beforeMerge=0;
 scene.traverse(o=>{if(!o.isMesh)return;beforeMerge++;if(protectedMeshes.has(o)||Array.isArray(o.material)||o.material.transparent)return;const key=o.material.uuid;if(!groups.has(key))groups.set(key,{material:o.material,meshes:[]});groups.get(key).meshes.push(o);});
 for(const {material:m,meshes:objects} of groups.values()){if(objects.length<2)continue;const parts=objects.map(o=>{const g=o.geometry.clone().applyMatrix4(o.matrixWorld);return g.index?g.toNonIndexed():g;});const count=parts.reduce((a,g)=>a+g.attributes.position.count,0),g=new T.BufferGeometry();for(const key of ['position','normal','uv']){const size=key==='uv'?2:3,array=new Float32Array(count*size);let offset=0;for(const p of parts){if(p.attributes[key])array.set(p.attributes[key].array,offset);offset+=p.attributes.position.count*size;}g.setAttribute(key,new T.BufferAttribute(array,size));}for(const o of objects)o.parent.remove(o);const o=mesh(g,m,'合併靜態外觀');o.userData.mergedComponentCount=objects.length;for(const p of parts)p.dispose();}
 scene.updateMatrixWorld(true);return {scene,colliders,surfaces,landmarks,spawn:{x:-25.075,y:0,z:10.074,yaw:0},validationRoutes,facadeTrace,stair:{top,direction:d,estimated:true},roadProjection:{theta,roadAt},beforeMerge};
}
