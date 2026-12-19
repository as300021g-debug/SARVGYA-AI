import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isSvgDataUrl,
  extractSvgMarkupFromDataUrl,
  parseSvgDimensions,
} from "./mediaDownload.ts";

describe("mediaDownload SVG parsing utilities", () => {
  it("detects SVG data URLs regardless of encoding format", () => {
    assert.equal(isSvgDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="), true);
    assert.equal(isSvgDataUrl("data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E"), true);
    assert.equal(isSvgDataUrl("data:image/png;base64,iVBORw0KGgo="), false);
    assert.equal(isSvgDataUrl("https://example.com/image.svg"), false);
  });

  it("extracts valid SVG markup from base64 and URL-encoded data URLs", () => {
    const svg = `<svg viewBox="0 0 800 600"><circle cx="400" cy="300" r="120"/></svg>`;
    const base64Url = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
    const plainUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

    assert.equal(extractSvgMarkupFromDataUrl(base64Url), svg);
    assert.equal(extractSvgMarkupFromDataUrl(plainUrl), svg);
    assert.equal(extractSvgMarkupFromDataUrl("data:image/png;base64,AAAA"), null);
  });

  it("parses dimensions from viewBox, explicit attributes, and enforces bounds", () => {
    assert.deepEqual(parseSvgDimensions(`<svg viewBox="0 0 1280 720"></svg>`), {
      width: 1280,
      height: 720,
    });
    assert.deepEqual(parseSvgDimensions(`<svg width="640px" height="480px"></svg>`), {
      width: 640,
      height: 480,
    });
    assert.deepEqual(parseSvgDimensions(`<svg viewBox="0 0 100 9000"></svg>`), {
      width: 256,
      height: 2560,
    });
    assert.deepEqual(parseSvgDimensions(`<svg></svg>`), {
      width: 1024,
      height: 1024,
    });
  });
});
