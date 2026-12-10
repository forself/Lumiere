import {createPhoneHandInference} from './phone-hand-inference.js';

const FINGERS=[5,9,13,17],finitePoint=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
const clamp01=n=>Math.min(1,Math.max(0,n));
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const length=v=>Math.hypot(v.x,v.y,v.z);
const distance=(a,b)=>length(sub(a,b));
const cosine=(a,b)=>(a.x*b.x+a.y*b.y+a.z*b.z)/(length(a)*length(b));

/** Only relative finger-chain angles/ratios are used; thumb position is free. */
export function classifyPhoneHand(points){
 if(!Array.isArray(points)||!finitePoint(points[0]))return null;const states=[];
 for(const i of FINGERS){const chain=points.slice(i,i+4);if(chain.length!==4||chain.some(p=>!finitePoint(p)))return null;const [a,b,c,d]=chain,v=[sub(b,a),sub(c,b),sub(d,c)],sizes=v.map(length),total=sizes.reduce((n,x)=>n+x,0);if(sizes.some(n=>n<1e-8)||total<1e-7)return null;const ratio=distance(a,d)/total,c1=cosine(v[0],v[1]),c2=cosine(v[1],v[2]),bend=Math.min(c1,c2),wristRatio=distance(d,points[0])/Math.max(1e-8,distance(a,points[0]));states.push(ratio>.88&&c1>.75&&c2>.7?'straight':(ratio<.78&&bend<.65||wristRatio<.95&&bend<.6)?'curled':'unknown');}
 if(states.every(s=>s==='straight'))return 'palm';if(states.every(s=>s==='curled'))return 'fist';if(states[0]==='straight'&&states.slice(1).every(s=>s==='curled'))return 'point';return 'unknown';
}

/** Rotation is an explicit correction of decoded video pixels, not screen.angle.
 * Browsers normally rotate camera video before inference. Applying screen.angle
 * again would double-rotate the cursor. Returned coordinates are image-relative.
 */
export function mapPhoneHandPointer(point,{mirror=false,rotation=0}={}){
 if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;let x=point.x,y=point.y;
 const turn=((rotation%360)+360)%360;if(turn===90)[x,y]=[1-y,x];else if(turn===180)[x,y]=[1-x,1-y];else if(turn===270)[x,y]=[y,1-x];if(mirror)x=1-x;return {x:clamp01(x),y:clamp01(y)};
}

function pointDirection(world,metadata){
 if(!Array.isArray(world)||!finitePoint(world[7])||!finitePoint(world[8]))return null;let {x,y,z}=sub(world[8],world[7]);const palm=finitePoint(world[5])&&finitePoint(world[17])?distance(world[5],world[17]):0,n=Math.hypot(x,y,z);if(!Number.isFinite(n)||n<Math.max(1e-8,palm*.025))return null;
 // MediaPipe image/world axes are x-right/y-down/z-depth. Convert to a virtual
 // camera's x-right/y-up/-Z-forward, without claiming monocular metric pose.
 y=-y;z=-z;const turn=((metadata.rotation%360)+360)%360;if(turn===90)[x,y]=[y,-x];else if(turn===180)[x,y]=[-x,-y];else if(turn===270)[x,y]=[-y,x];if(metadata.mirrored)x=-x;return {x:x/n,y:y/n,z:z/n,estimated:true};
}

/** Local-only camera coordinator. No camera, model, worker or timer starts in
 * the constructor. A user gesture must call start(). Factory inference stays in
 * a CPU worker; at most one frame is submitted and the cadence is capped12fps.
 * Hidden/blurred/stopped sessions never restart themselves.
 */
export class PhoneCameraHands {
 constructor({onSample,onStatus,onDiagnostics,inferenceFactory=createPhoneHandInference,environment={}}={}){
  this.onSample=onSample;this.onStatus=onStatus;this.onDiagnostics=onDiagnostics;this.inferenceFactory=inferenceFactory;this.window=environment.window||globalThis.window;this.document=environment.document||globalThis.document;this.navigator=environment.navigator||globalThis.navigator;this.screen=environment.screen||globalThis.screen;this.AbortController=environment.AbortController||globalThis.AbortController;this.now=environment.now||(()=>globalThis.performance?.now?.()??Date.now());this.setTimer=environment.setTimeout||((fn,ms)=>globalThis.setTimeout(fn,ms));this.clearTimer=environment.clearTimeout||(id=>globalThis.clearTimeout(id));this.createVideo=environment.createVideo||(()=>this.document?.createElement?.('video'));
  this.active=false;this.pending=false;this.destroyed=false;this.tracking=false;this.state='idle';this.message='相機手勢尚未啟用';this.facingMode='environment';this.requestedFacingMode='environment';this.mirror=false;this.rotation=0;this.token=0;this.listeners=[];this.timers=new Set();this.closedAdapters=new WeakSet();this.stoppedTracks=new WeakSet();this.interval=1000/12;this.staleAfter=450;this.inferenceTimeout=15000;this.modelTimeout=95000;this.minConfidence=.5;this.lastTimestamp=-Infinity;this.resetDiagnostics();this.clearTracking(false);
 }
 metadata(){return {videoWidth:this.video?.videoWidth||this.videoSettings?.width||0,videoHeight:this.video?.videoHeight||this.videoSettings?.height||0,screenAngle:Number.isFinite(this.screen?.orientation?.angle)?this.screen.orientation.angle:0,rotation:this.rotation,mirrored:this.mirror,facingMode:this.facingMode,requestedFacingMode:this.requestedFacingMode,reportedFacingMode:['environment','user'].includes(this.videoSettings?.facingMode)?this.videoSettings.facingMode:null,trackLabel:this.trackLabel||null,coordinateSpace:'decoded-video-normalized',depth:'estimated-not-metric-scene-pose'};}
 resetDiagnostics(){this.diagnostics={processedFrames:0,acceptedFrames:0,staleFrames:0,failures:0,lastError:null,errorPhase:null,lastInferenceMs:null,lastFrameAgeMs:null,resultAt:null,modelLoadMs:null,detectedCount:0,selectedHandedness:null,rawGesture:'unknown',stableGesture:'unknown',hands:[]};}
 diagnosticSummary(){const {hands,...summary}=this.diagnostics;return {...summary,waitingForFrame:this.inFlight===true,inFlightAgeMs:this.inFlight?Math.max(0,this.now()-this.flightStarted):0};}
 getStatus(){return {active:this.active,pending:this.pending,tracking:this.tracking,state:this.state,message:this.message,facingMode:this.facingMode,mirror:this.mirror,rotation:this.rotation,metadata:this.metadata(),diagnostics:this.diagnosticSummary()};}
 // A preview reuses this local video; getters never request permission, load a
 // model, retain frames or provide raw diagnostics to navigation callbacks.
 getVideoElement(){return this.video||null;}
 getDiagnostics(){return {...this.diagnosticSummary(),hands:this.diagnostics.hands.map(hand=>({...hand,landmarks:hand.landmarks.map(point=>point?{...point}:null)})),metadata:this.metadata()};}
 notify(){try{this.onStatus?.(this.getStatus());}catch{}try{this.onDiagnostics?.(this.getDiagnostics());}catch{}}
 failure(error,phase){this.diagnostics.failures++;this.diagnostics.lastError=String(error?.message||error).replace(/\s+/g,' ').slice(0,300);this.diagnostics.errorPhase=phase;}
 sample(sample){try{this.onSample?.(sample);}catch{}}
 timer(fn,ms){const id=this.setTimer(()=>{this.timers.delete(id);fn();},ms);this.timers.add(id);return id;}
 untime(id){this.clearTimer(id);this.timers.delete(id);}
 listen(target,type,callback){target?.addEventListener?.(type,callback);this.listeners.push([target,type,callback]);}
 clearTracking(emit=true,reason='tracking-lost',tracked=false){
  this.tracking=tracked;this.candidate=null;this.candidateSince=0;this.selected=null;this.pointerHistory=[];this.lastGesture='unknown';if(this.diagnostics)this.diagnostics.stableGesture='unknown';if(emit)this.sample({gesture:'unknown',active:false,tracking:tracked,landmarks:[],handedness:null,pointer:null,pointDirection:null,timestamp:this.now(),confidence:0,reason,metadata:this.metadata()});
 }
 stopTracks(stream){for(const track of stream?.getTracks?.()||[])if(track&&typeof track==='object'&&!this.stoppedTracks.has(track)){this.stoppedTracks.add(track);try{track.stop();}catch{}}}
 closeAdapter(adapter){if(!adapter||typeof adapter!=='object'||this.closedAdapters.has(adapter))return;this.closedAdapters.add(adapter);try{Promise.resolve(adapter.close?.()).catch(()=>{});}catch{}}
 async wait(promise,token,timeout,label){let timer;const deadline=new Promise((_,reject)=>{timer=this.timer(()=>reject(new Error(label)),timeout);});try{return await Promise.race([promise,deadline,this.cancelPromise]);}finally{this.untime(timer);}}
 async start({facingMode='environment',mirror,rotation=0}={}){
  if(this.destroyed||this.active||this.pending)return false;
  if(!['environment','user'].includes(facingMode)||![0,90,180,270,-90,-180,-270].includes(rotation)){this.state='error';this.message='相機方向或旋轉設定無效';this.notify();return false;}
  if(this.document?.hidden){this.state='stopped';this.message='頁面隱藏時不啟動相機';this.notify();return false;}
  if(!this.navigator?.mediaDevices?.getUserMedia){this.state='unsupported';this.message='此來源無法使用相機；請使用相容瀏覽器與 HTTPS';this.notify();return false;}
  const token=++this.token;this.pending=true;this.state='requesting';this.focused=this.document?.hasFocus?.()!==false;this.resetDiagnostics();this.videoSettings=null;this.trackLabel=null;this.message='請允許本機相機，影像不會上傳';this.requestedFacingMode=facingMode;this.facingMode=facingMode;this.mirror=mirror===undefined?facingMode==='user':mirror===true;this.rotation=((rotation%360)+360)%360;this.clearTracking(true,'starting');this.notify();
  this.cancelPromise=new Promise(resolve=>{this.cancelStart=()=>resolve(null);});this.abortController=this.AbortController?new this.AbortController():null;const signal=this.abortController?.signal;
  // Native permission prompts may temporarily blur/hide Android's page. Only
  // the unresolved prompt with NO stream may survive; a grant in background is
  // discarded before video/model startup. All later phases still stop at once.
  const permissionOnly=()=>this.pending&&this.state==='requesting'&&!this.stream;
  this.listen(this.document,'visibilitychange',()=>{if(this.document.hidden&&!permissionOnly())this.stop('hidden');});this.listen(this.window,'blur',()=>{this.focused=false;if(!permissionOnly())this.stop('blur');});this.listen(this.window,'focus',()=>{this.focused=true;});
  this.listen(this.screen?.orientation,'change',()=>{if(this.active){this.clearTracking(true,'orientation-change');this.state='lost';this.message='螢幕方向改變，重新辨識手勢';this.notify();}});
  let mediaPromise;try{mediaPromise=Promise.resolve(this.navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facingMode},width:{ideal:640,max:960},height:{ideal:480,max:720},frameRate:{ideal:15,max:15}}}));}catch(error){mediaPromise=Promise.reject(error);}
  mediaPromise.then(stream=>{if(token!==this.token||this.destroyed)this.stopTracks(stream);},()=>{});
  try{
   const stream=await this.wait(mediaPromise,token,15000,'camera-permission-timeout');if(token!==this.token||!this.pending||!stream)return false;if(this.document?.hidden||!this.focused){this.stopTracks(stream);this.stop('permission-background');return false;}this.stream=stream;const track=stream.getVideoTracks?.()[0];this.videoSettings=track?.getSettings?.()||{};if(['environment','user'].includes(this.videoSettings.facingMode)){this.facingMode=this.videoSettings.facingMode;if(mirror===undefined)this.mirror=this.facingMode==='user';}
   if(!track||track.readyState==='ended')throw new Error('camera-track-unavailable');this.trackLabel=typeof track.label==='string'?track.label.slice(0,160):null;
   this.cameraMuted=track.muted===true;this.listen(track,'ended',()=>this.stop('camera-ended'));this.listen(track,'mute',()=>{this.cameraMuted=true;this.clearTracking(true,'camera-muted');this.state='lost';this.message='相機暫無影像，手勢已停止';this.notify();});this.listen(track,'unmute',()=>{this.cameraMuted=false;this.clearTracking(true,'camera-resumed');});
   const video=this.createVideo();if(!video)throw new Error('video-unavailable');this.video=video;video.muted=true;video.playsInline=true;video.autoplay=false;video.setAttribute?.('playsinline','');video.setAttribute?.('aria-hidden','true');if(video.style)Object.assign(video.style,{position:'fixed',width:'1px',height:'1px',left:'-10px',top:'-10px',opacity:'0',pointerEvents:'none'});this.document?.body?.appendChild?.(video);video.srcObject=stream;
   await this.wait(Promise.resolve(video.play?.()),token,6000,'camera-play-timeout');if(token!==this.token||!this.pending)return false;
   this.state='loading';this.message='正在載入本機手勢模型，首次載入可能較久';const modelStarted=this.now();this.notify();
   const modelPromise=Promise.resolve().then(()=>{if(signal?.aborted)throw new Error('hand-inference-aborted');return this.inferenceFactory({video,signal});});modelPromise.then(adapter=>{if(token!==this.token||this.destroyed)this.closeAdapter(adapter);},()=>{});
   const adapter=await this.wait(modelPromise,token,this.modelTimeout,'hand-model-timeout');if(token!==this.token||!this.pending||!adapter)return false;this.adapter=adapter;this.diagnostics.modelLoadMs=Math.max(0,this.now()-modelStarted);if(typeof adapter.processFrame!=='function')throw new Error('invalid-hand-inference');
   this.pending=false;this.cancelStart=null;this.active=true;this.state='no-hand';this.message='相機已啟動，請將手放入鏡頭視野';this.inFlight=false;this.lastFrameAt=-Infinity;this.lastResultAt=this.now();this.lastVideoTime=-Infinity;this.notify();this.schedule(token,0);this.watch(token);return true;
  }catch(error){if(token!==this.token)return false;const code=String(error?.name||'')==='NotAllowedError'?'camera-denied':String(error?.message||error);this.failure(error,this.state);this.stop(code);this.state='error';this.message=code==='camera-denied'?'相機權限未允許，手勢未啟用':code.includes('timeout')?'相機或模型等待逾時，手勢已停止':'相機手勢無法啟動，請檢查相機與本機模型';this.notify();return false;}
 }
 schedule(token,delay=this.interval){if(!this.active||token!==this.token)return;this.frameTimer=this.timer(()=>this.process(token),delay);}
 watch(token){if(!this.active||token!==this.token)return;this.watchTimer=this.timer(()=>{if(!this.active||token!==this.token)return;const now=this.now();if(this.tracking&&now-this.lastResultAt>this.staleAfter){this.clearTracking(true,'stale');this.state='lost';this.message='手勢資料逾時，操作已停止';this.notify();}if(this.inFlight&&now-this.flightStarted>this.inferenceTimeout){this.failure(Error('inference-timeout'),'frame');this.stop('inference-timeout');this.state='error';this.message='本機手勢推論等待逾時，已關閉相機';this.notify();return;}this.watch(token);},75);}
 async process(token){
  if(!this.active||token!==this.token||this.document?.hidden)return;
  const now=this.now();if(this.inFlight){this.schedule(token);return;}
  if(this.cameraMuted||this.video?.readyState<2||!this.video?.videoWidth||!this.video?.videoHeight||this.video.currentTime===this.lastVideoTime){if(this.tracking&&now-this.lastResultAt>this.staleAfter){this.clearTracking(true,'video-stalled');this.state='lost';this.message='相機影格中斷，操作已停止';this.notify();}this.schedule(token);return;}
  const remaining=this.interval-(now-this.lastFrameAt);if(remaining>.1){this.schedule(token,Math.max(1,remaining));return;}
  this.lastVideoTime=this.video.currentTime;this.lastFrameAt=now;this.inFlight=true;this.flightStarted=now;const timestamp=Math.max(now,this.lastTimestamp+.001);this.lastTimestamp=timestamp;
  if(!this.diagnostics.processedFrames){this.state='warming';this.message='正在進行首次 CPU 手勢辨識暖機，尚未啟用操作';this.notify();}
  try{const result=await this.adapter.processFrame(this.video,timestamp);if(token!==this.token||!this.active||this.cameraMuted)return;const resultAt=this.now();this.diagnostics.processedFrames++;this.diagnostics.lastInferenceMs=Math.max(0,resultAt-this.flightStarted);this.diagnostics.lastFrameAgeMs=Math.max(0,resultAt-timestamp);this.diagnostics.resultAt=resultAt;if(resultAt-timestamp>this.staleAfter){this.inspectResult(result);this.diagnostics.staleFrames++;this.clearTracking(true,'stale-inference');this.state='slow';this.message='辨識影格延遲超過 450 毫秒，操作已停止；等待較新的影格';this.notify();return;}this.diagnostics.acceptedFrames++;this.lastResultAt=resultAt;this.accept(result,timestamp);}
  catch(error){if(token===this.token&&this.active){this.failure(error,'frame');this.clearTracking(true,'inference-error');this.stop('inference-error');this.state='error';this.message='本機手勢辨識失敗，已關閉相機';this.notify();}}
  finally{if(token===this.token&&this.active){this.inFlight=false;this.schedule(token,Math.max(0,this.interval-(this.now()-this.lastFrameAt)));}}
 }
 inspectResult(result){
  const list=Array.isArray(result?.landmarks)?result.landmarks:[],handed=result?.handedness||result?.handednesses,candidates=[],hands=[];
  for(let index=0;index<Math.min(list.length,2);index++){
   const image=list[index],world=result.worldLandmarks?.[index],category=handed?.[index]?.[0],confidence=category?.score,name=category?.categoryName||category?.displayName;
   const imageGeometry=Array.isArray(image)?image.map(p=>finitePoint(p)?{x:p.x*(this.video?.videoWidth||1),y:p.y*(this.video?.videoHeight||1),z:p.z*(this.video?.videoWidth||1)}:null):null,gesture=classifyPhoneHand(world)||classifyPhoneHand(imageGeometry);
   const required=[0,...FINGERS.flatMap(i=>[i,i+1,i+2,i+3])];let rejectionReason=null;
   if(!Array.isArray(image)||image.length!==21||required.some(i=>!finitePoint(image[i])))rejectionReason='invalid-landmarks';
   else if(required.some(i=>image[i].x<0||image[i].x>1||image[i].y<0||image[i].y>1))rejectionReason='out-of-frame';
   else if(!['Right','Left'].includes(name))rejectionReason='unknown-handedness';
   // This is the top Left/Right category score, NOT a hand-presence score.
   // MediaPipe already applies detection/presence/tracking thresholds. A .52
   // label still describes a detected hand; label changes remain source losses
   // below, so uncertain handedness cannot bypass the hand-switch rearm rule.
   else if(!Number.isFinite(confidence)||confidence<this.minConfidence||confidence>1)rejectionReason='low-handedness';
   else if(!gesture)rejectionReason='invalid-geometry';
   else if(gesture==='unknown')rejectionReason='unsupported-gesture';
   const landmarks=Array.from({length:Math.min(21,Array.isArray(image)?image.length:0)},(_,i)=>finitePoint(image[i])?Object.fromEntries(['x','y','z'].map(k=>[k,Math.min(10,Math.max(-10,image[i][k]))])):null);
   hands.push({index,handedness:['Right','Left'].includes(name)?name:null,confidence:Number.isFinite(confidence)?confidence:null,confidenceKind:'handedness-score',rawGesture:gesture||'unknown',rejectionReason,landmarks});
   if(rejectionReason&&rejectionReason!=='unsupported-gesture')continue;
   const center=[0,5,9,13,17].reduce((sum,i)=>({x:sum.x+image[i].x/5,y:sum.y+image[i].y/5}),{x:0,y:0});candidates.push({index,image,world,confidence,name,gesture,center});
  }
  this.diagnostics.detectedCount=Math.min(list.length,2);this.diagnostics.hands=hands;this.diagnostics.selectedHandedness=null;this.diagnostics.rawGesture='unknown';this.diagnostics.stableGesture='unknown';return candidates;
 }
 accept(result,timestamp){
  if(!this.active||this.document?.hidden)return;const candidates=this.inspectResult(result);
  // A detected but unsupported pose must not mask a usable other hand. Prefer
  // recognized gestures first, then right hand within that group. A hand switch
  // still emits loss and must pass a fresh150ms debounce before any operation.
  candidates.sort((a,b)=>(a.gesture==='unknown'?1:0)-(b.gesture==='unknown'?1:0)||(a.name==='Right'?0:1)-(b.name==='Right'?0:1)||((this.selected?.name===a.name?Math.hypot(a.center.x-this.selected.center.x,a.center.y-this.selected.center.y):0)-(this.selected?.name===b.name?Math.hypot(b.center.x-this.selected.center.x,b.center.y-this.selected.center.y):0))||b.confidence-a.confidence);
  const selected=candidates[0];if(!selected){this.clearTracking(true,'no-confident-hand');this.state='no-hand';const reason=this.diagnostics.hands[0]?.rejectionReason;this.message=reason==='out-of-frame'?'手部超出鏡頭畫面，請參考預覽讓整隻手入鏡':reason==='low-handedness'?'手部左右分類信心不足，請將手移近並保持清楚':reason?'手部關節資料不完整，請參考預覽調整角度':'鏡頭未偵測到手，請參考相機預覽調整位置';this.notify();return;}
  const changed=!this.selected||selected.name!==this.selected.name||Math.hypot(selected.center.x-this.selected.center.x,selected.center.y-this.selected.center.y)>.3;
  if(changed||this.candidate!==selected.gesture){this.clearTracking(true,changed?'hand-changed':'gesture-changed',!changed);this.selected={name:selected.name,center:selected.center};this.candidate=selected.gesture;this.candidateSince=timestamp;}
  else this.selected={name:selected.name,center:selected.center};
  const metadata=this.metadata(),raw=mapPhoneHandPointer(selected.gesture==='point'?selected.image[8]:selected.center,{mirror:this.mirror,rotation:this.rotation});if(!raw){this.clearTracking(true,'invalid-pointer');return;}
  this.pointerHistory.push(raw);if(this.pointerHistory.length>3)this.pointerHistory.shift();const pointer=this.pointerHistory.reduce((sum,p)=>({x:sum.x+p.x/this.pointerHistory.length,y:sum.y+p.y/this.pointerHistory.length}),{x:0,y:0});
  const stable=timestamp-this.candidateSince>=150-1e-7,gesture=stable?selected.gesture:'unknown',active=stable&&gesture!=='unknown';this.tracking=true;this.lastGesture=gesture;this.state=active?'tracking':'stabilizing';this.message=active?'本機相機手勢辨識中':stable?'手部姿勢未對應支援手勢，操作已停止':'手勢穩定中，尚不操作';
  this.diagnostics.selectedHandedness=selected.name;this.diagnostics.rawGesture=selected.gesture;this.diagnostics.stableGesture=gesture;
  const landmarks=selected.image.map(p=>finitePoint(p)?{...mapPhoneHandPointer(p,{mirror:this.mirror,rotation:this.rotation}),z:p.z}:null),direction=gesture==='point'?pointDirection(selected.world,metadata):null;
  this.sample({gesture,active,tracking:true,landmarks,handedness:selected.name.toLowerCase(),pointer:stable?pointer:null,pointDirection:direction,timestamp,confidence:selected.confidence,confidenceKind:'handedness-score',metadata});this.notify();
 }
 async setFacingMode(facingMode){if(!['environment','user'].includes(facingMode)||this.destroyed)return false;this.stop('switch-camera');return this.start({facingMode,rotation:this.rotation});}
 stop(reason='stopped'){
  if(!this.active&&!this.pending){this.clearTracking(true,reason);return false;}++this.token;this.active=false;this.pending=false;this.cancelStart?.();this.cancelStart=null;this.abortController?.abort();this.abortController=null;for(const id of this.timers)this.clearTimer(id);this.timers.clear();this.listeners.forEach(([target,type,callback])=>target?.removeEventListener?.(type,callback));this.listeners=[];this.stopTracks(this.stream);this.stream=null;this.closeAdapter(this.adapter);this.adapter=null;try{this.video?.pause?.();}catch{}if(this.video)this.video.srcObject=null;this.video?.remove?.();this.video=null;this.inFlight=false;this.clearTracking(true,reason);this.state='stopped';this.message=reason==='hidden'||reason==='blur'?'頁面已離開前景，相機與手勢已停止；需自行重新啟用':'相機與手勢已停止';this.notify();return true;
 }
 destroy(){if(this.destroyed)return;this.stop('destroyed');this.destroyed=true;}
}
