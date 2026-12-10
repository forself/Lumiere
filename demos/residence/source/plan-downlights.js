import {roomRects,solidWalls} from './plan-data.js';

// AI lighting-layout illustration, not an approved electrical / reflected-ceiling plan.
// Recessed fittings remain at the nominal 3.30m ceiling; no pendant or lowered ceiling.
// Returned y=3.28 is the light-emitter origin below the ceiling, not a hanging fixture.
export function buildDownlights({roof,m,cyl,roomLed,X,Z,D}) {
  const fixtures=[];
  const mainRooms=roomRects.filter(room=>room.label);
  const grid=(a,xFractions,pFractions)=>{
    const [x1,p1,x2,p2]=a;
    return pFractions.flatMap(fp=>xFractions.map(fx=>[x1+(x2-x1)*fx,p1+(p2-p1)*fp]));
  };
  const pad=.10/D(1);
  const inWall=(x,p)=>solidWalls.some(([,a])=>x>a[0]-pad&&x<a[2]+pad&&p>a[1]-pad&&p<a[3]+pad);

  for(const room of mainRooms){
    let points;
    if(['living','dining','child','master'].includes(room.id))points=grid(room.rect,[.36,.64],[.36,.64]);
    else if(room.id==='hall'){
      // The large room bounding box overlaps the study. The actual shared hall stops west of it.
      points=grid([1220,967,1944,1134],[.2,.5,.8],[.5]);
    }else if(room.id==='kitchen'){
      // East-side counter / stove have their own hood worklights; put fittings over the aisle.
      points=grid([1220,440,1356,944],[.5],[.25,.75]);
    }else if(room.id==='study'){
      // Respect the L-shaped west wall; centre the group in the main usable study rectangle.
      points=grid([2111,967,2474,1319],[.35,.65],[.5]);
    }else if(['game','dressing','master-bath'].includes(room.id))points=grid(room.rect,[.5],[.35,.65]);
    else points=grid(room.rect,[.5],[.5]);

    for(const [index,[px,py]] of points.entries()){
      if(inWall(px,py))throw new Error(`嵌燈位置碰到圖面實牆：${room.id} (${px}, ${py})`);
      const x=X(px),z=Z(py),label=`${room.label}中央嵌燈 ${index+1}`;
      // Thin concentric faces describe a white trim and dark anti-glare baffle.
      // The visible lip is only 3mm, with the body recessed into the existing ceiling.
      const rim=cyl(.08,.004,m.white,x,3.300,z,roof);
      const baffle=cyl(.063,.001,m.black,x,3.298,z,roof);
      const emitter=cyl(.038,.0004,roomLed?roomLed(room.id):m.led,x,3.2972,z,roof);
      for(const [part,suffix] of [[rim,'白色齊平外框'],[baffle,'深色防眩內圈'],[emitter,'發光面']]){
        part.name=label+'・'+suffix;part.userData.downlight=true;part.userData.roomId=room.id;
      }
      emitter.castShadow=false;
      fixtures.push({roomId:room.id,x,z,y:3.28,label});
    }
  }
  return fixtures;
}
