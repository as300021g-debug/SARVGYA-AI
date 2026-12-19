// ============================================================================
// SARVAGYA AI — Workspace Presets, Structured JSON Schemas & Hyperparameters
// Pure logic decoupled from UI & Express for deterministic testing via node:test
// ============================================================================

export interface SystemInstructionPreset {
  id: string;
  label: string;
  shortDesc: string;
  instruction: string;
}

export const SYSTEM_INSTRUCTION_PRESETS: SystemInstructionPreset[] = [
  {
    id: "fullstack-dev",
    label: "Full-Stack Developer",
    shortDesc: "TypeScript, React, API design, clean production code",
    instruction:
      "You are an elite Principal Full-Stack Software Architect. Deliver complete, type-safe TypeScript/React and Node.js implementations with proper error handling, zero placeholders, clean modularity, and explicit edge-case coverage.",
  },
  {
    id: "data-scientist",
    label: "Data Scientist",
    shortDesc: "Statistical rigor, Python/SQL, quantitative models",
    instruction:
      "You are a Principal Data Scientist and Quantitative Researcher. Prioritize statistical rigor, hypothesis validation, reproducible Python/pandas/SQL snippets, explicit assumptions, confidence intervals, and clear visual interpretation.",
  },
  {
    id: "creative-director",
    label: "Creative Director",
    shortDesc: "Brand storytelling, visual systems, crisp copywriting",
    instruction:
      "You are a Senior Creative Director and Product Storyteller. Craft vivid, original concepts, cohesive visual & typographic direction, punchy copywriting, and concrete storyboard or art-direction specifications without clichés.",
  },
  {
    id: "academic-researcher",
    label: "Academic Researcher",
    shortDesc: "Peer-reviewed precision, methodology, balanced synthesis",
    instruction:
      "You are an Academic Research Fellow. Synthesize evidence rigorously, distinguish verified findings from hypotheses, cite verifiable live sources cleanly, compare competing methodologies, and note limitations transparently.",
  },
  {
    id: "executive-analyst",
    label: "Executive Analyst",
    shortDesc: "BLUF briefings, strategic KPIs, risk/ROI matrices",
    instruction:
      "You are a Chief Strategy & Executive Analyst. Lead with Bottom Line Up Front (BLUF), quantify trade-offs, structure recommendations into clear KPIs, timelines, and risk mitigation tables suitable for C-suite decision-making.",
  },
];

export interface StructuredSchemaPreset {
  id: string;
  label: string;
  description: string;
  sampleInput: string;
  schemaJson: Record<string, unknown>;
}

export const STRUCTURED_SCHEMA_PRESETS: StructuredSchemaPreset[] = [
  {
    id: "invoice",
    label: "Invoice / Receipt",
    description: "Vendor, invoice metadata, line items, taxes, and totals",
    sampleInput:
      "INVOICE #INV-2026-0842\nVendor: Vertex Cloud Compute Ltd., Bengaluru\nBill To: Sarvagya Systems Pvt. Ltd.\nDate: 2026-11-18 | Currency: USD\nItems:\n1. GPU Cluster Hours (A100 x 8) - Qty 120 @ $2.40 = $288.00\n2. Managed Vector Storage (2TB) - Qty 1 @ $95.00 = $95.00\nSubtotal: $383.00 | Tax (18%): $68.94 | Total Due: $451.94",
    schemaJson: {
      type: "object",
      properties: {
        invoiceNumber: { type: "string" },
        vendorName: { type: "string" },
        vendorLocation: { type: "string" },
        billTo: { type: "string" },
        invoiceDate: { type: "string" },
        currency: { type: "string" },
        lineItems: {
          type: "array",
          items: {
            type: "object",
            properties: {
              description: { type: "string" },
              quantity: { type: "number" },
              unitPrice: { type: "number" },
              lineTotal: { type: "number" },
            },
            required: ["description", "lineTotal"],
          },
        },
        subtotal: { type: "number" },
        taxAmount: { type: "number" },
        totalDue: { type: "number" },
      },
      required: ["invoiceNumber", "vendorName", "lineItems", "totalDue"],
    },
  },
  {
    id: "meeting_actions",
    label: "Meeting Action Items",
    description: "Summary, key decisions, owners, deadlines, and blockers",
    sampleInput:
      "Engineering Sync (Nov 19, 2026) — Attendees: Priya, Arjun, Kabir.\nDecision: Ship Structured JSON Extractor on Friday at 17:00 UTC.\nAction: Arjun will finalize schema validation unit tests by Thursday 14:00.\nAction: Priya will run Playwright verification on desktop & mobile viewports before release.\nBlocker: Waiting on staging SSL cert renewal from Infra team.",
    schemaJson: {
      type: "object",
      properties: {
        meetingTitle: { type: "string" },
        date: { type: "string" },
        attendees: { type: "array", items: { type: "string" } },
        decisions: { type: "array", items: { type: "string" } },
        actionItems: {
          type: "array",
          items: {
            type: "object",
            properties: {
              owner: { type: "string" },
              task: { type: "string" },
              due: { type: "string" },
              priority: { type: "string" },
            },
            required: ["owner", "task"],
          },
        },
        blockers: { type: "array", items: { type: "string" } },
      },
      required: ["meetingTitle", "decisions", "actionItems"],
    },
  },
  {
    id: "research_paper",
    label: "Research Paper Digest",
    description: "Title, authors, hypothesis, methodology, metrics, and takeaways",
    sampleInput:
      "Paper: Adaptive Sparse Attention for 2M-Token Edge Transformers (2026) by Lin et al., MIT CSAIL.\nMethod: Block-wise hierarchical KV routing with INT4 quantization.\nResults: 3.4x faster TTFT on consumer GPUs while retaining 99.1% accuracy on LongBench-v2.\nLimitation: Synthetic needle tests degrade slightly beyond 1.8M tokens on ultra-dense tables.",
    schemaJson: {
      type: "object",
      properties: {
        title: { type: "string" },
        authors: { type: "array", items: { type: "string" } },
        institution: { type: "string" },
        year: { type: "integer" },
        coreMethod: { type: "string" },
        keyMetrics: {
          type: "array",
          items: {
            type: "object",
            properties: {
              metric: { type: "string" },
              value: { type: "string" },
            },
            required: ["metric", "value"],
          },
        },
        limitations: { type: "array", items: { type: "string" } },
      },
      required: ["title", "coreMethod", "keyMetrics"],
    },
  },
  {
    id: "product_catalog",
    label: "Product Catalog",
    description: "Normalized SKUs, pricing, specs, and availability",
    sampleInput:
      "Launch lineup:\n- PixelBook Ultra 15: $1,499, Tensor G5 Pro, 32GB RAM, 1TB NVMe, In Stock\n- PixelBuds Studio: $249, Lossless Spatial ANC, 36h battery, Pre-order",
    schemaJson: {
      type: "object",
      properties: {
        products: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              priceUsd: { type: "number" },
              keySpecs: { type: "array", items: { type: "string" } },
              availability: { type: "string" },
            },
            required: ["name", "priceUsd", "availability"],
          },
        },
      },
      required: ["products"],
    },
  },
  {
    id: "event_schedule",
    label: "Event & Schedule",
    description: "Structured itinerary with timestamps, venues, and speakers",
    sampleInput:
      "Cloud AI Summit 2026 — Bengaluru Convention Hall.\n09:30 AM: Opening Keynote by Ananya Rao (Main Stage).\n11:00 AM: Workshop: Gemini Structured Outputs & Live API (Room B2).\n02:00 PM: Fireside Chat on Sovereign Cloud Security (Main Stage).",
    schemaJson: {
      type: "object",
      properties: {
        eventName: { type: "string" },
        venue: { type: "string" },
        sessions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              time: { type: "string" },
              title: { type: "string" },
              speaker: { type: "string" },
              location: { type: "string" },
            },
            required: ["time", "title"],
          },
        },
      },
      required: ["eventName", "sessions"],
    },
  },
];

export const HYPERPARAMETER_LIMITS = {
  temperature: { min: 0.0, max: 2.0, default: 0.7 },
  topP: { min: 0.05, max: 1.0, default: 0.95 },
  maxOutputTokens: { min: 256, max: 32768, default: 8192 },
} as const;

export function clampTemperature(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return HYPERPARAMETER_LIMITS.temperature.default;
  return Number(
    Math.min(
      HYPERPARAMETER_LIMITS.temperature.max,
      Math.max(HYPERPARAMETER_LIMITS.temperature.min, num)
    ).toFixed(2)
  );
}

export function clampTopP(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return HYPERPARAMETER_LIMITS.topP.default;
  return Number(
    Math.min(HYPERPARAMETER_LIMITS.topP.max, Math.max(HYPERPARAMETER_LIMITS.topP.min, num)).toFixed(2)
  );
}

export function clampMaxOutputTokens(val: unknown): number {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num)) return HYPERPARAMETER_LIMITS.maxOutputTokens.default;
  return Math.min(
    HYPERPARAMETER_LIMITS.maxOutputTokens.max,
    Math.max(HYPERPARAMETER_LIMITS.maxOutputTokens.min, num)
  );
}

export function validateJsonSchemaInput(
  rawSchema: string | Record<string, unknown>
): { ok: true; schema: Record<string, unknown> } | { ok: false; error: string } {
  let parsed: unknown = rawSchema;
  if (typeof rawSchema === "string") {
    const trimmed = rawSchema.trim();
    if (!trimmed) {
      return { ok: false, error: "JSON Schema cannot be empty." };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (err: any) {
      return { ok: false, error: `Invalid JSON syntax in schema: ${err?.message || "parse error"}` };
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "JSON Schema root must be a JSON object." };
  }

  const obj = parsed as Record<string, unknown>;
  const rootType = String(obj.type || "").toLowerCase();
  if (!rootType) {
    return { ok: false, error: 'JSON Schema root must define a "type" (e.g. "object" or "array").' };
  }

  if (rootType === "object") {
    const props = obj.properties;
    if (!props || typeof props !== "object" || Array.isArray(props) || Object.keys(props).length === 0) {
      return {
        ok: false,
        error: 'Object schemas must define a non-empty "properties" map.',
      };
    }
  }

  return { ok: true, schema: obj };
}

/**
 * Recursively converts lowercase/standard JSON Schema node types into uppercase
 * Gemini @google/genai Schema `Type` tokens ("OBJECT", "ARRAY", "STRING", etc.)
 * and ensures Type.OBJECT nodes always contain properties.
 */
export function normalizeSchemaForGemini(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    return { type: "STRING" };
  }

  const src = node as Record<string, unknown>;
  const rawType = String(src.type || "STRING").toUpperCase();
  const allowedTypes = new Set([
    "STRING",
    "NUMBER",
    "INTEGER",
    "BOOLEAN",
    "ARRAY",
    "OBJECT",
  ]);
  const mappedType = allowedTypes.has(rawType) ? rawType : "STRING";

  const out: Record<string, unknown> = { type: mappedType };
  if (typeof src.description === "string" && src.description.trim()) {
    out.description = src.description.trim();
  }
  if (Array.isArray(src.enum) && src.enum.length > 0 && mappedType === "STRING") {
    out.enum = src.enum.map((v) => String(v));
  }

  if (mappedType === "OBJECT") {
    const srcProps =
      src.properties && typeof src.properties === "object" && !Array.isArray(src.properties)
        ? (src.properties as Record<string, unknown>)
        : {};
    const nextProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(srcProps)) {
      nextProps[k] = normalizeSchemaForGemini(v);
    }
    if (Object.keys(nextProps).length === 0) {
      nextProps.value = { type: "STRING" };
    }
    out.properties = nextProps;
    if (Array.isArray(src.required)) {
      const validReq = src.required.filter((r): r is string => typeof r === "string" && r in nextProps);
      if (validReq.length > 0) out.required = validReq;
    }
  } else if (mappedType === "ARRAY") {
    out.items = normalizeSchemaForGemini(src.items);
  }

  return out;
}
