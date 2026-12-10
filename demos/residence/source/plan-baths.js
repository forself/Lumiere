// 平面占地沿用原圖；盆內高度、五金型式及排水配置為展示假設，非施工規格。
export const BATH_FAUCETS=Object.freeze([
  {id:'faucet-tub-a',label:'南側客浴浴缸龍頭',mount:[1481,500],outlet:[1510,500],sink:[1494,485,1561,642]},
  {id:'faucet-tub-b',label:'北側客浴浴缸龍頭',mount:[1481,742],outlet:[1510,742],sink:[1494,726,1561,912]},
  {id:'faucet-tub-master',label:'主浴浴缸龍頭',mount:[1870,2051],outlet:[1870,2022],sink:[1723,1968,1902,2038]},
].map(config=>Object.freeze({...config,mount:Object.freeze(config.mount),outlet:Object.freeze(config.outlet),sink:Object.freeze(config.sink),base:.56,stem:.79,top:.84,bottom:.184,radius:.017})));

export function buildPlanBaths(ctx){
  const {THREE,group,m,mat,mesh,box,rect,cyl,sphere,collideRect,X,Z,D}=ctx;
  const porcelain=mat({color:'#ffffff',roughness:.23,vertexColors:true});porcelain.name='浴缸・實體白瓷內外盆';
  const outsideColor=new THREE.Color('#f3f4ef'),insideColor=new THREE.Color('#e6edeb');
  const steel=m.stainless||m.bronze;
  const tubs=[
    {id:'tub-a',label:'南側客浴浴缸',rect:[1474,460,1581,667],faucet:BATH_FAUCETS[0]},
    {id:'tub-b',label:'北側客浴浴缸',rect:[1474,701,1581,937],faucet:BATH_FAUCETS[1]},
    {id:'tub-master',label:'主浴浴缸',rect:[1698,1948,1927,2058],faucet:BATH_FAUCETS[2]},
  ];
  const tag=(object,id,part,label)=>{object.name=label;Object.assign(object.userData,{bathFixture:id,bathPart:part});return object;};
  const pipe=(a,b,r,id,label)=>{
    const vector=new THREE.Vector3().subVectors(b,a),mid=new THREE.Vector3().addVectors(a,b).multiplyScalar(.5);
    const object=cyl(r,vector.length(),steel,mid.x,mid.y,mid.z);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),vector.normalize());return tag(object,id,'pipe',label);
  };
  const hose=(points,id,label)=>{
    const curve=new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point)));
    return tag(mesh(new THREE.TubeGeometry(curve,24,.007,6,false),steel,0,0,0),id,'hose',label);
  };

  // 五個等點數圓角環形成外壁、實體缸沿、斜內壁與厚盆底；沒有覆蓋缸口的平面。
  const basinGeometry=(width,depth)=>{
    const positions=[],uvs=[],indices=[],steps=8,count=steps*4,vertical=depth>=width;
    const rings=[
      [width-.018,depth-.018,.065,.035],
      [width,depth,.075,.56],
      [width-.11,depth-.11,.09,.56],
      [width-(vertical?.16:.21),depth-(vertical?.21:.16),.10,.255],
      [width-(vertical?.22:.28),depth-(vertical?.28:.22),.11,.18],
    ];
    for(const [w,d,rawRadius,y] of rings){
      const radius=Math.min(rawRadius,w/3,d/3),halfW=w/2,halfD=d/2;
      const corners=[[halfW-radius,halfD-radius,0],[-halfW+radius,halfD-radius,Math.PI/2],[-halfW+radius,-halfD+radius,Math.PI],[halfW-radius,-halfD+radius,Math.PI*1.5]];
      for(const [cx,cz,start] of corners)for(let step=0;step<steps;step++){
        const angle=start+step*Math.PI/2/(steps-1),x=cx+radius*Math.cos(angle),z=cz+radius*Math.sin(angle);
        positions.push(x,y,z);uvs.push(x/width+.5,z/depth+.5);
      }
    }
    const band=index=>{for(let i=0;i<count;i++){const next=(i+1)%count,a=index*count+i,b=(index+1)*count+i,an=index*count+next,bn=(index+1)*count+next;indices.push(a,b,bn,a,bn,an);}};
    const cap=(ring,y,up)=>{
      const centre=positions.length/3;positions.push(0,y,0);uvs.push(.5,.5);
      for(let i=0;i<count;i++){const a=ring*count+i,b=ring*count+(i+1)%count;indices.push(...(up?[centre,b,a]:[centre,a,b]));}
    };
    band(0);band(1);cap(0,.035,false);
    band(2);band(3);cap(4,.18,true);
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);
    const colors=[];for(let index=0;index<positions.length/3;index++){const color=index<count*2||index===count*5?outsideColor:insideColor;colors.push(color.r,color.g,color.b);}
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    return geometry;
  };

  const handShower=({id,label,x,z,y,normal,connection,hoseInset=0})=>{
    const n=new THREE.Vector3(...normal),base=new THREE.Vector3(x,y,z);
    const lower=base.clone().addScaledVector(n,.018),upper=base.clone().addScaledVector(n,.033).add(new THREE.Vector3(0,.13,0));
    pipe(lower,upper,.013,id,label+'手持蓮蓬頭握柄');
    const centre=upper.clone().add(new THREE.Vector3(0,.025,0));
    const head=cyl(.042,.018,steel,centre.x,centre.y,centre.z);head.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),n);tag(head,id,'hand-shower',label+'手持蓮蓬頭');
    const face=centre.clone().addScaledVector(n,.0105);
    const plate=cyl(.035,.003,m.gap,face.x,face.y,face.z);plate.quaternion.copy(head.quaternion);tag(plate,id,'nozzle-face',label+'手持花灑出水面');
    const tangent=new THREE.Vector3(n.z,0,-n.x);
    for(const h of [-.017,0,.017])for(const side of [-.017,0,.017]){
      if(Math.abs(h)+Math.abs(side)>.03)continue;
      const at=face.clone().addScaledVector(n,.002).addScaledVector(tangent,side);at.y+=h;
      tag(sphere(.003,.003,.003,m.white,at.x,at.y,at.z),id,'nozzle',label+'矽膠出水孔');
    }
    const bracket=base.clone().add(new THREE.Vector3(0,.045,0));
    tag(box(.036,.055,.036,steel,bracket.x,bracket.y,bracket.z,.008),id,'bracket',label+'蓮蓬頭掛座');
    const start=new THREE.Vector3(...connection),end=lower.clone().add(new THREE.Vector3(0,-.015,0));
    const low=Math.min(start.y,end.y)-.35;
    const startLow=start.clone().addScaledVector(n,hoseInset),endLow=end.clone().addScaledVector(n,hoseInset);
    const controls=hoseInset>0
      ?[start.toArray(),start.clone().addScaledVector(n,hoseInset*.65).setY(.61).toArray(),[startLow.x,low,startLow.z],[endLow.x,low-.025,endLow.z],end.clone().addScaledVector(n,hoseInset*.65).setY(.72).toArray(),end.toArray()]
      :[start.toArray(),[start.x,low,start.z],[end.x,low-.025,end.z],end.toArray()];
    hose(controls,id,label+'手持蓮蓬頭軟管');
  };

  for(const tub of tubs){
    const a=tub.rect,cx=X((a[0]+a[2])/2),cz=Z((a[1]+a[3])/2),vertical=a[3]-a[1]>a[2]-a[0];
    const basin=tag(mesh(basinGeometry(D(a[2]-a[0]),D(a[3]-a[1])),porcelain,cx,0,cz),tub.id,'basin',tub.label+'實體內盆');
    basin.userData.basin={footprint:[...a],bottom:.18,underside:.035,rim:.56};
    collideRect(a,tub.label);
    const [drainX,drainP]=tub.faucet.outlet;
    tag(cyl(.026,.004,steel,X(drainX),.182,Z(drainP)),tub.id,'tub-drain',tub.label+'盆內排水口');
    tag(cyl(.014,.001,m.gap,X(drainX),.1845,Z(drainP)),tub.id,'drain-inset',tub.label+'排水口內圈');
    const overflow=vertical?new THREE.Vector3(cx,.43,Z(a[1]+12)):new THREE.Vector3(X(a[2]-12),.43,cz);
    const overflowNormal=new THREE.Vector3(vertical?0:-1,0,vertical?1:0);
    const cover=cyl(.025,.006,steel,overflow.x,overflow.y,overflow.z);cover.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),overflowNormal);tag(cover,tub.id,'overflow',tub.label+'溢水口飾蓋');
    if(vertical){
      const px=1470,py=tub.faucet.mount[1];
      tag(box(.025,.045,.045,steel,X(px),.74,Z(py),.008),tub.id,'hose-connector',tub.label+'軟管接頭');
      handShower({id:tub.id,label:tub.label,x:X(px),z:Z(py+35),y:1.04,normal:[1,0,0],connection:[X(px),.72,Z(py)]});
    }else{
      const px=tub.faucet.mount[0],py=2053;
      tag(box(.045,.045,.025,steel,X(px),.74,Z(py),.008),tub.id,'hose-connector',tub.label+'軟管接頭');
      handShower({id:tub.id,label:tub.label,x:X(px-35),z:Z(py),y:1.04,normal:[0,0,-1],connection:[X(px),.72,Z(py)],hoseInset:.18});
    }
  }

  // 方形地漏由邊框與有縫隙的柵格組成，位置在濕區內且不新增通行障礙。
  const floorDrain=(id,label,px,p,y)=>{
    const x=X(px),z=Z(p),span=.105,bar=.006;
    tag(box(span,.001,span,m.gap,x,y+.0006,z,.0004),id,'floor-drain-base',label+'地漏暗槽');
    for(const offset of [-span/2,span/2]){
      tag(box(span+bar,.003,bar,steel,x,y+.0025,z+offset,.001),id,'floor-drain',label+'地漏邊框');
      tag(box(bar,.003,span,steel,x+offset,y+.0025,z,.001),id,'floor-drain',label+'地漏邊框');
    }
    for(let step=-3;step<=3;step++)tag(box(.008,.002,span-.012,steel,x+step*.013,y+.003,z,.0008),id,'floor-drain',label+'地漏柵格');
  };
  const showers=[
    {id:'shower-b',label:'北側客浴淋浴',rect:[1749,694,1825,770],side:1,drain:[1787,744]},
    {id:'shower-master',label:'主浴淋浴',rect:[1586,1811,1687,1896],side:-1,drain:[1647,1860]},
  ];
  for(const shower of showers){
    const a=shower.rect,side=shower.side,px=side>0?a[2]-7:a[0]+7,p=(a[1]+a[3])/2;
    tag(rect(a,.055,m.white,.0275),shower.id,'shower-tray',shower.label+'底盤');
    const glass=tag(rect([a[0],a[1],a[2],a[1]+2],2.05,m.glass,1.025),shower.id,'shower-glass',shower.label+'玻璃');glass.castShadow=false;
    const x=X(px),z=Z(p),headX=x-side*.20;
    pipe(new THREE.Vector3(x,.9,z),new THREE.Vector3(x,2.08,z),.013,shower.id,shower.label+'花灑立管');
    pipe(new THREE.Vector3(x,2.08,z),new THREE.Vector3(headX,2.08,z),.012,shower.id,shower.label+'頂噴支臂');
    tag(cyl(.09,.018,steel,headX,2.075,z),shower.id,'rain-head',shower.label+'頂噴花灑');
    tag(cyl(.081,.004,m.gap,headX,2.064,z),shower.id,'rain-face',shower.label+'頂噴出水面');
    for(const dx of [-.045,0,.045])for(const dz of [-.045,0,.045])tag(sphere(.004,.002,.004,m.white,headX+dx,2.060,z+dz),shower.id,'nozzle',shower.label+'頂噴矽膠出水孔');
    tag(box(.06,.065,.14,steel,x,.99,z,.014),shower.id,'mixer',shower.label+'恆溫混水器');
    tag(box(.075,.018,.028,steel,x-side*.035,1.04,z,.005),shower.id,'lever',shower.label+'混水把手');
    handShower({id:shower.id,label:shower.label,x:x-side*.025,z:z+.10,y:1.25,normal:[-side,0,0],connection:[x-side*.025,.95,z]});
    floorDrain(shower.id,shower.label,...shower.drain,.055);
  }
  floorDrain('bath-a-floor','南側客浴濕區',1660,630,0);
  return {tubs,showers};
}
