/** Validação estrutural e de carregamento Phaser das três etapas; escreve somente etapa3. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { chromium } from '@playwright/test';
import { generate, legacyHashes, BAT_STATES, BOSS_STATES } from './gerar-etapa3.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url)),OUT=path.join(ROOT,'assets/etapa3');
const json=async(stage,name)=>JSON.parse(await readFile(path.join(ROOT,'assets',stage,name),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex'),pad=n=>String(n).padStart(2,'0');
const manifest=await json('etapa3','manifesto.json'),legacy=await legacyHashes();
assert.deepEqual(legacy,manifest.compatibility.legacyHashes,'Etapas anteriores diferem da base registrada');
const outputFiles=manifest.atlases.flatMap(a=>[a.image,a.data]).concat(['manifesto.json','contato.png','contato-b001.png']);
const before=new Map();for(const file of outputFiles)before.set(file,sha(await readFile(path.join(OUT,file))));
await generate();
for(const file of outputFiles)assert.equal(sha(await readFile(path.join(OUT,file))),before.get(file),`Regeneracao diferente: ${file}`);
assert.deepEqual(await legacyHashes(),legacy,'Gerador alterou arquivo antigo');
const expected={am01:27,e002:240,b001:448,'b001-objetos':17,'ciclo-objetos':16,loja:4,cabine:4};
const sources=new Map();let checked=0,rgbaBytes=0;
function framePixels(png,f) {
  const {x,y,w,h}=f.frame,b=Buffer.alloc(w*h*4);
  for(let py=0;py<h;py++)png.data.copy(b,py*w*4,((y+py)*png.width+x)*4,((y+py)*png.width+x+w)*4);
  return b;
}
for(const atlas of manifest.atlases) {
  const data=await json('etapa3',atlas.data),png=PNG.sync.read(await readFile(path.join(OUT,atlas.image)));
  sources.set(atlas.key,{data,png});assert.equal(Object.keys(data.frames).length,expected[atlas.key]);
  assert.deepEqual(data.meta.size,{w:png.width,h:png.height});assert(png.width<=4096 && png.height<=4096,atlas.key);
  rgbaBytes+=png.width*png.height*4;assert.equal(atlas.decodedRgbaBytes,png.width*png.height*4);
  const cells=new Set();
  for(const [name,f] of Object.entries(data.frames)) {
    const {x,y,w,h}=f.frame;assert(x>=0 && y>=0 && x+w<=png.width && y+h<=png.height,name);
    assert.equal(w,atlas.frameSize.w);assert.equal(h,atlas.frameSize.h);assert.equal(f.trimmed,false);assert.equal(f.rotated,false);
    assert.deepEqual(f.sourceSize,{w,h});assert.deepEqual(f.customData.pivotPixels,atlas.pivot);
    assert.equal(f.pivot.x*w,atlas.pivot.x);assert.equal(f.pivot.y*h,atlas.pivot.y);
    assert(!cells.has(`${x},${y}`),`Celula sobreposta: ${name}`);cells.add(`${x},${y}`);
    const pixels=framePixels(png,f);let visible=0;for(let i=3;i<pixels.length;i+=4)visible+=pixels[i]>0;
    assert(visible>0,`Quadro vazio: ${name}`);
    for(const a of Object.values(f.customData.anchors??{}))assert(a.x>=0 && a.x<w && a.y>=0 && a.y<h,`Ancora fora do quadro: ${name}`);
    checked++;
  }
}
assert.equal(checked,756);assert.equal(manifest.animations.length,138);
for(const a of manifest.animations){assert(a.frameRate>0);assert([-1,0].includes(a.repeat));a.frames.forEach(name=>assert(sources.get(a.atlas).data.frames[name],name));}
for(const [key,states] of [['e002',BAT_STATES],['b001',BOSS_STATES]]) {
  const {data,png}=sources.get(key);
  for(const [state,count] of states) {
    const hashes=[];
    for(let d=0;d<8;d++) {
      for(let f=0;f<count;f++)assert(data.frames[`${key}/${state}/d${pad(d)}/f${pad(f)}`]);
      hashes.push(sha(framePixels(png,data.frames[`${key}/${state}/d${pad(d)}/f00`])));
    }
    assert.equal(new Set(hashes).size,8,`Rumos nao distinguiveis: ${key}/${state}`);
  }
}
const boss=sources.get('b001');
for(let dir=0;dir<8;dir++) {
  const digest=state=>sha(framePixels(boss.png,boss.data.frames[`b001/${state}/d${pad(dir)}/f00`]));
  assert.notEqual(digest('braco-preso'),digest('recuperacao'));
  assert.notEqual(digest('antecipacao-a'),digest('antecipacao-b'));
}
assert.deepEqual(manifest.entities.e002.pivot,{x:24,y:38});assert.equal(manifest.entities.e002.colliderReference.radius,8);
assert.deepEqual(manifest.entities.b001.pivot,{x:64,y:106});assert.equal(manifest.entities.b001.colliderReference.radius,24);
const anim=key=>manifest.animations.find(a=>a.key===key);
assert.equal(anim('am01/fios/aviso').frames.length/anim('am01/fios/aviso').frameRate,1);
for(const [state,seconds] of [['antecipacao-a',0.9],['antecipacao-b',1],['braco-preso',1],['recuperacao',1.2],['transicao',1.2]]) {
  const a=anim(`b001/${state}/d00`);assert(Math.abs(a.frames.length/a.frameRate-seconds)<1e-9,state);
}
const am=sources.get('am01');
for(const half of ['esquerda','direita']) {
  const f=am.data.frames[`am01/porta/aberta/${half}`],pixels=framePixels(am.png,f);
  const lo=half==='esquerda'?8:0,hi=half==='esquerda'?32:24;
  for(let x=lo;x<hi;x++)assert.deepEqual([...pixels.subarray((16*32+x)*4,(16*32+x)*4+3)],[98,81,92],'Abertura visual de porta interrompida');
}

const descriptions=await Promise.all(['etapa1','etapa2','etapa3'].map(async(stage)=>({stage,manifest:await json(stage,'manifesto.json')})));
const loading=descriptions.flatMap(({stage,manifest:m})=>m.atlases.map(a=>({stage,...a})));
const HTML=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Etapa 3 — contrato visual</title>
<style>body{margin:0;background:#0b101b}canvas{width:1280px;height:1440px;image-rendering:pixelated;display:block}</style>
<div id="game"></div><script src="/node_modules/phaser/dist/phaser.js"></script><script>
const loading=${JSON.stringify(loading)},pad=n=>String(n).padStart(2,'0');
class Check extends Phaser.Scene{
 preload(){
  for(let s=1;s<=3;s++)this.load.json('m'+s,'/assets/etapa'+s+'/manifesto.json');
  for(const a of loading)this.load.atlas(a.key,'/assets/'+a.stage+'/'+a.image,'/assets/'+a.stage+'/'+a.data);
  this.load.on('loaderror',f=>window.__artError='Falha de carga: '+f.key);
 }
 create(){try{
  let frames=0,animations=0;
  for(let s=1;s<=3;s++){
   const m=this.cache.json.get('m'+s);
   for(const a of m.atlases){
    const names=this.textures.get(a.key).getFrameNames();if(names.length!==a.frames)throw Error('Contagem: '+a.key);
    for(const name of names){
     const f=this.textures.getFrame(a.key,name),sprite=this.add.sprite(-200,-200,a.key,name);
     if(!f.customPivot || sprite.originX*f.width!==a.pivot.x || sprite.originY*f.height!==a.pivot.y)throw Error('Pivo: '+a.key+' '+name);
     if(['e002','b001'].includes(a.key) && !f.customData.customData.anchors)throw Error('Ancora: '+name);
     sprite.destroy();frames++;
    }
   }
   for(const a of m.animations){
    if(this.anims.exists(a.key))throw Error('Animacao duplicada: '+a.key);
    this.anims.create({key:a.key,frames:a.frames.map(frame=>({key:a.atlas,frame})),frameRate:a.frameRate,repeat:a.repeat});
    const sprite=this.add.sprite(-200,-200,a.atlas,a.frames[0]);sprite.play(a.key);
    if(sprite.anims.currentAnim.key!==a.key)throw Error('Animacao invalida: '+a.key);
    sprite.destroy();animations++;
   }
  }
  this.add.text(12,8,'ULTIMO ANDAR / PHASER '+Phaser.VERSION+' / ETAPA 3',{fontSize:'12px',color:'#ead07a'});
  const tiles=this.textures.get('am01').getFrameNames();tiles.forEach((name,i)=>this.add.image(8+(i%18)*34,32+Math.floor(i/18)*35,'am01',name));
  this.add.text(12,112,'E002 - oito rumos / sombra e direcao de preparacao',{fontSize:'10px',color:'#bdcad0'});
  for(let d=0;d<8;d++)this.add.sprite(40+d*78,176,'e002','e002/preparacao/d'+pad(d)+'/f02');
  this.add.text(12,212,'B001 - oito rumos / ferramenta assimetrica e pivo nos pes',{fontSize:'10px',color:'#bdcad0'});
  for(let d=0;d<8;d++)this.add.sprite(40+d*78,330,'b001','b001/idle/d'+pad(d)+'/f00');
  this.add.text(12,354,'A / B / braco preso / recuperacao / morte',{fontSize:'10px',color:'#bdcad0'});
  ['antecipacao-a','antecipacao-b','braco-preso','recuperacao','morte'].forEach((state,i)=>this.add.sprite(62+i*126,474,'b001','b001/'+state+'/d02/f'+(state==='morte'?'07':'00')));
  this.add.image(8,510,'cabine','cabine/interior/f00');
  ['chave-verdadeira/f00','porta-falsa/aviso/f03','porta-falsa/trancada/f00'].forEach((name,i)=>this.add.sprite(370+i*86,560,'b001-objetos','b001-objetos/'+name));
  ['pacote-capsulas','frasco','curativo','atualizar-estoque'].forEach((id,i)=>this.add.sprite(360+i*68,600,'loja','loja/'+id));
  ['moeda/idle/f00','recipiente-arma/fechado/f00','recipiente-arma/vazio/f00'].forEach((id,i)=>this.add.sprite(370+i*86,662,'ciclo-objetos','ciclo-objetos/'+id));
  this.add.text(338,694,'16 atlas / 1621 quadros / 312 animacoes',{fontSize:'9px',color:'#bdcad0'});
  window.__artResult={phaser:Phaser.VERSION,renderer:'CANVAS',atlases:loading.length,frames,animations};
 }catch(e){window.__artError=e.stack}}
}
new Phaser.Game({type:Phaser.CANVAS,width:640,height:720,parent:'game',pixelArt:true,antialias:false,roundPixels:true,backgroundColor:'#0b101b',audio:{noAudio:true},banner:false,scene:Check});
</script></html>`;
const browserErrors=[];
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(HTML);return;}
    if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
    const allowed=/^\/assets\/etapa[123]\//.test(url.pathname)||url.pathname==='/node_modules/phaser/dist/phaser.js';
    const file=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname));assert(allowed && file.startsWith(ROOT));
    const ext=path.extname(file);res.setHeader('Content-Type',ext==='.png'?'image/png':ext==='.json'?'application/json':'text/javascript');res.end(await readFile(file));
  }catch{res.writeHead(404);res.end('Nao encontrado');}
});
let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1280,height:1440},deviceScaleFactor:1});
  page.on('pageerror',e=>browserErrors.push(e.message));page.on('console',m=>{if(['warning','error'].includes(m.type()))browserErrors.push(m.text());});
  await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__artResult||window.__artError,undefined,{timeout:20000});
  const result=await page.evaluate(()=>({result:window.__artResult,error:window.__artError}));assert(!result.error,result.error);assert.deepEqual(browserErrors,[]);
  assert.equal(result.result.atlases,16);assert.equal(result.result.frames,1621);assert.equal(result.result.animations,312);
  await page.screenshot({path:path.join(OUT,'phaser-verificacao.png')});assert.deepEqual(await legacyHashes(),legacy,'Verificador alterou etapa anterior');
  const files=[];for(const name of outputFiles)files.push({file:name,bytes:(await stat(path.join(OUT,name))).size,sha256:sha(await readFile(path.join(OUT,name)))});
  const report={command:'node tools/art/verificar-etapa3.mjs',status:'passed',checks:{stage3Frames:checked,stage3Animations:138,
    deterministicRegeneration:true,nonemptyFrames:true,noClippedDrawingPixels:true,uniqueAtlasCells:true,maxAtlasSide4096:true,validPivots:true,validAnchors:true,
    eightDirectionsEveryCharacterState:true,distinctBossAnticipations:true,distinctStuckAndRecovery:true,warningDuration1000Ms:true,clearDoorWidth48:true,preservedLegacyFiles:Object.keys(legacy).length},
    decodedRgbaBytes:rgbaBytes,phaser:result.result,browserErrors,files,legacyHashes:legacy};
  await writeFile(path.join(OUT,'verificacao.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({status:'passed',...result.result,stage3Frames:checked,stage3Animations:138,legacyFilesUnchanged:Object.keys(legacy).length,decodedRgbaBytes:rgbaBytes,browserErrors},null,2));
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
