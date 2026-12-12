export type TransactionalEmailPurpose =
  | "auth_verification"
  | "password_reset"
  | "workspace_invitation";

export interface TransactionalEmailPayload {
  readonly purpose: TransactionalEmailPurpose;
  readonly to: readonly string[];
  readonly subject: string;
  readonly html: string;
  readonly text?: string;
}

export interface EmailSendResult {
  readonly id: string;
  readonly provider: "resend" | "mock";
}

export interface EmailTransport {
  send(message: TransactionalEmailPayload & { readonly from: string }): Promise<EmailSendResult>;
}
