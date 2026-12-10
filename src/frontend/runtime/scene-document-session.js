import {validateSceneDocument} from './scene-document.js';
import {validateDocumentView} from './scene-document-export.js';

// A tab-local handoff. Private documents and viewpoints are never persisted to
// localStorage, URLs, a server, or a public default scene.
let current=null,pending=false;
const clone=value=>JSON.parse(JSON.stringify(value));
export function setSceneDocumentSession({document,editing=false,view=null}={}){
 if(typeof editing!=='boolean')throw new Error('場景編輯狀態無效。');
 validateSceneDocument(document);if(document.metadata?.savedView!==undefined)validateDocumentView(document.metadata.savedView);if(view!==null)validateDocumentView(view);
 const next={document:clone(document),editing,view:view===null?null:clone(view)};
 current=next;pending=true;return getSceneDocumentSession();
}
export function getSceneDocumentSession(){return current===null?null:clone(current);}
// Consuming the pending arrival does not erase the current shared document.
export function takeSceneDocumentSession(){if(!pending)return null;pending=false;return getSceneDocumentSession();}
export function clearSceneDocumentSession(){current=null;pending=false;}
