import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir=fileURLToPath(new URL('../public/manhattan/',import.meta.url));
const manifest=JSON.parse(await readFile(new URL('../manhattan-source-manifest.json',import.meta.url),'utf8'));
const upstream='https://raw.githubusercontent.com/'+manifest.source+'/'+manifest.commit+'/public/tiles/';
// Git's object header uses a literal NUL, not the two-character escape sequence.
const check=(bytes,a)=>bytes.length===a.size&&createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex')===a.sha;
await mkdir(dir,{recursive:true});
let cursor=0,done=0;const errors=[];
async function worker(){
  while(cursor<manifest.regions.length && errors.length<12){
    const a=manifest.regions[cursor++],dest=path.join(dir,a.file);
    try{
      try{if(check(await readFile(dest),a)){done++;continue;}}catch{}
      let last;
      for(let attempt=0;attempt<2;attempt++){
        try{
          const res=await fetch(upstream+a.file,{signal:AbortSignal.timeout(12000)});
          if(!res.ok)throw new Error('HTTP '+res.status);
          const bytes=Buffer.from(await res.arrayBuffer());
          if(!check(bytes,a))throw new Error('Git blob hash mismatch');
          await writeFile(dest+'.tmp',bytes);await rename(dest+'.tmp',dest);done++;last=null;break;
        }catch(e){last=e;}
      }
      if(last)throw last;
    }catch(e){errors.push(a.file+': '+String(e));}
  }
}
await Promise.all(Array.from({length:8},worker));
if(done!==manifest.regions.length){await rm(path.join(dir,'full-index.json'),{force:true});console.warn('[manhattan] '+done+'/'+manifest.regions.length+' verified; bundled Midtown remains available',errors.slice(0,5));if(process.env.REQUIRE_FULL_MANHATTAN==='1')throw new Error('Incomplete pinned Manhattan data');}
else{
  const index=await readFile(new URL('../manhattan-full-index.json',import.meta.url));
  await writeFile(path.join(dir,'full-index.json'),index);
  console.log('[manhattan] Verified '+done+' source region blobs');
}
