export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmCompletionResult {
  content: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface LlmProvider {
  getModelInfo(): { provider: string; model: string };
  complete(messages: LlmChatMessage[], options?: { temperature?: number }): Promise<LlmCompletionResult>;
}
