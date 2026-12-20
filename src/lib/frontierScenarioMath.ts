// ============================================================================
// SARVAGYA AI — FRONTIER AI EVOLUTION & SINGLETON VS MULTIPOLAR SCENARIO MATH
// Pure, deterministic helpers (conceptual model only — never a forecast).
// ============================================================================

export type AIEvolutionStageId = "ani" | "agi" | "asi";

export interface AIEvolutionStage {
  id: AIEvolutionStageId;
  code: "ANI" | "AGI" | "ASI";
  title: string;
  subtitle: string;
  statusLabel: string;
  summary: string;
  capabilities: string[];
  limitations: string[];
}

export const AI_EVOLUTION_STAGES: readonly AIEvolutionStage[] = [
  {
    id: "ani",
    code: "ANI",
    title: "Narrow AI",
    subtitle: "Specialized intelligence for particular tasks",
    statusLabel: "Widespread Today",
    summary:
      "Systems excelling within defined domains—language, vision, coding, protein folding, or game play—without autonomous, unbounded transfer across every human endeavor.",
    capabilities: [
      "Fast pattern recognition, synthesis, and multimodal reasoning",
      "Real-time search grounding, tool use, and autonomous coding workflows",
      "Outperforms humans on many targeted benchmarks",
    ],
    limitations: [
      "Still requires human oversight, verification, and framing",
      "No verified independent agency or reliable self-directed invention loop",
    ],
  },
  {
    id: "agi",
    code: "AGI",
    title: "General AI",
    subtitle: "Human-level general-purpose intelligence",
    statusLabel: "Active Research Frontier",
    summary:
      "A system capable of learning, adapting, and reasoning reliably at or above human competence across virtually any cognitive task without task-specific retraining.",
    capabilities: [
      "Cross-domain transfer from novel instructions and scarce examples",
      "Long-horizon planning, error correction, and scientific synthesis",
      "Flexible collaboration across software, research, and real-world systems",
    ],
    limitations: [
      "No universally agreed benchmark proves AGI has been achieved",
      "Frontier labs trade benchmark leads rapidly rather than holding a permanent monopoly",
    ],
  },
  {
    id: "asi",
    code: "ASI",
    title: "Superintelligence",
    subtitle: "Theoretical ultimate stage beyond human intellect",
    statusLabel: "Theoretical / Unproven",
    summary:
      "Proposed by thinkers like I. J. Good and Nick Bostrom: intelligence far surpassing the best human minds in every intellectual domain, potentially capable of recursive self-improvement.",
    capabilities: [
      "Hypothetical rapid scientific, technological, and algorithmic breakthroughs",
      "Could compress decades of R&D if safe recursive improvement ever became possible",
    ],
    limitations: [
      "Remains a debated theoretical scenario—not guaranteed by science",
      "Even high capability does not automatically prevent rival labs or open-weight models from advancing",
    ],
  },
];

export interface FrontierLabContender {
  id: string;
  lab: string;
  flagship: string;
  focus: string;
  positionSummary: string;
  category: "Frontier Closed" | "Frontier & Open-Weight" | "Open-Weight Leader";
}

export const FRONTIER_LAB_CONTENDERS: readonly FrontierLabContender[] = [
  {
    id: "openai",
    lab: "OpenAI",
    flagship: "GPT-6.3 Astra",
    focus: "Consumer reach & frontier reasoning",
    positionSummary:
      "High consumer adoption (~1B weekly active ChatGPT users reported in late 2026) and strong benchmark rankings with GPT-6.3 Astra.",
    category: "Frontier Closed",
  },
  {
    id: "anthropic",
    lab: "Anthropic",
    flagship: "Claude Fable 5.2",
    focus: "Enterprise adoption & coding agents",
    positionSummary:
      "Strong US enterprise footprint and frequent #1 contention on intelligence and autonomous coding benchmarks with Claude Fable 5.2.",
    category: "Frontier Closed",
  },
  {
    id: "google",
    lab: "Google DeepMind",
    flagship: "Gemini 4 family",
    focus: "Custom TPU infrastructure & multimodal scale",
    positionSummary:
      "Combines custom chip infrastructure, >1B monthly Gemini users, and fast, cost-efficient frontier models—connected live inside SARVAGYA AI.",
    category: "Frontier Closed",
  },
  {
    id: "meta",
    lab: "Meta",
    flagship: "Meta Superintelligence Labs",
    focus: "Funded open-weight frontier research",
    positionSummary:
      "Pushes open-weight frontier releases backed by large-scale compute investment, spreading capability across the ecosystem.",
    category: "Frontier & Open-Weight",
  },
  {
    id: "xai",
    lab: "xAI",
    flagship: "Colossus 2 cluster",
    focus: "Single-site supercomputing scale",
    positionSummary:
      "Scaling frontier training aggressively via massive single-site supercomputing infrastructure.",
    category: "Frontier Closed",
  },
  {
    id: "open_asia",
    lab: "DeepSeek & Alibaba (Qwen)",
    flagship: "DeepSeek / Qwen Open Weights",
    focus: "Global open-weight diffusion",
    positionSummary:
      "Leading open-weight releases enabling anyone worldwide to inspect, host, and adapt capable models—countering single-lab lock-in.",
    category: "Open-Weight Leader",
  },
];

export interface ScenarioInputs {
  /** 0 (slow catch-up) to 100 (near-instant global diffusion of open weights) */
  openWeightDiffusion: number;
  /** 0 (widely distributed chips/labs) to 100 (extreme single-lab concentration) */
  computeConcentration: number;
  /** 0 (linear human-paced R&D) to 100 (rapid recursive self-improvement loop) */
  recursiveSpeed: number;
}

export interface ScenarioAssessment {
  /** 0 = strongly multipolar, 100 = high singleton concentration */
  singletonScore: number;
  regime: "MULTIPOLAR_RACE" | "CONTESTED_FRONTIER" | "SINGLETON_RISK";
  label: string;
  explanation: string;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Computes a purely conceptual Singleton vs. Multipolar index from user-adjusted
 * structural assumptions. Higher compute concentration and recursive improvement
 * raise singleton risk; faster open-weight diffusion pushes toward a multipolar race.
 */
export function evaluateSingletonScenario(inputs: ScenarioInputs): ScenarioAssessment {
  const openWeight = clampPercent(inputs.openWeightDiffusion);
  const compute = clampPercent(inputs.computeConcentration);
  const recursive = clampPercent(inputs.recursiveSpeed);

  const rawScore = 0.45 * compute + 0.45 * recursive + 0.1 * (100 - openWeight) - 0.25 * openWeight + 25;
  const singletonScore = clampPercent(rawScore);

  if (singletonScore >= 68) {
    return {
      singletonScore,
      regime: "SINGLETON_RISK",
      label: "Singleton-Leaning Scenario",
      explanation:
        "Tight compute concentration combined with fast recursive self-improvement outweighs open-weight diffusion, making a single runaway lead theoretically more plausible.",
    };
  }
  if (singletonScore >= 40) {
    return {
      singletonScore,
      regime: "CONTESTED_FRONTIER",
      label: "Contested Frontier",
      explanation:
        "Multiple labs stay close enough to trade the lead regularly, with periodic jumps quickly challenged by rivals and specialized models.",
    };
  }
  return {
    singletonScore,
    regime: "MULTIPOLAR_RACE",
    label: "Multipolar Ecosystem",
    explanation:
      "Rapid open-weight diffusion and distributed compute keep frontier AI spread across competing labs, countries, and specialized systems—making a single final AI unlikely.",
  };
}
