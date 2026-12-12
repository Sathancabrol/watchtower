// Pure selection rules, shared by the runtime and its tests.
export function validRegion(r) {
  return r && /^[a-z0-9-]+$/.test(r.id) && typeof r.label==='string'
    && r.tileset===`regions/${r.id}/tileset.json`
    && Array.isArray(r.bbox) && r.bbox.length===4 && r.bbox.every(Number.isFinite)
    && r.bbox[0]<r.bbox[2] && r.bbox[1]<r.bbox[3]
    && r.bbox[0]>=-180 && r.bbox[2]<=180 && r.bbox[1]>=-90 && r.bbox[3]<=90;
}
export function selectRegions(regions, { lon, lat, altitude }, { maxHeight=60000, maxRegions=2, margin=.025 }={}) {
  if (![lon,lat,altitude].every(Number.isFinite)||altitude>maxHeight) return [];
  const d=r=>{
    const [w,s,e,n]=r.bbox;const dx=Math.max(w-lon,0,lon-e)*Math.cos(lat*Math.PI/180),dy=Math.max(s-lat,0,lat-n);
    return Math.hypot(dx,dy);
  };
  return regions.filter(validRegion).filter(r=>d(r)<=margin)
    .sort((a,b)=>d(a)-d(b)||String(b.acquiredAt||'').localeCompare(String(a.acquiredAt||''))||a.id.localeCompare(b.id))
    .slice(0,maxRegions);
}
export function dataStatus(regions,selected,active,assets) {
  return {regions:regions.length,selected:selected.map(r=>r.id),active:[...active],buildings:regions.reduce((n,r)=>n+(Number(r.buildings)||0),0),assets:assets.length};
}
