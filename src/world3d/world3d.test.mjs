import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from 'cesium';
import { validRegion, selectRegions, dataStatus } from './selection.js';
import { emptyMesh, addBox, encodeGlb } from '../../scripts/world3d/glb.mjs';
import { buildRegion } from '../../scripts/world3d/build.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)), data=path.join(root,'public/world3d');
const index=JSON.parse(await fs.readFile(path.join(data,'index.json')));
const r=index.regions[0];
const readJson=async p=>JSON.parse(await fs.readFile(p));
function parseGlb(buf){
  assert.equal(buf.readUInt32LE(0),0x46546c67);assert.equal(buf.readUInt32LE(4),2);assert.equal(buf.readUInt32LE(8),buf.length);
  const jlen=buf.readUInt32LE(12);assert.equal(buf.readUInt32LE(16),0x4e4f534a); assert.equal(jlen%4,0);
  const j=JSON.parse(buf.subarray(20,20+jlen).toString());const off=20+jlen;
  assert.equal(buf.readUInt32LE(off+4),0x004e4942);assert.equal(buf.readUInt32LE(off),buf.length-off-8);
  const bin=buf.subarray(off+8);
  for(const v of j.bufferViews)assert.ok(v.byteOffset+v.byteLength<=bin.length);
  const positions=j.accessors[0],indices=j.accessors[3],v=j.bufferViews[3];
  for(let i=0;i<indices.count;i++)assert.ok(bin.readUInt32LE(v.byteOffset+i*4)<positions.count);
  assert.ok(positions.min.every(Number.isFinite));assert.ok(positions.max.every(Number.isFinite));
  return {j,bin};
}
test('selects only nearby regions when zoomed; rejects invalid paths',()=>{
  assert.ok(validRegion(r));assert.deepEqual(selectRegions(index.regions,{lon:3.754,lat:43.447,altitude:1500}).map(x=>x.id),[r.id]);
  assert.deepEqual(selectRegions(index.regions,{lon:3.754,lat:43.447,altitude:100000}),[]);
  assert.deepEqual(selectRegions(index.regions,{lon:2.35,lat:48.85,altitude:1000}),[]);
  assert.equal(validRegion({...r,tileset:'../../x'}),false);
  assert.equal(dataStatus(index.regions,[],[],[]).buildings,4444);
});
test('seed has real provenance, detailed tiles and overview; all GLBs valid',async ()=>{
  assert.equal(r.buildings,4444);assert.equal(r.skipped,0);assert.equal(r.estimatedHeight,27);assert.equal(r.estimatedGround,15);
  assert.ok(r.overviewBuildings>0&&r.overviewBuildings<r.buildings);assert.ok(r.source.includes('IGN'));
  const dir=path.join(data,'regions',r.id), tileset=await readJson(path.join(dir,'tileset.json'));
  assert.equal(tileset.asset.version,'1.1');assert.equal(tileset.root.refine,'REPLACE');assert.equal(tileset.root.children.length,r.tiles);
  assert.ok(tileset.root.geometricError>0);assert.ok(tileset.root.children.every(c=>c.geometricError===0));
  const center=C.Matrix4.getTranslation(C.Matrix4.fromArray(tileset.root.transform),new C.Cartesian3());
  const geo=C.Cartographic.fromCartesian(center);assert.ok(Math.abs(C.Math.toDegrees(geo.longitude)-3.754)<.02);assert.ok(Math.abs(C.Math.toDegrees(geo.latitude)-43.447)<.02);
  for(const t of [tileset.root,...tileset.root.children]){assert.ok(t.boundingVolume.region.every(Number.isFinite));parseGlb(await fs.readFile(path.join(dir,t.content.uri)));}
});
test('asset library contains reusable civil GLBs with valid bounds',async()=>{
  const cat=await readJson(path.join(data,'assets/catalog.json'));assert.equal(cat.assets.length,9);
  for(const a of cat.assets){const raw=await fs.readFile(path.join(data,a.uri));assert.equal(raw.length,a.bytes);parseGlb(raw);assert.ok(Math.abs(a.bounds.min[1])<1e-6);assert.equal(a.units,'m');}
});
test('GLB writer generates valid cube and rejects malformed inputs',()=>{
  const m=emptyMesh();addBox(m,[0,.5,0],[1,1,1],[100,120,140]);const {j}=parseGlb(encodeGlb(m));
  assert.deepEqual(j.accessors[0].min,[-.5,0,-.5]);assert.deepEqual(j.accessors[0].max,[.5,1,.5]);assert.throws(()=>encodeGlb(emptyMesh()));
});
test('local importer works from a GeoJSON and does not overwrite a region',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wt-world3d-test-'));
  try{
    const polygon={type:'Feature',geometry:{type:'Polygon',coordinates:[[[3.75,43.446],[3.7502,43.446],[3.7502,43.4462],[3.75,43.4462],[3.75,43.446]],[[3.75005,43.44605],[3.75005,43.44615],[3.75015,43.44615],[3.75015,43.44605],[3.75005,43.44605]]]},properties:{hauteur:8,altitude_minimale_sol:3}};
    const input=path.join(dir,'input.json');await fs.writeFile(input,JSON.stringify({type:'FeatureCollection',features:[polygon]}));
    const opts={input,id:'test',output:path.join(dir,'out'),coverage:[3.74,43.44,3.76,43.45]};
    const result=await buildRegion(opts);assert.equal(result.buildings,1);assert.equal(result.estimatedHeight,0);
    const tile=await readJson(path.join(opts.output,'regions/test/tileset.json'));assert.equal(tile.root.children.length,1);
    parseGlb(await fs.readFile(path.join(opts.output,'regions/test',tile.root.children[0].content.uri)));
    await assert.rejects(buildRegion(opts),/already exists/);
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});
