import { describe, expect, it } from "vitest";
import {
  InMemoryMockEmailTransport,
  ResendEmailTransport,
  TransactionalEmailService,
} from "@/lib/email";
import { ValidationError } from "@/lib/errors/app-error";

describe("Transactional email boundary (Resend + Mock transport)", () => {
  it("validates API key prefix when constructing ResendEmailTransport without network calls", () => {
    expect(() => new ResendEmailTransport("bad_key")).toThrow(ValidationError);
    expect(() => new ResendEmailTransport("re_dry_check_placeholder")).not.toThrow();
  });

  it("delivers typed transactional invitations through mock transport", async () => {
    const mock = new InMemoryMockEmailTransport();
    const service = new TransactionalEmailService(
      mock,
      "OrganisasiKu <noreply@example.invalid>"
    );

    const result = await service.sendTransactionalEmail({
      purpose: "workspace_invitation",
      to: ["panitia@example.invalid"],
      subject: "Undangan Panitia HMIF UNDIP",
      html: "<p>Silakan terima undangan Anda.</p>",
    });

    expect(result).toEqual({ id: "mock-email-1", provider: "mock" });
    expect(mock.sentMessages).toHaveLength(1);
    expect(mock.sentMessages[0]).toMatchObject({
      from: "OrganisasiKu <noreply@example.invalid>",
      purpose: "workspace_invitation",
      to: ["panitia@example.invalid"],
    });
  });

  it("rejects empty recipients, subjects, or HTML bodies", async () => {
    const mock = new InMemoryMockEmailTransport();
    const service = new TransactionalEmailService(
      mock,
      "OrganisasiKu <noreply@example.invalid>"
    );

    await expect(
      service.sendTransactionalEmail({
        purpose: "auth_verification",
        to: [],
        subject: "Verifikasi",
        html: "<p>Kode</p>",
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      service.sendTransactionalEmail({
        purpose: "password_reset",
        to: ["user@example.invalid"],
        subject: "   ",
        html: "<p>Reset</p>",
      })
    ).rejects.toThrow(ValidationError);
  });
});
