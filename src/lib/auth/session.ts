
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

export function normalizeBackendAssignments(
  role: User["role"],
  assignments: unknown,
): CycleAssignment[] {
  if (!Array.isArray(assignments)) return [];

  const normalized: CycleAssignment[] = [];

  for (const assignment of assignments) {
    if (
      !assignment ||
      typeof assignment !== "object" ||
      !("cycle" in assignment) ||
      !("duties" in assignment)
    ) {
      continue;
    }

    const cycle = assignment.cycle;
    const duties = assignment.duties;

    if (
      typeof cycle !== "string" ||
      !VALID_CYCLES.includes(cycle as (typeof VALID_CYCLES)[number]) ||
      !Array.isArray(duties)
    ) {
      continue;
    }

    const eligibleDuties = duties.filter(
      (duty): duty is string =>
        typeof duty === "string" &&
        isEligible(role, cycle as (typeof VALID_CYCLES)[number], duty),
    );

    if (eligibleDuties.length > 0) {
      normalized.push({
        cycle: cycle as (typeof VALID_CYCLES)[number],
        duties: [...new Set(eligibleDuties)],
      });
    }
  }

  return normalized;
}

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

    // Normalisasi assignment backend ke hak yang dikenali frontend.
    // Duty lama atau duty lintas siklus tidak boleh menolak login seluruh akun.
    const assignments = normalizeBackendAssignments(
      parsedRole.data,
      data.assignments,
    );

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
