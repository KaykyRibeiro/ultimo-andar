// Desenho da Etapa 3 (salas de AM01, portas, fios, B001, chave/portas falsas, moedas, recipiente, terminal e cabine).
// Só lê GameSnapshot.run; nenhuma regra de jogo aqui. Áreas de dano vêm da geometria autoritativa da simulação.
import Phaser from 'phaser';
import am01Png from '../../../assets/etapa3/am01.png?url';
import am01Json from '../../../assets/etapa3/am01.json?url';
import e002Png from '../../../assets/etapa3/e002.png?url';
import e002Json from '../../../assets/etapa3/e002.json?url';
import b001Png from '../../../assets/etapa3/b001.png?url';
import b001Json from '../../../assets/etapa3/b001.json?url';
import b001ObjPng from '../../../assets/etapa3/b001-objetos.png?url';
import b001ObjJson from '../../../assets/etapa3/b001-objetos.json?url';
import cicloPng from '../../../assets/etapa3/ciclo-objetos.png?url';
import cicloJson from '../../../assets/etapa3/ciclo-objetos.json?url';
import cabinePng from '../../../assets/etapa3/cabine.png?url';
import cabineJson from '../../../assets/etapa3/cabine.json?url';
import manifesto3Json from '../../../assets/etapa3/manifesto.json?url';
import { PICKUP_EXPIRY_WARNING_SECONDS, type BossStateName, type GameSnapshot, type HudSettings, type RunView } from '../../shared/contract';
import type { Arena } from '../core/arena';

const COLORS = { danger: 0xf59b52, dangerLight: 0xffd28a, outline: 0x141c2b, ally: 0x69e1e8, transition: 0xcd7943 };
/** Pivôs do guia T16 (design/arte/guia-etapa3.md). */
const B001_ORIGIN = { x: 0.5, y: 106 / 128 };
const OBJ64_ORIGIN = { x: 0.5, y: 58 / 64 };
const CICLO_ORIGIN = { x: 0.5, y: 40 / 48 };

const BOSS_ANIM: Record<BossStateName, string> = {
  INTRO: 'idle',
  APPROACH: 'locomocao',
  PREPARE_A: 'antecipacao-a',
  SWING_A: 'execucao-a',
  ARM_PINNED: 'braco-preso',
  FOLLOW_THROUGH: 'execucao-a',
  PREPARE_B: 'antecipacao-b',
  THROW_B: 'execucao-b',
  RECOVERY: 'recuperacao',
  WAIT: 'idle',
  PHASE_TRANSITION: 'transicao',
  DEAD: 'morte',
};

const pad2 = (n: number) => String(n).padStart(2, '0');

interface ManifestAnimation {
  key: string;
  atlas: string;
  frameRate: number;
  repeat: number;
  frames: string[];
}

export class RunRenderer {
  private roomLayer: Phaser.GameObjects.Container | null = null;
  private drawnKey = '';
  private wireSprites: Phaser.GameObjects.Sprite[] = [];
  private coinSprites: Phaser.GameObjects.Sprite[] = [];
  private falseDoorSprites: Phaser.GameObjects.Sprite[] = [];
  private boss!: Phaser.GameObjects.Sprite;
  private key!: Phaser.GameObjects.Sprite;
  private container!: Phaser.GameObjects.Sprite;
  private fx!: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {}

  static preload(load: Phaser.Loader.LoaderPlugin): void {
    load.atlas('am01', am01Png, am01Json);
    load.atlas('e002', e002Png, e002Json);
    load.atlas('b001', b001Png, b001Json);
    load.atlas('b001-objetos', b001ObjPng, b001ObjJson);
    load.atlas('ciclo-objetos', cicloPng, cicloJson);
    load.atlas('cabine', cabinePng, cabineJson);
    load.json('manifesto-etapa3', manifesto3Json);
  }

  create(): void {
    const sc = this.scene;
    const manifest = sc.cache.json.get('manifesto-etapa3') as { animations: ManifestAnimation[] };
    for (const anim of manifest.animations) {
      if (sc.anims.exists(anim.key)) continue;
      sc.anims.create({ key: anim.key, frames: anim.frames.map((frame) => ({ key: anim.atlas, frame })), frameRate: anim.frameRate, repeat: anim.repeat });
    }
    this.boss = sc.add.sprite(0, 0, 'b001', 'b001/idle/d02/f00').setOrigin(B001_ORIGIN.x, B001_ORIGIN.y).setVisible(false);
    this.key = sc.add.sprite(0, 0, 'b001-objetos', 'b001-objetos/chave-verdadeira/f00').setOrigin(0.5, 0.5).setVisible(false);
    this.container = sc.add.sprite(0, 0, 'ciclo-objetos', 'ciclo-objetos/recipiente-arma/fechado/f00').setOrigin(CICLO_ORIGIN.x, CICLO_ORIGIN.y).setVisible(false);
    this.fx = sc.add.graphics().setDepth(9_000);
  }

  hide(): void {
    this.roomLayer?.setVisible(false);
    for (const s of [...this.wireSprites, ...this.coinSprites, ...this.falseDoorSprites]) s.setVisible(false);
    this.boss?.setVisible(false);
    this.key?.setVisible(false);
    this.container?.setVisible(false);
    this.fx?.clear();
    this.drawnKey = '';
  }

  /** Redesenha a sala quando muda a sala ou o estado das portas; coberturas temporárias são sprites. */
  private drawRoom(run: RunView, arena: Arena): void {
    const key = `${run.activeRoomId}|${run.doors.map((d) => `${d.port}${d.locked ? 1 : 0}`).join('')}|${run.flowState === 'CABINE' ? 'c' : ''}`;
    if (key === this.drawnKey && this.roomLayer?.visible) return;
    this.drawnKey = key;
    this.roomLayer?.destroy();
    const sc = this.scene;
    const layer = sc.add.container(0, 0).setDepth(-20);
    const ts = arena.tileSize;
    for (let ty = 0; ty < arena.heightTiles; ty++) {
      for (let tx = 0; tx < arena.widthTiles; tx++) {
        // Variação cosmética por posição (sem RNG de jogo).
        const v = (tx * 7 + ty * 13) % 23;
        const frame = v === 0 ? 'am01/carpete-rompido-a' : v === 11 ? 'am01/carpete-rompido-b' : 'am01/carpete';
        layer.add(sc.add.image(tx * ts, ty * ts, 'am01', frame).setOrigin(0, 0));
      }
    }
    if (run.activeRoomId === 'CABINE') layer.add(sc.add.image(160, 80, 'cabine', 'cabine/interior/f00').setOrigin(0, 0).setAlpha(0.9));
    for (const v of arena.visuals) {
      const frame = v.kind === 'wall' ? 'am01/parede' : v.kind === 'column' ? 'am01/coluna-baixa' : 'am01/mesa-phaseable';
      for (let y = v.rect.y; y < v.rect.y + v.rect.h; y += ts) {
        for (let x = v.rect.x; x < v.rect.x + v.rect.w; x += ts) layer.add(sc.add.image(x, y, 'am01', frame).setOrigin(0, 0));
      }
    }
    for (const d of run.doors) {
      const state = d.locked ? 'trancada' : 'aberta';
      const cx = d.opening.x + d.opening.w / 2;
      const cy = d.opening.y + d.opening.h / 2;
      const vertical = d.port === 'W' || d.port === 'E';
      // Par de 64×32 com 48 de abertura; nas paredes laterais o par gira 90°.
      for (const [half, dx] of [
        ['esquerda', -16],
        ['direita', 16],
      ] as const) {
        const img = sc.add.image(vertical ? cx : cx + dx, vertical ? cy + dx : cy, 'am01', `am01/porta/${state}/${half}`).setOrigin(0.5, 0.5);
        if (vertical) img.setRotation(Math.PI / 2);
        layer.add(img);
      }
    }
    this.roomLayer = layer;
  }

  render(s: GameSnapshot, arena: Arena, settings: HudSettings, now: number): void {
    const run = s.run;
    if (!run) {
      this.hide();
      return;
    }
    this.drawRoom(run, arena);
    this.roomLayer?.setVisible(true);
    const fx = this.fx;
    fx.clear();
    const sc = this.scene;
    const blink = (ms: number) => Math.floor(now / ms) % 2 === 0;

    // Fios: aviso (pontilhado + triângulo no atlas), ativo (raio), repouso (inativo).
    let wi = 0;
    for (const w of run.wires) {
      for (let y = w.rect.y; y < w.rect.y + w.rect.h; y += 32) {
        for (let x = w.rect.x; x < w.rect.x + w.rect.w; x += 32) {
          let sp = this.wireSprites[wi];
          if (!sp) {
            sp = sc.add.sprite(0, 0, 'am01', 'am01/fios/inativo/f00').setOrigin(0, 0).setDepth(-5);
            this.wireSprites.push(sp);
          }
          wi++;
          sp.setVisible(true).setPosition(x, y);
          if (w.phase === 'active') {
            if (sp.anims.currentAnim?.key !== 'am01/fios/ativo' || !sp.anims.isPlaying) sp.play('am01/fios/ativo');
          } else if (w.phase === 'warning') {
            if (settings.reduceFlashes) {
              sp.anims.stop();
              sp.setFrame('am01/fios/aviso/f03');
            } else if (sp.anims.currentAnim?.key !== 'am01/fios/aviso') sp.play('am01/fios/aviso');
          } else {
            sp.anims.stop();
            sp.setFrame('am01/fios/inativo/f00');
          }
        }
      }
      if (w.phase === 'active') fx.lineStyle(1, COLORS.danger, 1).strokeRect(w.rect.x, w.rect.y, w.rect.w, w.rect.h);
    }
    for (; wi < this.wireSprites.length; wi++) this.wireSprites[wi]?.setVisible(false);

    // Terminal (sem arte própria: primitiva com o tamanho do ponto de interação) e recipiente.
    const t = run.terminal;
    if (t && t.roomId === run.activeRoomId) {
      fx.fillStyle(COLORS.outline, 1).fillRect(t.x - 10, t.y - 14, 20, 20);
      fx.lineStyle(2, t.used ? COLORS.ally : t.active ? COLORS.dangerLight : 0x52616d, 1).strokeRect(t.x - 10, t.y - 14, 20, 20);
    }
    const c = run.container;
    if (c && c.roomId === run.activeRoomId) {
      this.container.setVisible(true).setPosition(c.x, c.y).setDepth(c.y - 1).setAlpha(c.unlocked ? 1 : 0.55);
      if (c.opened && this.container.frame.name === 'ciclo-objetos/recipiente-arma/fechado/f00') this.container.play('ciclo-objetos/recipiente-arma/abrindo');
      else if (c.opened && !this.container.anims.isPlaying) this.container.setFrame('ciclo-objetos/recipiente-arma/vazio/f00');
    } else {
      this.container.setVisible(false);
    }

    // Moedas: hexágono dourado; ampulheta nos últimos 5 s ativos.
    let ci = 0;
    for (const coin of run.coinPickups) {
      if (coin.roomId !== run.activeRoomId) continue;
      let sp = this.coinSprites[ci];
      if (!sp) {
        sp = sc.add.sprite(0, 0, 'ciclo-objetos', 'ciclo-objetos/moeda/idle/f00').setOrigin(CICLO_ORIGIN.x, CICLO_ORIGIN.y);
        this.coinSprites.push(sp);
      }
      ci++;
      const ending = coin.remainingSeconds <= PICKUP_EXPIRY_WARNING_SECONDS;
      sp.setVisible(true).setPosition(coin.x, coin.y).setDepth(coin.y - 1);
      const anim = ending ? 'ciclo-objetos/moeda/expirando' : 'ciclo-objetos/moeda/idle';
      if (ending && settings.reduceFlashes) {
        sp.anims.stop();
        sp.setFrame('ciclo-objetos/moeda/expirando/f00');
      } else if (sp.anims.currentAnim?.key !== anim) sp.play(anim);
    }
    for (; ci < this.coinSprites.length; ci++) this.coinSprites[ci]?.setVisible(false);

    this.renderBoss(s, settings, blink);
  }

  private renderBoss(s: GameSnapshot, settings: HudSettings, blink: (ms: number) => boolean): void {
    const run = s.run as RunView;
    const b = run.boss;
    const fx = this.fx;
    if (!b || run.activeRoomId !== 'A1') {
      this.boss.setVisible(false);
      this.key.setVisible(false);
      for (const f of this.falseDoorSprites) f.setVisible(false);
      return;
    }
    const anim = `b001/${BOSS_ANIM[b.state]}/d${pad2(b.facing)}`;
    this.boss.setVisible(true).setPosition(b.x, b.y).setDepth(b.y);
    if (this.boss.anims.currentAnim?.key !== anim) this.boss.play(anim);
    this.boss.setAlpha(b.state === 'INTRO' ? 0.5 + 0.5 * b.stateProgress : 1);

    const a = b.attack;
    if (a) {
      const dir = Phaser.Math.DegToRad(a.directionDeg);
      if (a.kind === 'A') {
        const half = Phaser.Math.DegToRad(a.coneDegrees / 2);
        const fill = a.stage === 'active' ? 0.55 : 0.12 + 0.3 * b.stateProgress;
        fx.fillStyle(COLORS.danger, fill).slice(a.origin.x, a.origin.y, a.radius, dir - half, dir + half, false).fillPath();
        fx.lineStyle(2, COLORS.outline, 1).slice(a.origin.x, a.origin.y, a.radius, dir - half, dir + half, false).strokePath();
        fx.lineStyle(1, COLORS.danger, 1).slice(a.origin.x, a.origin.y, a.radius, dir - half, dir + half, false).strokePath();
      } else {
        const ex = a.origin.x + Math.cos(dir) * a.radius;
        const ey = a.origin.y + Math.sin(dir) * a.radius;
        fx.lineStyle(5, COLORS.outline, 1).lineBetween(a.origin.x, a.origin.y, ex, ey);
        fx.lineStyle(2, COLORS.danger, a.stage === 'active' || settings.reduceFlashes || blink(120) ? 1 : 0.5).lineBetween(a.origin.x, a.origin.y, ex, ey);
      }
    }
    if (b.residual) {
      const r = b.residual;
      const dir = Phaser.Math.DegToRad(r.directionDeg);
      const half = Phaser.Math.DegToRad(r.coneDegrees / 2);
      fx.fillStyle(COLORS.dangerLight, 0.18).slice(r.origin.x, r.origin.y, r.radius, dir - half, dir + half, false).fillPath();
      fx.lineStyle(1, COLORS.dangerLight, 0.8).slice(r.origin.x, r.origin.y, r.radius, dir - half, dir + half, false).strokePath();
    }
    if (b.armPinPoint) fx.lineStyle(2, COLORS.ally, 1).strokeCircle(b.armPinPoint.x, b.armPinPoint.y, 6);
    if (b.state === 'PHASE_TRANSITION') fx.lineStyle(2, COLORS.transition, 1).strokeCircle(b.x, b.y - 30, 30 + 10 * b.stateProgress);

    // Portas falsas: aviso no telegráfico de B, trancadas durante a execução.
    const telegraph = b.state === 'PREPARE_B';
    b.falseDoors.forEach((r, i) => {
      let sp = this.falseDoorSprites[i];
      if (!sp) {
        sp = this.scene.add.sprite(0, 0, 'b001-objetos', 'b001-objetos/porta-falsa/aviso/f00').setOrigin(OBJ64_ORIGIN.x, OBJ64_ORIGIN.y);
        this.falseDoorSprites.push(sp);
      }
      const animKey = telegraph ? 'b001-objetos/porta-falsa/aviso' : 'b001-objetos/porta-falsa/trancada';
      sp.setVisible(true).setPosition(r.x + r.w / 2, r.y + r.h).setDepth(r.y + r.h);
      if (sp.anims.currentAnim?.key !== animKey) sp.play(animKey);
    });
    for (let i = b.falseDoors.length; i < this.falseDoorSprites.length; i++) this.falseDoorSprites[i]?.setVisible(false);

    const k = b.key;
    if (k) {
      this.key.setVisible(true).setPosition(k.x, k.y).setRotation(Phaser.Math.DegToRad(k.angleDeg)).setDepth(k.y + 1);
      if (!this.key.anims.isPlaying) this.key.play('b001-objetos/chave-verdadeira');
    } else {
      this.key.setVisible(false);
    }
  }
}
