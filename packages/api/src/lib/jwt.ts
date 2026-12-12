import { jwtVerify, SignJWT } from "jose";

import { ENV } from "../config/env.server";
import { ACCESS_TOKEN_TTL_SECONDS } from "./session";

const JWT_ISSUER = "hornet";
const JWT_AUDIENCE = "hornet-web";

export type JwtUser = {
  id: string;
  email: string;
  name: string;
};

export type AccessTokenPayload = {
  sub: string;
  /** id of the refresh session this token belongs to; checked on every request */
  sid: string;
  email: string;
  name: string;
};

function getSecret() {
  return new TextEncoder().encode(ENV.JWT_SECRET);
}

export async function signAccessToken(user: JwtUser, sessionId: string) {
  return new SignJWT({ email: user.email, name: user.name, sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.sid !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string"
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      sid: payload.sid,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}
