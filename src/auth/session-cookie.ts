import type { Request, Response } from "express";
import { sessionLifetime } from "./sessions.ts";

const cookieName = "session";
const cookieAttributes = {
  httpOnly: true,
  sameSite: "strict",
  path: "/",
} as const;

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie(cookieName, token, {
    ...cookieAttributes,
    secure,
    maxAge: sessionLifetime,
  });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(cookieName, { ...cookieAttributes, secure });
}

export function readSessionToken(req: Request): string | undefined {
  const prefix = `${cookieName}=`;
  return req.headers.cookie
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}
