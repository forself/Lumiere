import * as THREE from '../../../node_modules/three/build/three.module.js';
import {XRHandInput} from './XRHandInput.js';
import {dynamicColliderOverlap} from './scene-collision.js';


const UP=new THREE.Vector3(0,1,0);
const headingOf=q=>{const f=new THREE.Vector3(0,0,-1).applyQuaternion(q);return Math.atan2(-f.x,-f.z);};
const finitePose=pose=>pose&&[pose.position.x,pose.position.y,pose.position.z,pose.orientation.x,pose.orientation.y,pose.orientation.z,pose.orientation.w].every(Number.isFinite);

// Quest 的 xr-standard 搖桿固定是 axes[2,3]；不把觸控板或未知映射當搖桿。
export function readXRStick(source){
  const pad=source?.gamepad;
  if(source?.targetRayMode!=='tracked-pointer'||pad?.mapping!=='xr-standard'||pad.axes?.length<4)return {x:0,y:0};
  let x=pad.axes[2],y=pad.axes[3];if(!Number.isFinite(x)||!Number.isFinite(y))return {x:0,y:0};
  const length=Math.hypot(x,y);if(length<=.2)return {x:0,y:0};
  const amount=(Math.min(1,length)-.2)/.8;x=x/length*amount;y=y/length*amount;
  return {x,y};
}

export function sweepVRMove(position,dx,dz,canStand){
  const p=position.clone();if(!Number.isFinite(dx)||!Number.isFinite(dz))return p;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.07));
  for(let i=0;i<steps;i++){
    if(canStand(p.x+dx/steps,p.z))p.x+=dx/steps;
    if(canStand(p.x,p.z+dz/steps))p.z+=dz/steps;
  }
  return p;
}

export function placeVRRig(rig,localPosition,localQuaternion,destination,heading,floorHeight=0){
  rig.rotation.set(0,heading-headingOf(localQuaternion),0);
  const offset=localPosition.clone().applyQuaternion(rig.quaternion);
  rig.position.set(destination.x-offset.x,Number.isFinite(floorHeight)?floorHeight:0,destination.z-offset.z);
  rig.updateMatrixWorld(true);
}

export function turnVRRig(rig,localPosition,angle){
  rig.updateMatrixWorld(true);const before=localPosition.clone().applyMatrix4(rig.matrixWorld);
  rig.rotation.y+=angle;rig.updateMatrixWorld(true);
  const after=localPosition.clone().applyMatrix4(rig.matrixWorld);
  rig.position.x+=before.x-after.x;rig.position.z+=before.z-after.z;rig.updateMatrixWorld(true);
}

/** WebXR 的頭部、控制器及裸手輸入共用場景地坪與碰撞。 */
export class SceneNavigation {
  constructor(host,{xrSystem=globalThis.navigator?.xr,secureContext=globalThis.isSecureContext,homeView=null}={}){
    this.host=host;this.homeView=homeView;this.manager=host.renderer.xr;this.xrSystem=xrSystem;this.secure=Boolean(secureContext);
    this.supported=false;this.presenting=false;this.pending=false;this.enterInFlight=false;this.disposed=false;this.message='正在檢查頭戴式 VR 支援';
    this.headWorld=new THREE.Vector3();this.localPosition=new THREE.Vector3();this.localQuaternion=new THREE.Quaternion();
    this.rig=new THREE.Group();this.rig.name='VR 地坪座標';this.resources=[];this.listeners=[];this.selectQueue=new Set();
    this.hands=new XRHandInput({scene:host.scene,getMenuItems:()=>this.handMenuItems(),onAction:id=>this.handAction(id),pickTeleport:ray=>this.pickHandTeleport(ray),onTeleport:point=>this.teleportHand(point),onMove:(direction,distance)=>this.moveHand(direction,distance)});
    this.ray=new THREE.Raycaster();this.ray.far=4.5;this.snapReady=true;this.needsCalibration=true;
    this.manager.enabled=true;this.manager.setReferenceSpaceType('local-floor');this.manager.setFramebufferScaleFactor(.8);this.manager.setFoveation(1);
    this.controllers=[0,1].map(index=>{
      const controller=this.manager.getController(index);this.rig.add(controller);
      const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,-1)]);
      const material=new THREE.LineBasicMaterial({color:0xb4c7bb});const beam=new THREE.Line(geometry,material);beam.scale.z=3;controller.add(beam);
      const tipGeometry=new THREE.SphereGeometry(.012,8,6),tipMaterial=new THREE.MeshBasicMaterial({color:0xffdda1});
      const tip=new THREE.Mesh(tipGeometry,tipMaterial);tip.visible=false;controller.add(tip);
      this.resources.push(geometry,material,tipGeometry,tipMaterial);
      const item={controller,beam,tip,source:null};
      this.listen(controller,'connected',event=>{item.source=event.data;});
      this.listen(controller,'disconnected',()=>{item.source=null;beam.visible=false;tip.visible=false;this.selectQueue.delete(index);});
      this.listen(controller,'selectstart',()=>{if(this.presenting&&!item.source?.hand)this.selectQueue.add(index);});
      this.listen(controller,'squeezestart',()=>{if(this.presenting&&!item.source?.hand)this.homeRequested=true;});
      return item;
    });
    const maskGeometry=new THREE.SphereGeometry(.3,16,10),maskMaterial=new THREE.MeshBasicMaterial({color:0x080a09,side:THREE.BackSide,depthTest:false,depthWrite:false});
    this.mask=new THREE.Mesh(maskGeometry,maskMaterial);this.mask.name='VR 越界視野遮罩';this.mask.renderOrder=10000;this.mask.frustumCulled=false;this.mask.visible=false;
    this.resources.push(maskGeometry,maskMaterial);
    this.listen(this.manager,'sessionend',()=>this.finish());
    this.deviceChange=()=>{if(!this.presenting&&!this.pending&&!this.enterInFlight)this.detect();};
    this.xrSystem?.addEventListener?.('devicechange',this.deviceChange);
    this.detect();
  }

  listen(target,type,callback){target.addEventListener(type,callback);this.listeners.push(()=>target.removeEventListener(type,callback));}
  getStatus(){return {supported:this.supported,secure:this.secure,presenting:this.presenting,pending:this.pending||this.enterInFlight,message:this.message};}
  emit(){if(!this.disposed)this.host.options?.onVRChange?.(this.getStatus());}

  async detect(){
    if(this.disposed)return false;
    if(!this.secure){this.message='VR 需要 HTTPS；請在 Meta Quest 瀏覽器開啟安全網址。';this.supported=false;this.emit();return false;}
    if(!this.xrSystem?.isSessionSupported){this.message='此瀏覽器未提供頭戴式 VR；一般空間導覽仍可使用。';this.supported=false;this.emit();return false;}
    try{const supported=await this.xrSystem.isSessionSupported('immersive-vr');if(this.disposed)return false;this.supported=Boolean(supported);this.message=supported?'可使用控制器或裝置支援的裸手追蹤進入 VR':'未偵測到可用的頭戴式 VR；請使用 Meta Quest 瀏覽器。';}
    catch{if(this.disposed)return false;this.supported=false;this.message='無法確認 VR 支援，請檢查瀏覽器權限。';}
    this.emit();return this.supported;
  }

  async enter(){
    if(this.disposed||this.pending||this.enterInFlight||this.presenting||this.host.phoneVR?.active||this.host.phoneVR?.pending||this.host.phoneSnapshot||!this.secure||!this.supported)return false;
    this.enterInFlight=true;this.pending=true;this.message='正在連接頭戴式 VR';this.emit();let session;
    try{
      // 必須直接承接使用者點擊，不在 requestSession 前插入 await。
      session=await this.xrSystem.requestSession('immersive-vr',{requiredFeatures:['local-floor'],optionalFeatures:['hand-tracking']});
      if(this.disposed){await session.end();return false;}
      this.session=session;this.snapshot=this.host.prepareVR();
      this.destination=this.snapshot.position.clone();this.heading=this.snapshot.yaw;this.needsCalibration=true;this.snapReady=true;this.sticksArmed=true;this.homeRequested=false;
      this.rig.position.set(0,0,0);this.rig.rotation.set(0,0,0);this.host.scene.add(this.rig);
      const camera=this.host.perspectiveCamera;this.rig.add(camera);camera.position.set(0,0,0);camera.quaternion.identity();camera.add(this.mask);this.mask.visible=true;
      await this.manager.setSession(session);
      if(this.disposed||this.session!==session)return false;
      this.referenceSpace=this.manager.getReferenceSpace();
      this.resetReference=()=>{this.destination=(this.lastSafe||this.snapshot.position).clone();this.heading=this.worldHeading??this.snapshot.yaw;this.needsCalibration=true;this.selectQueue.clear();this.hands?.reset();};
      this.referenceSpace?.addEventListener('reset',this.resetReference);
      this.presenting=true;this.pending=false;this.message='VR：張掌開選單、握拳停留 3 秒選取、拳指地坪定位、食指指向行走；亦支援控制器';this.emit();return true;
    }catch(error){
      if(session){try{await session.end();}catch{ /* 結束中的工作階段無須再次中斷。 */ }}
      this.finish(false);
      if(!this.disposed){this.message=error?.name==='NotAllowedError'?'未取得 VR 授權；可再次點選進入 VR。':error?.name==='NotSupportedError'?'設備未提供所需的 local-floor 追蹤，請使用 Meta Quest 瀏覽器。':error?.name==='SceneNavigationError'?error.message:'VR 連線未完成，請重試。';this.emit();}
      return false;
    }finally{this.enterInFlight=false;this.pending=false;this.emit();}
  }

  async exit(){
    if(!this.session||this.pending)return false;
    this.pending=true;this.message='正在退出 VR';this.emit();
    try{await this.session.end();return true;}
    catch{this.pending=false;this.message='VR 尚未結束，請使用頭盔系統選單退出。';this.emit();return false;}
  }

  finish(notify=true){
    this.hands?.reset();
    this.referenceSpace?.removeEventListener('reset',this.resetReference);this.referenceSpace=null;
    const snapshot=this.snapshot;this.snapshot=null;this.session=null;this.presenting=false;this.pending=false;this.lastSafe=null;this.selectQueue.clear();
    this.mask.removeFromParent();this.mask.visible=false;this.host.perspectiveCamera.removeFromParent();this.rig.removeFromParent();
    for(const item of this.controllers){item.tip.visible=false;item.beam.visible=false;item.source=null;}
    if(snapshot&&!this.disposed)this.host.restoreVR(snapshot);
    this.message=this.supported?'可使用控制器或裝置支援的裸手追蹤進入 VR':'未偵測到可用的頭戴式 VR';if(notify)this.emit();
  }

  handMenuItems(){return [{id:'home',label:'回到起點'},{id:'left',label:'左轉 30°'},{id:'right',label:'右轉 30°'},{id:'sound',label:this.host.getSoundState?.().enabled?'關閉音效':'開啟音效'},{id:'close',label:'關閉選單'},{id:'exit',label:'退出 VR'}];}
  handAction(id){
    if(!this.presenting||this.session?.visibilityState!=='visible'||!this.host.canStand(this.headWorld.x,this.headWorld.z,this.headWorld.y))return false;
    if(id==='home'){
      const home=this.host.getHomeView?.()||this.homeView||{position:this.snapshot?.position?.toArray()};
      if(!Array.isArray(home.position)||!home.position.every(Number.isFinite))return false;
      const [x,y,z]=home.position,floor=this.host.floorAt?.(x,z,y);
      if(!this.canOccupyHand(x,z,floor))return false;
      this.homeRequested=true;return true;
    }
    if(id==='left'||id==='right'){turnVRRig(this.rig,this.localPosition,id==='left'?Math.PI/6:-Math.PI/6);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);return true;}
    if(id==='sound'){Promise.resolve(this.host.setSoundEnabled?.(!this.host.getSoundState?.().enabled)).catch(()=>{});return true;}
    if(id==='exit'){this.exit();return true;}
    return id==='close';
  }
  canOccupyHand(x,z,floor){
    if(!Number.isFinite(floor))return false;
    const headY=floor+this.localPosition.y;
    if(!this.host.canStand(x,z,headY)||this.host.isHeadPoseSafe?.(new THREE.Vector3(x,headY,z))===false)return false;
    // Desktop body clearance uses a nominal eye height. A tracked user's head
    // can be higher, so also test registered overhead obstacles at that height.
    for(const collider of this.host.interior?.colliders||[]){
      if(collider.active===false||x<=collider.minX-.18||x>=collider.maxX+.18||z<=collider.minZ-.18||z>=collider.maxZ+.18)continue;
      const dynamic=dynamicColliderOverlap(this.host.interior,collider,x,z,{radius:.18,minY:floor+.08,maxY:headY+.12});if(dynamic!==null){if(dynamic)return false;continue;}
      const height=this.host.collisionHeights?.get(collider.entityId);
      if(height&&height.max>floor+.08&&height.min<headY+.12)return false;
    }
    for(const [dx,dz] of [[-.18,0],[.18,0],[0,-.18],[0,.18]]){
      const support=this.host.floorAt?.(x+dx,z+dz,floor+1.65);
      if(!Number.isFinite(support)||Math.abs(support-floor)>.35)return false;
    }
    return true;
  }
  pickHandTeleport(ray){
    if(!this.presenting||!this.host.interior?.group||!ray?.origin||!ray?.direction)return null;
    const cast=new THREE.Raycaster(ray.origin,ray.direction,0,20),visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return true;};
    const hit=cast.intersectObject(this.host.interior.group,true).find(item=>item.object.isMesh&&visible(item.object));
    if(!hit?.face)return null;
    const floors=new Set(this.host.interior.floors||[]);let isFloor=false;
    for(let node=hit.object;node;node=node.parent)if(floors.has(node)){isFloor=true;break;}
    if(!isFloor)return null;
    const normal=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld));
    if(normal.y<.65)return null;
    const point=hit.point,floor=this.host.floorAt?.(point.x,point.z,point.y+1.65);
    if(!Number.isFinite(floor)||Math.abs(floor-point.y)>.08||!this.canOccupyHand(point.x,point.z,floor))return null;
    return new THREE.Vector3(point.x,floor,point.z);
  }
  teleportHand(point){
    if(!this.presenting||this.session?.visibilityState!=='visible'||!point||![point.x,point.y,point.z].every(Number.isFinite))return false;
    const floor=this.host.floorAt?.(point.x,point.z,point.y+1.65);
    if(!Number.isFinite(floor)||Math.abs(floor-point.y)>.08||!this.canOccupyHand(point.x,point.z,floor))return false;
    this.rig.updateMatrixWorld(true);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);
    this.rig.position.x+=point.x-this.headWorld.x;this.rig.position.z+=point.z-this.headWorld.z;this.rig.position.y=floor;this.rig.updateMatrixWorld(true);
    this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);this.lastSafe=this.headWorld.clone();this.host.soundTravel=0;this.selectQueue.clear();return true;
  }
  moveHand(direction,distance){
    if(!this.presenting||this.session?.visibilityState!=='visible'||!Number.isFinite(distance)||distance<=0||![direction?.x,direction?.z].every(Number.isFinite))return false;
    const length=Math.hypot(direction.x,direction.z);if(length<.1||!this.host.canStand(this.headWorld.x,this.headWorld.z,this.headWorld.y))return false;
    const step=Math.min(.04,distance),floor=this.host.floorAt?.(this.headWorld.x,this.headWorld.z,this.headWorld.y);
    const next=sweepVRMove(this.headWorld,direction.x/length*step,direction.z/length*step,(x,z)=>{
      const nextFloor=this.host.floorAt?.(x,z,this.headWorld.y);
      return Number.isFinite(floor)&&Number.isFinite(nextFloor)&&Math.abs(nextFloor-floor)<.35&&this.canOccupyHand(x,z,nextFloor);
    });
    const nextFloor=this.host.floorAt?.(next.x,next.z,this.headWorld.y),travel=Math.hypot(next.x-this.headWorld.x,next.z-this.headWorld.z);
    if(!Number.isFinite(nextFloor)||travel===0)return false;
    this.rig.position.x+=next.x-this.headWorld.x;this.rig.position.z+=next.z-this.headWorld.z;this.rig.position.y+=nextFloor-floor;this.rig.updateMatrixWorld(true);
    this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);this.lastSafe=this.headWorld.clone();this.host.addSoundTravel?.(travel,this.headWorld);return true;
  }

  update(dt,frame){
    if(!this.presenting||!this.session)return;
    const visible=this.session.visibilityState==='visible';
    let pose;try{pose=frame?.getViewerPose(this.referenceSpace)?.transform;}catch{pose=null;}
    if(!visible||!finitePose(pose)){
      this.mask.visible=true;this.selectQueue.clear();this.snapReady=false;this.sticksArmed=false;this.hands?.reset();for(const item of this.controllers){item.beam.visible=false;item.tip.visible=false;}return;
    }
    this.localPosition.set(pose.position.x,pose.position.y,pose.position.z);
    this.localQuaternion.set(pose.orientation.x,pose.orientation.y,pose.orientation.z,pose.orientation.w);
    if(this.homeRequested){
      const home=this.host.getHomeView?.()||this.homeView||{position:this.snapshot.position.toArray(),yaw:this.snapshot.yaw};
      this.destination=new THREE.Vector3(...home.position);
      if(home.target){const target=new THREE.Vector3(...home.target).sub(this.destination);this.heading=Math.atan2(-target.x,-target.z);}else this.heading=home.yaw??this.snapshot.yaw;
      this.needsCalibration=true;this.homeRequested=false;this.sticksArmed=false;this.selectQueue.clear();
    }
    if(this.needsCalibration){placeVRRig(this.rig,this.localPosition,this.localQuaternion,this.destination,this.heading,this.host.floorAt?.(this.destination.x,this.destination.z,this.destination.y));this.needsCalibration=false;}
    this.rig.updateMatrixWorld(true);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);
    let safe=this.host.canStand(this.headWorld.x,this.headWorld.z,this.headWorld.y)&&(this.host.isHeadPoseSafe?.(this.headWorld)??this.headWorld.y>.15);
    const sources=Array.from(this.session.inputSources||[]);
    const handState=this.hands?.update({dt,frame,referenceSpace:this.referenceSpace,session:this.session,rig:this.rig,headPosition:this.headWorld,headQuaternion:this.rig.quaternion.clone().multiply(this.localQuaternion),safe});
    if(!this.presenting||!this.session)return;
    const left=readXRStick(sources.find(source=>!source.hand&&source.handedness==='left'));
    const right=readXRStick(sources.find(source=>!source.hand&&source.handedness==='right'));
    if(handState?.active)this.sticksArmed=false;
    if(!handState?.active&&!this.sticksArmed&&Math.hypot(left.x,left.y)===0&&Math.hypot(right.x,right.y)===0)this.sticksArmed=true;
    if(!this.sticksArmed){left.x=0;left.y=0;right.x=0;right.y=0;}
    if(Math.abs(right.x)<.25)this.snapReady=true;
    if(safe&&this.snapReady&&Math.abs(right.x)>.65){turnVRRig(this.rig,this.localPosition,-Math.sign(right.x)*Math.PI/6);this.snapReady=false;}
    const worldQuaternion=this.rig.quaternion.clone().multiply(this.localQuaternion);this.worldHeading=headingOf(worldQuaternion);
    if(safe){
      const step=Math.min(.05,Math.max(0,Number.isFinite(dt)?dt:0))*1.2,c=Math.cos(this.worldHeading),s=Math.sin(this.worldHeading);
      const floor=this.host.floorAt?.(this.headWorld.x,this.headWorld.z,this.headWorld.y);
      const next=sweepVRMove(this.headWorld,(c*left.x+s*left.y)*step,(-s*left.x+c*left.y)*step,(x,z)=>{
        if(!this.host.canStand(x,z,this.headWorld.y))return false;
        if(!this.host.floorAt)return true;
        const nextFloor=this.host.floorAt(x,z,this.headWorld.y);return Number.isFinite(floor)&&Number.isFinite(nextFloor)&&Math.abs(nextFloor-floor)<.35;
      });
      const nextFloor=this.host.floorAt?.(next.x,next.z,this.headWorld.y);
      if(Number.isFinite(floor)&&Number.isFinite(nextFloor)){this.rig.position.y+=nextFloor-floor;next.y+=nextFloor-floor;}
      this.host.addSoundTravel?.(Math.hypot(next.x-this.headWorld.x,next.z-this.headWorld.z),next);
      this.rig.position.x+=next.x-this.headWorld.x;this.rig.position.z+=next.z-this.headWorld.z;this.headWorld.copy(next);this.rig.updateMatrixWorld(true);this.lastSafe=this.headWorld.clone();
    }
    this.mask.visible=!safe;
    for(const [index,item] of this.controllers.entries()){
      const tracked=!item.source?.hand&&item.source?.targetRayMode==='tracked-pointer'&&item.controller.visible;
      item.beam.visible=Boolean(tracked&&safe);item.tip.visible=false;
      if(!tracked||!safe)continue;
      item.controller.updateWorldMatrix(true,false);
      this.ray.ray.origin.setFromMatrixPosition(item.controller.matrixWorld);
      this.ray.ray.direction.set(0,0,-1).transformDirection(item.controller.matrixWorld);
      const hit=this.host.pickRayHit(this.ray),id=hit?.object.userData.interactionId;
      const distance=Math.min(4.5,hit?.distance??3);item.beam.scale.z=distance;item.beam.material.color.set(id?0xffdda1:0xb4c7bb);
      if(id){item.tip.visible=true;item.tip.position.set(0,0,-distance);if(this.selectQueue.has(index))this.host.activateObject(id);}
    }
    this.selectQueue.clear();
  }

  destroy(){
    if(this.disposed)return;this.disposed=true;
    this.xrSystem?.removeEventListener?.('devicechange',this.deviceChange);
    const session=this.session;this.finish(false);
    this.hands?.destroy();
    this.listeners.forEach(remove=>remove());this.listeners=[];
    this.resources.forEach(resource=>resource.dispose());this.resources=[];
    if(session)session.end().catch(()=>{});
  }
}
