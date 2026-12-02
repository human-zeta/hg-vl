// biblioteca.js — shaders para empezar. Cada uno muestra una cosa distinta
// que el motor sabe hacer, escrito para leerse: abrilo, mirá el código, rompelo.

const RUIDO = `float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ruido(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x), u.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*ruido(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=0.5; } return v; }`;

const GIRO_TONO = `vec3 girarTono(vec3 c, float a){ vec3 k=vec3(0.57735); float ca=cos(a), sa=sin(a);
  return c*ca+cross(k,c)*sa+k*dot(k,c)*(1.0-ca); }`;

export const PIEZAS = [
  {
    id: 'plantilla', nombre: 'Plantilla', tecnica: 'lo mínimo de un ISF',
    desc: 'Un encabezado con tres perillas y un main() de seis renglones. El punto de partida para escribir el tuyo.',
    src: `/*{
  "DESCRIPTION": "Plantilla",
  "CREDIT": "tu nombre",
  "ISFVSN": "2",
  "CATEGORIES": ["generator"],
  "INPUTS": [
    {"NAME":"velocidad","TYPE":"float","LABEL":"velocidad","DEFAULT":0.6,"MIN":0,"MAX":3},
    {"NAME":"tinte","TYPE":"color","LABEL":"tinte","DEFAULT":[0.62,0.48,1,1]},
    {"NAME":"centro","TYPE":"point2D","LABEL":"centro","DEFAULT":[0.5,0.5],"MIN":[0,0],"MAX":[1,1]}
  ]
}*/

// Cada INPUT de arriba es una perilla: acá abajo se usa por su nombre.
// isf_FragNormCoord = posición del píxel, de 0 a 1
// RENDERSIZE = tamaño de la imagen en píxeles · TIME = segundos

void main(){
  vec2 uv = isf_FragNormCoord - centro;
  uv.x *= RENDERSIZE.x / RENDERSIZE.y;
  float d = length(uv);
  float anillos = 0.5 + 0.5*cos(d*24.0 - TIME*velocidad*4.0);
  vec3 col = tinte.rgb * anillos * smoothstep(0.9, 0.0, d);
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    id: 'tunel', nombre: 'Túnel neón', tecnica: 'coordenadas polares',
    desc: 'Ángulo y distancia al centro en vez de x e y: con eso solo ya hay un túnel.',
    src: `/*{
  "DESCRIPTION": "Túnel neón",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["generator"],
  "INPUTS": [
    {"NAME":"velocidad","TYPE":"float","LABEL":"velocidad","DEFAULT":1.2,"MIN":0,"MAX":4},
    {"NAME":"lados","TYPE":"float","LABEL":"lados","DEFAULT":6,"MIN":2,"MAX":12},
    {"NAME":"torsion","TYPE":"float","LABEL":"torsión","DEFAULT":0.6,"MIN":-3,"MAX":3},
    {"NAME":"tinte","TYPE":"color","LABEL":"tinte","DEFAULT":[0.62,0.48,1,1]},
    {"NAME":"fondo","TYPE":"color","LABEL":"luz del fondo","DEFAULT":[1,0.25,0.4,1]}
  ]
}*/

void main(){
  vec2 uv = isf_FragNormCoord - 0.5;
  uv.x *= RENDERSIZE.x / RENDERSIZE.y;
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  float z = 1.2/(r+0.03) + TIME*velocidad;              // profundidad: cerca del centro = lejos
  float ang = (a/6.2831 + torsion*0.02*z) * floor(lados);
  float aristas = smoothstep(0.42, 0.5, abs(fract(ang)-0.5));   // líneas a lo largo del túnel
  float aros = smoothstep(0.38, 0.5, abs(fract(z*0.6)-0.5));     // aros que se vienen encima
  float malla = max(aristas, aros);
  vec3 col = tinte.rgb * malla * (0.65+0.35*sin(z*0.9));
  col += tinte.rgb * 0.1 * (1.0-malla);                  // las paredes, apenas
  col *= smoothstep(0.02, 0.4, r);                       // niebla hacia el fondo
  col += fondo.rgb * smoothstep(0.28, 0.0, r) * 0.8;
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    id: 'reaccion', nombre: 'Reacción', tecnica: 'reacción-difusión de Gray-Scott',
    desc: 'Dos sustancias que se comen y se reproducen. Guarda su estado entre cuadros y da ocho pasos por cuadro. Arrastrá sobre la imagen para sembrar.',
    src: `/*{
  "DESCRIPTION": "Reacción",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["generator", "simulation"],
  "INPUTS": [
    {"NAME":"alimento","TYPE":"float","LABEL":"alimento","DEFAULT":0.055,"MIN":0.01,"MAX":0.09},
    {"NAME":"muerte","TYPE":"float","LABEL":"muerte","DEFAULT":0.062,"MIN":0.045,"MAX":0.07},
    {"NAME":"pincel","TYPE":"point2D","LABEL":"sembrar","DEFAULT":[0.5,0.5],"MIN":[0,0],"MAX":[1,1]},
    {"NAME":"reiniciar","TYPE":"event","LABEL":"empezar de nuevo"},
    {"NAME":"fondo","TYPE":"color","LABEL":"fondo","DEFAULT":[0.02,0.01,0.05,1]},
    {"NAME":"tinta","TYPE":"color","LABEL":"tinta","DEFAULT":[0.62,0.48,1,1]},
    {"NAME":"borde","TYPE":"color","LABEL":"borde","DEFAULT":[1,0.3,0.45,1]}
  ],
  "PASSES": [{"TARGET":"sim","PERSISTENT":true,"FLOAT":true,"WIDTH":"$WIDTH/2","HEIGHT":"$HEIGHT/2"}, {"TARGET":"sim"}, {"TARGET":"sim"}, {"TARGET":"sim"}, {"TARGET":"sim"}, {"TARGET":"sim"}, {"TARGET":"sim"}, {"TARGET":"sim"}, {}]
}*/

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }

void main(){
  vec2 uv = isf_FragNormCoord;
  if(PASSINDEX < 8){
    // un paso de la simulación: r = sustancia A, g = sustancia B
    if(FRAMEINDEX < 2 || reiniciar){
      float semilla = step(0.992, hash(floor(uv*RENDERSIZE/5.0)));
      gl_FragColor = vec4(1.0, semilla, 0.0, 1.0);
      return;
    }
    vec2 px = 1.0/RENDERSIZE;
    vec2 c = IMG_NORM_PIXEL(sim, uv).xy;
    vec2 lap = -c
      + 0.2*(IMG_NORM_PIXEL(sim, uv+vec2(px.x,0.0)).xy + IMG_NORM_PIXEL(sim, uv-vec2(px.x,0.0)).xy
           + IMG_NORM_PIXEL(sim, uv+vec2(0.0,px.y)).xy + IMG_NORM_PIXEL(sim, uv-vec2(0.0,px.y)).xy)
      + 0.05*(IMG_NORM_PIXEL(sim, uv+px).xy + IMG_NORM_PIXEL(sim, uv-px).xy
            + IMG_NORM_PIXEL(sim, uv+vec2(px.x,-px.y)).xy + IMG_NORM_PIXEL(sim, uv+vec2(-px.x,px.y)).xy);
    float abb = c.x*c.y*c.y;
    float a = c.x + (1.0*lap.x - abb + alimento*(1.0-c.x));
    float b = c.y + (0.5*lap.y + abb - (muerte+alimento)*c.y);
    vec2 d = (uv-pincel)*vec2(RENDERSIZE.x/RENDERSIZE.y, 1.0);
    b += 0.25*smoothstep(0.02, 0.0, length(d));
    gl_FragColor = vec4(clamp(a,0.0,1.0), clamp(b,0.0,1.0), 0.0, 1.0);
    return;
  }
  // último pase: del estado al color
  float b = IMG_NORM_PIXEL(sim, uv).y;
  vec2 px = 1.5/RENDERSIZE;
  float relieve = IMG_NORM_PIXEL(sim, uv+px).y - IMG_NORM_PIXEL(sim, uv-px).y;
  vec3 col = mix(fondo.rgb, tinta.rgb, smoothstep(0.05, 0.3, b));
  col = mix(col, borde.rgb, smoothstep(0.28, 0.42, b));
  col += relieve*1.6;
  gl_FragColor = vec4(max(col,0.0), 1.0);
}
`,
  },
  {
    id: 'eco', nombre: 'Eco', tecnica: 'realimentación de video',
    desc: 'Cada cuadro es el anterior, un poco más grande, girado y corrido de tono, más una figura nueva. La cámara apuntando al monitor, en GLSL.',
    src: `/*{
  "DESCRIPTION": "Eco",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["generator", "feedback"],
  "INPUTS": [
    {"NAME":"copias","TYPE":"float","LABEL":"copias","DEFAULT":5,"MIN":1,"MAX":8},
    {"NAME":"zoom","TYPE":"float","LABEL":"zoom","DEFAULT":1.03,"MIN":0.92,"MAX":1.1},
    {"NAME":"giro","TYPE":"float","LABEL":"giro","DEFAULT":0.025,"MIN":-0.2,"MAX":0.2},
    {"NAME":"persistencia","TYPE":"float","LABEL":"persistencia","DEFAULT":0.972,"MIN":0.8,"MAX":0.999},
    {"NAME":"tono","TYPE":"float","LABEL":"corrimiento de tono","DEFAULT":0.3,"MIN":0,"MAX":1},
    {"NAME":"velocidad","TYPE":"float","LABEL":"velocidad","DEFAULT":0.9,"MIN":0,"MAX":3},
    {"NAME":"figura","TYPE":"long","LABEL":"figura","DEFAULT":0,"VALUES":[0,1,2],"LABELS":["aro","cruz","punto"]},
    {"NAME":"tinte","TYPE":"color","LABEL":"tinte","DEFAULT":[0.62,0.48,1,1]}
  ],
  "PASSES": [{"TARGET":"eco","PERSISTENT":true,"FLOAT":true}, {}]
}*/

vec3 girarTono(vec3 c, float a){ vec3 k=vec3(0.57735); float ca=cos(a), sa=sin(a);
  return c*ca+cross(k,c)*sa+k*dot(k,c)*(1.0-ca); }

void main(){
  vec2 uv = isf_FragNormCoord;
  if(PASSINDEX == 0){
    float asp = RENDERSIZE.x/RENDERSIZE.y;
    vec2 c = (uv-0.5)*vec2(asp, 1.0);
    // de dónde viene este píxel en el cuadro anterior
    float ca = cos(giro), sa = sin(giro);
    vec2 q = mat2(ca,-sa,sa,ca)*(c/zoom);
    vec3 antes = IMG_NORM_PIXEL(eco, q/vec2(asp,1.0)+0.5).rgb * persistencia;
    antes = max(girarTono(antes, tono*0.35), 0.0);
    // las figuras nuevas: una que se pasea, repetida en ronda
    vec2 e0 = 0.24*vec2(cos(TIME*velocidad), sin(TIME*velocidad*1.31));
    float n = floor(copias), trazo = 0.0;
    for(int k=0;k<8;k++){
      if(float(k) >= n) break;
      float an = 6.2831*float(k)/n;
      vec2 e = mat2(cos(an),-sin(an),sin(an),cos(an))*e0;
      float d = length(c-e);
      if(figura == 0) d = abs(d-0.05);
      if(figura == 1) d = min(abs(c.x-e.x)+step(0.07,abs(c.y-e.y)), abs(c.y-e.y)+step(0.07,abs(c.x-e.x)));
      if(figura == 2) d -= 0.012;
      trazo = max(trazo, smoothstep(0.009, 0.0, d));
    }
    gl_FragColor = vec4(max(antes, tinte.rgb*trazo), 1.0);
    return;
  }
  gl_FragColor = vec4(IMG_THIS_PIXEL(eco).rgb, 1.0);
}
`,
  },
  {
    id: 'tinta', nombre: 'Tinta', tecnica: 'advección por ruido de rotor',
    desc: 'La imagen del cuadro anterior se arrastra por un campo de remolinos y se le suma una gota de color. Arrastrá para mover la gota.',
    src: `/*{
  "DESCRIPTION": "Tinta",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["generator", "simulation"],
  "INPUTS": [
    {"NAME":"gota","TYPE":"point2D","LABEL":"gota","DEFAULT":[0.5,0.5],"MIN":[0,0],"MAX":[1,1]},
    {"NAME":"remolino","TYPE":"float","LABEL":"remolino","DEFAULT":1.1,"MIN":0,"MAX":3},
    {"NAME":"escala","TYPE":"float","LABEL":"tamaño de los remolinos","DEFAULT":2.6,"MIN":0.8,"MAX":7},
    {"NAME":"disipar","TYPE":"float","LABEL":"cuánto dura","DEFAULT":0.996,"MIN":0.94,"MAX":1},
    {"NAME":"velocidad","TYPE":"float","LABEL":"velocidad","DEFAULT":0.5,"MIN":0,"MAX":2},
    {"NAME":"caudal","TYPE":"float","LABEL":"caudal","DEFAULT":0.22,"MIN":0,"MAX":1}
  ],
  "PASSES": [{"TARGET":"tinta","PERSISTENT":true,"FLOAT":true}, {}]
}*/

${RUIDO}

// rotor de un campo de ruido: un flujo que no se junta ni se separa, como un líquido
vec2 rotor(vec2 p){
  float e = 0.02;
  float n1 = fbm(p+vec2(0.0,e)), n2 = fbm(p-vec2(0.0,e));
  float n3 = fbm(p+vec2(e,0.0)), n4 = fbm(p-vec2(e,0.0));
  return vec2(n1-n2, -(n3-n4))/(2.0*e);
}

void main(){
  vec2 uv = isf_FragNormCoord;
  float asp = RENDERSIZE.x/RENDERSIZE.y;
  if(PASSINDEX == 0){
    vec2 p = (uv-0.5)*vec2(asp,1.0)*escala;
    vec2 v = rotor(p + TIME*0.07*velocidad)*remolino*0.011;
    vec3 antes = IMG_NORM_PIXEL(tinta, uv - v/vec2(asp,1.0)).rgb * disipar;
    // dos gotas que giran alrededor del punto, enfrentadas
    vec2 orbita = 0.27*vec2(cos(TIME*velocidad), sin(TIME*velocidad*0.74));
    vec2 g1 = (uv-gota)*vec2(asp,1.0) - orbita;
    vec2 g2 = (uv-gota)*vec2(asp,1.0) + orbita;
    vec3 c1 = 0.5+0.5*cos(6.2831*(TIME*0.05+vec3(0.0,0.33,0.67)));
    vec3 c2 = 0.5+0.5*cos(6.2831*(TIME*0.05+0.5+vec3(0.0,0.33,0.67)));
    antes += (c1*smoothstep(0.05, 0.0, length(g1)) + c2*smoothstep(0.05, 0.0, length(g2))) * caudal;
    gl_FragColor = vec4(antes, 1.0);
    return;
  }
  vec3 col = IMG_THIS_PIXEL(tinta).rgb;
  col = 1.0-exp(-col*1.5);                 // comprimir las luces altas en vez de quemarlas
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    id: 'nave', nombre: 'Nave', tecnica: 'raymarching de distancias (SDF)',
    desc: 'Una columnata infinita sin un solo polígono: una función dice a qué distancia está la piedra y el rayo avanza de a esa distancia.',
    src: `/*{
  "DESCRIPTION": "Nave",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["generator", "3d"],
  "INPUTS": [
    {"NAME":"avance","TYPE":"float","LABEL":"avance","DEFAULT":0.8,"MIN":0,"MAX":4},
    {"NAME":"torsion","TYPE":"float","LABEL":"torsión","DEFAULT":0.25,"MIN":-1.5,"MAX":1.5},
    {"NAME":"niebla","TYPE":"float","LABEL":"niebla","DEFAULT":0.09,"MIN":0.01,"MAX":0.3},
    {"NAME":"luz","TYPE":"color","LABEL":"luz","DEFAULT":[0.62,0.48,1,1]},
    {"NAME":"aire","TYPE":"color","LABEL":"aire","DEFAULT":[1,0.3,0.42,1]}
  ]
}*/

mat2 giro(float a){ return mat2(cos(a),-sin(a),sin(a),cos(a)); }

float escena(vec3 p){
  p.xy = giro(p.z*torsion*0.08)*p.xy;
  vec3 q = p;
  q.z = mod(q.z+1.5, 3.0)-1.5;                       // repetir a lo largo
  q.x = abs(q.x)-2.2;                                // espejar a los lados
  float columna = length(q.xz)-0.32;
  float arco = max(abs(length(vec2(p.x, p.y-1.3))-2.2)-0.16, abs(q.z)-0.22);
  arco = max(arco, 1.3-p.y);                         // solo la mitad de arriba del aro
  float piso = p.y+1.7;
  return min(min(columna, arco), piso);
}

vec3 normal(vec3 p){
  vec2 e = vec2(0.002, 0.0);
  return normalize(vec3(escena(p+e.xyy)-escena(p-e.xyy), escena(p+e.yxy)-escena(p-e.yxy), escena(p+e.yyx)-escena(p-e.yyx)));
}

void main(){
  vec2 uv = isf_FragNormCoord-0.5;
  uv.x *= RENDERSIZE.x/RENDERSIZE.y;
  float z = TIME*avance;
  vec3 ojo = vec3(0.0, -0.2+0.15*sin(TIME*0.4), z);
  vec3 rayo = normalize(vec3(uv, 0.9));
  rayo.xy = giro(0.12*sin(TIME*0.23))*rayo.xy;
  float d = 0.0, paso = 0.0;
  for(int i=0;i<72;i++){
    paso = escena(ojo+rayo*d);
    if(paso < 0.002 || d > 40.0) break;
    d += paso*0.9;
  }
  vec3 col = vec3(0.0);
  if(d < 40.0){
    vec3 p = ojo+rayo*d, n = normal(p);
    vec3 farol = vec3(0.0, 0.4, z+4.0);              // una luz que viaja adelante
    vec3 l = farol-p; float dist2 = dot(l,l); l = normalize(l);
    float difusa = max(dot(n,l), 0.0)*3.4/(1.0+dist2*0.22);
    float oclusion = clamp(escena(p+n*0.35)/0.35, 0.0, 1.0);   // los rincones, más oscuros
    float contra = pow(1.0-max(dot(n,-rayo), 0.0), 3.0);
    col = luz.rgb*difusa*(0.3+0.7*oclusion) + aire.rgb*contra*0.18;
  }
  col = mix(aire.rgb*0.14, col, exp(-d*niebla));     // la niebla se come lo lejano
  col = col/(1.0+col*0.7);                           // que las luces altas no se quemen
  col = pow(col, vec3(0.8));
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    id: 'espectro', nombre: 'Espectro', tecnica: 'audio como textura (audioFFT)',
    desc: 'El espectro del sonido llega como una textura de un renglón. Prendé el micrófono o cargá un tema en Controles → Audio.',
    src: `/*{
  "DESCRIPTION": "Espectro",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["generator", "audio"],
  "INPUTS": [
    {"NAME":"espectro","TYPE":"audioFFT","LABEL":"espectro"},
    {"NAME":"ganancia","TYPE":"float","LABEL":"ganancia","DEFAULT":1.2,"MIN":0,"MAX":3},
    {"NAME":"radio","TYPE":"float","LABEL":"radio","DEFAULT":0.17,"MIN":0.05,"MAX":0.35},
    {"NAME":"giro","TYPE":"float","LABEL":"giro","DEFAULT":0.15,"MIN":-1,"MAX":1},
    {"NAME":"grave","TYPE":"color","LABEL":"graves","DEFAULT":[1,0.3,0.42,1]},
    {"NAME":"agudo","TYPE":"color","LABEL":"agudos","DEFAULT":[0.62,0.48,1,1]}
  ]
}*/

void main(){
  vec2 uv = isf_FragNormCoord-0.5;
  uv.x *= RENDERSIZE.x/RENDERSIZE.y;
  float r = length(uv);
  float a = atan(uv.y, uv.x) + TIME*giro;
  float x = abs(fract(a/6.2831+0.5)-0.5)*2.0;          // 0..1, espejado: graves arriba y abajo
  float barra = floor(x*64.0)/64.0;
  float v = IMG_NORM_PIXEL(espectro, vec2(barra*0.7, 0.5)).r * ganancia;
  v = max(v, 0.05+0.04*sin(barra*40.0-TIME*2.0));      // sin sonido, respira igual
  float hueco = smoothstep(0.35, 0.5, abs(fract(x*64.0)-0.5));
  float largo = radio + v*0.3;
  float cuerpo = smoothstep(radio-0.004, radio, r) * smoothstep(largo+0.004, largo, r) * (1.0-hueco);
  vec3 col = mix(grave.rgb, agudo.rgb, x) * cuerpo;
  float graves = IMG_NORM_PIXEL(espectro, vec2(0.02, 0.5)).r;
  col += grave.rgb * smoothstep(radio, 0.0, r) * (0.15+graves*0.9*ganancia);
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    id: 'camara', nombre: 'Señal rota', tecnica: 'filtro sobre imagen, video o cámara',
    desc: 'Un shader que no genera: recibe una imagen y la rompe. En Controles elegí una foto, un video o la cámara.',
    src: `/*{
  "DESCRIPTION": "Señal rota",
  "CREDIT": "Human Glitche · ZETA SHADERS",
  "ISFVSN": "2",
  "CATEGORIES": ["filter", "glitch"],
  "INPUTS": [
    {"NAME":"inputImage","TYPE":"image","LABEL":"imagen"},
    {"NAME":"corte","TYPE":"float","LABEL":"cortes","DEFAULT":0.55,"MIN":0,"MAX":1},
    {"NAME":"rgb","TYPE":"float","LABEL":"separación RGB","DEFAULT":0.4,"MIN":0,"MAX":1},
    {"NAME":"lineas","TYPE":"float","LABEL":"líneas","DEFAULT":0.35,"MIN":0,"MAX":1},
    {"NAME":"ritmo","TYPE":"float","LABEL":"ritmo","DEFAULT":0.8,"MIN":0,"MAX":3},
    {"NAME":"tinte","TYPE":"color","LABEL":"tinte","DEFAULT":[1,1,1,1]}
  ]
}*/

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }

void main(){
  vec2 uv = isf_FragNormCoord;
  // que la imagen cubra el cuadro sin deformarse
  vec2 tam = IMG_SIZE(inputImage);
  float ai = tam.x/tam.y, ap = RENDERSIZE.x/RENDERSIZE.y;
  vec2 esc = ai > ap ? vec2(ap/ai, 1.0) : vec2(1.0, ai/ap);
  float t = floor(TIME*ritmo*8.0);
  float banda = floor(uv.y*(6.0+18.0*hash(vec2(t,1.0))));
  float salta = step(1.0-corte*0.5, hash(vec2(banda, t)));
  vec2 u = (uv-0.5)*esc+0.5;
  u.x += (hash(vec2(t, banda))-0.5)*0.3*salta;
  float sep = rgb*0.012*(1.0+4.0*salta);
  vec3 col;
  col.r = IMG_NORM_PIXEL(inputImage, u+vec2(sep,0.0)).r;
  col.g = IMG_NORM_PIXEL(inputImage, u).g;
  col.b = IMG_NORM_PIXEL(inputImage, u-vec2(sep,0.0)).b;
  col *= 1.0-lineas*0.5*(0.5+0.5*sin(uv.y*RENDERSIZE.y*3.14159));
  col += (hash(uv*RENDERSIZE+TIME)-0.5)*0.08*corte;
  gl_FragColor = vec4(col*tinte.rgb, 1.0);
}
`,
  },
];
