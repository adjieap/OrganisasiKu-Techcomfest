import { describe, expect, it, vi } from "vitest";
import * as emailProductionModule from "@/lib/email";
import {
  createResendTransportFromEnv,
  ResendEmailTransport,
  TransactionalEmailService,
  type ResendClientLike,
} from "@/lib/email";
import { InMemoryMockEmailTransport } from "@/lib/email/mock-transport";
import { AppError, ConfigurationError, ValidationError } from "@/lib/errors/app-error";

describe("Transactional email boundary (Resend + isolated Mock transport)", () => {
  it("does not export InMemoryMockEmailTransport from production email barrel", () => {
    expect("InMemoryMockEmailTransport" in emailProductionModule).toBe(false);
  });

  it("unconditionally blocks real Resend SDK sends when NODE_ENV=test", async () => {
    expect(process.env.NODE_ENV).toBe("test");
    const transport = new ResendEmailTransport("re_test_key_1234");

    await expect(
      transport.send({
        from: "OrganisasiKu <noreply@organisasiku.id>",
        purpose: "workspace_invitation",
        to: ["panitia@organisasiku.id"],
        subject: "Undangan",
        html: "<p>Tes</p>",
      })
    ).rejects.toThrow(ConfigurationError);
  });

  it("handles deliberately injected mock Resend client success and redacts provider errors cleanly", async () => {
    const okClient: ResendClientLike = {
      emails: {
        send: vi.fn(async () => ({ data: { id: "re_msg_001" }, error: null })),
      },
    };
    const okTransport = new ResendEmailTransport("re_dev_key_1234", {
      client: okClient,
    });
    const okResult = await okTransport.send({
      from: "OrganisasiKu <noreply@organisasiku.id>",
      purpose: "auth_verification",
      to: ["user@organisasiku.id"],
      subject: "Verifikasi Akun",
      html: "<p>Kode verifikasi</p>",
    });
    expect(okResult).toEqual({ id: "re_msg_001", provider: "resend" });

    const failingClient: ResendClientLike = {
      emails: {
        send: vi.fn(async () => ({
          data: null,
          error: { message: "Resend internal key failure re_secret_999" },
        })),
      },
    };
    const failTransport = new ResendEmailTransport("re_dev_key_1234", {
      client: failingClient,
    });

    try {
      await failTransport.send({
        from: "OrganisasiKu <noreply@organisasiku.id>",
        purpose: "password_reset",
        to: ["user@organisasiku.id"],
        subject: "Reset Password",
        html: "<p>Reset</p>",
      });
      expect.unreachable("Expected AppError");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).statusCode).toBe(500);
      expect((error as AppError).exposeMessage).toBe(false);
    }
  });

  it("throws explicit ConfigurationError when email env is missing", () => {
    expect(() => createResendTransportFromEnv({})).toThrow(ConfigurationError);
  });

  it("validates every recipient email address before delegating to transport", async () => {
    const mock = new InMemoryMockEmailTransport();
    const service = new TransactionalEmailService(
      mock,
      "OrganisasiKu <noreply@organisasiku.id>"
    );

    const res = await service.sendTransactionalEmail({
      purpose: "workspace_invitation",
      to: ["panitia@organisasiku.id"],
      subject: "Undangan Panitia HMIF UNDIP",
      html: "<p>Silakan terima undangan Anda.</p>",
    });
    expect(res).toEqual({ id: "mock-email-1", provider: "mock" });
    expect(mock.sentMessages).toHaveLength(1);

    await expect(
      service.sendTransactionalEmail({
        purpose: "workspace_invitation",
        to: ["not-an-email"],
        subject: "Undangan",
        html: "<p>Halo</p>",
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      service.sendTransactionalEmail({
        purpose: "auth_verification",
        to: [""],
        subject: "Verifikasi",
        html: "<p>Halo</p>",
      })
    ).rejects.toThrow(ValidationError);
  });
});
