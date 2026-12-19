// ============================================================================
// SARVAGYA AI — Pure Video Interaction Asset & Parameter Helpers
// Decouples Gemini Omni 1.2 Flash output extraction, validation, and
// authenticated server-side Files API byte resolution.
// ============================================================================

export interface ExtractedVideoAsset {
  data?: string;
  uri?: string;
  mimeType: string;
}

export function extractVideoInteractionAsset(interaction: any): ExtractedVideoAsset | null {
  if (interaction?.output_video && (interaction.output_video.data || interaction.output_video.uri)) {
    return {
      data: interaction.output_video.data ? String(interaction.output_video.data) : undefined,
      uri: interaction.output_video.uri ? String(interaction.output_video.uri) : undefined,
      mimeType: String(interaction.output_video.mime_type || "video/mp4"),
    };
  }
  if (Array.isArray(interaction?.outputs)) {
    const out = interaction.outputs.find((o: any) => o?.type === "video" && (o?.data || o?.uri));
    if (out) {
      return {
        data: out.data ? String(out.data) : undefined,
        uri: out.uri ? String(out.uri) : undefined,
        mimeType: String(out.mime_type || "video/mp4"),
      };
    }
  }
  if (Array.isArray(interaction?.steps)) {
    for (const step of interaction.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        const found = step.content.find((c: any) => c?.type === "video" && (c?.data || c?.uri));
        if (found) {
          return {
            data: found.data ? String(found.data) : undefined,
            uri: found.uri ? String(found.uri) : undefined,
            mimeType: String(found.mime_type || "video/mp4"),
          };
        }
      }
    }
  }
  return null;
}

export function normalizeVideoAspectRatio(raw?: unknown): "16:9" | "9:16" {
  return String(raw || "").trim() === "9:16" ? "9:16" : "16:9";
}

export function normalizeVideoDuration(raw?: unknown): string {
  const s = String(raw || "5s").trim().toLowerCase();
  const match = s.match(/^(\d+)s?$/);
  if (!match) return "5s";
  const secs = Math.max(3, Math.min(15, Number(match[1])));
  return `${secs}s`;
}

export function normalizeVideoResolution(raw?: unknown): "360p" | "720p" | "1080p" | "4k" {
  const r = String(raw || "720p").trim().toLowerCase();
  if (r === "360p" || r === "720p" || r === "1080p" || r === "4k") return r;
  return "720p";
}

/**
 * If Omni Flash returns a Files API `uri` without inline `data`, fetch it
 * server-side using the Gemini API key so the browser never needs credentials
 * or sees raw Google Files endpoints fail CORS/403.
 */
export async function resolveVideoAssetToBase64(
  asset: ExtractedVideoAsset | null,
  apiKey: string
): Promise<{ videoBase64?: string; mimeType: string }> {
  if (!asset) return { mimeType: "video/mp4" };
  if (asset.data) {
    return { videoBase64: asset.data, mimeType: asset.mimeType || "video/mp4" };
  }
  if (asset.uri && apiKey && /^https:\/\/generativelanguage\.googleapis\.com\//i.test(asset.uri)) {
    try {
      const resp = await fetch(asset.uri, {
        headers: {
          "x-goog-api-key": apiKey,
          "User-Agent": "aistudio-build",
        },
        signal: AbortSignal.timeout(25_000),
      });
      if (resp.ok) {
        const arrBuf = await resp.arrayBuffer();
        if (arrBuf.byteLength > 0) {
          const contentType = resp.headers.get("content-type") || asset.mimeType || "video/mp4";
          return {
            videoBase64: Buffer.from(arrBuf).toString("base64"),
            mimeType: contentType.split(";")[0].trim() || "video/mp4",
          };
        }
      }
    } catch {
      // Fall through cleanly if download timed out
    }
  }
  return { mimeType: asset.mimeType || "video/mp4" };
}
