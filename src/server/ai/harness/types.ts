import { Role } from "@prisma/client";
import type { PermissionKey } from "@/server/permissions";
import type { ZodTypeAny } from "zod";

export type AssistantMode = "SIMULATED" | "REAL";

export type RefusalReason =
  | "WRITE_BLOCKED"
  | "PERMISSION_DENIED"
  | "INJECTION_DEFENDED"
  | "LOOP_LIMIT";

export type AssistantErrorCode =
  | "INVALID_KEY"
  | "NO_QUOTA"
  | "MODEL_UNAVAILABLE"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "SAFETY_BLOCKED"
  | "RATE_LIMIT"
  | "LOOP_LIMIT"
  | "INVALID_INPUT"
  | "INTERNAL_ERROR";

export interface ToolExecutionContext {
  companyId: string;
  companyName: string;
  currency: string;
  userId: string;
  userRole: Role;
}

export interface ToolExecutionSummary {
  name: string;
  label: string;
  durationMs: number;
  rowCount: number;
  status: "OK" | "INVALID_INPUT" | "PERMISSION_DENIED" | "ERROR";
}

export interface ToolCallRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolCallResult {
  callId: string;
  name: string;
  label: string;
  ok: boolean;
  data?: unknown;
  error?: string;
  durationMs: number;
  rowCount: number;
}

export interface ReadOnlyToolDefinition {
  name: string;
  label: string;
  description: string;
  access: "READ_ONLY";
  requiredPermission: PermissionKey;
  inputSchema: ZodTypeAny;
  outputSchema: ZodTypeAny;
  /** Esquema JSON declarativo (OpenAPI / Gemini FunctionDeclaration) */
  jsonParameters: {
    type: "OBJECT";
    properties: Record<
      string,
      {
        type: "STRING" | "INTEGER" | "NUMBER" | "BOOLEAN";
        description: string;
        enum?: string[];
      }
    >;
    required?: string[];
  };
  execute: (
    args: Record<string, unknown>,
    ctx: ToolExecutionContext
  ) => Promise<{ data: unknown; rowCount: number }>;
}

export interface ContextTurnMessage {
  role: "USER" | "ASSISTANT";
  content: string;
}

export interface ProviderStepInput {
  systemInstruction: string;
  userPrompt: string;
  history: ContextTurnMessage[];
  allowedTools: ReadOnlyToolDefinition[];
  toolResults: ToolCallResult[];
  stepIndex: number;
  companyName: string;
  currency: string;
  userRole: Role;
}

export interface ProviderStepOutput {
  toolCalls?: ToolCallRequest[];
  finalText?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AIProvider {
  readonly name: "SimulatedProvider" | "GeminiProvider";
  readonly mode: AssistantMode;
  readonly model: string | null;
  step(input: ProviderStepInput): Promise<ProviderStepOutput>;
}

export interface AssistantTurnResult {
  traceId: string;
  conversationId: string;
  conversationTitle: string;
  mode: AssistantMode;
  provider: string;
  model: string | null;
  reply: string;
  isRefusal: boolean;
  refusalReason: RefusalReason | null;
  toolsUsed: ToolExecutionSummary[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: "SUCCESS" | "REFUSED" | "RATE_LIMITED" | "ERROR";
  errorCode: AssistantErrorCode | null;
  errorTitle: string | null;
  errorMessage: string | null;
  retryable: boolean;
  canSwitchToSimulated: boolean;
}
