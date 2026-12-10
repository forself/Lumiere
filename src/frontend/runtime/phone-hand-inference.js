import {PHONE_HAND_FILES,validateRuntimeAssets} from './phone-hand-assets.js';
import {PHONE_HAND_WORKER_SOURCE} from './phone-hand-worker.js';
const abort=signal=>{if(signal?.aborted)throw Object.assign(Error('相機手勢已停止。'),{name:'AbortError'});};

function embeddedAssets(){
 for(const id of ['lumiere-standalone-payload','scene-document-payload']){
  const element=globalThis.document?.getElementById(id);if(!element)continue;
  // This is the trusted runtime payload, never a property of scene JSON.
  const assets=JSON.parse(element.textContent).assets;validateRuntimeAssets(assets);if(!assets?.phoneHands)throw Error('此獨立網頁尚未包含相機手勢模型，請重新匯出。');return assets.phoneHands;
 }
 return null;
}
async function checkedBytes(known,embedded,signal){
 abort(signal);
 let data;
 if(embedded){const binary=atob(embedded.base64);data=Uint8Array.from(binary,c=>c.charCodeAt(0));}
 else{
  if(!/^https?:$/.test(globalThis.location?.protocol||''))throw Error('請由 Lumiere 網站開啟相機手勢，或使用新版單一 HTML。');
  const response=await fetch('/'+known.path,{signal,credentials:'same-origin',redirect:'error',cache:'force-cache'});if(!response.ok)throw Error('無法載入本機相機手勢資產：'+known.id);
  if(Number(response.headers.get('content-length'))>known.bytes)throw Error('相機手勢資產大小錯誤。');
  if(response.body?.getReader){const reader=response.body.getReader(),chunks=[];let total=0;try{while(true){abort(signal);const value=await reader.read();if(value.done)break;total+=value.value.byteLength;if(total>known.bytes)throw Error('相機手勢資產大小錯誤。');chunks.push(value.value);}data=new Uint8Array(total);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.byteLength;}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
  else data=new Uint8Array(await response.arrayBuffer());
 }
 if(data.byteLength!==known.bytes)throw Error('相機手勢資產大小錯誤：'+known.id);
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!==known.sha256)throw Error('相機手勢資產驗證失敗：'+known.id);abort(signal);return data.buffer;
}

export async function createPhoneHandInference({signal}={}){
 abort(signal);
 if(typeof Worker!=='function'||typeof createImageBitmap!=='function'||!globalThis.crypto?.subtle)throw Error('此瀏覽器不支援本機相機手勢辨識。');
 const embedded=embeddedAssets(),assets={};
 await Promise.all(PHONE_HAND_FILES.filter(file=>['vision','loader','wasm','model'].includes(file.id)).map(async known=>{assets[known.id]=await checkedBytes(known,embedded?.files.find(file=>file.id===known.id),signal);}));abort(signal);
 const url=URL.createObjectURL(new Blob([PHONE_HAND_WORKER_SOURCE],{type:'text/javascript'}));let worker;
 try{worker=new Worker(url,{name:'lumiere-local-hand-inference'});}catch(error){URL.revokeObjectURL(url);throw error;}
 let closed=false,busy=false,nextId=0,lastTimestamp=-1;const pending=new Map();
 const close=()=>{if(closed)return;closed=true;signal?.removeEventListener('abort',close);for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(Error('相機手勢已停止。'));}pending.clear();worker.terminate();URL.revokeObjectURL(url);};
 signal?.addEventListener('abort',close,{once:true});
 worker.onmessage=event=>{const message=event.data||{},entry=pending.get(message.id);if(!entry)return;pending.delete(message.id);clearTimeout(entry.timer);if(message.type==='error')entry.reject(Error(message.message||'相機手勢辨識失敗。'));else entry.resolve(message.result);};
 worker.onerror=event=>{const error=Error(event.message||'相機手勢背景辨識停止。');for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(error);}pending.clear();close();};
 const request=(message,transfer,timeout)=>new Promise((resolve,reject)=>{if(closed){reject(Error('相機手勢已停止。'));return;}const id=++nextId,timer=setTimeout(()=>{pending.delete(id);reject(Error('相機手勢辨識逾時。'));close();},timeout);pending.set(id,{resolve,reject,timer});try{worker.postMessage({...message,id},transfer);}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});
 if(signal?.aborted)close();
 try{await request({type:'init',assets},Object.values(assets),90000);}catch(error){close();throw error;}
 return {
  async processFrame(source,timestamp){
   if(closed)throw Error('相機手勢已停止。');if(busy)throw Error('相機手勢已有一張影像處理中。');
   if(!Number.isFinite(timestamp)||timestamp<0)throw Error('相機影像時間無效。');busy=true;let bitmap;
   try{
    bitmap=typeof ImageBitmap!=='undefined'&&source instanceof ImageBitmap?source:await createImageBitmap(source);
    if(closed){bitmap.close();bitmap=null;throw Error('相機手勢已停止。');}
    lastTimestamp=Math.max(timestamp,lastTimestamp+.001);const frame=bitmap;bitmap=null;
    try{return await request({type:'frame',bitmap:frame,timestamp:lastTimestamp},[frame],15000);}catch(error){frame.close?.();throw error;}
   }finally{bitmap?.close?.();busy=false;}
  },close
 };
}
