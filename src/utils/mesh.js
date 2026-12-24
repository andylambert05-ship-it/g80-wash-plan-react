// Reads the compact part models made by build_previews.py in the private project folder.
// value = JSON [{ mesh: base64 gzip, at: [[x,y,z],…] }], where at places each copy of a repeated part.
// mesh = point count, triangle count, origin and step, then points and triangles as column differences.
export function unpack(bytes) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const points = view.getUint32(0,true), faces = view.getUint32(4,true)
  if (bytes.byteLength !== 24+(points+faces)*6) throw Error('Unreadable part model')
  const origin = [8,12,16].map(i=>view.getFloat32(i,true)), step = view.getFloat32(20,true)
  let at = 24
  const columns = count => {
    const out = new Uint16Array(count*3)
    for (let c=0;c<3;c++) for (let i=0,sum=0;i<count;i++,at+=2) out[i*3+c] = sum = (sum+view.getUint16(at,true))&65535
    return out
  }
  const steps = columns(points), index = columns(faces)
  return {points:Float32Array.from(steps,(v,i)=>origin[i%3]+v*step), index}
}

async function inflate(text) {
  const packed = Uint8Array.from(atob(text),c=>c.charCodeAt(0))
  return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

// Triangles for shading and lines for the sharp edges. Rounded faces are smoothed; corners stay crisp.
export function shape(parts) {
  const spots=[], normals=[], lines=[], low=[1/0,1/0,1/0], high=[-1/0,-1/0,-1/0]
  for (const {points,index,at} of parts) {
    const count = index.length/3, flat = new Float32Array(index.length), touching = new Map(), edges = new Map()
    for (let f=0;f<count;f++) {
      const [a,b,c] = [0,1,2].map(k=>index[f*3+k]*3)
      const u = [0,1,2].map(k=>points[b+k]-points[a+k]), v = [0,1,2].map(k=>points[c+k]-points[a+k])
      flat.set([u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],f*3)
      for (let k=0;k<3;k++) {
        const p = index[f*3+k], q = index[f*3+(k+1)%3], id = Math.min(p,q)*65536+Math.max(p,q)
        touching.has(p)?touching.get(p).push(f):touching.set(p,[f])
        edges.has(id)?edges.get(id).push(f):edges.set(id,[f])
      }
    }
    const cosine = (f,g) => {
      let dot=0,m=0,n=0
      for (let k=0;k<3;k++){const x=flat[f*3+k],y=flat[g*3+k];dot+=x*y;m+=x*x;n+=y*y}
      return m&&n?dot/Math.sqrt(m*n):1
    }
    const local=[], shade=[], ridge=[]
    for (let f=0;f<count;f++) for (let k=0;k<3;k++) {
      const p = index[f*3+k], sum=[0,0,0]
      for (const g of touching.get(p)) if (g===f || cosine(f,g)>.75) for (let j=0;j<3;j++) sum[j]+=flat[g*3+j]
      const size = Math.hypot(...sum)||1
      for (let j=0;j<3;j++) {local.push(points[p*3+j]);shade.push(sum[j]/size)}
    }
    for (const [id,[f,g]] of edges) if (g===undefined || cosine(f,g)<.75)
      for (const p of [Math.floor(id/65536),id%65536]) for (let j=0;j<3;j++) ridge.push(points[p*3+j])
    for (const spot of at) {
      for (let i=0;i<local.length;i++) {
        const v = local[i]+spot[i%3]
        spots.push(v)
        if (v<low[i%3]) low[i%3]=v
        if (v>high[i%3]) high[i%3]=v
      }
      for (const n of shade) normals.push(n)
      ridge.forEach((v,i)=>lines.push(v+spot[i%3]))
    }
  }
  return {spots:new Float32Array(spots),normals:new Float32Array(normals),lines:new Float32Array(lines),
    size:high.map((v,i)=>v-low[i]),middle:high.map((v,i)=>(v+low[i])/2)}
}

const ready = new Map()
export function readModel(value) {
  if (!ready.has(value)) ready.set(value,Promise.all(JSON.parse(value).map(async({mesh,at})=>({...unpack(await inflate(mesh)),at}))).then(shape))
  return ready.get(value)
}
export const sizeText = size => size.map(v=>+v.toFixed(1)).join(' × ')+' mm'
