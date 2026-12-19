// ============================================================================
// SARVAGYA AI — MODEL CONTEXT PROTOCOL (MCP) SERVER GATEWAY
// (`src/server/mcpServer.ts`) — Standardized Tool & Resource Registry
// ============================================================================

import os from "os";
import fs from "fs";
import path from "path";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  fetchLiveEarthquakes,
  fetchNasaNaturalEvents,
  fetchUpcomingSpaceLaunches,
} from "./worldTelemetry.ts";
import { getMcpServerForUser } from "../../server/ai/mcp/MCPServer.ts";
import { executeGroundedQuery } from "../../server/services/liveWebGrounding.ts";
import {
  getLiveISSTelemetry,
  getLiveOpenMeteoWeather,
  getLiveStockOHLCV,
  searchLiveFlightTelemetry,
} from "../../server/services/liveTransitProvider.ts";
import { fetchGoogleNewsRss, fetchLiveWeather } from "../../server/services/telemetryFetcher.ts";
import { getSanitizedGeminiApiKey, isLikelyValidApiKey } from "../../server/ai/quotaGuard.ts";
import { fetchUrlSafely } from "./ecosystemBridge.ts";

export interface McpToolDefinition {
  name: string;
  description: string;
  category?: string;
  inputSchema: {
    type: string;
    properties: Record<string, any>;
    required?: string[];
  };
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  mimeType: string;
  description: string;
}

export interface OnDeviceHardwareStatus {
  telemetrySource: "HOST_OS_RUNTIME";
  computeUnit: {
    type: string;
    model: string;
    arch: string;
    cpuCores: number;
    loadAvg1m: number;
    vramTotalGB: number | null;
    vramUsedGB: number | null;
    gpuLoadPercent: number | null;
    tensorOpsActive: boolean;
    gpuTelemetryNote: string;
  };
  memoryAndStorage: {
    totalRamGB: number;
    usedRamGB: number;
    processRssMB: number;
    nvmeStorageTotalTB: number | null;
    nvmeStorageFreeTB: number | null;
    vectorDbEngine: string;
    checkpointStorageUsedMB: number;
  };
  powerAndThermals: {
    upsStatus: string;
    upsBatteryPercent: number | null;
    coolingMethod: string;
    coreTempCelsius: number | null;
    uptimeHours: number;
  };
  runtimeEngines: {
    primarySearchEngine: {
      name: string;
      status: "CONFIGURED_READY" | "MISSING_API_KEY";
      loadedModel: string;
      searchGroundingEnabled: boolean;
    };
    deepWebEngine: {
      name: string;
      status: "CONFIGURED_READY" | "MISSING_API_KEY";
      loadedModel: string;
      urlContextEnabled: boolean;
    };
    onlineRuntime: {
      name: string;
      status: "CONFIGURED_READY" | "MISSING_API_KEY";
      loadedModel: string;
      searchGroundingEnabled: boolean;
    };
    activeRoutingMode: string;
  };
}

export class SarvagyaMcpGateway {
  private ai: GoogleGenAI;

  constructor(apiKey?: string) {
    this.ai = new GoogleGenAI({
      apiKey: getSanitizedGeminiApiKey(apiKey),
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  // 1. List Available MCP Tools
  public listTools(): McpToolDefinition[] {
    return [
      {
        name: "get_world_seismic_pulse",
        description: "Retrieve live global earthquake telemetry from USGS feed (Magnitude 2.5+).",
        category: "telemetry",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_nasa_natural_disasters",
        description: "Retrieve live active wildfires, volcanic eruptions, and severe storms from NASA EONET v3.",
        category: "telemetry",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_upcoming_rocket_launches",
        description: "Fetch scheduled orbital rocket launches from Space Devs Launch Library 2.",
        category: "space",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "execute_grounded_query",
        description: "Run a live web-grounded search query using Gemini and live Google Search.",
        category: "research",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "The research question or search query." },
          },
          required: ["query"],
        },
      },
      {
        name: "fetch_live_weather",
        description: "Fetch real-time meteorological telemetry from Open-Meteo for any city or coordinates.",
        category: "telemetry",
        inputSchema: {
          type: "object",
          properties: {
            location: { type: "string", description: "City or place name (e.g. 'New Delhi', 'Tokyo')" },
            lat: { type: "number", description: "Optional latitude if querying by coordinates" },
            lon: { type: "number", description: "Optional longitude if querying by coordinates" },
          },
        },
      },
      {
        name: "fetch_live_stock_quote",
        description: "Retrieve live market quote and recent intraday OHLCV candles from Yahoo Finance.",
        category: "finance",
        inputSchema: {
          type: "object",
          properties: {
            symbol: { type: "string", description: "Ticker symbol (e.g. 'NVDA', 'AAPL', 'RELIANCE.NS')" },
          },
          required: ["symbol"],
        },
      },
      {
        name: "fetch_live_flight_radar",
        description: "Query live ADS-B Mode-S transponder airspace telemetry (adsb.fi / adsb.lol / OpenSky).",
        category: "aviation",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Flight callsign or carrier/corridor query (e.g. 'AIC101' or 'Delhi')" },
          },
        },
      },
      {
        name: "fetch_live_news",
        description: "Retrieve current verified headlines and source URIs from live Google News RSS.",
        category: "news",
        inputSchema: {
          type: "object",
          properties: {
            topic: { type: "string", description: "Topic or search keywords (e.g. 'AI technology')" },
          },
          required: ["topic"],
        },
      },
      {
        name: "extract_live_webpage",
        description: "SSRF-hardened live webpage fetcher extracting clean title, timestamps, and text from public HTTPS/HTTP URLs.",
        category: "research",
        inputSchema: {
          type: "object",
          properties: {
            url: { type: "string", description: "Public http/https URL to inspect safely" },
          },
          required: ["url"],
        },
      },
      {
        name: "get_iss_live_position",
        description: "Fetch real-time International Space Station orbital coordinates, altitude, and velocity.",
        category: "space",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "stractiai_screen_automation",
        description:
          "StractiAI vision-based automation engine. Analyzes the game screen via computer vision, detects UI elements, enemies, items, and executes mouse/keyboard macros without human intervention.",
        category: "game_automation",
        inputSchema: {
          type: "object",
          properties: {
            gameTitle: { type: "string", description: "Name of the game being automated" },
            actionGoal: { type: "string", description: "Goal e.g. farm_xp, clear_dungeon, auto_dodge, collect_items" },
            screenResolution: { type: "string", description: "Resolution e.g. 1920x1080" },
            autoLoop: { type: "boolean", description: "Whether to continuously execute the automation loop" },
          },
          required: ["gameTitle", "actionGoal"],
        },
      },
      {
        name: "botplayers_rl_agent",
        description:
          "BotPlayers modular AI framework. Employs reinforcement learning (PPO / DQN) to learn gameplay policies, maximize rewards, grind levels, and adapt to changing game mechanics.",
        category: "reinforcement_learning",
        inputSchema: {
          type: "object",
          properties: {
            gameGenre: { type: "string", enum: ["rpg", "strategy", "arcade", "platformer"] },
            policyType: { type: "string", enum: ["PPO", "DQN", "Q_LEARNING", "HYBRID_HEURISTIC"] },
            trainingSteps: { type: "number", description: "Number of RL iteration cycles" },
            rewardTarget: { type: "string", description: "Objective function target" },
          },
          required: ["gameGenre", "policyType"],
        },
      },
      {
        name: "sima_3d_multiworld_agent",
        description:
          "Google DeepMind's SIMA agent. Interprets natural language instructions in 3D virtual environments, executing spatial navigation, object interaction, and obstacle traversal using visual input.",
        category: "vision_agent",
        inputSchema: {
          type: "object",
          properties: {
            instruction: {
              type: "string",
              description: "Natural language instruction e.g. 'Explore the ruins, collect the golden artifact, and return to base'",
            },
            environmentType: {
              type: "string",
              description: "3D virtual environment identifier e.g. sci_fi_planet, procedural_voxel, ancient_ruins",
            },
            visualFeedbackOnly: { type: "boolean", description: "Strictly use visual frames without game state memory" },
          },
          required: ["instruction"],
        },
      },
      {
        name: "rpa_ticket_booking_bot",
        description:
          "Automated web-automation & RPA tool for booking tickets. Scans availability, auto-fills passenger forms, selects seats/dates, and pauses at the Human-in-the-Loop OTP payment security gate.",
        category: "ticket_rpa",
        inputSchema: {
          type: "object",
          properties: {
            provider: { type: "string", enum: ["IRCTC_RAILWAYS", "AIRLINE_GDS", "EVENT_CINEMA"] },
            origin: { type: "string" },
            destination: { type: "string" },
            travelDate: { type: "string" },
            passengerName: { type: "string" },
            preferredSeat: { type: "string", enum: ["WINDOW", "AISLE", "LOWER_BERTH", "EXECUTIVE"] },
            adultApprovalConfirmed: { type: "boolean" },
          },
          required: ["provider", "destination", "travelDate"],
        },
      },
    ];
  }

  // 2. List Available MCP Resources
  public listResources(): McpResourceDefinition[] {
    return [
      {
        uri: "sarvagyai://telemetry/seismic",
        name: "Live USGS Seismic Feed",
        mimeType: "application/json",
        description: "Real-time earthquake coordinates and magnitudes.",
      },
      {
        uri: "sarvagyai://telemetry/space",
        name: "Active Space & Launch Telemetry",
        mimeType: "application/json",
        description: "Upcoming orbital launches and ISS tracking.",
      },
      {
        uri: "sarvagyai://system/hardware-os",
        name: "SARVAGYA Cloud Host & Google Gemini Runtime State",
        mimeType: "application/json",
        description: "Live host CPU/RAM/disk telemetry and Google Gemini + World Wide Web Search grounding status.",
      },
      {
        uri: "mcp://games/live-stream-feed",
        name: "Game Visual Stream & Object Feed",
        mimeType: "application/json",
        description: "Real-time canvas frame analysis with bounding boxes from StractiAI & SIMA",
      },
      {
        uri: "mcp://tickets/availability-matrix",
        name: "Live Ticketing Seat Matrix & Fares",
        mimeType: "application/json",
        description: "Live seat availability data across Indian Railways and domestic airlines",
      },
    ];
  }

  // 3. Read MCP Resource by URI
  public async readResource(uri: string, uid?: string): Promise<any> {
    switch (uri) {
      case "sarvagyai://telemetry/seismic": {
        const earthquakes = await fetchLiveEarthquakes();
        return {
          uri,
          mimeType: "application/json",
          contents: earthquakes,
        };
      }
      case "sarvagyai://telemetry/space": {
        const launches = await fetchUpcomingSpaceLaunches();
        return {
          uri,
          mimeType: "application/json",
          contents: launches,
        };
      }
      case "sarvagyai://system/hardware-os": {
        return {
          uri,
          mimeType: "application/json",
          contents: this.getHardwareStatus(),
        };
      }
      case "mcp://games/live-stream-feed":
      case "mcp://tickets/availability-matrix": {
        if (!uid) {
          throw new Error("Authentication required to read user-scoped MCP session resources.");
        }
        return {
          uri,
          mimeType: "application/json",
          contents: getMcpServerForUser(uid).getSessions(),
        };
      }
      default:
        throw new Error(`MCP Resource Not Found: ${uri}`);
    }
  }

  // 4. Execute MCP Tool Call
  public async callTool(toolName: string, args: Record<string, any>, uid?: string): Promise<any> {
    switch (toolName) {
      case "get_world_seismic_pulse": {
        const data = await fetchLiveEarthquakes();
        return {
          content: [
            {
              type: "text",
              text: `USGS Live Seismic Telemetry: Retrieved ${data.length} recent seismic events (Magnitude 2.5+).`,
            },
            {
              type: "json",
              data,
            },
          ],
        };
      }
      case "get_nasa_natural_disasters": {
        const data = await fetchNasaNaturalEvents();
        return {
          content: [
            {
              type: "text",
              text: `NASA EONET v3 Live Natural Disasters: Retrieved ${data.length} active events (Wildfires, Storms, Volcanoes).`,
            },
            {
              type: "json",
              data,
            },
          ],
        };
      }
      case "get_upcoming_rocket_launches": {
        const data = await fetchUpcomingSpaceLaunches();
        return {
          content: [
            {
              type: "text",
              text: `Space Devs Launch Library 2: Retrieved ${data.length} scheduled orbital launches.`,
            },
            {
              type: "json",
              data,
            },
          ],
        };
      }
      case "execute_grounded_query": {
        const query = String(args.query || "Latest developments in artificial intelligence and space");
        const grounded = await executeGroundedQuery({
          prompt: query,
          preferredModel: "gemini-flash-lite-latest",
        });
        return {
          content: [
            { type: "text", text: grounded.reply },
            {
              type: "json",
              data: {
                sources: grounded.sources,
                modelUsed: grounded.modelUsed,
                executionMode: grounded.executionMode,
              },
            },
          ],
        };
      }
      case "fetch_live_weather": {
        if (typeof args.lat === "number" && typeof args.lon === "number") {
          const data = await getLiveOpenMeteoWeather(args.lat, args.lon);
          return {
            content: [
              {
                type: "text",
                text: `Open-Meteo Live Weather (${args.lat}, ${args.lon}): ${data.current.temperature_2m}°C, Wind ${data.current.wind_speed_10m} km/h`,
              },
              { type: "json", data },
            ],
          };
        }
        const location = String(args.location || "New Delhi");
        const weather = await fetchLiveWeather(`weather in ${location}`);
        return {
          content: [
            {
              type: "text",
              text: weather.weatherText || `Live weather observation currently unavailable for "${location}".`,
            },
            { type: "json", data: weather },
          ],
        };
      }
      case "fetch_live_stock_quote": {
        const symbol = String(args.symbol || "NVDA").trim();
        const quote = await getLiveStockOHLCV(symbol);
        return {
          content: [
            {
              type: "text",
              text: `${quote.symbol} (${quote.exchangeName}): ${quote.regularMarketPrice} ${quote.currency} (${quote.change >= 0 ? "+" : ""}${quote.changePercent}%) [${quote.dataFreshness}]`,
            },
            { type: "json", data: quote },
          ],
        };
      }
      case "fetch_live_flight_radar": {
        const query = String(args.query || "Delhi").trim();
        const radar = await searchLiveFlightTelemetry(query);
        return {
          content: [
            { type: "text", text: radar.telemetry },
            {
              type: "json",
              data: {
                isLive: radar.isLive,
                dataFreshness: radar.dataFreshness,
                source: radar.source,
                flightsCount: radar.flights.length,
                flights: radar.flights.slice(0, 10),
              },
            },
          ],
        };
      }
      case "fetch_live_news": {
        const topic = String(args.topic || "AI technology").trim();
        const news = await fetchGoogleNewsRss(topic);
        return {
          content: [
            {
              type: "text",
              text: news.headlines.length > 0
                ? news.headlines.join("\n")
                : `No live headlines retrieved for "${topic}".`,
            },
            { type: "json", data: news },
          ],
        };
      }
      case "extract_live_webpage": {
        const url = String(args.url || "").trim();
        if (!url) throw new Error("url argument is required.");
        const page = await fetchUrlSafely(url);
        return {
          content: [
            { type: "text", text: `${page.title} (${page.finalUrl})\n\n${page.textContent.slice(0, 1500)}` },
            { type: "json", data: page },
          ],
        };
      }
      case "get_iss_live_position": {
        const iss = await getLiveISSTelemetry();
        return {
          content: [
            {
              type: "text",
              text: `ISS Position: lat ${iss.latitude}°, lon ${iss.longitude}°, alt ${iss.altitudeKm} km, vel ${iss.velocityKmh} km/h (${iss.dataFreshness})`,
            },
            { type: "json", data: iss },
          ],
        };
      }

      // Game Automation & RPA Tools (Auth + Per-UID Isolated + Google Gemini + WWW Grounded)
      case "stractiai_screen_automation":
      case "botplayers_rl_agent":
      case "sima_3d_multiworld_agent":
      case "rpa_ticket_booking_bot": {
        if (!uid) {
          throw new Error(`Authentication required to execute stateful MCP tool "${toolName}".`);
        }
        const execution = await getMcpServerForUser(uid).executeToolAsync(toolName, args);
        return {
          content: [
            {
              type: "text",
              text: execution?.message || `MCP Google+WWW Execution Completed: ${toolName}`,
            },
            {
              type: "json",
              data: execution,
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown MCP tool: ${toolName}`);
    }
  }

  // 5. Real Host OS Hardware Status & Google Cloud Runtime Diagnostics
  public getHardwareStatus(): OnDeviceHardwareStatus {
    const processUptimeSec = Math.floor(process.uptime());
    const memUsage = process.memoryUsage();
    const cpus = os.cpus();
    const cpuModel = cpus[0]?.model?.trim() || `${os.platform()} ${os.arch()} CPU`;
    const totalRamBytes = os.totalmem();
    const freeRamBytes = os.freemem();
    const totalRamGB = Number((totalRamBytes / (1024 * 1024 * 1024)).toFixed(2));
    const usedRamGB = Number(((totalRamBytes - freeRamBytes) / (1024 * 1024 * 1024)).toFixed(2));

    let diskTotalTB: number | null = null;
    let diskFreeTB: number | null = null;
    try {
      if (typeof fs.statfsSync === "function") {
        const stats = fs.statfsSync(process.cwd());
        const bsize = Number(stats.bsize || 4096);
        diskTotalTB = Number(((Number(stats.blocks) * bsize) / 1e12).toFixed(3));
        diskFreeTB = Number(((Number(stats.bavail) * bsize) / 1e12).toFixed(3));
      }
    } catch {
      // Filesystem stat unavailable
    }

    let checkpointBytes = 0;
    try {
      const dataDir = path.resolve("data");
      if (fs.existsSync(dataDir)) {
        for (const f of fs.readdirSync(dataDir)) {
          const st = fs.statSync(path.join(dataDir, f));
          if (st.isFile()) checkpointBytes += st.size;
        }
      }
    } catch {
      // Ignore
    }

    const loadAvg1m = Number((os.loadavg()[0] || 0).toFixed(2));
    const geminiConfigured = isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini");

    return {
      telemetrySource: "HOST_OS_RUNTIME",
      computeUnit: {
        type: `Host CPU (${os.platform()}/${os.arch()})`,
        model: `${cpuModel} (${cpus.length} cores)`,
        arch: os.arch(),
        cpuCores: cpus.length,
        loadAvg1m,
        vramTotalGB: null,
        vramUsedGB: null,
        gpuLoadPercent: null,
        tensorOpsActive: false,
        gpuTelemetryNote: "Cloud container runtime — AI inference executed via Google Gemini Cloud API",
      },
      memoryAndStorage: {
        totalRamGB,
        usedRamGB,
        processRssMB: Math.round(memUsage.rss / (1024 * 1024)),
        nvmeStorageTotalTB: diskTotalTB,
        nvmeStorageFreeTB: diskFreeTB,
        vectorDbEngine: "Semantic Memory + Google Firestore Sync",
        checkpointStorageUsedMB: Number((checkpointBytes / (1024 * 1024)).toFixed(3)),
      },
      powerAndThermals: {
        upsStatus: "CONTAINER_HOST_MANAGED",
        upsBatteryPercent: null,
        coolingMethod: "Google Cloud Managed Infrastructure",
        coreTempCelsius: null,
        uptimeHours: Number((processUptimeSec / 3600).toFixed(2)),
      },
      runtimeEngines: {
        primarySearchEngine: {
          name: "Google Gemini + Live Google Search Grounding",
          status: geminiConfigured ? "CONFIGURED_READY" : "MISSING_API_KEY",
          loadedModel: "gemini-4-hydrogen / gemini-flash-lite-latest",
          searchGroundingEnabled: true,
        },
        deepWebEngine: {
          name: "Google Gemini Deep Reasoning + URL Context",
          status: geminiConfigured ? "CONFIGURED_READY" : "MISSING_API_KEY",
          loadedModel: "gemini-4-hydrogen / gemini-3.1-pro-preview",
          urlContextEnabled: true,
        },
        onlineRuntime: {
          name: "Google Gemini Cloud Engine",
          status: geminiConfigured ? "CONFIGURED_READY" : "MISSING_API_KEY",
          loadedModel: "gemini-4-hydrogen / gemini-3.1-flash-lite / gemini-3-flash-preview / gemini-flash-lite-latest",
          searchGroundingEnabled: true,
        },
        activeRoutingMode: "GOOGLE_GEMINI_WORLD_WIDE_WEB",
      },
    };
  }
}

// ----------------------------------------------------------------------------
// GOOGLE GEMINI + WORLD WIDE WEB DUAL ROUTER (Fast Search vs Deep Web Reasoning)
// ----------------------------------------------------------------------------

export async function executeHybridModelRequest(
  prompt: string,
  preferFastSearch = true
): Promise<{
  mode: "google_search_fast" | "google_deep_web" | "google_service_unavailable";
  text: string;
  unavailable?: boolean;
  error?: string;
  sources?: any[];
  modelUsed: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  const {
    isLikelyValidApiKey,
    PRIMARY_GEMINI_MODEL,
  } = await import("../../server/ai/quotaGuard.ts");

  if (!isLikelyValidApiKey(apiKey, "gemini")) {
    return {
      mode: "google_service_unavailable",
      unavailable: true,
      error: "GEMINI_API_KEY is not configured. Connect a valid Google Gemini API key to run live World Wide Web queries.",
      text: "",
      modelUsed: "none (missing GEMINI_API_KEY)",
    };
  }

  const targetModel = preferFastSearch ? "gemini-flash-lite-latest" : PRIMARY_GEMINI_MODEL;

  try {
    const grounded = await executeGroundedQuery({
      prompt,
      preferredModel: targetModel,
      enableNativeSearch: true,
    });

    if (grounded.reply && grounded.executionMode !== "live_feed_direct_synthesis") {
      return {
        mode: preferFastSearch ? "google_search_fast" : "google_deep_web",
        text: grounded.reply,
        sources: grounded.sources || [],
        modelUsed: `${grounded.modelUsed} (${preferFastSearch ? "Google Search Fast" : "Google Deep Web + Grounding"})`,
      };
    }

    if (grounded.reply) {
      return {
        mode: preferFastSearch ? "google_search_fast" : "google_deep_web",
        text: grounded.reply,
        sources: grounded.sources || [],
        modelUsed: "World Wide Web Live Feeds + Google Search",
      };
    }
  } catch (err: any) {
    return {
      mode: "google_service_unavailable",
      unavailable: true,
      error: err?.message || "Google Gemini + World Wide Web router request failed.",
      text: "",
      modelUsed: targetModel,
    };
  }

  return {
    mode: "google_service_unavailable",
    unavailable: true,
    error: "Google Gemini + Live Web Grounding returned an empty response.",
    text: "",
    modelUsed: targetModel,
  };
}

// Global Singleton Instance
export const mcpGateway = new SarvagyaMcpGateway();
