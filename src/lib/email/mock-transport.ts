import "server-only";
import type {
  EmailSendResult,
  EmailTransport,
  TransactionalEmailPayload,
} from "./types";

/**
 * In-memory mock email transport isolated from production exports.
 * Import directly from `@/lib/email/mock-transport` in automated tests only.
 */
export class InMemoryMockEmailTransport implements EmailTransport {
  public readonly sentMessages: Array<
    TransactionalEmailPayload & { readonly from: string }
  > = [];

  async send(
    message: TransactionalEmailPayload & { readonly from: string }
  ): Promise<EmailSendResult> {
    this.sentMessages.push(message);
    return {
      id: `mock-email-${this.sentMessages.length}`,
      provider: "mock",
    };
  }
}
