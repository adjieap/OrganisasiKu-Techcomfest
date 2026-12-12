import "server-only";
import { Resend } from "resend";
import { AppError, ConfigurationError, ValidationError } from "@/lib/errors/app-error";
import { parseEmailEnv } from "@/lib/env";
import type {
  EmailSendResult,
  EmailTransport,
  TransactionalEmailPayload,
} from "./types";

export interface ResendEmailsApiLike {
  send(payload: {
    from: string;
    to: string[];
    subject: string;
    html: string;
    text?: string;
  }): Promise<{
    data: { id: string } | null;
    error: unknown;
  }>;
}

export interface ResendClientLike {
  readonly emails: ResendEmailsApiLike;
}

export interface ResendTransportOptions {
  /**
   * Optional injected mock client for automated testing only.
   * When omitted, real Resend SDK requests are unconditionally blocked whenever
   * `process.env.NODE_ENV === "test"`.
   */
  readonly client?: ResendClientLike;
}

export class ResendEmailTransport implements EmailTransport {
  private readonly client: ResendClientLike;
  private readonly usesInjectedClient: boolean;

  constructor(apiKey: string, options: ResendTransportOptions = {}) {
    if (!apiKey || !apiKey.startsWith("re_")) {
      throw new ValidationError("Resend API key must be a valid key starting with re_.");
    }
    this.usesInjectedClient = Boolean(options.client);
    this.client = options.client ?? new Resend(apiKey);
  }

  async send(
    message: TransactionalEmailPayload & { readonly from: string }
  ): Promise<EmailSendResult> {
    if (process.env.NODE_ENV === "test" && !this.usesInjectedClient) {
      throw new ConfigurationError(
        "Real Resend email delivery is blocked when NODE_ENV=test. Use InMemoryMockEmailTransport or an injected mock client in tests."
      );
    }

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

export function createResendTransportFromEnv(
  source: Record<string, string | undefined> = process.env
): {
  transport: ResendEmailTransport;
  defaultFrom: string;
} {
  const { RESEND_API_KEY, EMAIL_FROM } = parseEmailEnv(source);
  return {
    transport: new ResendEmailTransport(RESEND_API_KEY),
    defaultFrom: EMAIL_FROM,
  };
}
