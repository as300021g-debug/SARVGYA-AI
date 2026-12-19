// ============================================================================
// SARVAGYA AI — FREE-TIER MULTIMEDIA SYNTHESIS ENGINE
// Honest fallback when Nano Banana (Image), Lyria 3 (Music), or Omni 1.2 (Video)
// return HTTP 429 on Free-Tier API keys. Never spoofs paid model identifiers.
// ============================================================================

export interface SynthNoteEvent {
  freqHz: number;
  durationSec: number;
  velocity?: number;
  harmonyHz?: number;
}

export interface SynthMusicScoreSpec {
  title: string;
  tempoBpm: number;
  mood: string;
  lyrics: string;
  notes: SynthNoteEvent[];
}

export interface StoryboardScene {
  caption: string;
  focal: "orb" | "horizon" | "waves" | "grid" | "prism";
  motion: "zoom_in" | "pan_right" | "orbit" | "rise";
  accentColor: string;
}

export interface SynthStoryboardSpec {
  title: string;
  bgStart: string;
  bgEnd: string;
  accentColor: string;
  durationSec: number;
  scenes: StoryboardScene[];
}

const ASPECT_DIMENSIONS: Record<string, { w: number; h: number }> = {
  "1:1": { w: 1024, h: 1024 },
  "16:9": { w: 1280, h: 720 },
  "9:16": { w: 720, h: 1280 },
  "4:3": { w: 1024, h: 768 },
  "3:4": { w: 768, h: 1024 },
  "3:2": { w: 1200, h: 800 },
  "2:3": { w: 800, h: 1200 },
  "21:9": { w: 1470, h: 630 },
};

function escapeXml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildProceduralFallbackSvg(aspectRatio: string, prompt: string): string {
  const dims = ASPECT_DIMENSIONS[aspectRatio] || ASPECT_DIMENSIONS["1:1"];
  const seed = hashSeed(prompt || "sarvagya");
  const hue1 = seed % 360;
  const hue2 = (hue1 + 48) % 360;
  const hue3 = (hue1 + 190) % 360;
  const shortTitle = escapeXml(prompt.trim().slice(0, 54) || "Creative Synthesis");
  const cx = Math.round(dims.w * 0.5);
  const cy = Math.round(dims.h * 0.44);
  const radius = Math.round(Math.min(dims.w, dims.h) * 0.24);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="hsl(${hue1}, 55%, 14%)"/>
      <stop offset="55%" stop-color="hsl(${hue2}, 62%, 22%)"/>
      <stop offset="100%" stop-color="hsl(${hue3}, 48%, 11%)"/>
    </linearGradient>
    <radialGradient id="sunGlow" cx="50%" cy="44%" r="48%">
      <stop offset="0%" stop-color="hsl(${hue2}, 92%, 72%)" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="hsl(${hue1}, 84%, 56%)" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="hsl(${hue3}, 75%, 30%)" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="mountainGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="hsl(${hue3}, 42%, 18%)"/>
      <stop offset="100%" stop-color="hsl(${hue1}, 50%, 8%)"/>
    </linearGradient>
  </defs>
  <g id="layer-backdrop" data-layer-name="Backdrop Sky">
    <rect width="100%" height="100%" fill="url(#bgGrad)"/>
  </g>
  <g id="layer-atmosphere" data-layer-name="Solar Orb &amp; Glow">
    <circle cx="${cx}" cy="${cy}" r="${Math.round(radius * 1.9)}" fill="url(#sunGlow)"/>
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="hsl(${hue2}, 90%, 70%)" fill-opacity="0.88"/>
  </g>
  <g id="layer-midground" data-layer-name="Horizon Peaks">
    <path d="M0 ${Math.round(dims.h * 0.72)} L${Math.round(dims.w * 0.22)} ${Math.round(dims.h * 0.56)} L${Math.round(dims.w * 0.44)} ${Math.round(dims.h * 0.67)} L${Math.round(dims.w * 0.68)} ${Math.round(dims.h * 0.51)} L${dims.w} ${Math.round(dims.h * 0.68)} L${dims.w} ${dims.h} L0 ${dims.h} Z" fill="url(#mountainGrad)" fill-opacity="0.9"/>
  </g>
  <g id="layer-foreground" data-layer-name="Foreground Wave">
    <path d="M0 ${Math.round(dims.h * 0.8)} Q${Math.round(dims.w * 0.35)} ${Math.round(dims.h * 0.72)} ${Math.round(dims.w * 0.65)} ${Math.round(dims.h * 0.81)} T${dims.w} ${Math.round(dims.h * 0.78)} L${dims.w} ${dims.h} L0 ${dims.h} Z" fill="hsl(${hue1}, 45%, 10%)" fill-opacity="0.85"/>
  </g>
  <g id="layer-caption" data-layer-name="Typography Badge">
    <rect x="${Math.round(dims.w * 0.05)}" y="${Math.round(dims.h * 0.86)}" width="${Math.round(dims.w * 0.9)}" height="${Math.round(dims.h * 0.09)}" rx="14" fill="rgba(15, 23, 42, 0.58)" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
    <text id="svg-caption-title" x="${cx}" y="${Math.round(dims.h * 0.915)}" fill="#f8fafc" font-family="system-ui, -apple-system, sans-serif" font-size="${Math.max(18, Math.round(dims.w * 0.021))}" font-weight="600" text-anchor="middle">${shortTitle}</text>
  </g>
</svg>`;
}

export function sanitizeGeneratedSvg(rawOutput: string, aspectRatio: string, prompt: string): string {
  const dims = ASPECT_DIMENSIONS[aspectRatio] || ASPECT_DIMENSIONS["1:1"];
  const unwrapped = String(rawOutput || "")
    .replace(/^```(?:svg|xml|html)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const svgMatch = unwrapped.match(/<svg[\s\S]*?<\/svg>/i);
  if (!svgMatch) {
    return buildProceduralFallbackSvg(aspectRatio, prompt);
  }

  let svg = svgMatch[0]
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "")
    .replace(/<image\b[^>]*\b(?:href|xlink:href)\s*=\s*(?:"https?:\/\/[^"]*"|'https?:\/\/[^']*')[^>]*\/?>/gi, "");

  if (!/\bxmlns\s*=/.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg xmlns="http://www.w3.org/2000/svg"`);
  }
  if (!/\bviewBox\s*=/.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg viewBox="0 0 ${dims.w} ${dims.h}"`);
  }

  // Verify the sanitized SVG still has meaningful drawable content
  const hasShapes = /<(path|circle|rect|ellipse|polygon|polyline|line|g|text)\b/i.test(svg);
  if (!hasShapes || svg.length < 60) {
    return buildProceduralFallbackSvg(aspectRatio, prompt);
  }
  return svg;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function parseMusicScoreJson(rawText: string, prompt: string): SynthMusicScoreSpec {
  const defaultPentatonic = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0];
  let parsed: any = null;
  try {
    const cleaned = String(rawText || "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) parsed = JSON.parse(objMatch[0]);
  } catch {
    parsed = null;
  }

  const tempoBpm = clamp(Number(parsed?.tempoBpm) || 104, 60, 170);
  const title = typeof parsed?.title === "string" && parsed.title.trim()
    ? parsed.title.trim().slice(0, 80)
    : `Composition: ${prompt.trim().slice(0, 48)}`;
  const mood = typeof parsed?.mood === "string" && parsed.mood.trim()
    ? parsed.mood.trim().slice(0, 40)
    : "Melodic";
  const lyrics = typeof parsed?.lyrics === "string" && parsed.lyrics.trim()
    ? parsed.lyrics.trim()
    : `[Instrumental & Motif]\nInspired by: ${prompt.trim()}\nTempo: ${tempoBpm} BPM · Free-Tier Harmonic Synth`;

  const notes: SynthNoteEvent[] = [];
  if (Array.isArray(parsed?.notes)) {
    for (const item of parsed.notes.slice(0, 48)) {
      const freqHz = Number(item?.freqHz);
      const durationSec = Number(item?.durationSec);
      if (Number.isFinite(freqHz) && freqHz >= 65 && freqHz <= 1760) {
        notes.push({
          freqHz,
          durationSec: clamp(Number.isFinite(durationSec) ? durationSec : 0.42, 0.18, 1.5),
          velocity: clamp(Number(item?.velocity) || 0.72, 0.2, 1.0),
          harmonyHz:
            Number.isFinite(Number(item?.harmonyHz)) && Number(item.harmonyHz) >= 65
              ? Number(item.harmonyHz)
              : freqHz * 0.5,
        });
      }
    }
  }

  if (notes.length < 8) {
    const stepSec = clamp(60 / tempoBpm, 0.32, 0.75);
    const seed = hashSeed(prompt);
    const baseShift = ((seed % 7) - 3) * 0.05;
    for (let i = 0; i < 16; i++) {
      const freq = defaultPentatonic[(i + (seed % 5)) % defaultPentatonic.length] * (1 + baseShift);
      notes.push({
        freqHz: Number(freq.toFixed(2)),
        durationSec: i % 4 === 3 ? stepSec * 1.4 : stepSec,
        velocity: i % 4 === 0 ? 0.85 : 0.65,
        harmonyHz: Number((freq * (i % 4 === 0 ? 0.5 : 0.75)).toFixed(2)),
      });
    }
  }

  return { title, tempoBpm, mood, lyrics, notes };
}

/**
 * Renders a real 16-bit mono PCM WAV buffer (`audio/wav`) with smooth ADSR envelopes
 * and warm harmonic overtones so Free-Tier music synthesis plays natively in HTML5 <audio>.
 */
export function synthesizePcmWavBase64(spec: SynthMusicScoreSpec): string {
  const sampleRate = 22050;
  const maxDurationSec = 14.0;
  const cappedNotes: SynthNoteEvent[] = [];
  let totalSec = 0;
  for (const n of spec.notes) {
    if (totalSec + n.durationSec > maxDurationSec) break;
    cappedNotes.push(n);
    totalSec += n.durationSec;
  }
  while (totalSec < 6.0 && spec.notes.length > 0) {
    for (const n of spec.notes) {
      if (totalSec + n.durationSec > maxDurationSec) break;
      cappedNotes.push(n);
      totalSec += n.durationSec;
    }
  }

  const numSamples = Math.max(sampleRate, Math.floor(totalSec * sampleRate));
  const dataBytes = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  // Standard RIFF/WAVE PCM header
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // PCM subchunk size
  buffer.writeUInt16LE(1, 20); // Linear PCM
  buffer.writeUInt16LE(1, 22); // Mono channel
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // ByteRate = sampleRate * channels * 2
  buffer.writeUInt16LE(2, 32); // BlockAlign
  buffer.writeUInt16LE(16, 34); // BitsPerSample
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);

  let sampleOffset = 0;
  for (const note of cappedNotes) {
    const count = Math.min(numSamples - sampleOffset, Math.floor(note.durationSec * sampleRate));
    if (count <= 0) break;

    const vel = clamp(note.velocity ?? 0.72, 0.2, 1.0);
    const freq = note.freqHz;
    const bassFreq = note.harmonyHz && note.harmonyHz >= 60 ? note.harmonyHz : freq * 0.5;
    const attackSamples = Math.max(1, Math.floor(0.03 * sampleRate));
    const releaseSamples = Math.max(1, Math.floor(Math.min(0.14, note.durationSec * 0.35) * sampleRate));

    for (let i = 0; i < count; i++) {
      const t = i / sampleRate;
      let env = 1.0;
      if (i < attackSamples) {
        env = i / attackSamples;
      } else if (i > count - releaseSamples) {
        env = Math.max(0, (count - i) / releaseSamples);
      } else {
        env = 0.78 + 0.22 * Math.exp(-3.5 * t);
      }

      const lead =
        Math.sin(2 * Math.PI * freq * t) * 0.56 +
        Math.sin(2 * Math.PI * freq * 2 * t) * 0.16 +
        Math.sin(2 * Math.PI * freq * 3 * t) * 0.06;
      const pad = Math.sin(2 * Math.PI * bassFreq * t) * 0.24;
      const sampleFloat = Math.tanh((lead + pad) * env * vel * 0.9);
      const pcm = clamp(Math.round(sampleFloat * 32767), -32768, 32767);
      buffer.writeInt16LE(pcm, 44 + (sampleOffset + i) * 2);
    }

    sampleOffset += count;
  }

  return buffer.toString("base64");
}

export function normalizeStoryboardSpec(
  rawText: string,
  prompt: string,
  aspectRatio: string,
  duration: string
): SynthStoryboardSpec {
  let parsed: any = null;
  try {
    const cleaned = String(rawText || "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) parsed = JSON.parse(objMatch[0]);
  } catch {
    parsed = null;
  }

  const durationSec = duration === "10s" ? 8 : 5;
  const seed = hashSeed(prompt || "sarvagya-video");
  const fallbackHue = seed % 360;
  const validHex = (v: unknown, fallback: string) =>
    typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : fallback;

  const allowedFocals = new Set(["orb", "horizon", "waves", "grid", "prism"]);
  const allowedMotions = new Set(["zoom_in", "pan_right", "orbit", "rise"]);

  const scenes: StoryboardScene[] = Array.isArray(parsed?.scenes)
    ? parsed.scenes
        .slice(0, 4)
        .map((s: any, idx: number): StoryboardScene => ({
          caption:
            typeof s?.caption === "string" && s.caption.trim()
              ? s.caption.trim().slice(0, 90)
              : `${prompt.trim().slice(0, 60)} · Scene ${idx + 1}`,
          focal: allowedFocals.has(s?.focal) ? s.focal : (["horizon", "orb", "waves", "prism"][idx % 4] as any),
          motion: allowedMotions.has(s?.motion) ? s.motion : (["zoom_in", "pan_right", "orbit", "rise"][idx % 4] as any),
          accentColor: validHex(s?.accentColor, `hsl(${(fallbackHue + idx * 45) % 360}, 85%, 62%)`),
        }))
    : [];

  if (scenes.length < 3) {
    const cleanPrompt = prompt.trim().slice(0, 68) || "Visual Motion Sequence";
    return {
      title: cleanPrompt,
      bgStart: "#0b1120",
      bgEnd: "#1e1b4b",
      accentColor: "#38bdf8",
      durationSec,
      scenes: [
        { caption: cleanPrompt, focal: "horizon", motion: "zoom_in", accentColor: "#38bdf8" },
        { caption: "Atmospheric Motion Pass", focal: "orb", motion: "orbit", accentColor: "#a855f7" },
        { caption: `Rendered (${aspectRatio})`, focal: "waves", motion: "pan_right", accentColor: "#10b981" },
      ],
    };
  }

  return {
    title: typeof parsed?.title === "string" && parsed.title.trim() ? parsed.title.trim().slice(0, 72) : prompt.trim().slice(0, 72),
    bgStart: validHex(parsed?.bgStart, "#0b1120"),
    bgEnd: validHex(parsed?.bgEnd, "#1e1b4b"),
    accentColor: validHex(parsed?.accentColor, "#38bdf8"),
    durationSec,
    scenes,
  };
}
