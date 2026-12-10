const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
const pose=value=>({palm:'張掌',fist:'握拳',point:'食指',unknown:'未支援姿勢'}[value]||'尚無資料');
const facing=value=>value==='environment'?'後鏡頭':value==='user'?'前鏡頭':'未回報（無法確認）';
const number=value=>Number.isFinite(value)?Math.round(value)+' ms':'尚無資料';
const rejection=value=>({'invalid-landmarks':'關節資料不完整','out-of-frame':'部分關節超出畫面，請讓手腕和全部手指入鏡','unknown-handedness':'尚無法判別左右手','low-handedness':'左右手分類不穩定','invalid-geometry':'手指幾何資料不完整','unsupported-gesture':'手已偵測，但尚未對應張掌、握拳或單食指'}[value]||value);
const finite=point=>point&&Number.isFinite(point.x)&&Number.isFinite(point.y);
function mapped(point,metadata){let {x,y}=point;const rotation=((metadata.rotation||0)%360+360)%360;if(rotation===90)[x,y]=[1-y,x];else if(rotation===180)[x,y]=[1-x,1-y];else if(rotation===270)[x,y]=[y,1-x];if(metadata.mirrored)x=1-x;return {x,y};}

/** Local diagnostic display only. It never requests media, runs inference,
 * records frames or owns a timer. The phone viewer supplies its existing input.
 */
export class PhoneHandPreview{
 constructor({document=globalThis.document,parent=document?.body,now=()=>globalThis.performance?.now?.()??Date.now(),onClose}={}){
  Object.assign(this,{document,now,onClose});this.visible=false;this.input=null;this.sample=null;this.status={};this.diagnostics={};this.lastDraw=-Infinity;this.previousResultAt=null;this.resultIntervals=[];this.listeners=[];
  if(!document?.createElement||!parent?.appendChild)return;
  const root=document.createElement('section');root.setAttribute('data-phone-hand-preview','');root.setAttribute('aria-label','手勢檢查');
  Object.assign(root.style,{position:'fixed',left:'8px',bottom:'8px',width:'min(440px, calc(100vw - 16px))',maxHeight:'calc(100vh - 110px)',overflowY:'auto',boxSizing:'border-box',background:'#10212ff5',border:'1px solid #6cc5c0',borderRadius:'8px',padding:'10px',zIndex:'2147483001',pointerEvents:'auto',touchAction:'pan-y',color:'#fff',font:'14px/1.45 sans-serif',textAlign:'left',display:'none'});
  const title=document.createElement('strong');title.textContent='手勢檢查 · 場景操作暫停';root.appendChild(title);
  const hint=document.createElement('p');hint.textContent='將整隻手放入鏡頭畫面，先張掌、再試握拳與食指。關閉檢查後，重新張掌才能操作。影像只在本機顯示。';Object.assign(hint.style,{margin:'5px 0'});root.appendChild(hint);
  this.canvas=document.createElement('canvas');this.canvas.width=480;this.canvas.height=360;this.canvas.setAttribute('aria-label','目前鏡頭影像與手部關節');Object.assign(this.canvas.style,{display:'block',width:'100%',height:'auto',maxHeight:'36vh',objectFit:'contain',background:'#000'});root.appendChild(this.canvas);
  this.text=document.createElement('div');Object.assign(this.text.style,{whiteSpace:'pre-line',overflowWrap:'anywhere',margin:'6px 0'});root.appendChild(this.text);
  const close=document.createElement('button');close.textContent='關閉檢查並返回操作';Object.assign(close.style,{padding:'9px',pointerEvents:'auto'});root.appendChild(close);
  const stop=event=>event.stopPropagation?.();for(const type of ['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','click','contextmenu']){root.addEventListener(type,stop);this.listeners.push([root,type,stop]);}
  const leave=event=>{event.stopPropagation?.();if(this.onClose)this.onClose();else this.hide();};close.addEventListener('click',leave);this.listeners.push([close,'click',leave]);
  parent.appendChild(root);this.root=root;this.closeButton=close;try{this.context=this.canvas.getContext?.('2d');}catch{this.context=null;}
 }
 setInput(input,{requestedFacingMode='environment'}={}){this.input=input;this.requestedFacingMode=requestedFacingMode;this.sample=null;this.status={};this.diagnostics={};this.lastDraw=-Infinity;this.previousResultAt=null;this.resultIntervals=[];}
 setSample(sample){this.sample=sample;}
 setStatus(status){this.status=status||{};}
 setDiagnostics(diagnostics){this.diagnostics=diagnostics||{};}
 show(){if(!this.root)return false;this.visible=true;this.root.style.display='block';this.lastDraw=-Infinity;this.update();return true;}
 hide(){this.visible=false;if(this.root)this.root.style.display='none';return true;}
 update(now=this.now()){
  if(!this.visible||now-this.lastDraw<1000/12)return false;this.lastDraw=now;
  let video=null;try{video=this.input?.getVideoElement?.()||null;this.status=this.input?.getStatus?.()||this.status;this.diagnostics=this.input?.getDiagnostics?.()||this.diagnostics;}catch{}
  const diagnostics=this.diagnostics,status=this.status,metadata={...(status.metadata||{}),...(diagnostics.metadata||{})};
  const hands=Array.isArray(diagnostics.hands)?diagnostics.hands:[],sample=this.sample;
  const lines=[`相機：要求${facing(metadata.requestedFacingMode||this.requestedFacingMode)}；裝置回報${facing(metadata.reportedFacingMode)}`,metadata.trackLabel?`裝置名稱：${metadata.trackLabel}`:'裝置名稱：瀏覽器未回報',`影像：${video?.videoWidth||metadata.videoWidth||0} × ${video?.videoHeight||metadata.videoHeight||0}；旋轉 ${metadata.rotation||0}°；${metadata.mirrored?'鏡像':'非鏡像'}`,`狀態：${status.message||'等待相機影像與模型'}`,`偵測 ${Number.isFinite(diagnostics.detectedCount)?diagnostics.detectedCount:hands.length} 隻手；選用${diagnostics.selectedHandedness==='Right'?'右手':diagnostics.selectedHandedness==='Left'?'左手':sample?.handedness==='right'?'右手':sample?.handedness==='left'?'左手':'尚未選定'}`,`原始姿勢：${pose(diagnostics.rawGesture)}；穩定姿勢：${pose(diagnostics.stableGesture||sample?.gesture)}`];
  if(diagnostics.detectedCount===0)lines.push('模型目前沒有偵測到手；先確認畫面內看得到手腕與所有手指。');
  for(const hand of hands){const score=Number.isFinite(hand.confidence)?(hand.confidence*100).toFixed(1)+'%':'未知';lines.push(`${hand.handedness==='Right'?'右手':hand.handedness==='Left'?'左手':'未分類手'}：${pose(hand.rawGesture)}；左右手分類分數 ${score}${hand.rejectionReason?'；未採用：'+rejection(hand.rejectionReason):''}`);}
  if(!hands.length&&Number.isFinite(sample?.confidence))lines.push(`左右手分類分數 ${(sample.confidence*100).toFixed(1)}%（不是手勢可靠度）`);
  else if(hands.length)lines.push('分類分數僅代表左右手判別，不是手勢可靠度。');
  lines.push(`推論 ${number(diagnostics.lastInferenceMs)}；影格年齡 ${number(diagnostics.lastFrameAgeMs)}；已處理 ${diagnostics.processedFrames||0} 幀${diagnostics.staleFrames?'／過期 '+diagnostics.staleFrames+' 幀':''}`);
  if(Number.isFinite(diagnostics.resultAt)&&diagnostics.processedFrames){if(Number.isFinite(this.previousResultAt)&&diagnostics.resultAt>this.previousResultAt){this.resultIntervals.push(diagnostics.resultAt-this.previousResultAt);if(this.resultIntervals.length>8)this.resultIntervals.shift();}this.previousResultAt=diagnostics.resultAt;}
  if(this.resultIntervals?.length)lines.push(`最近結果頻率 ${(1000*this.resultIntervals.length/this.resultIntervals.reduce((sum,value)=>sum+value,0)).toFixed(1)} 次／秒`);
  if(diagnostics.waitingForFrame&&Number.isFinite(diagnostics.inFlightAgeMs))lines.push(`正在處理影格：已等待 ${number(diagnostics.inFlightAgeMs)}`);
  if(diagnostics.lastError)lines.push('診斷：'+diagnostics.lastError);if(this.text)this.text.textContent=lines.join('\n');
  const ctx=this.context;if(!ctx||!video||video.readyState<2||!video.videoWidth||!video.videoHeight||typeof ctx.drawImage!=='function')return true;
  const turn=((metadata.rotation||0)%360+360)%360,swapped=turn===90||turn===270,vw=video.videoWidth,vh=video.videoHeight,rotatedWidth=swapped?vh:vw,rotatedHeight=swapped?vw:vh,scale=Math.min(480/rotatedWidth,360/rotatedHeight),width=Math.max(1,Math.round(rotatedWidth*scale)),height=Math.max(1,Math.round(rotatedHeight*scale));
  if(this.canvas.width!==width)this.canvas.width=width;if(this.canvas.height!==height)this.canvas.height=height;
  try{
   ctx.clearRect(0,0,width,height);ctx.save();ctx.translate(width/2,height/2);ctx.scale(metadata.mirrored?-1:1,1);ctx.rotate(turn*Math.PI/180);ctx.drawImage(video,-vw*scale/2,-vh*scale/2,vw*scale,vh*scale);ctx.restore();
   const overlays=hands.length?hands.map(hand=>({points:hand.landmarks,color:hand.rejectionReason?'#ff9f8c':hand.handedness===diagnostics.selectedHandedness?'#70f0d3':'#8ebeff',raw:true})):sample?.landmarks?.length?[{points:sample.landmarks,color:'#70f0d3',raw:false}]:[];
   for(const overlay of overlays){const points=(overlay.points||[]).map(point=>finite(point)?overlay.raw?mapped(point,metadata):point:null);ctx.strokeStyle=overlay.color;ctx.fillStyle=overlay.color;ctx.lineWidth=2;ctx.beginPath();for(const [a,b]of BONES)if(points[a]&&points[b]){ctx.moveTo(points[a].x*width,points[a].y*height);ctx.lineTo(points[b].x*width,points[b].y*height);}ctx.stroke();for(const point of points)if(point){ctx.beginPath();ctx.arc(point.x*width,point.y*height,3,0,Math.PI*2);ctx.fill();}}
  }catch{try{ctx.restore();}catch{}}
  return true;
 }
 clear(){this.hide();this.input=null;this.sample=null;this.status={};this.diagnostics={};this.previousResultAt=null;this.resultIntervals=[];this.lastDraw=-Infinity;if(this.text)this.text.textContent='相機手勢已停止';try{this.context?.clearRect?.(0,0,this.canvas.width,this.canvas.height);}catch{}}
 destroy(){this.clear();for(const [target,type,fn]of this.listeners)target.removeEventListener?.(type,fn);this.listeners=[];this.root?.remove();this.root=null;this.canvas=null;this.context=null;this.text=null;this.onClose=null;}
}
