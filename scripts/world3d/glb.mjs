// Minimal, deterministic glTF 2.0 binary writer. No additional dependency.
export function emptyMesh() { return { positions: [], normals: [], colors: [], indices: [] }; }
export function appendMesh(target, source) {
  const offset = target.positions.length / 3;
  for (const n of source.positions) target.positions.push(n);
  for (const n of source.normals) target.normals.push(n);
  for (const n of source.colors) target.colors.push(n);
  for (const n of source.indices) target.indices.push(n + offset);
}
export function boundsOf(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3, v = positions[i];
    if (!Number.isFinite(v)) throw new Error('Invalid vertex');
    min[axis] = Math.min(min[axis], v); max[axis] = Math.max(max[axis], v);
  }
  return { min, max };
}
export function encodeGlb(mesh) {
  const count = mesh.positions.length / 3;
  if (!count || mesh.normals.length !== count * 3 || mesh.colors.length !== count * 4 || !mesh.indices.length) throw new Error('Invalid mesh arrays');
  if (mesh.indices.some(i => !Number.isInteger(i) || i < 0 || i >= count)) throw new Error('Invalid index');
  const arrays = [new Float32Array(mesh.positions), new Float32Array(mesh.normals), new Uint8Array(mesh.colors), new Uint32Array(mesh.indices)];
  let byteOffset = 0;
  const views = arrays.map((data, i) => {
    const view = { buffer: 0, byteOffset, byteLength: data.byteLength, target: i === 3 ? 34963 : 34962 };
    byteOffset += data.byteLength;
    return view;
  });
  const bin = Buffer.concat(arrays.map(a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
  const { min, max } = boundsOf(arrays[0]);
  const doc = {
    asset: { version: '2.0', generator: 'Watchtower World3D' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1 } }],
    buffers: [{ byteLength: bin.length }], bufferViews: views,
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5121, count, type: 'VEC4', normalized: true },
      { bufferView: 3, componentType: 5125, count: mesh.indices.length, type: 'SCALAR' },
    ],
  };
  const json = Buffer.from(JSON.stringify(doc));
  const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + padded.length + 8 + bin.length, 8);
  header.writeUInt32LE(padded.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, padded, bh, bin]);
}
export function addBox(mesh, center, sizes, color) {
  const [x,y,z] = center, [a,b,c] = sizes.map(v => v / 2);
  const vertices = [[-a,-b,-c],[a,-b,-c],[a,b,-c],[-a,b,-c],[-a,-b,c],[a,-b,c],[a,b,c],[-a,b,c]];
  const faces = [[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]],[[3,7,6,2],[0,1,0]],[[0,1,5,4],[0,-1,0]]];
  for (const [ids,n] of faces) {
    const start = mesh.positions.length / 3;
    for (const i of ids) { const v = vertices[i]; mesh.positions.push(x+v[0],y+v[1],z+v[2]); mesh.normals.push(...n); mesh.colors.push(...color,255); }
    mesh.indices.push(start,start+1,start+2,start,start+2,start+3);
  }
}
export function addCylinder(mesh, center, radius, height, color, axis = 'y', segments = 10, topRadius = radius) {
  const map = ([x,y,z]) => axis === 'x' ? [y,-x,z] : [x,y,z];
  const point = (a,y,r) => { const v = map([Math.cos(a)*r,y,Math.sin(a)*r]); return v.map((n,i)=>n+center[i]); };
  const vert = (pos,n) => { const i=mesh.positions.length/3; mesh.positions.push(...pos); mesh.normals.push(...n); mesh.colors.push(...color,255); return i; };
  for (let i=0;i<segments;i++) {
    const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;
    const n = map([Math.cos((a+b)/2),0,Math.sin((a+b)/2)]);
    const p=[vert(point(a,-height/2,radius),n),vert(point(a,height/2,topRadius),n),vert(point(b,height/2,topRadius),n),vert(point(b,-height/2,radius),n)];
    mesh.indices.push(p[0],p[1],p[2],p[0],p[2],p[3]);
    for (const [s,r] of [[-1,radius],[1,topRadius]]) {
      if (r===0) continue;
      const normal=map([0,s,0]), c=vert(point(0,s*height/2,0),normal), u=vert(point(a,s*height/2,r),normal), v=vert(point(b,s*height/2,r),normal);
      mesh.indices.push(c,...(s===1?[v,u]:[u,v]));
    }
  }
}
