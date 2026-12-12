import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodeTileBinary} from '../lib/game/vendor/nycroam/tileBinary';
import type {TileIndex} from '../lib/game/manhattanData';
const dir=new URL('../public/manhattan/',import.meta.url);
const index=JSON.parse(readFileSync(new URL('full-index.json',dir),'utf8')) as TileIndex;
const manifest=JSON.parse(readFileSync(new URL('../manhattan-source-manifest.json',import.meta.url),'utf8')) as {regions:{file:string,sha:string,size:number}[]};
const map=new Map(manifest.regions.map(r=>[r.file,r]));
let count=0,buildings=0,roads=0;
for(const region of Object.values(index.regions)){
  const a=map.get(region.f);if(!a)throw Error('Unpinned region '+region.f);
  const bytes=readFileSync(new URL(region.f,dir));
  const sha=createHash('sha1').update('blob '+bytes.length).update(Buffer.from([0])).update(bytes).digest('hex');
  if(bytes.length!==a.size||sha!==a.sha)throw Error('Region failed integrity '+region.f);
  for(const [key,[offset,length]] of Object.entries(region.t)){
    if(offset<0||offset+length>bytes.length)throw Error('Invalid span '+key);
    const tile=decodeTileBinary(Uint8Array.from(bytes.subarray(offset,offset+length)).buffer);
    if(key!==`${tile.x}_${tile.z}`)throw Error('Invalid tile '+key);
    count++;buildings+=tile.buildings?.length??0;roads+=tile.roads?.length??0;
  }
}
if(count!==3237||buildings<100000||roads<100000)throw Error('Incomplete map data');
console.log('Full geographic source verified:',{count,buildings,roads,regions:map.size});
