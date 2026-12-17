import type { LLMProviderMode } from "@/types/work";

export const PRESETS: Array<{
  label: string;
  provider: LLMProviderMode;
  baseUrl: string;
  hintModel: string;
}> = [
  {
    label: "Google Gemini",
    provider: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    hintModel: "gemini-2.5-flash",
  },
  {
    label: "OpenAI 官方",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    hintModel: "gpt-4o-mini",
  },
  {
    label: "OpenRouter",
    provider: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    hintModel: "openai/gpt-4o-mini",
  },
  {
    label: "DeepSeek",
    provider: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    hintModel: "deepseek-chat",
  },
  {
    label: "SiliconFlow",
    provider: "openai",
    baseUrl: "https://api.siliconflow.cn/v1",
    hintModel: "Qwen/Qwen2.5-72B-Instruct",
  },
  {
    label: "Anthropic Claude",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com",
    hintModel: "claude-3-5-sonnet-latest",
  },
];
