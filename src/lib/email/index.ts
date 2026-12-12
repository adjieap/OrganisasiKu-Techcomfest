import "server-only";
import { z } from "zod";
import { extractEmailAddress } from "@/lib/env";
import { ValidationError } from "@/lib/errors/app-error";
import type {
  EmailSendResult,
  EmailTransport,
  TransactionalEmailPayload,
} from "./types";

export * from "./types";
export {
  createResendTransportFromEnv,
  ResendEmailTransport,
  type ResendClientLike,
  type ResendEmailsApiLike,
  type ResendTransportOptions,
} from "./resend-transport";

const recipientEmailSchema = z.string().trim().email();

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
    const parsedFrom = recipientEmailSchema.safeParse(
      extractEmailAddress(defaultFrom)
    );
    if (!parsedFrom.success) {
      throw new ValidationError("Default sender email must contain a valid address.");
    }
  }

  async sendTransactionalEmail(
    payload: TransactionalEmailPayload
  ): Promise<EmailSendResult> {
    if (payload.to.length === 0) {
      throw new ValidationError("At least one email recipient is required.");
    }

    const normalizedRecipients: string[] = [];
    for (const recipient of payload.to) {
      const parsed = recipientEmailSchema.safeParse(recipient);
      if (!parsed.success) {
        throw new ValidationError("Every email recipient must be a valid email address.");
      }
      normalizedRecipients.push(parsed.data);
    }

    if (!payload.subject.trim()) {
      throw new ValidationError("Email subject is required.");
    }
    if (!payload.html.trim()) {
      throw new ValidationError("Email HTML body is required.");
    }

    return this.transport.send({
      ...payload,
      to: normalizedRecipients,
      from: this.defaultFrom,
    });
  }
}
