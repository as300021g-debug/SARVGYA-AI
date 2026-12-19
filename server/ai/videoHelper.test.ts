import test from "node:test";
import assert from "node:assert/strict";
import {
  extractVideoInteractionAsset,
  normalizeVideoAspectRatio,
  normalizeVideoDuration,
  normalizeVideoResolution,
} from "./videoHelper.ts";

test("extractVideoInteractionAsset supports output_video, outputs[], and steps[] shapes", () => {
  const fromOutputVideo = extractVideoInteractionAsset({
    output_video: { data: "abc123", mime_type: "video/mp4" },
  });
  assert.deepEqual(fromOutputVideo, { data: "abc123", uri: undefined, mimeType: "video/mp4" });

  const fromOutputs = extractVideoInteractionAsset({
    outputs: [{ type: "video", uri: "https://generativelanguage.googleapis.com/v1beta/files/v1" }],
  });
  assert.deepEqual(fromOutputs, {
    data: undefined,
    uri: "https://generativelanguage.googleapis.com/v1beta/files/v1",
    mimeType: "video/mp4",
  });

  const fromSteps = extractVideoInteractionAsset({
    steps: [
      {
        type: "model_output",
        content: [{ type: "video", data: "stepdata", mime_type: "video/webm" }],
      },
    ],
  });
  assert.deepEqual(fromSteps, { data: "stepdata", uri: undefined, mimeType: "video/webm" });
  assert.equal(extractVideoInteractionAsset({}), null);
});

test("video parameter normalizers enforce valid Omni Flash ranges", () => {
  assert.equal(normalizeVideoAspectRatio("9:16"), "9:16");
  assert.equal(normalizeVideoAspectRatio("4:3"), "16:9");
  assert.equal(normalizeVideoDuration("2s"), "3s");
  assert.equal(normalizeVideoDuration("10s"), "10s");
  assert.equal(normalizeVideoDuration("22s"), "15s");
  assert.equal(normalizeVideoResolution("4K"), "4k");
  assert.equal(normalizeVideoResolution("8k"), "720p");
});
