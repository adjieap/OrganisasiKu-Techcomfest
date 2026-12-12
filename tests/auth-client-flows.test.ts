import { describe, expect, it, vi } from "vitest";
import { ClientApiError } from "@/lib/auth/client";

vi.mock("next/link", () => ({
  default: () => null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

import { performSignOutNavigation } from "@/components/app-shell";
import { executeProductionAuthAction } from "@/components/demo-provider";

const SIGN_IN_UNAUTH_MSG =
  "Sesi autentikasi gagal diverifikasi. Pastikan cookie browser aktif lalu coba masuk kembali.";
const SIGN_IN_FALLBACK_MSG = "Gagal masuk. Periksa email dan kata sandi Anda.";

const SIGN_UP_UNAUTH_MSG =
  "Akun diproses, tetapi sesi autentikasi belum aktif. Silakan masuk kembali atau periksa pengaturan cookie browser.";
const SIGN_UP_FALLBACK_MSG = "Gagal mendaftar. Periksa data akun Anda.";

describe("Production auth success verification (Fix A)", () => {
  it("returns ok:true for signIn only when refreshSession confirms authenticated === true", async () => {
    const callOrder: string[] = [];
    const authenticate = vi.fn(async () => {
      callOrder.push("signIn");
    });
    const refreshSession = vi.fn(async () => {
      callOrder.push("refreshSession");
      return { authenticated: true as const };
    });

    const result = await executeProductionAuthAction({
      authenticate,
      refreshSession,
      unauthenticatedErrorMessage: SIGN_IN_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_IN_FALLBACK_MSG,
    });

    expect(result).toEqual({ ok: true });
    expect(authenticate).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["signIn", "refreshSession"]);
  });

  it("returns ok:false for signIn when refreshed session remains unauthenticated", async () => {
    const authenticate = vi.fn(async () => undefined);
    const refreshSession = vi.fn(async () => ({ authenticated: false }));

    const result = await executeProductionAuthAction({
      authenticate,
      refreshSession,
      unauthenticatedErrorMessage: SIGN_IN_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_IN_FALLBACK_MSG,
    });

    expect(result).toEqual({
      ok: false,
      error: SIGN_IN_UNAUTH_MSG,
    });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("returns ok:false with refreshed session error when refreshSession reports config error during signIn", async () => {
    const authenticate = vi.fn(async () => undefined);
    const refreshSession = vi.fn(async () => ({
      authenticated: false,
      error: "Konfigurasi autentikasi server gagal dimuat.",
    }));

    const result = await executeProductionAuthAction({
      authenticate,
      refreshSession,
      unauthenticatedErrorMessage: SIGN_IN_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_IN_FALLBACK_MSG,
    });

    expect(result).toEqual({
      ok: false,
      error: "Konfigurasi autentikasi server gagal dimuat.",
    });
  });

  it("returns ok:true for signUp only when refreshSession confirms authenticated === true", async () => {
    const callOrder: string[] = [];
    const authenticate = vi.fn(async () => {
      callOrder.push("signUp");
    });
    const refreshSession = vi.fn(async () => {
      callOrder.push("refreshSession");
      return { authenticated: true as const };
    });

    const result = await executeProductionAuthAction({
      authenticate,
      refreshSession,
      unauthenticatedErrorMessage: SIGN_UP_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_UP_FALLBACK_MSG,
    });

    expect(result).toEqual({ ok: true });
    expect(authenticate).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["signUp", "refreshSession"]);
  });

  it("returns ok:false for signUp when refreshed session remains unauthenticated", async () => {
    const authenticate = vi.fn(async () => undefined);
    const refreshSession = vi.fn(async () => ({ authenticated: false }));

    const result = await executeProductionAuthAction({
      authenticate,
      refreshSession,
      unauthenticatedErrorMessage: SIGN_UP_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_UP_FALLBACK_MSG,
    });

    expect(result).toEqual({
      ok: false,
      error: SIGN_UP_UNAUTH_MSG,
    });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("returns ok:false without refreshing session when auth request rejects for signIn or signUp", async () => {
    const signInRefresh = vi.fn(async () => ({ authenticated: true }));
    const signInResult = await executeProductionAuthAction({
      authenticate: async () => {
        throw new ClientApiError("Email atau kata sandi tidak sesuai.", 401);
      },
      refreshSession: signInRefresh,
      unauthenticatedErrorMessage: SIGN_IN_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_IN_FALLBACK_MSG,
    });
    expect(signInResult).toEqual({
      ok: false,
      error: "Email atau kata sandi tidak sesuai.",
    });
    expect(signInRefresh).not.toHaveBeenCalled();

    const signUpRefresh = vi.fn(async () => ({ authenticated: true }));
    const signUpResult = await executeProductionAuthAction({
      authenticate: async () => {
        throw new ClientApiError(
          "Email sudah terdaftar atau data pendaftaran tidak valid.",
          422
        );
      },
      refreshSession: signUpRefresh,
      unauthenticatedErrorMessage: SIGN_UP_UNAUTH_MSG,
      fallbackErrorMessage: SIGN_UP_FALLBACK_MSG,
    });
    expect(signUpResult).toEqual({
      ok: false,
      error: "Email sudah terdaftar atau data pendaftaran tidak valid.",
    });
    expect(signUpRefresh).not.toHaveBeenCalled();
  });
});

describe("AppShell sign-out navigation refresh (Fix B)", () => {
  it("closes menus, awaits signOut, navigates to /login, and refreshes router in order", async () => {
    const callOrder: string[] = [];
    const closeMenus = vi.fn(() => {
      callOrder.push("closeMenus");
    });
    const signOut = vi.fn(async () => {
      callOrder.push("signOut");
    });
    const replace = vi.fn((href: string) => {
      callOrder.push(`replace:${href}`);
    });
    const refresh = vi.fn(() => {
      callOrder.push("refresh");
    });

    await performSignOutNavigation({
      closeMenus,
      signOut,
      router: { replace, refresh },
    });

    expect(closeMenus).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/login");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual([
      "closeMenus",
      "signOut",
      "replace:/login",
      "refresh",
    ]);
  });

  it("preserves error propagation if signOut throws before navigating", async () => {
    const replace = vi.fn();
    const refresh = vi.fn();

    await expect(
      performSignOutNavigation({
        closeMenus: vi.fn(),
        signOut: async () => {
          throw new Error("Sign-out failed");
        },
        router: { replace, refresh },
      })
    ).rejects.toThrow("Sign-out failed");

    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
