// Furniture footprints use the calibrated PDF plan, not a freely composed interior.
// Pixel p increases down the drawing. Heights without a plan note are provisional.
import {buildPlanMassageChair} from './plan-massage.js';
import {buildCatFurniture} from './plan-cats.js';
import {buildPlanBaths} from './plan-baths.js';
import {buildPlanSanitary} from './plan-sanitary.js';

export function furnishPlan(ctx) {
  const {THREE,group,m,mat,box,rect,cyl,sphere,collideRect,cabinet,hingedAppliance,X,Z,D}=ctx;
  const sanitary=buildPlanSanitary(ctx);
  const pxPerM=152.34;
  const footprint=(x,p,w,d)=>[x-w*pxPerM/2,p-d*pxPerM/2,x+w*pxPerM/2,p+d*pxPerM/2];
  const solid=(a,h,material,y=h/2,name='')=>/沙發|床墊/.test(name)
    ?box(D(a[2]-a[0]),h,D(a[3]-a[1]),material,X((a[0]+a[2])/2),y,Z((a[1]+a[3])/2),.025,group,name)
    :rect(a,h,material,y,group,name);
  const leg=(x,p,h=.67,r=.025)=>cyl(r,h,m.darkWood,X(x),h/2,Z(p));
  const circle=(x,p,r,h,material,y=h/2,name='')=>{
    const o=cyl(r,h,material,X(x),y,Z(p));o.name=name;return o;
  };
  const chair=(x,p,{width=.5,depth=.5,height=.78,seat=.45,angle=0,arms=false,material=m.fabric,name='座椅'}={})=>{
    const g=new THREE.Group();g.position.set(X(x),0,Z(p));g.rotation.y=angle;g.name=name;group.add(g);
    box(width,.10,depth,material,0,seat,0,.035,g);
    box(width,.34,.09,material,0,height-.17,depth/2-.045,.04,g);
    for(const a of [-1,1])for(const b of [-1,1])box(.035,seat-.05,.035,m.darkWood,a*(width/2-.06),(seat-.05)/2,b*(depth/2-.06),.007,g);
    if(arms)for(const a of [-1,1])box(.075,.18,depth-.06,material,a*(width/2-.0375),seat+.12,0,.035,g);
    const spanX=Math.abs(Math.cos(angle))*width+Math.abs(Math.sin(angle))*depth;
    const spanP=Math.abs(Math.sin(angle))*width+Math.abs(Math.cos(angle))*depth;
    collideRect(footprint(x,p,spanX,spanP),name);
    return g;
  };
  const table=(x,p,w,d,h,name)=>{
    const a=footprint(x,p,w,d);solid(a,.045,m.lightStone,h-.0225,name);collideRect(a,name);
    for(const sx of [-1,1])for(const sp of [-1,1])leg(x+sx*(w/2-.12)*pxPerM,p+sp*(d/2-.12)*pxPerM,h-.045,.028);
    return a;
  };
  const openShelf=(a,h,label,id,front='east')=>{
    cabinet(a,h,label,id,front,0);
    for(const y of [.38,.76,1.14,1.52,1.9,2.28].filter(y=>y<h-.1))solid(a,.025,m.wood,y,label+'開放層板');
  };

  // Entry and western storage retain the actual narrow drawing footprints.
  cabinet([450,300,450+1.6*pxPerM,358],2.35,'玄關鞋櫃 1600mm','entry-shoes','north',4);
  cabinet([710,508,799,600],2.6,'玄關衣櫃','entry-coats','west',2);
  openShelf([710,300,1055,346],2.4,'儲藏室上側層架','store-top','north');
  cabinet([450,875,511,971],.9,'餐廳收納櫃','dining-west-storage','east',2);
  cabinet([450,1134,511,1353],2.6,'客廳南側收納櫃','living-storage-south','east',3);
  cabinet([450,1754,511,1896.44],.85,'客廳窗側收納櫃','living-storage-north','east',2);
  // Display shelves are shelves; they do not become additional room partitions.
  for(const p of [757,1047]){
    solid([450,p-45,495,p+45],.035,m.wood,.9,'西側展示層板');
    solid([450,p-45,495,p+45],.035,m.wood,1.45,'西側展示層板');
  }

  // TV occupies the 2632mm west-wall segment; screen faces east.
  const tvP0=1353,tvP1=tvP0+2.632*pxPerM;
  cabinet([450,tvP0,511,tvP1],.42,'西側電視櫃段 2632mm','tv-low','east',4);
  box(.045,.84,1.49,m.black,X(463),1.24,Z((tvP0+tvP1)/2),.014,group,'電視朝東');
  box(.012,.76,1.39,m.gap,X(467),1.24,Z((tvP0+tvP1)/2),0,group,'電視螢幕');

  // Sofa: explicitly dimensioned 2395 long by 700 deep; back east, facing west.
  const sofaX=1065.5,sofaP=1484.5,sofaW=.7,sofaL=2.395;
  const sofaA=footprint(sofaX,sofaP,sofaW,sofaL);
  solid(sofaA,.21,m.darkWood,.185,'沙發木底座');collideRect(sofaA,'2395×700mm 沙發');
  solid([sofaA[0]+2,sofaA[1]+3,sofaA[2]-4,sofaA[3]-3],.16,m.fabric,.36,'沙發座墊');
  solid([sofaA[2]-18,sofaA[1],sofaA[2],sofaA[3]],.55,m.fabric,.565,'沙發東側靠背');
  for(const p of [sofaA[1]+6,sofaA[3]-6])solid([sofaA[0],p-6,sofaA[2],p+6],.34,m.fabric,.48,'沙發扶手');
  for(const p of [sofaP-sofaL*pxPerM/6,sofaP+sofaL*pxPerM/6])solid([sofaA[0]+3,p-1,sofaA[2]-18,p+1],.003,m.gap,.442,'座墊縫');
  for(const p of [1390,1583])box(.11,.32,.36,m.sage,X(1095),.60,Z(p),.045,group,'沙發靠枕');

  // Two overlapping round tables and two separate window-side armchairs.
  for(const [x,p,r,h] of [[864,1495,.31,.40],[838,1564,.31,.33]]){
    circle(x,p,r,.045,m.lightStone,h-.0225,'圓茶几');circle(x,p,r*.66,h-.045,m.darkWood,(h-.045)/2);
    collideRect(footprint(x,p,r*2,r*2),'圓茶几');
  }
  chair(671,1770,{width:.72,depth:.72,height:.83,arms:true,name:'客廳西單椅'});
  chair(806,1770,{width:.72,depth:.72,height:.83,arms:true,name:'客廳東單椅'});
  table(875,1224,.66,.52,.72,'客餐廳間小桌');
  chair(786,1224,{width:.5,depth:.5,angle:-Math.PI/2,name:'小桌西椅'});
  chair(967,1224,{width:.5,depth:.5,angle:Math.PI/2,name:'小桌東椅'});

  // Four seats, confirmed by PDF vectors. Written dimensions override the sketch outline.
  table(824,846.5,1.5,1,.72,'餐桌 1500×1000／高720mm');
  for(const x of [779,889]){
    chair(x,758,{width:.47,depth:.47,angle:Math.PI,name:'餐椅・南側'});
    chair(x,932,{width:.47,depth:.47,name:'餐椅・北側'});
  }
  cabinet([961,770,1196,923],.86,'中島櫃體','island','north',3);
  solid([961,770,1196,923],.04,m.lightStone,.88,'中島長邊東西／完成高900mm');
  // 外側僅兩張高腳吧椅；腳踏框留在原座椅占地內。
  for(const x of [1032,1128]){
    const stool=chair(x,947,{width:.48,depth:.46,height:.91,seat:.64,name:'中島吧椅'});
    for(const z of [-.17,.17])box(.36,.022,.022,m.stainless,0,.22,z,.005,stool,'中島吧椅・金屬腳踏橫桿');
    for(const side of [-.18,.18])box(.022,.022,.34,m.stainless,side,.22,0,.005,stool,'中島吧椅・金屬腳踏側桿');
  }

  // Fridge is separate from the 600mm appliance cabinet, both outside the kitchen partition.
  // 琉璃白參考日立日本製六門外觀；保留圖面900mm模組，非R-HW610NJ的685mm實機復刻。
  // 專用材質經mat註冊釋放，不共用木作或隨暖木／米石切換變色。
  const fridgeGlass=mat({color:'#f5f4ef',roughness:.20,metalness:.08});fridgeGlass.name='冰箱・琉璃白玻璃外觀';
  const fridgeLiner=mat({color:'#eef1ee',roughness:.43,metalness:.02});fridgeLiner.name='冰箱・冷白內膽';
  const fridgeSeal=mat({color:'#414b4c',roughness:.7});fridgeSeal.name='冰箱・深灰密封膠條';
  const fw=D(137),fd=D(152),fcx=X(1035.5),fcz=Z(541),fh=1.94,ft=.028,frontZ=Z(617)+.015;
  collideRect([967,465,1104,617],'冰箱 900mm');
  for(const x of [fcx-fw/2+ft/2,fcx+fw/2-ft/2])box(ft,fh,fd,fridgeGlass,x,fh/2,fcz,.008,group,'冰箱・獨立白色側殼');
  for(const y of [ft/2,fh-ft/2])box(fw,ft,fd,fridgeGlass,fcx,y,fcz,.008,group,'冰箱・獨立白色機殼');
  box(fw-2*ft,fh-2*ft,ft,fridgeLiner,fcx,fh/2,fcz-fd/2+ft/2,0,group,'冰箱・內膽背板');
  box(fw-.04,.82,fd-.035,fridgeLiner,fcx,.41,fcz,0,group,'冰箱・下層抽屜內膽');
  for(const y of [.85,1.12,1.39,1.66]){
    box(fw-.07,.013,fd-.09,fridgeLiner,fcx,y,fcz,.003,group,'冰箱・冷藏層架');
    box(fw-.07,.018,.018,m.stainless,fcx,y,frontZ-.065,.003,group,'冰箱・層架前緣');
  }
  box(fw-.04,.045,.07,fridgeSeal,fcx,.025,frontZ-.035,0,group,'冰箱・底座退縮');
  const upperBase=.84,upperHeight=1.085,leafWidth=fw/2-.012;
  for(const [index,direction] of [[0,1],[1,-1]]){
    const label='冰箱 900mm・'+(index===0?'左門':'右門'),pivot=new THREE.Group();
    pivot.position.set(index===0?fcx-fw/2+.006:fcx+fw/2-.006,0,frontZ);
    box(leafWidth,upperHeight,.035,fridgeGlass,direction*leafWidth/2,upperBase+upperHeight/2,0,.006,pivot,label+'・門片');
    box(leafWidth-.018,upperHeight-.018,.008,fridgeSeal,direction*leafWidth/2,upperBase+upperHeight/2,-.021,.003,pivot,label+'・密封膠條');
    box(leafWidth-.034,upperHeight-.038,.012,fridgeLiner,direction*leafWidth/2,upperBase+upperHeight/2,-.03,.004,pivot,label+'・內側門板');
    box(.018,.42,.045,m.stainless,direction*(leafWidth-.045),1.225,.036,.004,pivot,label+'・把手');
    for(const y of [1.03,1.43]){
      box(leafWidth-.065,.014,.085,fridgeLiner,direction*leafWidth/2,y,-.073,.004,pivot,label+'・門內置物架');
      box(leafWidth-.065,.075,.012,fridgeLiner,direction*leafWidth/2,y+.032,-.111,.004,pivot,label+'・置物架護欄');
    }
    if(index===1){
      box(.065,.135,.003,fridgeSeal,-.105,1.66,.02,.004,pivot,label+'・隱藏觸控區');
      for(const y of [1.685,1.645])box(.026,.003,.004,m.stainless,-.105,y,.023,0,pivot,label+'・觸控刻度');
    }
    hingedAppliance({id:'fridge-'+(index+1),label,pivot,axis:'y',opened:-direction*Math.PI/2});
  }
  // 上層左右冷藏門、下方兩個小抽屜及兩個全寬抽屜，形成日系六門的分層外觀。
  const drawer=(x,w,base,height,label)=>{
    box(w,height,.035,fridgeGlass,x,base+height/2,frontZ,.006,group,'冰箱・'+label+'面板');
    box(w-.035,.025,.015,fridgeSeal,x,base+height-.03,frontZ+.022,.003,group,'冰箱・'+label+'凹槽拉手');
    box(w-.035,.008,.026,m.stainless,x,base+height-.045,frontZ+.028,.003,group,'冰箱・'+label+'拉手飾條');
  };
  drawer(fcx-fw/4,fw/2-.012,.65,.174,'製冰小抽屜');
  drawer(fcx+fw/4,fw/2-.012,.65,.174,'冷凍小抽屜');
  drawer(fcx,fw-.012,.345,.289,'下層冷凍抽屜');
  drawer(fcx,fw-.012,.06,.269,'蔬果抽屜');
  // Product model, cut-outs, ventilation and installation heights are provisional.
  // The 600mm source module stays intact; visible appliances replace the full-height wood door.
  const steel=m.stainless;
  const applianceBody=(a,base,height,front,label)=>{
    const w=D(a[2]-a[0]),d=D(a[3]-a[1]),cx=X((a[0]+a[2])/2),cz=Z((a[1]+a[3])/2),t=.018;
    for(const y of [base+t/2,base+height-t/2])box(w,t,d,steel,cx,y,cz,0,group,label+'機身板');
    if(front==='north'){
      for(const x of [cx-w/2+t/2,cx+w/2-t/2])box(t,height,d,steel,x,base+height/2,cz,0,group,label+'側板');
      box(w,height,t,m.black,cx,base+height/2,cz-d/2+t/2,0,group,label+'內腔背板');
      for(const y of [base+height*.28,base+height*.58])for(let i=0;i<7;i++)box(w-.045,.008,.008,steel,cx,y,cz-d*.38+i*d*.76/6,0,group,label+'內部層架');
    }else{
      for(const z of [cz-d/2+t/2,cz+d/2-t/2])box(w,height,t,steel,cx,base+height/2,z,0,group,label+'側板');
      box(t,height,d,m.black,cx+w/2-t/2,base+height/2,cz,0,group,label+'內腔背板');
      for(const y of [base+height*.28,base+height*.61])for(let i=0;i<7;i++)box(.008,.008,d-.045,steel,cx-w*.38+i*w*.76/6,y,cz,0,group,label+'內部碗籃');
    }
  };
  const applianceFront=({id,label,x,p,width,height,base,front='north',sideHinge=false,solidDoor=false})=>{
    const pivot=new THREE.Group(),u0=sideHinge?width/2:0;
    pivot.position.set(X(x)-(sideHinge?width/2:0),base,Z(p));
    const panel=(w,h,t,material,u,v,n,name)=>front==='north'
      ?box(w,h,t,material,u0+u,v,n,.004,pivot,label+'・'+name)
      :box(t,h,w,material,-n,v,u,.004,pivot,label+'・'+name);
    // A framed dark-glass opening reveals a real cavity when opened; no opaque cabinet door over it.
    panel(width,height,.025,steel,0,height/2,0,'不鏽鋼門框');
    panel(width-.025,height-.025,.027,m.black,0,height/2,.004,'黑玻璃門面');
    panel(width-.10,height-.17,.004,solidDoor?steel:m.glass,0,height/2-.035,.022,solidDoor?'整合不鏽鋼面板':'玻璃視窗');
    panel(width-.045,.065,.012,m.black,0,height-.047,.027,'控制面板');
    panel(.085,.024,.006,m.gap,-width*.22,height-.045,.035,'顯示區');
    for(const u of [width*.22,width*.34]){
      const o=front==='north'?sphere(.013,.013,.006,steel,u0+u,height-.046,.037,pivot):sphere(.006,.013,.013,steel,-.037,height-.046,u,pivot);
      o.name=label+'・控制旋鈕';
    }
    if(sideHinge)panel(.022,height*.55,.045,steel,width/2-.055,height*.48,.054,'直式拉手');
    else panel(width*.73,.024,.045,steel,0,height-.135,.055,'橫向拉手');
    const axis=sideHinge?'y':front==='north'?'x':'z';
    hingedAppliance({id,label:label+'・型號及安裝暫定',pivot,axis,opened:sideHinge?-Math.PI/2:Math.PI/2});
  };
  cabinet([1104,465,1195,617],.56,'電器櫃下層收納','appliance-lower','north',1);
  collideRect([1104,465,1195,617],'電器櫃 600mm');
  for(const a of [[1104,465,1108,617],[1191,465,1195,617],[1108,465,1191,469]])solid(a,1.72,m.wood,1.42,'電器櫃固定框體');
  for(const y of [.595,1.22,1.33,1.77,2.27])solid([1104,465,1195,617],.025,m.wood,y,'電器櫃水平收邊');
  solid([1108,613,1191,617],.46,m.wood,2.02,'電器櫃上段木作收邊');
  solid([1108,613,1191,617],.08,m.wood,1.275,'微波爐烤箱之間木作收邊');
  applianceBody([1107,533,1192,617],.615,.59,'north','嵌入式烤箱');
  applianceFront({id:'built-in-oven',label:'嵌入式烤箱',x:1149.5,p:619,width:.56,height:.59,base:.615});
  applianceBody([1107,559,1192,617],1.355,.39,'north','嵌入式微波爐');
  applianceFront({id:'built-in-microwave',label:'嵌入式微波爐',x:1149.5,p:619,width:.56,height:.39,base:1.355,sideHinge:true});
  circle(1149.5,587,.15,.009,m.white,1.38,'微波爐玻璃轉盤');

  // Kitchen is a narrow independent strip; the entire counter remains against its east wall.
  cabinet([1356,440,1445,579],.86,'水槽下櫃','sink-base','west',2,false,{openTop:true});
  cabinet([1356,670,1445,944],.86,'爐區及工作檯下櫃','hob-base','west',3);
  // Dishwasher occupies only the 600mm bay between the sink and stove, below the same worktop.
  collideRect([1356,579,1445,670],'嵌入式洗碗機 600mm區段');
  applianceBody([1356,581,1445,668],.025,.81,'west','嵌入式洗碗機');
  applianceFront({id:'built-in-dishwasher',label:'嵌入式洗碗機',x:1354,p:624.5,width:.56,height:.73,base:.10,front:'west',solidDoor:true});
  solid([1354,581,1356,668],.085,m.black,.0425,'洗碗機踢腳退縮');
  sanitary.cutoutSlab([1356,440,1445,944],.04,m.lightStone,.88,'廚房工作檯 900mm',[{x:X(1400.5),z:Z(511.5),width:D(71),depth:D(123),radius:.045}]);
  // Sink above / stove below on the original plan. No island-side replacement appliances.
  sanitary.kitchenSink();
  solid([1363,681,1437,805],.016,m.black,.911,'三口IH爐面');
  for(const [x,p,r] of [[1384,706,.117],[1384,778,.117],[1420,742,.095]]){
    circle(x,p,r,.002,m.stainless,.920,'IH加熱區外圈');circle(x,p,r-.005,.0022,m.black,.9212,'IH加熱區玻璃面');
    circle(x,p,r*.69,.0024,m.stainless,.9214,'IH加熱區內圈');circle(x,p,r*.69-.003,.0026,m.black,.9226,'IH中心玻璃');
  }
  for(const p of [724,737,750,763])circle(1370,p,.012,.002,m.stainless,.923,'IH觸控操作點');
  // Hood model / installation height are assumptions: no supplied product specification.
  // Canopy underside 1.68m, directly over the existing stove; not a code-clearance claim.
  box(D(85),.18,D(135),m.white,X(1402.5),1.77,Z(742.5),.035,group,'壁掛排油煙機罩・底高1680mm暫定');
  solid([1408,711,1443,774],1.44,m.white,2.58,'排油煙機煙囪至天花・型號暫定');
  solid([1369,684,1437,802],.012,m.black,1.676,'排油煙機濾網底框');
  for(let p=689;p<=798;p+=9)solid([1373,p,1433,p+2.3],.009,m.bronze,1.666,'排油煙機金屬濾網柵格');
  for(const p of [696,789])circle(1368,p,.027,.008,m.roomLed?.('kitchen')||m.led,1.665,'排油煙機工作燈');
  solid([1358,721,1361,766],.025,m.black,1.775,'排油煙機控制條');

  // Game room: keep the centre clear, retain kids shelves and the small cat zone.
  openShelf([1152,1301,1199,1501],1.65,'兒童書櫃','game-kids','east');
  openShelf([1152,1501,1199,1668],2.25,'開放式書櫃','game-books','east');
  for(const p of [1360,1420,1540,1610])for(let i=0;i<4;i++)box(.12,.22,.035,i%2?m.sage:m.darkWood,X(1180),i<2?.52:.9,Z(p+i*8),0,group,'書本');
  buildCatFurniture(ctx);
  buildPlanMassageChair(ctx);

  // Bedrooms use the drawn Queen-size option (1820×1900), not simultaneous baby-bed alternatives.
  const bed=(x,p,orientation,name)=>{
    const east=orientation==='east',w=east?1.9:1.82,d=east?1.82:1.9,a=footprint(x,p,w,d);
    solid(a,.21,m.darkWood,.19,name+'床架');collideRect(a,name);
    solid(a,.23,m.fabric,.41,name+'1820×1900床墊');
    const g=new THREE.Group();g.position.set(X(x),0,Z(p));if(east)g.rotation.y=-Math.PI/2;group.add(g);
    box(1.82,.9,.065,m.fabric,0,.56,-.95,.025,g,name+'床頭');
    box(1.76,.045,1.25,m.sage,0,.546,.28,.02,g,name+'床被');
    for(const sx of [-.44,.44])box(.68,.13,.42,m.white,sx,.59,-.65,.07,g,name+'枕頭');
  };
  bed(2153.6,598.8,'south','小孩房');
  cabinet([2010,846,2215,946],2.6,'小孩房衣櫃 1350mm','child-wardrobe','south',3);
  openShelf([2215,846,2474,891],2.1,'小孩房書櫃 300mm深','child-books','north');
  cabinet([2232,907,2474,967],.85,'書房書櫃 395mm深','study-books','north',3);
  solid([2408,459,2474,791],.045,m.wood,.7275,'小孩房東側書桌');
  for(const p of [473,777])solid([2418,p-3,2464,p+3],.705,m.wood,.3525,'書桌端板');
  collideRect([2408,459,2474,791],'小孩房書桌');
  chair(2364,633,{width:.48,depth:.48,angle:-Math.PI/2,name:'小孩房書桌椅'});
  // The L-shaped heavy line here is a room wall, not an evidenced additional desk.
  chair(2261,1208,{angle:Math.PI,name:'書房椅'});
  bed(2248.9,1617.5,'east','主臥');
  for(const p of [1441,1796])circle(2356,p,.18,.48,m.wood,.24,'主臥床頭邊几');
  cabinet([1585,1149,1927,1241],2.6,'更衣室南側衣櫃','dressing-south','north',4);
  cabinet([1585,1241,1676,1530],2.6,'更衣室西側衣櫃','dressing-west','east',4);
  solid([1876,1241,1927,1409],.045,m.wood,.7275,'化妝桌');collideRect([1876,1241,1927,1409],'化妝桌');
  chair(1819,1325,{width:.5,depth:.5,angle:-Math.PI/2,name:'化妝椅'});

  // 浴缸使用有實體厚底的內盆；龍頭互動由 plan-faucets 共用登錄。
  buildPlanBaths(ctx);
  const wc=(x,p,label,id)=>sanitary.toilet(x,p,label,id);
  const vanity=(a,sinks,label,id,front='north')=>{
    cabinet(a,.81,label,id,front,2,false,{openTop:true});
    sanitary.cutoutSlab(a,.04,m.lightStone,.83,label+'檯面',sinks.map(([x,p])=>({x:X(x),z:Z(p),width:.43,depth:.29,ellipse:true})));
    for(const [index,[x,p,mountX,mountP]] of sinks.entries())sanitary.basin(x,p,label+'・'+(index+1),id+'-basin-'+(index+1),[mountX,mountP]);
  };
  wc(1637,519,'南側客浴馬桶','toilet-bath-a');
  vanity([1695,451,1825,540],[[1757,502,1757,478]],'南側客浴面盆櫃','bath-a-vanity');
  wc(1656,757,'北側客浴馬桶','toilet-bath-b');
  vanity([1733,770,1825,944],[[1781,840,1808,840]],'北側客浴面盆櫃','bath-b-vanity','west');
  wc(1642,1611,'主浴馬桶','toilet-master');
  vanity([1841,1546,1927,1809],[[1880,1613,1908,1613],[1880,1744,1908,1744]],'主浴雙面盆櫃','master-vanity','west');
}
