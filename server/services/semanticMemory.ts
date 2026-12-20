// ============================================================================
// SARVAGYA AI — SEMANTIC EMBEDDINGS & CALIBRATED DECISIONS ROUTER
// Powered by gemini-embedding-2 & gemini-decision-1 (@google/genai)
// ============================================================================

import { GoogleGenAI } from "@google/genai";
import {
  getApiKeyValidation,
  getSanitizedGeminiApiKey,
  isLikelyValidApiKey,
  withTimeout,
} from "../ai/quotaGuard.ts";

let cachedSemanticAi: GoogleGenAI | null = null;
let cachedSemanticKey = "";

function getSemanticAiClient(): GoogleGenAI {
  const key = getSanitizedGeminiApiKey();
  if (!cachedSemanticAi || cachedSemanticKey !== key) {
    cachedSemanticKey = key;
    cachedSemanticAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        timeout: 20000,
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedSemanticAi;
}

function createDecisionsClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getSanitizedGeminiApiKey(),
    apiVersion: "v1beta",
    httpOptions: {
      timeout: 15000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Pure, Unit-Testable Vector Math & Hybrid Ranking Helpers
// ---------------------------------------------------------------------------

export function normalizeVector(vec: number[]): number[] {
  if (!Array.isArray(vec) || vec.length === 0) return [];
  let sumSq = 0;
  for (const v of vec) {
    if (Number.isFinite(v)) sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec.map(() => 0);
  return vec.map((v) => (Number.isFinite(v) ? v / norm : 0));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = Number.isFinite(a[i]) ? a[i] : 0;
    const vb = Number.isFinite(b[i]) ? b[i] : 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function lexicalOverlapScore(query: string, text: string): number {
  const qTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  if (qTokens.length === 0) return 0;
  const target = text.toLowerCase();
  let hits = 0;
  for (const token of qTokens) {
    if (target.includes(token)) hits += 1;
  }
  return hits / qTokens.length;
}

export interface RankableItem {
  id: string;
  text: string;
}

export interface RankedScore {
  id: string;
  score: number;
  semanticScore: number;
  lexicalScore: number;
}

export function rankBySemanticScore(
  query: string,
  items: RankableItem[],
  queryEmbedding?: number[] | null,
  itemEmbeddings?: Map<string, number[]> | null
): RankedScore[] {
  const results = items.map((item) => {
    const lexicalScore = lexicalOverlapScore(query, item.text);
    const vec = itemEmbeddings?.get(item.id);
    const rawCosine =
      queryEmbedding && vec && queryEmbedding.length === vec.length
        ? cosineSimilarity(queryEmbedding, vec)
        : 0;
    const semanticScore = Math.max(0, rawCosine);
    const score =
      queryEmbedding && vec
        ? semanticScore * 0.72 + lexicalScore * 0.28
        : lexicalScore;
    return {
      id: item.id,
      score,
      semanticScore,
      lexicalScore,
    };
  });

  return results.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Cached Gemini Embedding 2 Client
// ---------------------------------------------------------------------------

const embeddingCache = new Map<string, number[]>();

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini") || texts.length === 0) {
    return null;
  }

  const normalizedInputs = texts.map((t) => t.slice(0, 2000).trim());
  const missingIndices: number[] = [];
  const missingTexts: string[] = [];

  normalizedInputs.forEach((txt, idx) => {
    if (!embeddingCache.has(txt)) {
      missingIndices.push(idx);
      missingTexts.push(txt);
    }
  });

  if (missingTexts.length > 0) {
    try {
      const CONCURRENCY = 6;
      for (let start = 0; start < missingTexts.length; start += CONCURRENCY) {
        const chunkTexts = missingTexts.slice(start, start + CONCURRENCY);
        const chunkResults = await Promise.all(
          chunkTexts.map(async (txt) => {
            const response: any = await withTimeout(
              getSemanticAiClient().models.embedContent({
                model: "gemini-embedding-2",
                contents: txt,
              }),
              8000,
              "EMBED_TIMEOUT"
            );
            const emb =
              (Array.isArray(response?.embeddings) && response.embeddings[0]) ||
              response?.embedding;
            const values = emb?.values;
            return Array.isArray(values) && values.length > 0 ? normalizeVector(values) : null;
          })
        );

        chunkTexts.forEach((txt, pos) => {
          const unit = chunkResults[pos];
          if (unit) {
            embeddingCache.set(txt, unit);
            if (embeddingCache.size > 400) {
              const firstKey = embeddingCache.keys().next().value;
              if (firstKey !== undefined) embeddingCache.delete(firstKey);
            }
          }
        });
      }
    } catch (embedErr: any) {
      console.warn("[SemanticMemory] embedContent failed:", embedErr?.message || embedErr);
      return null;
    }
  }

  const output: number[][] = [];
  for (const txt of normalizedInputs) {
    const cached = embeddingCache.get(txt);
    if (!cached) return null;
    output.push(cached);
  }
  return output;
}

// ---------------------------------------------------------------------------
// Gemini Decisions API (gemini-decision-1 on v1beta)
// Zero-hallucination rule: propagate explicit errors if key missing or blocked
// ---------------------------------------------------------------------------

export const SARVAGYA_DECISION_ROUTES: Record<string, string> = {
  coding_and_engineering: "Software engineering, debugging, architecture, APIs, TypeScript, React, Python, SQL, or DevOps.",
  finance_and_markets: "Stocks, NIFTY, SENSEX, equities, crypto, quantitative metrics, valuation, or economics.",
  maps_and_geography: "Places, restaurants, landmarks, coordinates, routes, transit, flights, satellites, or geography.",
  science_and_math: "Physics, chemistry, AlphaFold, molecular biology, mathematics, calculus, or scientific proofs.",
  workspace_and_productivity: "Gmail, Google Drive, Docs, Sheets, Calendar, Tasks, Reminders, Timers, or Google Keep notes.",
  creative_media: "Image generation, video synthesis, music composition, audio, speech synthesis, or design.",
  general_knowledge: "General conversation, live web lookup, news, history, or multi-domain overview.",
};

export function mapDecisionRouteToModule(selectedRoute: string): {
  targetTab: string;
  action: string;
} {
  switch (selectedRoute) {
    case "finance_and_markets":
      return { targetTab: "stocks", action: "OPEN_MODULE" };
    case "maps_and_geography":
      return { targetTab: "maps", action: "MAP_SEARCH" };
    case "science_and_math":
      return { targetTab: "science", action: "OPEN_MODULE" };
    case "workspace_and_productivity":
      return { targetTab: "workspace", action: "WORKSPACE_ACTION" };
    case "creative_media":
      return { targetTab: "creative", action: "OPEN_MODULE" };
    case "coding_and_engineering":
    case "general_knowledge":
    default:
      return { targetTab: "chat", action: "OPEN_MODULE" };
  }
}

export interface DecisionRouteResponse {
  model: "gemini-decision-1";
  selectedRoute: string;
  confidence: number;
  probabilities: Record<string, number>;
  needsLiveWeb: {
    probability: number;
    confidence: number;
    recommended: boolean;
  };
}

export function normalizeDecisionRoutes(routes: unknown): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (Array.isArray(routes)) {
    for (let i = 0; i < routes.length; i++) {
      const entry = routes[i];
      if (typeof entry === "string") {
        const clean = entry.trim();
        if (clean) normalized[clean.slice(0, 64)] = clean;
      } else if (entry && typeof entry === "object") {
        const obj = entry as Record<string, any>;
        const key = String(obj.id || obj.key || obj.name || obj.route || obj.label || `route_${i + 1}`).trim();
        const desc = String(obj.description || obj.text || obj.label || key).trim();
        if (key && desc) normalized[key.slice(0, 64)] = desc;
      }
    }
    return normalized;
  }
  if (routes && typeof routes === "object") {
    for (const [k, v] of Object.entries(routes as Record<string, unknown>)) {
      const cleanKey = String(k || "").trim();
      const cleanVal = String(v ?? k ?? "").trim();
      if (cleanKey && cleanVal) normalized[cleanKey.slice(0, 64)] = cleanVal;
    }
  }
  return normalized;
}

export async function evaluateRouteWithDecisionsApi(params: {
  input: string;
  routes?: Record<string, string> | Array<string | Record<string, any>>;
}): Promise<DecisionRouteResponse> {
  const keyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
  if (!keyValidation.valid) {
    const err: any = new Error(
      keyValidation.reason || "GEMINI_API_KEY is required on the server for Decisions API evaluation."
    );
    err.statusCode = 400;
    throw err;
  }

  const trimmed = (params.input || "").trim();
  if (!trimmed) {
    const err: any = new Error("Non-empty input is required for Decisions API routing.");
    err.statusCode = 400;
    throw err;
  }

  const normalizedRoutes = normalizeDecisionRoutes(params.routes);
  const criteria =
    Object.keys(normalizedRoutes).length >= 2
      ? normalizedRoutes
      : SARVAGYA_DECISION_ROUTES;

  const decisionsAi = createDecisionsClient();
  const result: any = await withTimeout(
    (decisionsAi as any).decisions.create({
      model: "gemini-decision-1",
      input: trimmed,
      questions: {
        target_route: {
          type: "choice",
          instructions: "Which SARVAGYA capability module should handle this user request?",
          criteria,
        },
        needs_live_web: {
          type: "noul",
          instructions: "Does this request require live/current real-time web information or external facts?",
          criteria: {
            true_description: "Requires current news, live prices, weather, places, or post-cutoff real-time facts.",
            false_description: "Self-contained logic, greeting, coding syntax, or timeless conceptual question.",
          },
        },
      },
    }),
    12000,
    "DECISIONS_API_TIMEOUT"
  );

  const routeAnswer = result?.answers?.target_route;
  const liveAnswer = result?.answers?.needs_live_web;

  if (!routeAnswer || routeAnswer.type !== "choice") {
    const reason = result?.prompt_feedback?.block_reason || "Decisions API omitted target_route answer.";
    const err: any = new Error(String(reason));
    err.statusCode = 400;
    throw err;
  }

  const liveProb = liveAnswer?.type === "noul" ? Number(liveAnswer.noul) : 0.5;
  const liveConf = liveAnswer?.type === "noul" ? Number(liveAnswer.confidence) : 0.5;

  return {
    model: "gemini-decision-1",
    selectedRoute: routeAnswer.choice,
    confidence: Number(routeAnswer.confidence ?? 0),
    probabilities: routeAnswer.probabilities || {},
    needsLiveWeb: {
      probability: liveProb,
      confidence: liveConf,
      recommended: liveProb >= 0.55,
    },
  };
}

export interface DecisionQuestionSpec {
  id: string;
  type: "noul" | "choice" | "score";
  instructions: string;
  criteria?: Record<string, string>;
  trueDescription?: string;
  falseDescription?: string;
  minScore?: number;
  maxScore?: number;
  scoreRubric?: string;
}

export async function evaluateDecisionWithGemini(params: {
  input: string;
  questions: DecisionQuestionSpec[];
}): Promise<{
  model: "gemini-decision-1";
  answers: Record<string, any>;
  promptFeedback: any;
}> {
  const keyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
  if (!keyValidation.valid) {
    const err: any = new Error(
      keyValidation.reason || "GEMINI_API_KEY is required on the server for Decisions API evaluation."
    );
    err.statusCode = 400;
    throw err;
  }

  const trimmed = (params.input || "").trim();
  if (!trimmed) {
    const err: any = new Error("Non-empty input is required for Decisions evaluation.");
    err.statusCode = 400;
    throw err;
  }

  const rawQuestions = Array.isArray(params.questions) ? params.questions : [];
  if (rawQuestions.length === 0) {
    const err: any = new Error("At least one decision question (noul, choice, or score) is required.");
    err.statusCode = 400;
    throw err;
  }

  const questionsPayload: Record<string, any> = {};
  for (const q of rawQuestions.slice(0, 8)) {
    const qId = String(q.id || "criterion").replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 48) || "criterion";
    const qAny = q as any;
    if (q.type === "noul" || qAny.type === "yes_no") {
      const desc =
        typeof qAny.criteria === "string" ? qAny.criteria : q.instructions;
      questionsPayload[qId] = {
        type: "noul",
        instructions: String(desc || qAny.question || "Evaluate whether the criterion holds true."),
        criteria: {
          true_description: String(
            q.trueDescription ||
              (typeof qAny.criteria === "object" ? qAny.criteria?.true_description : "") ||
              "Criterion holds true."
          ),
          false_description: String(
            q.falseDescription ||
              (typeof qAny.criteria === "object" ? qAny.criteria?.false_description : "") ||
              "Criterion does not hold."
          ),
        },
      };
    } else if (q.type === "choice") {
      let choiceCriteria: Record<string, string> | undefined =
        q.criteria && typeof q.criteria === "object" && Object.keys(q.criteria).length >= 2
          ? q.criteria
          : undefined;
      if (!choiceCriteria && Array.isArray(qAny.choices) && qAny.choices.length >= 2) {
        choiceCriteria = {};
        for (const ch of qAny.choices) {
          const cleanCh = String(ch || "").trim();
          if (cleanCh) choiceCriteria[cleanCh] = cleanCh;
        }
      }
      questionsPayload[qId] = {
        type: "choice",
        instructions: String(q.instructions || "Select the best-matching classification."),
        criteria:
          choiceCriteria && Object.keys(choiceCriteria).length >= 2
            ? choiceCriteria
            : { approve: "Meets acceptance requirements.", reject: "Fails acceptance requirements." },
      };
    } else if (q.type === "score") {
      const customLevels = Array.isArray((qAny as any).levels)
        ? (qAny as any).levels.map((s: any) => String(s || "").trim()).filter(Boolean)
        : null;
      const orderedCriteria =
        customLevels && customLevels.length >= 2
          ? customLevels
          : [
              `Level 1 (Lowest): Does not meet "${q.scoreRubric || q.instructions || "criterion"}"`,
              "Level 2 (Low): Marginal alignment",
              "Level 3 (Moderate): Acceptable alignment",
              "Level 4 (High): Strong alignment",
              `Level 5 (Highest): Exemplary "${q.scoreRubric || q.instructions || "criterion"}"`,
            ];
      questionsPayload[qId] = {
        type: "score",
        instructions: String(q.instructions || "Assign a calibrated rubric score."),
        criteria: orderedCriteria,
      };
    }
  }

  const decisionsAi = createDecisionsClient();
  const result: any = await withTimeout(
    (decisionsAi as any).decisions.create({
      model: "gemini-decision-1",
      input: trimmed,
      questions: questionsPayload,
    }),
    15000,
    "DECISIONS_API_TIMEOUT"
  );

  return {
    model: "gemini-decision-1",
    answers: result?.answers || {},
    promptFeedback: result?.prompt_feedback || null,
  };
}

// ---------------------------------------------------------------------------
// Multimodal Embeddings (gemini-embedding-2 across text, image, audio, pdf)
// ---------------------------------------------------------------------------

export interface MultimodalEmbedInput {
  id?: string;
  title?: string;
  text?: string;
  inlineData?: { data: string; mimeType: string };
}

export function buildMultimodalEmbedParts(item: MultimodalEmbedInput): any[] {
  const parts: any[] = [];
  const label = [item.title?.trim(), item.text?.trim()].filter(Boolean).join(": ");
  if (label) {
    parts.push({ text: label.slice(0, 4000) });
  }
  if (item.inlineData?.data && item.inlineData?.mimeType) {
    const cleanB64 = String(item.inlineData.data).replace(/^data:[^;]+;base64,/, "").trim();
    if (cleanB64) {
      parts.push({
        inlineData: {
          data: cleanB64,
          mimeType: String(item.inlineData.mimeType).trim(),
        },
      });
    }
  }
  return parts;
}

export async function embedMultimodalInputs(
  inputs: MultimodalEmbedInput[]
): Promise<number[][] | null> {
  if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini") || inputs.length === 0) {
    return null;
  }

  try {
    const results: number[][] = [];
    const CONCURRENCY = 4;
    for (let start = 0; start < inputs.length; start += CONCURRENCY) {
      const slice = inputs.slice(start, start + CONCURRENCY);
      const vectors = await Promise.all(
        slice.map(async (item) => {
          const parts = buildMultimodalEmbedParts(item);
          if (parts.length === 0) return null;
          const contents =
            parts.length === 1 && parts[0].text ? parts[0].text : [{ role: "user", parts }];
          const response: any = await withTimeout(
            getSemanticAiClient().models.embedContent({
              model: "gemini-embedding-2",
              contents,
            }),
            12_000,
            "MULTIMODAL_EMBED_TIMEOUT"
          );
          const emb =
            (Array.isArray(response?.embeddings) && response.embeddings[0]) ||
            response?.embedding;
          const values = emb?.values;
          return Array.isArray(values) && values.length > 0 ? normalizeVector(values) : null;
        })
      );
      for (const vec of vectors) {
        if (!vec) return null;
        results.push(vec);
      }
    }
    return results;
  } catch (err: any) {
    console.warn("[SemanticMemory] multimodal embedContent failed:", err?.message || err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Deep Research Step + Output Aggregator
// ---------------------------------------------------------------------------

export interface DeepResearchExtraction {
  report: string;
  thoughts: string[];
  citations: Array<{ title: string; url: string }>;
}

export function extractDeepResearchOutput(interaction: any): DeepResearchExtraction {
  const reportSegments: string[] = [];
  const thoughts: string[] = [];
  const citations: Array<{ title: string; url: string }> = [];
  const seenUrls = new Set<string>();

  if (Array.isArray(interaction?.outputs)) {
    for (const o of interaction.outputs) {
      if (o?.type === "text" && typeof o?.text === "string" && o.text.trim()) {
        reportSegments.push(o.text.trim());
      }
    }
  }

  if (Array.isArray(interaction?.steps)) {
    for (const step of interaction.steps) {
      if (step?.type === "thought" && typeof step?.summary === "string" && step.summary.trim()) {
        thoughts.push(step.summary.trim());
      }
      if (Array.isArray(step?.content)) {
        for (const item of step.content) {
          if (step.type === "model_output" && item?.type === "text" && typeof item?.text === "string" && item.text.trim()) {
            const trimmed = item.text.trim();
            if (!reportSegments.includes(trimmed)) {
              reportSegments.push(trimmed);
            }
          }
          if (item?.type === "thought" && typeof item?.text === "string" && item.text.trim()) {
            thoughts.push(item.text.trim());
          }
          const url = item?.url || item?.uri;
          if (typeof url === "string" && url.startsWith("http") && !seenUrls.has(url)) {
            seenUrls.add(url);
            citations.push({ title: String(item?.title || url), url });
          }
        }
      }
    }
  }

  return {
    report: reportSegments.join("\n\n").trim(),
    thoughts,
    citations,
  };
}

// ---------------------------------------------------------------------------
// Batch Sorting, Scoring & Ranking via Gemini Decisions API
// ---------------------------------------------------------------------------

export interface DecisionBatchCandidate {
  id: string;
  label?: string;
  text: string;
}

export interface DecisionRankedCandidate {
  id: string;
  label: string;
  text: string;
  score: number;
  normalizedScore: number;
  suitabilityProb: number;
  confidence: number;
  combinedScore: number;
  rank?: number;
  item?: string;
  calibratedProbability?: number;
  reasoning?: string;
}

export function sortDecisionRankedItems(items: DecisionRankedCandidate[]): DecisionRankedCandidate[] {
  return [...items].sort((a, b) => {
    if (b.combinedScore !== a.combinedScore) return b.combinedScore - a.combinedScore;
    if (b.score !== a.score) return b.score - a.score;
    return b.suitabilityProb - a.suitabilityProb;
  });
}

export function normalizeDecisionBatchCandidates(rawItems: unknown): DecisionBatchCandidate[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .slice(0, 12)
    .map((entry, idx) => {
      if (typeof entry === "string") {
        const text = entry.trim();
        return {
          id: `item-${idx + 1}`,
          label: text,
          text,
        };
      }
      if (entry && typeof entry === "object") {
        const obj = entry as Record<string, any>;
        const text = String(
          obj.text ?? obj.content ?? obj.description ?? obj.item ?? obj.label ?? obj.title ?? obj.name ?? ""
        ).trim();
        const label = String(obj.label ?? obj.title ?? obj.name ?? obj.item ?? obj.id ?? text).trim();
        return {
          id: String(obj.id || `item-${idx + 1}`),
          label: label || `Item ${idx + 1}`,
          text,
        };
      }
      return { id: `item-${idx + 1}`, label: `Item ${idx + 1}`, text: "" };
    })
    .filter((it) => it.text.length > 0);
}

export async function rankBatchWithDecisionsApi(params: {
  items: Array<string | DecisionBatchCandidate | Record<string, any>>;
  criterion: string;
  rubricLevels?: string[];
}): Promise<{
  model: "gemini-decision-1";
  criterion: string;
  ranked: DecisionRankedCandidate[];
  rankedItems: DecisionRankedCandidate[];
}> {
  const keyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
  if (!keyValidation.valid) {
    const err: any = new Error(
      keyValidation.reason || "GEMINI_API_KEY is required on the server for Decisions ranking."
    );
    err.statusCode = 400;
    throw err;
  }

  const criterion = String(params.criterion || "").trim();
  if (!criterion) {
    const err: any = new Error("A non-empty ranking criterion is required.");
    err.statusCode = 400;
    throw err;
  }

  const cleanItems = normalizeDecisionBatchCandidates(params.items);

  if (cleanItems.length === 0) {
    const err: any = new Error("At least one non-empty candidate item is required to rank.");
    err.statusCode = 400;
    throw err;
  }

  const rubric =
    Array.isArray(params.rubricLevels) && params.rubricLevels.length >= 2
      ? params.rubricLevels.map((s) => String(s).trim()).filter(Boolean)
      : [
          `Poor fit for: ${criterion}`,
          `Weak fit for: ${criterion}`,
          `Moderate fit for: ${criterion}`,
          `Strong fit for: ${criterion}`,
          `Exceptional fit for: ${criterion}`,
        ];

  const decisionsAi = createDecisionsClient();
  const maxIndex = Math.max(1, rubric.length - 1);
  const evaluated = await Promise.all(
    cleanItems.map(async (item): Promise<DecisionRankedCandidate> => {
      const response: any = await withTimeout(
        (decisionsAi as any).decisions.create({
          model: "gemini-decision-1",
          input: item.text,
          questions: {
            rubric_score: {
              type: "score",
              instructions: `Rate how strongly this candidate satisfies the criterion: "${criterion}".`,
              criteria: rubric,
            },
            meets_criterion: {
              type: "noul",
              instructions: `Does this candidate strongly satisfy: "${criterion}"?`,
              criteria: {
                true_description: `Clearly satisfies "${criterion}".`,
                false_description: `Fails or only weakly satisfies "${criterion}".`,
              },
            },
          },
        }),
        15_000,
        "DECISIONS_RANK_TIMEOUT"
      );

      const scoreAns = response?.answers?.rubric_score;
      const noulAns = response?.answers?.meets_criterion;
      if (!scoreAns && !noulAns) {
        const reason =
          response?.prompt_feedback?.block_reason ||
          "Decisions API blocked or omitted answer for candidate.";
        const err: any = new Error(String(reason));
        err.statusCode = 400;
        throw err;
      }

      const rawScore = scoreAns?.type === "score" ? Number(scoreAns.score) : 0;
      const normalizedScore = Math.max(0, Math.min(1, rawScore / maxIndex));
      const suitabilityProb = noulAns?.type === "noul" ? Number(noulAns.noul) : normalizedScore;
      const confidence = Math.max(
        Number(scoreAns?.confidence || 0),
        Number(noulAns?.confidence || 0)
      );
      const combinedScore = Number((normalizedScore * 0.65 + suitabilityProb * 0.35).toFixed(4));

      return {
        id: item.id,
        label: item.label || item.text,
        text: item.text,
        item: item.text,
        score: rawScore,
        normalizedScore,
        suitabilityProb,
        confidence,
        combinedScore,
        calibratedProbability: combinedScore,
        reasoning: `Rubric score ${rawScore.toFixed(2)}/${maxIndex} · Criterion match ${Math.round(suitabilityProb * 100)}% · Confidence ${Math.round(confidence * 100)}%`,
      };
    })
  );

  const sorted = sortDecisionRankedItems(evaluated).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  return {
    model: "gemini-decision-1",
    criterion,
    ranked: sorted,
    rankedItems: sorted,
  };
}
