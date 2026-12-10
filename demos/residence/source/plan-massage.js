// 方向依 A-D-11_01 的 OSIM 符號：單一頭靠在圖左下，成對腳槽在右上。
// 外形參考按摩椅的構成，不指定產品型號；未標註的高度／立面尺寸仍為示意。
export function buildPlanMassageChair(ctx) {
  const {THREE,group,mat,mesh,box,sphere,collideRect,X,Z}=ctx;
  const chair=new THREE.Group();chair.name='按摩椅';
  chair.position.set(X(1304),0,Z(1800));chair.rotation.y=-Math.PI/4;group.add(chair);
  chair.userData.planCentre=[1304,1800];
  chair.userData.planFacing='腳槽朝圖右上：+x、−z；頭靠朝左下';
  chair.userData.dimensionsProvisional=true;
  const shell=mat({color:'#c4b39d',roughness:.43,metalness:.08});shell.name='按摩椅・暖米色外殼';
  const cushion=mat({color:'#ded3c2',roughness:.88});cushion.name='按摩椅・米色包覆坐墊';
  const bolster=mat({color:'#bba48c',roughness:.83});bolster.name='按摩椅・暖褐氣囊';
  const lining=mat({color:'#665b50',roughness:.96});lining.name='按摩椅・凹槽內襯';
  const base=mat({color:'#333a38',roughness:.56,metalness:.12});base.name='按摩椅・整合深色底座';
  const trim=mat({color:'#b3a48c',roughness:.35,metalness:.55});trim.name='按摩椅・香檳飾邊';
  const control=mat({color:'#252d2d',roughness:.32,metalness:.18});control.name='按摩椅・炭灰控制台';
  const padded=(name,w,h,d,material,x,y,z,r=.035,rx=0,parent=chair)=>{
    const part=box(w,h,d,material,x,y,z,r,parent,'按摩椅・'+name);part.rotation.x=rx;return part;
  };
  // 側視圖以真正貝茲曲線構成，擠出薄殼；全部幾何交由既有 mesh helper 追蹤。
  const sideProfile=()=>{
    const s=new THREE.Shape();
    s.moveTo(.43,.24); // Shape x=-椅子z；旋轉後局部負z為腳部。
    s.bezierCurveTo(.49,.38,.47,.62,.38,.69);
    s.bezierCurveTo(.18,.78,-.02,.74,-.15,.83);
    s.bezierCurveTo(-.23,1.02,-.33,1.16,-.43,1.17);
    s.bezierCurveTo(-.55,1.18,-.57,1.02,-.54,.88);
    s.bezierCurveTo(-.49,.57,-.44,.31,-.35,.22);
    s.bezierCurveTo(-.08,.14,.27,.14,.43,.24);s.closePath();return s;
  };
  for(const side of [-1,1]){
    const geo=new THREE.ExtrudeGeometry(sideProfile(),{depth:.052,steps:1,curveSegments:18,bevelEnabled:true,bevelThickness:.008,bevelSize:.012,bevelSegments:3});
    geo.rotateY(Math.PI/2);geo.translate(side*.335-.026,0,0);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const taper=1-.24*Math.max(0,Math.min(1,(p.getZ(i)-.24)/.34));
      p.setX(i,p.getX(i)*taper);
    }
    geo.computeVertexNormals();
    mesh(geo,shell,0,0,0,chair,'按摩椅・'+(side<0?'左':'右')+'連續弧形側殼');
  }
  padded('一體底盤',.58,.14,.83,base,0,.105,.025,.065);
  padded('懸浮底盤飾邊',.60,.025,.78,trim,0,.183,.025,.012);
  // 傾斜後背殼與分段靠墊；頭靠、肩翼、腰墊皆有獨立輪廓。
  const back=new THREE.Group();back.position.set(0,.46,.16);back.rotation.x=.31;chair.add(back);
  padded('後背機殼',.51,.69,.15,shell,0,.34,.085,.065,0,back);
  padded('腰部靠墊',.43,.225,.12,cushion,0,.13,-.016,.05,0,back);
  padded('上背靠墊',.455,.29,.105,cushion,0,.39,-.025,.05,0,back);
  padded('頭枕',.365,.205,.11,cushion,0,.635,-.04,.055,0,back);
  for(const side of [-1,1]){
    const wing=sphere(.091,.185,.10,bolster,side*.251,.46,.001,back);wing.name='按摩椅・包覆肩翼';wing.rotation.z=-side*.12;
    padded('腰側氣囊',.09,.23,.10,bolster,side*.243,.18,-.025,.035,0,back);
  }
  padded('座墊底托',.52,.13,.46,bolster,0,.405,-.085,.055);
  padded('微傾座墊',.47,.10,.43,cushion,0,.49,-.10,.045,-.075);
  for(const side of [-1,1]){
    padded('包覆手臂座',.145,.17,.52,bolster,side*.304,.635,-.06,.055,.07);
    padded('手臂按摩上墊',.145,.075,.43,cushion,side*.308,.747,-.075,.03,.07);
    padded('手部按摩凹槽',.062,.012,.255,lining,side*.308,.787,-.09,.006,.07);
  }
  // 左右小腿按摩槽朝前敞開，底部各自接獨立腳掌口袋，避免用一整塊腿托代替。
  for(const side of [-1,1]){
    const leg=new THREE.Group();leg.position.set(side*.145,.365,-.398);leg.rotation.x=.25;chair.add(leg);
    padded('小腿槽背殼',.245,.305,.07,shell,0,0,.047,.03,0,leg);
    padded('小腿凹槽內襯',.145,.27,.024,lining,0,0,-.002,.011,0,leg);
    for(const sx of [-.101,.101])padded('小腿按摩氣囊',.06,.305,.13,bolster,sx,0,-.02,.028,0,leg);
    padded('腳掌口袋底殼',.245,.06,.255,shell,side*.145,.15,-.505,.027);
    padded('腳掌凹槽底墊',.157,.018,.17,lining,side*.145,.188,-.505,.008);
    for(const sx of [-.101,.101])padded('腳掌包覆側壁',.042,.125,.235,bolster,side*.145+sx,.219,-.505,.018);
    padded('腳趾包覆圓頭',.245,.12,.055,bolster,side*.145,.219,-.607,.024);
  }
  const panel=padded('炭灰控制面板',.087,.022,.145,control,.335,.808,-.17,.01,.10);panel.rotation.z=-.12;
  for(const z of [-.207,-.172,-.137])padded('控制鍵',.026,.003,.014,trim,.335,.822,z,.0015,.10);
  // 以完整模型（含腳槽）建立碰撞，而非沿用普通座椅的0.68×0.85m範圍。
  chair.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(chair,true);
  const toPixelX=value=>value*152.34+449.93,toPixelP=value=>value*152.34+1896.44;
  const planBounds=[toPixelX(bounds.min.x),toPixelP(bounds.min.z),toPixelX(bounds.max.x),toPixelP(bounds.max.z)];
  collideRect(planBounds,'按摩椅・完整機身及腳托');chair.userData.planBounds=planBounds;
  return chair;
}
