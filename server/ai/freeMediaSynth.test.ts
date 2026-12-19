import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeStoryboardSpec,
  parseMusicScoreJson,
  sanitizeGeneratedSvg,
  synthesizePcmWavBase64,
} from "./freeMediaSynth.ts";

describe("freeMediaSynth pure helpers", () => {
  it("sanitizes unsafe scripts and attributes from generated SVG while preserving valid vector art", () => {
    const unsafe =
      '```svg\n<svg onclick="alert(1)" viewBox="0 0 1280 720"><script>evil()</script><rect width="1280" height="720" fill="#0f172a"/><circle cx="640" cy="360" r="140" fill="#38bdf8"/></svg>\n```';
    const clean = sanitizeGeneratedSvg(unsafe, "16:9", "Futuristic horizon");
    assert.equal(clean.includes("<script"), false);
    assert.equal(clean.includes("onclick"), false);
    assert.equal(clean.includes('xmlns="http://www.w3.org/2000/svg"'), true);
    assert.equal(clean.includes("<circle"), true);
  });

  it("falls back to crisp procedural SVG when output contains no valid SVG shapes", () => {
    const fallback = sanitizeGeneratedSvg("sorry cannot do that", "1:1", "Neon solar mountain");
    assert.equal(fallback.startsWith("<svg"), true);
    assert.equal(fallback.includes('viewBox="0 0 1024 1024"'), true);
    assert.equal(fallback.includes("Neon solar mountain"), true);
  });

  it("parses music JSON and synthesizes a valid RIFF/WAVE 16-bit PCM WAV buffer", () => {
    const spec = parseMusicScoreJson(
      JSON.stringify({
        title: "Cyber Synth",
        tempoBpm: 120,
        mood: "Energetic",
        lyrics: "Neon lights across the skyline",
        notes: [
          { freqHz: 261.63, durationSec: 0.5, velocity: 0.8 },
          { freqHz: 329.63, durationSec: 0.5, velocity: 0.8 },
        ],
      }),
      "Cyberpunk synthwave"
    );
    assert.equal(spec.title, "Cyber Synth");
    assert.ok(spec.notes.length >= 8);

    const b64 = synthesizePcmWavBase64(spec);
    const buf = Buffer.from(b64, "base64");
    assert.equal(buf.toString("ascii", 0, 4), "RIFF");
    assert.equal(buf.toString("ascii", 8, 12), "WAVE");
    assert.equal(buf.toString("ascii", 12, 16), "fmt ");
    assert.equal(buf.toString("ascii", 36, 40), "data");
    assert.ok(buf.length > 44 + 22050 * 4);
  });

  it("normalizes video storyboard specs cleanly", () => {
    const spec = normalizeStoryboardSpec("invalid json", "Ocean sunrise drone shot", "16:9", "10s");
    assert.equal(spec.durationSec, 8);
    assert.equal(spec.scenes.length, 3);
    assert.equal(spec.scenes[0].caption.includes("Ocean sunrise"), true);
  });
});
