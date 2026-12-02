// GENERADO por herramientas/zeta-shaders/extraer_familias.py desde el Forge. No editar a mano.
export const FAMILIAS = ["KALEIDO", "PLASMA", "TÚNEL", "VORONOI", "ONDAS", "FRACTAL", "RAYMARCH", "TRUCHET", "MOIRÉ", "HEX", "ESPIRAL", "METABALLS", "KIFS", "CAUSTICS", "FLOW", "MÁRMOL", "CRISTAL", "GRID", "MICELIO", "NEBULOSA", "AURORA", "MAGMA", "RAYO", "TINTA", "CORAL", "NEURONA", "REACCIÓN", "DENDRITA", "LIQUEN", "APOLONIO", "CUASICRISTAL", "FILOTAXIS", "GIROIDE", "HIPERESPACIO", "CURL", "TOPO", "PINCELADA", "SUPREMA", "DRIP", "COLLAGE", "GARABATO", "CHLADNI", "ÓRBITA", "CRESTA", "BLOBS", "PHASOR"];
export const SIN_WARP = [5, 6, 12, 16, 17, 21, 22, 23, 25, 27, 29, 30, 31, 32, 33, 37, 39, 42, 44];
export const APOYO = [
 {
  "n": "hash",
  "c": "float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }",
  "d": []
 },
 {
  "n": "hash2",
  "c": "vec2 hash2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }",
  "d": []
 },
 {
  "n": "vnoise",
  "c": "float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*(3.0-2.0*f);\n  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y); }",
  "d": [
   "hash"
  ]
 },
 {
  "n": "fbm",
  "c": "float fbm(vec2 p){ float v=0.0,a=0.55; mat2 m=mat2(1.6,1.2,-1.2,1.6);\n  for(int i=0;i<5;i++){ v+=a*vnoise(p); p=m*p; a*=0.5; } return v; }",
  "d": [
   "vnoise"
  ]
 },
 {
  "n": "voro",
  "c": "float voro(vec2 p){ vec2 g=floor(p),f=fract(p); float f1=1.5,f2=1.5;\n  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y));\n    vec2 r=o+hash2(g+o)-f; float d=dot(r,r);\n    if(d<f1){ f2=f1; f1=d; } else if(d<f2){ f2=d; } } }\n  return clamp((sqrt(f2)-sqrt(f1)), 0.0, 1.0); }",
  "d": [
   "hash2"
  ]
 },
 {
  "n": "julia",
  "c": "float julia(vec2 p, float t){ vec2 c=0.7*vec2(cos(t*0.3),sin(t*0.37)); vec2 z=p*0.55; float it=0.0;\n  for(int i=0;i<28;i++){ z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c; if(dot(z,z)>4.0)break; it+=1.0; } return it/28.0; }",
  "d": []
 },
 {
  "n": "sdf3",
  "c": "float sdf3(vec3 q){ vec3 r=mod(q+1.0,2.0)-1.0; return length(r)-0.46; }",
  "d": []
 },
 {
  "n": "raymarch",
  "c": "float raymarch(vec2 uv, float t){ vec3 ro=vec3(0.0,0.0,t*0.8); vec3 rd=normalize(vec3(uv,1.2));\n  float glow=0.0, d=0.1;\n  for(int i=0;i<28;i++){ float dist=sdf3(ro+rd*d); glow+=0.02/(abs(dist)+0.06); d+=max(abs(dist)*0.6,0.045); if(d>14.0)break; }\n  return clamp(glow*0.13,0.0,1.0); }",
  "d": [
   "sdf3"
  ]
 },
 {
  "n": "truchet",
  "c": "float truchet(vec2 p, float t){ vec2 ip=floor(p),fp=fract(p); if(hash(ip)<0.5)fp.x=1.0-fp.x;\n  float d=min(abs(length(fp)-0.5),abs(length(fp-1.0)-0.5)); return smoothstep(0.07+0.02*sin(t),0.0,d); }",
  "d": [
   "hash"
  ]
 },
 {
  "n": "moire",
  "c": "float moire(vec2 p, float t){ float a=0.0; for(int i=0;i<3;i++){ float an=t*0.2+float(i)*1.047;\n  vec2 q=mat2(cos(an),-sin(an),sin(an),cos(an))*p; a+=sin(q.x*6.0)*sin(q.y*6.0); } return 0.5+0.5*(a/3.0); }",
  "d": []
 },
 {
  "n": "hexs",
  "c": "float hexs(vec2 p, float t){ vec2 s=vec2(1.7320508,1.0); vec2 a=mod(p,s)-s*0.5; vec2 b=mod(p-s*0.5,s)-s*0.5;\n  vec2 gv=dot(a,a)<dot(b,b)?a:b; vec2 id=p-gv; float ed=0.5-max(abs(gv.x)*0.866+abs(gv.y)*0.5,abs(gv.y));\n  float c=hash(floor(id)+0.3); return smoothstep(0.0,0.07,ed)*(0.4+0.6*(0.5+0.5*sin(c*26.0+t*1.6))); }",
  "d": [
   "hash"
  ]
 },
 {
  "n": "espiral",
  "c": "float espiral(vec2 p, float t){ float a=atan(p.y,p.x); float r=length(p); return 0.5+0.5*sin(a*5.0+log(r+0.12)*6.0-t*2.0); }",
  "d": []
 },
 {
  "n": "metaballs",
  "c": "float metaballs(vec2 p, float t){ float v=0.0; for(int i=0;i<5;i++){ float fi=float(i);\n  vec2 c=1.3*vec2(sin(t*0.4+fi*1.7),cos(t*0.33+fi*2.3)); v+=0.33/(length(p-c)+0.05); } return smoothstep(1.5,3.6,v); }",
  "d": []
 },
 {
  "n": "kifs",
  "c": "float kifs(vec2 p, float t){ p*=1.2; float s=1.0,d=1e9; float ang=0.5+0.2*sin(t*0.3);\n  mat2 R=mat2(cos(ang),-sin(ang),sin(ang),cos(ang));\n  for(int i=0;i<6;i++){ p=abs(p)-0.55; p=R*p; p*=1.35; s*=1.35; d=min(d,(length(p)-0.45)/s); } return smoothstep(0.07,0.0,abs(d)); }",
  "d": []
 },
 {
  "n": "caustics",
  "c": "float caustics(vec2 p, float t){ vec2 q=p; for(int i=0;i<4;i++){ float fi=float(i)+1.0;\n  q+=0.5*vec2(sin(q.y*fi*1.3+t),cos(q.x*fi*1.1-t*0.8))/fi; } float c=abs(sin(q.x*2.0)*sin(q.y*2.0)); return pow(1.0-c,2.0); }",
  "d": []
 },
 {
  "n": "flow",
  "c": "float flow(vec2 p, float t){ vec2 q=p; for(int i=0;i<3;i++){ q+=0.4*vec2(fbm(q+t*0.2),fbm(q.yx-t*0.15)); } return fbm(q*1.5); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "marmol",
  "c": "float marmol(vec2 p, float t){ float n=fbm(p*1.5+t*0.1); return 0.5+0.5*sin((p.x+p.y)*1.5+n*6.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "cristal",
  "c": "float cristal(vec2 p, float t){ vec2 g=floor(p),f=fract(p); float f1=1.5; vec2 mr=vec2(0.0);\n  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y));\n    vec2 r=o+0.5+0.4*sin(t*0.5+6.2831*hash2(g+o))-f; float d=dot(r,r); if(d<f1){ f1=d; mr=r; } } } return 0.4+0.6*abs(mr.x+mr.y); }",
  "d": [
   "hash2"
  ]
 },
 {
  "n": "grid",
  "c": "float grid(vec2 uv, float t){ if(uv.y>-0.02) return 0.0; float persp=1.0/(-uv.y);\n  float gx=abs(fract(uv.x*persp*0.5)-0.5); float gz=abs(fract(persp*0.6+t)-0.5);\n  float line=max(smoothstep(0.04,0.0,gx),smoothstep(0.06,0.0,gz)); return line*smoothstep(0.0,-0.7,uv.y); }",
  "d": []
 },
 {
  "n": "micelio",
  "c": "float micelio(vec2 p, float t){ vec2 q=p; q+=0.6*vec2(fbm(p*1.3+t*0.15),fbm(p*1.3+vec2(3.1,1.7)-t*0.12));\n  float n=fbm(q*1.6); float veins=pow(1.0-abs(2.0*n-1.0),3.0);\n  float fine=1.0-abs(2.0*fbm(q*4.0+t*0.2)-1.0); float m=veins*0.85+pow(fine,4.0)*0.6;\n  m*=0.65+0.35*sin(n*12.0-t*2.0); return clamp(m,0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "nebula",
  "c": "float nebula(vec2 p, float t){ vec2 q=p*0.85; q+=vec2(fbm(q+t*0.05),fbm(q+vec2(2.0,5.0)-t*0.04));\n  float gas=pow(fbm(q*1.5),2.0); vec2 sp=floor(p*9.0);\n  float star=step(0.985,hash(sp))*pow(fract(hash(sp)*97.3),18.0); float tw=0.5+0.5*sin(t*3.0+hash(sp)*40.0);\n  return clamp(gas*1.2+star*tw*4.0,0.0,1.0); }",
  "d": [
   "hash",
   "fbm"
  ]
 },
 {
  "n": "aurora",
  "c": "float aurora(vec2 p, float t){ float bands=0.0;\n  for(int i=0;i<4;i++){ float fi=float(i); float x=p.x*1.1+fbm(vec2(p.x*0.6,t*0.2+fi))*1.6;\n    float curtain=fbm(vec2(x*0.8,p.y*0.5-t*0.3+fi*2.0)); float center=sin(x+fi*1.7)*0.45;\n    bands+=smoothstep(0.35,0.7,curtain)*smoothstep(0.9,0.0,abs(p.y-center)); } return clamp(bands*0.7,0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "magma",
  "c": "float magma(vec2 p, float t){ vec2 q=p+0.3*vec2(fbm(p+t*0.1),fbm(p.yx-t*0.08));\n  float crack=smoothstep(0.07,0.0,voro(q*1.4)); float ember=pow(fbm(p*3.0+t*0.35),3.0)*0.5;\n  float rock=fbm(p*2.0)*0.12; return clamp(crack+ember-rock,0.0,1.0); }",
  "d": [
   "fbm",
   "voro"
  ]
 },
 {
  "n": "rayo",
  "c": "float rayo(vec2 p, float t){ float v=0.0;\n  for(int i=0;i<3;i++){ float fi=float(i); float bolt=p.y+(fbm(vec2(p.x*2.2+fi*7.0,t*1.5+fi))-0.5)*1.4;\n    v+=0.011/(abs(bolt)+0.02)*(0.5+0.5*sin(t*18.0+fi*2.0)); } return clamp(v,0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "tinta",
  "c": "float tinta(vec2 p, float t){ vec2 q=p+0.5*vec2(fbm(p*1.2+t*0.1),fbm(p*1.2+vec2(5.0,2.0)-t*0.08));\n  float d=fbm(q*1.7); return clamp(smoothstep(0.56,0.5,d)*0.85+smoothstep(0.66,0.44,d)*0.2,0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "coral",
  "c": "float coral(vec2 p, float t){ vec2 q=p;\n  for(int i=0;i<3;i++){ q+=0.35*vec2(fbm(q*1.5+t*0.08),fbm(q.yx*1.5-t*0.06)); }\n  float branch=smoothstep(0.22,0.0,voro(q*1.8)); float grow=0.5+0.5*sin(fbm(q)*10.0-t*1.5);\n  return clamp(branch*(0.6+0.4*grow),0.0,1.0); }",
  "d": [
   "fbm",
   "voro"
  ]
 },
 {
  "n": "neurona",
  "c": "float neurona(vec2 p, float t){ vec2 q=p+0.3*vec2(fbm(p+t*0.1),fbm(p.yx-t*0.1));\n  float fil=smoothstep(0.05,0.0,voro(q*2.0)); vec2 g=floor(q*2.0);\n  float node=pow(fract(hash(g)*50.0),8.0); float pulse=0.5+0.5*sin(t*4.0+hash(g)*30.0);\n  return clamp(fil*0.8+node*pulse*1.6,0.0,1.0); }",
  "d": [
   "hash",
   "fbm",
   "voro"
  ]
 },
 {
  "n": "reaccion",
  "c": "float reaccion(vec2 p, float t){ float a=fbm(p*2.0+t*0.05); float b=fbm(p*4.2-t*0.04);\n  float turing=a-b*0.6+0.5; float lab=0.5+0.5*sin(turing*16.0-t);\n  float spots=smoothstep(0.35,0.5,fbm(p*3.0+turing)); return clamp(mix(lab,spots,0.4),0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "dendrita",
  "c": "float dendrita(vec2 p, float t){ vec2 q=p*1.4; float ang=atan(q.y,q.x); float r=length(q);\n  float branches=abs(sin(ang*6.0)); float frost=fbm(vec2(r*3.0-t*0.3,ang*3.0));\n  float d=branches*0.5+frost*0.5-r*0.15; return clamp(smoothstep(0.2,0.6,d),0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "liquen",
  "c": "float liquen(vec2 p, float t){ vec2 g=floor(p*1.5),f=fract(p*1.5); float patch=0.0;\n  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y));\n    vec2 c=o+hash2(g+o)-f; float grow=0.35+0.25*sin(t*0.5+hash(g+o)*20.0);\n    patch=max(patch,smoothstep(grow,grow-0.15,length(c))*(0.5+0.5*hash(g+o))); } }\n  return clamp(patch-fbm(p*6.0)*0.3,0.0,1.0); }",
  "d": [
   "hash",
   "hash2",
   "fbm"
  ]
 },
 {
  "n": "apolonio",
  "c": "float apolonio(vec2 p, float t){ vec2 z=p*0.7; float scale=1.0,d=1e9; float s=1.15+0.25*sin(t*0.25);\n  for(int i=0;i<6;i++){ z=-1.0+2.0*fract(0.5*z+0.5); float r2=max(dot(z,z),0.02); float k=s/r2; z*=k; scale*=k; d=min(d,abs(z.y)); }\n  return clamp(1.0-d/scale*7.0,0.0,1.0); }",
  "d": []
 },
 {
  "n": "cuasi",
  "c": "float cuasi(vec2 p, float t){ float v=0.0; p*=2.4;\n  for(int i=0;i<7;i++){ float a=3.14159265*float(i)/7.0; v+=cos(cos(a)*p.x+sin(a)*p.y+t*0.3); }\n  return 0.5+0.5*cos(v*3.14159); }",
  "d": []
 },
 {
  "n": "filotaxis",
  "c": "float filotaxis(vec2 p, float t){ float best=1e9; float ga=2.39996323;\n  for(int i=0;i<40;i++){ float fi=float(i); float r=sqrt(fi/40.0)*2.2; float a=fi*ga+t*0.2;\n    best=min(best, length(p-vec2(cos(a),sin(a))*r)); }\n  return clamp(1.0-best*8.0,0.0,1.0); }",
  "d": []
 },
 {
  "n": "giroide",
  "c": "float giroide(vec2 p, float t){ vec3 q=vec3(p*3.0, t*0.3);\n  float g=sin(q.x)*cos(q.y)+sin(q.y)*cos(q.z)+sin(q.z)*cos(q.x);\n  return 1.0-smoothstep(0.0,0.55,abs(g)); }",
  "d": []
 },
 {
  "n": "hiperespacio",
  "c": "float hiperespacio(vec2 p, float t){ float v=0.0;\n  for(int i=0;i<16;i++){ float fi=float(i)+1.0;\n    float sp=fract(hash(vec2(fi,7.0))*9.0+t*(0.3+0.5*hash(vec2(fi,3.0))));\n    float ang=hash(vec2(fi,5.0))*6.2831; vec2 c=vec2(cos(ang),sin(ang))*sp*2.3;\n    v+=smoothstep(0.05*sp+0.004,0.0,length(p-c))*sp; }\n  return clamp(v,0.0,1.0); }",
  "d": [
   "hash"
  ]
 },
 {
  "n": "curl",
  "c": "float curl(vec2 p, float t){ vec2 q=p; float e=0.1;\n  for(int i=0;i<4;i++){ float n1=fbm(q+vec2(0.0,e)+t*0.1),n2=fbm(q-vec2(0.0,e)+t*0.1);\n    float n3=fbm(q+vec2(e,0.0)+t*0.1),n4=fbm(q-vec2(e,0.0)+t*0.1);\n    q+=0.09*vec2(n1-n2,-(n3-n4))/(2.0*e); }\n  return 0.5+0.5*sin(fbm(q*2.0)*8.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "topo",
  "c": "float topo(vec2 p, float t){ float n=fbm(p*1.2+t*0.08);\n  float lines=abs(fract(n*10.0)-0.5); return smoothstep(0.06,0.0,lines)*0.8+n*0.2; }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "pincelada",
  "c": "float pincelada(vec2 p, float t){ float v=0.0;\n  for(int i=0;i<4;i++){ float fi=float(i); float ang=0.6+fi*0.5; vec2 d=vec2(cos(ang),sin(ang));\n    float along=dot(p,d), across=dot(p,vec2(-d.y,d.x));\n    float stroke=sin(across*3.0+fbm(p*1.5+fi+t*0.1)*4.0);\n    v+=smoothstep(0.3,0.9,stroke)*(0.6+0.4*sin(along*2.0)); }\n  return clamp(v*0.5,0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "suprema",
  "c": "float suprema(vec2 p, float t){ float v=0.0;\n  for(int i=0;i<5;i++){ float fi=float(i); float ang=hash(vec2(fi,1.0))*3.14159; vec2 d=vec2(cos(ang),sin(ang));\n    float pos=dot(p,d)-(hash(vec2(fi,2.0))*4.0-2.0)-sin(t*0.2+fi)*0.3;\n    float w=0.1+hash(vec2(fi,3.0))*0.5;\n    v=max(v, smoothstep(w,w-0.02,abs(pos))*(0.4+0.6*hash(vec2(fi,4.0)))); }\n  return v; }",
  "d": [
   "hash"
  ]
 },
 {
  "n": "drip",
  "c": "float drip(vec2 p, float t){ float x=p.x+fbm(vec2(p.x*1.4, p.y*0.35+t*0.25))*1.3;\n  float band=fbm(vec2(x*2.2, p.y*0.4-t*0.45)); float streak=smoothstep(0.42,0.72,band);\n  return clamp(streak*(0.55+0.45*sin(x*3.5)),0.0,1.0); }",
  "d": [
   "fbm"
  ]
 },
 {
  "n": "collage",
  "c": "float collage(vec2 p, float t){ vec2 q=p*0.7+vec2(0.0,t*0.03); vec2 cell=floor(q); vec2 f=fract(q);\n  float h=hash(cell); float bw=0.05+0.03*hash(cell+7.0);\n  float border=step(bw,f.x)*step(bw,f.y)*step(f.x,1.0-bw)*step(f.y,1.0-bw);\n  float fill=step(0.35,hash(cell+3.0)); return border*fill*(0.3+0.7*h); }",
  "d": [
   "hash"
  ]
 },
 {
  "n": "garabato",
  "c": "float garabato(vec2 p, float t){ float d=1e9;\n  for(int i=0;i<36;i++){ float s=float(i); float a=s*0.42;\n    vec2 c=vec2(sin(a*1.3+t*0.2)+0.8*sin(a*0.7), cos(a*1.1-t*0.15)+0.8*sin(a*0.5))*1.1;\n    d=min(d,length(p-c)); }\n  return clamp(1.0-d*5.0,0.0,1.0); }",
  "d": []
 },
 {
  "n": "chladni",
  "c": "float chladni(vec2 p, float t){ float n=3.0+floor(3.0*sin(t*0.13)+3.0), m2=5.0+floor(2.0*cos(t*0.11)+2.0);\n  float v=sin(n*3.14159*p.x)*sin(m2*3.14159*p.y)-sin(m2*3.14159*p.x)*sin(n*3.14159*p.y);\n  return smoothstep(0.15,0.0,abs(v)); }",
  "d": []
 },
 {
  "n": "orbitrap",
  "c": "float orbitrap(vec2 p, float t){ vec2 z=p*0.8, c=0.72*vec2(cos(t*0.23),sin(t*0.29)); float trap=1e9;\n  for(int i=0;i<24;i++){ z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;\n    trap=min(trap,abs(dot(z,vec2(0.707)))); if(dot(z,z)>16.0)break; }\n  return exp(-3.0*trap); }",
  "d": []
 },
 {
  "n": "ridged",
  "c": "float ridged(vec2 p, float t){ float v=0.0,a=0.55; mat2 m2=mat2(1.6,1.2,-1.2,1.6);\n  for(int i=0;i<5;i++){ float n=1.0-abs(2.0*vnoise(p+t*0.1)-1.0); v+=a*n*n; p=m2*p; a*=0.5; } return v; }",
  "d": [
   "vnoise"
  ]
 },
 {
  "n": "smin2",
  "c": "float smin2(float a, float b, float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }",
  "d": []
 },
 {
  "n": "sdblobs",
  "c": "float sdblobs(vec2 p, float t){ float d=1e9;\n  for(int i=0;i<5;i++){ float fi=float(i);\n    vec2 c=1.2*vec2(sin(t*0.5+fi*2.4),cos(t*0.4+fi*1.9)); float r=0.25+0.15*sin(t+fi);\n    d=smin2(d,length(p-c)-r,0.4); }\n  return clamp(smoothstep(0.02,-0.02,d)+0.35*exp(-8.0*abs(d)),0.0,1.0); }",
  "d": [
   "smin2"
  ]
 },
 {
  "n": "phasor",
  "c": "float phasor(vec2 p, float t){ vec2 g=floor(p),f2=fract(p); vec2 acc=vec2(0.0);\n  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y));\n    vec2 h=hash2(g+o); vec2 c=o+h-f2;\n    float ang=h.x*6.2831+t*0.4;\n    float ph=dot(c,7.0*vec2(cos(ang),sin(ang)))+h.y*6.2831;\n    float w=exp(-4.0*dot(c,c));\n    acc+=w*vec2(cos(ph),sin(ph)); } }\n  return 0.5+0.5*sin(atan(acc.y,acc.x)+t); }",
  "d": [
   "hash2"
  ]
 },
 {
  "n": "kaleido",
  "c": "vec2 kaleido(vec2 uv, float folds){ if(folds<0.5) return uv;\n  float a=atan(uv.y,uv.x); float r=length(uv); float seg=3.14159265/folds;\n  a=abs(mod(a,2.0*seg)-seg); return vec2(cos(a),sin(a))*r; }",
  "d": []
 }
];
export const BLOQUES = [
 "return fbm(p+t*0.15);",
 "float v=sin(p.x*1.5+t)+sin(p.y*1.7-t*0.8)+sin((p.x+p.y)*1.1+t*0.6)+sin(length(p)*2.0-t); return 0.5+0.125*v;",
 "float r=length(p)+0.001; float a=atan(p.y,p.x); float z=1.0/r+t*0.8; return 0.5+0.5*sin(a*4.0+z*1.5)*smoothstep(2.2,0.0,r);",
 "return voro(p*1.2+t*0.1);",
 "float s=0.0; for(int k=0;k<3;k++){ float fk=float(k); vec2 c=vec2(sin(t*0.3+fk*2.1),cos(t*0.27+fk*1.3))*1.2; s+=sin(length(p-c)*3.0-t*1.2); } return 0.5+0.5*(s/3.0);",
 "return julia(p*0.7, t);",
 "return raymarch(p*0.5, t);",
 "return truchet(p, t);",
 "return moire(p, t);",
 "return hexs(p, t);",
 "return espiral(p, t);",
 "return metaballs(p, t);",
 "return kifs(p, t);",
 "return caustics(p, t);",
 "return flow(p, t);",
 "return marmol(p, t);",
 "return cristal(p, t);",
 "return grid(p, t);",
 "return micelio(p, t);",
 "return nebula(p, t);",
 "return aurora(p, t);",
 "return magma(p, t);",
 "return rayo(p, t);",
 "return tinta(p, t);",
 "return coral(p, t);",
 "return neurona(p, t);",
 "return reaccion(p, t);",
 "return dendrita(p, t);",
 "return liquen(p, t);",
 "return apolonio(p, t);",
 "return cuasi(p, t);",
 "return filotaxis(p, t);",
 "return giroide(p, t);",
 "return hiperespacio(p, t);",
 "return curl(p, t);",
 "return topo(p, t);",
 "return pincelada(p, t);",
 "return suprema(p, t);",
 "return drip(p, t);",
 "return collage(p, t);",
 "return garabato(p, t);",
 "return chladni(p, t);",
 "return orbitrap(p, t);",
 "return ridged(p, t);",
 "return sdblobs(p, t);",
 "return phasor(p, t);"
];
