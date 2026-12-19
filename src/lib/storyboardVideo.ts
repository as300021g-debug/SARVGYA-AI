export interface StoryboardSceneInput {
  caption: string;
  focal: "orb" | "horizon" | "waves" | "grid" | "prism";
  motion: "zoom_in" | "pan_right" | "orbit" | "rise";
  accentColor: string;
}

export interface StoryboardSpecInput {
  title: string;
  bgStart: string;
  bgEnd: string;
  accentColor: string;
  durationSec: number;
  scenes: StoryboardSceneInput[];
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/**
 * Renders a Gemini-directed motion storyboard (and optional source image)
 * into a playable WebM video Blob URL using HTML5 Canvas + MediaRecorder.
 */
export async function renderStoryboardToWebm(
  storyboard: StoryboardSpecInput,
  aspectRatio: "16:9" | "9:16" = "16:9",
  sourceImageUrl?: string | null
): Promise<string> {
  const width = aspectRatio === "9:16" ? 450 : 800;
  const height = aspectRatio === "9:16" ? 800 : 450;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx || typeof (canvas as any).captureStream !== "function" || typeof MediaRecorder === "undefined") {
    throw new Error("Browser Canvas MediaRecorder is unavailable for video encoding.");
  }

  const loadedSource = sourceImageUrl ? await loadImageElement(sourceImageUrl) : null;
  const scenes = Array.isArray(storyboard.scenes) && storyboard.scenes.length > 0
    ? storyboard.scenes
    : [
        {
          caption: storyboard.title || "Atmospheric Sequence",
          focal: "orb" as const,
          motion: "orbit" as const,
          accentColor: storyboard.accentColor || "#38bdf8",
        },
      ];

  const renderDurationMs = Math.min(4800, Math.max(3000, (storyboard.durationSec || 5) * 650));

  const mimeCandidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const supportedMime =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

  const stream = (canvas as any).captureStream(24) as MediaStream;
  const recorder = new MediaRecorder(stream, {
    mimeType: supportedMime,
    videoBitsPerSecond: 1_800_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const drawFrame = (progress: number) => {
    const p = Math.max(0, Math.min(1, progress));
    const sceneFloat = p * scenes.length;
    const sceneIdx = Math.min(scenes.length - 1, Math.floor(sceneFloat));
    const sceneProgress = sceneFloat - sceneIdx;
    const scene = scenes[sceneIdx];

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, storyboard.bgStart || "#0b1120");
    bgGrad.addColorStop(1, storyboard.bgEnd || "#1e1b4b");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Source photo animation (Ken Burns pan/zoom if uploaded or animated from Image Studio)
    if (loadedSource) {
      ctx.save();
      const imgAspect = loadedSource.width / Math.max(1, loadedSource.height);
      const canvasAspect = width / height;
      const baseScale = imgAspect > canvasAspect ? height / loadedSource.height : width / loadedSource.width;
      const zoom = 1.04 + 0.12 * p;
      const drawW = loadedSource.width * baseScale * zoom;
      const drawH = loadedSource.height * baseScale * zoom;
      const panX = (width - drawW) * 0.5 + Math.sin(p * Math.PI * 2) * 14;
      const panY = (height - drawH) * 0.5 + Math.cos(p * Math.PI) * 10;
      ctx.globalAlpha = 0.88;
      ctx.drawImage(loadedSource, panX, panY, drawW, drawH);
      ctx.restore();

      const overlay = ctx.createLinearGradient(0, height * 0.45, 0, height);
      overlay.addColorStop(0, "rgba(10, 15, 30, 0.05)");
      overlay.addColorStop(1, "rgba(10, 15, 30, 0.82)");
      ctx.fillStyle = overlay;
      ctx.fillRect(0, 0, width, height);
    } else {
      // Procedural geometric & particle atmosphere
      const accent = scene.accentColor || storyboard.accentColor || "#38bdf8";
      const cx = width * 0.5 + Math.sin(p * Math.PI * 2) * (width * 0.08);
      const cy = height * 0.44 + Math.cos(p * Math.PI * 2) * (height * 0.05);

      const radial = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.min(width, height) * 0.42);
      radial.addColorStop(0, accent);
      radial.addColorStop(0.45, `${accent}55`);
      radial.addColorStop(1, "transparent");
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);

      // Orbiting rings & focal elements
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      for (let r = 0; r < 4; r++) {
        const radius = Math.min(width, height) * (0.14 + r * 0.07) * (0.95 + 0.08 * Math.sin(p * 6 + r));
        ctx.beginPath();
        ctx.arc(cx, cy, radius, p * Math.PI * 2 + r, p * Math.PI * 2 + r + Math.PI * 1.4);
        ctx.stroke();
      }
      ctx.restore();

      // Perspective horizon waves
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 1.5;
      for (let line = 0; line < 5; line++) {
        ctx.beginPath();
        const baseY = height * (0.64 + line * 0.055);
        for (let x = 0; x <= width; x += 24) {
          const waveY =
            baseY +
            Math.sin((x / width) * Math.PI * 4 + p * Math.PI * 4 + line) * (10 + line * 2);
          if (x === 0) ctx.moveTo(x, waveY);
          else ctx.lineTo(x, waveY);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Top badge
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1;
    const badgeText = `SCENE ${sceneIdx + 1}/${scenes.length} · ${(scene.motion || "orbit").replace("_", " ").toUpperCase()}`;
    ctx.font = "600 11px ui-monospace, SFMono-Regular, monospace";
    const badgeW = Math.min(width - 40, ctx.measureText(badgeText).width + 24);
    ctx.beginPath();
    ctx.roundRect(20, 18, badgeW, 24, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText(badgeText, 32, 34);
    ctx.restore();

    // Bottom caption panel
    ctx.save();
    ctx.fillStyle = "rgba(6, 9, 17, 0.78)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.lineWidth = 1;
    const boxH = 82;
    ctx.beginPath();
    ctx.roundRect(20, height - boxH - 18, width - 40, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 17px system-ui, -apple-system, sans-serif";
    const titleLines = wrapLines(ctx, scene.caption || storyboard.title, width - 76);
    titleLines.slice(0, 2).forEach((ln, idx) => {
      ctx.fillText(ln, 38, height - boxH + 10 + idx * 22);
    });

    // Progress bar at bottom of caption panel
    ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
    ctx.fillRect(38, height - 30, width - 76, 4);
    ctx.fillStyle = scene.accentColor || storyboard.accentColor || "#38bdf8";
    ctx.fillRect(38, height - 30, (width - 76) * (0.04 + 0.96 * sceneProgress), 4);
    ctx.restore();
  };

  return await new Promise<string>((resolve, reject) => {
    let finished = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    recorder.onstop = () => {
      if (intervalId) clearInterval(intervalId);
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {}
      if (finished) return;
      finished = true;
      const blob = new Blob(chunks, { type: "video/webm" });
      if (blob.size === 0) {
        reject(new Error("WebM recording produced an empty video buffer."));
        return;
      }
      resolve(URL.createObjectURL(blob));
    };

    recorder.onerror = (err) => {
      if (intervalId) clearInterval(intervalId);
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {}
      if (!finished) {
        finished = true;
        reject(new Error((err as any)?.error?.message || "MediaRecorder encoding error"));
      }
    };

    drawFrame(0);
    recorder.start(200);
    const start = performance.now();
    intervalId = setInterval(() => {
      const elapsed = performance.now() - start;
      const progress = elapsed / renderDurationMs;
      drawFrame(progress);
      if (elapsed >= renderDurationMs) {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }
    }, 42);
  });
}
