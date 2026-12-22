import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {modalViewport} from '../src/design-system/useModalViewport.ts';

test('modal follows the visual viewport when the mobile keyboard opens',()=>{
 assert.deepEqual(modalViewport({height:390,offsetTop:96},844),{height:390,top:96});
 assert.deepEqual(modalViewport({height:844,offsetTop:0},844),{height:844,top:0});
 assert.deepEqual(modalViewport(undefined,844),{height:844,top:0});
 assert.deepEqual(modalViewport({height:0,offsetTop:-8},844),{height:844,top:0});
});

test('authenticated PWA manifest is linked with credentials and has valid install icons',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<link rel="manifest" href="\/manifest.webmanifest" crossorigin="use-credentials"/);
 const manifest=JSON.parse(readFileSync(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
 assert.equal(manifest.id,'/');
 assert.equal(manifest.start_url,'/');
 assert.equal(manifest.scope,'/');
 assert.equal(manifest.display,'standalone');
 assert.equal(manifest.prefer_related_applications,false);
 for(const size of [192,512]){
  const icon=manifest.icons.find((i:{sizes:string;purpose:string})=>i.sizes===size+'x'+size&&i.purpose==='any');
  assert.ok(icon);
  const png=readFileSync(new URL('../public'+icon.src,import.meta.url));
  assert.equal(png.readUInt32BE(16),size);
  assert.equal(png.readUInt32BE(20),size);
 }
 assert.ok(manifest.icons.some((i:{purpose:string})=>i.purpose==='maskable'));
});
