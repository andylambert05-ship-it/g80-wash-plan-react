// A small WebGL view of one part. No library, so it adds almost nothing to the app and works offline.
const vertex = `attribute vec3 spot,normal; uniform mat3 turn; uniform vec3 middle; uniform vec2 fit,move; uniform float deep,lift; varying vec3 n;
void main(){vec3 p=turn*(spot-middle); n=turn*normal; gl_Position=vec4(p.xy*fit+move,-p.z*deep-lift,1.);}`
const fragment = `precision mediump float; varying vec3 n; uniform vec4 color; uniform float lit;
void main(){vec3 m=normalize(n); float a=.42+.5*max(dot(m,normalize(vec3(-.35,.55,.76))),0.)+.12*max(dot(m,normalize(vec3(.8,-.2,.5))),0.);
gl_FragColor=vec4(color.rgb*mix(1.,a,lit)*color.a,color.a);}`

export const home = {spin:-32,tilt:-58,zoom:1,x:0,y:0}
export const views = {Top:{...home,spin:0,tilt:0},Side:{...home,spin:0,tilt:-90},Bottom:{...home,spin:32,tilt:-122}}

export function createViewer(canvas) {
  const gl = canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true})
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,source); gl.compileShader(shader); gl.attachShader(program,shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const at = name => gl.getUniformLocation(program,name), spot = gl.getAttribLocation(program,'spot'), normal = gl.getAttribLocation(program,'normal')
  const buffers = [gl.createBuffer(),gl.createBuffer(),gl.createBuffer()]
  let part
  return {
    load(next) {
      part = next
      ;[part.spots,part.normals,part.lines].forEach((data,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buffers[i]);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)})
    },
    draw({spin,tilt,zoom,x,y}) {
      const {width,height} = canvas
      gl.viewport(0,0,width,height); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      if (!part) return
      const s=Math.sin(spin*Math.PI/180),c=Math.cos(spin*Math.PI/180),S=Math.sin(tilt*Math.PI/180),C=Math.cos(tilt*Math.PI/180)
      const rows = [[c,-s,0],[C*s,C*c,-S],[S*s,S*c,C]], span = Math.hypot(...part.size)/2||1
      // Fit the turned outline, so long thin parts still fill the picture.
      const reach = rows.map(row=>row.reduce((sum,v,i)=>sum+Math.abs(v)*part.size[i]/2,0))
      const scale = Math.min(width/reach[0],height/reach[1])*.46*zoom
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
      gl.uniformMatrix3fv(at('turn'),false,[0,1,2].flatMap(i=>rows.map(row=>row[i])))
      gl.uniform3fv(at('middle'),part.middle); gl.uniform2f(at('fit'),scale*2/width,scale*2/height)
      gl.uniform2f(at('move'),x*2/width,-y*2/height); gl.uniform1f(at('deep'),.95/span)
      const paint = (buffer,mode,count,color,lit,lift) => {
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer); gl.enableVertexAttribArray(spot); gl.vertexAttribPointer(spot,3,gl.FLOAT,false,0,0)
        if (lit) {gl.bindBuffer(gl.ARRAY_BUFFER,buffers[1]);gl.enableVertexAttribArray(normal);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,0,0)}
        else {gl.disableVertexAttribArray(normal);gl.vertexAttrib3f(normal,0,0,1)}
        gl.uniform4fv(at('color'),color); gl.uniform1f(at('lit'),lit); gl.uniform1f(at('lift'),lift)
        gl.drawArrays(mode,0,count/3)
      }
      paint(buffers[0],gl.TRIANGLES,part.spots.length,[.98,.62,.27,1],1,0)
      paint(buffers[2],gl.LINES,part.lines.length,[.16,.09,.03,.75],0,.006)
    },
    lost: () => gl.isContextLost(),
    release() {gl.getExtension('WEBGL_lose_context')?.loseContext()},
  }
}

// Phones allow only a few WebGL canvases, so every thumbnail is drawn on one and kept as a picture.
let shared
const pictures = new Map()
export function picture(value,part) {
  if (!pictures.has(value)) {
    if (!shared || shared.viewer?.lost()) {
      const canvas = Object.assign(document.createElement('canvas'),{width:360,height:260})
      shared = {canvas,viewer:createViewer(canvas)}
    }
    if (!shared.viewer) throw Error('3D is unavailable')
    shared.viewer.load(part); shared.viewer.draw(home)
    pictures.set(value,shared.canvas.toDataURL('image/png'))
  }
  return pictures.get(value)
}
