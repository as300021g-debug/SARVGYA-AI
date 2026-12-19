// ============================================================================
// SARVAGYA AI — UNIVERSAL TOOL REGISTRY (`server/ai/tools/ToolRegistry.ts`)
// Centralized tool execution layer with explicit permission scopes & verification
// ============================================================================

import { executeGroundedQuery, getLiveStockQuote } from "../../services/liveWebGrounding.ts";
import { searchLiveFlightTelemetry } from "../../services/liveTransitProvider.ts";
import { getLiveTrainJourney, PREMIER_TRAINS_CORRIDOR } from "../../services/railwayDataProvider.ts";
import { getMcpServerForUser } from "../mcp/MCPServer.ts";
import { isLikelyValidApiKey, PRIMARY_GEMINI_MODEL } from "../quotaGuard.ts";

export type ToolPermissionScope = "READ_ONLY" | "EXTERNAL_FETCH" | "USER_APPROVAL_REQUIRED";

export interface ToolDefinition {
  name: string;
  description: string;
  category: "search" | "travel" | "booking" | "coding" | "finance" | "workspace" | "game_automation" | "ticket_rpa";
  scope: ToolPermissionScope;
  requiresApproval: boolean;
  execute: (args: any, context?: any) => Promise<any>;
}

export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  constructor() {
    this.registerDefaults();
  }

  public register(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  public get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  public list(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  private registerDefaults(): void {
    // 1. Live Web Search Tool
    this.register({
      name: "web_search",
      description: "Search the live web for verified up-to-the-minute facts, news, and technical data.",
      category: "search",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args) => {
        const query = typeof args === "string" ? args : args.query || args.prompt;
        const res = await executeGroundedQuery({ prompt: query, preferredModel: PRIMARY_GEMINI_MODEL });
        return {
          query,
          summary: res.reply,
          sources: res.sources,
        };
      },
    });

    // 2. Travel & Flight Search Tool (Live ADS-B Radar + Railway Corridor + Google Search)
    this.register({
      name: "travel_search",
      description: "Search live ADS-B flight radar, published rail corridor timetables, and live Google Search carrier routes.",
      category: "travel",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args) => {
        const origin = String(args?.origin || "Agra").trim();
        const destination = String(args?.destination || "Delhi").trim();
        const date = String(args?.date || new Date().toISOString().split("T")[0]);

        const normalizedOrigin = origin.toLowerCase();
        const normalizedDest = destination.toLowerCase();

        // Match real corridor trains from PREMIER_TRAINS_CORRIDOR + live IST progress calculator
        const matchingTrains = Object.values(PREMIER_TRAINS_CORRIDOR)
          .filter((record) => {
            const originIdx = record.stations.findIndex(
              (s) =>
                s.name.toLowerCase().includes(normalizedOrigin) ||
                s.code.toLowerCase() === normalizedOrigin
            );
            const destIdx = record.stations.findIndex(
              (s) =>
                s.name.toLowerCase().includes(normalizedDest) ||
                s.code.toLowerCase() === normalizedDest
            );
            return originIdx !== -1 && destIdx !== -1 && originIdx < destIdx;
          })
          .map((record) => {
            const first = record.stations.find(
              (s) =>
                s.name.toLowerCase().includes(normalizedOrigin) ||
                s.code.toLowerCase() === normalizedOrigin
            )!;
            const last = record.stations.find(
              (s) =>
                s.name.toLowerCase().includes(normalizedDest) ||
                s.code.toLowerCase() === normalizedDest
            )!;
            const journey = getLiveTrainJourney(record.trainNumber);
            return {
              trainNumber: record.trainNumber,
              trainName: `${record.trainName} (${record.trainNumber})`,
              from: `${first.name} (${first.code})`,
              to: `${last.name} (${last.code})`,
              departure: first.scheduledDep,
              arrival: last.scheduledArr,
              distanceKm: Math.max(1, last.distanceKm - first.distanceKm),
              timetableStatus: journey?.currentLocation?.description || "Published Timetable Estimate",
              availability: "Check IRCTC live seat inventory via official portal",
            };
          });

        let liveRadarFlights: any[] = [];
        let radarSource = "ADS-B Telemetry";
        if (!process.env.NODE_TEST_CONTEXT && args?.enableLiveGrounding !== false) {
          try {
            const radar = await searchLiveFlightTelemetry(`${origin} ${destination}`);
            radarSource = radar.source || radarSource;
            liveRadarFlights = (radar.flights || []).slice(0, 6).map((f: any) => ({
              callsign: f.callsign || f.flight || "LIVE-ACFT",
              airline: f.originCountry || radar.source || "Live ADS-B Transponder",
              from: origin,
              to: destination,
              altitudeMeters: f.baroAltitudeMeters ?? null,
              velocityKmh: f.velocityKmh ?? null,
              availability: "Live ADS-B transponder telemetry (book fares on official airline site)",
            }));
          } catch {
            // Radar feed unreachable
          }
        }

        let liveWebIntelligence: { summary: string; sources: any[] } | null = null;
        if (!process.env.NODE_TEST_CONTEXT && args?.enableLiveGrounding !== false && isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
          try {
            const grounded = await executeGroundedQuery({
              prompt: `List current major non-stop airlines and express trains operating from ${origin} to ${destination} on ${date} with official booking sources.`,
              preferredModel: PRIMARY_GEMINI_MODEL,
              searchQueries: [`${origin} to ${destination} flights airlines`, `${origin} to ${destination} express trains`],
            });
            if (grounded?.reply) {
              liveWebIntelligence = {
                summary: grounded.reply,
                sources: Array.isArray(grounded.sources) ? grounded.sources : [],
              };
            }
          } catch {
            // Live web enrichment optional when upstream busy
          }
        }

        const sources = liveWebIntelligence?.sources || [];
        return {
          origin,
          destination,
          travelDate: date,
          webGrounded: Boolean(liveWebIntelligence?.summary || matchingTrains.length > 0 || liveRadarFlights.length > 0),
          liveAvailability: false,
          options: {
            flights: liveRadarFlights,
            trains: matchingTrains,
          },
          ...(liveWebIntelligence ? { liveWebIntelligence, sources } : {}),
          verifiedScheduleSource: sources.length > 0
            ? `Google Search Grounding + ${radarSource} + Published Rail Corridor`
            : matchingTrains.length > 0
            ? "Published Rail Corridor Timetable (Live GDS not connected)"
            : "Google Search Grounded Corridor",
          verifiedTimestamp: new Date().toISOString(),
        };
      },
    });

    // 3. Booking Preparer Tool (Requires Human Approval Gate)
    this.register({
      name: "booking_preparer",
      description: "Prepares verified booking details. Strictly requires human guardian approval before any transaction.",
      category: "booking",
      scope: "USER_APPROVAL_REQUIRED",
      requiresApproval: true,
      execute: async (args) => {
        const { serviceType = "FLIGHT", itinerary, passengerName, estimatedFare } = args;
        return {
          status: "PREPARED_AWAITING_HUMAN_APPROVAL",
          serviceType,
          itinerary,
          passengerName: passengerName || "Authorized Traveler",
          estimatedFare: estimatedFare || "INR Pending Confirmation",
          securityNotice: "AI will NEVER automatically deduct funds or bypass two-factor authentication (OTP). Adult supervision is mandatory.",
          requiresApprovalDialog: true,
          approvalId: `appr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        };
      },
    });

    // 4. Live Stock Telemetry Tool
    this.register({
      name: "stock_telemetry",
      description: "Fetch live financial price telemetry and quantitative metrics for equity tickers.",
      category: "finance",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args) => {
        const symbol = (args.symbol || args.ticker || "NVDA").toUpperCase();
        return await getLiveStockQuote(symbol);
      },
    });

    // 5. Railway Journey Timetable Tracker
    this.register({
      name: "railway_tracking",
      description: "Look up published Indian Railways timetable estimates for verified trains (no live NTES GPS connected).",
      category: "travel",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args) => {
        const train = String(args?.train || "12002").trim();
        const journey = getLiveTrainJourney(train);
        if (!journey) {
          return {
            found: false,
            trainQuery: train,
            error: "Train number not found in verified timetable directory.",
          };
        }
        return journey;
      },
    });

    // 6. MCP StractiAI Vision Game Automation Bot
    this.register({
      name: "mcp_stractiai_game_bot",
      description: "StractiAI vision-based game automation grounded in Google Gemini & Google Search.",
      category: "game_automation",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args, context) => {
        return getMcpServerForUser(context?.uid).executeToolAsync("stractiai_screen_automation", args);
      },
    });

    // 7. MCP BotPlayers Modular Reinforcement Learning Game Agent
    this.register({
      name: "mcp_botplayers_agent",
      description: "BotPlayers reinforcement learning framework grounded in Google Gemini & Search.",
      category: "game_automation",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args, context) => {
        return getMcpServerForUser(context?.uid).executeToolAsync("botplayers_rl_agent", args);
      },
    });

    // 8. MCP Google DeepMind SIMA 3D Multiworld Agent
    this.register({
      name: "mcp_sima_game_agent",
      description: "Google DeepMind SIMA agent for spatial 3D multiworld instructions backed by Google Gemini & Search.",
      category: "game_automation",
      scope: "EXTERNAL_FETCH",
      requiresApproval: false,
      execute: async (args, context) => {
        return getMcpServerForUser(context?.uid).executeToolAsync("sima_3d_multiworld_agent", args);
      },
    });

    // 9. MCP Web Automation & RPA Ticket Booking Bot
    this.register({
      name: "mcp_ticket_automation_rpa",
      description: "Web-grounded RPA ticket itinerary preparer with live Search carrier links and guardian OTP gate.",
      category: "ticket_rpa",
      scope: "USER_APPROVAL_REQUIRED",
      requiresApproval: true,
      execute: async (args, context) => {
        return getMcpServerForUser(context?.uid).executeToolAsync("rpa_ticket_booking_bot", args);
      },
    });
  }
}

export const toolRegistry = new ToolRegistry();
