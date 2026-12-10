import {SceneDocumentPage} from './SceneDocumentPage.js';
import {validateSceneDocument} from './scene-document.js';
import {validateDocumentView} from './scene-document-export.js';

export async function mountSceneDocument(payload,container){
 validateSceneDocument(payload?.document);validateDocumentView(payload?.view);
 document.title=payload.document.name+' — 3D 實境';
 const page=new SceneDocumentPage({document:payload.document,standalone:true,initialView:()=>payload.view});
 await page.mount(container);if(!page.viewport?.state.ready){page.destroy();throw Error('完整場景未能完成載入。');}return page;
}
if(typeof document!=='undefined'&&document.getElementById('scene-document-payload')){
 const payload=JSON.parse(document.getElementById('scene-document-payload').textContent),page=await mountSceneDocument(payload,document.getElementById('app'));
 document.getElementById('scene-document-status')?.remove();window.addEventListener('pagehide',()=>page.destroy(),{once:true});
}
