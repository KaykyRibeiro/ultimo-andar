/** Verificação da arte da Etapa 2 e regressão de carregamento da Etapa 1, sem gravá-la. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { chromium } from '@playwright/test';
import { torso } from './gerar-etapa1.mjs';
import { generate, stage1Hashes } from './gerar-etapa2.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const OUT=path.join(ROOT,'assets/etapa2');
const readJson=async(dir,file)=>JSON.parse(await readFile(path.join(ROOT,'assets',dir,file),'utf8'));
const sha=(data)=>createHash('sha256').update(data).digest('hex');
const pad=(n)=>String(n).padStart(2,'0');
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
const manifest=await readJson('etapa2','manifesto.json');
const previousStage1=await stage1Hashes();
assert.deepEqual(previousStage1,manifest.compatibility.stage1Hashes,'Etapa 1 difere da base registrada');
const outputNames=manifest.atlases.flatMap((a)=>[a.image,a.data]).concat(['manifesto.json','medidas-canos.json','contato.png']);
const originals=new Map();
for(const name of outputNames)originals.set(name,sha(await readFile(path.join(OUT,name))));
const tablePath=path.join(ROOT,'design/arte/medidas-d014.md');
const tableHash=sha(await readFile(tablePath));
await generate();
for(const name of outputNames)assert.equal(sha(await readFile(path.join(OUT,name))),originals.get(name),`Geracao nao deterministica: ${name}`);
assert.equal(sha(await readFile(tablePath)),tableHash,'Tabela de medidas nao deterministica');
assert.deepEqual(await stage1Hashes(),previousStage1,'Gerador alterou assets da Etapa 1');

const sources=new Map();
function pixels(png,frame) {
  const {x,y,w,h}=frame.frame,result=Buffer.alloc(w*h*4);
  for(let py=0;py<h;py++)png.data.copy(result,py*w*4,((y+py)*png.width+x)*4,((y+py)*png.width+x+w)*4);
  return result;
}
const expected={'p07-tronco-w002':160,'p07-tronco-w003':160,loot:28,interacao:19};
let checkedFrames=0;
for(const atlas of manifest.atlases) {
  const data=await readJson('etapa2',atlas.data),png=PNG.sync.read(await readFile(path.join(OUT,atlas.image)));
  assert.equal(Object.keys(data.frames).length,expected[atlas.key]);
  assert.deepEqual(data.meta.size,{w:png.width,h:png.height});
  sources.set(atlas.key,{data,png});
  const cells=new Set();
  for(const [name,f] of Object.entries(data.frames)) {
    const {x,y,w,h}=f.frame;assert(x>=0 && y>=0 && x+w<=png.width && y+h<=png.height,name);
    assert.equal(w,atlas.frameSize.w);assert.equal(h,atlas.frameSize.h);
    assert.equal(f.rotated,false);assert.equal(f.trimmed,false);
    assert.deepEqual(f.sourceSize,{w,h});assert.deepEqual(f.customData.pivotPixels,atlas.pivot);
    assert.equal(f.pivot.x*w,atlas.pivot.x);assert.equal(f.pivot.y*h,atlas.pivot.y);
    assert(!cells.has(`${x},${y}`),`Celula duplicada: ${name}`);cells.add(`${x},${y}`);
    const buf=pixels(png,f);let alphaSum=0;
    for(let i=3;i<buf.length;i+=4)alphaSum+=buf[i];assert(alphaSum>0,`Quadro vazio: ${name}`);
    if(f.customData.anchors) {
      for(const key of ['maoDianteira','bocaArma']) {
        const a=f.customData.anchors[key];assert(a.x>=0 && a.x<w && a.y>=0 && a.y<h,name);
        assert(buf[(a.y*w+a.x)*4+3]>0,`Ancora fora da silhueta: ${name}`);
      }
      assert.deepEqual(f.customData.anchors.ombroLogico,{x:24,y:33});
      const hnd=f.customData.anchors.maoDianteira,m=f.customData.anchors.bocaArma,angle=f.customData.degrees*Math.PI/180;
      const dx=m.x-hnd.x,dy=m.y-hnd.y;
      assert(Math.abs(dx*Math.sin(angle)-dy*Math.cos(angle))<=1.01,`Cano fora do rumo: ${name}`);
      assert(dx*Math.cos(angle)+dy*Math.sin(angle)>0,`Cano invertido: ${name}`);
    }
    checkedFrames++;
  }
}
assert.equal(checkedFrames,367);assert.equal(manifest.animations.length,70);
for(const a of manifest.animations) {
  assert(a.frameRate>0);assert([-1,0].includes(a.repeat));
  for(const name of a.frames)assert(sources.get(a.atlas).data.frames[name],name);
}

const oldTorso=await readJson('etapa1','p07-tronco.json');
const oldPng=PNG.sync.read(await readFile(path.join(ROOT,'assets/etapa1/p07-tronco.png')));
const oldNames=Object.keys(oldTorso.frames).sort();
for(const key of ['p07-tronco-w002','p07-tronco-w003'])assert.deepEqual(Object.keys(sources.get(key).data.frames).sort(),oldNames,`Nomes mudaram: ${key}`);
// Provar que reutilizar primitivas e parametrizar armas não alterou nem um pixel de W001.
for(const name of oldNames) {
  const [,state,d,f]=name.split('/');
  const rendered=torso(Number(d.slice(1)),state,Number(f.slice(1)));
  assert.equal(rendered.t.clipped,0);
  assert.deepEqual(rendered.t.png.data,pixels(oldPng,oldTorso.frames[name]),`Regressao W001: ${name}`);
  assert.deepEqual(rendered.anchors,oldTorso.frames[name].customData.anchors,`Ancora W001 mudou: ${name}`);
}
for(const key of ['p07-tronco-w002','p07-tronco-w003']) for(const state of ['idle','disparo']) {
  const {data,png}=sources.get(key);
  const hashes=Array.from({length:16},(_,dir)=>sha(pixels(png,data.frames[`p07-tronco/${state}/d${pad(dir)}/f00`])));
  assert.equal(new Set(hashes).size,16,`Rumos repetidos: ${key}/${state}`);
}

const measures=await readJson('etapa2','medidas-canos.json');let measuredPoses=0;
assert.deepEqual(measures.footPivot,{x:24,y:58});assert.deepEqual(measures.logicalShoulder.fromFeet,{x:0,y:-25});
for(const weapon of ['w001','w002','w003']) {
  assert.equal(measures.byWeapon[weapon].length,16);
  const data=weapon==='w001'?oldTorso:sources.get(`p07-tronco-${weapon}`).data;
  for(const direction of measures.byWeapon[weapon]) for(const [state,count] of [['idle',6],['disparo',4]]) {
    assert.equal(direction.poses[state].length,count);
    for(const pose of direction.poses[state]) {
      const anchors=data.frames[pose.frame].customData.anchors;
      assert.deepEqual(pose.muzzle,anchors.bocaArma);assert.deepEqual(pose.hand,anchors.maoDianteira);
      assert.deepEqual(pose.muzzleFromFeet,sub(pose.muzzle,measures.footPivot));
      assert.deepEqual(pose.muzzleFromLogicalShoulder,sub(pose.muzzle,measures.logicalShoulder.frame));
      assert.deepEqual(pose.deltaFromIdleF00,sub(pose.muzzle,direction.muzzle));measuredPoses++;
    }
  }
}
assert.equal(measuredPoses,480);
const ui=sources.get('interacao'),loot=sources.get('loot');
assert.equal(pixels(ui.png,ui.data.frames['interacao/moldura-comum'])[(16*32+16)*4+3],0,'Moldura deve preservar centro transparente');
const countCyan=(buf)=>{let n=0;for(let i=0;i<buf.length;i+=4)if(buf[i]===105 && buf[i+1]===225 && buf[i+2]===232 && buf[i+3])n++;return n;};
let last=-1;
for(let i=0;i<16;i++) {
  const f=ui.data.frames[`interacao/progresso/f${pad(i)}`],count=countCyan(pixels(ui.png,f));
  assert(count>=last,`Progresso recuou em f${pad(i)}`);last=count;
  assert.equal(f.customData.fraction,i/15);assert.equal(f.customData.holdDurationMs,500);
}
assert.equal(manifest.interaction.holdDurationMs,500);
assert.equal(manifest.interaction.frameMapping,'floor(clamp(elapsedMs / 500, 0, 1) * 15)');
const alpha=(buf)=>{let n=0;for(let i=3;i<buf.length;i+=4)n+=buf[i];return n;};
assert(alpha(pixels(loot.png,loot.data.frames['loot/coracao/expirando/f01']))<alpha(pixels(loot.png,loot.data.frames['loot/coracao/expirando/f00'])));
assert.notEqual(sha(pixels(loot.png,loot.data.frames['loot/caixa/fechada/f00'])),sha(pixels(loot.png,loot.data.frames['loot/caixa/vazia/f00'])));

const HTML=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Sobrevivência — verificação dos atlas</title>
<style>body{margin:0;background:#0b101b}canvas{width:1280px;height:960px;image-rendering:pixelated;display:block}</style>
<div id="game"></div><script src="/node_modules/phaser/dist/phaser.js"></script><script>
const pad=n=>String(n).padStart(2,'0');
class Check extends Phaser.Scene{
 preload(){
  this.load.json('m1','/assets/etapa1/manifesto.json');this.load.json('m2','/assets/etapa2/manifesto.json');
  for(const [folder,keys] of [['etapa1',['p07-tronco','p07-pernas','e001','objetos','tiles']],['etapa2',['p07-tronco-w002','p07-tronco-w003','loot','interacao']]])
   for(const key of keys)this.load.atlas(key,'/assets/'+folder+'/'+key+'.png','/assets/'+folder+'/'+key+'.json');
  this.load.on('loaderror',f=>window.__artError='Falha no atlas: '+f.key);
 }
 create(){try{
  let frames=0,animations=0;
  for(const m of [this.cache.json.get('m1'),this.cache.json.get('m2')]){
   for(const a of m.atlases){
    const names=this.textures.get(a.key).getFrameNames();if(names.length!==a.frames)throw Error('Contagem: '+a.key);
    for(const name of names){
     const f=this.textures.getFrame(a.key,name),s=this.add.sprite(-100,-100,a.key,name);
     if(!f.customPivot || s.originX*f.width!==a.pivot.x || s.originY*f.height!==a.pivot.y)throw Error('Pivo: '+a.key+' '+name);
     if(a.key.startsWith('p07-tronco') && !f.customData.customData.anchors.bocaArma)throw Error('Ancora: '+name);
     s.destroy();frames++;
    }
   }
   for(const a of m.animations){
    if(this.anims.exists(a.key))throw Error('Chave duplicada: '+a.key);
    this.anims.create({key:a.key,frames:a.frames.map(frame=>({key:a.atlas,frame})),frameRate:a.frameRate,repeat:a.repeat});
    const s=this.add.sprite(-100,-100,a.atlas,a.frames[0]);s.play(a.key);
    if(s.anims.currentAnim.key!==a.key)throw Error('Animacao: '+a.key);s.destroy();animations++;
   }
  }
  this.add.text(12,8,'ULTIMO ANDAR / PHASER '+Phaser.VERSION+' / ETAPA 2',{fontSize:'12px',color:'#ead07a'});
  this.add.text(12,26,'W001 original + W002/W003 novos / mesmos nomes e pivos',{fontSize:'10px',color:'#bdcad0'});
  ['p07-tronco','p07-tronco-w002','p07-tronco-w003'].forEach((key,row)=>{
   this.add.text(12,49+row*93,key,{fontSize:'10px',color:'#69e1e8'});
   for(let d=0;d<8;d++){
    const x=40+d*78,y=118+row*93,dir=d*2;
    this.add.sprite(x,y,'p07-pernas','p07-pernas/parado/d'+pad(d)+'/f00');
    this.add.sprite(x,y,key,'p07-tronco/idle/d'+pad(dir)+'/f00');
   }
  });
  ['w001','w002','w003'].forEach((w,i)=>this.add.sprite(30+i*55,358,'loot','loot/arma/'+w+'/idle/f01'));
  ['fechada/f00','abrindo/f03','vazia/f00'].forEach((s,i)=>this.add.sprite(235+i*55,358,'loot','loot/caixa/'+s));
  ['idle/f00','expirando/f00','expirando/f01'].forEach((s,i)=>this.add.sprite(440+i*55,358,'loot','loot/coracao/'+s));
  [0,3,6,9,12,15].forEach((step,i)=>{
   this.add.sprite(40+i*76,402,'interacao','interacao/tecla-e/normal');
   this.add.sprite(40+i*76,402,'interacao','interacao/progresso/f'+pad(step));
  });
  this.add.sprite(550,402,'objetos','objetos/w002');this.add.sprite(550,402,'interacao','interacao/moldura-comum');
  this.add.text(12,445,'9 atlas / 865 quadros / 174 animacoes / Etapa 1 preservada',{fontSize:'10px',color:'#bdcad0'});
  window.__artResult={phaser:Phaser.VERSION,renderer:'CANVAS',atlases:9,frames,animations};
 }catch(e){window.__artError=e.stack}}
}
new Phaser.Game({type:Phaser.CANVAS,width:640,height:480,parent:'game',pixelArt:true,antialias:false,roundPixels:true,backgroundColor:'#0b101b',audio:{noAudio:true},banner:false,scene:Check});
</script></html>`;

const errors=[];
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(HTML);return;}
    if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
    const allowed=url.pathname.startsWith('/assets/etapa1/') || url.pathname.startsWith('/assets/etapa2/') || url.pathname==='/node_modules/phaser/dist/phaser.js';
    const target=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname));assert(allowed && target.startsWith(ROOT));
    const ext=path.extname(target);res.setHeader('Content-Type',ext==='.png'?'image/png':ext==='.json'?'application/json':'text/javascript');
    res.end(await readFile(target));
  }catch{res.writeHead(404);res.end('Nao encontrado');}
});
let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text());});
  await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__artResult || window.__artError,undefined,{timeout:15000});
  const result=await page.evaluate(()=>({result:window.__artResult,error:window.__artError}));
  assert(!result.error,result.error);assert.deepEqual(errors,[]);assert.equal(result.result.frames,865);assert.equal(result.result.animations,174);
  await page.screenshot({path:path.join(OUT,'phaser-verificacao.png')});
  assert.deepEqual(await stage1Hashes(),previousStage1,'Verificador alterou Etapa 1');
  const files=[];
  for(const name of outputNames)files.push({file:name,bytes:(await stat(path.join(OUT,name))).size,sha256:sha(await readFile(path.join(OUT,name)))});
  const report={command:'node tools/art/verificar-etapa2.mjs',status:'passed',
    checks:{stage2Frames:checkedFrames,stage2Animations:70,measuredPoses,deterministicRegeneration:true,noClippedDrawingPixels:true,
      preservedStage1Files:Object.keys(previousStage1).length,unchangedStage1PixelsAndAnchors:160,unchangedTorsoFrameNames:true,
      validPivots:true,validAnchors:true,screenBarrelAngles:true,monotonicProgress:true,heartExpiryBlink:true,distinctCrateStates:true},
    phaser:result.result,browserErrors:errors,files,stage1Hashes:previousStage1};
  await writeFile(path.join(OUT,'verificacao.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({status:'passed',...result.result,stage2Frames:367,stage2Animations:70,measuredPoses,stage1FilesUnchanged:Object.keys(previousStage1).length,browserErrors:errors},null,2));
}finally{
  if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));
}
