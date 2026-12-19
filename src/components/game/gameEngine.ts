export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 560;
export const PARTICLE_POOL_SIZE = 96;
export const MAX_ATTACK_TOKENS = 3;
export const MAX_WAVE = 3;
export const MAX_PLAYER_HP = 100;

export type GamePhase = "title" | "playing" | "paused" | "victory" | "defeat";
export type EnemyArchetype = "striker" | "cruiser" | "carrier" | "drone";

export type GameSfxEvent =
  | "shoot"
  | "hit"
  | "kill"
  | "telegraph"
  | "beam"
  | "player_hurt"
  | "shield"
  | "wave_clear"
  | "victory"
  | "defeat";

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
  shieldPulse: boolean;
  aimX: number;
  aimY: number;
  hasPointerAim: boolean;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  shieldEnergy: number;
  maxShieldEnergy: number;
  shieldActiveTimer: number;
  shieldCooldown: number;
  fireCooldown: number;
  invulnTimer: number;
  hitFlashTimer: number;
  scaleX: number;
  scaleY: number;
}

export interface Projectile {
  id: number;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  color: string;
}

export interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  flankSign: number;
  orbitPhase: number;
  attackState: "idle" | "windup" | "firing" | "recovery";
  attackTimer: number;
  hasAttackToken: boolean;
  aimAngle: number;
  spawnTimer: number;
  hitFlashTimer: number;
  koTimer: number; // > 0 means in KO dissolve animation before removal
  scoreValue: number;
}

export interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: "spark" | "ring" | "thruster";
}

export interface RunSnapshot {
  score: number;
  bestScore: number;
  wave: number;
  elapsedSec: number;
  damageTaken: number;
  enemiesDefeated: number;
  outcome: "victory" | "defeat";
}

export interface GameState {
  phase: GamePhase;
  wave: number;
  score: number;
  bestScore: number;
  elapsedSec: number;
  waveBannerTimer: number;
  defeatDelayTimer: number;
  hitstopTimer: number;
  trauma: number;
  damageTaken: number;
  enemiesDefeated: number;
  nextEntityId: number;
  player: PlayerState;
  enemies: EnemyEntity[];
  projectiles: Projectile[];
  particles: ParticleSlot[];
  particleCursor: number;
  sfxQueue: GameSfxEvent[];
  snapshot: RunSnapshot | null;
}

function createParticlePool(): ParticleSlot[] {
  const pool: ParticleSlot[] = new Array(PARTICLE_POOL_SIZE);
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    pool[i] = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.4,
      size: 2,
      color: "#38bdf8",
      kind: "spark",
    };
  }
  return pool;
}

export function spawnParticle(
  state: GameState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  maxLife: number,
  size: number,
  color: string,
  kind: "spark" | "ring" | "thruster" = "spark"
): void {
  const slot = state.particles[state.particleCursor];
  slot.active = true;
  slot.x = x;
  slot.y = y;
  slot.vx = vx;
  slot.vy = vy;
  slot.life = maxLife;
  slot.maxLife = maxLife;
  slot.size = size;
  slot.color = color;
  slot.kind = kind;
  state.particleCursor = (state.particleCursor + 1) % PARTICLE_POOL_SIZE;
}

function emitBurst(
  state: GameState,
  x: number,
  y: number,
  count: number,
  color: string,
  speedScale: number
): void {
  for (let i = 0; i < count; i++) {
    const theta = (Math.PI * 2 * i) / Math.max(1, count) + (i % 3) * 0.21;
    const spd = (65 + ((i * 37) % 130)) * speedScale;
    spawnParticle(
      state,
      x,
      y,
      Math.cos(theta) * spd,
      Math.sin(theta) * spd,
      0.28 + (i % 4) * 0.08,
      2 + (i % 3),
      color,
      "spark"
    );
  }
}

export function createEnemy(
  state: GameState,
  archetype: EnemyArchetype,
  x: number,
  y: number,
  waveScale = 1
): EnemyEntity {
  const id = state.nextEntityId++;
  const flankSign = id % 2 === 0 ? 1 : -1;
  if (archetype === "cruiser") {
    const hp = Math.round(95 * waveScale);
    return {
      id,
      archetype,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.PI / 2,
      radius: 22,
      hp,
      maxHp: hp,
      speed: 78 + waveScale * 10,
      flankSign,
      orbitPhase: id * 1.1,
      attackState: "idle",
      attackTimer: 1.4,
      hasAttackToken: false,
      aimAngle: Math.PI / 2,
      spawnTimer: 0,
      hitFlashTimer: 0,
      koTimer: 0,
      scoreValue: 260,
    };
  }
  if (archetype === "carrier") {
    const hp = Math.round(160 * waveScale);
    return {
      id,
      archetype,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 28,
      hp,
      maxHp: hp,
      speed: 58 + waveScale * 6,
      flankSign,
      orbitPhase: id * 0.7,
      attackState: "idle",
      attackTimer: 2.0,
      hasAttackToken: false,
      aimAngle: 0,
      spawnTimer: 3.4,
      hitFlashTimer: 0,
      koTimer: 0,
      scoreValue: 420,
    };
  }
  if (archetype === "drone") {
    return {
      id,
      archetype,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 10,
      hp: 20,
      maxHp: 20,
      speed: 175 + waveScale * 12,
      flankSign,
      orbitPhase: id * 0.5,
      attackState: "idle",
      attackTimer: 1.2,
      hasAttackToken: false,
      aimAngle: 0,
      spawnTimer: 0,
      hitFlashTimer: 0,
      koTimer: 0,
      scoreValue: 80,
    };
  }
  // Striker (fast flanking interceptor)
  const hp = Math.round(45 * waveScale);
  return {
    id,
    archetype: "striker",
    x,
    y,
    vx: 0,
    vy: 0,
    angle: Math.PI / 2,
    radius: 14,
    hp,
    maxHp: hp,
    speed: 142 + waveScale * 14,
    flankSign,
    orbitPhase: id * 0.9,
    attackState: "idle",
    attackTimer: 1.1,
    hasAttackToken: false,
    aimAngle: 0,
    spawnTimer: 0,
    hitFlashTimer: 0,
    koTimer: 0,
    scoreValue: 120,
  };
}

function buildWaveEnemies(state: GameState, wave: number): EnemyEntity[] {
  const list: EnemyEntity[] = [];
  const scale = 1 + (wave - 1) * 0.22;

  // Perimeter anchor positions keep spawn distance safe >= 210px from center player spawn
  const perimeter = (idx: number, total: number, marginX = 95, marginY = 75) => {
    const theta = (Math.PI * 2 * idx) / Math.max(1, total) - Math.PI / 2;
    return {
      x: ARENA_WIDTH / 2 + Math.cos(theta) * (ARENA_WIDTH / 2 - marginX),
      y: ARENA_HEIGHT / 2 + Math.sin(theta) * (ARENA_HEIGHT / 2 - marginY),
    };
  };

  if (wave === 1) {
    const pts = [
      perimeter(0, 4),
      perimeter(1, 4),
      perimeter(2, 4),
      perimeter(3, 4),
    ];
    list.push(createEnemy(state, "striker", pts[0].x, pts[0].y, scale));
    list.push(createEnemy(state, "striker", pts[1].x, pts[1].y, scale));
    list.push(createEnemy(state, "cruiser", pts[2].x, pts[2].y, scale));
    list.push(createEnemy(state, "striker", pts[3].x, pts[3].y, scale));
  } else if (wave === 2) {
    for (let i = 0; i < 4; i++) {
      const p = perimeter(i, 6);
      list.push(createEnemy(state, "striker", p.x, p.y, scale));
    }
    const c1 = perimeter(4, 6);
    const c2 = perimeter(5, 6);
    list.push(createEnemy(state, "cruiser", c1.x, c1.y, scale));
    list.push(createEnemy(state, "carrier", c2.x, c2.y, scale));
  } else {
    // Wave 3 Final Dreadnought Squadron
    for (let i = 0; i < 4; i++) {
      const p = perimeter(i, 8);
      list.push(createEnemy(state, "striker", p.x, p.y, scale));
    }
    for (let i = 4; i < 6; i++) {
      const p = perimeter(i, 8);
      list.push(createEnemy(state, "cruiser", p.x, p.y, scale));
    }
    for (let i = 6; i < 8; i++) {
      const p = perimeter(i, 8);
      list.push(createEnemy(state, "carrier", p.x, p.y, scale));
    }
  }
  return list;
}

export function createInitialGameState(
  phase: GamePhase = "title",
  bestScore = 0
): GameState {
  const state: GameState = {
    phase,
    wave: 1,
    score: 0,
    bestScore,
    elapsedSec: 0,
    waveBannerTimer: phase === "playing" ? 1.6 : 0,
    defeatDelayTimer: 0,
    hitstopTimer: 0,
    trauma: 0,
    damageTaken: 0,
    enemiesDefeated: 0,
    nextEntityId: 1,
    player: {
      x: ARENA_WIDTH / 2,
      y: ARENA_HEIGHT / 2 + 40,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: 15,
      hp: MAX_PLAYER_HP,
      maxHp: MAX_PLAYER_HP,
      shieldEnergy: 100,
      maxShieldEnergy: 100,
      shieldActiveTimer: 0,
      shieldCooldown: 0,
      fireCooldown: 0,
      invulnTimer: 1.0,
      hitFlashTimer: 0,
      scaleX: 1,
      scaleY: 1,
    },
    enemies: [],
    projectiles: [],
    particles: createParticlePool(),
    particleCursor: 0,
    sfxQueue: [],
    snapshot: null,
  };
  state.enemies = buildWaveEnemies(state, 1);
  return state;
}

export function startNewMission(state: GameState): GameState {
  const best = Math.max(state.bestScore, state.score);
  return createInitialGameState("playing", best);
}

export function applyDamageToPlayer(state: GameState, amount: number): boolean {
  const p = state.player;
  if (p.invulnTimer > 0 || state.defeatDelayTimer > 0 || state.phase !== "playing") {
    return false;
  }
  if (p.shieldActiveTimer > 0) {
    // Pulse shield deflects strike
    p.hitFlashTimer = 0.08;
    state.trauma = Math.min(1, state.trauma + 0.15);
    emitBurst(state, p.x, p.y, 10, "#22d3ee", 1.1);
    state.sfxQueue.push("shield");
    return false;
  }
  p.hp = Math.max(0, p.hp - amount);
  p.invulnTimer = 0.42;
  p.hitFlashTimer = 0.12;
  state.damageTaken += amount;
  state.hitstopTimer = Math.max(state.hitstopTimer, 0.04);
  state.trauma = Math.min(1, state.trauma + 0.48);
  emitBurst(state, p.x, p.y, 14, "#fb7185", 1.2);
  state.sfxQueue.push("player_hurt");

  if (p.hp <= 0) {
    state.defeatDelayTimer = 0.48;
  }
  return true;
}

function activeTokenCount(enemies: EnemyEntity[]): number {
  let count = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].hasAttackToken && enemies[i].koTimer <= 0) {
      count++;
    }
  }
  return count;
}

function pointToRayDistance(
  px: number,
  py: number,
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxLen: number
): number {
  const vx = px - ox;
  const vy = py - oy;
  const proj = Math.max(0, Math.min(maxLen, vx * dx + vy * dy));
  const cx = ox + dx * proj;
  const cy = oy + dy * proj;
  return Math.hypot(px - cx, py - cy);
}

export function stepGameState(
  state: GameState,
  rawDt: number,
  input: InputState
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  // Ambient star/particle & trauma updates even during hitstop or title tour
  state.trauma = Math.max(0, state.trauma - dt * 1.9);
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const pt = state.particles[i];
    if (!pt.active) continue;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.94;
    pt.vy *= 0.94;
    pt.life -= dt;
    if (pt.life <= 0) pt.active = false;
  }

  if (state.player.hitFlashTimer > 0) {
    state.player.hitFlashTimer = Math.max(0, state.player.hitFlashTimer - dt);
  }
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].hitFlashTimer > 0) {
      state.enemies[i].hitFlashTimer = Math.max(0, state.enemies[i].hitFlashTimer - dt);
    }
  }

  if (state.phase === "title") {
    // Gentle autonomous figure-eight orbit tour in title backdrop
    state.elapsedSec += dt;
    state.player.x = ARENA_WIDTH / 2 + Math.cos(state.elapsedSec * 0.55) * 110;
    state.player.y = ARENA_HEIGHT / 2 + Math.sin(state.elapsedSec * 1.1) * 42;
    state.player.angle = -Math.PI / 2 + Math.cos(state.elapsedSec * 0.55) * 0.35;
    return;
  }

  if (state.phase !== "playing") return;

  // Hitstop freeze pauses physics/AI while visuals + camera shake run
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return;
  }

  // Brief defeat dissolve transition before frozen Game Over modal
  if (state.defeatDelayTimer > 0) {
    state.defeatDelayTimer -= dt;
    if (state.defeatDelayTimer <= 0) {
      state.bestScore = Math.max(state.bestScore, state.score);
      state.phase = "defeat";
      state.snapshot = {
        score: state.score,
        bestScore: state.bestScore,
        wave: state.wave,
        elapsedSec: state.elapsedSec,
        damageTaken: state.damageTaken,
        enemiesDefeated: state.enemiesDefeated,
        outcome: "defeat",
      };
      state.sfxQueue.push("defeat");
    }
    return;
  }

  state.elapsedSec += dt;
  if (state.waveBannerTimer > 0) {
    state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);
  }

  const p = state.player;
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  p.shieldCooldown = Math.max(0, p.shieldCooldown - dt);
  p.shieldActiveTimer = Math.max(0, p.shieldActiveTimer - dt);
  p.shieldEnergy = Math.min(p.maxShieldEnergy, p.shieldEnergy + dt * 18);
  p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 14);
  p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 14);

  // Player Movement + Inertia
  let moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let moveY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const mag = Math.hypot(moveX, moveY);
  if (mag > 0) {
    moveX /= mag;
    moveY /= mag;
  }

  const thrust = 1150;
  p.vx += moveX * thrust * dt;
  p.vy += moveY * thrust * dt;
  const drag = Math.exp(-4.8 * dt);
  p.vx *= drag;
  p.vy *= drag;

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Keep inside arena bounds cleanly
  const pad = p.radius + 10;
  if (p.x < pad) {
    p.x = pad;
    p.vx = Math.max(0, p.vx);
  } else if (p.x > ARENA_WIDTH - pad) {
    p.x = ARENA_WIDTH - pad;
    p.vx = Math.min(0, p.vx);
  }
  if (p.y < pad) {
    p.y = pad;
    p.vy = Math.max(0, p.vy);
  } else if (p.y > ARENA_HEIGHT - pad) {
    p.y = ARENA_HEIGHT - pad;
    p.vy = Math.min(0, p.vy);
  }

  // Thruster exhaust particles
  if (mag > 0.1 && Math.floor(state.elapsedSec * 45) % 2 === 0) {
    spawnParticle(
      state,
      p.x - Math.cos(p.angle) * 14,
      p.y - Math.sin(p.angle) * 14,
      -Math.cos(p.angle) * 90,
      -Math.sin(p.angle) * 90,
      0.22,
      3,
      "#38bdf8",
      "thruster"
    );
  }

  // Aim orientation (pointer aim or facing velocity / nearest enemy)
  if (input.hasPointerAim) {
    p.angle = Math.atan2(input.aimY - p.y, input.aimX - p.x);
  } else if (mag > 0.1) {
    p.angle = Math.atan2(moveY, moveX);
  }

  // Pulse Shield activation
  if (input.shieldPulse && p.shieldCooldown <= 0 && p.shieldEnergy >= 45) {
    p.shieldEnergy -= 45;
    p.shieldActiveTimer = 1.15;
    p.shieldCooldown = 2.2;
    p.scaleX = 1.18;
    p.scaleY = 0.85;
    emitBurst(state, p.x, p.y, 12, "#22d3ee", 0.9);
    state.sfxQueue.push("shield");
  }

  // Player Firing
  if (input.fire && p.fireCooldown <= 0) {
    p.fireCooldown = 0.15;
    p.scaleX = 0.88;
    p.scaleY = 1.14;
    const speed = 640;
    const dx = Math.cos(p.angle);
    const dy = Math.sin(p.angle);
    state.projectiles.push({
      id: state.nextEntityId++,
      fromPlayer: true,
      x: p.x + dx * 18,
      y: p.y + dy * 18,
      vx: dx * speed + p.vx * 0.15,
      vy: dy * speed + p.vy * 0.15,
      radius: 4.5,
      damage: 24,
      life: 1.5,
      color: "#34d399",
    });
    spawnParticle(state, p.x + dx * 20, p.y + dy * 20, dx * 120, dy * 120, 0.14, 3, "#6ee7b7", "spark");
    state.sfxQueue.push("shoot");
  }

  // Update Enemies
  const spawnedDrones: EnemyEntity[] = [];
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.koTimer > 0) {
      e.koTimer -= dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= 0.9;
      e.vy *= 0.9;
      if (e.koTimer <= 0) {
        state.enemies.splice(i, 1);
      }
      continue;
    }

    const toPlayerX = p.x - e.x;
    const toPlayerY = p.y - e.y;
    const dist = Math.max(1, Math.hypot(toPlayerX, toPlayerY));
    const nx = toPlayerX / dist;
    const ny = toPlayerY / dist;
    e.orbitPhase += dt;

    if (e.archetype === "striker") {
      // Flanks diagonally around target rather than linear head-on march
      const perpX = -ny * e.flankSign;
      const perpY = nx * e.flankSign;
      const approachWeight = dist > 160 ? 0.85 : dist < 95 ? -0.35 : 0.25;
      const orbitWeight = 0.72;
      const dirX = nx * approachWeight + perpX * orbitWeight;
      const dirY = ny * approachWeight + perpY * orbitWeight;
      const norm = Math.max(0.01, Math.hypot(dirX, dirY));
      e.vx += ((dirX / norm) * e.speed - e.vx) * Math.min(1, dt * 4.5);
      e.vy += ((dirY / norm) * e.speed - e.vy) * Math.min(1, dt * 4.5);
      e.angle = Math.atan2(toPlayerY, toPlayerX);

      e.attackTimer -= dt;
      if (e.attackTimer <= 0 && !e.hasAttackToken && activeTokenCount(state.enemies) < MAX_ATTACK_TOKENS) {
        e.hasAttackToken = true;
        e.attackState = "firing";
        const bSpeed = 280;
        state.projectiles.push({
          id: state.nextEntityId++,
          fromPlayer: false,
          x: e.x + nx * 16,
          y: e.y + ny * 16,
          vx: nx * bSpeed,
          vy: ny * bSpeed,
          radius: 4,
          damage: 9,
          life: 2.8,
          color: "#f59e0b",
        });
        e.hasAttackToken = false;
        e.attackState = "recovery";
        e.attackTimer = 1.65;
      }
    } else if (e.archetype === "cruiser") {
      // Holds medium-long standoff ring (230..290px) & executes telegraphed laser beam
      if (e.attackState === "idle" || e.attackState === "recovery") {
        const radialWeight = dist > 280 ? 0.85 : dist < 210 ? -0.7 : 0;
        const tangentX = -ny * e.flankSign * 0.55;
        const tangentY = nx * e.flankSign * 0.55;
        e.vx += ((nx * radialWeight + tangentX) * e.speed - e.vx) * Math.min(1, dt * 3);
        e.vy += ((ny * radialWeight + tangentY) * e.speed - e.vy) * Math.min(1, dt * 3);
        e.angle = Math.atan2(toPlayerY, toPlayerX);

        e.attackTimer -= dt;
        if (e.attackTimer <= 0 && activeTokenCount(state.enemies) < MAX_ATTACK_TOKENS) {
          e.hasAttackToken = true;
          e.attackState = "windup";
          e.attackTimer = 0.68; // 0.68s visible + audible telegraph before 22 HP beam
          e.aimAngle = Math.atan2(toPlayerY, toPlayerX);
          state.sfxQueue.push("telegraph");
        }
      } else if (e.attackState === "windup") {
        e.vx *= 0.86;
        e.vy *= 0.86;
        e.attackTimer -= dt;
        if (e.attackTimer <= 0) {
          e.attackState = "firing";
          e.attackTimer = 0.22;
          state.sfxQueue.push("beam");
          state.trauma = Math.min(1, state.trauma + 0.25);
          // Check ray intersection against player
          const bx = Math.cos(e.aimAngle);
          const by = Math.sin(e.aimAngle);
          const hitDist = pointToRayDistance(p.x, p.y, e.x, e.y, bx, by, 780);
          if (hitDist <= p.radius + 7) {
            applyDamageToPlayer(state, 22);
          }
        }
      } else if (e.attackState === "firing") {
        e.attackTimer -= dt;
        if (e.attackTimer <= 0) {
          e.attackState = "recovery";
          e.hasAttackToken = false;
          e.attackTimer = 2.6;
        }
      }
    } else if (e.archetype === "carrier") {
      // Cruises outer orbital band around arena center & spawns micro-drones
      const cx = ARENA_WIDTH / 2 + Math.cos(e.orbitPhase * 0.45) * 320;
      const cy = ARENA_HEIGHT / 2 + Math.sin(e.orbitPhase * 0.45) * 185;
      const tx = cx - e.x;
      const ty = cy - e.y;
      const td = Math.max(1, Math.hypot(tx, ty));
      e.vx += ((tx / td) * e.speed - e.vx) * Math.min(1, dt * 2.5);
      e.vy += ((ty / td) * e.speed - e.vy) * Math.min(1, dt * 2.5);
      e.angle = Math.atan2(toPlayerY, toPlayerX);

      e.spawnTimer -= dt;
      const activeDrones = state.enemies.filter((x) => x.archetype === "drone" && x.koTimer <= 0).length;
      if (e.spawnTimer <= 0 && activeDrones < 4) {
        e.spawnTimer = 4.8;
        spawnedDrones.push(createEnemy(state, "drone", e.x + nx * 24, e.y + ny * 24, 1));
        emitBurst(state, e.x, e.y, 6, "#c084fc", 0.7);
      }

      e.attackTimer -= dt;
      if (e.attackTimer <= 0 && activeTokenCount(state.enemies) < MAX_ATTACK_TOKENS) {
        e.hasAttackToken = true;
        const base = Math.atan2(toPlayerY, toPlayerX);
        for (let k = -1; k <= 1; k++) {
          const ang = base + k * 0.24;
          state.projectiles.push({
            id: state.nextEntityId++,
            fromPlayer: false,
            x: e.x + Math.cos(ang) * 24,
            y: e.y + Math.sin(ang) * 24,
            vx: Math.cos(ang) * 210,
            vy: Math.sin(ang) * 210,
            radius: 4.5,
            damage: 10,
            life: 3.1,
            color: "#e879f9",
          });
        }
        e.hasAttackToken = false;
        e.attackTimer = 2.7;
      }
    } else {
      // Drone: rapid direct zig-zag rush
      const zig = Math.sin(e.orbitPhase * 6.5) * 0.55;
      const dx = nx - ny * zig;
      const dy = ny + nx * zig;
      const dm = Math.max(0.1, Math.hypot(dx, dy));
      e.vx = (dx / dm) * e.speed;
      e.vy = (dy / dm) * e.speed;
      e.angle = Math.atan2(e.vy, e.vx);
    }

    e.x = Math.max(e.radius + 8, Math.min(ARENA_WIDTH - e.radius - 8, e.x + e.vx * dt));
    e.y = Math.max(e.radius + 8, Math.min(ARENA_HEIGHT - e.radius - 8, e.y + e.vy * dt));

    // Contact collision with player
    if (Math.hypot(e.x - p.x, e.y - p.y) <= e.radius + p.radius) {
      const contactDamage = e.archetype === "drone" ? 12 : 16;
      applyDamageToPlayer(state, contactDamage);
      if (e.archetype === "drone") {
        e.hp = 0;
        e.koTimer = 0.22;
        e.hasAttackToken = false;
      } else {
        // Knockback separation
        e.vx -= nx * 160;
        e.vy -= ny * 160;
      }
    }
  }

  for (let i = 0; i < spawnedDrones.length; i++) {
    state.enemies.push(spawnedDrones[i]);
  }

  // Update Projectiles & Check Collisions
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const b = state.projectiles[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;

    if (
      b.life <= 0 ||
      b.x < -20 ||
      b.x > ARENA_WIDTH + 20 ||
      b.y < -20 ||
      b.y > ARENA_HEIGHT + 20
    ) {
      state.projectiles.splice(i, 1);
      continue;
    }

    if (b.fromPlayer) {
      let consumed = false;
      for (let j = 0; j < state.enemies.length; j++) {
        const e = state.enemies[j];
        if (e.koTimer > 0) continue;
        if (Math.hypot(b.x - e.x, b.y - e.y) <= b.radius + e.radius) {
          e.hp -= b.damage;
          e.hitFlashTimer = 0.06;
          consumed = true;
          if (e.hp <= 0) {
            e.koTimer = 0.32;
            e.hasAttackToken = false;
            e.attackState = "idle";
            e.vx = b.vx * 0.25;
            e.vy = b.vy * 0.25;
            state.score += e.scoreValue;
            state.enemiesDefeated += 1;
            state.hitstopTimer = Math.max(state.hitstopTimer, 0.045);
            state.trauma = Math.min(1, state.trauma + 0.34);
            emitBurst(state, e.x, e.y, 16, e.archetype === "cruiser" ? "#f97316" : "#38bdf8", 1.25);
            spawnParticle(state, e.x, e.y, 0, 0, 0.32, e.radius * 1.4, "#fde047", "ring");
            state.sfxQueue.push("kill");
          } else {
            emitBurst(state, b.x, b.y, 5, "#6ee7b7", 0.7);
            state.sfxQueue.push("hit");
          }
          break;
        }
      }
      if (consumed) state.projectiles.splice(i, 1);
    } else {
      if (Math.hypot(b.x - p.x, b.y - p.y) <= b.radius + p.radius) {
        applyDamageToPlayer(state, b.damage);
        state.projectiles.splice(i, 1);
      }
    }
  }

  // Wave progression / Sector Victory check
  if (state.enemies.length === 0 && state.defeatDelayTimer <= 0) {
    if (state.wave >= MAX_WAVE) {
      state.score += 500;
      state.bestScore = Math.max(state.bestScore, state.score);
      state.phase = "victory";
      state.snapshot = {
        score: state.score,
        bestScore: state.bestScore,
        wave: state.wave,
        elapsedSec: state.elapsedSec,
        damageTaken: state.damageTaken,
        enemiesDefeated: state.enemiesDefeated,
        outcome: "victory",
      };
      state.sfxQueue.push("victory");
    } else {
      state.wave += 1;
      state.waveBannerTimer = 1.8;
      p.hp = Math.min(p.maxHp, p.hp + 20);
      state.enemies = buildWaveEnemies(state, state.wave);
      state.sfxQueue.push("wave_clear");
    }
  }
}
