import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {STORY_COMMS} from './gadgetsAndStory';
import {EPILOGUE_LINES} from './storyRadio';
import type {CommsMessage} from './types';

test('all fourteen character portraits are packaged and every scripted speaker is mapped',()=>{
 const portraitFiles:Record<CommsMessage['portrait'],string>={hero:'spiderman.jpg',hulk:'hulk.jpg',hulkbuster:'hulkbuster.jpg',maya:'mj.svg',captain:'yuri.svg',vulture:'vulture.jpg',rhino:'rhino.jpg',venom:'venom.jpg',doom:'doom.jpg',shocker:'shocker.jpg',lizard:'lizard.jpg',darkseid:'darkseid.svg',abomination:'abomination.svg',tony:'tony.jpg'};
 const component=readFileSync(new URL('../../components/CharacterPortrait.tsx',import.meta.url),'utf8');
 for(const [id,file] of Object.entries(portraitFiles)){
  assert.ok(component.includes(id+":['"+file+"'"),id+' mapping');
  assert.ok(statSync(new URL('../../public/images/portraits/'+file,import.meta.url)).size>100,id+' asset');
 }
 for(const line of [...Object.values(STORY_COMMS).flat(),...EPILOGUE_LINES])assert.ok(portraitFiles[line.portrait],line.speaker);
});
