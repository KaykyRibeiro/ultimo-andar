/** Geração determinística do ciclo. Nenhuma gravação nas Etapas 1 e 2. */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PNG } from 'pngjs';
import { Tela, C, PALETA } from './gerar-etapa1.mjs';
import { label as text, DIRECTIONS, BAT_PIVOT, BOSS_PIVOT, PAL_EXTRA, am01Static, am01Doors, wires, bat, boss, bossObject, cycleObject, shopIcon, cabin } from './desenhos-etapa3.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const OUT=path.join(ROOT,'assets/etapa3');
const pad=(n)=>String(n).padStart(2,'0');
const sha=(data)=>createHash('sha256').update(data).digest('hex');
export async function legacyHashes() {
  const result={};
  for(const stage of ['etapa1','etapa2'])for(const file of (await readdir(path.join(ROOT,'assets',stage))).sort())
    result[`${stage}/${file}`]=sha(await readFile(path.join(ROOT,'assets',stage,file)));
  return result;
}

export const BAT_STATES=[['idle',4,6,-1],['voo',8,12,-1],['preparacao',4,4/0.65,0],['ataque',4,16,0],['recuperacao',4,4,0],['morte',6,8,0]];
export const BOSS_STATES=[['idle',4,6,-1],['locomocao',8,10,-1],['antecipacao-a',6,6/0.9,0],['antecipacao-b',6,6,0],['execucao-a',6,12,0],['execucao-b',4,12,0],['braco-preso',4,4,-1],['recuperacao',4,4/1.2,0],['transicao',6,5,0],['morte',8,10,0]];

async function pack(key,entries,w,h,columns,pivot,images) {
  const bad=entries.filter(e=>e.t.clipped);
  if(bad.length)throw new Error(`Desenhos fora de quadro (${key}): ${bad.map(e=>`${e.name}=${e.t.clipped}`).join(', ')}`);
  const sheet=new Tela(columns*w,Math.ceil(entries.length/columns)*h),frames={};
  if(sheet.w>4096 || sheet.h>4096)throw new Error(`Atlas excede 4096: ${key}`);
  entries.forEach((e,index)=>{
    if(frames[e.name])throw new Error(`Nome duplicado: ${e.name}`);
    const x=(index%columns)*w,y=Math.floor(index/columns)*h;
    sheet.blit(e.t,x,y);images.set(`${key}:${e.name}`,e.t);
    frames[e.name]={frame:{x,y,w,h},rotated:false,trimmed:false,spriteSourceSize:{x:0,y:0,w,h},sourceSize:{w,h},
      pivot:{x:pivot.x/w,y:pivot.y/h},customData:{pivotPixels:pivot,...e.data}};
  });
  await writeFile(path.join(OUT,`${key}.png`),PNG.sync.write(sheet.png));
  await writeFile(path.join(OUT,`${key}.json`),JSON.stringify({frames,meta:{app:'Ultimo Andar / arte autoral etapa3',version:'1.0',image:`${key}.png`,format:'RGBA8888',size:{w:sheet.w,h:sheet.h},scale:'1'}},null,2)+'\n');
  return {key,image:`${key}.png`,data:`${key}.json`,frames:entries.length,frameSize:{w,h},size:{w:sheet.w,h:sheet.h},pivot,decodedRgbaBytes:sheet.w*sheet.h*4};
}

function addAnimation(entries,animations,atlas,prefix,count,draw,fps,repeat,extra={}) {
  const frames=[];
  for(let i=0;i<count;i++) {
    const name=`${prefix}/f${pad(i)}`,result=draw(i);
    entries.push({name,t:result.t??result,data:{...extra,...(result.anchors?{anchors:result.anchors}:{})}});frames.push(name);
  }
  if(count>1)animations.push({key:prefix,atlas,frames,frameRate:fps,repeat});
}

export async function generate() {
  await mkdir(OUT,{recursive:true});
  const previous=await legacyHashes(),images=new Map(),atlases=[],animations=[];
  const am=[];
  for(const id of ['carpete','carpete-rompido-a','carpete-rompido-b','recepcao-esquerda','recepcao-centro','recepcao-direita','coluna-baixa','parede','mesa-phaseable','armario-phaseable','relogio-parado','correspondencia'])
    am.push({name:`am01/${id}`,t:am01Static(id),data:{phaseable:id.endsWith('phaseable')}});
  for(const state of ['aberta','fechada','trancada'])am01Doors(state).forEach((t,index)=>am.push({name:`am01/porta/${state}/${index?'direita':'esquerda'}`,t,data:{pairWidth:64,clearWidth:state==='aberta'?48:0}}));
  addAnimation(am,animations,'am01','am01/fios/inativo',1,()=>wires('inativo',0));
  addAnimation(am,animations,'am01','am01/fios/aviso',4,f=>wires('aviso',f),4,0,{warningMs:1000});
  addAnimation(am,animations,'am01','am01/fios/ativo',4,f=>wires('ativo',f),8,-1);
  atlases.push(await pack('am01',am,32,32,9,{x:0,y:0},images));
  for(const [key,states,draw,w,h,pivot,cols] of [['e002',BAT_STATES,bat,48,48,BAT_PIVOT,8],['b001',BOSS_STATES,boss,128,128,BOSS_PIVOT,16]]) {
    const entries=[];
    for(const [state,count,fps,repeat] of states)for(let dir=0;dir<8;dir++)
      addAnimation(entries,animations,key,`${key}/${state}/d${pad(dir)}`,count,f=>draw(dir,state,f),fps,repeat,{direction:dir,degrees:dir*45,state});
    atlases.push(await pack(key,entries,w,h,cols,pivot,images));
  }
  const props=[];
  addAnimation(props,animations,'b001-objetos','b001-objetos/chave-verdadeira',4,f=>bossObject('chave-verdadeira',f),12,-1,{angleZero:'E',continuousRotation:true});
  addAnimation(props,animations,'b001-objetos','b001-objetos/molho-chaves',1,()=>bossObject('molho-chaves'));
  for(const state of ['aviso','trancada','sumindo'])addAnimation(props,animations,'b001-objetos',`b001-objetos/porta-falsa/${state}`,4,f=>bossObject(`porta-falsa/${state}`,f),state==='aviso'?4:6,state==='trancada'?-1:0,{falseDoor:true});
  atlases.push(await pack('b001-objetos',props,64,64,8,{x:32,y:58},images));
  const pickups=[];
  for(const state of ['idle','expirando'])addAnimation(pickups,animations,'ciclo-objetos',`ciclo-objetos/moeda/${state}`,4,f=>cycleObject(`moeda/${state}`,f),state==='idle'?6:4,-1);
  for(const [state,count] of [['fechado',1],['abrindo',6],['vazio',1]])addAnimation(pickups,animations,'ciclo-objetos',`ciclo-objetos/recipiente-arma/${state}`,count,f=>cycleObject(`recipiente-arma/${state}`,f),12,0);
  atlases.push(await pack('ciclo-objetos',pickups,48,48,8,{x:24,y:40},images));
  const shop=['pacote-capsulas','frasco','curativo','atualizar-estoque'].map(id=>({name:`loja/${id}`,t:shopIcon(id)}));
  atlases.push(await pack('loja',shop,32,32,4,{x:16,y:16},images));
  const cab=[];addAnimation(cab,animations,'cabine','cabine/interior',4,cabin,2,-1);
  atlases.push(await pack('cabine',cab,320,192,2,{x:0,y:0},images));
  const manifest={schema:'ultimo-andar/arte-etapa3/v1',status:'provisorio',generator:'tools/art/gerar-etapa3.mjs',
    provenance:{origin:'Primitivas autorais em tools/art; sem recursos externos',externalAssets:[]},
    palette:{...PALETA,...PAL_EXTRA},directions8:DIRECTIONS.map((name,index)=>({index,name,degrees:index*45})),
    compatibility:{previousManifests:['../etapa1/manifesto.json','../etapa2/manifesto.json'],legacyHashes:previous},
    entities:{e002:{frame:{w:48,h:48},pivot:BAT_PIVOT,colliderReference:{radius:8,authority:'T15'},shadowIsCollider:false},b001:{frame:{w:128,h:128},pivot:BOSS_PIVOT,colliderReference:{radius:24,authority:'T15'}}},
    atlases,animations,
    doors:{parts:['esquerda','direita'],tileSize:32,pairWidth:64,clearWidth:48,states:['aberta','fechada','trancada']},
    timingReferences:{wiresWarningMs:1000,e002PreparationMs:650,e002LandedMs:1000,b001PreparationAMs:900,b001PreparationBMs:1000,b001ArmStuckMs:1000,b001RecoveryMs:1200,b001PhaseTransitionMs:1200},
    visualRules:{danger:'laranja com contorno escuro e forma direcional; geometria real vem da simulacao',phaseable:'borda pontilhada clara',money:'hexagono dourado',enemyProjectile:'chave laranja, jamais nucleo ciano aliado'},
    reduceFlash:{wires:'aviso/f03 estatico, sem remover borda e raio',bossPhase:'transicao/dNN/f03 estatico',coinExpiry:'expirando/f00 estatico com ampulheta'},
    notes:['Quadros e pivos aprovados pelo gerente para T16; colisores definidos por T15','Tempos sao referencias da concepcao; a simulacao decide transicoes e dano','Antecipacoes de B001 possuem arco A e seta/linha B; devem acompanhar telegráficos da area real','Chave verdadeira desenhada para E e rotacionavel continuamente; para rotacionar ao redor do centro usar origin 0.5,0.5','Portas falsas apenas restringem cobertura; o sprite nao autoriza dano por contato','Cabine e cenario 320x192 com O Ascensorista atras da grade e bancada de comercio; sem bau ou aprimoramento funcional']};
  await writeFile(path.join(OUT,'manifesto.json'),JSON.stringify(manifest,null,2)+'\n');
  await contact(images,am);
  if(JSON.stringify(previous)!==JSON.stringify(await legacyHashes()))throw new Error('Etapas anteriores alteradas durante geracao');
  console.log(`Etapa 3: ${atlases.length} atlas / ${atlases.reduce((n,a)=>n+a.frames,0)} quadros / ${animations.length} animacoes; ${Object.keys(previous).length} arquivos antigos intactos.`);
  return manifest;
}

async function saveContact(name,t) {
  const zoom=new Tela(t.w*2,t.h*2);zoom.blit(t,0,0,2);
  await writeFile(path.join(OUT,name),PNG.sync.write(zoom.png));
}
async function contact(images,am) {
  const t=new Tela(512,864,C.sombra);
  text(t,'ULTIMO ANDAR / ETAPA 3 / CICLO',10,8,C.amarelo);
  text(t,'AM01 / CARPETE RECEPCAO PORTAS FIOS / 32 PX',10,24);
  am.forEach((entry,index)=>{const x=10+(index%14)*35,y=40+Math.floor(index/14)*43;t.blit(entry.t,x,y);text(t,pad(index),x+12,y+34);});
  text(t,'E002 / IDLE VOO PREPARACAO ATAQUE RECUP MORTE',10,133);
  BAT_STATES.forEach(([state],row)=>{
    text(t,['IDLE','VOO','PREP','ATAQUE','RECUP','MORTE'][row],5,165+row*49);
    for(let dir=0;dir<8;dir++)t.blit(images.get(`e002:e002/${state}/d${pad(dir)}/f${state==='morte'?'05':'00'}`),76+dir*53,148+row*49);
  });
  text(t,'MOEDA / RECIPIENTE DE ARMA / LOJA',10,460);
  const pickupNames=['moeda/idle/f00','moeda/expirando/f01','recipiente-arma/fechado/f00','recipiente-arma/abrindo/f02','recipiente-arma/vazio/f00'];
  pickupNames.forEach((id,i)=>t.blit(images.get(`ciclo-objetos:ciclo-objetos/${id}`),8+i*55,476));
  ['pacote-capsulas','frasco','curativo','atualizar-estoque'].forEach((id,i)=>t.blit(images.get(`loja:loja/${id}`),296+i*50,483));
  text(t,'B001 / CHAVE / PORTAS FALSAS / MOLHO',10,540);
  ['chave-verdadeira/f00','porta-falsa/aviso/f02','porta-falsa/trancada/f00','porta-falsa/sumindo/f02','molho-chaves/f00'].forEach((id,i)=>t.blit(images.get(`b001-objetos:b001-objetos/${id}`),8+i*86,554));
  text(t,'CABINE / O ASCENSORISTA ATRAS DA GRADE',10,632);
  t.blit(images.get('cabine:cabine/interior/f00'),8,646);
  text(t,'PIVO NO CHAO',346,664,C.ciano);text(t,'PERIGO LARANJA',346,679,C.perigo);text(t,'CONTORNO ESCURO',346,692);text(t,'PHASEABLE',346,718);text(t,'PONTILHADO',346,731);
  await saveContact('contato.png',t);
  const b=new Tela(512,712,C.sombra);
  text(b,'B001 / 8 RUMOS / PIVO NOS PES / 128 PX',10,8,C.amarelo);
  for(let dir=0;dir<8;dir++){const x=(dir%4)*128,y=25+Math.floor(dir/4)*130;b.blit(images.get(`b001:b001/idle/d${pad(dir)}/f00`),x,y);text(b,`${pad(dir)} ${DIRECTIONS[dir]}`,x+50,y+119);}
  text(b,'ESTADOS / A ARCO / B LINHA / PRESO E RECUP SEPARADOS',10,295);
  const samples=[['locomocao','LOC',2,2],['antecipacao-a','PREP A',1,3],['antecipacao-b','PREP B',1,3],['execucao-a','EXEC A',2,2],['execucao-b','EXEC B',2,2],['braco-preso','PRESO',2,0],['recuperacao','RECUP',2,0],['transicao','FASE',2,3],['morte','MORTE',2,7]];
  samples.forEach(([state,label,dir,f],i)=>{const x=16+(i%3)*168,y=314+Math.floor(i/3)*130;b.blit(images.get(`b001:b001/${state}/d${pad(dir)}/f${pad(f)}`),x,y);text(b,label,x+40,y+119);});
  await saveContact('contato-b001.png',b);
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await generate();
