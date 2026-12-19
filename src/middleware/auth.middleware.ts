import type { NextFunction, Request, Response } from 'express';
import {
  createLocalJWKSet,
  errors as joseErrors,
  jwtVerify,
  type JSONWebKeySet,
  type JWTPayload,
} from 'jose';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { USER_ROLES, type UserRole } from '../constants/enums.js';
import { getAuth } from '../lib/auth.js';
import { UserModel } from '../models/User.model.js';
import type { AuthenticatedUser } from '../types/express.d.ts';

type LocalJWKSet = ReturnType<typeof createLocalJWKSet>;

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedJwks: LocalJWKSet | null = null;
let jwksCachedAt = 0;

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

async function getJwks(forceRefresh = false): Promise<LocalJWKSet> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now - jwksCachedAt < JWKS_CACHE_TTL_MS) {
    return cachedJwks;
  }

  const jwkSet = (await getAuth().api.getJwks()) as JSONWebKeySet;
  cachedJwks = createLocalJWKSet(jwkSet);
  jwksCachedAt = now;
  return cachedJwks;
}

export function clearJwksCache(): void {
  cachedJwks = null;
  jwksCachedAt = 0;
}

async function verifyBearerToken(token: string): Promise<JWTPayload> {
  const verifyOptions = {
    issuer: env.BETTER_AUTH_URL,
    audience: env.BETTER_AUTH_URL,
  };

  try {
    const jwks = await getJwks(false);
    const { payload } = await jwtVerify(token, jwks, verifyOptions);
    return payload;
  } catch (error) {
    // If key rotated or first key was minted after cache warm-up, refresh JWKS once.
    if (error instanceof joseErrors.JWKSNoMatchingKey) {
      const freshJwks = await getJwks(true);
      const { payload } = await jwtVerify(token, freshJwks, verifyOptions);
      return payload;
    }
    throw error;
  }
}

function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  return match?.[1]?.trim() || null;
}

export async function verifyJWT(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'Authentication required. Missing Bearer token.',
      });
      return;
    }

    const payload = await verifyBearerToken(token);
    const subject =
      typeof payload.sub === 'string'
        ? payload.sub
        : typeof payload.id === 'string'
          ? payload.id
          : null;

    if (!subject || !mongoose.Types.ObjectId.isValid(subject)) {
      res.status(401).json({
        success: false,
        message: 'Invalid token subject.',
      });
      return;
    }

    const dbUser = await UserModel.findById(subject)
      .select('name email phone image role isActive')
      .lean();

    if (!dbUser) {
      res.status(401).json({
        success: false,
        message: 'User account not found.',
      });
      return;
    }

    if (dbUser.isActive === false) {
      res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact an administrator.',
      });
      return;
    }

    const role: UserRole = isValidRole(dbUser.role) ? dbUser.role : 'CUSTOMER';

    req.user = {
      id: String(dbUser._id),
      email: dbUser.email,
      name: dbUser.name,
      phone: dbUser.phone ?? '',
      image: dbUser.image ?? null,
      role,
      isActive: dbUser.isActive,
    };

    next();
  } catch (error) {
    if (error instanceof joseErrors.JWTExpired) {
      res.status(401).json({
        success: false,
        message: 'Authentication token has expired. Please sign in again.',
      });
      return;
    }

    if (
      error instanceof joseErrors.JOSEError ||
      error instanceof joseErrors.JWTInvalid ||
      error instanceof joseErrors.JWSInvalid ||
      error instanceof joseErrors.JWSSignatureVerificationFailed ||
      error instanceof joseErrors.JWTClaimValidationFailed
    ) {
      res.status(401).json({
        success: false,
        message: 'Invalid authentication token.',
      });
      return;
    }

    next(error);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permission to perform this action.',
      });
      return;
    }

    next();
  };
}

export function getAuthenticatedUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new Error('getAuthenticatedUser called on an unauthenticated request');
  }
  return req.user;
}
