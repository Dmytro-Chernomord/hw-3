import type { Request, Response } from "express";
import { sessionLifetime } from "./sessions.ts";

const cookieName = "session";

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie(cookieName, token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    secure,
    maxAge: sessionLifetime,
  });
}

export function readSessionToken(req: Request): string | undefined {
  const prefix = `${cookieName}=`;
  return req.headers.cookie
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}
