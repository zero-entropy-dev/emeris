import {random} from "../../../sim/spine";
import {side,focal,type Frame,type Place} from "./ground";
import {skyVertex,skyFragment,landVertex,landFragment} from "./shaders";

export function mesh(){
  const out=new Uint32Array(400*400*6);
  let k=0;
  for(let j=0;j<400;j++)for(let i=0;i<400;i++){
    const n=j*401+i;
    out[k++]=n;out[k++]=n+1;out[k++]=n+401;
    out[k++]=n+401;out[k++]=n+1;out[k++]=n+402;
  }
  return out;
}
export function grain(){
  const stream={rngState:309};
  return Uint8Array.from({length:256*256*2},()=>random(stream)*256);
}
export function lighting(l:Place["light"]){
  const d=l.direction*Math.PI/180,e=l.elevation*Math.PI/180;
  const sun=[Math.sin(d)*Math.cos(e),Math.sin(e),-Math.cos(d)*Math.cos(e)];
  const light=[1,3,5].map(i=>parseInt(l.color.slice(i,i+2),16)*l.strength/255);
  return {sun,light};
}

export function renderer(canvas:HTMLCanvasElement){
  const gl=canvas.getContext("webgl2",{antialias:false,alpha:false});
  if(!gl)throw Error("This landscape needs WebGL 2. Saved worlds remain available from the world menu.");
  function link(g:WebGL2RenderingContext,vs:string,fs:string){
    const program=g.createProgram()!;
    for(const [type,source] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]] as const){
      const shader=g.createShader(type)!;
      g.shaderSource(shader,source);g.compileShader(shader);
      if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader)??"Shader compilation failed.");
      g.attachShader(program,shader);g.deleteShader(shader);
    }
    g.linkProgram(program);
    if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program)??"Link failed.");
    const at=(name:string)=>g.getUniformLocation(program,name);
    g.useProgram(program);
    g.uniform1i(at("field"),0);g.uniform1i(at("grain"),1);g.uniform1f(at("focal"),focal);
    return {program,eye:at("eye"),turn:at("turn"),aspect:at("aspect"),scale:at("scale"),brush:at("brush"),light:at("light"),sun:at("sun")};
  }
  const sky=link(gl,skyVertex,skyFragment),land=link(gl,landVertex,landFragment);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  const indices=mesh();
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  for(const unit of [1,0]){
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(unit)gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,256,256,0,gl.RG,gl.UNSIGNED_BYTE,grain());
    else gl.texStorage2D(gl.TEXTURE_2D,1,gl.R16F,side,side);
  }
  gl.depthFunc(gl.LEQUAL);
  return (doc:Place,frame:Frame,data:Float32Array,dirty:boolean,brush?:number[])=>{
    if(dirty)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,side,side,gl.RED,gl.FLOAT,data);
    const {scale}=doc.source,{sun,light}=lighting(doc.light),f=frame;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for(const p of [sky,land]){
      gl.useProgram(p.program);
      gl.uniform1f(p.aspect,canvas.width/canvas.height);
      gl.uniform1f(p.scale,scale);
      gl.uniform4f(p.turn,f.sn,f.cs,f.up,f.down);
      gl.uniform3f(p.eye,f.x*scale,f.eye,f.z*scale);
      gl.uniform3fv(p.sun,sun);gl.uniform3fv(p.light,light);
      if(p===sky){
        gl.disable(gl.DEPTH_TEST);gl.drawArrays(gl.TRIANGLES,0,3);
      }else{
        gl.uniform3fv(p.brush,brush??[0,0,0]);
        gl.enable(gl.DEPTH_TEST);gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_INT,0);
      }
    }
  };
}
