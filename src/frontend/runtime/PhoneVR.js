import * as THREE from '../../../node_modules/three/build/three.module.js';
import {PhoneCameraHands} from './PhoneCameraHands.js';
import {PhoneHandNavigation} from './PhoneHandNavigation.js';
import {PhoneHandPreview} from './PhoneHandPreview.js';
import {PhoneGazeMove} from './PhoneGazeMove.js';

const UP=new THREE.Vector3(0,1,0),FORWARD=new THREE.Vector3(0,0,-1);
const clamp=(n,min,max)=>THREE.MathUtils.clamp(n,min,max);
const finiteOrientation=e=>e&&[e.alpha,e.beta,e.gamma].every(Number.isFinite);
const heading=q=>{const f=FORWARD.clone().applyQuaternion(q);return Math.atan2(-f.x,-f.z);};

// Device coordinates remain portrait-based when screen orientation changes.
// This converts the W3C Z-X'-Y'' sensor rotation to a Three camera (-Z forward).
export function phoneOrientationQuaternion(alpha,beta,gamma,screenAngle=0){
 if(![alpha,beta,gamma,screenAngle].every(Number.isFinite))return null;
 const d=THREE.MathUtils.DEG2RAD;
 return new THREE.Quaternion().setFromEuler(new THREE.Euler(beta*d,alpha*d,-gamma*d,'YXZ'))
  .multiply(new THREE.Quaternion(-Math.SQRT1_2,0,0,Math.SQRT1_2))
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-screenAngle*d)).normalize();
}

class PhoneMenu {
 constructor(scene,document){this.scene=scene;this.document=document;this.group=new THREE.Group();this.group.name='手機 VR 凝視選單';this.group.userData.phoneVRUI=true;this.group.visible=false;scene.add(this.group);this.resources=[];this.rects=[];this.signature='';}
 build(items,title){
  const signature=JSON.stringify([items,title]);if(signature===this.signature)return;this.signature=signature;this.resources.forEach(r=>r.dispose());this.resources=[];this.group.clear();
  const width=1.54,height=1.03,row=.165,gap=.025,pad=.055,cell=(width-pad*2-gap)/2;
  this.width=width;this.height=height;this.rects=items.map((item,i)=>({...item,x:-width/2+pad+(i%2)*(cell+gap),y:height/2-.22-Math.floor(i/2)*(row+gap)-row,width:cell,height:row}));
  let canvas,ctx;try{canvas=this.document?.createElement?.('canvas');if(canvas){canvas.width=1400;canvas.height=936;ctx=canvas.getContext?.('2d');}}catch{}
  let texture;
  if(ctx){const sx=canvas.width/width,sy=canvas.height/height;ctx.fillStyle='#13242e';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#ffffff';ctx.font='bold 35px "Microsoft JhengHei",sans-serif';ctx.fillText(title,canvas.width/2,.105*sy);
   for(const r of this.rects){const x=(r.x+width/2)*sx,y=(height/2-r.y-r.height)*sy,w=r.width*sx,h=r.height*sy;ctx.fillStyle=r.id==='exit'?'#693b38':'#264658';ctx.fillRect(x,y,w,h);ctx.fillStyle='#ffffff';ctx.font='30px "Microsoft JhengHei",sans-serif';ctx.fillText(r.label,x+w/2,y+h/2,w-20);}
   texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  }else{texture=new THREE.DataTexture(new Uint8Array([19,36,46,255]),1,1);texture.needsUpdate=true;}
  const geometry=new THREE.PlaneGeometry(width,height),material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,transparent:true,opacity:1,depthTest:false,depthWrite:false,toneMapped:false});this.panel=new THREE.Mesh(geometry,material);this.panel.renderOrder=1000;this.group.add(this.panel);this.resources.push(texture,geometry,material);
  const pg=new THREE.PlaneGeometry(1,.015),pm=new THREE.MeshBasicMaterial({color:0xffd56b,transparent:true,opacity:1,depthTest:false,depthWrite:false,toneMapped:false});this.progress=new THREE.Mesh(pg,pm);this.progress.renderOrder=1001;this.progress.visible=false;this.group.add(this.progress);this.resources.push(pg,pm);
 }
 show(items,title,position,quaternion){this.build(items,title);this.scene.updateWorldMatrix(true,false);this.group.position.copy(position);this.group.quaternion.copy(quaternion);if(this.group.parent){this.group.parent.worldToLocal(this.group.position);this.group.quaternion.premultiply(this.group.parent.getWorldQuaternion(new THREE.Quaternion()).invert());}this.group.visible=true;this.group.updateWorldMatrix(true,true);this.setProgress(null,0);}
 hit(ray){if(!this.group.visible)return null;this.group.updateWorldMatrix(true,false);const local=ray.clone().applyMatrix4(this.group.matrixWorld.clone().invert()),p=local.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-.012),new THREE.Vector3());if(!p||Math.abs(p.x)>this.width/2||Math.abs(p.y)>this.height/2)return null;return {id:this.rects.find(r=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height)?.id||null,point:p.applyMatrix4(this.group.matrixWorld)};}
 setProgress(id,amount){const r=this.rects.find(r=>r.id===id);if(!this.progress)return;this.progress.visible=!!r&&amount>0;if(r){const a=clamp(amount,0,1);this.progress.scale.x=r.width*a;this.progress.position.set(r.x+r.width*a/2,r.y+.012,.025);}}
 hide(){this.group.visible=false;this.setProgress(null,0);}
 destroy(){this.hide();this.group.removeFromParent();this.resources.forEach(r=>r.dispose());this.resources=[];this.group.clear();}
}

/**
 * Phone viewer, not WebXR: true two-eye cameras with orientation-only tracking.
 * Viewer optics vary. Distortion defaults OFF; optional coefficients require
 * calibration for the actual lens/screen. This is not 6DoF or hand tracking.
 * Owns no RAF. Host resolves all movement/teleport/interaction and calls
 * update(dt), then render(). Camera positions remain authoritative in the host.
 */
export class PhoneVR {
 constructor(host={}){
  this.host=host;this.renderer=host.renderer;this.scene=host.scene;this.camera=host.camera;this.element=host.element||host.renderer?.domElement;
  const env=host.environment||{};this.window=env.window||globalThis.window;this.document=env.document||globalThis.document;this.screen=env.screen||globalThis.screen;this.Orientation=env.DeviceOrientationEvent||this.window?.DeviceOrientationEvent||globalThis.DeviceOrientationEvent;this.Motion=env.DeviceMotionEvent||this.window?.DeviceMotionEvent||globalThis.DeviceMotionEvent;
  this.now=env.now||(()=>globalThis.performance?.now?.()||Date.now());this.setTimer=env.setTimeout||((fn,ms)=>globalThis.setTimeout(fn,ms));this.clearTimer=env.clearTimeout||(id=>globalThis.clearTimeout(id));
  this.active=false;this.pending=false;this.destroyed=false;this.sensor='idle';this.message='手機 VR 尚未啟動';this.mode='gyro';this.ipd=.064;this.fov=75;this.walking=false;this.actionMode=null;this.listeners=[];this.token=0;this.sensorTimeout=1500;this.waitTimeout=4000;this.resources=[];this.ray=new THREE.Ray();this.sensorQuaternion=new THREE.Quaternion();this.worldQuaternion=new THREE.Quaternion();this.baseYaw=0;this.yawOffset=0;this.touchYaw=0;this.touchPitch=0;this.lastSensorAt=-Infinity;this.menuPage='main';this.distortion={enabled:false,k1:0,k2:0,centerX:.5,centerY:.5};this.stereo=new THREE.StereoCamera();this.stereo.eyeSep=this.ipd;
  this.cameraHandsEnabled=false;this.cameraFacing='environment';this.handStatus={state:'idle',message:'相機手勢尚未啟用'};
  this.motionPermission='idle';this.motionTimeout=400;this.motionStillRate=.1;this.motionMaxAngle=.5;this.resetMotionEvidence();
  this.handNavigation=new PhoneHandNavigation({now:this.now,onPalm:()=>this.openMenu(),onAction:id=>this.perform(id),onProgress:(id,value)=>this.menu?.setProgress(id,value),onTeleport:ray=>this.call(this.actionMode==='interact'?this.host.onInteract:this.host.onTeleport,ray),onMove:(direction,distance)=>this.call(this.host.onMove,direction,distance)});
  // Geometry/DOM are allocated on enter; creating a viewer has no scene effects.
 }
 getStatus(){return {active:this.active,pending:this.pending,sensor:this.sensor,mode:this.mode,message:this.message,walking:this.walking,actionMode:this.actionMode,ipd:this.ipd,fov:this.fov,distortion:{...this.distortion},menuOpen:!!this.menu?.group.visible,motion:{permission:this.motionPermission,stationaryHeartbeat:this.sensor==='ready'&&this.now()-this.lastSensorAt>this.sensorTimeout&&this.orientationFresh(this.now())},cameraHands:{enabled:this.cameraHandsEnabled,facingMode:this.cameraFacing,...this.handStatus,previewOpen:!!this.handPreview?.visible}};}
 emit(){this.updateHUD();try{this.host.onChange?.(this.getStatus());}catch{}}
 listen(target,type,fn,options){target?.addEventListener?.(type,fn,options);this.listeners.push([target,type,fn,options]);}
 screenAngle(){return Number.isFinite(this.screen?.orientation?.angle)?this.screen.orientation.angle:Number.isFinite(this.window?.orientation)?this.window.orientation:0;}
 isHidden(){return !!this.document?.hidden;}
 stop(){this.walking=false;this.touchHold=false;this.touch=null;this.actionMode=null;this.dwell=null;this.dwellTime=0;this.dwellFired=false;this.fixation=null;this.menu?.setProgress(null,0);this.gazeMove?.stop({hide:true});}
 async enter(){
  if(this.destroyed||this.active||this.pending)return false;
  if(!this.renderer||!this.scene||!this.camera?.isPerspectiveCamera){this.message='手機 VR 需要透視相機與可用場景';this.emit();return false;}
  if(this.renderer.xr?.isPresenting){this.message='請先離開頭戴式 VR';this.emit();return false;}
  this.pending=true;this.sensor='permission';this.message='正在準備手機 VR 與方向感測權限';const token=++this.token;this.snapshot=this.capture();this.baseYaw=heading(this.camera.getWorldQuaternion(new THREE.Quaternion()));this.entryYaw=this.baseYaw;this.focused=true;this.enteredFullscreen=false;this.blockedGaze=null;this.emit();
  // Invoke all user-activation APIs before any await. Their refusal is reported;
  // fullscreen/orientation lock are optional enhancements, not claimed successes.
  let permission;try{permission=this.Orientation?.requestPermission?this.Orientation.requestPermission():Promise.resolve(this.Orientation?'granted':'unavailable');}catch(error){permission=Promise.reject(error);}
  this.motionPermission=this.Motion?.requestPermission?'requesting':this.Motion?'available':'unavailable';let motionPermission;
  try{motionPermission=this.Motion?.requestPermission?this.Motion.requestPermission():Promise.resolve(this.motionPermission);}catch(error){motionPermission=Promise.reject(error);}
  // Optional motion consent is invoked in the same user activation, but cannot
  // block orientation entry or turn a denied heartbeat into a ready sensor.
  Promise.resolve(motionPermission).then(result=>{if(token===this.token&&!this.destroyed&&(this.pending||this.active)){this.motionPermission=['granted','available','unavailable'].includes(result)?result:'denied';if(this.active)this.emit();}},()=>{if(token===this.token&&!this.destroyed&&(this.pending||this.active)){this.motionPermission='denied';this.resetMotionEvidence();if(this.active)this.emit();}});
  let permissionTimer,cancelEnter;const permissionDeadline=new Promise(resolve=>{permissionTimer=this.setTimer(()=>resolve('timeout'),12000);});this.permissionTimer=permissionTimer;
  const cancelled=new Promise(resolve=>{cancelEnter=()=>resolve('cancelled');});this.cancelEnter=cancelEnter;
  const fullElement=this.element?.requestFullscreen?this.element:this.renderer.domElement;
  let fullscreen;try{fullscreen=this.document?.fullscreenElement?Promise.resolve():fullElement?.requestFullscreen?.();}catch{}
  const existingFullscreen=this.snapshot.fullscreenElement;this.fullscreenDenied=false;this.landscapeDenied=false;
  const lockLandscape=()=>{let lock;try{lock=this.screen?.orientation?.lock?.('landscape');}catch{this.landscapeDenied=true;return;}Promise.resolve(lock).then(()=>{if(token!==this.token){if(!this.active&&!this.pending)try{this.screen?.orientation?.unlock?.();}catch{}}else{this.landscapeDenied=false;}}).catch(()=>{if(token===this.token){this.landscapeDenied=true;if(this.active)this.emit();}});};
  this.fullscreenRequest=Promise.resolve(fullscreen).then(()=>{if(token!==this.token){if(!this.active&&!this.pending&&!existingFullscreen&&this.document?.fullscreenElement===fullElement)try{Promise.resolve(this.document.exitFullscreen?.()).catch(()=>{});}catch{}}else if(this.document?.fullscreenElement===fullElement){this.enteredFullscreen=true;lockLandscape();if(this.active)this.resize();}}).catch(()=>{if(token===this.token){this.fullscreenDenied=true;if(this.active)this.emit();}});
  lockLandscape();
  let result;try{result=await Promise.race([permission,permissionDeadline,cancelled]);}catch{result='denied';}this.clearTimer(permissionTimer);
  if(this.destroyed||token!==this.token||!this.pending)return false;
  this.permissionTimer=null;this.cancelEnter=null;
  this.pending=false;this.active=true;this.walking=false;this.touchYaw=this.baseYaw;this.touchPitch=0;this.sensorSample=null;this.lastSensorAt=-Infinity;this.resetMotionEvidence();this.sensorCalibration=true;this.mode=result==='granted'?'gyro':'touch';this.sensor=result==='granted'?'waiting':result==='unavailable'?'unavailable':'denied';this.enteredAt=this.now();
  if(result==='timeout')this.sensor='timeout';
  this.message=result==='granted'?'等待有效方向感測資料；可改用觸控模式':result==='unavailable'?'沒有方向感測 API，使用觸控拖曳模式':result==='timeout'?'方向感測授權等待逾時，使用觸控模式':'方向感測未授權，使用觸控拖曳模式';
  try{if(this.renderer.xr)this.renderer.xr.enabled=false;this.createUI();this.installInput();this.resize();this.openMenu();this.emit();return true;}catch(error){this.exit();this.message='手機 VR 無法啟動：'+String(error?.message||error);this.emit();return false;}
 }
 capture(){const r=this.renderer,c=this.camera;return {position:c.position.clone(),quaternion:c.quaternion.clone(),scale:c.scale.clone(),fov:c.fov,aspect:c.aspect,zoom:c.zoom,focus:c.focus,near:c.near,far:c.far,touchAction:r.domElement?.style?.touchAction,view:c.view?{...c.view}:null,projection:c.projectionMatrix.clone(),projectionInverse:c.projectionMatrixInverse.clone(),size:r.getSize?.(new THREE.Vector2()),viewport:r.getViewport?.(new THREE.Vector4()),scissor:r.getScissor?.(new THREE.Vector4()),scissorTest:r.getScissorTest?.(),target:r.getRenderTarget?.()||null,autoClear:r.autoClear,xrEnabled:r.xr?.enabled,fullscreenElement:this.document?.fullscreenElement||null};}
 createUI(){
  this.menu=new PhoneMenu(this.scene,this.document);this.indicators=new THREE.Group();this.indicators.name='手機 VR 凝視游標';this.indicators.userData.phoneVRUI=true;this.scene.add(this.indicators);
  this.gazeMove=new PhoneGazeMove({scene:this.scene,document:this.document,onMove:(direction,distance)=>this.call(this.host.onMove,direction,distance)});
  const g=new THREE.RingGeometry(.009,.013,32),m=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:1,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});this.reticle=new THREE.Mesh(g,m);this.reticle.renderOrder=1003;this.indicators.add(this.reticle);this.resources.push(g,m);
  const pg=new THREE.RingGeometry(.016,.02,48),pm=new THREE.MeshBasicMaterial({color:0xffd15e,transparent:true,opacity:1,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});this.gazeProgress=new THREE.Mesh(pg,pm);this.gazeProgress.renderOrder=1003;this.gazeProgress.visible=false;this.indicators.add(this.gazeProgress);this.resources.push(pg,pm);
  if(this.document?.createElement&&this.document?.body){try{const hud=this.document.createElement('div');hud.setAttribute('data-phone-vr','');Object.assign(hud.style,{position:'fixed',left:'8px',right:'8px',top:'8px',zIndex:'2147483000',pointerEvents:'none',font:'13px sans-serif',color:'white',textAlign:'center'});this.statusText=this.document.createElement('div');Object.assign(this.statusText.style,{background:'#13242ecc',padding:'5px'});hud.appendChild(this.statusText);const controls=this.document.createElement('div');for(const [label,action] of [['選單',()=>this.openMenu()],['切換觸控／感測',()=>this.setSensorMode(this.mode==='gyro'?'touch':'gyro')],['退出手機 VR',()=>this.exit()]]){const button=this.document.createElement('button');button.textContent=label;Object.assign(button.style,{pointerEvents:'auto',margin:'5px',padding:'9px'});button.addEventListener('click',event=>{event.stopPropagation();action();});controls.appendChild(button);}this.appendHandButtons(controls);hud.appendChild(controls);const parent=this.element?.tagName?.toLowerCase?.()==='canvas'?this.document.body:this.element||this.document.body;parent.appendChild(hud);this.hud=hud;}catch{}}
  const tools=this.hud?.children?.[1];if(tools){tools.setAttribute?.('aria-label','手機 VR 工具，左右滑動查看更多');Object.assign(tools.style,{position:'fixed',left:'35vw',right:'35vw',bottom:'6px',display:'flex',flexWrap:'nowrap',overflowX:'auto',pointerEvents:'auto',touchAction:'pan-x',background:'#13242e99',borderRadius:'6px'});for(const button of tools.children)Object.assign(button.style,{font:'14px sans-serif',padding:'6px',margin:'3px',flex:'0 0 auto',whiteSpace:'nowrap'});if(tools.children[2])tools.children[2].style.order='-1';}
  this.handPreview=new PhoneHandPreview({document:this.document,parent:this.hud?.parentNode||this.hud?.parent||this.element||this.document?.body,now:this.now,onClose:()=>this.setHandPreviewVisible(false)});
 }
 installInput(){
  this.listen(this.document,'visibilitychange',()=>{if(this.isHidden()&&this.handStatus.state!=='requesting')this.stopCameraHands('頁面隱藏，相機已關閉；請重新啟用');});
  this.listen(this.window,'blur',()=>{if(this.handStatus.state!=='requesting')this.stopCameraHands('失去焦點，相機已關閉；請重新啟用');});
  this.listen(this.screen?.orientation,'change',()=>{if(this.cameraHandsEnabled)this.stopCameraHands('螢幕旋轉，相機手勢已停止；請重新啟用');});
  this.listen(this.window,'deviceorientation',event=>this.receiveOrientation(event));
  this.listen(this.window,'devicemotion',event=>this.receiveMotion(event));
  this.listen(this.window,'orientationchange',()=>this.orientationChanged());this.listen(this.screen?.orientation,'change',()=>this.orientationChanged());
  this.listen(this.window,'resize',()=>this.resize());
  this.listen(this.document,'fullscreenchange',()=>{if(this.document?.fullscreenElement===this.element||this.document?.fullscreenElement===this.renderer.domElement)this.enteredFullscreen=true;else if(this.enteredFullscreen&&this.active)this.exit();});
  this.listen(this.document,'visibilitychange',()=>{this.stop();this.lastSensorAt=-Infinity;if(this.isHidden()){this.sensor=this.mode==='gyro'?'lost':this.sensor;this.message='頁面已隱藏，移動已停止';this.menu?.hide();}else{this.sensorCalibration=true;this.message=this.mode==='gyro'?'恢復後等待新的方向資料':'觸控模式；移動保持停止';this.openMenu();}this.emit();});
  this.listen(this.window,'blur',()=>{this.focused=false;this.stop();this.lastSensorAt=-Infinity;this.message='視窗失去焦點，移動已停止';this.emit();});
  this.listen(this.window,'focus',()=>{this.focused=true;this.sensorCalibration=true;this.lastSensorAt=-Infinity;this.sensor=this.mode==='gyro'?'waiting':this.sensor;this.enteredAt=this.now();this.openMenu();this.emit();});
  this.listen(this.window,'keydown',event=>{if(event.key==='Escape')this.exit();});
  const canvas=this.renderer.domElement||this.element;if(canvas?.style)canvas.style.touchAction='none';
  this.listen(canvas,'pointerdown',event=>{if(!this.active||event.button>0)return;event.preventDefault?.();canvas.setPointerCapture?.(event.pointerId);this.touch={id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,at:this.now(),moved:false,outside:!this.menu.group.visible};});
  this.listen(canvas,'pointermove',event=>{const t=this.touch;if(!t||t.id!==event.pointerId)return;const dx=event.clientX-t.lastX,dy=event.clientY-t.lastY;t.lastX=event.clientX;t.lastY=event.clientY;if(Math.hypot(event.clientX-t.x,event.clientY-t.y)>8){t.moved=true;this.touchHold=false;}if(t.moved){this.touchYaw-=dx*.004;this.touchPitch=clamp(this.touchPitch-dy*.004,-1.3,1.3);this.dwell=null;this.dwellTime=0;}});
  const release=event=>{const t=this.touch;if(!t||event.pointerId!==undefined&&event.pointerId!==t.id)return;this.touch=null;this.touchHold=false;if(!t.moved&&this.now()-t.at<300)this.openMenu();};
  this.listen(canvas,'pointerup',release);this.listen(canvas,'pointercancel',()=>{this.touch=null;this.touchHold=false;});this.listen(canvas,'lostpointercapture',()=>{this.touch=null;this.touchHold=false;});
 }
 receiveOrientation(event){
  if(!this.active||this.isHidden()||!this.focused||this.mode!=='gyro')return;
  if(!finiteOrientation(event)){this.sensor='lost';this.lastSensorAt=-Infinity;this.resetMotionEvidence();this.stop();this.message='方向資料無效，移動已停止；可切換觸控';this.emit();return;}
  const q=phoneOrientationQuaternion(event.alpha,event.beta,event.gamma,this.screenAngle());if(!q)return;
  this.sensorQuaternion.copy(q);this.sensorSample={alpha:event.alpha,beta:event.beta,gamma:event.gamma};this.lastSensorAt=this.now();this.resetMotionEvidence(true);
  if(this.sensorCalibration){this.yawOffset=this.baseYaw-heading(q);this.sensorCalibration=false;this.alignMenuOnPose=true;}
  if(this.sensor!=='ready'){this.sensor='ready';this.message='方向感測已收到有效資料；凝視選項 3 秒';this.refreshMenu();this.emit();}
 }
 resetMotionEvidence(anchor=false){this.motionChain=anchor&&Number.isFinite(this.lastSensorAt);this.lastMotionAt=this.motionChain?this.lastSensorAt:-Infinity;this.motionHeartbeatAt=-Infinity;this.motionAngle=0;this.motionLastRate=0;}
 orientationFresh(now=this.now()){
  if(!Number.isFinite(this.lastSensorAt)||now<this.lastSensorAt)return false;
  if(now-this.lastSensorAt<=this.sensorTimeout)return true;
  return this.sensor==='ready'&&this.motionChain&&['available','granted'].includes(this.motionPermission)&&Number.isFinite(this.motionHeartbeatAt)&&now>=this.motionHeartbeatAt&&now-this.motionHeartbeatAt<=this.motionTimeout&&this.motionAngle<this.motionMaxAngle;
 }
 receiveMotion(event){
  if(!this.active||this.isHidden()||!this.focused||this.mode!=='gyro'||!['available','granted'].includes(this.motionPermission))return;
  const now=this.now(),rate=event?.rotationRate,valid=rate&&['alpha','beta','gamma'].every(key=>Number.isFinite(rate[key]));
  if(!valid){this.motionChain=false;this.motionHeartbeatAt=-Infinity;return;}
  const speed=Math.hypot(rate.alpha,rate.beta,rate.gamma),gap=now-this.lastMotionAt;
  if(!this.motionChain||!Number.isFinite(this.lastSensorAt)||gap<0||gap>this.motionTimeout||speed>this.motionStillRate){this.motionChain=false;this.motionHeartbeatAt=-Infinity;return;}
  // Accumulate only an unsigned conservative rotation bound, never a pose. A
  // continuous slow turn cannot indefinitely preserve a stale viewing angle.
  this.motionAngle+=Math.max(this.motionLastRate,speed)*gap/1000;this.motionLastRate=speed;this.lastMotionAt=now;
  if(this.motionAngle>=this.motionMaxAngle){this.motionChain=false;this.motionHeartbeatAt=-Infinity;return;}
  this.motionHeartbeatAt=now;
 }
 appendHandButtons(controls){
  const add=(label,action)=>{const button=this.document.createElement('button');button.textContent=label;Object.assign(button.style,{pointerEvents:'auto',margin:'5px',padding:'9px'});button.addEventListener('click',event=>{event.stopPropagation();action();});controls.appendChild(button);return button;};
  this.handButton=add('啟用相機手勢',()=>this.cameraHandsEnabled?this.stopCameraHands():this.startCameraHands());
  this.facingButton=add('使用前鏡頭',()=>this.switchCameraHands());
  this.handPreviewButton=add('手勢檢查',()=>this.setHandPreviewVisible(!this.handPreview?.visible));
 }
 setHandPreviewVisible(value){
  if(value&&!this.cameraHandsEnabled)return false;
  if(value){if(!this.handPreview?.show())return false;}else this.handPreview?.hide();
  this.stop();this.handNavigation.lose();this.handNavigation.neutralRequired=true;
  if(value)this.menu?.hide();else if(this.active&&this.focused&&!this.isHidden())this.openMenu();this.emit();return true;
 }
 async startCameraHands(){
  if(!this.active||this.isHidden()||!this.focused||this.cameraHandsEnabled)return false;
  this.stop();this.cameraHandsEnabled=true;this.handNavigation.setEnabled(true);this.handStatus={state:'requesting',message:'正在請求相機權限，影像只在本機處理'};
  let input;const options={onSample:sample=>{if(this.cameraHands===input&&this.active&&this.cameraHandsEnabled){this.handPreview?.setSample(sample);if(!this.handPreview?.visible)this.handNavigation.receive(sample);}},onDiagnostics:diagnostics=>{if(this.cameraHands===input&&this.active&&this.cameraHandsEnabled)this.handPreview?.setDiagnostics(diagnostics);},onStatus:status=>{if(this.cameraHands!==input||!this.active||!this.cameraHandsEnabled)return;this.handStatus={...status};this.handPreview?.setStatus(status);if(!status.active&&!status.pending&&['error','unsupported','stopped'].includes(status.state)){this.stopCameraHands(status.message||'相機手勢已停止');return;}this.emit();}};
  try{input=this.host.cameraHandsFactory?this.host.cameraHandsFactory(options):new PhoneCameraHands(options);this.cameraHands=input;this.handPreview?.setInput(input,{requestedFacingMode:this.cameraFacing});this.setHandPreviewVisible(true);this.emit();const started=await input.start({facingMode:this.cameraFacing});if(this.cameraHands===input&&!started)this.stopCameraHands(this.handStatus.message||'相機手勢未能啟動');return this.active&&this.cameraHandsEnabled&&this.cameraHands===input&&started;}
  catch(error){if(!input||this.cameraHands===input)this.stopCameraHands(error.message||'相機手勢未能啟動');return false;}
 }
 stopCameraHands(reason='相機手勢已關閉'){
  const enabled=this.cameraHandsEnabled,input=this.cameraHands;this.cameraHands=null;this.cameraHandsEnabled=false;this.handNavigation.setEnabled(false);
  this.handPreview?.clear();
  input?.destroy();this.handStatus={state:'stopped',message:reason};this.walking=false;this.touchHold=false;this.actionMode=null;this.dwell=null;this.dwellTime=0;
  if(enabled){this.message=reason;if(this.active&&this.focused&&!this.isHidden())this.openMenu();this.emit();}return enabled;
 }
 async switchCameraHands(){
  const enabled=this.cameraHandsEnabled;this.stopCameraHands();this.cameraFacing=this.cameraFacing==='environment'?'user':'environment';this.emit();if(enabled)return this.startCameraHands();return true;
 }
 orientationChanged(){if(!this.active)return;this.baseYaw=heading(this.camera.getWorldQuaternion(new THREE.Quaternion()));this.sensorCalibration=true;this.lastSensorAt=-Infinity;this.stop();this.sensor=this.mode==='gyro'?'waiting':this.sensor;this.enteredAt=this.now();this.message='螢幕方向已變更，等待重新校準；移動已停止';this.resize();this.openMenu();this.emit();}
 setSensorMode(mode){if(!this.active||!['gyro','touch'].includes(mode))return false;this.stop();this.mode=mode;this.baseYaw=heading(this.camera.getWorldQuaternion(new THREE.Quaternion()));this.touchYaw=this.baseYaw;this.touchPitch=0;this.sensorCalibration=true;this.enteredAt=this.now();this.lastSensorAt=-Infinity;this.sensor=mode==='gyro'?(this.Orientation?'waiting':'unavailable'):this.sensor;this.message=mode==='touch'?'觸控模式：拖曳轉頭，關閉選單後按住前進':'等待新的有效方向資料；未收到前不移動';this.refreshMenu();this.emit();return true;}
 title(){if(this.cameraHandsEnabled)return '手機 VR 相機手勢';return this.mode==='touch'?'手機 VR 觸控模式':this.sensor==='ready'?'手機 VR 凝視操作':'手機 VR 等待方向資料';}
 items(){return this.menuPage==='settings'?[{id:'ipdMinus',label:`眼距 −  ${Math.round(this.ipd*1000)} mm`},{id:'ipdPlus',label:'眼距 ＋ 2 mm'},{id:'fovMinus',label:`視野 −  ${this.fov}°`},{id:'fovPlus',label:'視野 ＋ 5°'},{id:'sound',label:'切換音效'},{id:'sensor',label:this.mode==='gyro'?'改用觸控模式':'改用方向感測'},{id:'back',label:'返回主選單'},{id:'close',label:'關閉選單'}]:[{id:'walk',label:this.cameraHandsEnabled?'伸出食指行走':this.walking?'停止行走':'開始行走'},{id:'teleport',label:'凝視地坪定位'},{id:'interact',label:'凝視物件互動'},{id:'recenter',label:'視角回正'},{id:'settings',label:'眼距與視野設定'},{id:'home',label:'回到起點'},{id:'exit',label:'退出手機 VR'},{id:'close',label:'關閉選單'}];}
 pose(){this.camera.updateWorldMatrix(true,false);return {position:this.camera.getWorldPosition(new THREE.Vector3()),quaternion:this.camera.getWorldQuaternion(new THREE.Quaternion())};}
 openMenu(){if(!this.active||!this.menu)return false;this.walking=false;this.touchHold=false;this.actionMode=null;this.dwell=null;this.dwellTime=0;this.dwellFired=false;const p=this.pose();this.menu.show(this.items(),this.title(),p.position.clone().add(new THREE.Vector3(0,-.03,-1.65).applyQuaternion(p.quaternion)),p.quaternion);this.gazeMove?.recenter(this.camera);this.lookDownTime=0;this.emit();return true;}
 refreshMenu(){if(!this.menu?.group.visible)return;const p=this.menu.group.getWorldPosition(new THREE.Vector3()),q=this.menu.group.getWorldQuaternion(new THREE.Quaternion());this.menu.show(this.items(),this.title(),p,q);}
 closeMenu({preserveGazeMove=false}={}){this.menu?.hide();this.dwell=null;this.dwellTime=0;this.dwellFired=true;this.lookDownTime=0;if(!preserveGazeMove)this.gazeMove?.recenter(this.camera);this.emit();}
 recenter(){this.baseYaw=this.entryYaw;this.touchYaw=this.baseYaw;this.touchPitch=0;if(this.mode==='gyro'&&this.sensorSample)this.yawOffset=this.baseYaw-heading(this.sensorQuaternion);this.stop();this.alignMenuOnPose=true;this.openMenu();return true;}
 call(callback,...args){try{return callback?.(...args);}catch(error){this.message=String(error?.message||error);this.emit();return false;}}
 perform(id){
  this.dwellFired=true;this.blockedGaze=this.ray.direction.clone();
  if(id==='exit'){this.exit();return;}
  if(id==='settings'||id==='back'){this.menuPage=id==='settings'?'settings':'main';this.refreshMenu();return;}
  if(id==='close'){this.blockedGaze=null;this.closeMenu();return;}
  if(id==='walk'&&this.cameraHandsEnabled){this.message='伸出食指沿估計指向行走；張掌重新開選單';this.closeMenu();return;}
  if(id==='walk'){this.blockedGaze=null;this.walking=true;this.actionMode=null;this.closeMenu();return;}
  if(id==='teleport'||id==='interact'){this.walking=false;this.actionMode=id;this.closeMenu();this.fixation=null;this.dwellFired=false;return;}
  if(id==='recenter'){this.recenter();return;}
  if(id==='sensor'){this.setSensorMode(this.mode==='gyro'?'touch':'gyro');return;}
  if(id==='ipdMinus'||id==='ipdPlus')this.ipd=clamp(Math.round((this.ipd+(id==='ipdPlus'?.002:-.002))*1000)/1000,.05,.078);
  else if(id==='fovMinus'||id==='fovPlus')this.fov=clamp(this.fov+(id==='fovPlus'?5:-5),50,100);
  else if(id==='home'||id==='sound'){this.stop();this.call(this.host.onAction,id);if(id==='home'){this.entryYaw=heading(this.camera.getWorldQuaternion(new THREE.Quaternion()));this.recenter();}}
  this.stereo.eyeSep=this.ipd;this.resize();this.refreshMenu();this.emit();
 }
 setDistortion({enabled=false,k1=0,k2=0,centerX=.5,centerY=.5}={}){this.distortion={enabled:enabled===true,k1:clamp(Number.isFinite(k1)?k1:0,-.5,.5),k2:clamp(Number.isFinite(k2)?k2:0,-.5,.5),centerX:clamp(Number.isFinite(centerX)?centerX:.5,.3,.7),centerY:clamp(Number.isFinite(centerY)?centerY:.5,.3,.7)};this.emit();return {...this.distortion};}
 update(dt){
  if(!this.active)return false;const delta=clamp(Number.isFinite(dt)?dt:0,0,.05),now=this.now();
  if(this.isHidden()||!this.focused){this.stop();if(this.indicators)this.indicators.visible=false;return false;}this.indicators.visible=true;
  const wasReady=this.sensor==='ready';
  if(this.mode==='gyro'&&!this.orientationFresh(now)){if(wasReady){this.sensor='lost';this.message='方向資料暫無法確認，移動已停止；可改用觸控';this.stop();this.refreshMenu();this.emit();}else if(this.sensor==='waiting'&&now-this.enteredAt>this.waitTimeout){this.sensor='timeout';this.message='未收到方向資料，請允許權限或改用觸控';this.stop();this.refreshMenu();this.emit();}}
  const ready=this.mode==='touch'||this.sensor==='ready';
  if(this.mode==='gyro'&&this.sensor==='ready')this.worldQuaternion.copy(new THREE.Quaternion().setFromAxisAngle(UP,this.yawOffset)).multiply(this.sensorQuaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.touchPitch,this.touchYaw-this.baseYaw,0,'YXZ')));
  else if(this.mode==='touch')this.worldQuaternion.setFromEuler(new THREE.Euler(this.touchPitch,this.touchYaw,0,'YXZ'));
  else this.worldQuaternion.copy(this.camera.getWorldQuaternion(new THREE.Quaternion()));
  this.camera.quaternion.copy(this.worldQuaternion);if(this.camera.parent)this.camera.quaternion.premultiply(this.camera.parent.getWorldQuaternion(new THREE.Quaternion()).invert());this.camera.updateMatrixWorld(true);
  const p=this.pose();this.ray.origin.copy(p.position);this.ray.direction.copy(FORWARD).applyQuaternion(p.quaternion).normalize();
  if(this.alignMenuOnPose){this.alignMenuOnPose=false;this.openMenu();}
  this.scene.updateWorldMatrix(true,false);const inverse=this.scene.matrixWorld.clone().invert();this.indicators.matrixAutoUpdate=false;this.indicators.matrix.copy(inverse);this.indicators.matrixWorldNeedsUpdate=true;
  const target=this.ray.at(.8,new THREE.Vector3());this.reticle.position.copy(target);this.reticle.quaternion.copy(p.quaternion);this.gazeProgress.position.copy(target);this.gazeProgress.quaternion.copy(p.quaternion);this.gazeProgress.visible=false;
  this.handPreview?.update(now);if(this.handPreview?.visible){this.walking=false;this.touchHold=false;this.dwell=null;this.dwellTime=0;this.handNavigation.lose();this.gazeMove?.stop({hide:true});this.reticle.visible=false;return this.active;}
  if(!ready){this.dwell=null;this.dwellTime=0;this.handNavigation.lose();this.gazeMove?.stop({hide:true});this.reticle.visible=false;return true;}
  // Palm/menu actions retain priority. The independent head-direction arrows
  // remain usable when camera inference finds no hand or awaits a new palm.
  if(this.cameraHandsEnabled&&this.handNavigation.sample?.gesture==='palm')this.handNavigation.update(delta,{camera:this.camera,menu:this.menu,safe:true});
  const arrow=this.gazeMove?.update(delta,{camera:this.camera,ray:this.ray,enabled:!this.actionMode,menuHit:!!this.menu?.hit(this.ray)});
  if(arrow?.consumed){this.walking=false;this.touchHold=false;this.touch=null;this.dwell=null;this.dwellTime=0;this.menu?.setProgress(null,0);this.handNavigation.lose();this.handNavigation.neutralRequired=true;this.reticle.visible=false;if(arrow.armed&&this.menu.group.visible)this.closeMenu({preserveGazeMove:true});return this.active;}
  if(this.cameraHandsEnabled){
   this.walking=false;this.touchHold=false;this.blockedGaze=null;const result=this.handNavigation.update(delta,{camera:this.camera,menu:this.menu,safe:true});
   this.reticle.visible=!!result.tracking;if(result.ray){const hit=this.menu.hit(result.ray),point=hit?.point||result.ray.at(.8,new THREE.Vector3());this.reticle.position.copy(point);this.reticle.material.color.set(result.needsPalm?0xffbb55:0x70f0d3);}
   return this.active;
  }
  this.reticle.visible=!this.gazeMove?.cursor.visible;this.reticle.material.color.set(0xffffff);
  if(this.blockedGaze){if(this.blockedGaze.angleTo(this.ray.direction)<.08){this.dwell=null;this.dwellTime=0;this.menu.setProgress(null,0);return this.active;}this.blockedGaze=null;}
  if(this.menu.group.visible){const hit=this.menu.hit(this.ray),id=hit?.id;if(id!==this.dwell){this.dwell=id;this.dwellTime=0;this.dwellFired=false;}if(id){this.dwellTime+=delta;this.menu.setProgress(id,this.dwellTime/3);if(this.dwellTime>=3-1e-7&&!this.dwellFired)this.perform(id);}else this.menu.setProgress(null,0);return this.active;}
  // Looking up remains an escape in target modes; looking at nearby ground must
  // not open the menu before a three-second teleport fixation can finish.
  if(this.ray.direction.y>.8||!this.actionMode&&this.ray.direction.y<-.72){this.lookDownTime=(this.lookDownTime||0)+delta;if(this.lookDownTime>=.8){this.openMenu();return true;}}else this.lookDownTime=0;
  if(this.touch&&!this.touch.moved&&this.touch.outside&&now-this.touch.at>=300)this.touchHold=true;
  if(this.actionMode){const changed=!this.fixation||this.fixation.angleTo(this.ray.direction)>.045;if(changed){this.fixation=this.ray.direction.clone();this.dwellTime=0;this.dwellFired=false;}this.dwellTime+=delta;this.gazeProgress.visible=!this.dwellFired;this.gazeProgress.geometry.setDrawRange(0,Math.floor(clamp(this.dwellTime/3,0,1)*48)*6);if(this.dwellTime>=3&&!this.dwellFired){this.dwellFired=true;this.call(this.actionMode==='teleport'?this.host.onTeleport:this.host.onInteract,this.ray.clone());}}
  if((this.walking||this.touchHold)&&this.active){const direction=this.ray.direction.clone();direction.y=0;if(direction.length()>.15)this.call(this.host.onMove,direction.normalize(),.8*delta);}
  return this.active;
 }
 resize(){if(!this.active)return;const size=this.renderer.getSize?.(new THREE.Vector2())||new THREE.Vector2(1,1),rect=this.element?.getBoundingClientRect?.();this.width=Math.max(2,Math.floor(rect?.width||this.element?.clientWidth||size.x));this.height=Math.max(1,Math.floor(rect?.height||this.element?.clientHeight||size.y));this.renderer.setSize?.(this.width,this.height,false);this.camera.fov=this.fov;this.camera.aspect=this.width*.5/this.height;this.camera.zoom=1;if(this.camera.view)this.camera.clearViewOffset();this.camera.updateProjectionMatrix();this.stereo.eyeSep=this.ipd;this.stereo.aspect=1;this.targetTexture?.setSize(this.width,this.height);}
 render(){
  if(!this.active||this.isHidden())return false;const r=this.renderer,viewport=r.getViewport?.(new THREE.Vector4()),scissor=r.getScissor?.(new THREE.Vector4()),test=r.getScissorTest?.(),target=r.getRenderTarget?.()||null,auto=r.autoClear,infoAuto=r.info?.autoReset,shadowAuto=r.shadowMap?.autoUpdate;
  if(r.info){r.info.reset?.();r.info.autoReset=false;}
  try{this.camera.updateMatrixWorld(true);this.scene.updateMatrixWorld(true);this.stereo.update(this.camera);r.autoClear=false;if(this.distortion.enabled){this.ensureDistortion();r.setRenderTarget(this.targetTexture);}else r.setRenderTarget?.(null);r.setScissorTest(true);const half=Math.floor(this.width/2);
   for(const [eye,x,width] of [[this.stereo.cameraL,0,half],[this.stereo.cameraR,half,this.width-half]]){r.setViewport(x,0,width,this.height);r.setScissor(x,0,width,this.height);r.clear?.();r.render(this.scene,eye);if(r.shadowMap)r.shadowMap.autoUpdate=false;}
   if(this.distortion.enabled){r.setRenderTarget(target);r.setViewport(0,0,this.width,this.height);r.setScissor(0,0,this.width,this.height);this.warpMaterial.uniforms.coefficients.value.set(this.distortion.k1,this.distortion.k2);this.warpMaterial.uniforms.center.value.set(this.distortion.centerX,this.distortion.centerY);r.clear?.();r.render(this.warpScene,this.warpCamera);}return true;
  }finally{r.setRenderTarget?.(target);if(viewport)r.setViewport(viewport);if(scissor)r.setScissor(scissor);if(test!==undefined)r.setScissorTest(test);r.autoClear=auto;if(r.info)r.info.autoReset=infoAuto;if(r.shadowMap)r.shadowMap.autoUpdate=shadowAuto;}
 }
 ensureDistortion(){if(this.targetTexture)return;this.targetTexture=new THREE.WebGLRenderTarget(this.width,this.height);this.warpScene=new THREE.Scene();this.warpCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.warpMaterial=new THREE.ShaderMaterial({uniforms:{map:{value:this.targetTexture.texture},coefficients:{value:new THREE.Vector2()},center:{value:new THREE.Vector2(.5,.5)}},depthTest:false,depthWrite:false,vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:'uniform sampler2D map;uniform vec2 coefficients;uniform vec2 center;varying vec2 tex;void main(){float eye=step(0.5,tex.x);vec2 uv=vec2(tex.x*2.0-eye,tex.y);vec2 v=(uv-center)*2.0;float r=dot(v,v);uv=center+v*(1.0+coefficients.x*r+coefficients.y*r*r)*0.5;if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0))))gl_FragColor=vec4(0.0,0.0,0.0,1.0);else gl_FragColor=texture2D(map,vec2((uv.x+eye)*0.5,uv.y));}'});const g=new THREE.PlaneGeometry(2,2);this.warpScene.add(new THREE.Mesh(g,this.warpMaterial));this.resources.push(g,this.warpMaterial,this.targetTexture);}
 updateHUD(){if(this.handButton)this.handButton.textContent=this.cameraHandsEnabled?'關閉相機手勢':'啟用相機手勢';if(this.facingButton)this.facingButton.textContent=this.cameraFacing==='environment'?'使用前鏡頭':'使用後鏡頭';if(this.handPreviewButton){this.handPreviewButton.textContent=this.handPreview?.visible?'關閉手勢檢查':'手勢檢查';this.handPreviewButton.disabled=!this.cameraHandsEnabled;}const handMessage=this.handStatus.message||'相機手勢';if(this.statusText)this.statusText.textContent=`${this.message}｜${this.mode==='touch'?'觸控':'方向感測'}｜眼距 ${Math.round(this.ipd*1000)} mm／視野 ${this.fov}°${this.fullscreenDenied?'｜全螢幕未允許':''}${this.landscapeDenied?'｜請手動橫放手機':''}${this.cameraHandsEnabled?'｜'+handMessage+(this.handPreview?.visible?'｜手勢檢查中：場景操作暫停':this.handNavigation.neutralRequired?'｜恢復辨識後，請張掌重新啟用操作':'') : ''}`;}
 exit(){
  if(!this.active&&!this.pending)return false;++this.token;this.active=false;this.pending=false;this.stopCameraHands();this.handPreview?.destroy();this.handPreview=null;this.gazeMove?.destroy();this.gazeMove=null;this.cancelEnter?.();this.cancelEnter=null;this.clearTimer(this.permissionTimer);this.permissionTimer=null;this.stop();this.listeners.forEach(([target,type,fn,options])=>target?.removeEventListener?.(type,fn,options));this.listeners=[];this.menu?.destroy();this.menu=null;this.indicators?.removeFromParent();this.indicators?.clear();this.indicators=null;this.resources.forEach(r=>r.dispose());this.resources=[];this.targetTexture=null;this.warpMaterial=null;this.warpScene=null;this.hud?.remove();this.hud=null;this.statusText=null;
  const s=this.snapshot,r=this.renderer,c=this.camera;if(s){c.position.copy(s.position);c.quaternion.copy(s.quaternion);c.scale.copy(s.scale);for(const key of ['fov','aspect','zoom','focus','near','far'])c[key]=s[key];c.view=s.view?{...s.view}:null;c.projectionMatrix.copy(s.projection);c.projectionMatrixInverse.copy(s.projectionInverse);c.updateMatrixWorld(true);if(r.domElement?.style)r.domElement.style.touchAction=s.touchAction||'';if(s.size)try{r.setSize?.(s.size.x,s.size.y,false);}catch{}r.setRenderTarget?.(s.target);if(s.viewport)r.setViewport(s.viewport);if(s.scissor)r.setScissor(s.scissor);if(s.scissorTest!==undefined)r.setScissorTest(s.scissorTest);r.autoClear=s.autoClear;if(r.xr)r.xr.enabled=s.xrEnabled;if(!s.fullscreenElement&&this.document?.fullscreenElement&&(this.document.fullscreenElement===this.element||this.document.fullscreenElement===r.domElement))try{Promise.resolve(this.document.exitFullscreen?.()).catch(()=>{});}catch{}try{this.screen?.orientation?.unlock?.();}catch{}}
  this.snapshot=null;this.sensor='idle';this.motionPermission='idle';this.resetMotionEvidence();this.message='已退出手機 VR';this.emit();return true;
 }
 destroy(){if(this.destroyed)return;this.exit();this.destroyed=true;}
}
