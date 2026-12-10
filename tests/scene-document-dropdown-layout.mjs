import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Dropdown} from '../lib/ui_components/form/Dropdown/Dropdown.js';
import {sceneDocumentDefinition} from '../src/frontend/runtime/SceneDocumentPage.js';

// The library positions floating menus in viewport coordinates. A backdrop-filter
// ancestor creates a different fixed containing block in browsers. Keep this local
// rich-page fix intact rather than changing the shared B4A Dropdown contract.
let checks=0;const check=(condition,label)=>{assert.ok(condition,label);checks++;};
const css=await readFile('src/frontend/styles/layout.css','utf8'),definition=sceneDocumentDefinition(null),nodes=new Map();
const visit=node=>{nodes.set(node.id,node);(node.children||[]).forEach(visit);};visit(definition.root);
const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
function backdropFor(id){
 const classes=nodes.get(id).class_names||[];let value='none';
 for(const [,selectors,body]of rules){const matches=selectors.replace(/\/\*[\s\S]*?\*\//g,'').split(',').some(selector=>{const s=selector.trim();return s===`[data-tool-node="${id}"]`||classes.some(name=>s==='.'+name);});if(!matches)continue;
  const declaration=[...body.matchAll(/(?:^|;)\s*backdrop-filter\s*:\s*([^;]+)/g)].at(-1);if(declaration)value=declaration[1].trim();
 }return value;
}
const oldDocument=globalThis.document,oldWindow=globalThis.window;
globalThis.document={body:{},documentElement:{}};
globalThis.window={innerWidth:963,innerHeight:800,getComputedStyle:element=>element.computedStyle};
try{
 for(const id of ['doc-settings-panel','doc-property-panel'])for(const variant of ['basic','searchable']){
  const backdrop=backdropFor(id);check(backdrop==='none',`${id} cannot create an unaccounted fixed containing block`);
  const panel={parentElement:document.body,computedStyle:{transform:'none',perspective:'none',filter:'none',backdropFilter:backdrop,willChange:'auto',contain:'none'},getBoundingClientRect:()=>({left:606,top:170,width:296,height:500})};
  const anchor={left:677,top:210,bottom:240,width:240},menu={style:{},dataset:{},getBoundingClientRect:()=>({width:240,height:230})};
  const dropdown={options:{variant},container:{parentElement:panel},selector:{getBoundingClientRect:()=>anchor},menu,snapshot:()=>({open:true}),_fixedContainingBlockOffset:Dropdown.prototype._fixedContainingBlockOffset};
  Dropdown.prototype._positionMenu.call(dropdown);
  const left=parseFloat(menu.style.left),top=parseFloat(menu.style.top);check(left===anchor.left&&top===anchor.bottom+4,`${variant} menu is anchored to its actual selector`);check(left+240<=window.innerWidth,`${variant} menu options remain inside the viewport`);
  // This demonstrates the reported failure geometry with the inherited blur:
  // the shared positioning helper returns viewport X, then CSS adds panel X.
  panel.computedStyle.backdropFilter='blur(16px)';const ignoredOffset=dropdown._fixedContainingBlockOffset();check(ignoredOffset.left===0&&left+panel.getBoundingClientRect().left>window.innerWidth,'Regression fixture reproduces the original double-offset cause');
 }
 console.log(`PASS rich dropdown layout: ${checks} checks; both panels and variants retain viewport-positioned, clickable menu geometry.`);
}finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
