// SARVAGYA Real-Time Live Event Listener Worker
// Bundled background worker for uninterrupted event-driven ingestion & tick telemetry

interface EvolutionWorkerScope {
  onmessage: ((e: MessageEvent<{ command?: string }>) => void) | null;
  postMessage: (message: unknown) => void;
}

const workerScope = self as unknown as EvolutionWorkerScope;

let streamTimer: ReturnType<typeof setInterval> | null = null;
let tickCount = 0;

workerScope.onmessage = (e: MessageEvent<{ command?: string }>) => {
  const data = e.data || {};

  if (data.command === "START_STREAM") {
    if (streamTimer) return;
    console.log("[Worker] Real-time background feed listener initialized.");

    streamTimer = setInterval(() => {
      tickCount += 1;
      const ts = Date.now();
      const baseEvent = {
        type: "WORKER_HEARTBEAT",
        status: "HEARTBEAT_ACTIVE",
        timestamp: ts,
        tickIndex: tickCount,
        source: "client_background_worker",
      };
      const measuredBytes = new TextEncoder().encode(JSON.stringify(baseEvent)).length;
      workerScope.postMessage({
        ...baseEvent,
        payloadSize: measuredBytes,
      });
    }, 1000);

    workerScope.postMessage({
      type: "STREAM_STARTED",
      status: "STREAM_STARTED",
      timestamp: Date.now(),
    });
  } else if (data.command === "STOP_STREAM") {
    if (streamTimer) {
      clearInterval(streamTimer);
      streamTimer = null;
    }
    console.log("[Worker] Real-time background feed listener paused.");
    workerScope.postMessage({
      type: "STREAM_STOPPED",
      status: "STREAM_STOPPED",
      timestamp: Date.now(),
    });
  }
};
