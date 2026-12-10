import {validateSceneDocument} from './scene-document.js';
import {validateLightingProfile} from './scene-lighting-profile.js';
import {validateRuntimeAssets} from './phone-hand-assets.js';

export function validateRenderableDocument(document){
 validateSceneDocument(document);const profile=document.metadata?.lightingProfile;
 if(profile){validateLightingProfile(profile);const textureId=profile.environment?.textureId;if(textureId&&!document.textures.some(texture=>texture.id===textureId))throw Error('場景照明缺少天空貼圖。');}
 return document;
}

const ENTRY='lumiere-offline/src/frontend/runtime/scene-document-standalone-entry.js';
const bytes=value=>new TextEncoder().encode(value);
const safe=value=>JSON.stringify(value).replace(/[<>&\u2028\u2029]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026','\u2028':'\\u2028','\u2029':'\\u2029'}[c]));
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b64=value=>{const data=bytes(value);let binary='';for(let i=0;i<data.length;i+=32768)binary+=String.fromCharCode(...data.subarray(i,i+32768));return btoa(binary);};
const hash=async value=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(value)))));
const point=(value,length)=>Array.isArray(value)&&value.length===length&&value.every(v=>Number.isFinite(v)&&Math.abs(v)<20000);
export function validateDocumentView(view){
 const keys=Object.keys(view||{}).sort().join(',');if(!view||typeof view!=='object'||Array.isArray(view)||!['fov,lighting,palette,position,quaternion,soundVolume,target,view,walking,zoom','fov,lighting,palette,position,quaternion,soundVolume,target,timeOfDay,view,walking,weather,zoom'].includes(keys))throw Error('保存視點格式錯誤。');
 if(typeof view.view!=='string'||view.view.length>100||typeof view.walking!=='boolean'||!point(view.position,3)||!point(view.target,3)||!point(view.quaternion,4)||Math.abs(Math.hypot(...view.quaternion)-1)>.0001||!Number.isFinite(view.fov)||view.fov<=0||view.fov>=180||!Number.isFinite(view.zoom)||view.zoom<=0||view.zoom>10000||!Number.isFinite(view.soundVolume)||view.soundVolume<0||view.soundVolume>1||!['natural','mixed','interior'].includes(view.lighting)||typeof view.palette!=='string'||view.palette.length>100)throw Error('保存視點含無效數值。');
 if(view.weather!==undefined&&!['clear','cloudy','overcast','rain'].includes(view.weather)||view.timeOfDay!==undefined&&!['dawn','noon','dusk','fullmoon','newmoon','stars'].includes(view.timeOfDay))throw Error('保存天氣或時段無效。');return view;
}
export function captureDocumentView(viewport){
 if(!viewport?.camera)throw Error('場景尚未載入。');if(viewport.vr?.presenting||viewport.vr?.snapshot||viewport.phoneVR?.active||viewport.phoneVR?.pending||viewport.phoneSnapshot)throw Error('請先退出 VR。');
 const state=viewport.getState?.()||viewport.state;
 return validateDocumentView({view:state.view,walking:!!state.walking,position:viewport.camera.position.toArray(),quaternion:viewport.camera.quaternion.toArray(),target:viewport.orbit.target.toArray(),fov:viewport.camera.fov||62,zoom:viewport.camera.zoom||1,lighting:state.lighting||'natural',palette:state.palette||'warm',soundVolume:viewport.getSoundState?.().volume??.45,weather:state.weather||'clear',timeOfDay:state.timeOfDay||'noon'});
}
export function restoreDocumentView(viewport,value){
 if(viewport.phoneVR?.active||viewport.phoneVR?.pending||viewport.phoneSnapshot)throw Error('請先退出手機 VR。');
 validateDocumentView(value);viewport.setView(value.view,true);viewport.setWeather?.(value.weather||'clear');viewport.setTimeOfDay?.(value.timeOfDay||'noon');viewport.setLighting?.(value.lighting);viewport.setPalette?.(value.palette);viewport.setSoundVolume?.(value.soundVolume);viewport.setWalkMode(value.walking);
 if(!value.walking||viewport.canStand(value.position[0],value.position[2],value.position[1])){viewport.camera.position.fromArray(value.position);viewport.camera.quaternion.fromArray(value.quaternion);}
 viewport.camera.fov=value.fov;viewport.camera.zoom=value.zoom;viewport.orbit.target.fromArray(value.target);viewport.camera.updateProjectionMatrix();viewport.camera.updateMatrixWorld(true);viewport.syncAngles?.();viewport.requestRender?.(true);return viewport;
}
export function validateSceneRuntime(runtime){
 if(runtime?.format!=='lumiere-standalone-runtime'||runtime.version!==1||runtime.entry!==ENTRY||!Array.isArray(runtime.modules)||runtime.modules.length>1000||!runtime.modules.length||typeof runtime.css!=='string'||runtime.css.length>4*1024*1024||!runtime.sourceHashes||!Array.isArray(runtime.licenses))throw Error('獨立場景執行包無效。');
 validateRuntimeAssets(runtime.assets);const ids=new Set();let size=bytes(runtime.css).length;
 for(const module of runtime.modules){if(!module||typeof module.path!=='string'||!/^((src\/frontend\/|lib\/(ui_components|page-generator|custom_components)\/|node_modules\/three\/)[A-Za-z0-9_./-]+\.js)$/.test(module.path)||module.path.split('/').some(p=>!p||p==='.'||p==='..')||module.id!=='lumiere-offline/'+module.path||ids.has(module.id)||typeof module.source!=='string'||!/^[a-f0-9]{64}$/.test(module.sha256)||runtime.sourceHashes[module.path]!==module.sha256)throw Error('獨立場景模組無效。');ids.add(module.id);size+=bytes(module.source).length;}
 if(!ids.has(ENTRY)||size>32*1024*1024||/<\s*\/\s*style|@import\b/i.test(runtime.css))throw Error('獨立場景執行包不完整或過大。');
 for(const match of runtime.css.matchAll(/url\(\s*(?:(['"])(.*?)\1|([^)]*))\s*\)/gi))if(!/^(data:|blob:|#)/i.test((match[2]??match[3]).trim()))throw Error('獨立網頁樣式仍依賴外部資源。');
 if(bytes(JSON.stringify(runtime)).length>64*1024*1024)throw Error('獨立場景執行包超過 64 MB。');
 return runtime;
}
export async function createSceneDocumentHtml(document,view,runtime){
 validateRenderableDocument(document);validateDocumentView(view);validateSceneRuntime(runtime);
 const importmap=safe({imports:Object.fromEntries(runtime.modules.map(module=>[module.id,'data:text/javascript;base64,'+b64(module.source)]))}),style=runtime.css.replace(/\r\n?/g,'\n');
 const boot=`import('${ENTRY}').catch(error=>{document.getElementById('scene-document-status').textContent='場景未能啟動：'+error.message;console.error(error);});`;
 const hashes=await Promise.all([hash(importmap),hash(style),hash(boot)]),csp=`default-src 'none'; script-src data: blob: 'wasm-unsafe-eval' 'sha256-${hashes[0]}' 'sha256-${hashes[2]}'; style-src 'sha256-${hashes[1]}'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src data: blob:; worker-src blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
 const payload=safe({document,view,licenses:runtime.licenses,...(runtime.assets?{assets:runtime.assets}:{})});
 const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${escape(csp)}"><title>${escape(document.name)} — 3D 實境</title><link rel="icon" href="data:,"><style>${style}</style><script type="importmap">${importmap}</script></head><body><div id="app"></div><p id="scene-document-status">正在載入完整場景…</p><script type="application/json" id="scene-document-payload">${payload}</script><script type="module">${boot}</script></body></html>`;
 if(bytes(html).length>160*1024*1024)throw Error('獨立網頁超過大小限制。');return html;
}
export async function exportSceneDocumentHtml(document,view,{runtime}={}){
 if(!runtime){const response=await fetch('/src/frontend/runtime/scene-document-runtime.json',{credentials:'same-origin',cache:'no-cache',redirect:'error'});if(!response.ok)throw Error('完整場景的獨立網頁執行包尚未建立。');const raw=await response.text();if(bytes(raw).length>64*1024*1024)throw Error('場景執行包過大。');runtime=JSON.parse(raw);}
 const html=await createSceneDocumentHtml(document,view,runtime);return {blob:new Blob([html],{type:'text/html;charset=utf-8'}),filename:document.name+' — 3D實境.html'};
}
