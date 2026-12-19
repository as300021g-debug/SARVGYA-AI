import React, { useEffect, useRef, useState } from "react";
import { GoogleGenAI } from "@google/genai";
import {
  Globe,
  Play,
  Square,
  Send,
  Upload,
  X,
  AlertTriangle,
  Gamepad2,
  Timer,
  Compass,
  Loader2,
} from "lucide-react";

type GenieMoveInput =
  | "key_w"
  | "key_a"
  | "key_s"
  | "key_d"
  | "arrow_up"
  | "arrow_down"
  | "arrow_left"
  | "arrow_right";

const KEY_TO_GENIE_INPUT: Record<string, GenieMoveInput> = {
  KeyW: "key_w",
  KeyA: "key_a",
  KeyS: "key_s",
  KeyD: "key_d",
  ArrowUp: "arrow_up",
  ArrowDown: "arrow_down",
  ArrowLeft: "arrow_left",
  ArrowRight: "arrow_right",
};

const QUICK_STEER_PROMPTS: Record<string, string> = {
  KeyE: "Inspect and interact cleanly with the nearest illuminated structure ahead.",
  KeyQ: "Bank smoothly to the left while scanning across the horizon.",
  KeyR: "Ascend steadily above the terrain for a panoramic aerial vantage.",
  Space: "Boost forward smoothly with continuous fluid propulsion.",
};

async function compressReferenceImageTo16x9Jpeg(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read reference image"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Invalid image file"));
    el.src = dataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  const srcRatio = img.width / Math.max(1, img.height);
  const dstRatio = 16 / 9;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (srcRatio > dstRatio) {
    sw = img.height * dstRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / dstRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 640, 360);

  // Stay safely under Genie 4 WebRTC DataChannel 48 KB raw JPEG limit
  for (const quality of [0.75, 0.58, 0.42]) {
    const jpegUrl = canvas.toDataURL("image/jpeg", quality);
    const b64 = jpegUrl.split(",")[1] || "";
    const byteSize = Math.floor((b64.length * 3) / 4);
    if (byteSize <= 42_000) {
      return b64;
    }
  }
  return (canvas.toDataURL("image/jpeg", 0.32).split(",")[1] || "");
}

export const GenieWorldStudio: React.FC = () => {
  const [worldPrompt, setWorldPrompt] = useState(
    "First-person continuous flight POV gliding low through a misty bioluminescent canyon beside cascading waterfalls, smooth physical wind and water Foley."
  );
  const [steerInput, setSteerInput] = useState("");
  const [refImagePreview, setRefImagePreview] = useState<string | null>(null);
  const [refImageB64, setRefImageB64] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "completed" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(120);
  const [activeKeyLabel, setActiveKeyLabel] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<any>(null);
  const pressedKeysRef = useRef<Set<GenieMoveInput>>(new Set());
  const steerCooldownUntilRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  const teardownSession = async () => {
    const active = sessionRef.current;
    sessionRef.current = null;
    pressedKeysRef.current.clear();
    if (!active) return;
    try {
      await active.complete?.();
    } catch {
      try {
        active.detach?.();
      } catch {}
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void teardownSession();
    };
  }, []);

  useEffect(() => {
    if (status !== "live") return;
    setSecondsRemaining(120);
    const timer = window.setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  const sendMovementKey = async (action: "key_down" | "key_up", input: GenieMoveInput) => {
    const sess = sessionRef.current;
    if (!sess) return;
    try {
      await sess.send({ event_type: "user_action", action, input });
    } catch {}
  };

  const steerWorld = async (text: string) => {
    const sess = sessionRef.current;
    const clean = text.trim();
    if (!sess || !clean) return;
    if (Date.now() < steerCooldownUntilRef.current) return;
    steerCooldownUntilRef.current = Date.now() + 2000;
    try {
      for (let i = 0; i < 10; i++) {
        if (!sessionRef.current || !mountedRef.current) break;
        await sess.send(clean);
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch {}
  };

  // Real-time WASD / Arrow movement & Space/E/Q/R steering while Genie session is live
  useEffect(() => {
    if (status !== "live") return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      const mapped = KEY_TO_GENIE_INPUT[e.code];
      if (mapped) {
        e.preventDefault();
        if (e.repeat || pressedKeysRef.current.has(mapped)) return;
        pressedKeysRef.current.add(mapped);
        setActiveKeyLabel(mapped.toUpperCase());
        void sendMovementKey("key_down", mapped);
        return;
      }

      const steerPrompt = QUICK_STEER_PROMPTS[e.code];
      if (steerPrompt) {
        e.preventDefault();
        if (e.repeat) return;
        setActiveKeyLabel(e.code.toUpperCase());
        void steerWorld(steerPrompt);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const mapped = KEY_TO_GENIE_INPUT[e.code];
      if (!mapped) return;
      if (!pressedKeysRef.current.has(mapped)) return;
      pressedKeysRef.current.delete(mapped);
      setActiveKeyLabel(null);
      void sendMovementKey("key_up", mapped);
    };

    const handleBlur = () => {
      for (const k of Array.from(pressedKeysRef.current)) {
        void sendMovementKey("key_up", k);
      }
      pressedKeysRef.current.clear();
      setActiveKeyLabel(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [status]);

  const handleLaunchWorld = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!worldPrompt.trim() || status === "connecting") return;

    await teardownSession();
    setStatus("connecting");
    setErrorMsg(null);
    setInteractionId(null);

    try {
      const tokenRes = await fetch("/api/genie/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.authToken || !tokenData.interactionId) {
        throw new Error(
          tokenData.error ||
            `Genie 4 session provisioning failed (HTTP ${tokenRes.status}). Paid GEMINI_API_KEY access is required.`
        );
      }

      setInteractionId(tokenData.interactionId);

      const clientAi = new GoogleGenAI({
        apiKey: tokenData.authToken,
        apiVersion: "v1beta",
      });

      const session = await (clientAi as any).interactions.connect(tokenData.interactionId, {
        transport: "webrtc",
      });

      if (!mountedRef.current) {
        await session.complete?.().catch(() => session.detach?.());
        return;
      }

      sessionRef.current = session;
      if (videoRef.current) {
        session.transport.setVideoElement(videoRef.current);
      }

      // Drain server events continuously
      void (async () => {
        try {
          for await (const event of session.receive()) {
            if (!mountedRef.current) break;
            if (event.event_type === "error") {
              setErrorMsg(event.error?.message || "Genie 4 stream returned a runtime error.");
              setStatus("error");
            } else if (event.event_type === "interaction.completed") {
              setStatus("completed");
              sessionRef.current = null;
            }
          }
        } catch (err: any) {
          if (mountedRef.current) {
            setErrorMsg(err?.message || "Genie 4 WebRTC event stream closed with an error.");
            setStatus("error");
          }
        }
      })();

      const setupPayload: Record<string, any> = {
        event_type: "world_setup",
        world_prompt: { text: worldPrompt.trim() },
      };
      if (refImageB64) {
        setupPayload.reference_image = {
          mime_type: "image/jpeg",
          data: refImageB64,
        };
      }

      await session.send(setupPayload);
      if (mountedRef.current) {
        setStatus("live");
      }
    } catch (err: any) {
      await teardownSession();
      if (mountedRef.current) {
        setStatus("error");
        setErrorMsg(err?.message || "Failed to connect Genie 4 live WebRTC world.");
      }
    }
  };

  const handleStopWorld = async () => {
    await teardownSession();
    setStatus("completed");
  };

  const handleRefImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const b64 = await compressReferenceImageTo16x9Jpeg(file);
      setRefImageB64(b64);
      setRefImagePreview(`data:image/jpeg;base64,${b64}`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to encode 16:9 reference image.");
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              Genie 4 Real-Time Interactive World
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Live WebRTC 720p @ 24fps + 48kHz audio via models/genie-4 (ephemeral server token, 120s max).
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
              status === "live"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : status === "error"
                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700"
            }`}
          >
            {status.toUpperCase()}
          </span>
        </div>

        <form onSubmit={handleLaunchWorld} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              First-Person World Seed Prompt
            </label>
            <textarea
              rows={4}
              value={worldPrompt}
              onChange={(e) => setWorldPrompt(e.target.value)}
              disabled={status === "live" || status === "connecting"}
              placeholder="Describe a continuous first-person POV environment..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500 disabled:opacity-60"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Optional 16:9 Seed Image (&lt;45 KB WebRTC JPEG)
              </span>
              {refImagePreview && (
                <button
                  type="button"
                  onClick={() => {
                    setRefImagePreview(null);
                    setRefImageB64(null);
                  }}
                  className="text-rose-500 hover:underline text-[11px] flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" /> Clear
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleRefImagePick}
              className="hidden"
            />
            {refImagePreview ? (
              <img
                src={refImagePreview}
                alt="16:9 seed"
                className="w-full h-24 object-cover rounded-lg border border-cyan-500/40"
              />
            ) : (
              <button
                type="button"
                disabled={status === "live" || status === "connecting"}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:border-cyan-500/60 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Seed Scene Image
              </button>
            )}
          </div>

          <div className="flex gap-2">
            {status === "live" || status === "connecting" ? (
              <button
                type="button"
                onClick={handleStopWorld}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                Complete &amp; Stop World
              </button>
            ) : (
              <button
                type="submit"
                disabled={!worldPrompt.trim()}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                Launch Genie 4 Live World
              </button>
            )}
          </div>
        </form>

        {status === "live" && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Gamepad2 className="w-3.5 h-3.5 text-cyan-500" />
                WASD + Arrows Move • Space/E/Q/R Steer
              </span>
              {activeKeyLabel && (
                <span className="font-mono text-cyan-600 dark:text-cyan-400">{activeKeyLabel}</span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={steerInput}
                onChange={(e) => setSteerInput(e.target.value)}
                placeholder="Steer live world (e.g., Dive toward neon towers)..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  const txt = steerInput;
                  setSteerInput("");
                  void steerWorld(txt);
                }}
                className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Send className="w-3 h-3" /> Steer
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">Genie 4 Live Connection Notice</div>
              <div>{errorMsg}</div>
            </div>
          </div>
        )}
      </div>

      <div className="lg:col-span-7 bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden flex flex-col min-h-[420px]">
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-300">
          <div className="flex items-center gap-2">
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>WebRTC Viewport (720p · 24 fps · 48 kHz)</span>
          </div>
          <div className="flex items-center gap-3">
            {interactionId && <span className="text-slate-400">ID: {interactionId.slice(0, 14)}…</span>}
            {status === "live" && (
              <span className="flex items-center gap-1 text-amber-400">
                <Timer className="w-3.5 h-3.5" />
                {secondsRemaining}s / 120s
              </span>
            )}
          </div>
        </div>

        <div className="relative flex-1 flex items-center justify-center bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full h-full max-h-[480px] object-contain"
          />
          {status !== "live" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
              {status === "connecting" ? (
                <>
                  <Loader2 className="w-9 h-9 text-cyan-400 animate-spin mb-2" />
                  <p className="text-xs font-semibold text-slate-200">
                    Minting ephemeral token &amp; establishing Genie 4 WebRTC stream…
                  </p>
                </>
              ) : (
                <>
                  <Globe className="w-10 h-10 text-slate-600 mb-2" />
                  <p className="text-xs font-semibold text-slate-300">
                    Real-Time Interactive World Stream
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-md mt-1">
                    Requires an active server API key with paid-tier access to models/genie-4.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
