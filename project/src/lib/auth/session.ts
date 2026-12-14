
import "server-only";

import { cookies } from "next/headers";
import { getIronSession } from "iron-session";
import { redirect } from "next/navigation";
import { cache } from "react";

import type {
  Actor,
  User,
  CycleAssignment,
} from "@/shared/contracts/auth";
import type { CycleKey } from "@/shared/cycles";

import { roleSchema } from "@/shared/contracts/auth";
import {
  authorize,
  isEligible,
  validateAssignments,
  type Permission,
} from "./permissions";

// Dipertahankan sementara untuk kompatibilitas
// dengan actions.ts lama.
export async function sessionCookie(remember = true) {
  const password =
    process.env.SESSION_SECRET ||
    (process.env.NODE_ENV !== "production"
      ? "local-demo-only-secret-please-never-use-in-production"
      : undefined);

  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }

  return getIronSession<{ user?: User; expiresAt?: number }>(
    await cookies(),
    {
      password,
      cookieName: "ultrajaya_demo",
      ttl: remember ? 30 * 86400 : 8 * 3600,
      cookieOptions: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: remember ? 30 * 86400 : undefined,
      },
    },
  );
}

const VALID_CYCLES = [
  "pendapatan",
  "pengeluaran",
  "produksi",
  "penggajian",
] as const;

export const getCurrentUser = cache(async (): Promise<User | null> => {
  try {
    const cookieStore = await cookies();

    // Ambil cookie Supabase dari browser.
    const cookieHeader = cookieStore
      .getAll()
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");

    if (!cookieHeader) return null;

    const baseUrl =
      (process.env.NEXT_PUBLIC_API_URL ||
        process.env.BE_API_URL ||
        "https://backend-ultrajaya.vercel.app")
        .trim()
        .replace(/\/+$/, "");

    // Periksa session langsung ke backend.
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      method: "GET",
      headers: {
        cookie: cookieHeader,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403) {
        console.error("Auth ME Error:", response.status);
      }
      return null;
    }

    const result = await response.json();
    const data = result?.data;

    if (
      !data ||
      typeof data.id !== "string" ||
      typeof data.name !== "string" ||
      typeof data.email !== "string" ||
      data.active !== true
    ) {
      return null;
    }

    // Validasi role.
    const parsedRole = roleSchema.safeParse(data.role);

    if (!parsedRole.success) return null;

    // Validasi assignment.
    if (!Array.isArray(data.assignments)) return null;

    const assignments: CycleAssignment[] = [];

    const rawAssignments = data.assignments as Array<{
      cycle: unknown;
      duties: unknown;
    }>;

    for (const assignment of rawAssignments) {
      if (
        typeof assignment.cycle !== "string" ||
        !VALID_CYCLES.includes(
          assignment.cycle as (typeof VALID_CYCLES)[number],
        ) ||
        !Array.isArray(assignment.duties)
      ) {
        continue;
      }

      const cycle = assignment.cycle as CycleKey;
      const duties = assignment.duties.filter(
        (duty): duty is string =>
          typeof duty === "string" &&
          isEligible(parsedRole.data, cycle, duty),
      );

      if (duties.length > 0) {
        assignments.push({
          cycle,
          duties: [...new Set(duties)],
        });
      }
    }

    if (!validateAssignments(parsedRole.data, assignments)) {
      return null;
    }

    // Bentuk data sesuai kontrak FE.
    return {
      id: data.id,
      name: data.name,
      email: data.email,
      role: parsedRole.data,
      active: data.active,
      assignments,
    };
  } catch (error) {
    console.error("Get Current User Error:", error);
    return null;
  }
});

export async function requireUser(next = "/dashboard") {
  const user = await getCurrentUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  return user;
}

export async function requirePermission(
  permission: Permission,
  rule?: (actor: Actor) => boolean,
) {
  const user = await getCurrentUser();

  authorize(user, permission, rule);

  return user;
}
