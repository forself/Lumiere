// Pinned, trusted runtime assets only. Scene JSON cannot select inference code,
// models, paths, URLs or additional files. SHA-256 is checked before execution.
export const PHONE_HAND_ASSET_BYTES=40*1024*1024;
export const PHONE_HAND_FILES=Object.freeze([
 {id:'vision',path:'node_modules/@mediapipe/tasks-vision/vision_bundle.js',mime:'text/javascript',bytes:155834,sha256:'e599788a4d752a7f2e8bd99c9075415e496a41a2af35af7a6e5542e07c2ba662'},
 {id:'loader',path:'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js',mime:'text/javascript',bytes:336957,sha256:'63ccda62678e13d5070d638e067406717c299a6e72936979d7c6efc4ae9c272d'},
 {id:'wasm',path:'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm',mime:'application/wasm',bytes:14936533,sha256:'c17c385bfc0000852dacf350f92c19a0e4bc353c2e17d96a866259bc9f68fe8e'},
 {id:'model',path:'src/frontend/assets/phone-hands/hand_landmarker.task',mime:'application/octet-stream',bytes:7819105,sha256:'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'},
 {id:'license',path:'node_modules/@mediapipe/tasks-vision/LICENSE',mime:'text/plain',bytes:12331,sha256:'8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8'},
 {id:'notice',path:'node_modules/@mediapipe/tasks-vision/NOTICE',mime:'text/plain',bytes:1363782,sha256:'62b454ca2d54c648503d8b90f0143a223ca1152b328b3fb4a7c13286f6a574ff'},
 {id:'modelCard',path:'src/frontend/assets/phone-hands/model-card.pdf',mime:'application/pdf',bytes:358044,sha256:'43127ff8a92e22717f0d8c30dab3efef4641a29cbf50b15ae3de001be94ab76b'}
].map(file=>Object.freeze(file)));
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
const exact=(value,fields)=>plain(value)&&Object.keys(value).sort().join(',')===fields.split(',').sort().join(',');
export function validatePhoneHandAssets(value){
 if(!exact(value,'format,version,packageVersion,files')||value.format!=='lumiere-phone-hands-assets'||value.version!==1||value.packageVersion!=='1.3.0'||!Array.isArray(value.files)||value.files.length!==PHONE_HAND_FILES.length)throw Error('相機手勢執行資產格式錯誤。');
 let size=0;
 for(let i=0;i<PHONE_HAND_FILES.length;i++){
  const file=value.files[i],known=PHONE_HAND_FILES[i];
  if(!exact(file,'id,mime,bytes,sha256,base64')||file.id!==known.id||file.mime!==known.mime||file.bytes!==known.bytes||file.sha256!==known.sha256||typeof file.base64!=='string'||file.base64.length!==4*Math.ceil(known.bytes/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64))throw Error('相機手勢執行資產不符合釘選版本。');
  size+=file.base64.length;
 }
 if(size>PHONE_HAND_ASSET_BYTES)throw Error('相機手勢執行資產過大。');return value;
}
export function validateRuntimeAssets(value){
 if(value===undefined)return undefined;
 if(!exact(value,'phoneHands'))throw Error('獨立網頁含未核准的執行資產。');validatePhoneHandAssets(value.phoneHands);return value;
}
