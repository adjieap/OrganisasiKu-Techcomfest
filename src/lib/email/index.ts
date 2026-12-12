import "server-only";
import { ValidationError } from "@/lib/errors/app-error";
import type {
  EmailSendResult,
  EmailTransport,
  TransactionalEmailPayload,
} from "./types";

export * from "./types";
export * from "./resend-transport";

/**
 * Application-facing transactional email service.
 * Strictly reserved for authentication verification, password resets, and
 * workspace/event invitations — never used for in-app task deadline reminders.
 */
export class TransactionalEmailService {
  constructor(
    private readonly transport: EmailTransport,
    private readonly defaultFrom: string
  ) {
    if (!defaultFrom.includes("@")) {
      throw new ValidationError("Default sender email must contain a valid address.");
    }
  }

  async sendTransactionalEmail(
    payload: TransactionalEmailPayload
  ): Promise<EmailSendResult> {
    if (payload.to.length === 0) {
      throw new ValidationError("At least one email recipient is required.");
    }
    if (!payload.subject.trim()) {
      throw new ValidationError("Email subject is required.");
    }
    if (!payload.html.trim()) {
      throw new ValidationError("Email HTML body is required.");
    }

    return this.transport.send({
      ...payload,
      from: this.defaultFrom,
    });
  }
}
