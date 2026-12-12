import { readFile,stat } from 'node:fs/promises';
const manifest=JSON.parse(await readFile(new URL('../public/audio/dialogue/manifest.json',import.meta.url),'utf8'));
const entries=Object.entries(manifest);
for(const [id,path] of entries){
 if(!/^[a-zA-Z0-9_-]+$/.test(id)||typeof path!=='string'||!/^\/audio\/dialogue\/[a-zA-Z0-9_-]+\.(mp3|ogg|wav)$/.test(path))throw new Error('Invalid dialogue mapping '+id);
 const file=new URL('../public'+path,import.meta.url);
 if((await stat(file)).size<512)throw new Error('Invalid dialogue audio '+path);
}
console.log('Recorded dialogue clips:',entries.length);
if(process.env.REQUIRE_RECORDED_DIALOGUE==='1'&&entries.length===0)throw new Error('No recorded voice assets supplied; release voice requirement not met.');
