/** Recursos provisórios autorais da sobrevivência. Não grava em assets/etapa1. */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PNG } from 'pngjs';
import { Tela, C, PALETA, torso, object, legs, tile, text } from './gerar-etapa1.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const OUT=path.join(ROOT,'assets/etapa2');
const PAD=(n)=>String(n).padStart(2,'0');
const PIVOT={x:24,y:58};
const SHOULDER={x:24,y:33};
const D16=['E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW','N','NNE','NE','ENE'];
const HEAL=[168,215,181,255],HEAL_DARK=[87,141,120,255];
const sha=(data)=>createHash('sha256').update(data).digest('hex');
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
const fixed=(n)=>Math.round(n*1000)/1000;

export async function stage1Hashes() {
  const names=(await readdir(path.join(ROOT,'assets/etapa1'))).sort();
  return Object.fromEntries(await Promise.all(names.map(async(name)=>[name,sha(await readFile(path.join(ROOT,'assets/etapa1',name)))])));
}

function weaponOnFloor(weapon,frame) {
  const t=new Tela(40,40),src=object(weapon).t;
  const lift=[0,1,1,0][frame],highlight=frame===1 || frame===2 ? C.ciano : C.cianoSombra;
  t.ellipse(20,32,13,3,[...C.sombra.slice(0,3),100]);
  // Losango e cantos claros identificam recolhível pela forma, além da cor.
  t.line([5,29],[20,35],highlight);t.line([20,35],[35,29],highlight);
  t.line([5,29],[9,27],C.metalLuz);t.line([35,29],[31,27],C.metalLuz);
  const pixels=[];
  // O emblema físico de HUD é separado da silhueta do item no chão.
  for(let y=9;y<32;y++) for(let x=0;x<32;x++) {
    const i=(y*32+x)*4;
    if(src.png.data[i+3]) pixels.push({x:x+4,y:y+2-lift,color:[...src.png.data.subarray(i,i+4)]});
  }
  for(const p of pixels) for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) t.pixel(p.x+dx,p.y+dy,highlight);
  for(const p of pixels)t.pixel(p.x,p.y,p.color);
  t.pixel(7,12-lift,C.branco);t.pixel(32,23-lift,C.branco);
  return t;
}

function supplyCrate(state,frame) {
  const t=new Tela(40,40);
  t.ellipse(20,33,15,3,[...C.sombra.slice(0,3),100]);
  t.poly([[5,16],[32,16],[35,21],[35,31],[10,35],[5,30]],C.contorno);
  t.poly([[7,18],[32,18],[33,29],[10,32],[7,29]],C.tecidoLuz);
  t.poly([[11,21],[33,19],[33,28],[11,31]],C.metal);
  const amount=state==='fechada'?0:state==='vazia'?1:(frame+1)/6;
  if(amount>0) {
    t.poly([[8,17],[31,17],[32,25],[11,28]],C.contorno);
    for(const x of [13,20,27]) for(const y of [21,24]) {
      t.rect(x-1,y,3,2,C.borracha);
      if(state==='abrindo' && frame<3)t.rect(x,y-1,2,2,C.ciano);
    }
  }
  // A tampa gira para trás; o conteúdo visual desaparece antes da pose vazia.
  const top=14-Math.round(amount*11),front=20-Math.round(amount*4);
  const lid=[[5,top],[31,top],[34,front],[8,front+1]];
  t.poly(lid,C.contorno);t.outline(lid);
  const inset=[[7,top+1],[30,top+1],[31,front-1],[9,front-1]];
  t.poly(inset,C.tecidoLuz);t.outline(inset,C.metalLuz);
  if(state==='fechada') {
    // Faixa de cápsula no lacre, distinta do X de caixa phaseable da Etapa 1.
    t.rect(17,16,6,10,C.contorno);t.rect(18,17,4,8,C.cianoSombra);t.rect(18,20,4,2,C.ciano);
  } else {
    t.line([16,31],[23,30],C.contorno,2);
    t.pixel(18,31,C.metalLuz);t.pixel(21,30,C.metalLuz);
  }
  return t;
}

function heart(state,frame) {
  const t=new Tela(40,40),lift=state==='idle' && (frame===1 || frame===2)?1:0;
  t.ellipse(20,32,8,2,[...C.sombra.slice(0,3),80]);
  const points=[[20,14],[17,11],[12,11],[9,14],[9,19],[20,29],[31,19],[31,14],[28,11],[23,11]].map(([x,y])=>[x,y-lift]);
  t.poly(points,C.contorno);t.outline(points);
  const inner=[[20,17],[16,13],[13,13],[11,15],[11,18],[20,26],[29,18],[29,15],[27,13],[24,13]];
  t.poly(inner.map(([x,y])=>[x,y-lift]),HEAL_DARK);
  t.poly([[12,15-lift],[15,14-lift],[19,18-lift],[16,22-lift],[12,18-lift]],HEAL);
  t.rect(19,17-lift,3,8,C.branco);t.rect(16,20-lift,9,2,C.branco);
  if(state==='expirando') {
    // Ampulheta persistente: o sinal não depende apenas do piscar.
    t.rect(4,26,7,1,C.metalLuz);t.rect(4,34,7,1,C.metalLuz);
    t.line([5,27],[9,33],C.metalLuz);t.line([9,27],[5,33],C.metalLuz);
    if(frame%2===1) {
      for(let y=0;y<40;y++) for(let x=0;x<40;x++) {
        if(x<=10 && y>=26)continue;
        const i=(y*40+x)*4;t.png.data[i+3]=Math.round(t.png.data[i+3]*0.4);
      }
    }
  }
  return t;
}

function keyPrompt(pressed) {
  const t=new Tela(32,32);
  const y=pressed?9:7;
  t.rect(6,9,20,19,C.contorno);t.rect(7,y,18,17,C.metalLuz);t.rect(8,y+1,16,14,pressed?C.cianoSombra:C.tecido);
  t.rect(9,y+14,14,1,pressed?C.tecido:C.metal);
  text(t,'E',14,y+5,C.branco);
  return t;
}

function progressRing(step) {
  const t=new Tela(32,32),fraction=step/15;
  for(let y=1;y<31;y++) for(let x=1;x<31;x++) {
    const dx=x-15.5,dy=y-15.5,r=Math.hypot(dx,dy);
    if(r<11 || r>14)continue;
    t.pixel(x,y,C.contorno);
    if(r<12 || r>13)continue;
    const a=(Math.atan2(dy,dx)+Math.PI/2+Math.PI*2)%(Math.PI*2);
    t.pixel(x,y,a<Math.PI*2*fraction?C.ciano:C.tecidoLuz);
  }
  t.line([15,1],[16,1],C.branco);
  if(step===15) {t.line([10,16],[14,20],C.branco,2);t.line([14,20],[22,11],C.branco,2);}
  return t;
}

function commonFrame() {
  const t=new Tela(32,32);
  t.outline([[1,3],[3,1],[28,1],[30,3],[30,28],[28,30],[3,30],[1,28]],C.contorno);
  t.outline([[2,4],[4,2],[27,2],[29,4],[29,27],[27,29],[4,29],[2,27]],C.metalLuz);
  t.rect(3,3,3,1,C.branco);t.rect(26,28,3,1,C.branco);
  t.rect(14,28,4,3,C.contorno);t.rect(15,29,2,1,C.metalLuz);
  return t;
}

async function pack(key,entries,w,h,cols,pivot,images) {
  const sheet=new Tela(cols*w,Math.ceil(entries.length/cols)*h),frames={};
  entries.forEach((entry,index)=>{
    if(entry.t.clipped)throw new Error(`Desenho cortado: ${key} ${entry.name}: ${entry.t.clipped}`);
    const x=(index%cols)*w,y=Math.floor(index/cols)*h;
    sheet.blit(entry.t,x,y);images.set(`${key}:${entry.name}`,entry.t);
    frames[entry.name]={frame:{x,y,w,h},rotated:false,trimmed:false,spriteSourceSize:{x:0,y:0,w,h},sourceSize:{w,h},
      pivot:{x:pivot.x/w,y:pivot.y/h},customData:{pivotPixels:pivot,...entry.data}};
  });
  await writeFile(path.join(OUT,`${key}.png`),PNG.sync.write(sheet.png));
  await writeFile(path.join(OUT,`${key}.json`),JSON.stringify({frames,meta:{app:'Ultimo Andar / gerador autoral etapa2',version:'1.0',image:`${key}.png`,format:'RGBA8888',size:{w:sheet.w,h:sheet.h},scale:'1'}},null,2)+'\n');
  return {key,image:`${key}.png`,data:`${key}.json`,frames:entries.length,frameSize:{w,h},pivot};
}

function measurements() {
  const byWeapon={};
  for(const weapon of ['w001','w002','w003']) {
    byWeapon[weapon]=D16.map((name,index)=>{
      const {anchors}=torso(index,'idle',0,weapon),radians=index*Math.PI/8;
      const fromFeet=sub(anchors.bocaArma,PIVOT),fromShoulder=sub(anchors.bocaArma,SHOULDER);
      const poses={};
      for(const [state,count] of [['idle',6],['disparo',4]]) {
        poses[state]=Array.from({length:count},(_,frame)=>{
          const draw=torso(index,state,frame,weapon);
          return {frame:`p07-tronco/${state}/d${PAD(index)}/f${PAD(frame)}`,muzzle:draw.anchors.bocaArma,hand:draw.anchors.maoDianteira,
            muzzleFromFeet:sub(draw.anchors.bocaArma,PIVOT),muzzleFromLogicalShoulder:sub(draw.anchors.bocaArma,SHOULDER),
            deltaFromIdleF00:sub(draw.anchors.bocaArma,anchors.bocaArma),
            recoilLocalUnits:state==='disparo'?[2,1,0,0][frame]:0,
            breathingScreenY:state==='idle' && (frame===2 || frame===3)?-1:0};
        });
      }
      return {direction:index,name,degrees:index*22.5,frame:`p07-tronco/idle/d${PAD(index)}/f00`,
        muzzle:anchors.bocaArma,hand:anchors.maoDianteira,muzzleFromFeet:fromFeet,muzzleFromLogicalShoulder:fromShoulder,
        forwardFromLogicalShoulder:fixed(fromShoulder.x*Math.cos(radians)+fromShoulder.y*Math.sin(radians)),
        lateralFromLogicalShoulder:fixed(-fromShoulder.x*Math.sin(radians)+fromShoulder.y*Math.cos(radians)),
        distanceToStage1Fallback:fixed(Math.hypot(fromFeet.x-16*Math.cos(radians),fromFeet.y-16*Math.sin(radians))),poses};
    });
  }
  return {schema:'ultimo-andar/medidas-canos/v1',status:'proposta-arte-para-D-014',units:'pixels-logicos',
    referencePose:{state:'idle',frame:0,breathingOffset:0,recoil:0},footPivot:PIVOT,
    logicalShoulder:{frame:SHOULDER,fromFeet:sub(SHOULDER,PIVOT),reason:'Plano visual da arma em z=25; referencia fixa, nao ombro anatomico nem decisao de colisao'},
    byWeapon,notes:['Medidas rasterizadas, apos arredondamento a pixels','Cada rumo contem poses.idle (6) e poses.disparo (4), com delta/recuo separados','Lateral e positivo a direita do vetor de mira em coordenadas de tela','O vetor mao-cano e paralelo a pose, mas o ombro fixo tem deslocamento lateral','Nao usar altura visual como ajuste de colisor sem decisao do GAME_DESIGNER/gerente']};
}

async function writeMeasurementsGuide(data) {
  const vector=(p)=>`(${p.x}, ${p.y})`;
  const lines=['# Etapa 2 — medidas dos canos / dado para D-014','',
    '**Proposta de arte; D-014 não é aprovada por este documento.** Gerado por `node tools/art/gerar-etapa2.mjs` a partir dos mesmos pontos usados no desenho. Fonte completa: `assets/etapa2/medidas-canos.json`.','',
    'Referência: `idle/f00`, sem respiração nem recuo; pivô dos pés (24,58); ombro lógico fixo proposto (24,33), ou pés + (0,−25). Unidades: pixels lógicos; +X direita, +Y baixo. O ombro é a referência central da altura da arma, não uma articulação anatômica.','',
    '| Rumo | ° | W001 / pés | W001 / ombro | W002 / pés | W002 / ombro | W003 / pés | W003 / ombro |',
    '|---|---:|---|---|---|---|---|---|'];
  for(let dir=0;dir<16;dir++) {
    const cells=['w001','w002','w003'].flatMap((w)=>[vector(data.byWeapon[w][dir].muzzleFromFeet),vector(data.byWeapon[w][dir].muzzleFromLogicalShoulder)]);
    lines.push(`| d${PAD(dir)} ${D16[dir]} | ${dir*22.5} | ${cells.join(' | ')} |`);
  }
  for(const weapon of ['w001','w002','w003']) {
    lines.push('',`## ${weapon.toUpperCase()} — disparo e recuo por orientação`,'',
      'Vetores ombro→cano de idle f00 e dos quatro quadros de disparo; os deltas de recuo são relativos ao cano de idle f00.','',
      '| Rumo | Idle f00 | Disparo f00 | Disparo f01 | Disparo f02/f03 | Recuo Δ f00 | Recuo Δ f01 |',
      '|---|---|---|---|---|---|---|');
    for(const d of data.byWeapon[weapon]) {
      const [f0,f1,f2]=d.poses.disparo;
      lines.push(`| d${PAD(d.direction)} ${d.name} | ${vector(d.muzzleFromLogicalShoulder)} | ${vector(f0.muzzleFromLogicalShoulder)} | ${vector(f1.muzzleFromLogicalShoulder)} | ${vector(f2.muzzleFromLogicalShoulder)} | ${vector(f0.deltaFromIdleF00)} | ${vector(f1.deltaFromIdleF00)} |`);
    }
  }
  lines.push('','## Leitura para a decisão','',
    'O cano não coincide com `pés + mira × 16`: a diferença inclui a elevação visual de 25 px, o encurtamento pela perspectiva e a lateralidade da mão direita. O JSON mede a distância até esse fallback e decompõe o deslocamento a partir do ombro em avanço e lateral. Usar apenas um comprimento fixo a partir do ombro não reproduz todos os canos.','',
    'A direção do cano entre mão e boca já acompanha cada setor de tela. Medir a mira a partir de um ombro alto evita parte do desvio vertical, mas resta a lateralidade: para mirar exatamente no cursor, a lógica precisaria escolher uma política explícita de origem e trajetória contínua. A arte fornece a boca por quadro; não decide o teste de parede, o alvo do cursor nem o colisor.','',
    'Respiração sobe mão/cano em 1 px nos quadros idle f02/f03; disparo recua 2 e 1 unidades locais nos quadros f00/f01, chegando à posição de repouso em f02/f03. Os atlas novos incluem os pontos de cada quadro. Os pontos W001 continuam no atlas original, sem alteração.','',
    'Não girar novamente um deslocamento já orientado. Para escala 1, `pontoMundo = pésMundo + pontoQuadro − (24,58)`. O projétil conserva ângulo contínuo; decisão final e implementação cabem ao GAME_DESIGNER/GAMEPLAY por coordenação do gerente.','');
  await mkdir(path.join(ROOT,'design/arte'),{recursive:true});
  await writeFile(path.join(ROOT,'design/arte/medidas-d014.md'),lines.join('\n'));
}

async function contact(images) {
  const t=new Tela(512,640,C.sombra);
  text(t,'ULTIMO ANDAR / ETAPA 2 / SOBREVIVENCIA',10,9,C.amarelo);
  for(const [wi,weapon] of ['w002','w003'].entries()) {
    text(t,`P07 ${weapon.toUpperCase()} / 16 RUMOS / IDLE`,10,25+wi*177);
    for(let dir=0;dir<16;dir++) {
      const x=8+(dir%8)*64,y=38+Math.floor(dir/8)*78+wi*177;
      t.blit(tile('chao').t,x+8,y+36);t.blit(legs(Math.round(dir/2)%8,'parado',0).t,x,y);
      t.blit(images.get(`p07-tronco-${weapon}:p07-tronco/idle/d${PAD(dir)}/f00`),x,y);
      t.pixel(x+24,y+58,C.ciano);text(t,`${PAD(dir)} ${D16[dir]}`,x+8,y+66);
    }
  }
  text(t,'ARMAS NO CHAO / CAIXA FECHADA ABRINDO ABERTA',10,387);
  ['w001','w002','w003'].forEach((w,i)=>t.blit(images.get(`loot:loot/arma/${w}/idle/f01`),12+i*56,402));
  ['fechada/f00','abrindo/f02','vazia/f00'].forEach((s,i)=>t.blit(images.get(`loot:loot/caixa/${s}`),220+i*72,402));
  text(t,'CORACAO / EXPIRACAO / E / MOLDURA COMUM',10,454);
  ['idle/f00','expirando/f00','expirando/f01'].forEach((s,i)=>t.blit(images.get(`loot:loot/coracao/${s}`),12+i*56,470));
  t.blit(images.get('interacao:interacao/tecla-e/normal'),230,470);
  t.blit(images.get('interacao:interacao/tecla-e/pressionada'),278,470);
  t.blit(object('w002').t,350,470);t.blit(images.get('interacao:interacao/moldura-comum'),350,470);
  text(t,'ANEL / 0 A 0.5 S / 16 AMOSTRAS GUIADAS PELA LOGICA',10,527);
  [0,3,6,9,12,15].forEach((step,i)=>{
    t.blit(images.get('interacao:interacao/tecla-e/normal'),16+i*80,548);
    t.blit(images.get(`interacao:interacao/progresso/f${PAD(step)}`),16+i*80,548);
    text(t,`${PAD(step)} DE 15`,16+i*80,586);
  });
  text(t,'PES EM CIANO / 1 PX = 1 UNIDADE / NEAREST',10,619);
  const zoom=new Tela(t.w*2,t.h*2);zoom.blit(t,0,0,2);
  await writeFile(path.join(OUT,'contato.png'),PNG.sync.write(zoom.png));
}

export async function generate() {
  await mkdir(OUT,{recursive:true});
  const baseHashes=await stage1Hashes(),images=new Map(),atlases=[],animations=[];
  for(const weapon of ['w002','w003']) {
    const key=`p07-tronco-${weapon}`,entries=[];
    for(const [state,count,fps,repeat] of [['idle',6,8,-1],['disparo',4,24,0]]) for(let dir=0;dir<16;dir++) {
      const frames=[];
      for(let frame=0;frame<count;frame++) {
        const draw=torso(dir,state,frame,weapon),name=`p07-tronco/${state}/d${PAD(dir)}/f${PAD(frame)}`;
        entries.push({name,t:draw.t,data:{weapon,direction:dir,degrees:dir*22.5,view:draw.view,anchors:{...draw.anchors,ombroLogico:SHOULDER}}});frames.push(name);
      }
      animations.push({key:`${key}/${state}/d${PAD(dir)}`,atlas:key,frames,frameRate:fps,repeat});
    }
    atlases.push(await pack(key,entries,48,64,16,PIVOT,images));
  }
  const loot=[];
  const addLoot=(prefix,count,draw,frameRate,repeat)=>{
    const frames=[];
    for(let i=0;i<count;i++){const name=`${prefix}/f${PAD(i)}`;loot.push({name,t:draw(i)});frames.push(name);}
    if(count>1)animations.push({key:prefix,atlas:'loot',frames,frameRate,repeat});
  };
  for(const w of ['w001','w002','w003']) addLoot(`loot/arma/${w}/idle`,4,(f)=>weaponOnFloor(w,f),6,-1);
  addLoot('loot/caixa/fechada',1,()=>supplyCrate('fechada',0));
  addLoot('loot/caixa/abrindo',6,(f)=>supplyCrate('abrindo',f),12,0);
  addLoot('loot/caixa/vazia',1,()=>supplyCrate('vazia',0));
  addLoot('loot/coracao/idle',4,(f)=>heart('idle',f),4,-1);
  addLoot('loot/coracao/expirando',4,(f)=>heart('expirando',f),4,-1);
  atlases.push(await pack('loot',loot,40,40,7,{x:20,y:32},images));
  const ui=[{name:'interacao/tecla-e/normal',t:keyPrompt(false)},{name:'interacao/tecla-e/pressionada',t:keyPrompt(true)}];
  for(let step=0;step<=15;step++)ui.push({name:`interacao/progresso/f${PAD(step)}`,t:progressRing(step),data:{fraction:step/15,holdDurationMs:500}});
  ui.push({name:'interacao/moldura-comum',t:commonFrame(),data:{rarity:'comum'}});
  atlases.push(await pack('interacao',ui,32,32,8,{x:16,y:16},images));
  const measures=measurements();
  await writeFile(path.join(OUT,'medidas-canos.json'),JSON.stringify(measures,null,2)+'\n');
  await writeMeasurementsGuide(measures);
  const manifest={schema:'ultimo-andar/arte-etapa2/v1',status:'provisorio',generator:'tools/art/gerar-etapa2.mjs',
    provenance:{origin:'Primitivas autorais de tools/art; nenhuma imagem, fonte ou API externa',externalAssets:[]},
    palette:{...PALETA,cura:'#a8d7b5',curaSombra:'#578d78'},
    compatibility:{stage1:'../etapa1/manifesto.json',stage1Hashes:baseHashes,frameNames:'p07-tronco/<estado>/dNN/fNN',p07Pivot:PIVOT},
    atlases,animations,weaponTorso:{w001:'p07-tronco',w002:'p07-tronco-w002',w003:'p07-tronco-w003'},
    measurementFile:'medidas-canos.json',logicalShoulder:{frame:SHOULDER,fromFeet:sub(SHOULDER,PIVOT),status:'proposta-arte-para-D-014'},
    interaction:{holdDurationMs:500,progressSteps:15,progressFrames:16,frameMapping:'floor(clamp(elapsedMs / 500, 0, 1) * 15)',authority:'tempo e confirmacao pertencem a logica, nao ao atlas'},
    expiry:{heartLifetimeMs:20000,blinkFrameRate:4,blinkStart:'definido pela logica/UI; nao inferir dos quadros',reduceFlash:'usar expirando/f00 estatico para manter ampulheta e silhueta sem piscar'},
    notes:['Novas chaves de textura e animacao; nomes de quadro do tronco preservados','Armas no chao nao animam nem alteram municao','Caixa vazia e pose terminal, nao reiniciar abrindo ao terminar','Pontos por quadro em frames[nome].customData.anchors; no Phaser, frame.customData.customData.anchors']};
  await writeFile(path.join(OUT,'manifesto.json'),JSON.stringify(manifest,null,2)+'\n');
  await contact(images);
  const after=await stage1Hashes();
  if(JSON.stringify(after)!==JSON.stringify(baseHashes))throw new Error('Assets da Etapa 1 mudaram durante a geracao');
  console.log(`Etapa 2: ${atlases.length} atlas, ${atlases.reduce((n,a)=>n+a.frames,0)} quadros, ${animations.length} animacoes; Etapa 1 intacta.`);
  return manifest;
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await generate();
