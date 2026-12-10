import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {TourPage} from '../src/frontend/tour/TourPage.js';
import {DynamicPageRenderer} from '../lib/page-generator/DynamicPageRenderer.js';
import {DynamicToolRenderer} from '../lib/page-generator/DynamicToolRenderer.js';

const definition=JSON.parse(await readFile('definitions/tour.page.json','utf8'));
const page=new TourPage({definition}),bindings=[];let checks=0;
const walk=node=>{for(const [option,path] of Object.entries(node.bindings||{}))bindings.push({node,option,path});for(const child of node.children||[])walk(child);for(const tab of node.tabs||[])walk(tab.content);};walk(definition.root);
try{
 // Use the actual page's factory, trusted commands, initial state and both real
 // B4A renderers. An invalid DOM target deliberately stops after real preflight,
 // before any canvas/WebGL component can be mounted in this Node test.
 await assert.rejects(()=>page.mount({}),/mount\(container\) requires a DOM container/);checks++;
 const renderer=page.pageRenderer.getRenderer();assert(renderer instanceof DynamicToolRenderer&&renderer._initialized);checks++;
 assert.equal(renderer.state.tourSoundLabel,'開啟音效');checks++;
 assert(bindings.length>0);checks++;
 for(const {node,option,path} of bindings){let value=renderer.state;for(const key of path.split('.')){assert(Object.hasOwn(value,key),`Missing ${path} for ${node.id}`);value=value[key];checks++;}assert.deepEqual(renderer._createComponentOptions(node).options[option],value);checks++;}
 const missing=new DynamicPageRenderer({...page.pageRenderer.options,state:{}});
 try{await assert.rejects(()=>missing.init(),/Missing bound state path "tourSoundLabel" for node "tour-sound-toggle"/);checks++;}finally{missing.destroy();}
 // The label's later states still pass through B4A's real state mechanism.
 page.renderer=renderer;page.syncSound();assert.equal(renderer.state.tourSoundLabel,'開啟音效');checks++;
 page.scene={audio:{getState:()=>({enabled:true,active:true,paused:false,supported:true,volume:.45})}};page.syncSound();assert.equal(renderer.state.tourSoundLabel,'靜音音效');checks++;
 page.soundBusy=true;page.syncSound();assert.equal(renderer.state.tourSoundLabel,'音效啟動中…');checks++;
 console.log(`PASS tour B4A preflight: ${checks} assertions; actual page state, all definition bindings, trusted commands and real missing-state rejection without a WebGL mount.`);
}finally{page.pageRenderer?.destroy();page.session.destroy();}
