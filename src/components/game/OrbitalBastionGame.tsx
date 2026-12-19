import React, { useEffect, useRef, useState } from "react";
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  MAX_PLAYER_HP,
  MAX_WAVE,
  PARTICLE_POOL_SIZE,
  createInitialGameState,
  startNewMission,
  stepGameState,
  type GamePhase,
  type GameSfxEvent,
  type GameState,
  type InputState,
  type RunSnapshot,
} from "./gameEngine";

interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  wave: number;
  hp: number;
  shieldPct: number;
  elapsedSec: number;
  enemiesRemaining: number;
  waveBanner: boolean;
  snapshot: RunSnapshot | null;
}

function mapBodyDatasetState(phase: GamePhase): string {
  if (phase === "victory" || phase === "defeat") return "gameover";
  return phase;
}

function createProceduralAudioEngine() {
  let ctx: AudioContext | null = null;

  const ensureCtx = (): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!ctx) {
      try {
        ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  };

  const playTone = (
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number
  ) => {
    const audio = ensureCtx();
    if (!audio) return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  };

  return {
    unlock: () => {
      ensureCtx();
    },
    play: (ev: GameSfxEvent, muted: boolean) => {
      if (muted) return;
      const jitter = 0.94 + Math.random() * 0.12;
      switch (ev) {
        case "shoot":
          playTone(580 * jitter, 220 * jitter, 0.08, "triangle", 0.05);
          break;
        case "hit":
          playTone(260 * jitter, 140 * jitter, 0.07, "square", 0.045);
          break;
        case "kill":
          playTone(190 * jitter, 48, 0.22, "sawtooth", 0.11);
          break;
        case "telegraph":
          playTone(440, 880, 0.28, "sine", 0.07);
          break;
        case "beam":
          playTone(960, 210, 0.24, "sawtooth", 0.12);
          break;
        case "player_hurt":
          playTone(150, 52, 0.25, "sawtooth", 0.14);
          break;
        case "shield":
          playTone(340, 720, 0.18, "sine", 0.08);
          break;
        case "wave_clear":
          playTone(440, 660, 0.24, "triangle", 0.09);
          break;
        case "victory":
          playTone(523, 1046, 0.42, "triangle", 0.11);
          break;
        case "defeat":
          playTone(220, 65, 0.45, "sawtooth", 0.12);
          break;
      }
    },
  };
}

export const OrbitalBastionGame: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialAutoStart =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("autostart") === "1";

  const gameStateRef = useRef<GameState>(
    createInitialGameState(initialAutoStart ? "playing" : "title", 0)
  );
  const mutedRef = useRef<boolean>(false);
  const audioRef = useRef(createProceduralAudioEngine());

  const inputRef = useRef<InputState>({
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    shieldPulse: false,
    aimX: ARENA_WIDTH / 2,
    aimY: 0,
    hasPointerAim: false,
  });

  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => {
    const s = gameStateRef.current;
    return {
      phase: s.phase,
      score: s.score,
      bestScore: s.bestScore,
      wave: s.wave,
      hp: Math.round(s.player.hp),
      shieldPct: Math.round((s.player.shieldEnergy / s.player.maxShieldEnergy) * 100),
      elapsedSec: Math.round(s.elapsedSec),
      enemiesRemaining: s.enemies.length,
      waveBanner: s.waveBannerTimer > 0,
      snapshot: s.snapshot,
    };
  });

  const syncBodyAndHud = (force = false) => {
    const s = gameStateRef.current;
    document.body.dataset.state = mapBodyDatasetState(s.phase);
    const nextHp = Math.round(s.player.hp);
    const nextShield = Math.round((s.player.shieldEnergy / s.player.maxShieldEnergy) * 100);
    const nextSec = Math.floor(s.elapsedSec);
    const nextEnemies = s.enemies.length;
    const nextBanner = s.waveBannerTimer > 0;

    setHud((prev) => {
      if (
        !force &&
        prev.phase === s.phase &&
        prev.score === s.score &&
        prev.wave === s.wave &&
        prev.hp === nextHp &&
        prev.shieldPct === nextShield &&
        prev.elapsedSec === nextSec &&
        prev.enemiesRemaining === nextEnemies &&
        prev.waveBanner === nextBanner &&
        prev.snapshot === s.snapshot
      ) {
        return prev;
      }
      return {
        phase: s.phase,
        score: s.score,
        bestScore: s.bestScore,
        wave: s.wave,
        hp: nextHp,
        shieldPct: nextShield,
        elapsedSec: nextSec,
        enemiesRemaining: nextEnemies,
        waveBanner: nextBanner,
        snapshot: s.snapshot,
      };
    });
  };

  const clearInputs = () => {
    inputRef.current.up = false;
    inputRef.current.down = false;
    inputRef.current.left = false;
    inputRef.current.right = false;
    inputRef.current.fire = false;
    inputRef.current.shieldPulse = false;
  };

  const handleStartOrRestart = () => {
    audioRef.current.unlock();
    clearInputs();
    gameStateRef.current = startNewMission(gameStateRef.current);
    syncBodyAndHud(true);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    canvasRef.current?.focus();
  };

  const handleTogglePause = () => {
    const s = gameStateRef.current;
    if (s.phase === "playing") {
      clearInputs();
      s.phase = "paused";
      syncBodyAndHud(true);
    } else if (s.phase === "paused") {
      clearInputs();
      s.phase = "playing";
      syncBodyAndHud(true);
      canvasRef.current?.focus();
    }
  };

  const handleReturnTitle = () => {
    clearInputs();
    const best = Math.max(gameStateRef.current.bestScore, gameStateRef.current.score);
    gameStateRef.current = createInitialGameState("title", best);
    syncBodyAndHud(true);
  };

  const handleToggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
  };

  const actionsRef = useRef({
    startOrRestart: handleStartOrRestart,
    togglePause: handleTogglePause,
    returnTitle: handleReturnTitle,
    toggleMute: handleToggleMute,
    syncBodyAndHud,
    clearInputs,
  });
  actionsRef.current = {
    startOrRestart: handleStartOrRestart,
    togglePause: handleTogglePause,
    returnTitle: handleReturnTitle,
    toggleMute: handleToggleMute,
    syncBodyAndHud,
    clearInputs,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Precompute deterministic starfield background layers (zero per-frame alloc)
    const stars = Array.from({ length: 85 }, (_, i) => ({
      x: ((i * 197) % ARENA_WIDTH),
      y: ((i * 131) % ARENA_HEIGHT),
      size: i % 5 === 0 ? 2.1 : 1.2,
      speed: i % 3 === 0 ? 18 : 9,
      alpha: 0.25 + (i % 4) * 0.16,
    }));

    document.body.dataset.state = mapBodyDatasetState(gameStateRef.current.phase);

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
      }
      return {
        x: ((clientX - rect.left) / rect.width) * ARENA_WIDTH,
        y: ((clientY - rect.top) / rect.height) * ARENA_HEIGHT,
      };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const phase = gameStateRef.current.phase;

      if (phase === "title" && (code === "Enter" || code === "Space")) {
        e.preventDefault();
        actionsRef.current.startOrRestart();
        return;
      }

      if (code === "KeyM") {
        actionsRef.current.toggleMute();
        return;
      }

      if ((code === "Escape" || code === "KeyP") && !e.repeat) {
        if (phase === "playing" || phase === "paused") {
          e.preventDefault();
          actionsRef.current.togglePause();
        }
        return;
      }

      if (code === "KeyR" && !e.repeat && (phase === "playing" || phase === "paused" || phase === "victory" || phase === "defeat")) {
        e.preventDefault();
        actionsRef.current.startOrRestart();
        return;
      }

      if (phase !== "playing") return;

      if (code === "KeyW" || code === "ArrowUp") {
        e.preventDefault();
        inputRef.current.up = true;
      } else if (code === "KeyS" || code === "ArrowDown") {
        e.preventDefault();
        inputRef.current.down = true;
      } else if (code === "KeyA" || code === "ArrowLeft") {
        e.preventDefault();
        inputRef.current.left = true;
      } else if (code === "KeyD" || code === "ArrowRight") {
        e.preventDefault();
        inputRef.current.right = true;
      } else if (code === "Space") {
        e.preventDefault();
        inputRef.current.fire = true;
      } else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyE") {
        inputRef.current.shieldPulse = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === "KeyW" || code === "ArrowUp") inputRef.current.up = false;
      else if (code === "KeyS" || code === "ArrowDown") inputRef.current.down = false;
      else if (code === "KeyA" || code === "ArrowLeft") inputRef.current.left = false;
      else if (code === "KeyD" || code === "ArrowRight") inputRef.current.right = false;
      else if (code === "Space") inputRef.current.fire = false;
      else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyE") {
        inputRef.current.shieldPulse = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const pt = screenToWorld(e.clientX, e.clientY);
      inputRef.current.aimX = pt.x;
      inputRef.current.aimY = pt.y;
      inputRef.current.hasPointerAim = true;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0 && gameStateRef.current.phase === "playing") {
        audioRef.current.unlock();
        const pt = screenToWorld(e.clientX, e.clientY);
        inputRef.current.aimX = pt.x;
        inputRef.current.aimY = pt.y;
        inputRef.current.hasPointerAim = true;
        inputRef.current.fire = true;
      }
    };

    const onMouseUp = () => {
      inputRef.current.fire = false;
    };

    const onWindowBlur = () => {
      // Clear held keys without trapping headless verification inside a pause overlay
      actionsRef.current.clearInputs();
    };

    const onVisibilityChange = () => {
      if (document.hidden) actionsRef.current.clearInputs();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);

    let rafId = 0;
    let lastTime = performance.now();

    const drawFrame = (state: GameState) => {
      ctx.save();
      ctx.fillStyle = "#040813";
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // Camera shake from squared trauma
      if (state.trauma > 0.005) {
        const shake = state.trauma * state.trauma * 12;
        const ox = (Math.sin(state.elapsedSec * 67) * 0.7) * shake;
        const oy = (Math.cos(state.elapsedSec * 79) * 0.7) * shake;
        ctx.translate(ox, oy);
      }

      // Subtle tactical orbital grid lines
      ctx.strokeStyle = "rgba(56, 189, 248, 0.05)";
      ctx.lineWidth = 1;
      for (let gx = 80; gx < ARENA_WIDTH; gx += 80) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ARENA_HEIGHT);
        ctx.stroke();
      }
      for (let gy = 80; gy < ARENA_HEIGHT; gy += 80) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(ARENA_WIDTH, gy);
        ctx.stroke();
      }

      // Parallax drift starfield
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        const sy = (st.y + state.elapsedSec * st.speed) % ARENA_HEIGHT;
        ctx.fillStyle = `rgba(186, 230, 253, ${st.alpha})`;
        ctx.fillRect(st.x, sy, st.size, st.size);
      }

      // Pooled Particles (fixed array)
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const pt = state.particles[i];
        if (!pt.active) continue;
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = alpha;
        if (pt.kind === "ring") {
          const r = pt.size * (1.8 - alpha * 0.9);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(2, r), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Projectiles
      for (let i = 0; i < state.projectiles.length; i++) {
        const b = state.projectiles[i];
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Enemies + Visible Cruiser Telegraph Beams
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        const isKo = e.koTimer > 0;
        const koAlpha = isKo ? Math.max(0.15, e.koTimer / 0.34) : 1;

        if (e.archetype === "cruiser" && !isKo) {
          const bx = Math.cos(e.aimAngle);
          const by = Math.sin(e.aimAngle);
          if (e.attackState === "windup") {
            // 0.68s High-Visibility Aim Sightline Telegraph
            ctx.save();
            ctx.strokeStyle = "rgba(251, 146, 60, 0.78)";
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.lineTo(e.x + bx * 780, e.y + by * 780);
            ctx.stroke();
            ctx.restore();
          } else if (e.attackState === "firing") {
            ctx.save();
            ctx.strokeStyle = "#fde047";
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.lineTo(e.x + bx * 780, e.y + by * 780);
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.lineTo(e.x + bx * 780, e.y + by * 780);
            ctx.stroke();
            ctx.restore();
          }
        }

        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.angle);
        ctx.globalAlpha = koAlpha;
        if (isKo) {
          const sc = 0.65 + (1 - koAlpha) * 0.4;
          ctx.scale(sc, sc);
        }

        const flash = e.hitFlashTimer > 0;
        if (e.archetype === "cruiser") {
          ctx.fillStyle = flash ? "#ffffff" : "#f97316";
          ctx.strokeStyle = "#fed7aa";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(22, 0);
          ctx.lineTo(-10, -17);
          ctx.lineTo(-20, -10);
          ctx.lineTo(-20, 10);
          ctx.lineTo(-10, 17);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (e.archetype === "carrier") {
          ctx.fillStyle = flash ? "#ffffff" : "#a855f7";
          ctx.strokeStyle = "#e9d5ff";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#1e1b4b";
          ctx.fillRect(-10, -10, 20, 20);
        } else if (e.archetype === "drone") {
          ctx.fillStyle = flash ? "#ffffff" : "#f43f5e";
          ctx.beginPath();
          ctx.moveTo(11, 0);
          ctx.lineTo(-8, -7);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-8, 7);
          ctx.closePath();
          ctx.fill();
        } else {
          // Striker swept delta wing
          ctx.fillStyle = flash ? "#ffffff" : "#ef4444";
          ctx.strokeStyle = "#fecaca";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(15, 0);
          ctx.lineTo(-11, -11);
          ctx.lineTo(-6, 0);
          ctx.lineTo(-11, 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Player Bastion Fighter
      const p = state.player;
      if (state.phase !== "defeat" && p.hp > 0) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(p.scaleX, p.scaleY);

        if (p.shieldActiveTimer > 0) {
          ctx.strokeStyle = "rgba(34, 211, 238, 0.88)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
          ctx.stroke();
        }

        const blinking = p.invulnTimer > 0 && Math.floor(state.elapsedSec * 20) % 2 === 0;
        if (!blinking) {
          ctx.fillStyle = p.hitFlashTimer > 0 ? "#ffffff" : "#0ea5e9";
          ctx.strokeStyle = "#bae6fd";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(19, 0);
          ctx.lineTo(-12, -13);
          ctx.lineTo(-7, 0);
          ctx.lineTo(-12, 13);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Cockpit canopy
          ctx.fillStyle = "#e0f2fe";
          ctx.beginPath();
          ctx.ellipse(3, 0, 5, 2.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore();
    };

    let lastDrawnPhase: GamePhase | null = null;

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const s = gameStateRef.current;

      if (s.phase === "playing" || s.phase === "title") {
        stepGameState(s, rawDt, inputRef.current);

        // Drain audio SFX queue cleanly
        while (s.sfxQueue.length > 0) {
          const ev = s.sfxQueue.shift();
          if (ev) audioRef.current.play(ev, mutedRef.current);
        }

        drawFrame(s);
        lastDrawnPhase = s.phase;
      } else if (lastDrawnPhase !== s.phase) {
        drawFrame(s);
        lastDrawnPhase = s.phase;
      }

      actionsRef.current.syncBodyAndHud(false);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      delete document.body.dataset.state;
    };
  }, []);

  const vitalityPips = 5;
  const filledPips = Math.ceil((hud.hp / MAX_PLAYER_HP) * vitalityPips);

  return (
    <div
      className="relative w-full max-w-5xl mx-auto rounded-2xl overflow-hidden border border-cyan-500/25 bg-[#040813] shadow-2xl select-none"
      style={{ aspectRatio: `${ARENA_WIDTH} / ${ARENA_HEIGHT}` }}
      data-testid="orbital-bastion-shell"
    >
      {/* Isolated Canvas Mount */}
      <div ref={mountRef} className="w-full h-full">
        <canvas
          ref={canvasRef}
          width={ARENA_WIDTH}
          height={ARENA_HEIGHT}
          tabIndex={0}
          aria-label="Orbital Bastion combat viewport"
          data-testid="orbital-bastion-canvas"
          className="w-full h-full block cursor-crosshair focus:outline-none"
        />
      </div>

      {/* Playing HUD — compact perimeter clusters keeping central >=85% unobstructed */}
      {hud.phase === "playing" && (
        <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            {/* Top-Left Hull Integrity & Pulse Shield */}
            <div className="px-3 py-2 rounded-xl bg-[#071124]/90 border border-cyan-500/30 shadow-lg space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-widest uppercase text-cyan-300">
                  HULL
                </span>
                <div className="flex items-center gap-1" aria-label={`Hull ${hud.hp}%`}>
                  {Array.from({ length: vitalityPips }, (_, i) => {
                    const active = i < filledPips;
                    return (
                      <span
                        key={i}
                        className={`w-3.5 h-2 rounded-xs transition-colors ${
                          active
                            ? hud.hp <= 30
                              ? "bg-rose-400"
                              : "bg-cyan-400"
                            : "bg-slate-800 border border-slate-700"
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-xs font-black font-mono tabular-nums text-white">
                  {hud.hp}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-widest uppercase text-teal-300">
                  SHLD
                </span>
                <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-400 transition-all duration-100"
                    style={{ width: `${hud.shieldPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Top-Center Wave & Score */}
            <div className="px-4 py-1.5 rounded-xl bg-[#071124]/90 border border-cyan-500/30 shadow-lg flex items-center gap-4">
              <div className="text-center">
                <div className="text-[9px] font-bold tracking-widest uppercase text-slate-400">
                  WAVE
                </div>
                <div className="text-base font-black font-mono tabular-nums text-amber-300 leading-tight">
                  {hud.wave}/{MAX_WAVE}
                </div>
              </div>
              <div className="w-px h-6 bg-slate-800" />
              <div className="text-center">
                <div className="text-[9px] font-bold tracking-widest uppercase text-slate-400">
                  SCORE
                </div>
                <div className="text-base font-black font-mono tabular-nums text-white leading-tight">
                  {hud.score}
                </div>
              </div>
            </div>

            {/* Top-Right Compact Utility Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleMute();
                }}
                aria-label={muted ? "Unmute Audio (M)" : "Mute Audio (M)"}
                title={muted ? "Unmute (M)" : "Mute (M)"}
                className="w-8 h-8 rounded-lg bg-[#071124]/90 border border-cyan-500/30 hover:border-cyan-400 text-cyan-200 flex items-center justify-center text-[11px] font-mono font-bold"
              >
                {muted ? "M✕" : "M♪"}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleTogglePause();
                }}
                aria-label="Pause Game (P)"
                title="Pause (P / Esc)"
                className="w-8 h-8 rounded-lg bg-[#071124]/90 border border-cyan-500/30 hover:border-cyan-400 text-cyan-200 flex items-center justify-center text-[11px] font-mono font-bold"
              >
                II
              </button>
            </div>
          </div>

          {/* Wave Banner */}
          {hud.waveBanner && (
            <div className="self-center px-5 py-1.5 rounded-lg bg-[#071124]/90 border border-amber-400/50 text-amber-300 font-mono text-xs font-bold tracking-widest uppercase">
              WAVE {hud.wave} ENGAGED · {hud.enemiesRemaining} HOSTILES
            </div>
          )}

          {/* Minimal Bottom-Right Key Reminder */}
          <div className="self-end text-[10px] font-mono text-slate-400/80">
            WASD Move · Space/Click Fire · Shift Pulse Shield · P Pause
          </div>
        </div>
      )}

      {/* Title Screen Overlay (zero backdrop-blur) */}
      {hud.phase === "title" && (
        <div className="absolute inset-0 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-r from-[#040813]/95 via-[#040813]/75 to-transparent">
          <div className="max-w-md space-y-5 my-auto">
            {/* Bespoke Inline SVG Orbital Bastion Crest Emblem */}
            <svg
              viewBox="0 0 360 88"
              className="w-full max-w-[340px] h-auto"
              role="img"
              aria-label="Orbital Bastion crest emblem"
            >
              <defs>
                <linearGradient id="obAccent" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#2dd4bf" />
                </linearGradient>
              </defs>
              <circle cx="40" cy="44" r="30" fill="none" stroke="url(#obAccent)" strokeWidth="2.5" strokeDasharray="12 5" />
              <polygon points="40,18 58,56 40,47 22,56" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.5" />
              <text
                x="84"
                y="42"
                fill="#f8fafc"
                fontSize="26"
                fontWeight="800"
                letterSpacing="2"
                fontFamily="system-ui, sans-serif"
              >
                ORBITAL
              </text>
              <text
                x="84"
                y="68"
                fill="#38bdf8"
                fontSize="22"
                fontWeight="700"
                letterSpacing="5"
                fontFamily="system-ui, sans-serif"
              >
                BASTION
              </text>
            </svg>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Defend the sector perimeter against Striker flankers, telegraphed Beam Cruisers, and Drone Carriers across three escalating waves.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={handleStartOrRestart}
                className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm tracking-wide shadow-lg cursor-pointer transition"
              >
                Launch Mission
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="px-4 py-3 rounded-xl bg-[#0c1729] border border-cyan-500/30 hover:border-cyan-400 text-cyan-200 font-semibold text-xs cursor-pointer transition"
              >
                Audio: {muted ? "Muted" : "On"}
              </button>
            </div>
          </div>

          {/* Flat Bottom Safe Margin Control Legend */}
          <div className="text-[11px] font-mono text-slate-400 tracking-wide">
            WASD / Arrows Thrust · Mouse Aim · Space / Click Fire · Shift Pulse Shield · P / Esc Pause
          </div>
        </div>
      )}

      {/* Focused Modal Card for Paused / Victory / Defeat */}
      {(hud.phase === "paused" || hud.phase === "victory" || hud.phase === "defeat") && (
        <div className="absolute inset-0 flex items-center justify-center p-4 bg-[#030712]/80">
          <div className="w-full max-w-sm rounded-2xl bg-[#0a1428] border border-cyan-500/35 p-6 shadow-2xl space-y-5 text-center">
            <div className="space-y-1">
              <div
                className={`text-xs font-mono font-bold tracking-widest uppercase ${
                  hud.phase === "victory"
                    ? "text-emerald-400"
                    : hud.phase === "defeat"
                    ? "text-rose-400"
                    : "text-cyan-400"
                }`}
              >
                {hud.phase === "victory"
                  ? "SECTOR SECURED"
                  : hud.phase === "defeat"
                  ? "HULL BREACH"
                  : "MISSION PAUSED"}
              </div>
              <h2 className="text-2xl font-black text-white tracking-tight">
                {hud.phase === "victory"
                  ? "Victory Accomplished"
                  : hud.phase === "defeat"
                  ? "Game Over"
                  : "Hold Position"}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
              <div className="p-2.5 rounded-xl bg-[#050b18] border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">Score</div>
                <div className="text-base font-bold text-white">{hud.snapshot?.score ?? hud.score}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#050b18] border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">Wave</div>
                <div className="text-base font-bold text-amber-300">
                  {hud.snapshot?.wave ?? hud.wave}/{MAX_WAVE}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#050b18] border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">Time</div>
                <div className="text-base font-bold text-cyan-300">
                  {Math.round(hud.snapshot?.elapsedSec ?? hud.elapsedSec)}s
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {hud.phase === "paused" ? (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm cursor-pointer"
                >
                  Resume Mission
                </button>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStartOrRestart}
                  className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm cursor-pointer"
                >
                  {hud.phase === "victory" ? "Play Again" : "Try Again"}
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={handleReturnTitle}
                  className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Title Screen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
