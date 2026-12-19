import "server-only";
import { cookies, headers } from "next/headers";
import { createHmac } from "node:crypto";
import { db } from "./db";
import { sha256Hex } from "@/core/ledger";

export type Role = "member" | "organiser" | "guarantor";

export interface Actor {
  /** member id, or "g:<memberId>" for a guarantor */
  subject: string;
  role: Role;
}

export const cookieName = (circleId: string) => `gb_${circleId.replace(/[^a-z0-9-]/gi, "")}`;

export async function issueToken(circleId: string, subject: string, role: Role, token: string) {
  await db()`insert into tokens (token_hash, circle_id, subject, role)
             values (${sha256Hex(token)}, ${circleId}, ${subject}, ${role})
             on conflict (token_hash) do nothing`;
}

export async function actorForToken(circleId: string, token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  const rows = await db()<{ subject: string; role: Role }[]>`
    select subject, role from tokens where token_hash = ${sha256Hex(token)} and circle_id = ${circleId}`;
  return rows[0] ?? null;
}

/** The person behind this request: their circle cookie, or a personal-link token sent as a Bearer header (for the verifier CLI). */
export async function currentActor(circleId: string): Promise<Actor | null> {
  const jar = await cookies();
  const fromCookie = jar.get(cookieName(circleId))?.value;
  if (fromCookie) return actorForToken(circleId, fromCookie);
  const auth = (await headers()).get("authorization");
  const bearer = auth?.match(/^Bearer\s+([A-Za-z0-9_-]{10,64})$/)?.[1];
  return actorForToken(circleId, bearer);
}

export async function revokeTokens(circleId: string, subject: string) {
  await db()`delete from tokens where circle_id = ${circleId} and subject = ${subject}`;
}

export async function rememberToken(circleId: string, token: string) {
  const jar = await cookies();
  jar.set(cookieName(circleId), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
}

export async function forgetToken(circleId: string) {
  const jar = await cookies();
  jar.delete(cookieName(circleId));
}

/** Deterministic tokens for the demo circle's personas, so "View as …" needs no sign-in. */
export function demoToken(circleId: string, subject: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return createHmac("sha256", secret).update(`demo:${circleId}:${subject}`).digest("base64url").slice(0, 28);
}
