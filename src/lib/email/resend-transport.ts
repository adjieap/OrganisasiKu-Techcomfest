import "server-only";
import { Resend } from "resend";
import { AppError, ValidationError } from "@/lib/errors/app-error";
import { parseEmailEnv } from "@/lib/env";
import type {
  EmailSendResult,
  EmailTransport,
  TransactionalEmailPayload,
} from "./types";

export class ResendEmailTransport implements EmailTransport {
  private readonly client: Resend;

  constructor(apiKey: string) {
    if (!apiKey || !apiKey.startsWith("re_")) {
      throw new ValidationError("Resend API key must be a valid key starting with re_.");
    }
    this.client = new Resend(apiKey);
  }

  async send(
    message: TransactionalEmailPayload & { readonly from: string }
  ): Promise<EmailSendResult> {
    const { data, error } = await this.client.emails.send({
      from: message.from,
      to: [...message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    if (error || !data?.id) {
      throw new AppError("Failed to deliver transactional email via Resend.", {
        code: "INTERNAL_ERROR",
        statusCode: 500,
        exposeMessage: false,
        cause: error,
      });
    }

    return {
      id: data.id,
      provider: "resend",
    };
  }
}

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

export function createResendTransportFromEnv(): {
  transport: ResendEmailTransport;
  defaultFrom: string;
} {
  const { RESEND_API_KEY, EMAIL_FROM } = parseEmailEnv();
  return {
    transport: new ResendEmailTransport(RESEND_API_KEY),
    defaultFrom: EMAIL_FROM,
  };
}
