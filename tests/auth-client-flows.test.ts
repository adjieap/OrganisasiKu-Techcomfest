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

import {
  performSignOutNavigation,
  resolveUnauthenticatedRedirectTarget,
} from "@/components/app-shell";
import {
  executeProductionAuthAction,
  executeProductionSignOut,
} from "@/components/demo-provider";
import {
  executeOnboardingSignOut,
  shouldRedirectOnboardingUnauthenticated,
} from "@/components/views/onboarding-view";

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

describe("Production sign-out result handling (Phase E.1 Fix A)", () => {
  it("clears client auth state and shows success toast only after confirmed server sign-out", async () => {
    const events: string[] = [];
    const requestSignOut = vi.fn(async () => {
      events.push("apiSignOut");
    });
    const clearClientSession = vi.fn(() => {
      events.push("clearClientSession");
    });
    const showToast = vi.fn((msg: string) => {
      events.push(`toast:${msg}`);
    });

    const result = await executeProductionSignOut({
      requestSignOut,
      clearClientSession,
      showToast,
    });

    expect(result).toEqual({ ok: true });
    expect(clearClientSession).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      "apiSignOut",
      "clearClientSession",
      "toast:Anda telah keluar dari akun.",
    ]);
  });

  it("treats HTTP 401 as effectively signed out and clears client auth state", async () => {
    const clearClientSession = vi.fn();
    const showToast = vi.fn();

    const result = await executeProductionSignOut({
      requestSignOut: async () => {
        throw new ClientApiError("Unauthorized", 401);
      },
      clearClientSession,
      showToast,
    });

    expect(result).toEqual({ ok: true });
    expect(clearClientSession).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith("Anda telah keluar dari akun.");
  });

  it("preserves authenticated client state on HTTP 500 without success toast or unhandled rejection", async () => {
    const clearClientSession = vi.fn();
    const showToast = vi.fn();

    const result = await executeProductionSignOut({
      requestSignOut: async () => {
        throw new ClientApiError("Internal DB stack trace detail", 500, "INTERNAL_ERROR");
      },
      clearClientSession,
      showToast,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(clearClientSession).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith("Anda telah keluar dari akun.");
    expect(result.error).not.toContain("stack trace");
    expect(showToast).toHaveBeenCalledWith(result.error);
  });

  it("preserves authenticated client state on network failure without leaking raw errors", async () => {
    const clearClientSession = vi.fn();
    const showToast = vi.fn();

    const result = await executeProductionSignOut({
      requestSignOut: async () => {
        throw new TypeError("Failed to fetch");
      },
      clearClientSession,
      showToast,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(clearClientSession).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith("Anda telah keluar dari akun.");
    expect(result.error).not.toContain("Failed to fetch");
    expect(showToast).toHaveBeenCalledWith(result.error);
  });
});

describe("AppShell sign-out navigation & redirect race prevention (Phase E.1 Fix B)", () => {
  it("closes menus, suppresses competing ?next= redirect, navigates once to /login, and refreshes router on success", async () => {
    const callOrder: string[] = [];
    let isExplicitSignOut = false;

    const closeMenus = vi.fn(() => {
      callOrder.push("closeMenus");
    });
    const replace = vi.fn((href: string) => {
      callOrder.push(`replace:${href}`);
    });
    const refresh = vi.fn(() => {
      callOrder.push("refresh");
    });
    const signOut = vi.fn(async () => {
      callOrder.push("signOut");
      // Simulate AppShell unauthenticated effect firing on /pengaturan as soon as signOut clears sessionStatus
      const competingTarget = resolveUnauthenticatedRedirectTarget({
        pathname: "/pengaturan",
        sessionExpired: false,
        isExplicitSignOut,
      });
      if (competingTarget) {
        replace(competingTarget);
      }
      return { ok: true as const };
    });

    const result = await performSignOutNavigation({
      closeMenus,
      markExplicitSignOut: (active) => {
        isExplicitSignOut = active;
      },
      signOut,
      router: { replace, refresh },
    });

    expect(result).toEqual({ ok: true });
    expect(isExplicitSignOut).toBe(true);
    expect(closeMenus).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/login");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual([
      "closeMenus",
      "signOut",
      "replace:/login",
      "refresh",
    ]);
  });

  it("does not navigate and resets explicit sign-out flag when signOut returns failure", async () => {
    let isExplicitSignOut = false;
    const replace = vi.fn();
    const refresh = vi.fn();

    const result = await performSignOutNavigation({
      closeMenus: vi.fn(),
      markExplicitSignOut: (active) => {
        isExplicitSignOut = active;
      },
      signOut: async () => ({
        ok: false as const,
        error: "Gagal keluar dari akun.",
      }),
      router: { replace, refresh },
    });

    expect(result).toEqual({
      ok: false,
      error: "Gagal keluar dari akun.",
    });
    expect(isExplicitSignOut).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("returns safe failure without unhandled rejection or navigation if signOut throws unexpectedly", async () => {
    let isExplicitSignOut = false;
    const replace = vi.fn();
    const refresh = vi.fn();

    const result = await performSignOutNavigation({
      closeMenus: vi.fn(),
      markExplicitSignOut: (active) => {
        isExplicitSignOut = active;
      },
      signOut: async () => {
        throw new Error("Unexpected sign-out error");
      },
      router: { replace, refresh },
    });

    expect(result.ok).toBe(false);
    expect(isExplicitSignOut).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("preserves next and reason=expired redirect parameters on unexpected session expiration", () => {
    expect(
      resolveUnauthenticatedRedirectTarget({
        pathname: "/pengaturan",
        sessionExpired: true,
        isExplicitSignOut: false,
      })
    ).toBe("/login?next=%2Fpengaturan&reason=expired");

    expect(
      resolveUnauthenticatedRedirectTarget({
        pathname: "/kegiatan",
        sessionExpired: false,
        isExplicitSignOut: false,
      })
    ).toBe("/login?next=%2Fkegiatan");

    expect(
      resolveUnauthenticatedRedirectTarget({
        pathname: "/",
        sessionExpired: false,
        isExplicitSignOut: false,
      })
    ).toBe("/login");

    expect(
      resolveUnauthenticatedRedirectTarget({
        pathname: "/pengaturan",
        sessionExpired: false,
        isExplicitSignOut: true,
      })
    ).toBeNull();
  });
});

describe("OnboardingView sign-out compatibility (Phase E.1.2)", () => {
  it("navigates to /login and refreshes once on successful logout without competing ?next= redirect", async () => {
    const explicitSignOutRef = { current: false };
    const callOrder: string[] = [];
    const replace = vi.fn((href: string) => {
      callOrder.push(`replace:${href}`);
    });
    const refresh = vi.fn(() => {
      callOrder.push("refresh");
    });
    const signOut = vi.fn(async () => {
      callOrder.push("signOut");
      // Simulate OnboardingView useEffect firing when sessionStatus flips to unauthenticated
      if (
        shouldRedirectOnboardingUnauthenticated({
          sessionStatus: "unauthenticated",
          isExplicitSignOut: explicitSignOutRef.current,
        })
      ) {
        replace("/login?next=/onboarding");
      }
      return { ok: true as const };
    });

    const result = await executeOnboardingSignOut({
      explicitSignOutRef,
      signOut,
      router: { replace, refresh },
    });

    expect(result).toEqual({ ok: true });
    expect(explicitSignOutRef.current).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/login");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["signOut", "replace:/login", "refresh"]);
  });

  it("does not navigate or refresh and resets flag when logout returns failure", async () => {
    const explicitSignOutRef = { current: false };
    const replace = vi.fn();
    const refresh = vi.fn();

    const result = await executeOnboardingSignOut({
      explicitSignOutRef,
      signOut: async () => ({
        ok: false as const,
        error: "Gagal keluar dari akun.",
      }),
      router: { replace, refresh },
    });

    expect(result).toEqual({ ok: false, error: "Gagal keluar dari akun." });
    expect(explicitSignOutRef.current).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("handles thrown signOut exception without unhandled rejection, navigation, or stuck flag", async () => {
    const explicitSignOutRef = { current: false };
    const replace = vi.fn();
    const refresh = vi.fn();

    const result = await executeOnboardingSignOut({
      explicitSignOutRef,
      signOut: async () => {
        throw new Error("Simulated signOut throw");
      },
      router: { replace, refresh },
    });

    expect(result?.ok).toBe(false);
    expect(explicitSignOutRef.current).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("prevents duplicate sign-out execution on concurrent double-click", async () => {
    const explicitSignOutRef = { current: false };
    let resolveSignOut!: (value: { ok: true }) => void;
    const signOut = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          resolveSignOut = resolve;
        })
    );
    const replace = vi.fn();
    const refresh = vi.fn();

    const first = executeOnboardingSignOut({
      explicitSignOutRef,
      signOut,
      router: { replace, refresh },
    });
    const second = executeOnboardingSignOut({
      explicitSignOutRef,
      signOut,
      router: { replace, refresh },
    });

    expect(await second).toBeNull();
    expect(signOut).toHaveBeenCalledTimes(1);

    resolveSignOut({ ok: true });
    expect(await first).toEqual({ ok: true });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/login");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("preserves /login?next=/onboarding redirect on unexpected session expiration while suppressing it on explicit logout", () => {
    expect(
      shouldRedirectOnboardingUnauthenticated({
        sessionStatus: "unauthenticated",
        isExplicitSignOut: false,
      })
    ).toBe(true);

    expect(
      shouldRedirectOnboardingUnauthenticated({
        sessionStatus: "unauthenticated",
        isExplicitSignOut: true,
      })
    ).toBe(false);

    expect(
      shouldRedirectOnboardingUnauthenticated({
        sessionStatus: "authenticated",
        isExplicitSignOut: false,
      })
    ).toBe(false);
  });
});
