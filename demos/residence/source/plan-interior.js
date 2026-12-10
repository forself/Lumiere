import * as THREE from '../../../node_modules/three/build/three.module.js';
import {RoundedBoxGeometry} from '../../../node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {createInteriorTextures} from './textures.js';
import {PLAN,X,Z,D,roomRects,solidWalls,windows} from './plan-data.js';
import {furnishPlan} from './plan-furniture.js';
import {buildCoves} from './plan-coves.js';
import {buildDownlights} from './plan-downlights.js';
import {buildFaucets} from './plan-faucets.js';

// 平面全部以同一張 PDF 的標註尺度為依據，立面假設不改動平面關係。
export function buildInterior(){
  const group=new THREE.Group(),roof=new THREE.Group(),labels=new THREE.Group(),wallCaps=new THREE.Group();
  group.name='A-D-11 平面校正版';roof.name='3.30m完成天花';labels.name='平面房名';labels.visible=false;group.add(roof,labels);
  wallCaps.name='剖切牆頂';wallCaps.visible=false;group.add(wallCaps);wallCaps.userData.dynamic=true;
  const geometries=new Set(),materials=new Set(),extraTextures=new Set(),colliders=[],interactions=[],floors=[],ceilingWash=[];
  const textures=createInteriorTextures(THREE);
  const mat=p=>{const v=new THREE.MeshStandardMaterial(p);materials.add(v);return v;};
  const m={
    plaster:mat({color:'#eae6dd',roughness:.91}),ceiling:mat({color:'#f5f1e8',roughness:.98}),
    wood:mat({color:'#d7bc94',map:textures.wood,roughness:.67}),darkWood:mat({color:'#957759',map:textures.wood,roughness:.7}),
    floor:mat({color:'#e6d5b9',map:textures.wood,roughness:.77}),stone:mat({color:'#d5cbbb',map:textures.stone,roughness:.73}),
    lightStone:mat({color:'#efe6d7',map:textures.stone,roughness:.58}),fabric:mat({color:'#ede6d8',map:textures.fabric,roughness:1}),
    rug:mat({color:'#e2d9c8',map:textures.rug,roughness:1}),sage:mat({color:'#89917d',roughness:.95}),
    bronze:mat({color:'#80664c',metalness:.72,roughness:.4}),black:mat({color:'#262b29',roughness:.55}),
    stainless:mat({color:'#b9c1c0',metalness:.8,roughness:.3}),
    glass:mat({color:'#cbdcd7',transparent:true,opacity:.16,roughness:.12,depthWrite:false,side:THREE.DoubleSide}),
    curtain:mat({color:'#fff8e8',map:textures.fabric,transparent:true,opacity:.58,roughness:1,depthWrite:false,side:THREE.DoubleSide}),
    white:mat({color:'#f4f0e7',roughness:.35}),gap:mat({color:'#706958',roughness:1}),
    led:mat({color:'#ffedc8',emissive:'#ffe2ac',emissiveIntensity:0,roughness:.6}),
  };
  const roomAliases={'dining-appliances':'dining','entry-coats':'entry','study-left':'study','storage-lower':'storage','storage-link':'storage','master-entry':'master','master-bath-extension':'master-bath'};
  const canonicalRoom=id=>roomAliases[id]||id;
  const roomLightStates=new Map(roomRects.filter(room=>room.label).map(room=>[room.id,true]));
  const roomLedMaterials=new Map();let lightingMode='natural';
  const getRoomLight=id=>roomLightStates.get(canonicalRoom(id))??false;
  const getEffectiveRoomLight=id=>lightingMode!=='natural'&&getRoomLight(id);
  const roomLed=id=>{
    const roomId=canonicalRoom(id);
    if(!roomLightStates.has(roomId))throw new Error('未知照明空間：'+id);
    if(!roomLedMaterials.has(roomId)){
      const material=m.led.clone();material.name='分區照明・'+roomId;material.userData.roomId=roomId;
      material.emissiveIntensity=getEffectiveRoomLight(roomId)?1.6:0;materials.add(material);roomLedMaterials.set(roomId,material);
    }
    return roomLedMaterials.get(roomId);
  };
  m.roomLed=roomLed;
  const wallMaterial=m.plaster.clone();wallMaterial.transparent=true;wallMaterial.userData.batchTransparent=true;materials.add(wallMaterial);
  const lacquerMaterial=new THREE.MeshPhysicalMaterial({color:'#efeee7',roughness:.12,metalness:0,clearcoat:1,clearcoatRoughness:.08,transparent:true,opacity:1});
  lacquerMaterial.name='暖白烤漆玻璃牆';lacquerMaterial.userData.batchTransparent=true;materials.add(lacquerMaterial);
  const wallCapMaterial=m.stone.clone();wallCapMaterial.transparent=true;wallCapMaterial.userData.batchTransparent=true;materials.add(wallCapMaterial);
  const mesh=(geo,material,x,y,z,parent=group,name='')=>{geometries.add(geo);const o=new THREE.Mesh(geo,material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;o.name=name;parent.add(o);return o;};
  const box=(w,h,d,material,x,y,z,r=0,parent=group,name='')=>mesh(r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/2,h/2,d/2)):new THREE.BoxGeometry(w,h,d),material,x,y,z,parent,name);
  const rect=(a,h,material,y=h/2,parent=group,name='')=>box(D(a[2]-a[0]),h,D(a[3]-a[1]),material,X((a[0]+a[2])/2),y,Z((a[1]+a[3])/2),0,parent,name);
  const cyl=(r,h,material,x,y,z,parent=group)=>mesh(new THREE.CylinderGeometry(r,r,h,24),material,x,y,z,parent);
  const sphere=(rx,ry,rz,material,x,y,z,parent=group)=>{const o=mesh(new THREE.SphereGeometry(1,16,10),material,x,y,z,parent);o.scale.set(rx,ry,rz);return o;};
  const collideRect=(a,label='')=>{const c={minX:X(a[0]),maxX:X(a[2]),minZ:Z(a[1]),maxZ:Z(a[3]),label};colliders.push(c);return c;};
  const bodyRect=(a,h,material,y=h/2,name='')=>{const o=rect(a,h,material,y,group,name);collideRect(a,name);return o;};
  const wall=(label,a,h=PLAN.ceiling,base=0)=>{const material=['玻璃烤漆隔牆','儲藏室東下牆','儲藏室冰箱背側回牆・原圖補齊'].includes(label)?lacquerMaterial:wallMaterial;const panel=rect(a,h,material,base+h/2,group,label);panel.userData.enclosure=true;if(base<1.7)collideRect(a,label);};
  const textPlane=(text,px,py)=>{
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#303c32';ctx.font='500 39px "Microsoft JhengHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,48);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;extraTextures.add(texture);
    const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false});materials.add(material);
    const o=mesh(new THREE.PlaneGeometry(2.5,.47),material,X(px),1.38,Z(py),labels,text);o.rotation.x=-Math.PI/2;o.renderOrder=8;
  };
  const base=rect([450,300,2474,1896.44],.1,m.floor,-.065,group,'連通地坪與門檻');base.userData.floor=true;floors.push(base);
  for(const room of roomRects){
    const f=rect(room.rect,.1,/bath|kitchen/.test(room.id)?m.lightStone:m.floor,-.05,group,room.label+'地坪');f.userData.floor=true;floors.push(f);
    rect(room.rect,.12,m.ceiling,3.36,roof,room.label+'天花');if(room.label)textPlane(room.label,...room.labelAt);
  }
  for(const [label,a] of solidWalls){wall(label,a);rect(a,.012,wallCapMaterial,1.341,wallCaps,label+'剖切封口');}
  const passageRects=[];
  for(const w of windows){
    const horizontal=w.axis==='x',a=horizontal?[w.a,w.line-9,w.b,w.line+9]:[w.line-9,w.a,w.line+9,w.b];
    // 高度為 0 的 wall 仍會建立平面碰撞；落地通行口必須整段省略窗下牆。
    if(!w.passage)wall(w.label+'窗下牆',a,w.sill);wall(w.label+'窗上牆',a,3.3-w.top,w.top);
    const span=D(w.b-w.a),cx=horizontal?X((w.a+w.b)/2):X(w.line),cz=horizontal?Z(w.line):Z((w.a+w.b)/2);
    for(const y of [w.sill,w.top])box(horizontal?span:.07,.03,horizontal?.07:span,m.bronze,cx,y,cz);
    if(w.passage){
      // 原外牆厚度內補平門檻地坪，讓書房側陽台與室內地坪真正連通。
      const threshold=horizontal?[w.a,w.line-12,w.b,w.line+12]:[w.line-12,w.a,w.line+12,w.b];
      const floor=rect(threshold,.1,m.floor,-.065,group,w.label+'・門檻地坪');floor.userData.floor=true;floors.push(floor);passageRects.push(threshold);
      balconySlider(w);
    }
    else{
      const divisions=w.divisions??(w.id==='living-window'?3:2);
      for(let i=0;i<=divisions;i++){const t=i/divisions-.5;box(horizontal?.025:.07,w.top-w.sill,horizontal?.07:.025,m.bronze,cx+(horizontal?span*t:0),(w.sill+w.top)/2,cz+(horizontal?0:span*t));}
      const g=box(horizontal?span:.012,w.top-w.sill,horizontal?.012:span,m.glass,cx,(w.sill+w.top)/2,cz);g.castShadow=false;g.userData.enclosure=true;
    }
    if(horizontal&&w.id!=='kitchen-window')for(const px of [w.a-12,w.b-32]){
      const geo=new THREE.PlaneGeometry(D(44),2.83,32,8),p=geo.attributes.position;
      for(let i=0;i<p.count;i++)p.setZ(i,Math.sin(p.getX(i)*90)*.027);geo.computeVertexNormals();
      const c=mesh(geo,m.curtain,X(px+22),1.46,Z(w.line-28));c.castShadow=false;
    }
  }
  const balconyRects=[[450,1896.44,1060,2065],[1242,1896.44,1674,2065],[1944,1879,2313,2065],[2497,930.65,2616.88,1354.13],[1463,226,1932,428]];
  const balconyRail=(edge,horizontal,label='陽台欄杆')=>{
    rect(edge,.07,m.bronze,1.1,group,label);collideRect(edge,label==='陽台欄杆'?'陽台外緣':label+'外緣');
    const length=horizontal?D(edge[2]-edge[0]):D(edge[3]-edge[1]);
    for(let t=.1;t<length;t+=.13)box(.018,1.05,.018,m.bronze,horizontal?X(edge[0])+t:X((edge[0]+edge[2])/2),.55,horizontal?Z((edge[1]+edge[3])/2):Z(edge[1])+t,0,group,label+'立柱');
  };
  for(const [index,a] of balconyRects.entries()){
    const f=rect(a,.12,m.stone,-.04,group,'陽台地坪');f.userData.floor=true;floors.push(f);
    const horizontal=a[2]-a[0]>a[3]-a[1],edge=horizontal?[a[0],a[3]-7,a[2],a[3]]:[a[2]-7,a[1],a[2],a[3]];
    if(index===4)continue;
    balconyRail(edge,horizontal);
    if(index===3){
      // 原圖陽台端部收邊；欄杆型式與 1.1m 高度仍為暫定，不把雨遮加為地坪。
      balconyRail([2495.01,915.41,2616.88,930.65],true,'書房上端陽台欄杆');
      balconyRail([2495.01,1354.13,2616.88,1372],true,'書房下端陽台欄杆');
    }
  }
  function register({id,label,pivot,kind,axis='y',closed=0,opened,defaultOpen=false,collision=true,roomId}){
    pivot.userData.dynamic=true;
    const item={id,label,pivot,kind,axis,roomId,closed,opened,open:defaultOpen,progress:defaultOpen?1:0,target:defaultOpen?1:0,defaultOpen,collider:{minX:0,maxX:0,minZ:0,maxZ:0,active:collision}};
    pivot.traverse(o=>{if(o.isMesh)o.userData.interactionId=id;});interactions.push(item);if(collision)colliders.push(item.collider);return item;
  }
  function swingDoor(id,label,px,py,pixels,along='p',direction=1,angle=Math.PI/2,defaultOpen=false,material=m.wood,height=2.4,base=0){
    const w=D(pixels),pivot=new THREE.Group(),horizontal=along==='x';pivot.position.set(X(px),base,Z(py));group.add(pivot);
    const leaf=box(horizontal?w:.045,height,horizontal?.045:w,material,horizontal?direction*w/2:0,height/2,horizontal?0:direction*w/2,.006,pivot,label);leaf.userData.enclosure=true;
    if(material===m.glass){
      for(const edge of [0,direction*w])box(.035,height,.035,m.bronze,horizontal?edge:0,height/2,horizontal?0:edge,0,pivot,label+'金屬直框');
      for(const y of [.02,height-.02])box(horizontal?w:.04,.035,horizontal?.04:w,m.bronze,horizontal?direction*w/2:0,y,horizontal?0:direction*w/2,0,pivot,label+'金屬橫框');
    }
    box(horizontal?.16:.045,.025,horizontal?.045:.16,m.bronze,horizontal?direction*(w-.12):.04,1.05,horizontal?.04:direction*(w-.12),.006,pivot);
    return register({id,label,pivot,kind:'swing',opened:angle,defaultOpen});
  }
  function slider(id,label,a,axis='x',travel=1,defaultOpen=false,height=2.7){
    const pivot=new THREE.Group();pivot.position.set(X((a[0]+a[2])/2),0,Z((a[1]+a[3])/2));group.add(pivot);
    const w=D(a[2]-a[0]),d=D(a[3]-a[1]);const leaf=box(w,height,d,m.glass,0,height/2,0,0,pivot,label);leaf.userData.enclosure=true;
    for(const y of [height,.025])box(w,.035,d+.015,m.bronze,0,y,0,0,pivot);
    if(w>d){for(const x of [-w/2,w/2])box(.025,height,d+.01,m.bronze,x,height/2,0,0,pivot);box(.025,.3,.05,m.bronze,w/2-.07,1.15,.04,0,pivot);}
    else{for(const z of [-d/2,d/2])box(w+.01,height,.025,m.bronze,0,height/2,z,0,pivot);box(.05,.3,.025,m.bronze,.04,1.15,d/2-.07,0,pivot);}
    return register({id,label,pivot,kind:'slide',axis,closed:pivot.position[axis],opened:pivot.position[axis]+travel,defaultOpen});
  }
  function balconySlider(w){
    const horizontal=w.axis==='x',middle=(w.a+w.b)/2,span=D(w.b-w.a),half=span/2;
    const movingA=w.reverse?middle:w.a,movingB=w.reverse?w.b:middle,fixedA=w.reverse?w.a:middle,fixedB=w.reverse?middle:w.b;
    const moving=horizontal?[movingA,w.line-3,movingB,w.line-1]:[w.line-3,movingA,w.line-1,movingB];
    const fixed=horizontal?[fixedA,w.line+1,fixedB,w.line+3]:[w.line+1,fixedA,w.line+3,fixedB];
    slider(w.id.replace('-window','-balcony-slider'),w.label+'・活動扇',moving,horizontal?'x':'z',w.reverse?-half:half,false,w.top);
    // 固定半扇仍是實際阻擋；活動半扇開啟後疊到固定半扇，留下可通行的半洞。
    const glass=bodyRect(fixed,w.top,m.glass,w.top/2,w.label+'・固定扇');glass.castShadow=false;glass.userData.enclosure=true;
    const cx=horizontal?X((fixedA+fixedB)/2):X(w.line+2),cz=horizontal?Z(w.line+2):Z((fixedA+fixedB)/2);
    for(const y of [.025,w.top])box(horizontal?half:.04,.035,horizontal?.04:half,m.bronze,cx,y,cz);
    for(const value of [fixedA,fixedB])box(.025,w.top,.025,m.bronze,horizontal?X(value):cx,w.top/2,horizontal?cz:Z(value));
    for(const value of [w.a,w.b])box(horizontal?.025:.07,w.top,horizontal?.07:.025,m.bronze,horizontal?X(value):X(w.line),w.top/2,horizontal?Z(w.line):Z(value));
  }
  swingDoor('entry-a','玄關雙開門・上扇',442,374.32,87.5,'p',1,Math.PI/2,true);
  swingDoor('entry-b','玄關雙開門・下扇',442,579.06,117.24,'p',-1,-Math.PI/2,true);
  wall('玄關門楣',[427,367.01,450,586.38],.9,2.4);
  swingDoor('storage-door','儲藏室門',703,383,108,'p',1,Math.PI/2,false);wall('儲藏室門楣',[694,383,710,491],.9,2.4);
  swingDoor('rear-door','後陽台門',1453,314,112,'p',1,Math.PI/2,false,m.glass);
  swingDoor('bath-a-door','南側客浴門',1834.38,665.58,111.2,'p',-1,Math.PI/2,false);
  swingDoor('bath-b-door','北側客浴門',1586.34,956.39,130.74,'x',1,Math.PI/2,false);
  swingDoor('child-door','小孩房門',1842,956.47,144.98,'x',1,Math.PI/2,true);
  swingDoor('master-door','主臥門',1942.8,1254.51,152.29,'x',1,-Math.PI/2,true);
  // 主浴門按原圖左鉸鏈與淨扇片配置，原粗開口 1715..1835 不移位。
  // 暫定 87° 門止為內側把手保留 WC 側牆淨空，不移動原圖門洞。
  swingDoor('master-bath-door','主浴門',1721.92,1538,106.63,'x',1,-Math.PI*87/180,false);
  wall('主浴門左框・原圖補齊',[1715,1530,1721.92,1546],2.4);
  wall('主浴門右框・原圖補齊',[1828.55,1530,1835,1546],2.4);
  swingDoor('child-exterior-a','小孩房外開窗・非通行口',2485,480,69,'p',1,Math.PI/2,false,m.glass,1.7,.8);
  // 原圖下扇與主臥側窗鉸鏈在圖面下端，仍往圖右室外開啟。
  swingDoor('child-exterior-b','小孩房外開窗・非通行口',2485,797,75,'p',-1,-Math.PI/2,false,m.glass,1.7,.8);
  swingDoor('master-exterior','主臥外開窗・非通行口',2485,1858,69,'p',-1,-Math.PI/2,false,m.glass,1.7,.8);
  // 客浴對外粗窗框由 PDF 向量定位；0.8..2.5m 立面沿用外開窗暫定高度。
  swingDoor('bath-a-window','客浴對後陽台外開窗・非通行口',1589.39,439.37,82.26,'x',1,Math.PI/2,false,m.glass,1.7,.8);
  wall('客浴外窗下牆・窗高暫定',[1584.82,428,1676.22,451],.8);
  wall('客浴外窗上牆',[1584.82,428,1676.22,451],.8,2.5);
  wall('客浴外窗左框',[1584.82,428,1589.39,451],1.7,.8);
  wall('客浴外窗右框',[1671.65,428,1676.22,451],1.7,.8);
  for(const [a,b] of [[480,549],[722,797],[1789,1858]]){wall('外開窗下牆・立面暫定',[2474,a,2497,b],.8);wall('外開窗上牆',[2474,a,2497,b],.8,2.5);}
  swingDoor('master-bath-window','主浴外開窗・非通行口',1936,2036,81,'p',-1,-Math.PI/2,false,m.glass,1.65,.85);
  wall('主浴窗下牆・窗高暫定',[1927,1955,1944,2036],.85);wall('主浴窗上牆',[1927,1955,1944,2036],.8,2.5);
  for(const [name,a] of [['兒童房門楣',[1841,946,1987,967]],['客浴門楣',[1825,554.38,1841,665.58]],['客浴北門楣',[1586.34,946,1717.08,967]],['主臥門楣',[1942.8,1254,2095.09,1270]],['主浴門楣',[1715,1530,1835,1546]],['後陽台門楣',[1445,314,1463,426]]])wall(name,a,.9,2.4);
  // Source opening stays p617.60..967.05; 30mm overlap is a provisional closure detail.
  slider('kitchen-slider','廚房拉門・1000mm通行帶',[1213.88,617.60,1220.735,774.51],'z',D(152.34),false);
  slider('kitchen-slider-secondary','廚房拉門・第二片',[1222.5,765.37,1229,967.05],'z',-D(152.34),false);
  wall('廚房拉門上方',[1213.88,617.60,1229,967.05],.6,2.7);
  // Two parallel tracks avoid intersecting panels when stacked.
  slider('game-slider-a','遊戲室橫向拉門・1200mm左扇',[1198.19,1127.92,1381,1129.44],'x',D(182.81),false);
  slider('game-slider-b','遊戲室橫向拉門・1200mm右扇',[1381,1132.49,1563.79,1134.01],'x',-D(182.79),false);
  slider('game-side-slider','遊戲室側向拉門',[1146.4,1134.01,1152.49,1300.05],'z',D(166.04),false);
  wall('遊戲室橫拉門上方',[1198.19,1127.92,1564,1134.01],.6,2.7);wall('遊戲室側拉門上方',[1146.4,1134.01,1152.49,1300.05],.6,2.7);
  for(const ids of [['game-slider-a','game-slider-b'],['kitchen-slider','kitchen-slider-secondary']]){
    for(const id of ids)interactions.find(item=>item.id===id).pairedSlider=ids.find(other=>other!==id);
  }
  // 有空腔、層板與獨立門片的櫃體；門片不能在合批時焊死。
  function cabinet(a,h,label,id,front='north',doors=2,paired=false,{openTop=false}={}){
    const horizontal=front==='north'||front==='south',w=D(a[2]-a[0]),d=D(a[3]-a[1]),cx=X((a[0]+a[2])/2),cz=Z((a[1]+a[3])/2),t=.023;
    for(const y of [t/2,...(openTop?[]:[h-t/2]),h*.48])box(w,t,d,m.wood,cx,y,cz,0,group,label+'層板');
    if(horizontal){for(const x of [cx-w/2+t/2,cx+w/2-t/2])box(t,h,d,m.wood,x,h/2,cz);box(w,h,t,m.darkWood,cx,h/2,cz+(front==='north'?-d/2:d/2));}
    else{for(const z of [cz-d/2+t/2,cz+d/2-t/2])box(w,h,t,m.wood,cx,h/2,z);box(t,h,d,m.darkWood,cx+(front==='east'?-w/2:w/2),h/2,cz);}
    collideRect(a,label);const span=horizontal?w:d;
    const face=horizontal?(front==='north'?cz+d/2+.015:cz-d/2-.015):(front==='east'?cx+w/2+.015:cx-w/2-.015);
    for(let i=0;i<doors;i++){
      const sw=span/doors-.012,pivot=new THREE.Group();group.add(pivot);
      const pair=paired&&horizontal&&doors===2,right=pair&&i===1,direction=right?-1:1;
      const doorLabel=pair?label+'・'+(right?'右門':'左門'):label+'・第'+(i+1)+'扇';
      if(horizontal)pivot.position.set(right?cx+w/2-.006:cx-w/2+i*span/doors+.006,0,face);else pivot.position.set(face,0,cz-d/2+i*span/doors+.006);
      box(horizontal?sw:.035,h-.035,horizontal?.035:sw,m.wood,horizontal?direction*sw/2:0,h/2,horizontal?0:sw/2,.006,pivot,pair?doorLabel+'・門片':label+'門片');
      box(horizontal?.015:.04,.18,horizontal?.04:.015,m.bronze,horizontal?direction*(sw-.06):(front==='east'?.035:-.035),h*.58,horizontal?(front==='north'?.035:-.035):sw-.06,.004,pivot,pair?doorLabel+'・把手':'');
      const opened=pair?(front==='north'?-1:1)*direction*Math.PI/2:(front==='south'||front==='east'?1:-1)*Math.PI*.48;
      register({id:id+'-'+(i+1),label:doorLabel,pivot,kind:'swing',opened,collision:h>.55});
    }
  }
  function hingedAppliance({id,label,pivot,axis='y',opened}){
    group.add(pivot);return register({id,label,pivot,kind:'swing',axis,opened});
  }
  furnishPlan({THREE,group,roof,m,mat,mesh,box,rect,cyl,sphere,bodyRect,collideRect,cabinet,hingedAppliance,registerInteractive:register,X,Z,D});
  const faucets=buildFaucets({group,m,box,cyl,sphere,X,Z,D,registerInteractive:register});
  // Existing hood task lamps belong to the kitchen rather than a shared global LED material.
  group.traverse(object=>{if(object.isMesh&&object.material===m.led){object.material=roomLed('kitchen');object.userData.roomId='kitchen';}});
  // Locations are provisional electrical coordination, verified against actual solid wall faces.
  // Bathroom switches remain outside; two adjacent master/dressing keys share the entry wall.
  const switchSites=[
    ['entry',451,595,'east'],['dining',451,620,'east'],['living',1128,1310,'west'],
    ['storage',693,371,'west'],['kitchen',1233.2,600,'east'],['game',1563,1160,'west'],
    ['hall',1780,968,'north'],['child',2010,968,'north'],['guest-bath-a',1842,680,'east'],
    ['guest-bath-b',1730,968,'north'],['master',1955,1383,'east'],['dressing',1955,1357,'east'],
    ['master-bath',1700,1529,'south'],['study',2112,1170,'east'],
  ];
  const facing={north:[0,1,0],south:[0,-1,Math.PI],east:[1,0,Math.PI/2],west:[-1,0,-Math.PI/2]};
  for(const [roomId,px,py,face] of switchSites){
    const [nx,np,angle]=facing[face],backX=px-nx*.012/D(1),backP=py-np*.012/D(1);
    const backing=solidWalls.find(([,a])=>backX>=a[0]&&backX<=a[2]&&backP>=a[1]&&backP<=a[3]);
    if(!backing)throw new Error('照明開關缺少實牆背板：'+roomId);
    const room=roomRects.find(item=>item.id===roomId),label=(roomId==='guest-bath-a'?'南側客浴':roomId==='guest-bath-b'?'北側客浴':room.label)+'照明開關';
    const pivot=new THREE.Group();pivot.position.set(X(px),1.15,Z(py));pivot.rotation.y=angle;group.add(pivot);
    pivot.userData.switchWall=backing[0];pivot.userData.roomId=roomId;
    box(.086,.086,.012,m.white,0,0,0,.004,pivot,label+'面板');
    box(.073,.073,.004,m.stainless,0,0,.008,.003,pivot,label+'金屬飾框');
    const rocker=box(.056,.052,.01,m.white,0,.006,.014,.003,pivot,label+'翹板');
    const indicator=mat({color:'#728266',emissive:'#c9e5ae',emissiveIntensity:.6,roughness:.45});
    box(.026,.003,.003,indicator,0,-.029,.017,.001,pivot,label+'定位微光');
    const item=register({id:'light-switch-'+roomId,label,pivot,kind:'light-switch',roomId,opened:0,collision:false});
    item.rocker=rocker;item.indicator=indicator;
    pivot.traverse(object=>{if(object.isMesh)object.userData.roomId=roomId;});
  }
  for(const room of roomRects.filter(r=>['living','dining','game','master','child'].includes(r.id))){
    const [a,b,c,d]=room.rect,cx=X((a+c)/2),cz=Z((b+d)/2);
    for(const offset of [0,.035,.07])box(Math.min(2.1,D(c-a)-.5),.008,.014,m.gap,cx,3.294,cz+offset,0,roof,'吊隱式線型風口');
  }
  const lightRuns=buildCoves({group,roof,m,box,rect,roomLed,X,Z,D});
  const downlights=buildDownlights({roof,m,box,cyl,roomLed,X,Z,D});
  // 即時展示用的柔和洗頂近似。它不是離線GI烘焙；燈槽位置仍由實際牆線決定。
  for(const room of roomRects.filter(r=>r.label&&!r.id.includes('bath'))){
    const runs=lightRuns.filter(run=>run.rooms.includes(room.id));if(!runs.length)continue;
    const [a,b,c,d]=room.rect,canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
    const context=canvas.getContext('2d');context.fillStyle='#000';context.fillRect(0,0,512,512);
    context.strokeStyle='#fff';context.shadowColor='#fff';context.shadowBlur=25;context.lineWidth=5;
    for(const run of runs){const q=run.sourceRect;context.beginPath();
      if(q[2]-q[0]>q[3]-q[1]){context.moveTo((q[0]-a)/(c-a)*512,((q[1]+q[3])/2-b)/(d-b)*512);context.lineTo((q[2]-a)/(c-a)*512,((q[1]+q[3])/2-b)/(d-b)*512);}
      else{context.moveTo(((q[0]+q[2])/2-a)/(c-a)*512,(q[1]-b)/(d-b)*512);context.lineTo(((q[0]+q[2])/2-a)/(c-a)*512,(q[3]-b)/(d-b)*512);}context.stroke();}
    const texture=new THREE.CanvasTexture(canvas);extraTextures.add(texture);
    const material=m.ceiling.clone();material.side=THREE.DoubleSide;material.emissive.set('#ffe3ae');material.emissiveMap=texture;material.emissiveIntensity=0;material.userData.roomId=room.id;materials.add(material);ceilingWash.push({material,roomId:room.id});
    const plane=mesh(new THREE.PlaneGeometry(D(c-a),D(d-b)),material,X((a+c)/2),3.299,Z((b+d)/2),roof,room.label+'間接洗頂');plane.rotation.x=-Math.PI/2;plane.castShadow=false;
  }
  const tmpBox=new THREE.Box3();
  function update(dt=1){
    faucets.update(dt);
    for(const item of interactions){
      if(item.kind==='light-switch')continue;
      if(item.progress===item.target&&item.lastProgress===item.progress)continue;
      item.progress=THREE.MathUtils.lerp(item.progress,item.target,Math.min(1,dt*7));if(Math.abs(item.progress-item.target)<.001)item.progress=item.target;
      const value=THREE.MathUtils.lerp(item.closed,item.opened,item.progress);
      if(item.kind==='slide')item.pivot.position[item.axis]=value;else item.pivot.rotation[item.axis]=value;
      item.pivot.updateMatrixWorld(true);tmpBox.setFromObject(item.pivot);Object.assign(item.collider,{minX:tmpBox.min.x,maxX:tmpBox.max.x,minZ:tmpBox.min.z,maxZ:tmpBox.max.z});
      item.lastProgress=item.progress;
    }
  }
  update();
  const setObjectOpen=(id,open)=>{const item=interactions.find(o=>o.id===id);if(!item)return false;if(item.kind==='light-switch')return setRoomLight(item.roomId,open);item.open=Boolean(open);item.target=item.open?1:0;
    // Stack at the last-operated side, avoiding a swap that closes the opening again.
    if(item.open&&item.pairedSlider){const peer=interactions.find(o=>o.id===item.pairedSlider);peer.open=false;peer.target=0;}return true;};
  const resetObjects=()=>{for(const item of interactions)if(item.kind!=='light-switch')setObjectOpen(item.id,item.defaultOpen);setAllRoomLights(true);};
  const setPalette=value=>{const warm=value!=='stone';m.floor.map=warm?textures.wood:textures.stone;m.floor.color.set(warm?'#e6d5b9':'#d7d2c7');m.wood.color.set(warm?'#d7bc94':'#bbb3a1');m.plaster.color.set(warm?'#eae6dd':'#e5e3dc');wallMaterial.color.copy(m.plaster.color);m.floor.needsUpdate=true;};
  const setWallsTransparent=value=>{for(const material of [wallMaterial,lacquerMaterial,wallCapMaterial]){material.opacity=value ? .2 : 1;material.depthWrite=!value;}group.traverse(o=>{if(o.isMesh&&(o.material===wallMaterial||o.material===lacquerMaterial))o.castShadow=!value;});};
  function applyRoomLighting(){
    for(const [roomId,material] of roomLedMaterials)material.emissiveIntensity=getEffectiveRoomLight(roomId)?1.6:0;
    for(const {material,roomId} of ceilingWash)material.emissiveIntensity=getEffectiveRoomLight(roomId)?1.35:0;
    for(const item of interactions.filter(item=>item.kind==='light-switch')){
      item.open=getEffectiveRoomLight(item.roomId);item.indicator.emissiveIntensity=item.open ? .06 : .6;
      item.rocker.rotation.x=item.open?-.09:.09;
    }
  }
  function setRoomLight(id,value){const roomId=canonicalRoom(id);if(!roomLightStates.has(roomId))return false;roomLightStates.set(roomId,Boolean(value));applyRoomLighting();return true;}
  function setAllRoomLights(value){for(const roomId of roomLightStates.keys())roomLightStates.set(roomId,Boolean(value));applyRoomLighting();return true;}
  const setLighting=mode=>{if(!['natural','interior','mixed'].includes(mode))return false;lightingMode=mode;applyRoomLighting();return true;};
  applyRoomLighting();
  let disposed=false;const dispose=()=>{if(disposed)return;disposed=true;faucets.dispose();geometries.forEach(g=>g.dispose());materials.forEach(v=>v.dispose());extraTextures.forEach(t=>t.dispose());textures.dispose();group.clear();};
  return {group,roof,labels,wallCaps,floors,colliders,interactions,lightRuns,downlights,update,setObjectOpen,resetObjects,setPalette,setLighting,getRoomLight,getEffectiveRoomLight,setRoomLight,setAllRoomLights,setWallsTransparent,dispose,materialSets:{warm:{},stone:{}},
    walkRects:[[450,300,2474,1896.44],[1690,1896.44,1927,2058],...balconyRects,...passageRects].map(a=>({minX:X(a[0]),maxX:X(a[2]),minZ:Z(a[1]),maxZ:Z(a[3])})),
    bounds:{minX:X(427),maxX:X(2497),minZ:Z(211),maxZ:Z(2080)}};
}
