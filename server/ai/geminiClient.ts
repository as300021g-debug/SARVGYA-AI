import { GoogleGenAI } from "@google/genai";
import { getSanitizedGeminiApiKey } from "./quotaGuard.ts";

export const GEMINI_API_VERSION = "v1beta" as const;

export function createGeminiClient(options?: {
  apiKey?: string;
  timeoutMs?: number;
  apiVersion?: string;
}): GoogleGenAI {
  const effectiveKey =
    options?.apiKey !== undefined ? getSanitizedGeminiApiKey(options.apiKey) : getSanitizedGeminiApiKey();
  return new GoogleGenAI({
    apiKey: effectiveKey,
    apiVersion: options?.apiVersion ?? GEMINI_API_VERSION,
    httpOptions: {
      timeout: options?.timeoutMs ?? 30000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}
