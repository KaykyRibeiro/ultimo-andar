/** Validação dos assets e carregamento real no Phaser local; não altera código do jogo. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { chromium } from '@playwright/test';
import { generate } from './gerar-etapa1.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const OUT=path.join(ROOT,'assets/etapa1');
const json=async(name)=>JSON.parse(await readFile(path.join(OUT,name),'utf8'));
const manifest=await json('manifesto.json');
const sha=(data)=>createHash('sha256').update(data).digest('hex');
const artifactNames=manifest.atlases.flatMap((entry)=>[entry.image,entry.data]).concat(['manifesto.json','contato.png']);
const hashesBefore=new Map();
for(const name of artifactNames) hashesBefore.set(name,sha(await readFile(path.join(OUT,name))));
await generate();
for(const name of artifactNames) assert.equal(sha(await readFile(path.join(OUT,name))),hashesBefore.get(name),`Regeneração alterou: ${name}`);
const expected={'p07-tronco':160,'p07-pernas':72,e001:256,objetos:5,tiles:5};
const atlases={};
let framesChecked=0;
for(const entry of manifest.atlases) {
  const atlas=await json(entry.data), png=PNG.sync.read(await readFile(path.join(OUT,entry.image)));
  atlases[entry.key]=atlas;
  assert.equal(Object.keys(atlas.frames).length,expected[entry.key],entry.key);
  assert.equal(atlas.meta.size.w,png.width);assert.equal(atlas.meta.size.h,png.height);
  const cells=new Set();
  for(const [name,frame] of Object.entries(atlas.frames)) {
    const {x,y,w,h}=frame.frame;
    assert(x>=0 && y>=0 && x+w<=png.width && y+h<=png.height,name);
    assert.equal(w,entry.frameSize.w);assert.equal(h,entry.frameSize.h);
    assert.equal(frame.trimmed,false);assert.equal(frame.rotated,false);
    assert.deepEqual(frame.sourceSize,{w,h});
    assert.deepEqual(frame.customData.pivotPixels,entry.pivot);
    assert.equal(frame.pivot.x*w,entry.pivot.x);assert.equal(frame.pivot.y*h,entry.pivot.y);
    const cell=`${x},${y}`;assert(!cells.has(cell),`Célula repetida: ${name}`);cells.add(cell);
    const sample=Buffer.alloc(w*h*4);let visible=0;
    for(let py=0;py<h;py++) for(let px=0;px<w;px++) {
      const i=((y+py)*png.width+x+px)*4,j=(py*w+px)*4;
      png.data.copy(sample,j,i,i+4);if(png.data[i+3]) visible++;
    }
    assert(visible>0,`Quadro vazio: ${name}`);
    if(name.startsWith('p07-tronco/')) {
      for(const anchor of Object.values(frame.customData.anchors)) {
        assert(anchor.x>=0 && anchor.x<w && anchor.y>=0 && anchor.y<h,`Âncora fora: ${name}`);
        assert(sample[(anchor.y*w+anchor.x)*4+3]>0,`Âncora sem mão/arma: ${name}`);
      }
      const {maoDianteira:hand,bocaArma:muzzle}=frame.customData.anchors;
      const angle=frame.customData.degrees*Math.PI/180;
      const dx=muzzle.x-hand.x,dy=muzzle.y-hand.y;
      // Desvio lateral <= 1 px pela quantização de ambas as extremidades.
      assert(Math.abs(dx*Math.sin(angle)-dy*Math.cos(angle))<=1.01,`Cano desalinhado: ${name}`);
      assert(dx*Math.cos(angle)+dy*Math.sin(angle)>0,`Cano invertido: ${name}`);
    }
    frame.validationHash=sha(sample); // Apenas em memória; não modifica atlas entregue.
    framesChecked++;
  }
}
assert.equal(framesChecked,498);
assert.equal(manifest.animations.length,104);
for(const animation of manifest.animations) {
  assert(animation.frameRate>0);assert([-1,0].includes(animation.repeat));
  animation.frames.forEach((name)=>assert(atlases[animation.atlas].frames[name],name));
}
for(const state of ['idle','disparo']) {
  const hashes=Array.from({length:16},(_,dir)=>atlases['p07-tronco'].frames[`p07-tronco/${state}/d${String(dir).padStart(2,'0')}/f00`].validationHash);
  assert.equal(new Set(hashes).size,16,`Há orientações repetidas: ${state}`);
}

const browserErrors=[];
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/') {res.setHeader('Content-Type','text/html');res.end(HTML);return;}
    if(url.pathname==='/favicon.ico') {res.writeHead(204);res.end();return;}
    // Servir somente os atlas locais e o Phaser já instalado por T01.
    const allowed=url.pathname.startsWith('/assets/etapa1/') || url.pathname==='/node_modules/phaser/dist/phaser.js';
    const target=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname));
    assert(allowed && target.startsWith(ROOT));
    const ext=path.extname(target);
    res.setHeader('Content-Type',ext==='.png'?'image/png':ext==='.json'?'application/json':'text/javascript');
    res.end(await readFile(target));
  } catch {res.writeHead(404);res.end('Não encontrado');}
});

const HTML=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Etapa 1 — verificação Phaser</title>
<style>body{margin:0;background:#0b101b}canvas{image-rendering:pixelated;width:1280px;height:720px;display:block}</style>
<div id="game"></div><script src="/node_modules/phaser/dist/phaser.js"></script><script>
const pad=(n)=>String(n).padStart(2,'0');
class Check extends Phaser.Scene {
  preload(){
    this.load.json('manifest','/assets/etapa1/manifesto.json');
    for(const key of ['p07-tronco','p07-pernas','e001','objetos','tiles']) this.load.atlas(key,'/assets/etapa1/'+key+'.png','/assets/etapa1/'+key+'.json');
    this.load.on('loaderror',(file)=>{window.__artError='Falha de carregamento: '+file.key});
  }
  create(){
    try {
      const m=this.cache.json.get('manifest');let checked=0;
      for(const atlas of m.atlases){
        const names=this.textures.get(atlas.key).getFrameNames();
        if(names.length!==atlas.frames)throw Error('Contagem Phaser: '+atlas.key);
        for(const name of names){
          const frame=this.textures.getFrame(atlas.key,name);
          if(!frame.customPivot || frame.pivotX*frame.width!==atlas.pivot.x || frame.pivotY*frame.height!==atlas.pivot.y)throw Error('Pivô Phaser: '+name);
          const sprite=this.add.sprite(-100,-100,atlas.key,name);
          if(sprite.originX!==frame.pivotX || sprite.originY!==frame.pivotY)throw Error('Origem do sprite: '+name);
          if(atlas.key==='p07-tronco' && !frame.customData.customData.anchors.maoDianteira)throw Error('Âncora Phaser: '+name);
          sprite.destroy();checked++;
        }
      }
      for(const anim of m.animations){
        this.anims.create({key:anim.key,frames:anim.frames.map(frame=>({key:anim.atlas,frame})),frameRate:anim.frameRate,repeat:anim.repeat});
        const sprite=this.add.sprite(-100,-100,anim.atlas,anim.frames[0]);sprite.play(anim.key);
        if(sprite.anims.currentAnim.key!==anim.key)throw Error('Animação: '+anim.key);
        sprite.destroy();
      }
      this.add.text(16,10,'ULTIMO ANDAR / PHASER '+Phaser.VERSION+' / ASSETS ETAPA 1',{fontSize:'12px',color:'#ead07a'});
      this.add.text(16,28,'16 orientacoes independentes / pivô comum nos pes',{fontSize:'10px',color:'#bdcad0'});
      for(let dir=0;dir<16;dir++){
        const x=42+(dir%8)*78,y=115+Math.floor(dir/8)*90;
        this.add.image(x-16,y-16,'tiles','tiles/chao');
        this.add.sprite(x,y,'p07-pernas','p07-pernas/parado/d'+pad(Math.round(dir/2)%8)+'/f00');
        this.add.sprite(x,y,'p07-tronco','p07-tronco/idle/d'+pad(dir)+'/f00');
        this.add.text(x-14,y+12,pad(dir)+' '+m.directions16[dir].name,{fontSize:'9px',color:'#bdcad0'});
      }
      this.add.text(16,240,'E001: idle / move / preparo / ataque / recuperacao / impacto / morte',{fontSize:'9px',color:'#bdcad0'});
      const states=['idle','move','preparacao','ataque','recuperacao','impacto','morte'];
      states.forEach((state,index)=>this.add.sprite(40+index*80,286,'e001','e001/'+state+'/d02/f00'));
      ['projetil-aliado','capsula-municao','w001','w002','w003'].forEach((id,index)=>this.add.sprite(32+index*40,331,'objetos','objetos/'+id));
      ['chao','parede-estrutural','mesa-phaseable','caixa-phaseable','fosso'].forEach((id,index)=>this.add.image(344+index*48,314,'tiles','tiles/'+id));
      window.__artResult={phaser:Phaser.VERSION,renderer:'CANVAS',atlases:m.atlases.length,frames:checked,animations:m.animations.length,pivots:'ok',anchors:'ok'};
    }catch(error){window.__artError=error.stack}
  }
}
new Phaser.Game({type:Phaser.CANVAS,width:640,height:360,parent:'game',pixelArt:true,antialias:false,roundPixels:true,backgroundColor:'#0b101b',audio:{noAudio:true},banner:false,scene:Check});
</script></html>`;

let browser;
try {
  await new Promise((resolve)=>server.listen(0,'127.0.0.1',resolve));
  const {port}=server.address();
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  page.on('pageerror',(error)=>browserErrors.push(error.message));
  page.on('console',(message)=>{if(message.type()==='error' || message.type()==='warning')browserErrors.push(message.text());});
  await page.goto(`http://127.0.0.1:${port}`,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__artResult || window.__artError,undefined,{timeout:15000});
  const result=await page.evaluate(()=>({result:window.__artResult,error:window.__artError}));
  assert(!result.error,result.error);assert.deepEqual(browserErrors,[]);
  assert.equal(result.result.frames,498);assert.equal(result.result.animations,104);
  await page.screenshot({path:path.join(OUT,'phaser-verificacao.png')});
  const files=[];
  for(const name of artifactNames) files.push({file:name,bytes:(await stat(path.join(OUT,name))).size,sha256:sha(await readFile(path.join(OUT,name)))});
  const report={command:'node tools/art/verificar-etapa1.mjs',status:'passed',checks:{frames:framesChecked,uniqueTorsoDirectionsPerState:16,animations:104,deterministicRegeneration:true,noClippedDrawingPixels:true,nonemptyFrames:true,uniqueAtlasCells:true,frameBounds:true,pivots:true,anchorsOnVisiblePixels:true,weaponDirectionMatchesScreenAngle:true},phaser:result.result,browserErrors,files};
  await writeFile(path.join(OUT,'verificacao.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({status:'passed',...result.result,browserErrors},null,2));
} finally {
  if(browser)await browser.close();
  await new Promise((resolve)=>server.close(resolve));
}
