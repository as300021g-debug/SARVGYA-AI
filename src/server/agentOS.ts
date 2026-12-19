// ============================================================================
// SARVAGYA AI — PERSISTENT AUTONOMOUS AGENT OS (`src/server/agentOS.ts`)
// Features: Task Graph Planner, Disk Checkpointing, Bounded Retries, Approval Gates
// ============================================================================

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import {
  buildGeminiCandidateModels,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getSanitizedGeminiApiKey,
  isModelRateLimited,
  LIVE_FLASH_LITE_POOL,
  markModelRateLimited,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  sanitizeGenerateConfig,
  shouldCooldownModel,
  withTimeout,
} from "../../server/ai/quotaGuard.ts";
import { sanitizeUidForStorage } from "../../server/services/systemStateStore.ts";

export type StepStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "AWAITING_APPROVAL";
export type AllowedTool = "web_search" | "code_execution" | "knowledge_lookup" | "workspace_draft" | "system_diagnostic";

export interface AgentTaskStep {
  stepId: string;
  title: string;
  tool: AllowedTool;
  inputPrompt: string;
  requiresApproval: boolean;
  status: StepStatus;
  output?: string;
  sources?: Array<{ title: string; uri: string }>;
  retries: number;
  updatedAt: string;
}

export interface AgentJob {
  jobId: string;
  goal: string;
  status: "PLANNING" | "RUNNING" | "PAUSED_FOR_APPROVAL" | "COMPLETED" | "FAILED";
  steps: AgentTaskStep[];
  currentStepIndex: number;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
}

const DEFAULT_DATA_DIR = path.resolve("data");
if (!fs.existsSync(DEFAULT_DATA_DIR)) fs.mkdirSync(DEFAULT_DATA_DIR, { recursive: true });
const DEFAULT_JOBS_PATH = path.join(DEFAULT_DATA_DIR, "agent_jobs.json");

const ALLOWED_TOOLS = new Set<AllowedTool>([
  "web_search",
  "code_execution",
  "knowledge_lookup",
  "workspace_draft",
  "system_diagnostic",
]);

export class AutonomousAgentOS {
  private jobs = new Map<string, AgentJob>();
  private ai: GoogleGenAI;
  private onBroadcast: (event: Record<string, any>) => void;
  private primaryModel: string;
  private readonly jobsPath: string;

  constructor(
    apiKey: string,
    onBroadcast: (event: Record<string, any>) => void,
    model: string = PRIMARY_GEMINI_MODEL,
    customJobsPath?: string
  ) {
    this.ai = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    this.onBroadcast = onBroadcast;
    this.primaryModel = model;
    this.jobsPath = customJobsPath ? path.resolve(customJobsPath) : DEFAULT_JOBS_PATH;
    const dir = path.dirname(this.jobsPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    this.loadJobsFromDisk();
    this.resumeInterruptedJobs();
  }

  private loadJobsFromDisk(): void {
    if (!fs.existsSync(this.jobsPath)) return;
    try {
      const parsed: AgentJob[] = JSON.parse(fs.readFileSync(this.jobsPath, "utf-8"));
      if (Array.isArray(parsed)) {
        for (const job of parsed) {
          if (job && job.jobId) {
            this.jobs.set(job.jobId, job);
          }
        }
      }
    } catch (err) {
      console.error("Failed to load persisted agent jobs:", err);
    }
  }

  private saveCheckpoint(): void {
    try {
      const serialized = JSON.stringify(Array.from(this.jobs.values()), null, 2);
      const tmpPath = `${this.jobsPath}.tmp`;
      fs.writeFileSync(tmpPath, serialized);
      fs.renameSync(tmpPath, this.jobsPath);
    } catch (err) {
      console.error("Failed to write agent checkpoint:", err);
    }
  }

  private resumeInterruptedJobs(): void {
    for (const job of this.jobs.values()) {
      if (job.status === "RUNNING" || job.status === "PLANNING") {
        this.executeNextStep(job.jobId).catch((err) =>
          console.error(`Failed to resume job ${job.jobId}:`, err)
        );
      }
    }
  }

  public listJobs(): AgentJob[] {
    return Array.from(this.jobs.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public getJob(jobId: string): AgentJob | undefined {
    return this.jobs.get(jobId);
  }

  public async createAndStartJob(goal: string): Promise<AgentJob> {
    const jobId = crypto.randomUUID();
    const now = new Date().toISOString();

    const job: AgentJob = {
      jobId,
      goal,
      status: "PLANNING",
      steps: [],
      currentStepIndex: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.jobs.set(jobId, job);
    this.saveCheckpoint();
    this.onBroadcast({ type: "agent_job_created", job });

    // Generate structured task graph via Gemini candidate cascade
    try {
      const planCandidates = prioritizeHealthyModels([
        ...LIVE_FLASH_LITE_POOL,
        ...buildGeminiCandidateModels(this.primaryModel),
        "gemini-3.5-flash",
      ]);
      const hasHealthyPlanModel = planCandidates.some((m) => !isModelRateLimited(m));
      let planResponse: any = null;
      let planErr: any = null;

      for (const candidateModel of planCandidates) {
        if (planCandidates.length > 1 && hasHealthyPlanModel && isModelRateLimited(candidateModel)) {
          continue;
        }
        try {
          const planConfig = sanitizeGenerateConfig(candidateModel, {
            thinkingConfig: { thinkingLevel: "MINIMAL" },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  tool: { type: Type.STRING },
                  inputPrompt: { type: Type.STRING },
                  requiresApproval: { type: Type.BOOLEAN },
                },
                required: ["title", "tool", "inputPrompt", "requiresApproval"],
              },
            },
          });
          planResponse = await withTimeout(
            this.ai.models.generateContent({
              model: candidateModel,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: `Decompose this user goal into 3 to 6 concrete, sequential execution steps: "${goal}".
Allowed tools: "web_search", "code_execution", "knowledge_lookup", "workspace_draft", "system_diagnostic".
Mark requiresApproval=true if a step drafts external communications or modifies persistent workspace state.`,
                    },
                  ],
                },
              ],
              ...(planConfig ? { config: planConfig } : {}),
            }),
            Math.min(getModelTimeoutMs(candidateModel, 10_000), 10_000),
            "AGENT_PLAN_TIMEOUT"
          );
          if (planResponse?.text) break;
        } catch (err: any) {
          planErr = err;
          if (shouldCooldownModel(err)) {
            markModelRateLimited(candidateModel, getEffectiveCooldownDurationMs(err, candidateModel), err);
          }
        }
      }

      if (!planResponse?.text) {
        throw planErr || new Error("No Agent OS planning model returned a plan.");
      }

      const rawPlanText = String(planResponse.text || "[]")
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
      const jsonMatch = rawPlanText.match(/\[[\s\S]*\]/);
      const rawSteps: any[] = JSON.parse(jsonMatch ? jsonMatch[0] : rawPlanText);
      job.steps = rawSteps.map((s, idx) => ({
        stepId: `${jobId}-step-${idx + 1}`,
        title: s.title || `Step ${idx + 1}`,
        tool: ALLOWED_TOOLS.has(s.tool) ? s.tool : "web_search",
        inputPrompt: s.inputPrompt || goal,
        requiresApproval: Boolean(s.requiresApproval),
        status: "PENDING",
        retries: 0,
        updatedAt: new Date().toISOString(),
      }));

      job.status = "RUNNING";
      job.updatedAt = new Date().toISOString();
      this.saveCheckpoint();
      this.onBroadcast({ type: "agent_job_updated", job });

      // Trigger asynchronous background execution
      this.executeNextStep(jobId);
      return job;
    } catch (err: any) {
      job.status = "FAILED";
      job.lastError = err.message || "Planning failed";
      job.updatedAt = new Date().toISOString();
      this.saveCheckpoint();
      this.onBroadcast({ type: "agent_job_updated", job });
      return job;
    }
  }

  public async createJob(goal: string): Promise<AgentJob> {
    return this.createAndStartJob(goal);
  }

  public async approveJob(jobId: string, stepId?: string): Promise<AgentJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    const targetStepId = stepId || job.steps[job.currentStepIndex]?.stepId;
    if (!targetStepId) return job;
    return this.approveStep(jobId, targetStepId);
  }

  public async approveStep(jobId: string, stepId: string): Promise<AgentJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;

    const step = job.steps[job.currentStepIndex];
    if (!step || step.stepId !== stepId || step.status !== "AWAITING_APPROVAL") {
      return job;
    }

    step.requiresApproval = false;
    step.status = "PENDING";
    job.status = "RUNNING";
    job.updatedAt = new Date().toISOString();
    this.saveCheckpoint();
    this.onBroadcast({ type: "agent_job_updated", job });

    this.executeNextStep(jobId);
    return job;
  }

  public async retryJob(jobId: string): Promise<AgentJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.status = "RUNNING";
    job.lastError = undefined;
    const currentStep = job.steps[job.currentStepIndex];
    if (currentStep) {
      currentStep.status = "PENDING";
      currentStep.retries = 0;
    }
    this.saveCheckpoint();
    this.onBroadcast({ type: "agent_job_updated", job });
    this.executeNextStep(jobId);
    return job;
  }

  private async executeGenerateWithFallbacks(
    prompt: string,
    tools: any[] = [{ googleSearch: {} }]
  ): Promise<{ text: string; sources: Array<{ title: string; uri: string }> }> {
    const candidateModels = prioritizeHealthyModels([
      ...LIVE_FLASH_LITE_POOL,
      ...buildGeminiCandidateModels(this.primaryModel),
      "gemini-3.5-flash",
    ]);
    const hasHealthy = candidateModels.some((m) => !isModelRateLimited(m));
    const wantsSearch = Array.isArray(tools) && tools.some((t: any) => Boolean(t?.googleSearch));
    const { executeGroundedQuery, mergeUniqueSources, prepareLivePromptForGemini } = await import(
      "../../server/services/liveWebGrounding.ts"
    );
    const livePrep = await prepareLivePromptForGemini(prompt, wantsSearch);

    for (const model of candidateModels) {
      if (candidateModels.length > 1 && hasHealthy && isModelRateLimited(model)) continue;
      try {
        const cfg = sanitizeGenerateConfig(model, {
          systemInstruction: livePrep.groundingRule,
          temperature: 0.3,
          thinkingConfig: { thinkingLevel: "MINIMAL" },
          ...(Array.isArray(tools) && tools.length > 0 ? { tools } : {}),
        });

        const resp: any = await withTimeout(
          this.ai.models.generateContent({
            model,
            contents: [{ role: "user", parts: [{ text: livePrep.enhancedUserText }] }],
            ...(cfg ? { config: cfg } : {}),
          }),
          Math.min(getModelTimeoutMs(model), 8_000),
          "AGENT_STEP_TIMEOUT"
        );

        const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const sources = chunks
          .map((c: any) => (c.web ? { title: String(c.web.title || c.web.uri), uri: String(c.web.uri) } : null))
          .filter((s: any): s is { title: string; uri: string } => s !== null);

        if (resp.text) {
          return {
            text: resp.text,
            sources: mergeUniqueSources(sources, livePrep.liveSources),
          };
        }
      } catch (err: any) {
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
        }
        console.debug(`[AgentOS] ${model} fallback engaged`);
      }
    }

    const grounded = await executeGroundedQuery({
      prompt,
      preferredModel: PRIMARY_GEMINI_MODEL,
      enableNativeSearch: wantsSearch,
    });
    return {
      text: grounded.reply,
      sources: mergeUniqueSources(grounded.sources, livePrep.liveSources),
    };
  }

  private async executeNextStep(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "RUNNING") return;

    if (job.currentStepIndex >= job.steps.length) {
      job.status = "COMPLETED";
      job.updatedAt = new Date().toISOString();
      this.saveCheckpoint();
      this.onBroadcast({ type: "agent_job_completed", job });
      return;
    }

    const step = job.steps[job.currentStepIndex];

    // Check explicit approval gate
    if (step.requiresApproval) {
      step.status = "AWAITING_APPROVAL";
      job.status = "PAUSED_FOR_APPROVAL";
      job.updatedAt = new Date().toISOString();
      this.saveCheckpoint();
      this.onBroadcast({ type: "agent_job_approval_required", job, step });
      return;
    }

    step.status = "RUNNING";
    step.updatedAt = new Date().toISOString();
    this.saveCheckpoint();
    this.onBroadcast({ type: "agent_step_running", jobId, step });

    try {
      const priorOutputs = job.steps
        .slice(0, job.currentStepIndex)
        .map((s) => `[${s.title}]: ${s.output || ""}`)
        .join("\n\n");

      const tools: any[] = [];
      if (step.tool === "web_search") tools.push({ googleSearch: {} });
      if (step.tool === "code_execution") tools.push({ codeExecution: {} });

      const prompt = `Overall Goal: ${job.goal}\nPrior Completed Steps:\n${priorOutputs}\n\nExecute Current Step (${step.title}) using tool [${step.tool}]:\n${step.inputPrompt}`;

      const { text, sources } = await this.executeGenerateWithFallbacks(prompt, tools);

      step.sources = sources;
      step.output = text;
      step.status = "COMPLETED";
      step.updatedAt = new Date().toISOString();

      job.currentStepIndex++;
      job.updatedAt = new Date().toISOString();
      this.saveCheckpoint();
      this.onBroadcast({ type: "agent_job_updated", job });

      // Continue to next step with gentle 1-second pacing to prevent rate limits
      setTimeout(() => this.executeNextStep(jobId), 1000);
    } catch (err: any) {
      step.retries++;
      if (step.retries <= 2) {
        setTimeout(() => this.executeNextStep(jobId), 2000 * step.retries);
      } else {
        step.status = "FAILED";
        job.status = "FAILED";
        job.lastError = `Step "${step.title}" failed after 3 attempts: ${err.message}`;
        job.updatedAt = new Date().toISOString();
        this.saveCheckpoint();
        this.onBroadcast({ type: "agent_job_failed", job });
      }
    }
  }
}

export const agentOS = new AutonomousAgentOS(
  getSanitizedGeminiApiKey(),
  (event) => {
    // Agent broadcast callback
    console.log("[AutonomousAgentOS]", event.type, event.job?.jobId);
  }
);

const userAgentOSCache = new Map<string, AutonomousAgentOS>();

export function getAgentOSForUser(uid?: string): AutonomousAgentOS {
  if (!uid) return agentOS;
  const safeUid = sanitizeUidForStorage(uid);
  let inst = userAgentOSCache.get(safeUid);
  if (!inst) {
    inst = new AutonomousAgentOS(
      getSanitizedGeminiApiKey(),
      (event) => {
        console.log("[AutonomousAgentOS]", safeUid, event.type, event.job?.jobId);
      },
      PRIMARY_GEMINI_MODEL,
      path.resolve("data", "users", safeUid, "agent_jobs.json")
    );
    userAgentOSCache.set(safeUid, inst);
  }
  return inst;
}
