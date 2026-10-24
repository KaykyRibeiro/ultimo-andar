/** Arte provisória autoral. Sem rede, fontes, imagens externas ou aleatoriedade. */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = path.join(ROOT, 'assets/etapa1');
export const PALETA = Object.freeze({
  contorno: '#141c2b', sombra: '#0b101b', branco: '#f5fbef',
  amarelo: '#ead07a', amareloLuz: '#fff0ad', amareloSombra: '#aa803e',
  ciano: '#69e1e8', cianoSombra: '#337e99', pele: '#dba879', peleSombra: '#95694e',
  cabelo: '#493b3d', cabeloLuz: '#77605a', tecido: '#354557', tecidoLuz: '#617184',
  borracha: '#202b3b', metal: '#83939e', metalLuz: '#bdcad0', rato: '#919aa6',
  ratoSombra: '#596775', orelha: '#be9290', perigo: '#f59b52', perigoLuz: '#ffd28a',
  chao: '#303e4c', chaoLuz: '#3c4c5b', junta: '#222d3c', parede: '#536573',
  paredeLuz: '#758692', madeira: '#78634e', madeiraLuz: '#ac9165', fosso: '#101723',
});
const rgba = (hex) => [...hex.slice(1).match(/../g).map((v) => Number.parseInt(v, 16)), 255];
const C = Object.fromEntries(Object.entries(PALETA).map(([k, v]) => [k, rgba(v)]));
const TAU = Math.PI * 2;
const roundPoint = ([x, y]) => ({ x: Math.round(x), y: Math.round(y) });

class Tela {
  constructor(w, h, fill) {
    this.png = new PNG({ width: w, height: h, colorType: 6 });
    this.w = w; this.h = h; this.clipped = 0;
    if (fill) this.rect(0, 0, w, h, fill);
  }
  pixel(x, y, color) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) {this.clipped++;return;}
    const i = (y * this.w + x) * 4;
    const a = (color[3] ?? 255) / 255;
    const da = this.png.data[i + 3] / 255;
    const oa = a + da * (1 - a);
    for (let j = 0; j < 3; j++) this.png.data[i + j] = oa ? Math.round((color[j] * a + this.png.data[i + j] * da * (1 - a)) / oa) : 0;
    this.png.data[i + 3] = Math.round(oa * 255);
  }
  rect(x, y, w, h, color) {
    for (let py = Math.round(y); py < Math.round(y + h); py++)
      for (let px = Math.round(x); px < Math.round(x + w); px++) this.pixel(px, py, color);
  }
  ellipse(cx, cy, rx, ry, color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.pixel(x, y, color);
  }
  line(a, b, color, thickness = 1) {
    const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1) * 2;
    for (let i = 0; i <= steps; i++) {
      const x = a[0] + (b[0] - a[0]) * i / steps;
      const y = a[1] + (b[1] - a[1]) * i / steps;
      if (thickness === 1) this.pixel(x, y, color);
      else this.ellipse(x, y, thickness / 2, thickness / 2, color);
    }
  }
  poly(points, color) {
    const minY = Math.floor(Math.min(...points.map((p) => p[1])));
    const maxY = Math.ceil(Math.max(...points.map((p) => p[1])));
    for (let y = minY; y <= maxY; y++) {
      const intersections = [];
      for (let j = 0; j < points.length; j++) {
        const a = points[j], b = points[(j + 1) % points.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) intersections.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      intersections.sort((a, b) => a - b);
      for (let j = 0; j + 1 < intersections.length; j += 2)
        for (let x = Math.ceil(intersections[j]); x <= Math.floor(intersections[j + 1]); x++) this.pixel(x, y, color);
    }
    points.forEach((a, i) => this.line(a, points[(i + 1) % points.length], color));
  }
  outline(points, color = C.contorno) {
    points.forEach((a, i) => this.line(a, points[(i + 1) % points.length], color));
  }
  blit(other, dx, dy, scale = 1) {
    for (let y = 0; y < other.h; y++) for (let x = 0; x < other.w; x++) {
      const i = (y * other.w + x) * 4;
      if (other.png.data[i + 3]) this.rect(dx + x * scale, dy + y * scale, scale, scale, [...other.png.data.subarray(i, i + 4)]);
    }
  }
}

function perspective(angle, origin = [24, 58], yScale = 0.5) {
  const f = [Math.cos(angle), Math.sin(angle)], s = [-Math.sin(angle), Math.cos(angle)];
  return (u, v, z) => [origin[0] + u * s[0] + v * f[0], origin[1] + (u * s[1] + v * f[1]) * yScale - z];
}

// O ângulo da mira é de TELA. Compensar o encurtamento da perspectiva antes
// de desenhar, para que um cano SE aponte a 45°, e não a 26,6°.
function artAngle(dir,count,yScale=0.5) {
  const screenAngle=dir*TAU/count;
  return Math.atan2(Math.sin(screenAngle)/yScale,Math.cos(screenAngle));
}

function caixa(t, P, u0, u1, v0, v1, z0, z1, colors, angle) {
  const face = (coords, color) => {
    const points = coords.map(([u, v, z]) => P(u, v, z));
    t.poly(points, color); t.outline(points);
  };
  const sin = Math.sin(angle), cos = Math.cos(angle);
  if (sin >= 0) face([[u0,v1,z0],[u1,v1,z0],[u1,v1,z1],[u0,v1,z1]], colors[1]);
  else face([[u1,v0,z0],[u0,v0,z0],[u0,v0,z1],[u1,v0,z1]], colors[2]);
  if (cos >= 0) face([[u1,v1,z0],[u1,v0,z0],[u1,v0,z1],[u1,v1,z1]], colors[2]);
  else face([[u0,v0,z0],[u0,v1,z0],[u0,v1,z1],[u0,v0,z1]], colors[2]);
  face([[u0,v0,z1],[u1,v0,z1],[u1,v1,z1],[u0,v1,z1]], colors[0]);
}

export function torso(dir, state, frame, weapon = 'w001') {
  const t = new Tela(48, 64), a = artAngle(dir,16);
  const P = perspective(a);
  const firing = state === 'disparo';
  const kick = firing ? [2, 1, 0, 0][frame] : 0;
  const breath = !firing && (frame === 2 || frame === 3) ? 1 : 0;
  const hand = P(6, 10 - kick, 25 + breath);
  const barrelEnd = {w001:18,w002:20,w003:21}[weapon];
  if (barrelEnd === undefined) throw new Error(`Arma visual desconhecida: ${weapon}`);
  const muzzle = P(6, barrelEnd - kick, 25 + breath);
  const leftHand = P(-1, (weapon === 'w003' ? 12 : 8) - kick, 24 + breath);
  const arms = () => {
    for (const [u, target] of [[-8, leftHand], [8, hand]]) {
      const shoulder = P(u, 0, 27 + breath);
      const elbow = P(u * 0.9, 5 - kick / 2, 22 + breath);
      t.line(shoulder, elbow, C.contorno, 7);
      t.line(elbow, target, C.contorno, 6);
      t.line(shoulder, elbow, C.amareloSombra, 4);
      t.line(elbow, target, C.amarelo, 3);
      t.ellipse(target[0], target[1], 2, 2, C.contorno);
      t.ellipse(target[0], target[1] - 0.5, 1, 1.2, C.pele);
    }
    t.line(hand, muzzle, C.contorno, 5);
    t.line(hand, muzzle, C.metal, 2);
    t.line(P(6, 12 - kick, 26 + breath), P(6, barrelEnd - 2 - kick, 26 + breath), C.ciano, 1);
    t.line(P(6, 10 - kick, 24 + breath), P(6, 10 - kick, 21 + breath), C.contorno, 3);
    if (weapon === 'w002') {
      const cylinder = P(6,12-kick,25+breath);
      t.ellipse(cylinder[0],cylinder[1],3,3,C.contorno);
      t.ellipse(cylinder[0],cylinder[1]-0.5,2,2,C.metalLuz);
      t.pixel(...P(6,12-kick,26+breath),C.contorno);
    } else if (weapon === 'w003') {
      t.line(P(4,12-kick,25+breath),P(4,barrelEnd-kick,25+breath),C.contorno,3);
      t.line(P(4,13-kick,25+breath),P(4,barrelEnd-kick,25+breath),C.metalLuz,1);
      t.line(P(6,12-kick,24+breath),P(6,15-kick,24+breath),C.madeiraLuz,3);
      t.line(P(6,7-kick,24+breath),P(6,10-kick,24+breath),C.madeira,3);
    }
    // Flash pontual, pequeno e separado do sprite do projétil.
    if (firing && frame === 0) {
      const tip = P(6, barrelEnd + 3 - kick, 25 + breath), l = P(3, barrelEnd + 1 - kick, 25 + breath), r = P(9, barrelEnd + 1 - kick, 25 + breath);
      t.poly([muzzle,l,tip,r], C.ciano); t.line(muzzle, tip, C.branco, 1);
    }
  };
  const backpack = () => {
    caixa(t, P, -5, 5, -7, -4, 18, 29 + breath, [C.tecidoLuz,C.tecido,C.tecido], a);
    // Três suportes; nunca espelhar uma direção para fabricar a oposta.
    for (const u of [-3, 0, 3]) {
      t.line(P(u, -7.5, 21), P(u, -7.5, 27 + breath), C.contorno, 2);
      t.line(P(u, -7.5, 24), P(u, -7.5, 26 + breath), C.metalLuz, 1);
    }
  };
  const frontVisible = Math.sin(a) >= 0;
  if (frontVisible) backpack();
  if (!frontVisible) arms();
  caixa(t, P, -7, 7, -4, 4, 14, 29 + breath, [C.amareloLuz,C.amarelo,C.amareloSombra], a);
  if (frontVisible) {
    t.line(P(-5,4.2,24 + breath),P(5,4.2,24 + breath),C.contorno,3);
    t.line(P(-4,4.3,24 + breath),P(4,4.3,24 + breath),C.ciano,1);
    t.line(P(0,4.3,15),P(0,4.3,21 + breath),C.amareloSombra,1);
  } else backpack();
  // Cabeça com nariz, região do rosto, orelha e coque posicionados em espaço local.
  const head = P(0, 0, 36 + breath);
  t.ellipse(head[0],head[1],6.5,7.5,C.contorno);
  t.ellipse(head[0],head[1]-0.5,5.5,6.5,C.cabelo);
  const bun = P(-3,-4,40 + breath);
  t.ellipse(bun[0],bun[1],3,3,C.contorno);
  t.ellipse(bun[0],bun[1]-0.5,2,2,C.cabeloLuz);
  const ear = P(5,0,35 + breath);
  t.ellipse(ear[0],ear[1],1.3,1.5,C.peleSombra);
  if (Math.sin(a) > -0.65) {
    const face = P(0,3,34 + breath), nose = P(0,6.5,34 + breath);
    t.ellipse(face[0],face[1],Math.abs(Math.sin(a))*3+1.5,3,C.pele);
    t.line(face,nose,C.pele,2);
    for (const u of [-2.2,2.2]) {
      const eye = P(u,4.5,35.5 + breath);
      if (Math.sin(a)>0.2 || u*Math.cos(a)>0) t.pixel(...eye,C.contorno);
    }
    const fringe = P(-1,1.5,39 + breath);
    t.line(P(-4,1,39 + breath),fringe,C.cabeloLuz,2);
  } else {
    t.line(P(-3,-2,39 + breath),P(2,-2,40 + breath),C.cabeloLuz,1);
  }
  if (frontVisible) arms();
  return { t, anchors: { maoDianteira: roundPoint(hand), bocaArma: roundPoint(muzzle) }, view: Math.sin(a)>0.38 ? 'frente' : Math.sin(a)<-0.38 ? 'costas' : 'lado' };
}

function legs(dir, state, frame) {
  const t = new Tela(48,64), a = artAngle(dir,8), P = perspective(a);
  t.ellipse(24,58,10,2.5,[...C.sombra.slice(0,3),95]);
  const moving = state === 'locomocao';
  const phase = moving ? frame*TAU/8 : 0;
  const feet = [-1,1].map((sign) => {
    const stride = moving ? Math.sin(phase + (sign===1 ? Math.PI : 0))*4 : 0;
    const lift = moving ? Math.max(0,Math.cos(phase+(sign===1?Math.PI:0)))*2 : 0;
    return {sign, stride, lift, depth: P(sign*4,stride,0)[1]};
  }).sort((a,b)=>a.depth-b.depth);
  for (const {sign,stride,lift} of feet) {
    const hip = P(sign*4,0,16), knee = P(sign*4,stride*0.5,8+lift), ankle = P(sign*4,stride,lift+2);
    t.line(hip,knee,C.contorno,8); t.line(knee,ankle,C.contorno,7);
    t.line(hip,knee,C.tecido,5); t.line(knee,ankle,C.tecidoLuz,3);
    const boot = [P(sign*4-3,stride-2,lift),P(sign*4+3,stride-2,lift),P(sign*4+3,stride+3,lift),P(sign*4-3,stride+3,lift)];
    t.poly(boot,C.borracha); t.outline(boot);
    t.line(P(sign*4-2,stride+3,lift+1),P(sign*4+2,stride+3,lift+1),C.metal,1);
  }
  t.line(P(-6,0,15),P(6,0,15),C.contorno,3);
  return {t};
}

function rat(dir, state, frame) {
  const t = new Tela(32,32), a = artAngle(dir,8,0.65);
  const move = state==='move' ? Math.sin(frame*TAU/8) : 0;
  const death = state==='morte';
  const prepare = state==='preparacao';
  const attack = state==='ataque';
  const recovery = state==='recuperacao';
  const lunge = attack ? [1,2,1,0][frame] : prepare ? -2 : recovery ? -1 : 0;
  const P = perspective(a,[16,23],0.65);
  const collapse=death?frame/5:0;
  const Q = (u,v,z) => P(u*(1+collapse*0.25),v+lunge,z*(1-collapse*0.65));
  const bodyZ = death ? Math.max(1,5-frame) : prepare ? 7 : recovery ? 3 : state==='idle' && frame===2 ? 6 : 5;
  t.ellipse(16,23,10,3,[...C.sombra.slice(0,3),85]);
  // Cauda dupla de fios, diferente de um projétil ou telegráfico.
  const tail=[Q(0,-6,1),Q(4+move,-9,1),Q(-2,-10,1)];
  t.line(tail[0],tail[1],C.contorno,3); t.line(tail[1],tail[2],C.contorno,3);
  t.line(tail[0],tail[1],C.metal,1); t.line(tail[1],tail[2],C.cianoSombra,1);
  for(const u of [-5,5]) for(const v of [-4,4]) {
    const leg=Q(u,v+(u*v>0?move:-move)*2,1);
    t.line(Q(u*0.6,v,bodyZ),leg,C.contorno,3); t.pixel(...leg,C.orelha);
  }
  const body=Q(0,-1,bodyZ);
  // Oval along the heading; genuine local coordinates for all eight views.
  const outline=[], fill=[];
  for(let i=0;i<16;i++) {
    const theta=i*TAU/16;
    outline.push(Q(Math.cos(theta)*6,Math.sin(theta)*8-1,bodyZ));
    fill.push(Q(Math.cos(theta)*5,Math.sin(theta)*7-1,bodyZ+1));
  }
  t.poly(outline,C.contorno); t.poly(fill,state==='impacto' && frame===0?C.branco:C.ratoSombra);
  t.ellipse(body[0]-1,body[1]-2,3.5,2.5,C.rato);
  const head=Q(0,6,bodyZ+1), nose=Q(0,10,bodyZ-1);
  const headPoly=[Q(-4,3,bodyZ+1),Q(4,3,bodyZ+1),nose];
  t.poly(headPoly,C.rato);t.outline(headPoly);
  for(const u of [-3.5,3.5]) {
    const ear=Q(u,3,bodyZ+4);
    t.ellipse(ear[0],ear[1],2.3,2.4,C.contorno);t.ellipse(ear[0],ear[1],1.3,1.4,C.orelha);
    const eye=Q(u*0.65,6.5,bodyZ+1);
    if(death) {
      t.line([eye[0]-1,eye[1]-1],[eye[0]+1,eye[1]+1],C.contorno);
      t.line([eye[0]-1,eye[1]+1],[eye[0]+1,eye[1]-1],C.contorno);
    } else t.pixel(...eye,C.contorno);
  }
  t.ellipse(nose[0],nose[1],1.5,1,C.contorno);
  if(prepare || attack) {
    for(const u of [-3,3]) {
      const spark=Q(u,10.5,bodyZ+1);
      const size=prepare ? 2+(frame%2) : 1;
      t.line([spark[0]-size,spark[1]],[spark[0]+size,spark[1]],C.contorno,3);
      t.line([spark[0],spark[1]-size],[spark[0],spark[1]+size],C.contorno,3);
      t.line([spark[0]-size,spark[1]],[spark[0]+size,spark[1]],C.perigo,1);
      t.line([spark[0],spark[1]-size],[spark[0],spark[1]+size],C.perigoLuz,1);
    }
  }
  // Recuperação: corpo baixo e mandíbula retraída; morte: corpo colapsado e olhos em X.
  if(recovery) t.line(Q(-2,8,bodyZ),Q(2,8,bodyZ),C.orelha,1);
  if(death && frame>=3) t.line(Q(-4,-1,bodyZ+1),Q(3,2,bodyZ+1),C.metal,1);
  return {t};
}

function weapon(t, id) {
  if(id==='w001') {
    t.poly([[6,11],[24,11],[25,15],[15,16],[13,24],[8,23],[9,16],[6,16]],C.contorno);
    t.rect(7,12,17,3,C.metal);t.rect(9,17,3,5,C.madeira);t.rect(8,11,6,1,C.metalLuz);
    t.rect(17,13,4,1,C.ciano);t.rect(23,12,2,4,C.contorno);
  } else if(id==='w002') {
    t.line([7,13],[26,13],C.contorno,6);t.line([8,12],[25,12],C.metalLuz,2);
    t.ellipse(13,15,4.5,4,C.contorno);t.ellipse(13,14,3,2.5,C.metal);
    t.pixel(12,13,C.contorno);t.pixel(14,15,C.contorno);
    t.poly([[9,17],[14,17],[13,25],[8,24]],C.contorno);t.line([10,19],[10,23],C.madeiraLuz,2);
  } else {
    t.poly([[3,17],[8,14],[14,14],[14,11],[29,11],[29,16],[19,17],[13,19],[8,23],[3,22]],C.contorno);
    t.rect(15,12,13,2,C.metalLuz);t.rect(15,15,13,1,C.metal);
    t.rect(14,16,7,3,C.madeiraLuz);t.poly([[4,18],[8,16],[11,18],[7,21],[4,21]],C.madeira);
    t.rect(12,12,3,3,C.cianoSombra);
  }
  // Emblema físico: rebite quadrado, comum às três armas.
  t.rect(3,3,5,5,C.contorno);t.rect(4,4,3,3,C.metalLuz);t.pixel(5,5,C.contorno);
}

function object(id) {
  const t=new Tela(32,32);
  if(id.startsWith('w')) weapon(t,id);
  if(id==='projetil-aliado') {
    t.line([10,16],[22,16],C.contorno,6);t.line([10,16],[22,16],C.ciano,4);
    t.line([15,16],[23,16],C.branco,2);t.line([9,16],[12,16],C.cianoSombra,2);
  }
  if(id==='capsula-municao') {
    t.ellipse(16,25,7,2,[...C.sombra.slice(0,3),90]);
    t.poly([[12,8],[19,8],[22,11],[22,22],[19,25],[12,25],[9,22],[9,11]],C.contorno);
    t.rect(11,11,9,11,C.metal);t.rect(12,9,7,3,C.metalLuz);t.rect(11,21,9,2,C.tecidoLuz);
    t.rect(10,15,11,5,C.contorno);t.rect(11,16,9,3,C.ciano);
    t.rect(15,12,2,2,C.branco);t.rect(15,20,2,2,C.branco);
  }
  return {t};
}

function tile(id) {
  const t=new Tela(32,32,C.chao);
  t.rect(0,0,32,1,C.chaoLuz);t.rect(0,0,1,32,C.chaoLuz);
  t.rect(31,0,1,32,C.junta);t.rect(0,31,32,1,C.junta);
  t.pixel(4,4,C.metal);t.pixel(27,27,C.junta);
  if(id==='parede-estrutural') {
    t.rect(0,2,32,28,C.contorno);t.rect(1,3,30,10,C.paredeLuz);t.rect(1,13,30,16,C.parede);
    t.rect(2,14,28,2,C.contorno);t.rect(7,17,2,12,C.tecido);t.rect(23,17,2,12,C.tecido);
    for(const x of [3,28]) {t.pixel(x,5,C.metalLuz);t.pixel(x,11,C.contorno);}
  }
  if(id==='mesa-phaseable') {
    t.ellipse(16,26,14,4,[...C.sombra.slice(0,3),100]);
    t.rect(5,14,4,13,C.contorno);t.rect(23,14,4,13,C.contorno);t.rect(6,17,2,9,C.metal);
    t.poly([[2,5],[28,5],[30,8],[30,19],[3,19],[1,16],[1,8]],C.contorno);
    t.rect(3,7,25,9,C.madeira);t.rect(4,8,22,1,C.madeiraLuz);t.rect(3,17,25,1,C.madeiraLuz);
    // Vazado e pés finos: obstáculo atravessável por dash.
    t.rect(19,8,6,4,C.tecido);t.rect(20,8,4,1,C.metal);
  }
  if(id==='caixa-phaseable') {
    t.ellipse(16,27,12,3,[...C.sombra.slice(0,3),100]);
    t.poly([[5,8],[23,5],[27,9],[27,25],[9,28],[5,24]],C.contorno);
    t.poly([[6,9],[23,6],[26,10],[9,13]],C.madeiraLuz);
    t.poly([[6,10],[9,14],[9,26],[6,23]],C.madeira);
    t.poly([[10,14],[26,11],[26,24],[10,27]],C.madeira);
    t.line([12,15],[24,23],C.madeiraLuz,2);t.line([24,13],[12,25],C.madeiraLuz,2);
    t.rect(16,17,5,4,C.contorno);t.rect(17,18,3,2,C.metalLuz);
  }
  if(id==='fosso') {
    t.rect(0,0,32,32,C.contorno);t.rect(3,3,26,26,C.fosso);
    t.rect(3,3,26,4,C.sombra);t.rect(3,3,3,26,C.sombra);
    // Borda laranja com dentes: comunica risco também pela forma.
    for(let p=0;p<32;p+=8) {
      t.poly([[p,0],[p+5,0],[p+1,2],[p,2]],C.perigo);
      t.poly([[p,29],[p+5,29],[p+1,31],[p,31]],C.perigo);
      t.rect(0,p,2,4,C.perigo);t.rect(30,p+2,2,4,C.perigo);
    }
    t.line([10,12],[20,12],C.junta);t.line([10,13],[10,20],C.junta);
  }
  return {t};
}

const D16 = ['E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW','N','NNE','NE','ENE'];
const D8 = ['E','SE','S','SW','W','NW','N','NE'];
const PAD = (v) => String(v).padStart(2,'0');
const PIVOT_P07 = {x:24,y:58};
const PIVOT_RAT = {x:16,y:23};
const DEFINITIONS = [
  {key:'p07-tronco',w:48,h:64,cols:16,dirs:D16,pivot:PIVOT_P07,draw:torso,
    states:[['idle',6,8,-1],['disparo',4,24,0]]},
  {key:'p07-pernas',w:48,h:64,cols:8,dirs:D8,pivot:PIVOT_P07,draw:legs,
    states:[['parado',1,1,-1],['locomocao',8,12,-1]]},
  {key:'e001',w:32,h:32,cols:8,dirs:D8,pivot:PIVOT_RAT,draw:rat,
    states:[['idle',4,6,-1],['move',8,12,-1],['preparacao',4,4/0.55,0],['ataque',4,20,0],['recuperacao',4,8,0],['impacto',2,12,0],['morte',6,10,0]]},
  {key:'objetos',w:32,h:32,cols:5,pivot:{x:16,y:16},draw:object,
    ids:['projetil-aliado','capsula-municao','w001','w002','w003']},
  {key:'tiles',w:32,h:32,cols:5,pivot:{x:0,y:0},draw:tile,
    ids:['chao','parede-estrutural','mesa-phaseable','caixa-phaseable','fosso']},
];

export async function generate() {
  await mkdir(OUT,{recursive:true});
  const atlases=[], animations=[], images=new Map();
  const directions=D16.map((name,index)=>({index,name,degrees:index*22.5,radians:index*TAU/16}));
  const poseAnchors={};
  for(const def of DEFINITIONS) {
    const entries=[];
    if(def.ids) for(const id of def.ids) entries.push({name:`${def.key}/${id}`, ...def.draw(id)});
    else for(const [state,count,frameRate,repeat] of def.states) {
      for(let dir=0;dir<def.dirs.length;dir++) {
        const frames=[];
        for(let frame=0;frame<count;frame++) {
          const name=`${def.key}/${state}/d${PAD(dir)}/f${PAD(frame)}`;
          entries.push({name,state,dir,frame,...def.draw(dir,state,frame)});frames.push(name);
        }
        animations.push({key:`${def.key}/${state}/d${PAD(dir)}`,atlas:def.key,frameRate,repeat,frames});
      }
    }
    const sheet=new Tela(def.cols*def.w,Math.ceil(entries.length/def.cols)*def.h);
    const frames={};
    entries.forEach((entry,index)=>{
      if(entry.t.clipped) throw new Error(`Desenho fora do quadro: ${entry.name} (${entry.t.clipped} pixels)`);
      // Animation samples in rows, headings in columns, for easy sheet inspection.
      let col=index%def.cols,row=Math.floor(index/def.cols);
      if(def.dirs) {
        const prior=def.states.slice(0,def.states.findIndex(([state])=>state===entry.state)).reduce((n,[,count])=>n+count,0);
        col=entry.dir;row=prior+entry.frame;
      }
      const x=col*def.w,y=row*def.h;
      sheet.blit(entry.t,x,y);images.set(entry.name,entry.t);
      frames[entry.name]={
        frame:{x,y,w:def.w,h:def.h},rotated:false,trimmed:false,
        spriteSourceSize:{x:0,y:0,w:def.w,h:def.h},sourceSize:{w:def.w,h:def.h},
        pivot:{x:def.pivot.x/def.w,y:def.pivot.y/def.h},
        customData:{pivotPixels:def.pivot,...(entry.anchors?{anchors:entry.anchors}:{}),
          ...(entry.dir!==undefined?{direction:entry.dir,degrees:entry.dir*360/def.dirs.length}:{}),
          ...(entry.view?{view:entry.view}:{})},
      };
      if(entry.anchors) poseAnchors[entry.name]=entry.anchors;
    });
    const atlas={frames,meta:{app:'Ultimo Andar / gerador autoral etapa1',version:'1.0',image:`${def.key}.png`,format:'RGBA8888',size:{w:sheet.w,h:sheet.h},scale:'1'}};
    await writeFile(path.join(OUT,`${def.key}.png`),PNG.sync.write(sheet.png,{colorType:6}));
    await writeFile(path.join(OUT,`${def.key}.json`),JSON.stringify(atlas,null,2)+'\n');
    atlases.push({key:def.key,image:`${def.key}.png`,data:`${def.key}.json`,frames:entries.length,frameSize:{w:def.w,h:def.h},pivot:def.pivot});
  }
  const manifest={
    schema:'ultimo-andar/arte-etapa1/v1',status:'provisorio',generator:'tools/art/gerar-etapa1.mjs',
    coordinateSystem:{units:'pixels-logicos',angleZero:'E',positiveAngle:'clockwise',screenY:'down',p07FootPivot:PIVOT_P07},
    provenance:{origin:'Codigo de desenho autoral do projeto; sem recursos externos',externalAssets:[],license:'Uso no projeto Ultimo Andar; nenhuma licenca externa incorporada'},
    palette:PALETA,directions16:directions,directions8:D8.map((name,index)=>({index,name,degrees:index*45})),
    atlases,animations,poseAnchors,
    notes:[
      'bocaArma e maoDianteira sao coordenadas do quadro sem trim; subtrair pivotPixels para obter deslocamento local em relacao aos pes',
      'nao somar a rotacao continua do cursor ao deslocamento de uma pose ja orientada',
      'tronco contem arma provisoria W001; icones W002/W003 sao itens/HUD, nao novas animacoes de arma',
      'tempos de animacao sao proposta visual; eventos de disparo, dano e invulnerabilidade pertencem a logica',
    ],
  };
  await writeFile(path.join(OUT,'manifesto.json'),JSON.stringify(manifest,null,2)+'\n');
  await contactSheet(images);
  const total=atlases.reduce((n,a)=>n+a.frames,0);
  console.log(`Gerados ${atlases.length} atlas JSON Hash / ${total} quadros, manifesto e contato.png em assets/etapa1.`);
  return manifest;
}

const FONT={
  '0':['111','101','101','101','111'],'1':['010','110','010','010','111'],'2':['111','001','111','100','111'],
  '3':['111','001','111','001','111'],'4':['101','101','111','001','001'],'5':['111','100','111','001','111'],
  '6':['111','100','111','101','111'],'7':['111','001','010','010','010'],'8':['111','101','111','101','111'],
  '9':['111','101','111','001','111'],'A':['010','101','111','101','101'],'B':['110','101','110','101','110'],'C':['111','100','100','100','111'],
  'D':['110','101','101','101','110'],'E':['111','100','110','100','111'],'F':['111','100','110','100','100'],
  'G':['111','100','101','101','111'],'H':['101','101','111','101','101'],'I':['111','010','010','010','111'],
  'L':['100','100','100','100','111'],'M':['101','111','111','101','101'],'N':['101','111','111','111','101'],
  'O':['111','101','101','101','111'],'P':['110','101','110','100','100'],'Q':['111','101','101','111','001'],'R':['110','101','110','101','101'],
  'S':['111','100','111','001','111'],'T':['111','010','010','010','010'],'U':['101','101','101','101','111'],
  'V':['101','101','101','101','010'],'W':['101','101','111','111','101'],'X':['101','101','010','101','101'],
  '/':['001','001','010','100','100'],'-':['000','000','111','000','000'],'.':['000','000','000','000','010'],'=':['000','111','000','111','000'],
};
function text(t,str,x,y,color=C.metalLuz) {
  for(const char of str) {
    const glyph=FONT[char]??[];
    glyph.forEach((row,dy)=>[...row].forEach((bit,dx)=>{if(bit==='1')t.pixel(x+dx,y+dy,color);}));x+=4;
  }
}
async function contactSheet(images) {
  const t=new Tela(512,534,C.sombra);
  text(t,'ULTIMO ANDAR / ETAPA 1 / ARTE PROVISORIA',10,8,C.amarelo);
  text(t,'P07 - 16 RUMOS / IDLE / PES EM CIANO',10,21);
  for(let dir=0;dir<16;dir++) {
    const x=(dir%8)*64+8,y=34+Math.floor(dir/8)*78;
    t.blit(images.get('tiles/chao'),x+8,y+37);
    t.blit(images.get(`p07-pernas/parado/d${PAD(Math.round(dir/2)%8)}/f00`),x,y);
    t.blit(images.get(`p07-tronco/idle/d${PAD(dir)}/f00`),x,y);
    t.pixel(x+24,y+58,C.ciano);text(t,`${PAD(dir)} ${D16[dir]}`,x+8,y+67);
  }
  text(t,'P07 - DISPARO / 8 AMOSTRAS / RECUO',10,194);
  for(let dir=0;dir<16;dir+=2) {
    const x=dir/2*64+8,y=207;
    t.blit(images.get(`p07-pernas/locomocao/d${PAD(dir/2)}/f02`),x,y);
    const name=`p07-tronco/disparo/d${PAD(dir)}/f00`;
    t.blit(images.get(name),x,y);
    text(t,`D${PAD(dir)}`,x+8,y+65);
  }
  text(t,'E001 - MOVE / PREPARACAO / ATAQUE / MORTE',10,290);
  for(let row=0;row<4;row++) {
    const state=['move','preparacao','ataque','morte'][row];
    for(let dir=0;dir<8;dir++) {
      const x=dir*64+24,y=305+row*38;
      t.blit(images.get(`e001/${state}/d${PAD(dir)}/f${state==='morte'?'05':'01'}`),x,y);
    }
  }
  text(t,'TILES / CHAO PAREDE MESA CAIXA FOSSO',10,461);
  ['chao','parede-estrutural','mesa-phaseable','caixa-phaseable','fosso'].forEach((id,i)=>t.blit(images.get(`tiles/${id}`),10+i*36,474));
  ['projetil-aliado','capsula-municao','w001','w002','w003'].forEach((id,i)=>t.blit(images.get(`objetos/${id}`),318+i*36,474));
  text(t,'SEM COLISOR VISUAL / 1 PX = 1 UNIDADE / NEAREST',10,518);
  const zoom=new Tela(t.w*2,t.h*2);zoom.blit(t,0,0,2);
  await writeFile(path.join(OUT,'contato.png'),PNG.sync.write(zoom.png));
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) await generate();

// Primitivas puras reutilizadas pela Etapa 2; importar não grava assets da Etapa 1.
export { Tela, C, perspective, artAngle, object, legs, tile, text };
