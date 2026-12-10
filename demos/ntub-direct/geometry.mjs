// 直接以來源輪廓與街景觀察重新建模；不依賴 Lumière 建物格式。
export function buildScene(T,map,{textures=true}={}) {
 const scene=new T.Scene();scene.background=new T.Color('#c7d8e2');scene.fog=new T.Fog('#c7d8e2',70,165);
 const colliders=[],surfaces=[],landmarks=[];let n=0;
 const theta=Math.atan(.29143),c=Math.cos(theta),s=Math.sin(theta);
 const at=(u,v)=>({x:u*c-v*s,z:u*s+v*c});
 const uv=(x,z)=>({u:x*c+z*s,v:-x*s+z*c});
 const material=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.86,...extra});
 const texture=(kind)=>{
  if(!textures||typeof document==='undefined')return null;
  const cv=document.createElement('canvas');cv.width=cv.height=256;const a=cv.getContext('2d');let seed=731;
  const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  if(kind==='brick') {a.fillStyle='#a99c83';a.fillRect(0,0,256,256);for(let y=0;y<256;y+=12)for(let x=-26;x<256;x+=42){a.fillStyle=`hsl(37 18% ${57+rand()*12}%)`;a.fillRect(x+((y/12)%2)*21+1,y+1,40,10);}}
  else {a.fillStyle='#5a5c5d';a.fillRect(0,0,256,256);for(let i=0;i<16000;i++){const v=50+rand()*65;a.fillStyle=`rgb(${v},${v},${v})`;a.fillRect(rand()*256,rand()*256,1,1);}}
  const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.repeat.set(kind==='brick'?3:12,kind==='brick'?2:12);return t;
 };
 const brick=material(textures?'#ffffff':'#b8aa8e',{map:texture('brick')}),white=material('#deded3'),dark=material('#343b39'),glass=material('#42646a',{roughness:.25,metalness:.28}),metal=material('#909b98',{metalness:.55,roughness:.4});
 const pink=material('#a96f62'),road=material('#aaaeb1',{map:texture('asphalt')}),pave=material('#a8aaa5'),leaf=[material('#32563b'),material('#426b3d'),material('#4d7045')],bark=material('#6b6252'),yellow=material('#efcb48'),line=material('#e5e3d8');
 function mesh(g,m,name,solid=false,floor=false){const o=new T.Mesh(g,m);o.name=name||`部件 ${++n}`;o.castShadow=true;o.receiveShadow=true;scene.add(o);if(solid)colliders.push(o);if(floor)surfaces.push(o);return o;}
 function box(u,y,v,w,h,d,m,name,solid=false,floor=false){const p=at(u,v),o=mesh(new T.BoxGeometry(w,h,d),m,name,solid,floor);o.position.set(p.x,y+h/2,p.z);o.rotation.y=-theta;return o;}
 function segment(a,b,width,height,y,m,name,solid=false,floor=false){const dx=b.x-a.x,dz=b.z-a.z,o=mesh(new T.BoxGeometry(Math.hypot(dx,dz),height,width),m,name,solid,floor);o.position.set((a.x+b.x)/2,y+height/2,(a.z+b.z)/2);o.rotation.y=-Math.atan2(dz,dx);return o;}
 function poly(points,height,y,m,name,solid=false){const p=points.slice(0,-1),sh=new T.Shape(p.map(q=>new T.Vector2(q.x,-q.z))),g=new T.ExtrudeGeometry(sh,{depth:height,bevelEnabled:false});g.rotateX(-Math.PI/2);const o=mesh(g,m,name,solid);o.position.y=y;return o;}
 function clipU(points,maxU){const p=points.slice(0,-1),out=[];for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],ua=uv(a.x,a.z).u,ub=uv(b.x,b.z).u;if(ua<=maxU)out.push(a);if((ua<=maxU)!==(ub<=maxU)){const f=(maxU-ua)/(ub-ua);out.push({x:a.x+f*(b.x-a.x),z:a.z+f*(b.z-a.z)});}}return [...out,out[0]];}
 const ground=mesh(new T.BoxGeometry(170,.3,150),material('#c6c4b8'),'區域地坪',false,true);ground.position.set(0,-.15,0);
 const r=map.roads.find(q=>q.osmWayId===25715401);for(const [a,b] of r.segments)segment(a,b,17,.035,0,road,'濟南路一段');
 // 地坪沿實際 OSM 步道線，非沿世界座標軸。
 for(const id of [542687046,542792917])for(const [a,b] of map.roads.find(q=>q.osmWayId===id).segments)segment(a,b,3.1,.20,0,pave,'路側人行道',false,true);
 for(let u=-43;u<43;u+=5){const v=8.7;box(u,.043,v,2.8,.015,.12,yellow,'西向單斷黃線');}
 for(let u=6;u<44;u+=5){box(u,.044,8.45,5.05,.016,.10,yellow,'東向雙黃線');box(u,.044,8.84,5.05,.016,.10,yellow,'東向雙黃線');}
 for(const v of [.45,17.5])box(0,.055,v,84,.018,.11,line,'路側白線');
 // 入口前5階，每階14公分；地面支撐由實際踏面解算。
 box(-4.2,0,.55,8.1,.20,2.4,pave,'入口階梯前平台',false,true);
 for(let i=0;i<5;i++)box(-4.2,0,-.75-i*.36,8.1,.2+(i+1)*.14,.38,pave,`入口第 ${i+1} 階`,false,true);
 box(-4.2,0,-9.1,8.1,.9,13.55,pave,'門廊與校內通道',false,true);
 const main=map.buildings.find(q=>q.osmWayId===270792823),admin=map.buildings.find(q=>q.osmWayId===270792824);
 poly(clipU(main.points,-8.6),4.1,0,brick,'六藝樓一樓西翼',true);
 poly(main.points,10.7,4.1,brick,'六藝樓上層輪廓',true);
 poly(admin.points,15.1,0,brick,'行政大樓輪廓',true);
 const centre=map.buildings.find(q=>q.osmWayId===270792825);poly(centre.points,14,0,brick,'學生活動中心背景',true);
 // 入口的兩側柱與跨梁，保留可穿越的空間。
 box(-8.45,.9,-8.6,.5,3.3,9.4,brick,'入口西柱牆',true);box(.0,.9,-8.6,.48,3.3,9.4,brick,'入口東柱牆',true);
 box(-4.2,4.03,-4.25,8.6,.45,.7,white,'入口過梁');
 box(-4.2,4.48,-2.3,9.2,.36,4.8,white,'白色入口雨遮');
 for(let u=-8.4;u<.5;u+=.7)box(u,4.13,-2.3,.045,.32,4.65,metal,'雨遮底縱向接縫');
 const frontV=(building,i,j,u)=>{const a=uv(building.sourcePoints[i].x,building.sourcePoints[i].z),b=uv(building.sourcePoints[j].x,building.sourcePoints[j].z);return a.v+(b.v-a.v)*(u-a.u)/(b.u-a.u);};
 for(let j=0;j<3;j++) {
  const y=4.9+j*3.0;
  for(let u=-32;u<-.5;u+=3.6){const v=frontV(main,1,2,u)+.16;box(u,y,v,2.4,1.65,.12,glass,'六藝樓窗');for(let k=-1;k<=1;k++)box(u+k*.78,y,v+.1,.055,1.7,.15,white,'窗直框');box(u,y+1.68,v+.12,2.65,.1,.25,white,'窗楣');}
  box(-15.8,y-.45,-3.87,32,.55,.22,white,'六藝樓水平陽台帶');
  for(let u=4;u<34;u+=3.8){const v=frontV(admin,1,2,u)+.16;box(u,y,v,2.7,1.65,.13,glass,'行政樓窗');box(u,y,v+.1,.07,1.68,.17,white,'行政樓窗框');}
  box(18,y-.40,-2.93,31,.56,.23,white,'行政樓水平白帶');
 }
 for(let u=-30;u<0;u+=5.5)box(u,4.3,-3.65,.38,10.3,.60,white,'立面白色垂直肋');
 // 照片入口上方可見百葉，而不是整面玻璃。
 for(let y=5.2;y<8.1;y+=.20)box(-4.1,y,-2.95,8.0,.07,.18,white,'門口上方水平百葉');
 for(let u=-33;u<3;u+=3) {box(u,14.8,-6.2,.07,2.1,.07,metal,'屋頂球場圍網柱');}
 for(let y=14.9;y<17;y+=.3)box(-15.8,y,-6.2,35,.018,.02,dark,'屋頂圍網');
 for(let u=-33;u<2;u+=.55)box(u,14.85,-6.2,.015,2.08,.018,dark,'屋頂圍網');
 box(1.55,.2,-.85,1.1,5.7,.95,material('#50504b',{roughness:.65}),'國立臺北商業大學碑柱',true);
 function sign(text,u,y,v,w,h,vertical=false){if(typeof document==='undefined')return;const cv=document.createElement('canvas');cv.width=vertical?128:768;cv.height=vertical?1024:192;const a=cv.getContext('2d');a.fillStyle='#e4dcc4';a.textAlign='center';a.textBaseline='middle';a.font=vertical?'66px serif':'bold 65px sans-serif';if(vertical)[...text].forEach((ch,i)=>a.fillText(ch,64,65+i*93));else a.fillText(text,384,96);const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;const p=at(u,v),o=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),'校名文字');o.position.set(p.x,y,p.z);o.rotation.y=-theta;}
 sign('國立臺北商業大學',1.55,3.35,-.355,.69,4.9,true);
 // 警衛亭採分段牆，正面中段為窗。
 box(6.0,.20,-1.3,6.8,1.0,3.6,brick,'警衛亭窗下牆',true);box(6.0,2.65,-1.3,6.8,.75,3.6,brick,'警衛亭窗上牆',true);box(6.0,3.4,-1.3,7.1,.22,3.95,white,'警衛亭平屋頂');
 box(6,1.25,.53,6.6,1.35,.06,glass,'警衛亭橫窗',true);for(let u=2.8;u<9.5;u+=1.1)box(u,1.2,.60,.065,1.45,.07,metal,'警衛亭窗框');
 box(6,1.2,-3.05,6.7,1.5,.2,brick,'警衛亭背牆',true);
 // 校界鐵欄，門口不封閉。
 for(const [lo,hi] of [[-37,-9.2],[10,38]]){box((lo+hi)/2,.18,-.1,hi-lo,.55,.4,brick,'校界磚基座',true);for(let u=lo;u<hi;u+=.24)box(u,.73,-.1,.035,1.6,.04,metal,'校界鐵欄',true);box((lo+hi)/2,2.12,-.1,hi-lo,.055,.055,metal,'欄杆上緣');}
 const opp=map.buildings.find(q=>q.osmWayId===1051081802);poly(opp.points,7.3,0,pink,'成功高中兩層紅磚校舍',true);
 for(let u=-35;u<25;u+=3.2)for(const y of [1.5,4.7]){box(u,y,29.9,1.35,1.95,.12,glass,'對街教室窗');for(let k=-1;k<=1;k++)box(u+k*.4,y,29.78,.04,1.95,.13,white,'對街窗格');}
 box(-8,3.9,29.7,58,.22,.3,white,'對街腰帶');box(-8,7.3,29.7,58,.30,.5,white,'對街簷口');
 box(-7,.0,23.1,66,.75,.45,pink,'對街圍牆磚座',true);for(let u=-39;u<26;u+=.24)box(u,.75,23.1,.04,1.5,.04,metal,'對街鐵欄',true);
 for(let u=-39;u<27;u+=4.5)box(u,.0,23.1,.45,2.5,.55,pink,'對街磚柱',true);
 // 樹木只以樹幹碰撞，不用整個樹冠阻擋行人。
 function tree(u,v,h,r,palm=false){const p=at(u,v);const trunk=mesh(new T.CylinderGeometry(palm?.16:.26,palm?.21:.40,h,8),bark,palm?'棕櫚樹幹':'路樹幹',true);trunk.position.set(p.x,h/2,p.z);
  if(palm){for(let j=0;j<9;j++){const a=j*Math.PI*2/9,o=mesh(new T.SphereGeometry(1,5,4),leaf[j%3],'棕櫚葉');o.scale.set(.36,.20,r);o.position.set(p.x+Math.sin(a)*r*.55,h+.10,p.z+Math.cos(a)*r*.55);o.rotation.set(.15,a,.35);}}
  else {for(let j=0;j<7;j++){const a=j*2.399,o=mesh(new T.SphereGeometry(1,9,7),leaf[j%3],'闊葉樹冠');o.scale.set(r*(.75+j*.012),r*.58,r*.7);o.position.set(p.x+Math.sin(a)*r*.45,h+.25+(j%3)*.35,p.z+Math.cos(a)*r*.40);}}
 }
 for(let i=0;i<7;i++)tree(-33+i*4,-.25,4.3+(i%3)*.5,2.1);tree(13,-.1,6.3,3.5);tree(25,-.1,6.0,3.4);tree(-17,-6,5.8,3.4);tree(24,-17,7,3.4);
 for(let u=-34;u<23;u+=8.5)tree(u,25.2,6.1,2.1,true);
 function scooter(u,v,color){const p=at(u,v);const g=new T.Group();g.name='停放速克達';g.position.set(p.x,.21,p.z);g.rotation.y=-theta+.65;scene.add(g);const b=(w,h,d,x,y,z,m)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);return o;};const body=material(color);b(.43,.34,1.45,0,.46,0,body);b(.42,.10,.79,0,.75,.15,dark);b(.34,.63,.19,0,.66,-.52,body);b(.58,.06,.1,0,1.00,-.50,metal);for(const z of [-.60,.60]){const o=new T.Mesh(new T.CylinderGeometry(.23,.23,.13,12),dark);o.rotation.z=Math.PI/2;o.position.set(0,.25,z);g.add(o);}g.updateMatrixWorld();g.traverse(o=>{if(o.isMesh)colliders.push(o);});}
 for(let i=0;i<15;i++)scooter(-34+i*1.45,2.1,['#343d43','#9e9c91','#394d72','#626363'][i%4]);for(let i=0;i<6;i++)scooter(16+i*1.5,2.3,['#5b5264','#7e3e3c','#426174'][i%3]);
 // 校園地坪與行道花圃。
 box(-4,.0,-24,12,.9,16.5,pave,'校內步道',false,true);box(-18,.0,-1.8,10,.65,1.4,white,'入口左側花臺',true);box(-18,.65,-1.8,9.6,.1,1.1,material('#415b37'),'花臺植栽');
 tree(-9,-28,5.4,3.5);tree(0,-30,5.8,3.6);tree(-16,-31,6,4);
 const hemi=new T.HemisphereLight('#e9f2ff','#746b5a',2.1);scene.add(hemi);const sun=new T.DirectionalLight('#fff4df',2.7);sun.position.set(-20,42,25);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;sun.shadow.normalBias=.04;scene.add(sun);
 landmarks.push({name:'北商大門',...at(-4.2,-2)},{name:'行政大樓',...at(17,-13)},{name:'六藝樓',...at(-21,-13)},{name:'成功高中',...at(-10,31)});
 scene.updateMatrixWorld(true);return {scene,colliders,surfaces,landmarks,spawn:{x:-4.4,y:0,z:14.4,yaw:0},projection:{theta,at,uv}};
}
