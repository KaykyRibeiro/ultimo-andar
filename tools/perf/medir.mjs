// Medição de desempenho do andar 1 (T22). Uso: npm run perf [-- --segundos 20 --seeds 1,42,1337 --sem-build]
// Gera o build, sobe `vite preview`, abre a página no Chromium headless do Playwright e, para cada seed fixa,
// mede tempo de quadro, entidades, projéteis e tamanhos de estado. Grava tools/perf/resultados/<data>.json
// e tools/perf/relatorio.md (último resultado). Nada aqui fixa FPS mínimo: o dispositivo-alvo não foi definido.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pastaPerf = path.join(raiz, 'tools/perf');
const PORTA = 4183;
const URL_BASE = `http://localhost:${PORTA}/?autopause=0`;

function argumento(nome, padrao) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao;
}
const SEGUNDOS = Number(argumento('segundos', '20'));
const AQUECIMENTO = 2;
const SEEDS = argumento('seeds', '1,42,1337').split(',').map(Number);
const CENARIOS = ['sala-ondas', 'carga', 'boss'];

// Comando inteiro como texto: com shell e lista de argumentos o Node 24 emite DEP0190.
function npm(comando) {
  const r = spawnSync(`npm ${comando}`, { cwd: raiz, stdio: 'inherit', shell: true });
  if (r.status !== 0) throw new Error(`npm ${comando} saiu com ${r.status}`);
}

async function esperarServidor(url, ms) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`servidor não respondeu em ${url}`);
}

function percentil(ordenado, p) {
  if (ordenado.length === 0) return null;
  return ordenado[Math.min(ordenado.length - 1, Math.ceil((p / 100) * ordenado.length) - 1)];
}

function resumo(valores) {
  const o = [...valores].sort((a, b) => a - b);
  const media = o.reduce((s, v) => s + v, 0) / (o.length || 1);
  return { n: o.length, media, p50: percentil(o, 50), p95: percentil(o, 95), p99: percentil(o, 99), max: o.at(-1) ?? null };
}

// Prepara o cenário dentro da página: ciclo (stage 3), seed fixa, jogadora invulnerável atirando em círculo.
async function prepararCenario(page, seed, cenario) {
  return page.evaluate(
    ({ seed, cenario }) => {
      const qa = window.__ULTIMO_ANDAR__;
      const c = qa.commands;
      c.newRun(seed);
      if (cenario === 'boss') {
        c.goToState('BOSS');
      } else {
        c.goToState('EXPLORACAO');
        const mapa = c.listMap();
        const sala = mapa?.rooms.find((r) => r.waves.length > 0 && r.objective !== 'optional') ?? mapa?.rooms.find((r) => r.waves.length > 0);
        if (sala) c.goToRoom(sala.roomId);
        if (cenario === 'carga') {
          // Fixture de teto: além das ondas, E001/E002 de QA em anel a 120 da jogadora até o spawn recusar
          // (limites do jogo: 18 simultâneos, 20 por tipo). Mede o pior caso de entidades, não o jogo normal.
          const p = qa.getState().player;
          for (let i = 0; i < 40; i++) {
            const a = (i / 40) * Math.PI * 2;
            c.spawnEnemy(p.x + Math.cos(a) * 120, p.y + Math.sin(a) * 120, { kind: i % 2 ? 'E002' : 'E001' });
          }
        }
      }
      c.setPlayerInvulnerable(true);
      const s = qa.getState();
      return { flowState: s.run?.flowState ?? null, sala: s.run?.activeRoomId ?? null, mapa: s.run?.map ?? null };
    },
    { seed, cenario },
  );
}

// Coleta no navegador: intervalos de rAF e, a 4 Hz, contagens do retrato (com o custo de getState medido à parte).
async function coletar(page, segundos) {
  return page.evaluate(async (segundos) => {
    const qa = window.__ULTIMO_ANDAR__;
    const c = qa.commands;
    const quadros = [];
    const amostras = [];
    const custosGetState = [];
    let anterior = performance.now();
    let ativo = true;
    const laco = (t) => {
      if (!ativo) return;
      quadros.push(t - anterior);
      anterior = t;
      requestAnimationFrame(laco);
    };
    requestAnimationFrame((t) => {
      anterior = t;
      requestAnimationFrame(laco);
    });
    let angulo = 0;
    const amostrar = () => {
      const t0 = performance.now();
      const s = qa.getState();
      custosGetState.push(performance.now() - t0);
      const p = s.player.position ?? s.player;
      angulo += 0.7;
      // Fixture de carga: mira girando e munição reposta para manter projéteis em voo.
      c.setInput({ move: { x: Math.cos(angulo / 3), y: Math.sin(angulo / 3) }, aim: { x: p.x + Math.cos(angulo) * 80, y: p.y + Math.sin(angulo) * 80 }, fire: true });
      c.setWeaponAmmo(0, 12, 48);
      amostras.push({
        tick: s.tick,
        fluxo: s.run?.flowState ?? null,
        inimigos: s.enemies.length,
        projeteis: s.projectiles.length,
        capsulas: s.capsules.length,
        coracoes: s.hearts.length,
        moedas: s.run?.coinPickups.length ?? 0,
        boss: s.run?.boss ? 1 : 0,
      });
    };
    amostrar();
    const id = setInterval(amostrar, 250);
    await new Promise((r) => setTimeout(r, segundos * 1000));
    ativo = false;
    clearInterval(id);
    c.setInput(null);
    return { quadros, amostras, custosGetState };
  }, segundos);
}

// Tamanhos: snapshot persistido (T19) se o gancho expuser serialização; retrato de QA e localStorage como referência.
async function medirTamanhos(page) {
  return page.evaluate(() => {
    const qa = window.__ULTIMO_ANDAR__;
    const bytes = (texto) => new TextEncoder().encode(texto).length;
    const candidatos = [];
    for (const [dono, obj] of [['hook', qa], ['commands', qa.commands]]) {
      for (const k of Object.keys(obj)) {
        if (typeof obj[k] === 'function' && /serial/i.test(k)) candidatos.push([dono, k]);
      }
    }
    const snapshot = [];
    for (const [dono, k] of candidatos) {
      try {
        const r = (dono === 'hook' ? qa : qa.commands)[k]();
        const texto = typeof r === 'string' ? r : JSON.stringify(r);
        snapshot.push({ funcao: `${dono}.${k}`, bytesUtf8: bytes(texto) });
      } catch (e) {
        snapshot.push({ funcao: `${dono}.${k}`, erro: String(e) });
      }
    }
    const armazenamento = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ultimoAndar.')) armazenamento[k] = bytes(localStorage.getItem(k) ?? '');
    }
    return {
      snapshotPersistido: snapshot,
      retratoQaBytesUtf8: bytes(JSON.stringify(qa.getState())),
      hudBytesUtf8: bytes(JSON.stringify(qa.getHudState())),
      localStorageBytesUtf8: armazenamento,
    };
  });
}

async function rendererWebgl(page) {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return 'sem WebGL';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
}

function metricasCdp(lista) {
  return Object.fromEntries(lista.metrics.map((m) => [m.name, m.value]));
}

const fmt = (v, d = 2) => (v === null || v === undefined ? 'indisponível' : Number(v).toFixed(d));

function gerarRelatorio(r) {
  const linhas = [];
  linhas.push('# Relatório de desempenho — gerado por `npm run perf`', '');
  linhas.push(`Data (UTC): ${r.data}. Duração por cenário: ${r.config.segundos} s (+${r.config.aquecimento} s de aquecimento descartados). Seeds: ${r.config.seeds.join(', ')}.`, '');
  linhas.push('## Máquina', '');
  for (const [k, v] of Object.entries(r.maquina)) linhas.push(`- ${k}: ${v}`);
  linhas.push('', '## Tempo de quadro (intervalo entre `requestAnimationFrame`, ms)', '');
  linhas.push('| Seed | Cenário | Sala | Quadros | Média | p50 | p95 | p99 | Máx | Quadros > 33,3 ms | Main thread por quadro (ms) | Script por quadro (ms) |');
  linhas.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const c of r.cenarios) {
    const q = c.quadro;
    const script = q.n ? (c.cdp.scriptDurationS * 1000) / q.n : null;
    linhas.push(`| ${c.seed} | ${c.cenario} | ${c.sala ?? '—'} | ${q.n} | ${fmt(q.media)} | ${fmt(q.p50)} | ${fmt(q.p95)} | ${fmt(q.p99)} | ${fmt(q.max)} | ${c.quadrosLentos} | ${fmt(c.mainThreadMsPorQuadro)} | ${fmt(script)} |`);
  }
  linhas.push('', '## Entidades e projéteis (amostras a 4 Hz)', '');
  linhas.push('| Seed | Cenário | Fluxo | Inimigos média / máx | Projéteis média / máx | Cápsulas máx | Moedas máx | Boss | getState() média / p95 (ms) |');
  linhas.push('|---|---|---|---|---|---|---|---|---|');
  for (const c of r.cenarios) {
    const e = c.entidades;
    linhas.push(`| ${c.seed} | ${c.cenario} | ${c.fluxo} | ${fmt(e.inimigos.media, 1)} / ${e.inimigos.max} | ${fmt(e.projeteis.media, 1)} / ${e.projeteis.max} | ${e.capsulas.max} | ${e.moedas.max} | ${e.boss.max ? 'sim' : 'não'} | ${fmt(c.getState.media)} / ${fmt(c.getState.p95)} |`);
  }
  linhas.push('', '## Tamanhos (UTF-8, bytes)', '');
  linhas.push('| Seed | Cenário | Snapshot persistido (T19) | Retrato de QA `getState()` | HUD `getHudState()` | localStorage `ultimoAndar.*` |');
  linhas.push('|---|---|---|---|---|---|');
  for (const c of r.cenarios) {
    const t = c.tamanhos;
    const snap = t.snapshotPersistido.length ? t.snapshotPersistido.map((s) => `${s.funcao}: ${s.bytesUtf8 ?? s.erro}`).join('; ') : 'indisponível (sem serialização exposta)';
    const ls = Object.keys(t.localStorageBytesUtf8).length ? Object.entries(t.localStorageBytesUtf8).map(([k, v]) => `${k}: ${v}`).join('; ') : 'vazio';
    linhas.push(`| ${c.seed} | ${c.cenario} | ${snap} | ${t.retratoQaBytesUtf8} | ${t.hudBytesUtf8} | ${ls} |`);
  }
  linhas.push('', 'O retrato de QA é o estado completo de depuração, não o snapshot persistido; serve só como referência de ordem de grandeza. Orçamento proposto em `CONC/sistemas/10_persistencia_local.md`: snapshot 2 MiB, perfil 200 KiB.');
  if (r.errosPagina.length) linhas.push('', `Erros de página: ${r.errosPagina.length} (ver JSON).`);
  return linhas.join('\n') + '\n';
}

async function main() {
  if (!process.argv.includes('--sem-build')) npm('run build');
  const servidor = spawn(`npx vite preview --port ${PORTA} --strictPort`, { cwd: raiz, shell: true, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    await esperarServidor(`http://localhost:${PORTA}/`, 30_000);
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errosPagina = [];
    page.on('pageerror', (e) => errosPagina.push(e.message));
    await page.goto(URL_BASE);
    await page.waitForFunction(() => !!window.__ULTIMO_ANDAR__, null, { timeout: 30_000 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');

    const cpus = os.cpus();
    const maquina = {
      CPU: `${cpus[0]?.model ?? 'indisponível'} (${cpus.length} threads lógicas)`,
      'Memória total': `${(os.totalmem() / 2 ** 30).toFixed(1)} GiB`,
      'Sistema': `${os.type()} ${os.release()} (${os.arch()})`,
      Node: process.version,
      Navegador: `Chromium ${browser.version()} headless (Playwright)`,
      'Renderizador WebGL': await rendererWebgl(page),
      Viewport: '1280×720',
      'Contrato do jogo': String(await page.evaluate(() => window.__ULTIMO_ANDAR__.contractVersion)),
    };

    const cenarios = [];
    for (const seed of SEEDS) {
      for (const cenario of CENARIOS) {
        process.stdout.write(`seed ${seed} / ${cenario}… `);
        const prep = await prepararCenario(page, seed, cenario);
        await coletar(page, AQUECIMENTO);
        const antes = metricasCdp(await cdp.send('Performance.getMetrics'));
        const bruto = await coletar(page, SEGUNDOS);
        const depois = metricasCdp(await cdp.send('Performance.getMetrics'));
        const tamanhos = await medirTamanhos(page);
        const quadro = resumo(bruto.quadros);
        const campo = (k) => resumo(bruto.amostras.map((a) => a[k]));
        const fluxos = [...new Set(bruto.amostras.map((a) => a.fluxo))].join(' → ');
        const taskSeg = (depois.TaskDuration ?? 0) - (antes.TaskDuration ?? 0);
        cenarios.push({
          seed,
          cenario,
          sala: prep.sala,
          mapa: prep.mapa,
          fluxo: fluxos,
          quadro,
          quadrosLentos: bruto.quadros.filter((q) => q > 1000 / 30).length,
          mainThreadMsPorQuadro: quadro.n ? (taskSeg * 1000) / quadro.n : null,
          cdp: { taskDurationS: taskSeg, scriptDurationS: (depois.ScriptDuration ?? 0) - (antes.ScriptDuration ?? 0), jsHeapUsedBytes: depois.JSHeapUsedSize ?? null },
          entidades: { inimigos: campo('inimigos'), projeteis: campo('projeteis'), capsulas: campo('capsulas'), coracoes: campo('coracoes'), moedas: campo('moedas'), boss: campo('boss') },
          getState: resumo(bruto.custosGetState),
          tamanhos,
        });
        console.log(`média ${fmt(quadro.media)} ms, p95 ${fmt(quadro.p95)}, p99 ${fmt(quadro.p99)}`);
      }
    }

    const resultado = { data: new Date().toISOString(), config: { segundos: SEGUNDOS, aquecimento: AQUECIMENTO, seeds: SEEDS, cenarios: CENARIOS, url: URL_BASE }, maquina, cenarios, errosPagina };
    const pastaRes = path.join(pastaPerf, 'resultados');
    mkdirSync(pastaRes, { recursive: true });
    const nome = resultado.data.replace(/[:.]/g, '-');
    writeFileSync(path.join(pastaRes, `${nome}.json`), JSON.stringify(resultado, null, 2));
    writeFileSync(path.join(pastaPerf, 'relatorio.md'), gerarRelatorio(resultado));
    console.log(`\nRelatório: tools/perf/relatorio.md  Dados: tools/perf/resultados/${nome}.json`);
    if (errosPagina.length) {
      console.error(`Erros de página: ${errosPagina.join(' | ')}`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
    else servidor.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
