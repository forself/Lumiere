import * as THREE from '../../../node_modules/three/build/three.module.js';
import {BATH_FAUCETS} from './plan-baths.js';

// 僅示意開關與水流；安裝高度、出水量及五金型號不是施工規格。
export function buildFaucets(ctx) {
  const {group,m,box,cyl,sphere,X,Z,D,registerInteractive}=ctx;
  const items=[],assemblies=[],flows=[];
  const waterMaterial=m.glass.clone();
  waterMaterial.color.set('#addce9');waterMaterial.opacity=.38;
  waterMaterial.transparent=true;waterMaterial.depthWrite=false;
  waterMaterial.roughness=.16;waterMaterial.metalness=0;
  const metal=m.stainless||m.bronze;
  let elapsed=0,disposed=false;

  const configs=[
    {id:'faucet-kitchen',label:'廚房水龍頭',mount:[1434,510],outlet:[1405,510],base:.925,stem:1.10,top:1.15,bottom:.694,radius:.017,sink:[1368,453,1433,570]},
    {id:'faucet-bath-a',label:'南側客浴水龍頭',mount:[1757,478],outlet:[1757,498],base:.855,stem:1.015,top:1.06,bottom:.749,radius:.014,sink:[1729,485,1785,519]},
    {id:'faucet-bath-b',label:'北側客浴水龍頭',mount:[1808,840],outlet:[1781,840],base:.855,stem:1.015,top:1.06,bottom:.749,radius:.014,sink:[1753,823,1809,857]},
    {id:'faucet-master-a',label:'主浴第一面盆水龍頭',mount:[1908,1613],outlet:[1880,1613],base:.855,stem:1.015,top:1.06,bottom:.749,radius:.014,sink:[1852,1596,1908,1630]},
    {id:'faucet-master-b',label:'主浴第二面盆水龍頭',mount:[1908,1744],outlet:[1880,1744],base:.855,stem:1.015,top:1.06,bottom:.749,radius:.014,sink:[1852,1727,1908,1761]},
    ...BATH_FAUCETS,
  ];

  // 管段與圓滑接點均交由既有 helpers 建立，以沿用資源回收集合。
  const pipe=(a,b,r,parent,label)=>{
    const delta=new THREE.Vector3().subVectors(b,a);
    const mid=new THREE.Vector3().addVectors(a,b).multiplyScalar(.5);
    const tube=cyl(r,delta.length(),metal,mid.x,mid.y,mid.z,parent);
    tube.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
    tube.name=label;return tube;
  };

  for(const config of configs){
    const assembly=new THREE.Group();assembly.name=config.label;
    assembly.position.set(X(config.mount[0]),0,Z(config.mount[1]));
    // 金屬本體也須可點選，不能被靜態合批移走。
    assembly.userData.dynamic=true;group.add(assembly);assemblies.push(assembly);
    const dx=D(config.outlet[0]-config.mount[0]);
    const dz=D(config.outlet[1]-config.mount[1]);
    const start=new THREE.Vector3(0,config.stem,0);
    const end=new THREE.Vector3(dx,config.top,dz);
    const control=new THREE.Vector3(dx*.35,config.top+.065,dz*.35);
    cyl(config.radius*1.9,.015,metal,0,config.base+.0075,0,assembly).name=config.label+'底座';
    cyl(config.radius,config.stem-config.base,metal,0,(config.stem+config.base)/2,0,assembly).name=config.label+'立管';
    let previous=start;
    for(let step=1;step<=5;step++){
      const t=step/5;
      const point=start.clone().multiplyScalar((1-t)*(1-t)).addScaledVector(control,2*(1-t)*t).addScaledVector(end,t*t);
      pipe(previous,point,config.radius*.82,assembly,config.label+'弧形出水管');
      if(step<5)sphere(config.radius*.83,config.radius*.83,config.radius*.83,metal,point.x,point.y,point.z,assembly);
      previous=point;
    }
    cyl(config.radius*.97,.028,metal,dx,config.top-.012,dz,assembly).name=config.label+'起泡器';
    cyl(config.radius*.72,.003,m.bronze,dx,config.top-.027,dz,assembly).name=config.label+'出水口';

    // 轉軸只承載把手，弧管與水流不會跟著把手轉動。
    const pivot=new THREE.Group();pivot.name=config.label+'開關把手';
    pivot.position.set(0,config.base+.105,config.radius*1.3);assembly.add(pivot);
    sphere(.025,.021,.022,metal,0,0,0,pivot);
    box(.022,.095,.021,metal,0,.04,0,.009,pivot,config.label+'操作桿');
    box(.044,.014,.026,metal,0,.09,0,.006,pivot,config.label+'把手端');
    const item=registerInteractive({id:config.id,label:config.label,pivot,kind:'faucet',axis:'z',closed:0,opened:-.5,defaultOpen:false,collision:false});
    assembly.traverse(object=>{if(object.isMesh)object.userData.interactionId=config.id;});
    items.push(item);

    const water=new THREE.Group();water.name=config.label+'水流示意';
    water.userData.dynamic=true;water.visible=false;group.add(water);
    const wx=X(config.outlet[0]),wz=Z(config.outlet[1]);
    const top=config.top-.029,height=top-config.bottom;
    const radius=config.id==='faucet-kitchen'?.006:.0045;
    const stream=cyl(radius,height,waterMaterial,wx,(top+config.bottom)/2,wz,water);
    stream.name=config.label+'連續水柱';
    const drops=[];
    for(let n=0;n<3;n++){
      const drop=sphere(radius*.85,.009,radius*.85,waterMaterial,wx,config.bottom+height*(n+.5)/3,wz,water);
      drop.name=config.label+'微小水滴';drops.push(drop);
    }
    const splash=sphere(.017,.0025,.017,waterMaterial,wx,config.bottom+.003,wz,water);
    splash.name=config.label+'盆內水花';
    water.traverse(object=>{if(object.isMesh){object.castShadow=false;object.receiveShadow=false;object.userData.ignorePicking=true;}});
    const sinkBounds={minX:X(config.sink[0]),maxX:X(config.sink[2]),minZ:Z(config.sink[1]),maxZ:Z(config.sink[3])};
    // 提供可重現的投影範圍，水線只落在既有盆內，不生成地面積水。
    item.faucet={assembly,water,stream,drops,splash,sinkBounds,outlet:{x:wx,y:top,z:wz},bottom:config.bottom};
    flows.push({item,water,stream,drops,splash,top,height,bottom:config.bottom});
  }

  function update(dt=0){
    if(disposed)return;
    elapsed+=Math.min(.06,Math.max(0,Number.isFinite(dt)?dt:0));
    for(const flow of flows){
      flow.water.visible=Boolean(flow.item.open);
      if(!flow.water.visible)continue;
      const pulse=1+Math.sin(elapsed*16)*.055;
      flow.stream.scale.x=pulse;flow.stream.scale.z=pulse;
      // 水滴端點留在水柱上下界內，固定取樣避免隨機結果難以重現。
      const margin=Math.min(.011,flow.height*.18);
      for(let n=0;n<flow.drops.length;n++){
        const phase=(elapsed*2.8+n/flow.drops.length)%1;
        flow.drops[n].position.y=flow.top-margin-phase*(flow.height-2*margin);
      }
      const spread=.88+.12*Math.sin(elapsed*11);
      flow.splash.scale.x=.017*spread;flow.splash.scale.z=.017*spread;
    }
  }

  function dispose(){
    if(disposed)return;disposed=true;
    for(const assembly of assemblies)assembly.removeFromParent();
    for(const flow of flows)flow.water.removeFromParent();
    waterMaterial.dispose();
    // 幾何與既有金屬材質由 ctx.helpers 的擁有者統一釋放。
  }

  return {items,update,dispose};
}
