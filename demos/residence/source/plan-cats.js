// Multifunction cat furniture within the source-plan footprints.
// Heights, pet openings and fittings are concept assumptions, not selected products or
// verified animal ergonomics. The game-side strip is only about 355mm deep before lining.
export function buildCatFurniture(ctx) {
  const {THREE,group,m,mat,mesh,box,rect,cyl,sphere,collideRect,cabinet,registerInteractive,X,Z,D}=ctx;
  const features=[];
  const warmFabric=mat({color:'#ddd2bd',roughness:1,map:m.fabric.map});
  const sisal=mat({color:'#c7ae80',roughness:1,map:m.fabric.map});
  const inset=mat({color:'#aa9981',roughness:.85});
  const tag=(object,feature,label)=>{object.name=label;object.userData.catFeature=feature;features.push(object);return object;};
  const slab=(a,h,material,y,label,feature='structure')=>tag(rect(a,h,material,y,group,label),feature,label);
  // The 10mm closure strip ends at x1146.40; furniture starts just inside the game room.
  const right=1146.5,front=1199,bodyDepth=D(front-right),t=.018;

  // Living-side supplies storage is accessible from the west, never through the partition.
  cabinet([1069,1668,1129.65,1733],.96,'貓用品上段收納','cat-supplies-upper','west',1);
  cabinet([1069,1733,1129.65,1896],1.43,'貓用品分類收納','cat-supplies','west',3);
  slab([1069,1733,1129.65,1896],.025,m.lightStone,1.4425,'貓用品櫃置物檯','supplies-top');

  const shell=(p1,p2,base,height,label)=>{
    const width=D(p2-p1),cx=X((right+front)/2),cz=Z((p1+p2)/2);
    for(const y of [base+t/2,base+height-t/2])tag(box(bodyDepth,t,width,m.wood,cx,y,cz,0,group,label+'頂底板'),'enclosure',label+'頂底板');
    for(const p of [p1+t/(2*D(1)),p2-t/(2*D(1))])tag(box(bodyDepth,height,t,m.wood,cx,base+height/2,Z(p),0,group,label+'側板'),'enclosure',label+'側板');
    tag(box(t,height,width,m.darkWood,X(right)+t/2,base+height/2,cz,0,group,label+'背板'),'enclosure',label+'背板');
    collideRect([right,p1,front,p2],label);
  };
  const archPanel=(width,height,holeWidth,spring,threshold,material,parent,x,y,z,label)=>{
    const shape=new THREE.Shape();shape.moveTo(-width/2,0);shape.lineTo(width/2,0);shape.lineTo(width/2,height);shape.lineTo(-width/2,height);shape.closePath();
    const hole=new THREE.Path(),r=holeWidth/2;
    hole.moveTo(-r,threshold);hole.lineTo(-r,spring);hole.absarc(0,spring,r,Math.PI,0,true);hole.lineTo(r,threshold);hole.closePath();shape.holes.push(hole);
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:.018,bevelEnabled:false,steps:1,curveSegments:20});
    const panel=mesh(geometry,material,x,y,z,parent,label);panel.rotation.y=Math.PI/2;
    panel.userData.pawOpening={width:holeWidth,bottom:threshold,spring,top:spring+r};
    return tag(panel,'paw-opening-frame',label);
  };

  // Floor-accessible rest cubby, with a genuine arched opening and an upholstered pad.
  const restP1=1668,restP2=1733,restBase=.04,restHeight=.53,restWidth=D(restP2-restP1);
  shell(restP1,restP2,restBase,restHeight,'貓休憩洞屋');
  archPanel(restWidth,restHeight,.27,.24,.028,m.wood,group,X(front)-.018,restBase,Z((restP1+restP2)/2),'貓休憩洞屋拱形入口');
  tag(box(bodyDepth-.055,.045,restWidth-.055,warmFabric,X((right+front)/2)+.005,restBase+.049,Z((restP1+restP2)/2),.02,group),'rest-pad','貓休憩洞屋軟墊');
  tag(box(bodyDepth-.03,.025,restWidth-.025,warmFabric,X((right+front)/2),restBase+restHeight+.0125,Z((restP1+restP2)/2),.012,group),'perch','貓洞屋屋頂踏台');

  // Concealed litter compartment with a separate cleaning door; small pet access is in
  // that furniture door only. The architectural wall behind it has no pet/human portal.
  const litterP1=1812,litterP2=1890,litterBase=.02,litterHeight=.59,litterWidth=D(litterP2-litterP1);
  shell(litterP1,litterP2,litterBase,litterHeight,'隱藏式貓砂櫃');
  // Lift outside the cabinet front: no outward sweep into the adjacent massage chair,
  // and no intersection with the compartment roof while the panel passes upward.
  const door=new THREE.Group();door.position.set(X(front+2.5),litterBase,Z(litterP1)+.006);group.add(door);
  const leafWidth=litterWidth-.012;
  archPanel(leafWidth,litterHeight-.014,.235,.22,.025,m.wood,door,0,0,leafWidth/2,'貓砂櫃清潔門拱形入口');
  tag(box(.026,.065,.012,m.bronze,.036,litterHeight-.09,leafWidth-.045,.006,door),'cleaning-handle','貓砂清潔門拉手');
  registerInteractive({id:'cat-litter-door',label:'隱藏貓砂櫃・上滑清潔門',pivot:door,kind:'slide',axis:'y',closed:litterBase,opened:litterBase+.64,collision:true});
  door.userData.catFeature='cleaning-door';
  for(const p of [litterP1,litterP2])tag(box(.012,1.27,.012,m.bronze,X(front+3.5),.645,Z(p),.002,group),'cleaning-guide','貓砂清潔門垂直導軌');
  const trayA=[right+5,1819,front-6,1883],trayBase=.047,trayHeight=.065;
  slab(trayA,.012,m.white,trayBase,'隱藏貓砂盆底','litter-tray');
  for(const a of [[trayA[0],trayA[1],trayA[2],trayA[1]+3],[trayA[0],trayA[3]-3,trayA[2],trayA[3]],[trayA[0],trayA[1]+3,trayA[0]+3,trayA[3]-3],[trayA[2]-3,trayA[1]+3,trayA[2],trayA[3]-3]])slab(a,trayHeight,m.white,trayBase+trayHeight/2,'貓砂盆圍邊','litter-tray');
  slab([trayA[0]+3,trayA[1]+3,trayA[2]-3,trayA[3]-3],.012,m.stone,trayBase+.022,'櫃內貓砂填料','litter-fill');
  tag(box(bodyDepth-.025,.025,litterWidth-.025,warmFabric,X((right+front)/2),litterBase+litterHeight+.0125,Z((litterP1+litterP2)/2),.012,group),'perch','貓砂櫃屋頂踏台');

  // Climbing route uses the litter / cubby roofs plus two stepped ledges and a top perch.
  for(const [a,y,label] of [
    [[right,1780,front,1810],.86,'貓攀爬第一階'],
    [[right,1737,front,1774],1.14,'貓攀爬第二階'],
    [[right,1674,front,1727],1.49,'貓高處眺望平台'],
  ]){
    slab(a,.035,m.wood,y-.0175,label,'climbing-platform');
    tag(box(D(a[2]-a[0])-.024,.018,D(a[3]-a[1])-.024,warmFabric,X((a[0]+a[2])/2),y+.009,Z((a[1]+a[3])/2),.008,group),'perch-pad',label+'止滑墊');
    for(const p of [a[1]+6,a[3]-6])tag(box(bodyDepth*.7,.016,.018,m.bronze,X(right)+bodyDepth*.35,y-.065,Z(p),0,group),'support',label+'支架');
  }
  for(const [px,py,bottom,top] of [[1153,1738,.08,1.14],[1153,1679,.59,1.49]]){
    tag(cyl(.025,top-bottom,sisal,X(px),(bottom+top)/2,Z(py),group),'scratching-post','劍麻貓抓柱');
    for(let y=bottom+.008;y<top;y+=.018)tag(cyl(.028,.004,sisal,X(px),y,Z(py),group),'sisal-coil','貓抓柱繩紋');
  }

  // Two true concave ceramic bowls, retaining the two source-plan feeding positions.
  slab([right,1745,front,1810],.025,m.wood,.015,'雙貓碗托盤','feeding-tray');
  const profile=[[0,0],[.049,0],[.063,.007],[.078,.044],[.075,.052],[.067,.049],[.052,.019],[0,.019]].map(([r,y])=>new THREE.Vector2(r,y));
  for(const [p,label] of [[1761,'飼料'],[1795,'飲水']]){
    const bowl=mesh(new THREE.LatheGeometry(profile,36),m.white,X(1166),.029,Z(p),group,'貓碗・'+label);
    bowl.userData.sourceCentre=[1166,p];tag(bowl,'bowl','貓碗・'+label);
    if(label==='飲水')tag(cyl(.048,.002,m.glass,X(1166),.054,Z(p),group),'water','貓碗飲水面');
    else for(let i=0;i<9;i++){const angle=i*Math.PI*2/9,r=i%2?.025:.014;tag(sphere(.006,.004,.006,inset,X(1166)+Math.cos(angle)*r,.053,Z(p)+Math.sin(angle)*r,group),'food','貓碗飼料');}
  }
  return {features,cleaningDoor:door,footprints:{supplies:[1069,1733,1129.65,1896],rest:[right,restP1,front,restP2],litter:[right,litterP1,front,litterP2]}};
}
