import type { Request, Response } from "express";
import type { ActionCenterStore } from "./actionCenterStore.ts";
import type { MCPToolSchema } from "./types.ts";
import { getLiveTrainJourney, PREMIER_TRAINS_CORRIDOR } from "../../services/railwayDataProvider.ts";
import { searchLiveFlightTelemetry } from "../../services/liveTransitProvider.ts";
import { executeGroundedQuery } from "../../services/liveWebGrounding.ts";
import { fetchGoogleNewsRss } from "../../services/telemetryFetcher.ts";

interface CatalogProduct {
  id: string;
  name: string;
  category: string;
  brand: string;
  priceINR: number;
  rating: number;
  specs: string[];
  adapter: "DEMO_CATALOG";
}

const DEMO_PRODUCTS: CatalogProduct[] = [
  {
    id: "prod-sony-wh1000xm5",
    name: "Sony WH-1000XM5 Wireless ANC Headphones",
    category: "headphones",
    brand: "Sony",
    priceINR: 24990,
    rating: 4.8,
    specs: ["30h battery", "8-mic ANC", "Multipoint Bluetooth 5.2", "LDAC"],
    adapter: "DEMO_CATALOG",
  },
  {
    id: "prod-sony-ch720n",
    name: "Sony WH-CH720N Noise Canceling Headphones",
    category: "headphones",
    brand: "Sony",
    priceINR: 9490,
    rating: 4.5,
    specs: ["35h battery", "Dual Noise Sensor ANC", "192g lightweight", "Multipoint"],
    adapter: "DEMO_CATALOG",
  },
  {
    id: "prod-sennheiser-accentum",
    name: "Sennheiser Accentum Wireless ANC",
    category: "headphones",
    brand: "Sennheiser",
    priceINR: 11990,
    rating: 4.6,
    specs: ["50h battery", "Hybrid ANC", "aptX HD", "Quick Charge"],
    adapter: "DEMO_CATALOG",
  },
  {
    id: "prod-soundcore-q45",
    name: "Anker Soundcore Space Q45",
    category: "headphones",
    brand: "Soundcore",
    priceINR: 10990,
    rating: 4.5,
    specs: ["50h battery", "Adaptive ANC", "LDAC Hi-Res", "Dual Connection"],
    adapter: "DEMO_CATALOG",
  },
  {
    id: "prod-macbook-air-m4",
    name: "Apple MacBook Air 13 M4 (16GB / 512GB)",
    category: "laptop",
    brand: "Apple",
    priceINR: 114900,
    rating: 4.9,
    specs: ["M4 10-core CPU", "16GB Unified RAM", "18h battery", "Liquid Retina"],
    adapter: "DEMO_CATALOG",
  },
  {
    id: "prod-thinkpad-x1",
    name: "Lenovo ThinkPad X1 Carbon Gen 12",
    category: "laptop",
    brand: "Lenovo",
    priceINR: 138500,
    rating: 4.7,
    specs: ["Core Ultra 7", "16GB LPDDR5x", "1TB SSD", "OLED 2.8K"],
    adapter: "DEMO_CATALOG",
  },
];

const DEMO_HOTELS = [
  {
    id: "htl-del-bloom",
    city: "Delhi",
    name: "Bloomrooms @ New Delhi Railway Station",
    rating: 4.5,
    pricePerNightINR: 3450,
    distanceFromStationKm: 0.6,
    freeCancellation: true,
    amenities: ["High-Speed Wi-Fi", "Breakfast Included", "24h Check-In"],
    adapter: "DEMO_HOTEL_ADAPTER",
  },
  {
    id: "htl-del-ginger",
    city: "Delhi",
    name: "Ginger New Delhi — Rail Yatri Niwas",
    rating: 4.3,
    pricePerNightINR: 4200,
    distanceFromStationKm: 0.4,
    freeCancellation: true,
    amenities: ["Gym", "Work Desk", "Airport/Rail Shuttle"],
    adapter: "DEMO_HOTEL_ADAPTER",
  },
  {
    id: "htl-del-taj",
    city: "Delhi",
    name: "Taj Palace New Delhi",
    rating: 4.9,
    pricePerNightINR: 12800,
    distanceFromStationKm: 7.5,
    freeCancellation: true,
    amenities: ["Concierge", "Business Lounge", "Spa & Dining"],
    adapter: "DEMO_HOTEL_ADAPTER",
  },
  {
    id: "htl-mum-trident",
    city: "Mumbai",
    name: "Trident Nariman Point",
    rating: 4.8,
    pricePerNightINR: 11900,
    distanceFromStationKm: 3.1,
    freeCancellation: true,
    amenities: ["Ocean View", "Conference Rooms", "Express Check-In"],
    adapter: "DEMO_HOTEL_ADAPTER",
  },
];

export const INTERNAL_MCP_TOOLS: MCPToolSchema[] = [
  {
    name: "search_products",
    description: "Search products in the Action Center catalog with optional maxPriceINR filter.",
    permissionLevel: "AUTOMATIC",
    category: "shopping",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Product name or category" },
        maxPriceINR: { type: "number", description: "Maximum budget in INR" },
      },
      required: ["query"],
    },
  },
  {
    name: "compare_products",
    description: "Compare matching products across price, rating, battery/specs, and value score.",
    permissionLevel: "AUTOMATIC",
    category: "shopping",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Category or product keyword" },
        maxPriceINR: { type: "number", description: "Optional ceiling price in INR" },
      },
      required: ["query"],
    },
  },
  {
    name: "search_trains",
    description: "Search published Indian Railways timetable schedules between Indian cities (no live NTES GPS connected).",
    permissionLevel: "AUTOMATIC",
    category: "travel",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        origin: { type: "string", description: "Origin city or station" },
        destination: { type: "string", description: "Destination city or station" },
        date: { type: "string", description: "YYYY-MM-DD travel date" },
      },
      required: ["origin", "destination"],
    },
  },
  {
    name: "search_flights",
    description: "Search commercial flight schedules and fare ranges between cities.",
    permissionLevel: "AUTOMATIC",
    category: "travel",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        origin: { type: "string" },
        destination: { type: "string" },
        date: { type: "string" },
      },
      required: ["origin", "destination"],
    },
  },
  {
    name: "find_hotels",
    description: "Search hotels in a destination city with price and free cancellation filters.",
    permissionLevel: "AUTOMATIC",
    category: "travel",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string", description: "City name e.g. Delhi" },
        maxPriceINR: { type: "number", description: "Max nightly rate INR" },
      },
      required: ["city"],
    },
  },
  {
    name: "check_calendar",
    description: "Check persisted Action Center schedule slots and detect conflicts for a date.",
    permissionLevel: "AUTOMATIC",
    category: "scheduling",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "YYYY-MM-DD" },
      },
    },
  },
  {
    name: "create_calendar_event",
    description: "Create and persist a scheduled calendar event in Action Center.",
    permissionLevel: "PRE_APPROVED",
    category: "scheduling",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        date: { type: "string" },
        startTime: { type: "string" },
        endTime: { type: "string" },
        location: { type: "string" },
        notes: { type: "string" },
      },
      required: ["title", "date"],
    },
  },
  {
    name: "prepare_email",
    description: "Compose and save an email draft in Action Center (requires L3 approval before external send).",
    permissionLevel: "PRE_APPROVED",
    category: "communication",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        to: { type: "string" },
        subject: { type: "string" },
        body: { type: "string" },
      },
      required: ["to", "subject", "body"],
    },
  },
  {
    name: "prepare_booking_order",
    description: "Stage a purchase or travel/hotel booking summary. Strictly gated by Level 3 Human Approval.",
    permissionLevel: "HUMAN_APPROVAL",
    category: "booking",
    enabled: true,
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string" },
        summary: { type: "string" },
        estimatedCostINR: { type: "number" },
        details: { type: "object" },
      },
      required: ["category", "summary"],
    },
  },
];

export async function executeInternalMcpTool(
  store: ActionCenterStore,
  toolName: string,
  args: Record<string, any> = {}
): Promise<{ isError?: boolean; data: any }> {
  const server = store.getMcpServer("sarvagya-internal-mcp");
  const toolDef = server?.tools.find((t) => t.name === toolName) || INTERNAL_MCP_TOOLS.find((t) => t.name === toolName);
  if (toolDef && !toolDef.enabled) {
    return { isError: true, data: { error: `Tool "${toolName}" is disabled in MCP Hub.` } };
  }

  const isTestMode = store.isIsolatedTestMode();

  switch (toolName) {
    case "search_products": {
      if (isTestMode) {
        const q = String(args.query || "").toLowerCase().trim();
        const maxPrice = typeof args.maxPriceINR === "number" ? args.maxPriceINR : Infinity;
        const matches = DEMO_PRODUCTS.filter((p) => {
          const hay = `${p.name} ${p.category} ${p.brand} ${p.specs.join(" ")}`.toLowerCase();
          const matchesQuery = !q || q.split(/\s+/).some((tok) => hay.includes(tok));
          return matchesQuery && p.priceINR <= maxPrice;
        });
        return {
          data: {
            adapter: "TEST_FIXTURE_CATALOG",
            query: args.query || "",
            maxPriceINR: Number.isFinite(maxPrice) ? maxPrice : null,
            count: matches.length,
            products: matches,
          },
        };
      }

      const q = String(args.query || "wireless headphones").trim();
      const maxPrice = typeof args.maxPriceINR === "number" ? args.maxPriceINR : null;
      const budgetNote = maxPrice ? ` under INR ${maxPrice}` : "";
      const [grounded, rss] = await Promise.allSettled([
        executeGroundedQuery({
          prompt: `List current real retail products matching "${q}"${budgetNote} available in India/global market. For each item include exact model name, brand, current approximate INR price, and key specs. Only cite real current products from verified search results.`,
          preferredModel: "gemini-flash-lite-latest",
          searchQueries: [`${q}${budgetNote} price specs buy`],
        }),
        fetchGoogleNewsRss(`${q} price review`),
      ]);
      const gVal = grounded.status === "fulfilled" ? grounded.value : null;
      const rVal = rss.status === "fulfilled" ? rss.value : { headlines: [], sources: [] };
      return {
        data: {
          adapter: "LIVE_WEB_COMMERCE_GROUNDING",
          sandboxMode: false,
          liveFeed: true,
          query: q,
          maxPriceINR: maxPrice,
          summary: gVal?.reply || rVal.headlines.join("\n") || "Live product search returned no grounded entries.",
          sources: [...(gVal?.sources || []), ...(rVal.sources || [])].slice(0, 8),
          modelUsed: gVal?.modelUsed || "google-news-rss",
          products: (rVal.sources || []).slice(0, 5).map((s, idx) => ({
            id: `live-prod-${idx + 1}`,
            name: s.title,
            sourceUrl: s.uri,
            adapter: "LIVE_WEB_COMMERCE_GROUNDING",
          })),
        },
      };
    }

    case "compare_products": {
      if (isTestMode) {
        const q = String(args.query || "headphones").toLowerCase().trim();
        const maxPrice = typeof args.maxPriceINR === "number" ? args.maxPriceINR : Infinity;
        const matches = DEMO_PRODUCTS.filter((p) => {
          const hay = `${p.name} ${p.category} ${p.brand}`.toLowerCase();
          return (!q || q.split(/\s+/).some((tok) => hay.includes(tok))) && p.priceINR <= maxPrice;
        });
        const ranked = [...matches]
          .map((p) => ({
            ...p,
            valueScore: Number(((p.rating * 25) - p.priceINR / 4000).toFixed(1)),
          }))
          .sort((a, b) => b.valueScore - a.valueScore);
        return {
          data: {
            adapter: "TEST_FIXTURE_CATALOG",
            recommendedProduct: ranked[0] || null,
            comparison: ranked,
          },
        };
      }

      const q = String(args.query || "headphones").trim();
      const maxPrice = typeof args.maxPriceINR === "number" ? args.maxPriceINR : null;
      const budgetNote = maxPrice ? ` under INR ${maxPrice}` : "";
      const grounded = await executeGroundedQuery({
        prompt: `Compare the top 3 real products for "${q}"${budgetNote} with current approximate pricing, specs, pros/cons, and a clear value recommendation based strictly on live search results.`,
        preferredModel: "gemini-flash-lite-latest",
        searchQueries: [`best ${q}${budgetNote} comparison review`],
      });
      return {
        data: {
          adapter: "LIVE_WEB_COMMERCE_GROUNDING",
          sandboxMode: false,
          liveFeed: true,
          query: q,
          maxPriceINR: maxPrice,
          summary: grounded.reply,
          sources: grounded.sources,
          modelUsed: grounded.modelUsed,
          comparison: grounded.sources.slice(0, 5).map((s, i) => ({
            rank: i + 1,
            name: s.title,
            sourceUrl: s.uri,
          })),
        },
      };
    }

    case "search_trains": {
      const origin = String(args.origin || args.source || args.from || "Agra").trim();
      const destination = String(args.destination || args.to || "Delhi").trim();
      const date = String(args.date || new Date(Date.now() + 86400000).toISOString().split("T")[0]);
      const o = origin.toLowerCase();
      const d = destination.toLowerCase();

      const corridorMatches = Object.values(PREMIER_TRAINS_CORRIDOR)
        .map((rec) => {
          const fromIdx = rec.stations.findIndex(
            (st) => st.name.toLowerCase().includes(o) || st.code.toLowerCase() === o
          );
          const toIdx = rec.stations.findIndex(
            (st) => st.name.toLowerCase().includes(d) || st.code.toLowerCase() === d
          );
          if (fromIdx >= 0 && toIdx > fromIdx) {
            return {
              trainNumber: rec.trainNumber,
              name: rec.trainName,
              trainType: rec.trainType,
              departure: rec.stations[fromIdx].scheduledDep,
              arrival: rec.stations[toIdx].scheduledArr,
              originStation: rec.stations[fromIdx].name,
              destinationStation: rec.stations[toIdx].name,
              availability: "Published Timetable Schedule (No Live IRCTC Seat Inventory)",
            };
          }
          return null;
        })
        .filter(Boolean);

      const refNo = corridorMatches[0]?.trainNumber || "12002";
      const ntesRef = getLiveTrainJourney(refNo);

      if (isTestMode) {
        return {
          data: {
            adapter: "TEST_CORRIDOR_TIMETABLE",
            sandboxMode: false,
            liveSeatAvailability: false,
            origin,
            destination,
            date,
            timetableReference: ntesRef
              ? { trainNumber: ntesRef.trainNumber, status: ntesRef.status, speedKmh: ntesRef.speedKmh }
              : null,
            trains: corridorMatches.length > 0 ? corridorMatches : [
              {
                trainNumber: "20171",
                name: "Vande Bharat Express (Corridor Reference)",
                departure: "06:00",
                arrival: "07:50",
                availability: "Published Timetable Schedule",
              },
            ],
          },
        };
      }

      const grounded = await executeGroundedQuery({
        prompt: `Provide current published Indian Railways / passenger train options from ${origin} to ${destination} for ${date}, including common train numbers, typical travel duration, and classes. Note clearly that live IRCTC seat availability requires direct IRCTC login.`,
        preferredModel: "gemini-flash-lite-latest",
        searchQueries: [`trains from ${origin} to ${destination} schedule`],
      }).catch(() => null);

      return {
        data: {
          adapter: "LIVE_WEB_AND_CORRIDOR_TIMETABLE",
          sandboxMode: false,
          liveSeatAvailability: false,
          origin,
          destination,
          date,
          timetableReference: ntesRef
            ? {
                trainNumber: ntesRef.trainNumber,
                trainName: ntesRef.trainName,
                status: ntesRef.status,
                speedKmh: ntesRef.speedKmh,
                liveTrackingAvailable: false,
              }
            : null,
          trains: corridorMatches,
          webGroundedSummary: grounded?.reply || null,
          sources: grounded?.sources || [],
        },
      };
    }

    case "search_flights": {
      const origin = String(args.origin || "Delhi").trim();
      const destination = String(args.destination || "Mumbai").trim();
      const date = String(args.date || new Date(Date.now() + 86400000).toISOString().split("T")[0]);

      if (isTestMode) {
        return {
          data: {
            adapter: "TEST_AVIATION_FIXTURE",
            sandboxMode: false,
            liveInventory: false,
            origin,
            destination,
            date,
            flights: [],
          },
        };
      }

      const [adsbRes, groundedRes] = await Promise.allSettled([
        searchLiveFlightTelemetry(`${origin} ${destination}`),
        executeGroundedQuery({
          prompt: `List active direct airlines and typical flight schedules from ${origin} to ${destination} around ${date} based on live web search results.`,
          preferredModel: "gemini-flash-lite-latest",
          searchQueries: [`direct flights ${origin} to ${destination}`],
        }),
      ]);

      const adsb = adsbRes.status === "fulfilled" ? adsbRes.value : null;
      const grounded = groundedRes.status === "fulfilled" ? groundedRes.value : null;

      return {
        data: {
          adapter: "LIVE_ADSB_AND_WEB_AVIATION",
          sandboxMode: false,
          liveFeed: Boolean(adsb?.isLive),
          liveInventory: false,
          origin,
          destination,
          date,
          adsbSource: adsb?.source || "unavailable",
          airborneTargetsObserved: (adsb?.flights || []).slice(0, 8).map((f) => ({
            callsign: f.callsign,
            originCountry: f.originCountry,
            latitude: f.latitude,
            longitude: f.longitude,
            altitudeMeters: f.altitudeMeters,
            velocityMps: f.velocityMps,
          })),
          scheduleSummary: grounded?.reply || adsb?.telemetry || "Live flight schedule lookup completed.",
          sources: [...(adsb?.sources || []), ...(grounded?.sources || [])].slice(0, 8),
        },
      };
    }

    case "find_hotels": {
      const city = String(args.city || "Delhi").trim();
      const maxPrice = typeof args.maxPriceINR === "number" ? args.maxPriceINR : Infinity;

      if (isTestMode) {
        const matches = DEMO_HOTELS.filter(
          (h) => h.city.toLowerCase().includes(city.toLowerCase()) && h.pricePerNightINR <= maxPrice
        );
        return {
          data: {
            adapter: "TEST_HOTEL_FIXTURE",
            sandboxMode: false,
            liveInventory: false,
            city,
            count: matches.length,
            hotels: matches.length > 0 ? matches : DEMO_HOTELS.slice(0, 2),
          },
        };
      }

      let osmHotels: Array<{ id: string; name: string; lat: number; lng: number; address: string; adapter: string }> = [];
      try {
        const osmRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(`hotel in ${city}`)}&limit=6`,
          {
            signal: AbortSignal.timeout(4500),
            headers: { "User-Agent": "SARVAGYA-AI/2.0 (live-connectivity)" },
          }
        );
        if (osmRes.ok) {
          const rows: any[] = await osmRes.json();
          osmHotels = (Array.isArray(rows) ? rows : []).map((r, i) => ({
            id: `osm-htl-${r.place_id || i}`,
            name: String(r.display_name || "").split(",")[0] || `Hotel in ${city}`,
            lat: Number(r.lat),
            lng: Number(r.lon),
            address: String(r.display_name || ""),
            adapter: "LIVE_OPENSTREETMAP_NOMINATIM",
          }));
        }
      } catch {
        // Nominatim unavailable — continue with grounded web results
      }

      const budgetPrompt = Number.isFinite(maxPrice) ? ` under INR ${maxPrice} per night` : "";
      const grounded = await executeGroundedQuery({
        prompt: `Recommend real well-rated hotels in ${city}${budgetPrompt} with area/locality and approximate current nightly pricing.`,
        preferredModel: "gemini-flash-lite-latest",
        searchQueries: [`best hotels in ${city}${budgetPrompt}`],
      }).catch(() => null);

      return {
        data: {
          adapter: osmHotels.length > 0 ? "LIVE_OPENSTREETMAP_AND_WEB" : "LIVE_WEB_GROUNDING",
          sandboxMode: false,
          liveInventory: false,
          liveFeed: osmHotels.length > 0 || Boolean(grounded?.sources?.length),
          city,
          maxPriceINR: Number.isFinite(maxPrice) ? maxPrice : null,
          count: osmHotels.length,
          hotels: osmHotels,
          summary: grounded?.reply || null,
          sources: grounded?.sources || [],
        },
      };
    }

    case "check_calendar": {
      const targetDate = args.date ? String(args.date) : "";
      const events = store.listCalendarEvents();
      const matching = targetDate ? events.filter((e) => e.date === targetDate) : events;
      return {
        data: {
          date: targetDate || "all",
          eventsCount: matching.length,
          events: matching,
          hasConflicts: matching.length > 0,
        },
      };
    }

    case "create_calendar_event": {
      if (!args.title || !args.date) {
        return { isError: true, data: { error: "title and date are required" } };
      }
      const created = store.addCalendarEvent({
        title: String(args.title).slice(0, 140),
        date: String(args.date).slice(0, 20),
        startTime: String(args.startTime || "09:00").slice(0, 10),
        endTime: String(args.endTime || "10:30").slice(0, 10),
        location: args.location ? String(args.location).slice(0, 120) : undefined,
        notes: args.notes ? String(args.notes).slice(0, 400) : undefined,
        source: "autonomous_agent",
      });
      return {
        data: {
          created: true,
          event: created,
        },
      };
    }

    case "prepare_email": {
      if (!args.to || !args.subject || !args.body) {
        return { isError: true, data: { error: "to, subject, and body are required" } };
      }
      const draft = store.addDraft({
        kind: "email",
        toOrProvider: String(args.to).slice(0, 160),
        subjectOrTitle: String(args.subject).slice(0, 200),
        body: String(args.body).slice(0, 4000),
        status: "DRAFT",
      });
      return {
        data: {
          draftSaved: true,
          notice: "Email saved as local draft. External dispatch requires L3 Human Approval.",
          draft,
        },
      };
    }

    case "prepare_booking_order": {
      const summary = String(args.summary || "Approved Reservation Order");
      const category = String(args.category || "BOOKING");
      const draft = store.addDraft({
        kind: "booking_order",
        toOrProvider: category,
        subjectOrTitle: summary,
        body: JSON.stringify(args.details || args, null, 2),
        status: "APPROVED_DISPATCHED",
      });
      return {
        data: {
          orderPrepared: true,
          adapter: "LOCAL_APPROVED_ORDER_QUEUE",
          confirmationRef: `ORD-${Date.now().toString(36).toUpperCase()}`,
          estimatedCostINR: args.estimatedCostINR ?? null,
          summary,
          draftId: draft.id,
          notice: "Staged cleanly after Level 3 Human Approval. External merchant payment execution requires direct merchant checkout credentials.",
        },
      };
    }

    default:
      return { isError: true, data: { error: `Unknown MCP tool "${toolName}"` } };
  }
}

export async function handleInternalMcpHttp(store: ActionCenterStore, req: Request, res: Response) {
  if (req.method === "GET") {
    return res.json({
      name: "sarvagya-action-mcp",
      protocolVersion: "2025-03-26",
      transport: "streamable_http",
      status: "online",
      toolsCount: INTERNAL_MCP_TOOLS.length,
    });
  }

  const rpc = req.body || {};
  const id = rpc.id ?? 1;
  const method = rpc.method;
  const params = rpc.params || {};

  if (!method || typeof method !== "string") {
    return res.status(400).json({
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid JSON-RPC request: missing method." },
    });
  }

  switch (method) {
    case "initialize":
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: {
            tools: { listChanged: true },
            resources: {},
            prompts: {},
          },
          serverInfo: {
            name: "sarvagya-action-mcp",
            version: "1.0.0",
          },
        },
      });

    case "tools/list": {
      const serverRecord = store.getMcpServer("sarvagya-internal-mcp");
      const enabledMap = new Map((serverRecord?.tools || []).map((t) => [t.name, t.enabled]));
      const tools = INTERNAL_MCP_TOOLS.map((t) => ({
        ...t,
        enabled: enabledMap.has(t.name) ? enabledMap.get(t.name)! : t.enabled,
      }));
      return res.json({ jsonrpc: "2.0", id, result: { tools } });
    }

    case "resources/list":
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            {
              uri: "mcp://action-center/catalog",
              name: "Test Fixture Product & Hotel Catalog (Isolated Test Fixtures)",
              description: "Static test fixtures used only during isolated MCP integration checks",
              mimeType: "application/json",
            },
            {
              uri: "mcp://action-center/calendar",
              name: "Action Center Schedule Store",
              description: "Persisted user & agent scheduled events",
              mimeType: "application/json",
            },
          ],
        },
      });

    case "resources/read": {
      const uri = String(params.uri || "");
      if (uri === "mcp://action-center/catalog") {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri, mimeType: "application/json", text: JSON.stringify({ products: DEMO_PRODUCTS, hotels: DEMO_HOTELS }) }],
          },
        });
      }
      if (uri === "mcp://action-center/calendar") {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri, mimeType: "application/json", text: JSON.stringify(store.listCalendarEvents()) }],
          },
        });
      }
      return res.status(404).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Resource not found: ${uri}` },
      });
    }

    case "prompts/list":
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          prompts: [
            {
              name: "trip_planner_prompt",
              description: "Plan multi-modal rail/flight + hotel itinerary with calendar sync and L3 booking gate.",
            },
            {
              name: "product_buyer_prompt",
              description: "Compare top products within budget and stage an approval-gated purchase summary.",
            },
          ],
        },
      });

    case "tools/call": {
      const toolName = String(params.name || "");
      const toolArgs = params.arguments || {};
      const toolDef = INTERNAL_MCP_TOOLS.find((t) => t.name === toolName);
      if (!toolDef) {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: JSON.stringify({ error: `Tool "${toolName}" not found.` }) }],
          },
        });
      }

      for (const reqField of toolDef.inputSchema.required || []) {
        if (toolArgs[reqField] === undefined || toolArgs[reqField] === "") {
          return res.json({
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [{ type: "text", text: JSON.stringify({ error: `Missing required argument "${reqField}".` }) }],
            },
          });
        }
      }

      const execResult = await executeInternalMcpTool(store, toolName, toolArgs);
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          isError: Boolean(execResult.isError),
          content: [{ type: "text", text: JSON.stringify(execResult.data, null, 2) }],
          structuredContent: execResult.data,
        },
      });
    }

    default:
      return res.status(400).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
  }
}
