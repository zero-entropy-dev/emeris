export const skyVertex=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(uv,1,1);
}`;

const common=`
precision highp float;
precision highp sampler2D;
uniform vec3 eye,sun,light;
uniform vec4 turn;
uniform float aspect,scale,focal;
uniform sampler2D field;
float ground(vec2 p){return textureLod(field,(p/scale+.5)/512.,0.).r;}
`;

export const landVertex=`#version 300 es
`+common+`
out vec3 world;
out vec2 shade;
void main(){
  vec2 k=vec2(gl_VertexID%401,gl_VertexID/401)-200.;
  vec2 edge=max(abs(k)-120.,0.);
  vec2 p=floor(eye.xz/3.)*3.+k*3.+sign(k)*edge*edge*.25;
  float h=ground(p);
  world=vec3(p.x,h,p.y);
  vec3 delta=world-eye;
  float fw=dot(delta.xz,vec2(turn.x,-turn.y));
  float right=dot(delta.xz,turn.yx);
  float depth=fw*turn.z-delta.y*turn.w;
  gl_Position=vec4(right*focal/aspect,(delta.y*turn.z+fw*turn.w)*focal,1.0002*depth-.6,depth);
  // Sample the horizon towards the light. Wider samples soften distant shadows.
  float visibility=1.,stepSize=4.;
  for(int i=0;i<20;i++){
    float gap=h+sun.y*stepSize-ground(p+sun.xz*stepSize);
    visibility=min(visibility,smoothstep(-.037,.055,(gap+1.4)/stepSize));
    stepSize=stepSize*1.24+2.;
  }
  float bowl=ground(p+vec2(24,0))+ground(p-vec2(24,0))+ground(p+vec2(0,24))+ground(p-vec2(0,24))-4.*h;
  shade=vec2(visibility,clamp(1.-bowl*.007,.56,1.08));
}`;

const air=`
uniform sampler2D grain;
float noise(vec2 p){return texture(grain,(p+.5)/256.).r;}
float grit(){return (texture(grain,gl_FragCoord.xy/256.).g-.5)*.018;}
vec3 horizon(vec3 ray){
  float facing=pow(max(0.,dot(ray,sun)),5.);
  return vec3(.32,.40,.55)+light*(.23+.44*facing)*vec3(1.12,.87,.71);
}
vec3 mist(vec3 ray){
  float glow=max(dot(ray,sun),0.);
  return light*(pow(glow,42.)*.24+pow(glow,400.)*.17);
}
`;
export const skyFragment=`#version 300 es
`+common+air+`
in vec2 uv;
out vec4 pixel;
void main(){
  float fw=turn.z+turn.w*uv.y/focal;
  vec2 xz=vec2(turn.x,-turn.y)*fw+turn.yx*uv.x*aspect/focal;
  vec3 ray=normalize(vec3(xz.x,turn.z*uv.y/focal-turn.w,xz.y));
  float h=max(0.,ray.y);
  float d=length(ray-sun);
  vec3 zenith=vec3(.025,.109,.235)+light*.042;
  vec3 sky=mix(horizon(ray),zenith,1.-exp(-h*3.9));
  vec2 p=ray.xz/(h+.055)*vec2(1.7,4.5);
  float cloud=noise(p)*.54+noise(2.1*p)*.25+noise(4.4*p)*.12+noise(9.*p)*.06+noise(19.*p)*.03;
  sky=mix(sky,vec3(.38,.38,.5)+light*.64,smoothstep(.44,.83,cloud)*smoothstep(.0,.22,h)*.52);
  sky+=mist(ray)+light*(.45*exp(-d*26.)+1.8*(1.-smoothstep(.013,.015,d)));
  pixel=vec4(sky+grit(),1.);
}`;
export const landFragment=`#version 300 es
`+common+air+`
in vec3 world;
in vec2 shade;
uniform vec3 brush;
out vec4 pixel;
void main(){
  vec2 p=world.xz;
  vec3 ray=normalize(world-eye);
  float dist=distance(world,eye);
  float r=scale*.67;
  float dx=ground(p+vec2(r,0))-ground(p-vec2(r,0));
  float dz=ground(p+vec2(0,r))-ground(p-vec2(0,r));
  float fine=noise(p*.34)+.46*noise(p*1.5)+.22*noise(p*4.);
  float veins=noise(p*.033)+.36*noise(p*.126);
  vec3 n=normalize(vec3(-dx,2.*r,-dz)+vec3(fine-.84,0.,noise(p*.41)-.5)*1.12);
  float direct=dot(n,sun);
  float lit=smoothstep(.0,.85,direct)*.45+max(0.,direct)*.55;
  float high=smoothstep(22.,118.,world.y+veins*38.);
  float stone=smoothstep(.12,.42,1.-n.y+veins*.09);
  vec3 pigment=mix(vec3(.18,.32,.27),vec3(.72,.49,.28),high);
  pigment=mix(pigment,vec3(.42,.36,.39),stone);
  pigment=mix(pigment,vec3(.88,.89,.91),smoothstep(95.,135.,world.y+veins*26.-stone*52.));
  pigment*=.46+fine*.31+veins*.34;
  vec3 ambient=(vec3(.018,.037,.091)+pigment*vec3(.2,.28,.36))*shade.y;
  float rim=pow(1.-max(dot(n,-ray),0.),4.);
  vec3 warm=light*(pigment+.11+rim*.24)*pow(lit,.66)*1.47*shade.x;
  vec3 col=ambient+warm;
  float fog=1.-exp(-dist*.00108*exp(-world.y*.006));
  fog=mix(fog,1.,smoothstep(1100.,1850.,dist));
  col=mix(col,horizon(ray),fog)+mist(ray)*fog;
  if(brush.z>0.){
    float d=length(p-brush.xy)-brush.z;
    float aa=clamp(fwidth(d),.25,5.);
    col=mix(col,vec3(1.,.93,.72),.83*(1.-smoothstep(aa,aa*2.,abs(d)))+.09*(1.-step(0.,d)));
  }
  pixel=vec4(col+grit(),1.);
}`;
