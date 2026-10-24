// Diretor de ondas finitas (2/4/6) com fila de emissões, reserva de ponto e repetição em 0,25 s.
import type { WavePhase } from '../../shared/contract';
import type { GameConfig } from '../config';
import type { SpawnPoint } from './arena';
import { TIME_EPS } from './math';

export type WavesConfig = GameConfig['arena']['waves'];

interface PendingEmission {
  preferredPointId: string;
  retryAt: number;
}

export interface WaveHost {
  time: number;
  spawnPoints: readonly SpawnPoint[];
  /** Ponto aceito para surgir agora (estático livre, distância a P07 e a corpos/reservas). */
  isSpawnPointValid(point: SpawnPoint): boolean;
  /** Ameaças da onda ainda existentes: vivos + avisos de surgimento. */
  waveThreatCount(): number;
  createWarning(point: SpawnPoint): void;
  onWaveStart(wave: number, enemies: number): void;
  onWaveCleared(wave: number): void;
  onLoot(): void;
}

export class WaveDirector {
  phase: WavePhase = 'initial-delay';
  /** Índice da onda atual (0-based); −1 antes da primeira. */
  waveIndex = -1;
  timer = 0;
  pending: PendingEmission[] = [];

  constructor(private readonly cfg: WavesConfig) {}

  get totalWaves(): number {
    return this.cfg.definitions.length;
  }

  nextWaveIn(): number {
    if (this.phase === 'initial-delay') return Math.max(0, this.cfg.initialDelaySeconds - this.timer);
    if (this.phase === 'inter-wave') return Math.max(0, this.cfg.interWaveDelaySeconds - this.timer);
    return 0;
  }

  stop(): void {
    if (this.phase === 'loot' || this.phase === 'disabled') return;
    this.phase = 'stopped';
    this.pending = [];
  }

  setEnabled(enabled: boolean): void {
    if (!enabled) {
      this.phase = 'disabled';
      this.pending = [];
    } else if (this.phase === 'disabled') {
      this.phase = 'initial-delay';
      this.waveIndex = -1;
      this.timer = 0;
    }
  }

  /** Devolve um inimigo em aviso à fila (mesmo orçamento da onda), a partir do mesmo ponto. */
  requeue(pointId: string, time: number): void {
    if (this.phase !== 'active') return;
    this.pending.push({ preferredPointId: pointId, retryAt: time });
  }

  update(host: WaveHost, dt: number): void {
    switch (this.phase) {
      case 'initial-delay':
        this.timer += dt;
        if (this.timer >= this.cfg.initialDelaySeconds - TIME_EPS) this.startWave(0, host);
        return;
      case 'inter-wave':
        this.timer += dt;
        if (this.timer >= this.cfg.interWaveDelaySeconds - TIME_EPS) this.startWave(this.waveIndex + 1, host);
        return;
      case 'active':
        this.processPending(host);
        if (this.pending.length === 0 && host.waveThreatCount() === 0) {
          host.onWaveCleared(this.waveIndex + 1);
          if (this.waveIndex + 1 >= this.cfg.definitions.length) {
            this.phase = 'loot';
            host.onLoot();
          } else {
            this.phase = 'inter-wave';
            this.timer = 0;
          }
        }
        return;
      default:
        return;
    }
  }

  private startWave(index: number, host: WaveHost): void {
    const def = this.cfg.definitions[index];
    if (!def) {
      this.phase = 'loot';
      host.onLoot();
      return;
    }
    this.waveIndex = index;
    this.phase = 'active';
    this.timer = 0;
    this.pending = def.spawnPointOrder.map((id) => ({ preferredPointId: id, retryAt: host.time }));
    host.onWaveStart(index + 1, def.spawnPointOrder.length);
    this.processPending(host);
  }

  private processPending(host: WaveHost): void {
    const remaining: PendingEmission[] = [];
    for (const em of this.pending) {
      if (em.retryAt > host.time + TIME_EPS || host.waveThreatCount() >= this.cfg.maxAlive) {
        remaining.push(em);
        continue;
      }
      const point = this.pickPoint(em.preferredPointId, host);
      if (point) {
        // Reservar antes de processar a próxima emissão.
        host.createWarning(point);
      } else {
        em.retryAt = host.time + this.cfg.blockedSpawnRetrySeconds;
        remaining.push(em);
      }
    }
    this.pending = remaining;
  }

  /** Percorre os pontos ciclicamente a partir do preferido; primeiro válido. */
  private pickPoint(preferredId: string, host: WaveHost): SpawnPoint | null {
    const points = host.spawnPoints;
    const start = Math.max(0, points.findIndex((p) => p.id === preferredId));
    for (let i = 0; i < points.length; i++) {
      const p = points[(start + i) % points.length];
      if (p && host.isSpawnPointValid(p)) return p;
    }
    return null;
  }
}
