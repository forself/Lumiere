// 圖面占地不變；盆深、瓷體厚度與五金是展示用暫定值，不是施工尺寸。
// 以實體外壁、開放盆口、斜內壁與厚底取代放在盆口上方的深色蓋片。
export function buildPlanSanitary(ctx){
  const {THREE,group,m,mat,mesh,box,cyl,collideRect,X,Z,D}=ctx;
  const porcelain=mat({color:'#f6f7f3',roughness:.28});porcelain.name='衛浴・實體白瓷盆';
  // 本場景沒有金屬環境貼圖；保留銀色漫反射，避免高金屬度內盆整片變黑。
  const silver=mat({color:'#c8d0d1',metalness:.4,roughness:.4});silver.name='水槽・銀色不鏽鋼內盆';
  const drainMetal=mat({color:'#aab7b8',metalness:.45,roughness:.38});drainMetal.name='盆底・排水五金';
  const tag=(object,id,part,name)=>{object.name=name;Object.assign(object.userData,{sanitaryFixture:id,sanitaryPart:part});return object;};
  const perimeter=(width,depth,radius,ellipse=false)=>{
    if(ellipse)return Array.from({length:48},(_,i)=>{const angle=i/48*Math.PI*2;return [width/2*Math.cos(angle),depth/2*Math.sin(angle)];});
    const r=Math.min(radius,width/3,depth/3),corners=[[width/2-r,depth/2-r,0],[-width/2+r,depth/2-r,Math.PI/2],[-width/2+r,-depth/2+r,Math.PI],[width/2-r,-depth/2+r,Math.PI*1.5]];
    return corners.flatMap(([x,z,start])=>Array.from({length:8},(_,i)=>[x+r*Math.cos(start+i*Math.PI/14),z+r*Math.sin(start+i*Math.PI/14)]));
  };
  const shellGeometry=(rings,{ellipse=false,annulus=false}={})=>{
    const positions=[],uvs=[],indices=[],count=ellipse?48:32;
    for(const [width,depth,y,radius=.04] of rings)for(const [x,z] of perimeter(width,depth,radius,ellipse)){positions.push(x,y,z);uvs.push(x/rings[1][0]+.5,z/rings[1][1]+.5);}
    const band=(a,b)=>{for(let i=0;i<count;i++){const next=(i+1)%count,A=a*count+i,B=b*count+i,An=a*count+next,Bn=b*count+next;indices.push(A,B,Bn,A,Bn,An);}};
    for(let ring=0;ring<rings.length-1;ring++)band(ring,ring+1);
    if(annulus)band(rings.length-1,0);
    else for(const [ring,up] of [[0,false],[rings.length-1,true]]){
      const center=positions.length/3;positions.push(0,rings[ring][2],0);uvs.push(.5,.5);
      for(let i=0;i<count;i++){const a=ring*count+i,b=ring*count+(i+1)%count;indices.push(...(up?[center,b,a]:[center,a,b]));}
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
  };
  function cutoutSlab(a,height,material,y,label,holes){
    const width=D(a[2]-a[0]),depth=D(a[3]-a[1]),cx=X((a[0]+a[2])/2),cz=Z((a[1]+a[3])/2),shape=new THREE.Shape();
    shape.moveTo(-width/2,-depth/2);shape.lineTo(width/2,-depth/2);shape.lineTo(width/2,depth/2);shape.lineTo(-width/2,depth/2);shape.closePath();
    for(const hole of holes){const path=new THREE.Path(),points=perimeter(hole.width,hole.depth,hole.radius??.04,hole.ellipse);path.moveTo(points[0][0]+hole.x-cx,points[0][1]+hole.z-cz);for(const [x,z] of points.slice(1))path.lineTo(x+hole.x-cx,z+hole.z-cz);path.closePath();shape.holes.push(path);}
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,curveSegments:24});geometry.rotateX(Math.PI/2);
    const slab=mesh(geometry,material,cx,y+height/2,cz,group,label);slab.userData.sanitaryPart='cutout-slab';return slab;
  }
  function cavity({id,label,x,p,rings,material,ellipse=false,bottom,rim}){
    const bowl=tag(mesh(shellGeometry(rings,{ellipse}),material,X(x),0,Z(p)),id,'bowl',label);
    bowl.userData.cavity={bottom,rim};
    const drain=tag(cyl(id.startsWith('toilet')?.018:.022,.004,drainMetal,X(x),bottom+.002,Z(p)),id,'drain',label+'排水口');
    return {bowl,drain};
  }
  function kitchenSink(){
    const width=D(75),depth=D(127);
    return cavity({id:'kitchen-sink',label:'水槽內底',x:1400.5,p:511.5,material:silver,bottom:.69,rim:.9285,rings:[
      [width-.14,depth-.18,.67,.055],[width,depth,.9285,.055],[width-.055,depth-.055,.9285,.05],
      [width-.10,depth-.11,.79,.05],[width-.16,depth-.20,.69,.045],
    ]});
  }
  function basin(x,p,label,id,mount){
    const result=cavity({id,label:label+'實體內盆',x,p,material:porcelain,ellipse:true,bottom:.745,rim:.935,rings:[
      [.36,.23,.715],[.50,.36,.935],[.414,.284,.935],[.36,.232,.805],[.30,.174,.745],
    ]});
    // 原圖龍頭的平面位置保留。側邊小瓷座連接盆壁與檯面，不能讓立管懸在空腔裡。
    const dx=D(mount[0]-x),dz=D(mount[1]-p),alongX=Math.abs(dx)>Math.abs(dz),offset=alongX?dx:dz,sign=Math.sign(offset),inner=Math.abs(offset)-.028,outer=Math.max(Math.abs(offset)+.045,alongX?.239:.18),length=outer-inner;
    const center=sign*(inner+outer)/2;
    tag(box(alongX?length:.07,.018,alongX?.07:length,porcelain,X(x)+(alongX?center:0),.846,Z(p)+(alongX?0:center),0,group,label+'龍頭安裝瓷座'),id,'faucet-deck',label+'龍頭安裝瓷座');
    return result;
  }
  function toilet(x,p,label,id){
    collideRect([x-.22/D(1),p-.345/D(1),x+.22/D(1),p+.345/D(1)],label);
    const result=cavity({id,label:label+'實體內盆',x,p:p+8,material:porcelain,ellipse:true,bottom:.255,rim:.475,rings:[
      [.26,.34,.075],[.42,.58,.475],[.30,.43,.475],[.235,.32,.35],[.15,.20,.255],
    ]});
    tag(mesh(shellGeometry([[.43,.59,.475],[.43,.59,.495],[.31,.44,.495],[.31,.44,.475]],{ellipse:true,annulus:true}),porcelain,X(x),0,Z(p+8)),id,'seat',label+'開放式馬桶座圈');
    tag(box(.40,.65,.14,m.white,X(x),.325,Z(p-36),.035,group,label+'水箱'),id,'tank',label+'水箱');
    return result;
  }
  return {cutoutSlab,kitchenSink,basin,toilet};
}
