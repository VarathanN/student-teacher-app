import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { jwtSecret } from "./config.js";

export type UserRole = "TEACHER" | "STUDENT";
export type AuthUser = { id: string; role: UserRole };

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function createToken(user: AuthUser): string {
  return jwt.sign(user, jwtSecret(), { expiresIn: "7d" });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authorization = req.header("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const payload = jwt.verify(token, jwtSecret());
    if (typeof payload === "string" || typeof payload.id !== "string" || !isUserRole(payload.role)) {
      res.status(401).json({ error: "Invalid authentication token." });
      return;
    }
    req.user = { id: payload.id, role: payload.role };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token." });
  }
}

export function requireRole(role: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.user?.role !== role) {
      res.status(403).json({ error: `A ${role.toLowerCase()} account is required.` });
      return;
    }
    next();
  };
}

function isUserRole(value: unknown): value is UserRole {
  return value === "TEACHER" || value === "STUDENT";
}
