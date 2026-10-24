/** Desenhos autorais puros do ciclo; importar não grava nem modifica etapas anteriores. */
import { Tela, C, perspective, artAngle, tile, text } from './gerar-etapa1.mjs';

export const DIRECTIONS=['E','SE','S','SW','W','NW','N','NE'];
export const BAT_PIVOT={x:24,y:38};
export const BOSS_PIVOT={x:64,y:106};
export const PAL_EXTRA={carpete:'#62515c',carpeteLuz:'#7d6870',carpeteSombra:'#463e4c',lata:'#9ca7ae',lataSombra:'#52616d',latão:'#c6ab72',fase:'#cd7943',curaSombra:'#578d78'};
const CARPET=[98,81,92,255],CARPET_LIGHT=[125,104,112,255],CARPET_DARK=[70,62,76,255],BRASS=[198,171,114,255];
const PHASE=[205,121,67,255];

// Completa glifos usados só nesta folha, sem alterar o alfabeto das etapas antigas.
export function label(t,value,x,y,color=C.metalLuz) {
  const extra={J:['111','001','001','101','111'],Z:['111','001','010','100','111']};
  for(const char of value) {
    if(extra[char])extra[char].forEach((row,dy)=>[...row].forEach((bit,dx)=>{if(bit==='1')t.pixel(x+dx,y+dy,color);}));
    else text(t,char,x,y,color);
    x+=4;
  }
}

function dashed(t,x0,y0,x1,y1,color=C.metalLuz) {
  for(let x=x0;x<=x1;x+=4){t.rect(x,y0,Math.min(2,x1-x+1),1,color);t.rect(x,y1,Math.min(2,x1-x+1),1,color);}
  for(let y=y0;y<=y1;y+=4){t.rect(x0,y,1,Math.min(2,y1-y+1),color);t.rect(x1,y,1,Math.min(2,y1-y+1),color);}
}

function carpet(kind) {
  const t=new Tela(32,32,CARPET);
  t.rect(0,0,32,1,CARPET_LIGHT);t.rect(0,31,32,1,CARPET_DARK);
  for(let y=5;y<31;y+=8)for(let x=4;x<31;x+=8){t.pixel(x,y,CARPET_DARK);t.pixel(x+1,y+1,CARPET_LIGHT);}
  if(kind!=='carpete') {
    const tear=kind.endsWith('b')?[[0,8],[11,11],[21,6],[31,12],[23,17],[10,15],[0,20]]:[[6,0],[14,8],[12,17],[21,25],[17,31],[9,22],[6,11]];
    t.poly(tear,C.contorno);t.outline(tear,CARPET_LIGHT);
    t.line([10,12],[15,17],C.madeira);t.line([13,20],[17,24],C.madeiraLuz);
  }
  return t;
}

export function am01Static(id) {
  if(id.startsWith('carpete'))return carpet(id);
  const t=carpet('carpete');
  if(id.startsWith('recepcao-')) {
    t.rect(0,7,32,20,C.contorno);t.rect(0,8,32,7,C.madeiraLuz);t.rect(0,16,32,10,C.madeira);
    t.rect(0,16,32,2,C.contorno);t.rect(2,20,28,1,C.amareloSombra);
    if(id.endsWith('esquerda')){t.rect(0,7,3,20,C.contorno);t.rect(7,10,10,3,C.metalLuz);t.line([9,12],[14,12],C.tecido);}
    if(id.endsWith('centro')){t.rect(13,3,8,6,C.contorno);t.rect(14,4,6,4,C.tecidoLuz);t.rect(16,9,2,2,C.contorno);}
    if(id.endsWith('direita')){t.rect(29,7,3,20,C.contorno);t.rect(8,9,12,5,C.branco);t.line([8,9],[14,12],C.metal);t.line([20,9],[14,12],C.metal);}
  }
  if(id==='coluna-baixa') {
    t.ellipse(16,26,12,3,[...C.sombra.slice(0,3),100]);
    t.poly([[7,7],[23,7],[26,11],[26,23],[18,27],[7,24]],C.contorno);
    t.poly([[9,11],[23,11],[24,23],[18,25],[9,23]],C.parede);
    t.poly([[7,7],[22,5],[26,10],[11,13]],C.paredeLuz);t.line([8,7],[21,6],C.metalLuz);
    t.line([17,14],[17,23],C.tecidoLuz);
  }
  if(id==='parede') {
    t.rect(0,1,32,29,C.contorno);t.rect(1,2,30,8,C.paredeLuz);t.rect(1,10,30,19,C.parede);
    t.rect(1,12,30,2,C.contorno);t.rect(1,24,30,2,C.madeira);t.rect(8,14,1,10,C.tecido);t.rect(24,14,1,10,C.tecido);
  }
  if(id==='mesa-phaseable' || id==='armario-phaseable') {
    t.blit(tile(id==='mesa-phaseable'?'mesa-phaseable':'caixa-phaseable').t,0,0);
    dashed(t,2,3,29,29); // Padrão pontilhado claro, reservado a phaseable.
  }
  if(id==='relogio-parado') {
    t.rect(0,0,32,32,C.parede);t.ellipse(16,14,11,11,C.contorno);t.ellipse(16,14,9,9,C.metalLuz);
    t.line([16,14],[16,7],C.contorno,2);t.line([16,14],[22,14],C.contorno,2);
    for(const [x,y] of [[16,5],[25,14],[16,23],[7,14]])t.pixel(x,y,C.tecido);
    t.line([10,24],[7,30],C.contorno);
  }
  if(id==='correspondencia') {
    for(const [x,y] of [[5,18],[14,13],[9,8]]) {
      t.rect(x-1,y-1,14,9,C.contorno);t.rect(x,y,12,6,C.metalLuz);
      t.line([x,y],[x+6,y+3],C.tecidoLuz);t.line([x+11,y],[x+6,y+3],C.tecidoLuz);
    }
  }
  return t;
}

export function am01Doors(state) {
  const full=new Tela(64,32);full.blit(carpet('carpete'),0,0);full.blit(carpet('carpete'),32,0);
  full.rect(0,0,64,5,C.contorno);full.rect(1,1,62,2,C.paredeLuz);
  full.rect(0,4,8,24,C.contorno);full.rect(56,4,8,24,C.contorno);
  full.rect(1,5,5,21,C.parede);full.rect(58,5,5,21,C.parede);
  full.rect(8,28,48,2,C.metal);full.rect(8,30,48,1,C.contorno);
  if(state!=='aberta') {
    full.rect(8,5,48,23,C.tecidoLuz);full.rect(10,7,20,19,C.parede);full.rect(34,7,20,19,C.parede);
    full.rect(31,5,2,23,C.contorno);full.rect(26,13,2,6,C.metalLuz);full.rect(36,13,2,6,C.metalLuz);
    if(state==='trancada') {
      full.line([12,9],[49,24],C.contorno,4);full.line([12,9],[49,24],BRASS,2);
      full.ellipse(32,16,4,5,C.contorno);full.rect(27,16,10,8,C.contorno);full.rect(28,17,8,6,BRASS);
      full.rect(31,19,2,3,C.contorno);
    }
  }
  return [0,1].map((side)=>{
    const t=new Tela(32,32);
    for(let y=0;y<32;y++)for(let x=0;x<32;x++){
      const i=(y*64+x+side*32)*4;t.pixel(x,y,[...full.png.data.subarray(i,i+4)]);
    }
    return t;
  });
}

export function wires(state,frame) {
  const t=carpet('carpete-rompido-a');
  for(const [a,b] of [[[3,22],[13,13]],[[13,13],[26,19]],[[5,9],[17,17]],[[17,17],[28,7]]]) {
    t.line(a,b,C.contorno,4);t.line(a,b,C.metal,1);
  }
  t.rect(12,12,3,3,BRASS);t.rect(17,15,3,3,BRASS);
  if(state==='aviso') {
    dashed(t,1,1,30,30,C.perigo);t.poly([[21,22],[28,22],[25,16]],C.contorno);t.outline([[21,22],[28,22],[25,16]],C.perigo);
    t.pixel(25,20,C.branco);
    for(let i=0;i<=frame;i++)t.rect(4+i*6,28,4,2,C.perigoLuz);
  }
  if(state==='ativo') {
    t.outline([[1,1],[30,1],[30,30],[1,30]],C.contorno);t.outline([[2,2],[29,2],[29,29],[2,29]],C.perigo);
    const flip=frame%2===0?0:2;
    t.poly([[6,12+flip],[15,8],[13,15],[24,12],[19,23],[20,17],[10,20]],C.contorno);
    t.line([7,12+flip],[15,9],C.perigoLuz,2);t.line([15,9],[12,18],C.perigo,2);t.line([12,18],[23,13],C.perigoLuz,2);
    for(const [x,y] of [[4,4],[27,27],[4,27],[27,4]])t.line([x-1,y],[x+1,y],C.perigoLuz);
  }
  return t;
}

export function bat(dir,state,frame) {
  const t=new Tela(48,48),angle=artAngle(dir,8,0.65),P=perspective(angle,[24,38],0.65);
  const dead=state==='morte',prep=state==='preparacao',land=state==='recuperacao';
  const flap=state==='voo'?Math.sin(frame*Math.PI/4):state==='idle'?Math.sin(frame*Math.PI/2)*0.4:0;
  const advance=state==='ataque'?[1,3,4,2][frame]:0;
  const z=dead?Math.max(1,10-frame*2):land?2:prep?13:11;
  const Q=(u,v,height=z)=>P(u,v+advance,height);
  const shadow=prep?7+frame*1.5:land||dead?9:7;
  t.ellipse(24,38,shadow,prep?2+frame*0.6:3,[...C.sombra.slice(0,3),120]);
  if(prep) {
    t.ellipse(24,38,shadow+1,3+frame*0.6,C.contorno);t.ellipse(24,38,shadow,2+frame*0.6,[...C.perigo.slice(0,3),130]);
    const arrow=[P(-3,7,0),P(0,11,0),P(3,7,0)];t.outline(arrow,C.contorno);t.line(arrow[0],arrow[1],C.perigo,2);t.line(arrow[1],arrow[2],C.perigo,2);
  }
  const span=land?9:dead?Math.max(9,17-frame):prep?12:18;
  for(const side of [-1,1]) {
    const wing=[Q(side*2,-2),Q(side*7,-5,z+flap*3),Q(side*span,-2,z+flap*4),Q(side*(span-4),3,z-1),Q(side*9,1,z-2),Q(side*5,5,z-1)];
    t.poly(wing,C.contorno);t.outline(wing);
    const inner=[Q(side*3,-1,z+1),Q(side*7,-4,z+1+flap*3),Q(side*(span-2),-2,z+1+flap*4),Q(side*(span-5),1,z),Q(side*8,0,z-1)];
    t.poly(inner,C.metal);t.outline(inner,C.tecidoLuz);
    t.line(Q(side*5,-2,z+1),Q(side*(span-3),-1,z+1+flap*3),C.metalLuz);
    t.line(Q(side*7,-3,z+2),Q(side*9,1,z),C.contorno);
  }
  const body=Q(0,0,z);t.ellipse(body[0],body[1],3.5,4.5,C.contorno);t.ellipse(body[0],body[1]-1,2.5,3.5,C.tecidoLuz);
  const head=Q(0,4,z+2);t.ellipse(head[0],head[1],3.5,3,C.contorno);
  for(const u of [-2.4,2.4]) {
    t.poly([Q(u-1,3,z+3),Q(u,3,z+7),Q(u+1,3,z+3)],C.tecidoLuz);
    const eye=Q(u*0.65,5.5,z+3);
    if(dead){t.line([eye[0]-1,eye[1]-1],[eye[0]+1,eye[1]+1],C.metalLuz);}
    else t.pixel(...eye,C.perigoLuz);
  }
  t.line(Q(-1,7,z+1),Q(1,7,z+1),dead?C.tecido:C.metalLuz);
  if(land||dead)for(const u of [-2,2])t.line(Q(u,1,1),Q(u,4,0),C.metal);
  return {t,anchors:{chao:BAT_PIVOT,frente:point(Q(0,8,z+1))}};
}

const point=([x,y])=>({x:Math.round(x),y:Math.round(y)});
function block(t,P,u0,u1,v0,v1,z0,z1,colors,angle) {
  const draw=(c,color)=>{const p=c.map(v=>P(...v));t.poly(p,color);t.outline(p);};
  if(Math.sin(angle)>=0)draw([[u0,v1,z0],[u1,v1,z0],[u1,v1,z1],[u0,v1,z1]],colors[1]);
  else draw([[u1,v0,z0],[u0,v0,z0],[u0,v0,z1],[u1,v0,z1]],colors[2]);
  if(Math.cos(angle)>=0)draw([[u1,v1,z0],[u1,v0,z0],[u1,v0,z1],[u1,v1,z1]],colors[2]);
  else draw([[u0,v0,z0],[u0,v1,z0],[u0,v1,z1],[u0,v0,z1]],colors[2]);
  draw([[u0,v0,z1],[u1,v0,z1],[u1,v1,z1],[u0,v1,z1]],colors[0]);
}

function keyRing(t,cx,cy,size=8,bright=false,tailScale=1) {
  t.ellipse(cx,cy,size,size*0.65,C.contorno);t.ellipse(cx,cy,size-2,size*0.65-1,bright?C.perigoLuz:BRASS);t.ellipse(cx,cy,size-4,size*0.65-3,C.contorno);
  for(const x of [-5,0,5]) {
    const ox=x*tailScale;
    t.line([cx+ox,cy+3*tailScale],[cx+ox,cy+13*tailScale],C.contorno,4*tailScale);t.line([cx+ox,cy+4*tailScale],[cx+ox,cy+12*tailScale],bright?C.perigo:BRASS,2*tailScale);
    t.rect(cx+ox,cy+9*tailScale,4*tailScale,2*tailScale,C.contorno);t.rect(cx+ox,cy+10*tailScale,3*tailScale,1,C.metalLuz);
  }
}

export function boss(dir,state,frame) {
  const t=new Tela(128,128),angle=artAngle(dir,8),base=perspective(angle,[64,106]);
  const dead=state==='morte',collapse=dead?frame/7:0,weak=state==='recuperacao',stuck=state==='braco-preso';
  const sink=weak?5:0;
  const P=(u,v,z)=>base(u*(1+collapse*0.2),v,z*(1-collapse*0.77)-sink);
  t.ellipse(64,106,25,7,[...C.sombra.slice(0,3),110]);
  const prepA=state==='antecipacao-a',prepB=state==='antecipacao-b',execA=state==='execucao-a',execB=state==='execucao-b';
  if(prepA||prepB) {
    const tip=base(0,33,0),left=base(-7,22,0),right=base(7,22,0);
    t.line(left,tip,C.contorno,5);t.line(tip,right,C.contorno,5);t.line(left,tip,C.perigo,2);t.line(tip,right,C.perigo,2);
    if(prepA) {
      let previous;
      for(let i=0;i<=12;i++){const a=-Math.PI/2+i*Math.PI/12,p=base(20*Math.sin(a),10+20*Math.cos(a),0);if(previous)t.line(previous,p,C.perigoLuz,2);previous=p;}
    } else {
      t.line(base(0,10,0),base(0,31,0),C.perigoLuz,2);
      t.line(base(-3,13,0),base(0,17,0),C.perigo,2);t.line(base(0,17,0),base(3,13,0),C.perigo,2);
    }
  }
  const gait=state==='locomocao'?Math.sin(frame*Math.PI/4)*5:0;
  for(const sign of [-1,1]) {
    const hip=P(sign*8,0,25),knee=P(sign*8,sign*gait*0.5,13),foot=P(sign*8,sign*gait,3);
    t.line(hip,knee,C.contorno,13);t.line(knee,foot,C.contorno,12);t.line(hip,knee,C.tecido,9);t.line(knee,foot,C.tecidoLuz,6);
    const boot=[P(sign*8-5,sign*gait-3,0),P(sign*8+5,sign*gait-3,0),P(sign*8+5,sign*gait+7,0),P(sign*8-5,sign*gait+7,0)];
    t.poly(boot,C.borracha);t.outline(boot);t.line(P(sign*8-4,sign*gait+6,1),P(sign*8+4,sign*gait+6,1),C.metal);
  }
  let hand=P(19,9,34);
  if(prepA)hand=P(20,14,42+frame*0.5);
  if(prepB)hand=P(17,16,46);
  if(execA)hand=P(-25+frame*10,12+18*Math.sin(frame*Math.PI/5),29);
  if(execB)hand=P(17,22+frame*2,42);
  if(stuck)hand=P(18,33,21);
  if(weak)hand=P(18,13,23);
  if(dead)hand=P(20,12,15);
  const arms=()=>{
    const shoulder=P(14,0,48),elbow=P(19,3,33);
    t.line(shoulder,elbow,C.contorno,14);t.line(elbow,hand,C.contorno,12);t.line(shoulder,elbow,C.tecidoLuz,9);t.line(elbow,hand,C.tecido,7);
    t.ellipse(hand[0],hand[1],4,4,C.contorno);t.ellipse(hand[0],hand[1],3,3,C.peleSombra);
    keyRing(t,hand[0],hand[1]+3,dead?6:8,prepA||execA,dead?0.55:1);
    if(prepB||execB) {
      t.line(hand,P(17,32,45),C.contorno,5);t.line(hand,P(17,32,45),C.perigoLuz,2);
      const head=P(17,32,45);t.ellipse(head[0],head[1],4,4,C.contorno);t.ellipse(head[0],head[1],2,2,C.perigo);
    }
  };
  const facing=Math.sin(angle)>=0;
  if(!facing)arms();
  block(t,P,-14,14,-7,7,19,51,[C.metal,C.tecidoLuz,C.tecido],angle);
  if(facing) {
    t.line(P(-8,7,45),P(-4,7,27),C.contorno,3);t.line(P(8,7,45),P(4,7,27),C.contorno,3);
    for(const z of [28,36,43])t.ellipse(...P(0,7.5,z),1.5,1.5,BRASS);
  } else {
    t.line(P(-10,-7,42),P(10,-7,42),C.contorno,3);t.line(P(-10,-7,25),P(10,-7,25),C.metal);
  }
  t.line(P(-14,0,47),P(-18,8,29),C.contorno,14);t.line(P(-14,0,47),P(-18,8,29),C.tecido,9);
  const head=P(0,0,65);t.ellipse(head[0],head[1],10,12,C.contorno);t.ellipse(head[0],head[1],8,10,C.cabelo);
  if(facing) {
    const face=P(0,4,63);t.ellipse(face[0],face[1],6,7,C.peleSombra);
    for(const u of [-3,3]) {
      const eye=P(u,6,66);t.line([eye[0]-1,eye[1]],[eye[0]+1,eye[1]],dead?C.contorno:C.perigoLuz);
    }
    t.line(P(-3,6,59),P(3,6,59),C.contorno,2);
  }
  t.line(P(-11,0,74),P(11,0,74),C.contorno,9);t.line(P(-10,0,76),P(10,0,76),C.tecidoLuz,5);
  const badge=P(0,5,73);t.rect(badge[0]-3,badge[1]-1,6,3,BRASS);t.pixel(badge[0],badge[1],C.contorno);
  if(facing)arms();
  if(stuck) {
    t.line([hand[0]+7,hand[1]-8],[hand[0]+13,hand[1]-3],C.metalLuz,2);
    t.line([hand[0]+13,hand[1]-3],[hand[0]+9,hand[1]+3],C.metalLuz,2);
    t.line([hand[0]+13,hand[1]-3],[hand[0]+17,hand[1]-5],C.contorno,2);
  }
  if(weak) {
    // Elo partido e punho baixo: recuperação é diferente do braço estendido/preso.
    t.ellipse(hand[0],hand[1],6,5,C.metalLuz);t.line([hand[0]-4,hand[1]+3],[hand[0]+4,hand[1]-3],C.contorno,2);
  }
  if(state==='transicao') {
    const z=22+frame*5;
    t.line(P(-10,8,z),P(-2,8,z+3),PHASE,3);t.line(P(-2,8,z+3),P(5,8,z-2),C.perigoLuz,2);
    for(const u of [-20,20]){const p=P(u,1,20);t.line([p[0]-3,p[1]],[p[0]+3,p[1]],C.perigo,2);}
  }
  if(dead && frame>=5)t.line(P(-9,2,30),P(10,2,33),C.metalLuz,2);
  return {t,anchors:{pes:BOSS_PIVOT,maoFerramenta:point(hand),direcaoChao:point(base(0,30,0))}};
}

export function bossObject(id,frame=0) {
  const t=new Tela(64,64);
  if(id==='molho-chaves')keyRing(t,32,26,12);
  if(id==='chave-verdadeira') {
    const y=30+(frame%2);t.line([19,y],[49,y],C.contorno,9);t.line([19,y],[49,y],C.perigo,5);
    t.ellipse(16,y,10,10,C.contorno);t.ellipse(16,y,8,8,C.perigoLuz);t.ellipse(16,y,4,4,C.contorno);
    t.rect(41,y,5,10,C.contorno);t.rect(47,y,5,7,C.contorno);t.rect(42,y+1,3,8,BRASS);t.rect(48,y+1,3,5,BRASS);
    t.line([28,y-1],[46,y-1],C.perigoLuz);
  }
  if(id.startsWith('porta-falsa')) {
    const state=id.split('/')[1];
    t.poly([[10,11],[48,7],[54,13],[54,55],[10,58]],C.contorno);
    t.poly([[14,14],[47,11],[49,52],[14,54]],C.tecido);
    t.line([32,13],[32,53],C.contorno,3);dashed(t,9,7,55,59,C.perigo);
    t.line([17,19],[46,46],C.perigo,2);t.line([46,17],[17,48],C.perigo,2);
    if(state==='trancada') {
      t.ellipse(32,29,6,7,C.contorno);t.rect(25,28,15,13,C.contorno);t.rect(27,30,11,9,BRASS);t.rect(31,32,3,5,C.contorno);
    } else if(state==='aviso') {
      for(let i=0;i<=frame;i++)t.rect(16+i*8,53,5,2,C.perigoLuz);
    } else {
      const alpha=1-(frame+1)*0.2;
      for(let i=3;i<t.png.data.length;i+=4)t.png.data[i]=Math.round(t.png.data[i]*alpha);
    }
  }
  return t;
}

export function cycleObject(id,frame=0) {
  const t=new Tela(48,48);
  t.ellipse(24,40,11,3,[...C.sombra.slice(0,3),90]);
  if(id.startsWith('moeda')) {
    const width=[9,6,3,6][frame],cy=27;
    const hex=[[24-width,cy-5],[24,cy-10],[24+width,cy-5],[24+width,cy+5],[24,cy+10],[24-width,cy+5]];
    t.poly(hex,C.contorno);t.outline(hex);t.poly(hex.map(([x,y])=>[24+(x-24)*0.8,cy+(y-cy)*0.8]),BRASS);
    if(width>=6){t.line([22,22],[26,22],C.amareloLuz);t.line([22,22],[22,31],C.amareloLuz);t.line([22,31],[26,31],C.amareloLuz);}
    if(id==='moeda/expirando') {
      if(frame%2===1)for(let i=3;i<t.png.data.length;i+=4)t.png.data[i]=Math.round(t.png.data[i]*0.45);
      t.line([8,32],[12,38],C.metalLuz);t.line([12,32],[8,38],C.metalLuz);t.line([7,31],[13,31],C.metalLuz);t.line([7,39],[13,39],C.metalLuz);
    }
  } else {
    const state=id.split('/')[1],open=state==='vazio'?1:state==='fechado'?0:(frame+1)/6;
    t.poly([[7,18],[35,15],[40,21],[40,36],[13,41],[7,35]],C.contorno);
    t.poly([[10,21],[36,19],[37,34],[14,38],[10,34]],C.tecidoLuz);
    t.poly([[12,20],[34,18],[36,29],[15,33]],C.contorno);
    const y=17-open*12;
    t.poly([[7,y],[35,y-2],[39,19],[12,22]],C.contorno);t.outline([[8,y+1],[34,y-1],[36,18],[13,20]],C.metalLuz);
    if(state==='fechado'){t.rect(18,22,13,8,C.contorno);t.line([20,25],[28,25],C.ciano,2);t.line([22,26],[22,28],C.metalLuz,2);}
    else if(state==='abrindo' && frame<4)t.line([18,25],[29,25],C.ciano,3);
    t.rect(14,34,21,1,C.metalLuz);
  }
  return t;
}

export function shopIcon(id) {
  const t=new Tela(32,32);
  if(id==='pacote-capsulas') {
    for(const x of [7,14,21]){t.rect(x,7,6,16,C.contorno);t.rect(x+1,8,4,13,C.metal);t.rect(x+1,13,4,4,C.ciano);}
    t.rect(8,22,18,8,C.contorno);text(t,'18',13,23,C.branco);
  }
  if(id==='frasco') {
    t.rect(12,3,9,5,C.contorno);t.rect(13,4,7,2,C.metal);t.poly([[11,8],[21,8],[25,13],[25,27],[8,27],[8,13]],C.contorno);
    t.rect(10,13,13,12,C.cianoSombra);t.rect(11,17,11,7,[87,141,120,255]);t.rect(15,15,3,8,C.branco);t.rect(12,18,9,2,C.branco);t.rect(11,11,2,5,C.metalLuz);
  }
  if(id==='curativo') {
    t.poly([[6,8],[11,4],[27,20],[22,26]],C.contorno);t.poly([[7,9],[11,6],[25,20],[22,24]],C.metalLuz);
    t.poly([[5,21],[9,26],[26,10],[21,5]],C.contorno);t.poly([[7,21],[10,24],[24,10],[21,7]],C.branco);
    t.rect(13,12,7,8,[87,141,120,255]);t.rect(15,13,3,6,C.branco);t.rect(14,15,5,2,C.branco);
  }
  if(id==='atualizar-estoque') {
    for(let i=0;i<28;i++) {
      const a=Math.PI*0.1+i*Math.PI*1.6/27;
      const p=[16+Math.cos(a)*10,16+Math.sin(a)*10],q=[16+Math.cos(a+0.06)*10,16+Math.sin(a+0.06)*10];
      t.line(p,q,C.contorno,5);t.line(p,q,C.metalLuz,2);
    }
    t.poly([[23,3],[29,12],[20,11]],C.contorno);t.poly([[24,5],[27,10],[22,9]],C.amarelo);
    t.rect(12,12,8,8,C.contorno);t.rect(13,13,6,6,BRASS);t.line([13,13],[19,19],C.metalLuz);
  }
  return t;
}

export function cabin(frame) {
  const t=new Tela(320,192,C.sombra);
  t.rect(4,4,312,184,C.contorno);t.rect(8,8,304,176,C.tecido);
  t.rect(16,16,288,116,C.parede);t.rect(20,20,280,108,C.tecido);
  // Piso em painéis; sem textos ou botões de interface embutidos na arte.
  t.poly([[20,128],[300,128],[310,182],[10,182]],C.chao);
  for(const y of [141,160,180])t.line([14,y],[306,y],C.junta);
  for(const x of [58,108,158,208,258])t.line([x,130],[x-12,182],C.chaoLuz);
  for(const x of [13,303]){t.rect(x,21,4,143,BRASS);t.rect(x+1,22,1,140,C.madeiraLuz);}
  // Porta do elevador e painel; soleira livre e luz aliada ciano.
  t.rect(25,27,87,105,C.contorno);t.rect(29,31,79,96,C.metal);t.rect(32,34,73,91,C.parede);
  t.rect(66,34,3,91,C.contorno);t.rect(33,35,31,88,C.tecidoLuz);t.rect(71,35,32,88,C.tecidoLuz);
  t.rect(31,124,75,4,C.contorno);t.rect(41,19,54,6,C.contorno);t.rect(44,21,48,2,frame===2?C.cianoSombra:C.ciano);
  t.rect(117,64,15,31,C.contorno);t.rect(120,67,9,25,C.paredeLuz);t.ellipse(124,74,2,2,C.ciano);t.ellipse(124,84,2,2,C.metal);
  // Relógio parado e lâmpadas quentes dessaturadas.
  t.ellipse(168,39,17,17,C.contorno);t.ellipse(168,39,14,14,C.metalLuz);t.line([168,39],[168,28],C.contorno,2);t.line([168,39],[178,39],C.contorno,2);
  t.rect(153,75,33,31,C.contorno);t.rect(156,78,27,24,C.madeira);t.rect(160,81,19,12,C.metalLuz);t.line([161,81],[169,88],C.tecidoLuz);t.line([178,81],[169,88],C.tecidoLuz);
  // O Ascensorista: silhueta atrás da grade e mãos no balcão.
  t.rect(220,38,89,92,C.contorno);t.rect(225,43,79,84,C.sombra);
  t.poly([[242,89],[254,84],[273,85],[285,96],[291,123],[236,123]],C.borracha);
  t.poly([[247,91],[258,104],[251,120],[241,117]],C.tecido);t.poly([[274,91],[265,104],[273,120],[283,117]],C.tecido);
  t.ellipse(264,72,12,15,C.contorno);t.ellipse(264,73,10,13,C.cabelo);
  t.rect(251,61,26,6,C.contorno);t.rect(253,57,22,7,C.tecidoLuz);t.rect(249,65,29,3,C.borracha);
  if(frame!==3){t.pixel(255,72,C.amareloLuz);t.pixel(265,72,C.amareloLuz);}
  else for(const x of [255,265])t.line([x-1,73],[x+1,73],C.madeiraLuz);
  t.line([261,82],[268,81],C.tecidoLuz);
  for(let x=229;x<=300;x+=10){t.rect(x,45,2,80,C.contorno);t.rect(x,46,1,78,C.metal);}
  for(const y of [45,85,118]){t.rect(224,y,81,3,C.contorno);t.rect(225,y,79,1,C.metalLuz);}
  // Bancada de comércio, sem bancada de aprimoramento ou baú funcional.
  t.poly([[214,124],[305,124],[310,135],[220,140]],C.contorno);t.poly([[217,125],[303,125],[305,132],[220,136]],C.madeiraLuz);
  t.rect(222,138,82,23,C.contorno);t.rect(225,140,76,18,C.madeira);t.rect(236,144,53,1,C.amareloSombra);
  t.ellipse(241,125,5,2,C.peleSombra);t.ellipse(285,125,5,2,C.peleSombra);
  t.rect(288,116,8,9,C.contorno);t.rect(289,118,6,6,C.cianoSombra);t.rect(291,114,3,3,C.metalLuz);
  t.line([28,171],[292,171],C.madeiraLuz,2);
  return t;
}
