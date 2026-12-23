import { projectChatTelemetry } from "../utils/chatTelemetry.util.js";
import { chatEventSchema, type ChatEvent } from "@theoryfoundry/contracts";
import type { ChatOrchestratorOptions, EventDraft } from "../chat.types.js";
export class ChatEvents {
  private values: ChatEvent[] = [];
  private waiting: Array<(event: ChatEvent | undefined) => void> = [];
  private ended = false;
  push(event: ChatEvent): void {
    const wake = this.waiting.shift();
    if (wake) wake(event);
    else this.values.push(event);
  }
  end(): void {
    this.ended = true;
    for (const wake of this.waiting.splice(0)) wake(undefined);
  }
  async next(): Promise<ChatEvent | undefined> {
    const value = this.values.shift();
    if (value) return value;
    if (this.ended) return undefined;
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private sequence = 0;
  private terminalDiagnosticCode: string | undefined;
  constructor(
    private readonly requestId: string,
    private readonly sessionId: string,
    private readonly clock: () => Date,
    private readonly observability:
      | ReturnType<
          NonNullable<ChatOrchestratorOptions["createObservabilitySink"]>
        >
      | undefined,
  ) {}
  emit(draft: EventDraft): void {
    const event = chatEventSchema.parse({
      ...draft,
      version: "3",
      requestId: this.requestId,
      sessionId: this.sessionId,
      sequence: this.sequence++,
      timestamp: this.clock().toISOString(),
    });
    this.push(event);
    if (!this.observability) return;
    if (event.type === "error") this.terminalDiagnosticCode = event.code;
    const { record, renderer, samples } = projectChatTelemetry(
      event,
      this.terminalDiagnosticCode,
    );
    this.observability.record(record);
    for (const sample of samples) this.observability.metric?.(sample);
    if (renderer) this.observability.record(renderer);
  }
}
