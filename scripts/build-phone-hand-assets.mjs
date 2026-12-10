import {readFile,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {PHONE_HAND_FILES,validatePhoneHandAssets} from '../src/frontend/runtime/phone-hand-assets.js';

export async function buildPhoneHandAssets(root){
 const absolute=await realpath(root),files=[];
 for(const known of PHONE_HAND_FILES){
  const file=await realpath(path.join(absolute,...known.path.split('/')));
  if(!file.toLowerCase().startsWith((absolute+path.sep).toLowerCase()))throw Error('相機手勢資產超出專案。');
  const data=await readFile(file),sha256=createHash('sha256').update(data).digest('hex');
  if(data.length!==known.bytes||sha256!==known.sha256)throw Error('相機手勢固定資產已異動：'+known.path);
  files.push({id:known.id,mime:known.mime,bytes:known.bytes,sha256,base64:data.toString('base64')});
 }
 return validatePhoneHandAssets({format:'lumiere-phone-hands-assets',version:1,packageVersion:'1.3.0',files});
}
