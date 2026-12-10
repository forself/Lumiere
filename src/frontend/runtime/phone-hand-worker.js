// This classic worker is emitted from trusted source, never from scene data.
// All executable and model bytes arrive from the pinned asset allowlist.
function phoneHandWorker(){
 let landmarker=null,closed=false,busy=false;const urls=[],allowed=new Set();
 const originalFetch=self.fetch.bind(self),originalImport=self.importScripts.bind(self);
 self.fetch=(input,options)=>{const url=typeof input==='string'?input:input?.url;if(!allowed.has(url))return Promise.reject(Error('相機手勢禁止外部網路連線。'));return originalFetch(input,options);};
 self.importScripts=(...inputs)=>{if(inputs.some(url=>!allowed.has(url)))throw Error('相機手勢禁止外部程式。');return originalImport(...inputs);};
 // The WASM backend supports fetch; disabling XHR closes its legacy fallback
 // and prevents vendor telemetry from escaping the local worker boundary.
 self.XMLHttpRequest=undefined;self.WebSocket=undefined;self.WebTransport=undefined;
 const error=(id,e)=>self.postMessage({id,type:'error',message:String(e?.message||e).slice(0,1000)});
 self.onmessage=async event=>{
  const message=event.data||{},id=message.id;
  if(message.type==='close'){closed=true;try{landmarker?.close();}finally{landmarker=null;for(const url of urls)URL.revokeObjectURL(url);urls.length=0;}self.close();return;}
  if(closed){message.bitmap?.close?.();return;}
  if(message.type==='init'){
   try{
    const assets=message.assets,make=(name,mime)=>{const url=URL.createObjectURL(new Blob([assets[name]],{type:mime}));urls.push(url);allowed.add(url);return url;};
    const vision=make('vision','text/javascript'),loader=make('loader','text/javascript'),wasm=make('wasm','application/wasm');
    self.importScripts(vision);
    landmarker=await self.Vision.HandLandmarker.createFromOptions({wasmLoaderPath:loader,wasmBinaryPath:wasm},{baseOptions:{modelAssetBuffer:new Uint8Array(assets.model),delegate:'CPU'},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
    if(closed){landmarker.close();landmarker=null;return;}self.postMessage({id,type:'ready'});
   }catch(e){error(id,e);}return;
  }
  if(message.type==='frame'){
   if(busy||!landmarker){message.bitmap?.close?.();error(id,Error('相機手勢尚未就緒。'));return;}busy=true;
   try{const result=landmarker.detectForVideo(message.bitmap,message.timestamp);self.postMessage({id,type:'result',result});}
   catch(e){error(id,e);}finally{message.bitmap?.close?.();busy=false;}
  }
 };
}
export const PHONE_HAND_WORKER_SOURCE='('+phoneHandWorker.toString()+')();';
