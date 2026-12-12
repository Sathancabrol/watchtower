// Pre-baked, keyless, persistent regional meshes. Cesium streams disk tiles;
// no Overpass calls and no runtime extrusion on this path.
import * as Cesium from 'cesium';
import { validRegion, selectRegions, dataStatus } from './selection.js';
import { registerDynamicCredit } from '../data/dataCredits.js';

const BASE = import.meta.env?.BASE_URL || '/';
const worldUrl = file => `${BASE.replace(/\/?$/,'/')}world3d/${file}`;
const STORAGE_KEY='wt-world3d-enabled-v1';
export function initWorld3D(viewer,{isSuppressed=()=>false}={}) {
  let enabled=true;
  try { enabled=localStorage.getItem(STORAGE_KEY)!=='off'; } catch {}
  let regions=[],assets=[],selected=[],destroyed=false,loading=true;
  const ready=new Map(),pending=new Map(),failures=new Map();
  let lastTick=0,quality='auto';
  const el=document.createElement('section');
  el.className='wt-world3d';el.style.cssText='padding:12px;display:grid;gap:9px;font:12px system-ui;color:inherit';
  const header=document.createElement('strong');header.textContent='WORLD DATABASE 3D · BASE LOCALE';
  const btn=document.createElement('button');btn.type='button';btn.className='b-btn';btn.style.cssText='padding:9px;border:1px solid #00a7c1;background:#00333f;color:inherit;border-radius:6px;cursor:pointer';
  const stat=document.createElement('div');stat.setAttribute('role','status');stat.style.lineHeight='1.45';
  const note=document.createElement('small');note.textContent='Volumes à toits plats, source IGN. Hauteurs inconnues estimées et emplacement altimétrique approximatif. Le terrain et le trafic ne sont pas inclus.';
  const pick=document.createElement('select');pick.setAttribute('aria-label','Région World 3D');pick.style.cssText='padding:7px;border-radius:6px;background:#10222e;color:inherit;width:100%';
  const goto=document.createElement('button');goto.type='button';goto.textContent='Aller à la zone';goto.style.cssText='padding:8px;background:#122b38;border:1px solid #426273;color:inherit;border-radius:6px;cursor:pointer';
  const profile=document.createElement('select');profile.setAttribute('aria-label','Qualité 3D');
  for(const [value,label] of [['auto','Qualité automatique'],['eco','Économie (mobile)'],['detail','Détail (PC)']]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;profile.append(opt);}
  profile.style.cssText=pick.style.cssText;
  const catalog=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');summary.textContent='Bibliothèque GLB réutilisable';catalog.append(summary,list);list.style.paddingLeft='18px';
  el.append(header,btn,stat,pick,goto,profile,catalog,note);
  function report(){
    btn.textContent=enabled?'Désactiver la base automatique':'Activer la base automatique';
    btn.setAttribute('aria-pressed',String(enabled));
    goto.disabled=!regions.length;
    if(loading){stat.textContent='Lecture du catalogue local…';return;}
    const active=[...ready].filter(([,t])=>t.show).map(([id])=>id);
    const s=dataStatus(regions,selected,active,assets);
    const availability=s.regions?`${s.regions} zone(s) · ${s.buildings.toLocaleString('fr-FR')} bâtiments · ${s.assets} objets GLB`:'Aucune zone locale installée.';
    let detail=!enabled?'Base en pause.':isSuppressed()?'Vue 3D existante prioritaire (Google/OSM/historique).':s.active.length?`Affichage : ${s.active.join(', ')}` : s.selected.length?'Chargement de tuiles locales…':'Zoome vers une zone couverte.';
    if(enabled&&s.selected.some(id=>failures.has(id)))detail='Tuile indisponible : vérifie les fichiers locaux, puis réactive la base.';
    if(s.active.length&&viewer.terrainProvider instanceof Cesium.EllipsoidTerrainProvider)detail+=' Relief plat : les bâtiments gardent leur altitude absolue et peuvent flotter.';
    stat.textContent=availability+' — '+detail;
  }
  function sse() {
    if(quality==='eco')return 40;if(quality==='detail')return 12;
    return (globalThis.navigator?.hardwareConcurrency||4)<=6?32:20;
  }
  function cameraPosition(){
    const c=viewer.camera.positionCartographic;
    let point=c;
    try{
      const canvas=viewer.scene.canvas;
      const xy=new Cesium.Cartesian2(canvas.clientWidth/2,canvas.clientHeight/2);
      const ray=viewer.camera.getPickRay(xy);
      const ground=ray&&viewer.scene.globe.pick(ray,viewer.scene);
      if(ground)point=Cesium.Cartographic.fromCartesian(ground);
    }catch{}
    return {lon:Cesium.Math.toDegrees(point.longitude),lat:Cesium.Math.toDegrees(point.latitude),altitude:c.height};
  }
  async function loadTile(r) {
    if(pending.has(r.id)||ready.has(r.id)||failures.has(r.id))return;
    pending.set(r.id,true);
    try {
      const tiles=await Cesium.Cesium3DTileset.fromUrl(worldUrl(r.tileset), {
        maximumScreenSpaceError:sse(), dynamicScreenSpaceError:true,
        cacheBytes:48*1024*1024, maximumCacheOverflowBytes:24*1024*1024,
        showCreditsOnScreen:false,
      });
      if(destroyed){tiles.destroy();return;}
      tiles.show=false;
      viewer.scene.primitives.add(tiles);ready.set(r.id,tiles);
      registerDynamicCredit(viewer,{key:'world3d-ign',html:'© IGN — <a href="https://www.data.gouv.fr/datasets/bd-topo-r" target="_blank" rel="noopener">BD TOPO</a> (Licence Ouverte 2.0, World3D, volumes dérivés)'});
    } catch(e){failures.set(r.id,String(e?.message||e));}
    finally{pending.delete(r.id);if(!destroyed){refresh();viewer.scene.requestRender?.();}}
  }
  function refresh(){
    if(destroyed||loading)return;
    selected=enabled&&!isSuppressed()?selectRegions(regions,cameraPosition()):[];
    const wanted=new Set(selected.map(r=>r.id));
    for(const [id,tiles] of ready){const show=wanted.has(id);if(tiles.show!==show){tiles.show=show;viewer.scene.requestRender?.();}tiles.maximumScreenSpaceError=sse();}
    for(const r of selected)void loadTile(r);
    // Bound loaded regions; discarded meshes remain on disk for instant reuse.
    for(const [id,tiles] of ready){if(ready.size<=3)break;if(!wanted.has(id)){viewer.scene.primitives.remove(tiles);ready.delete(id);}}
    report();
  }
  function setEnabled(v){
    enabled=Boolean(v);try{localStorage.setItem(STORAGE_KEY,enabled?'on':'off');}catch{}
    if(enabled)failures.clear();refresh();report();
  }
  btn.addEventListener('click',()=>setEnabled(!enabled));
  profile.addEventListener('change',()=>{quality=profile.value;refresh();viewer.scene.requestRender?.();});
  goto.addEventListener('click',()=>{
    const r=regions.find(r=>r.id===pick.value);if(!r)return;
    const [w,s,e,n]=r.bbox;
    viewer.camera.flyTo({destination:Cesium.Cartesian3.fromDegrees((w+e)/2,(s+n)/2,2200),orientation:{heading:0,pitch:Cesium.Math.toRadians(-75),roll:0}});
  });
  const removeMove=viewer.camera.moveEnd.addEventListener(refresh);
  // Detect other layers becoming visible without a camera move; throttled.
  const timer=globalThis.setInterval(()=>{if(destroyed)return;const now=Date.now();if(now-lastTick>=1000){lastTick=now;refresh();}},1000);
  async function fetchLocal(file){const r=await fetch(worldUrl(file));if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
  const initialise=async()=>{
    const [idx,cat]=await Promise.allSettled([fetchLocal('index.json'),fetchLocal('assets/catalog.json')]);
    if(destroyed)return;
    regions=idx.status==='fulfilled'&&idx.value.schemaVersion===1&&Array.isArray(idx.value.regions)?idx.value.regions.filter(validRegion):[];
    assets=cat.status==='fulfilled'&&Array.isArray(cat.value.assets)?cat.value.assets.filter(a=>/^[a-z0-9-]+$/.test(a.id)&&a.uri===`assets/${a.id}.glb`):[];
    for(const r of regions){const o=document.createElement('option');o.value=r.id;o.textContent=r.label;pick.append(o);}
    for(const a of assets){const li=document.createElement('li'),link=document.createElement('a');link.textContent=a.label+' • '+a.category;link.href=worldUrl(a.uri);link.download=a.id+'.glb';link.style.color='#7ed5e7';li.append(link);list.append(li);}
    loading=false;refresh();report();
  };
  void initialise();
  report();
  return {element:el,setEnabled,active:()=>enabled,refresh,statistics:()=>dataStatus(regions,selected,[...ready].filter(([,t])=>t.show).map(([id])=>id),assets),destroy(){destroyed=true;clearInterval(timer);removeMove();for(const tiles of ready.values())viewer.scene.primitives.remove(tiles);ready.clear();el.remove();}};
}
