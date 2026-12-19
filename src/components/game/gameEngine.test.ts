import test from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  MAX_ATTACK_TOKENS,
  PARTICLE_POOL_SIZE,
  applyDamageToPlayer,
  createEnemy,
  createInitialGameState,
  spawnParticle,
  stepGameState,
  type InputState,
} from "./gameEngine";

const IDLE_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  shieldPulse: false,
  aimX: ARENA_WIDTH / 2,
  aimY: 0,
  hasPointerAim: false,
};

test("stepGameState clamps large dt spikes cleanly to <= 0.05s", () => {
  const state = createInitialGameState("playing");
  const startX = state.player.x;
  // Pass huge dt = 5.0 seconds while holding right
  stepGameState(state, 5.0, { ...IDLE_INPUT, right: true });
  // Elapsed time must only advance by 0.05s, not 5.0s
  assert.ok(state.elapsedSec <= 0.05 + 1e-6);
  // Ship stayed strictly inside arena bounds
  assert.ok(state.player.x > startX && state.player.x < ARENA_WIDTH);
  assert.ok(state.player.y >= 0 && state.player.y <= ARENA_HEIGHT);
});

test("player survives initial idle seconds safely without unfair instant death", () => {
  const state = createInitialGameState("playing");
  for (let i = 0; i < 60; i++) {
    stepGameState(state, 0.033, IDLE_INPUT);
  }
  assert.equal(state.phase, "playing");
  assert.ok(state.player.hp > 0);
});

test("particle ring buffer maintains fixed pool capacity without heap growth", () => {
  const state = createInitialGameState("playing");
  for (let i = 0; i < PARTICLE_POOL_SIZE * 3; i++) {
    spawnParticle(state, 100, 100, 10, 10, 0.5, 2, "#38bdf8");
  }
  assert.equal(state.particles.length, PARTICLE_POOL_SIZE);
  assert.equal(state.particleCursor, (PARTICLE_POOL_SIZE * 3) % PARTICLE_POOL_SIZE);
});

test("3 distinct enemy archetypes behave distinctly and attack token cap holds", () => {
  const state = createInitialGameState("playing");
  state.enemies = [
    createEnemy(state, "striker", 200, 100),
    createEnemy(state, "cruiser", 780, 120),
    createEnemy(state, "carrier", 150, 450),
    createEnemy(state, "striker", 800, 450),
    createEnemy(state, "cruiser", 120, 120),
  ];

  let cruiserEnteredWindup = false;
  for (let i = 0; i < 90; i++) {
    stepGameState(state, 0.04, IDLE_INPUT);
    const tokens = state.enemies.filter((e) => e.hasAttackToken).length;
    assert.ok(tokens <= MAX_ATTACK_TOKENS, `Expected <= ${MAX_ATTACK_TOKENS} tokens, got ${tokens}`);
    if (state.enemies.some((e) => e.archetype === "cruiser" && e.attackState === "windup")) {
      cruiserEnteredWindup = true;
    }
  }
  assert.equal(cruiserEnteredWindup, true, "Cruiser must enter visible windup telegraph before beam");
});

test("victory state is reachable when Wave 3 squadron is defeated", () => {
  const state = createInitialGameState("playing");
  state.wave = 3;
  state.enemies = [];
  stepGameState(state, 0.016, IDLE_INPUT);
  assert.equal(state.phase, "victory");
  assert.ok(state.snapshot !== null);
  assert.equal(state.snapshot?.outcome, "victory");
  assert.ok(state.score >= 500);
});

test("defeat state is reachable when player HP reaches 0 (no hidden HP floor)", () => {
  const state = createInitialGameState("playing");
  state.player.invulnTimer = 0;
  state.player.hp = 15;
  const damaged = applyDamageToPlayer(state, 22);
  assert.equal(damaged, true);
  assert.equal(state.player.hp, 0);
  // Advance past defeat dissolve beat (0.48s)
  for (let i = 0; i < 16; i++) {
    stepGameState(state, 0.04, IDLE_INPUT);
  }
  assert.equal(state.phase, "defeat");
  assert.equal(state.snapshot?.outcome, "defeat");
});
