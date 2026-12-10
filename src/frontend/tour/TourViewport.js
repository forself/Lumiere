import {DesignViewport} from '../designer/DesignViewport.js';
import {hitLabel} from '../designer/balloon-labels.js';
import * as THREE from '../../../node_modules/three/build/three.module.js';
import {outdoorSurface} from '../designer/outdoor.js';
import {tourHints,touchPrimary} from './tour-hints.js';
import {PhoneVR} from '../runtime/PhoneVR.js';
import {walkStart} from '../designer/walk.js';

// 一般手勢維持環繞、轉頭、平面平移與選取；只有明確啟用放置模式才送出放置點。
export class TourViewport extends DesignViewport{
 invalidate(){
  if(this.phoneEntering&&!this.phoneVR?.active)return;
  if(!this.headset?.ownsFrames)super.invalidate();
 }
 frame(now){
  if(this.headset?.ownsFrames){this.frameId=null;return;}
  if(this.phoneVR?.active){
   this.frameId=null;if(this.disposed||document.hidden||this.phoneBlurred)return;
   if(now-(this.phoneLastRender??-Infinity)<1000/60-.5){this.invalidate();return;}
   const dt=this.phoneLastTime===null?.016:Math.min(.05,Math.max(0,(now-this.phoneLastTime)/1000));this.phoneLastTime=now;this.phoneLastRender=now;this.phoneTravel=0;
   this.phoneVR.update(dt);if(!this.phoneVR.active||this.disposed)return;
   this.prepareSceneForXR(now);this.audio?.updateXR({position:this.camera.position,quaternion:this.camera.quaternion,travel:this.phoneTravel,visible:true});
   this.phoneVR.render();this.options.onWalkPosition?.(this.phoneBody);this.invalidate();return;
  }
  if(this.phoneEntering){this.frameId=null;return;}
  // 陀螺儀轉頭與其他導覽畫面同樣受 30 fps 上限。30 在 60／90／120 Hz 螢幕都能整除成等距畫格；
  // 實機（90 Hz）量測 24 fps 上限實得 22.5 fps，提高到 60 則只得 45 fps。
  const sensing=!!this.orientation?.apply(now);
  super.frame(now);
  // 手機轉動期間連續出畫格，不等個別感測事件，節奏才會固定；停下後即停止。
  if(sensing&&this.orientation.moving(now))this.invalidate();
 }
 // 頭顯以自己的相機繪製場景；在 VR 中開關門或換樓層後，仍需桌面畫格才會執行的幾何重建。
 // 頭顯中一律載入完整場景：自動細節是依桌面相機位置篩選家具，而頭顯畫格不會隨頭部位置重新篩選；
 // 頁面在 VR 中重設細節模式（例如開關門後的 syncViews）也不影響這裡。
 syncHeadsetScene(){
  const project=this.preview||this.project;if(!this.rebuild||!this.renderer||!project)return false;
  const interior=this.interiorMode,street=this.streetMode;this.interiorMode=this.streetMode='full';
  try{this.syncDesign(project);}finally{this.interiorMode=interior;this.streetMode=street;}
  return true;
 }
 // 觸控裝置的提示不提滾輪、滑鼠按鍵或鍵盤。
 setInputMode(touch){
  const hints=tourHints(touch);this.planHint=this.mode==='plan'?hints.planHint:null;
  if(this.canvas)this.canvas.title=this.mode==='scene'?hints.sceneTitle:hints.planTitle;
  this.invalidate();
 }
 destroy(){
  this.phoneSequence=(this.phoneSequence||0)+1;this.phoneEntering=false;this.phoneVR?.destroy();this.phoneVR=null;this.phoneDesktop=null;
  if(!this.headset){super.destroy();return;}
  // Three must finish detaching the XR framebuffer before disposing WebGL.
  const headset=this.headset;
  if(headset.disposed)return;
  if(!headset.session){headset.destroy();super.destroy();return;}
  headset.destroy().finally(()=>super.destroy());
 }
 resize(){
  if(this.headset?.ownsFrames)return;
  if(this.phoneVR?.active){this.phoneVR.resize();return;}
  const beforeWidth=this.width,beforeHeight=this.height;super.resize();
  if(this.mode==='plan'&&this.project&&this.width>1&&this.height>1&&(this.width!==beforeWidth||this.height!==beforeHeight))this.fit();
 }
 mount(container){
  const result=super.mount(container);this.canvas.setAttribute('aria-label',this.mode==='scene'?'3D 場景導覽，環繞檢視或自由走動':'2D 平面定位，雙擊地坪移動至該處');
  this.setInputMode(touchPrimary());
  if(this.mode==='scene'){
   this.on(window,'blur',()=>{this.phoneBlurred=true;this.phoneLastTime=null;this.phoneTravel=0;if(this.phoneVR?.active)this.audio?.updateXR({visible:false});});
   this.on(window,'focus',()=>{this.phoneBlurred=false;if(this.phoneVR?.active)this.invalidate();});
   this.on(document,'visibilitychange',()=>{this.phoneLastTime=null;this.phoneTravel=0;if(document.hidden&&this.phoneVR?.active)this.audio?.updateXR({visible:false});else if(this.phoneVR?.active)this.invalidate();});
  }
  return result;
 }
 getPhoneVRStatus(){return {...(this.phoneVR?.getStatus()||{active:false,pending:false,sensor:'idle',message:'手機 VR 不需要 WebXR；請使用支援感測器的手機或觸控模式。'}),pending:!!(this.phoneEntering||this.phoneEnterPromise)};}
 phoneStatusChanged(status){
  if(this.disposed)return;if(!status.active&&!status.pending&&!this.phoneEntering)this.finishPhoneVR();
  this.options.onPhoneVRChange?.(status);if(status.active)this.invalidate();
 }
 async enterPhoneVR(){
  if(this.disposed||this.mode!=='scene'||!this.building||!this.renderer||!this.headset||this.phoneEntering||this.phoneEnterPromise||this.phoneVR?.active)return false;
  if(this.headset.state!=='idle'){this.options.onMessage?.('請先退出頭顯 VR，再使用手機 VR。');return false;}
  const sequence=this.phoneSequence=(this.phoneSequence||0)+1;let request=null;this.phoneEntering=true;this.options.onPhoneVRChange?.(this.getPhoneVRStatus());
  try{
   const start=this.walk.active&&this.walk.body?{...this.walk.body}:walkStart(this.building,this.building.activeLevelId);
   const landing=this.headset.nativeLanding(new THREE.Vector3(start.x,start.y-1.65,start.z),1.65);if(!landing)throw new Error('目前沒有可安全站立的手機 VR 起點。');
   this.phoneDesktop={camera:this.camera.clone(false),controls:this.controls.enabled,target:this.controls.target.clone(),walking:this.walk.active,body:this.walk.body?{...this.walk.body}:null,yaw:this.walk.yaw,pitch:this.walk.pitch,reference:this.referenceCamera,interior:this.interiorMode,street:this.streetMode,orientationActive:!!this.orientation?.active};
   this.orientation?.disable();
   this.phoneBody={x:landing.x,y:landing.y+1.65,z:landing.z};this.phoneHome={...this.phoneBody};this.walk.active=false;this.walk.keys.clear();this.controls.enabled=false;this.referenceCamera=null;this.camera.clearViewOffset();
   this.camera.position.set(this.phoneBody.x,this.phoneBody.y,this.phoneBody.z);this.interiorMode=this.streetMode='full';this.cancelDrag();this.controls.enabled=false;cancelAnimationFrame(this.frameId);this.frameId=null;this.phoneLastTime=null;this.phoneLastRender=-Infinity;this.phoneBlurred=false;
   this.prepareSceneForXR(performance.now());
   if(!this.phoneVR)this.phoneVR=new PhoneVR({renderer:this.renderer,scene:this.scene,camera:this.camera,element:this.element,onMove:(direction,distance)=>this.movePhone(direction,distance),onTeleport:ray=>this.teleportPhone(ray),onInteract:ray=>this.interactPhone(ray),onAction:id=>this.phoneAction(id),onChange:status=>this.phoneStatusChanged(status)});
   request=this.phoneEnterPromise=this.phoneVR.enter();const accepted=await request;
   if(this.disposed||sequence!==this.phoneSequence)return false;
   if(!accepted||!this.phoneVR.active){this.finishPhoneVR();return false;}
   this.audio?.resetTravel();this.invalidate();return true;
  }catch(error){if(sequence===this.phoneSequence){this.phoneVR?.exit();if(!this.disposed)this.options.onMessage?.(error.message);this.finishPhoneVR();}return false;}
  finally{if(this.phoneEnterPromise===request)this.phoneEnterPromise=null;if(sequence===this.phoneSequence){this.phoneEntering=false;if(!this.disposed){if(!this.phoneVR?.active)this.finishPhoneVR();this.options.onPhoneVRChange?.(this.getPhoneVRStatus());}}}
 }
 exitPhoneVR(){this.phoneSequence=(this.phoneSequence||0)+1;this.phoneEntering=false;this.phoneEnterPromise=null;const active=!!(this.phoneVR?.active||this.phoneDesktop);this.phoneVR?.exit();this.finishPhoneVR();return active;}
 finishPhoneVR(){
  const previous=this.phoneDesktop;if(!previous)return;this.phoneDesktop=null;this.phoneTravel=0;this.phoneLastTime=null;
  this.camera.copy(previous.camera,false);this.controls.enabled=previous.controls;this.controls.target.copy(previous.target);this.walk.active=previous.walking;this.walk.body=previous.body;this.walk.yaw=previous.yaw;this.walk.pitch=previous.pitch;this.walk.last=0;this.walk.keys.clear();this.walk.feedback?.reset();this.referenceCamera=previous.reference;this.interiorMode=previous.interior;this.streetMode=previous.street;
  if(previous.orientationActive&&!this.disposed)this.orientation?.enable();
  this.audio?.resetTravel();if(!this.disposed){this.audio?.update();this.resize();this.invalidate();this.options.onPhoneVRChange?.(this.getPhoneVRStatus());}
 }
 movePhone(direction,distance){
  if(!this.phoneVR?.active||this.disposed||this.headset?.state!=='idle'||document.hidden||this.phoneBlurred||![direction?.x,direction?.y,direction?.z,distance].every(Number.isFinite)||Math.abs(direction.y)>1e-6||distance<=0)return false;
  const length=Math.hypot(direction.x,direction.z);if(length<1e-8)return false;const step=Math.min(.08,distance),before=this.phoneBody,next=this.headset.resolveMove(before,direction.x/length*step,direction.z/length*step);
  if(!next||![next.x,next.y,next.z].every(Number.isFinite)||Math.hypot(next.x-before.x,next.z-before.z)>step+1e-6||Math.abs(next.y-before.y)>.35||!this.headset.handHeadClearance({x:next.x,y:next.y-1.65,z:next.z},{x:before.x,y:before.y-1.65,z:before.z},1.65))return false;
  const travel=Math.hypot(next.x-before.x,next.z-before.z);this.phoneBody=next;this.camera.position.set(next.x,next.y,next.z);this.phoneTravel=(this.phoneTravel||0)+travel;return travel>1e-9;
 }
 teleportPhone(ray){
  if(!this.phoneVR?.active||this.disposed||document.hidden||this.phoneBlurred||this.headset?.state!=='idle')return false;
  const hit=this.headset.handSurface(ray),point=hit&&this.headset.nativeLanding(hit.point,1.65);if(!point)return false;
  this.phoneBody={x:point.x,y:point.y+1.65,z:point.z};this.camera.position.set(this.phoneBody.x,this.phoneBody.y,this.phoneBody.z);this.phoneTravel=0;this.audio?.resetTravel();return true;
 }
 interactPhone(ray){
  if(!this.phoneVR?.active||this.disposed||document.hidden||this.phoneBlurred||this.headset?.state!=='idle'||!ray?.origin?.isVector3||!ray?.direction?.isVector3)return false;
  this.design.group.updateWorldMatrix(true,true);const cast=new THREE.Raycaster(ray.origin,ray.direction,0,4.5),hit=cast.intersectObject(this.design.group,true).find(hit=>{if(!hit.object.isMesh||['vertex','label','opening-marker','annotation'].includes(hit.object.userData.kind))return false;for(let object=hit.object;object;object=object.parent)if(!object.visible)return false;return true;});
  if(!hit||!['door','window','object'].includes(hit.object.userData.kind))return false;let levelId=null;for(let object=hit.object;object;object=object.parent)if(object.userData.floorId){levelId=object.userData.floorId;break;}
  return this.options.onXRPick?.({...hit.object.userData,levelId,point:hit.point})===true;
 }
 phoneAction(id){
  if(!this.phoneVR?.active||this.disposed||document.hidden||this.phoneBlurred)return false;
  if(id==='home'){const point=this.headset.nativeLanding(new THREE.Vector3(this.phoneHome.x,this.phoneHome.y-1.65,this.phoneHome.z),1.65);if(!point)return false;this.phoneBody={x:point.x,y:point.y+1.65,z:point.z};this.camera.position.set(this.phoneBody.x,this.phoneBody.y,this.phoneBody.z);this.phoneTravel=0;this.audio?.resetTravel();return true;}
  if(id==='sound'){Promise.resolve(this.audio?.setEnabled(!this.audio?.getState?.().enabled)).catch(()=>{});return true;}return false;
 }
 pick(e){
  if(this.phoneVR?.active||this.phoneEntering)return null;
  if(this.mode!=='scene')return super.pick(e);if(!this.project)return null;
  const r=this.canvas.getBoundingClientRect(),ray=new THREE.Raycaster();this.camera.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),this.camera);
  const hits=ray.intersectObject(this.design?.group||new THREE.Group(),true).filter(h=>h.object.isMesh&&this.isVisible(h.object)&&(!h.object.userData.ignorePicking||this.coreHit(h.object)||this.placement&&h.object.userData.kind==='slab')),hit=hits.find(h=>h.object.userData.kind==='vertex')||hits[0];if(!hit)return null;
  let levelId=null;for(let object=hit.object;object;object=object.parent)if(object.userData.floorId){levelId=object.userData.floorId;break;}
  return {...(this.coreHit(hit.object)||(hit.object.userData.kind==='outdoor-ground'?{...hit.object.userData,kind:'object'}:hit.object.userData)),levelId,point:hit.point,normal:hit.face?.normal.clone().transformDirection(hit.object.matrixWorld)};
 }
 pointerDown(e){
  if(this.phoneVR?.active||this.phoneEntering)return;
  if(!this.project)return;this.pendingLabel=null;this.navigationPress={x:e.clientX,y:e.clientY,moved:false,button:e.button,placing:!!this.placement};
  if(e.button===0&&!this.placement){const r=this.canvas.getBoundingClientRect(),g=hitLabel(this.labelGroups||[],e.clientX-r.left,e.clientY-r.top);if(g){e.preventDefault();e.stopImmediatePropagation();this.pendingLabel={items:g.items,point:{x:e.clientX,y:e.clientY}};this.navigationPress=null;return;}}
  if(this.walk?.active){super.pointerDown(e);return;}
  if(this.mode==='plan'){
   e.preventDefault();e.stopImmediatePropagation();this.canvas.focus();
   if(e.button!==0){this.drag={type:'pan',start:{x:e.clientX,y:e.clientY},center:{...this.center}};this.canvas.setPointerCapture(e.pointerId);}
  }
 }
 pointerMove(e){
  if(this.phoneVR?.active||this.phoneEntering)return;
  if(this.navigationPress&&Math.hypot(e.clientX-this.navigationPress.x,e.clientY-this.navigationPress.y)>=4)this.navigationPress.moved=true;
  if(this.lookDrag&&this.walk?.active||this.drag?.type==='pan')super.pointerMove(e);
 }
 pointerUp(e){
  if(this.phoneVR?.active||this.phoneEntering)return;
  const press=this.navigationPress;this.navigationPress=null;
  if(this.lookDrag||this.drag?.type==='pan')super.pointerUp(e);
  if(press&&!press.moved&&press.button===0){if(press.placing){this.placementClickUntil=performance.now()+600;this.placeAtEvent(e);}else this.options.onPick?.(this.pick(e));}
 }
 placeAtEvent(e){
  if(this.mode==='plan'){const point=this.pointer(e);if(point)this.options.onPlace?.({...point,levelId:this.building.activeLevelId});return;}
  const hit=this.pick(e),level=this.building?.levels.find(l=>l.id===hit?.levelId)||this.building?.levels.find(l=>l.id===this.building.activeLevelId),object=level?.design.objects.find(o=>o.id===hit?.id);
  if(!hit?.point||hit.normal?.y<.65||!['room','slab'].includes(hit.kind)&&!(object&&outdoorSurface(object,hit.point)!==null)){this.options.onMessage?.('請點選可見地坪；牆面與家具表面不作為地坪放置點。');return;}
  this.options.onPlace?.({x:hit.point.x,y:hit.point.y,z:hit.point.z,levelId:level.id});
 }
 doubleClick(e){if(this.phoneVR?.active||this.phoneEntering)return;if(this.placement||performance.now()<(this.placementClickUntil||0)){e.preventDefault();e.stopImmediatePropagation();return;}super.doubleClick(e);}
 cancelDrag(){this.navigationPress=null;this.lookDrag=null;this.drag=null;this.preview=null;this.planPress=null;if(this.controls&&!this.walk?.active)this.controls.enabled=true;this.invalidate();}
}
