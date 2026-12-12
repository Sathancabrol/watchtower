// Reusable, original low-poly civil assets. All local coordinates are metres,
// Y-up, ground y=0, vehicle front +Z. No external assets or dependencies.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyMesh, addBox, addCylinder, encodeGlb, boundsOf } from './glb.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const output=path.join(root,'public/world3d/assets');
await fs.mkdir(output,{recursive:true});
const C={dark:[37,44,53],window:[73,118,142],tyre:[29,30,32],metal:[121,132,142],green:[61,116,72],wood:[148,103,60]};
const b=(m,x,y,z,w,h,d,c)=>addBox(m,[x,y,z],[w,h,d],c);
const cyl=(m,x,y,z,r,h,c,axis='y',segments=10,rt=r)=>addCylinder(m,[x,y,z],r,h,c,axis,segments,rt);
const assets=[];
async function asset(id,label,category,build){
  const m=emptyMesh();build(m);const filename=id+'.glb'; const file=encodeGlb(m);await fs.writeFile(path.join(output,filename),file);
  assets.push({id,label,category,uri:'assets/'+filename,bounds:boundsOf(m.positions),bytes:file.length,units:'m',up:'Y',forward:category==='vehicle'?'+Z':null,license:'MIT (original Watchtower geometry)'});
}
function wheels(m,halfWidth,zs,r=.34){for(const x of [-halfWidth,halfWidth])for(const z of zs)cyl(m,x,r,z,r,.23,C.tyre,'x',12);}
await asset('car','Voiture','vehicle',m=>{b(m,0,.67,0,1.78,.65,4.28,[54,112,182]);b(m,0,1.18,-.18,1.55,.65,2.05,C.window);b(m,0,1.53,-.2,1.55,.09,1.95,[54,112,182]);wheels(m,.9,[-1.42,1.42]);for(const x of [-.63,.63]){b(m,x,.68,2.16,.35,.18,.06,[239,226,184]);b(m,x,.68,-2.16,.35,.18,.06,[181,42,41]);}});
await asset('van','Utilitaire','vehicle',m=>{b(m,0,1.15,-.32,1.95,1.65,4.5,[225,228,222]);b(m,0,1.25,1.65,1.9,1.4,1.4,[225,228,222]);b(m,0,1.58,2.34,1.55,.55,.06,C.window);wheels(m,1,[-1.65,1.62]);});
await asset('bus','Bus urbain','vehicle',m=>{b(m,0,1.75,0,2.55,2.9,10.5,[222,225,228]);b(m,0,2.35,5.27,2.2,1.05,.06,C.window);for(const x of [-1.28,1.28])for(let z=-4;z<=4;z+=1.6)b(m,x,2.3,z,.05,.95,1.35,C.window);b(m,0,.52,0,2.57,.29,10.55,[54,128,113]);wheels(m,1.16,[-3.25,3.3],.48);});
await asset('truck','Camion civil','vehicle',m=>{b(m,0,1.9,-1.3,2.48,2.65,6.0,[202,209,211]);b(m,0,1.45,2.6,2.43,2,2.5,[224,170,72]);b(m,0,1.98,3.87,2.03,.68,.06,C.window);wheels(m,1.18,[-3.32,-1.8,2.7],.5);});
await asset('tree','Arbre feuillu','vegetation',m=>{cyl(m,0,1.4,0,.18,2.8,C.wood);cyl(m,0,3.4,0,1.7,2.4,C.green,'y',8,.5);cyl(m,0,4.7,0,1.0,1.8,[79,141,84],'y',8,.1);});
await asset('street-light','Lampadaire','street',m=>{cyl(m,0,2.8,0,.075,5.6,C.metal);b(m,0,5.52,.42,.12,.12,.85,C.metal);b(m,0,5.48,.88,.34,.15,.5,[208,208,184]);});
await asset('bench','Banc','street',m=>{b(m,0,.5,0,1.65,.12,.48,C.wood);b(m,0,.88,-.2,1.65,.35,.09,C.wood);for(const x of [-.56,.56]){b(m,x,.24,0,.1,.48,.48,C.dark);b(m,x,.76,-.23,.08,.65,.08,C.dark);}});
await asset('traffic-light','Feu tricolore (statique)','street',m=>{cyl(m,0,1.5,0,.08,3,C.metal);b(m,0,3.25,0,.35,.9,.29,C.dark);for(const [y,c] of [[3.53,[196,50,48]],[3.25,[212,159,43]],[2.97,[48,166,89]]])b(m,0,y,.15,.18,.18,.035,c);});
await asset('bollard','Borne urbaine','street',m=>{cyl(m,0,.47,0,.12,.94,[87,102,110]);cyl(m,0,.84,0,.125,.12,[230,224,167]);});
await fs.writeFile(path.join(output,'catalog.json'),JSON.stringify({schemaVersion:1,assets},null,2)+'\n');
console.log(assets.length+' assets');
