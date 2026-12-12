// Pré-calcul hors ligne de bâtiments IGN en 3D Tiles 1.1, à partir d'un
// GeoJSON WGS84. Ne demande jamais de clé ni de service distant.
import * as C from 'cesium';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ensureGeoidReady, geoidHeight } from '../../src/data/geoid.js';
import { emptyMesh, appendMesh, encodeGlb } from './glb.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_OUTPUT = path.join(ROOT, 'public/world3d');
const num = v => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const rad = C.Math.toRadians;
const palette = {
  'Résidentiel': [183,176,155], 'Commercial et services': [151,172,190],
  Industriel: [131,147,155], Annexe: [173,158,133], Sportif: [138,166,153],
  Religieux: [196,182,144], Agricole: [184,170,139], 'Indifférencié': [177,178,174],
};
function finiteCoord(c) { return Array.isArray(c) && c.length>=2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0])<=180 && Math.abs(c[1])<=90; }
function ringPositions(ring) {
  if (!Array.isArray(ring) || ring.length<4 || !ring.every(finiteCoord)) return null;
  const clean = ring.filter((v,i) => !i || v[0]!==ring[i-1][0] || v[1]!==ring[i-1][1]);
  if (clean.length>1 && clean[0][0]===clean.at(-1)[0] && clean[0][1]===clean.at(-1)[1]) clean.pop();
  return clean.length>=3 ? C.Cartesian3.fromDegreesArray(clean.flatMap(v=>v.slice(0,2))) : null;
}
function bboxOfPoints(points) {
  const b = [Infinity,Infinity,-Infinity,-Infinity];
  for (const [x,y] of points) { b[0]=Math.min(b[0],x); b[1]=Math.min(b[1],y); b[2]=Math.max(b[2],x); b[3]=Math.max(b[3],y); }
  return b;
}
function combineBounds(a,b) { return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]; }
function region(b,z0,z1) { return { region:[rad(b[0]),rad(b[1]),rad(b[2]),rad(b[3]),z0,z1] }; }
const freshGroup=()=>({mesh:emptyMesh(),bbox:null,z0:Infinity,z1:-Infinity,count:0});
function addBuilding(group, building) {
  appendMesh(group.mesh, building.mesh);
  group.bbox=group.bbox?combineBounds(group.bbox,building.bbox):building.bbox;
  group.z0=Math.min(group.z0,building.base); group.z1=Math.max(group.z1,building.base+building.height);
  group.count++;
}
function createBuilding(feature, inverse) {
  const p=feature.properties||{};
  const polygons=feature.geometry?.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry?.type==='MultiPolygon'?feature.geometry.coordinates:null;
  if (!polygons?.length || !polygons.every(poly=>Array.isArray(poly)&&poly.length&&poly.every(r=>Array.isArray(r)&&r.length>=4&&r.every(finiteCoord)))) return null;
  const points=polygons.flat(1).flat(1), bbox=bboxOfPoints(points);
  const lon=(bbox[0]+bbox[2])/2, lat=(bbox[1]+bbox[3])/2;
  const h=num(p.hauteur), ground=num(p.altitude_minimale_sol)??num(p.altitude_maximale_sol);
  const height=h!==null&&h>0&&h<500?h:6;
  const base=(ground??0)+geoidHeight(lat,lon);
  const color=palette[p.usage_1]||palette.Indifférencié;
  const mesh=emptyMesh(), scratch=new C.Cartesian3(), local=new C.Cartesian3();
  for (const poly of polygons) {
    const outer=ringPositions(poly[0]), holes=poly.slice(1).map(ringPositions);
    if (!outer||holes.some(h=>!h)) continue;
    try {
      const hierarchy=new C.PolygonHierarchy(outer,holes.map(h=>new C.PolygonHierarchy(h)));
      const g=C.PolygonGeometry.createGeometry(new C.PolygonGeometry({polygonHierarchy:hierarchy,height:base+height,extrudedHeight:base,vertexFormat:C.VertexFormat.POSITION_AND_NORMAL,closeTop:true,closeBottom:true}));
      if (!g?.indices?.length) continue;
      const m=emptyMesh(), xyz=g.attributes.position.values, normals=g.attributes.normal.values;
      for(let j=0;j<xyz.length;j+=3) {
        C.Cartesian3.fromArray(xyz,j,scratch); C.Matrix4.multiplyByPoint(inverse,scratch,local);
        m.positions.push(local.x,local.z,-local.y); // glTF Y-up → Tiles Z-up → ENU
        C.Cartesian3.fromArray(normals,j,scratch); C.Matrix4.multiplyByPointAsVector(inverse,scratch,local);
        m.normals.push(local.x,local.z,-local.y);m.colors.push(...color,255);
      }
      m.indices=Array.from(g.indices);
      appendMesh(mesh,m);
    } catch { continue; }
  }
  if (!mesh.indices.length) return null;
  const width=(bbox[2]-bbox[0])*111320*Math.cos(rad(lat)), depth=(bbox[3]-bbox[1])*111320;
  return {mesh,bbox,lon,lat,base,height,estimatedHeight:height!==h,estimatedGround:ground===null,large:height>=12||width*depth>=260};
}
async function readGeoJSON(file) {
  const raw=await fs.readFile(file);
  return JSON.parse(file.endsWith('.gz')?gunzipSync(raw).toString():raw.toString());
}
export async function buildRegion({input, id, label=id, output=DEFAULT_OUTPUT, source='IGN BD TOPO / Géoplateforme', sourceUrl='', acquiredAt='', coverage=null}) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('ID must contain lowercase letters, numbers or hyphens');
  const data=await readGeoJSON(input);
  if (data.type!=='FeatureCollection'||!Array.isArray(data.features)||!data.features.length) throw new Error('Expected non-empty GeoJSON FeatureCollection');
  if (data.features.length>100000) throw new Error('Import by region (max 100000 buildings per run)');
  let extent=null;
  for (const f of data.features) {
    const points=(f.geometry?.type==='Polygon'?f.geometry.coordinates.flat(1):f.geometry?.type==='MultiPolygon'?f.geometry.coordinates.flat(2):[]).filter(finiteCoord);
    if(points.length){const b=bboxOfPoints(points);extent=extent?combineBounds(extent,b):b;}
  }
  if(!extent||extent[2]-extent[0]>1||extent[3]-extent[1]>1) throw new Error('Expected a local WGS84 region (maximum 1 degree each axis)');
  if (coverage&&(!Array.isArray(coverage)||coverage.length!==4||!coverage.every(Number.isFinite)||coverage[0]>=coverage[2]||coverage[1]>=coverage[3])) throw Error('Invalid coverage bbox');
  await ensureGeoidReady();
  const lon0=(extent[0]+extent[2])/2,lat0=(extent[1]+extent[3])/2;
  const matrix=C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(lon0,lat0,0));
  const inverse=C.Matrix4.inverseTransformation(matrix,new C.Matrix4());
  const groups=new Map(), large=freshGroup(); let bounds=null,z0=Infinity,z1=-Infinity,n=0,estimated=0,groundEstimated=0,failed=0;
  const stepY=.0025,stepX=.0025/Math.cos(rad(lat0));
  for (const f of data.features) {
    const b=createBuilding(f,inverse);if(!b){failed++;continue;}
    const key=`${Math.floor((b.lon-extent[0])/stepX)}-${Math.floor((b.lat-extent[1])/stepY)}`;
    if(!groups.has(key))groups.set(key,freshGroup());
    addBuilding(groups.get(key),b); if(b.large)addBuilding(large,b);
    bounds=bounds?combineBounds(bounds,b.bbox):b.bbox; z0=Math.min(z0,b.base);z1=Math.max(z1,b.base+b.height);
    n++;estimated+=Number(b.estimatedHeight);groundEstimated+=Number(b.estimatedGround);
  }
  if(!n)throw new Error('No valid buildings');
  const dest=path.join(output,'regions',id), temp=dest+'.tmp-'+process.pid;
  await fs.mkdir(temp,{recursive:true});
  try {
    const children=[];
    for(const [key,g] of [...groups.entries()].sort(([a],[b])=>a.localeCompare(b))) {
      const file=`tile-${key}.glb`;await fs.writeFile(path.join(temp,file),encodeGlb(g.mesh));
      children.push({boundingVolume:region(g.bbox,g.z0-2,g.z1+2),geometricError:0,content:{uri:file}});
    }
    const root={transform:C.Matrix4.toArray(matrix),boundingVolume:region(bounds,z0-2,z1+2),geometricError:120,refine:'REPLACE',children};
    if(large.count){await fs.writeFile(path.join(temp,'overview.glb'),encodeGlb(large.mesh));root.content={uri:'overview.glb'};}
    await fs.writeFile(path.join(temp,'tileset.json'),JSON.stringify({asset:{version:'1.1',tilesetVersion:'1'},geometricError:120,root},null,2)+'\n');
    const manifest={id,label,tileset:`regions/${id}/tileset.json`,bbox:coverage||bounds,actualBounds:bounds,buildings:n,overviewBuildings:large.count,tiles:children.length,estimatedHeight:estimated,estimatedGround:groundEstimated,skipped:failed,source,sourceUrl,license:'Licence Ouverte / Open Licence 2.0',acquiredAt,datum:'WGS84 ellipsoidal; IGN orthometric ground + EGM96 approximate correction',geometricDetail:'LOD 0 major buildings; LOD 1 flat-roof extrusions, not surveyed façades',generatedAt:new Date().toISOString()};
    await fs.writeFile(path.join(temp,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    // Never replace a published region silently: a new id versions an update.
    await fs.mkdir(path.dirname(dest),{recursive:true});
    try { await fs.access(dest); throw new Error('Region already exists; use a new versioned id'); } catch (e) { if(e.code!=='ENOENT')throw e; }
    await fs.rename(temp,dest);
    const indexPath=path.join(output,'index.json');
    let index={schemaVersion:1,regions:[]};
    try{index=JSON.parse(await fs.readFile(indexPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    if(!Array.isArray(index.regions))throw new Error('Invalid existing index');
    index.regions=index.regions.filter(x=>x.id!==id && !(x.source===manifest.source && JSON.stringify(x.bbox)===JSON.stringify(manifest.bbox)));index.regions.push(manifest);
    await fs.writeFile(indexPath+'.tmp',JSON.stringify(index,null,2)+'\n');await fs.rename(indexPath+'.tmp',indexPath);
    return manifest;
  }finally{await fs.rm(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=Object.fromEntries(process.argv.slice(2).map(a=>{const i=a.indexOf('=');return i<0?[a.replace(/^--/,'') ,true]:[a.slice(2,i),a.slice(i+1)];}));
  if(!args.input||!args.id){console.error('Usage: node scripts/world3d/build.mjs --input=buildings.geojson[.gz] --id=region-v1 --label="Region" --coverage=west,south,east,north --acquiredAt=YYYY-MM-DD --sourceUrl=https://...');process.exitCode=1;}
  else buildRegion({...args,coverage:args.coverage?args.coverage.split(',').map(Number):null}).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
}
