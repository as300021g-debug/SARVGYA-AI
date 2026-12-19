import test from "node:test";
import assert from "node:assert/strict";
import {
  ensureLayeredSvg,
  extractSvgLayers,
  extractSvgTextNodes,
  moveSvgLayer,
  recolorSvgLayer,
  toggleSvgLayerVisibility,
  updateSvgTextNode,
} from "./svgLayerEditor.ts";

const SAMPLE_LAYERED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="bg"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient>
  </defs>
  <g id="layer-bg" data-layer-name="Background">
    <rect width="800" height="600" fill="url(#bg)"/>
  </g>
  <g id="layer-shapes" data-layer-name="Midground Shapes">
    <circle cx="400" cy="280" r="90" fill="#38bdf8"/>
  </g>
  <g id="layer-label" data-layer-name="Title Text">
    <text id="headline" x="400" y="540" fill="#f8fafc">SARVAGYA STUDIO</text>
  </g>
</svg>`;

test("extractSvgLayers discovers all top-level groups with labels and visibility", () => {
  const layers = extractSvgLayers(SAMPLE_LAYERED_SVG);
  assert.equal(layers.length, 3);
  assert.deepEqual(
    layers.map((l) => ({ id: l.id, label: l.label, visible: l.visible })),
    [
      { id: "layer-bg", label: "Background", visible: true },
      { id: "layer-shapes", label: "Midground Shapes", visible: true },
      { id: "layer-label", label: "Title Text", visible: true },
    ]
  );
  assert.equal(layers[1].primaryColor, "#38bdf8");
});

test("toggleSvgLayerVisibility hides and restores a specific layer", () => {
  const hidden = toggleSvgLayerVisibility(SAMPLE_LAYERED_SVG, "layer-shapes");
  const layersAfterHide = extractSvgLayers(hidden);
  assert.equal(layersAfterHide[1].visible, false);
  assert.equal(layersAfterHide[0].visible, true);

  const restored = toggleSvgLayerVisibility(hidden, "layer-shapes");
  const layersAfterRestore = extractSvgLayers(restored);
  assert.equal(layersAfterRestore[1].visible, true);
});

test("moveSvgLayer swaps group order cleanly while preserving defs", () => {
  const moved = moveSvgLayer(SAMPLE_LAYERED_SVG, "layer-shapes", "up");
  const layers = extractSvgLayers(moved);
  assert.deepEqual(
    layers.map((l) => l.id),
    ["layer-shapes", "layer-bg", "layer-label"]
  );
  assert.ok(moved.includes('<linearGradient id="bg">'));
});

test("recolorSvgLayer updates non-gradient fills in the targeted group only", () => {
  const recolored = recolorSvgLayer(SAMPLE_LAYERED_SVG, "layer-shapes", "#ec4899");
  assert.ok(recolored.includes('fill="#ec4899"'));
  assert.ok(recolored.includes('fill="url(#bg)"'));
  assert.ok(recolored.includes('fill="#f8fafc"'));
});

test("extractSvgTextNodes and updateSvgTextNode safely encode XML entities", () => {
  const nodes = extractSvgTextNodes(SAMPLE_LAYERED_SVG);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].text, "SARVAGYA STUDIO");

  const updated = updateSvgTextNode(SAMPLE_LAYERED_SVG, 0, "A & B <Live>");
  assert.ok(updated.includes("A &amp; B &lt;Live&gt;"));
  const afterNodes = extractSvgTextNodes(updated);
  assert.equal(afterNodes[0].text, "A & B <Live>");
});

test("ensureLayeredSvg wraps raw ungrouped primitives into an editable layer", () => {
  const flatSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#22d3ee"/></svg>`;
  const layered = ensureLayeredSvg(flatSvg);
  const layers = extractSvgLayers(layered);
  assert.equal(layers.length, 1);
  assert.equal(layers[0].id, "layer-1");
});
