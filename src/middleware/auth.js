import { createRemoteJWKSet, jwtVerify } from "jose";
import { collection } from "../config/db.js";
import { toId, validId } from "../utils/helpers.js";

const ISSUER = process.env.AUTH_ISSUER || "bechedaw";
const AUDIENCE = process.env.AUTH_AUDIENCE || "bechedaw-api";
const ALGORITHM = process.env.AUTH_JWT_ALGORITHM || "EdDSA";

function resolveJwksUrl() {
  if (process.env.AUTH_JWKS_URL) return process.env.AUTH_JWKS_URL;
  const frontend = (process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000")
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");
  return `${frontend}/api/auth/jwks`;
}

let jwks = null;
function getJWKS() {
  if (!jwks) jwks = createRemoteJWKSet(new URL(resolveJwksUrl()));
  return jwks;
}

async function verifyTokenString(token) {
  const { payload } = await jwtVerify(token, getJWKS(), {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: [ALGORITHM],
  });
  if (!payload.sub || typeof payload.sub !== "string") {
    throw new Error("Token subject is missing");
  }
  return payload;
}

/**
 * Better Auth lives exclusively in Next.js. Express never imports Better Auth:
 * it verifies Better Auth-signed JWTs through the JWKS endpoint using jose.
 */
export async function verifyJWT(req, res, next) {
  const header = req.headers.authorization;
  if (!header) {
    return res
      .status(401)
      .json({ success: false, message: "Authorization token is required" });
  }
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res
      .status(401)
      .json({ success: false, message: "Use: Bearer <token>" });
  }
  try {
    req.auth = await verifyTokenString(token);
    next();
  } catch (error) {
    console.error("JWT verification failed:", error.message);
    return res.status(401).json({
      success: false,
      code: "INVALID_TOKEN",
      message: "Invalid or expired token",
    });
  }
}

export const verifyToken = verifyJWT;

/**
 * Attaches req.auth and the trusted req.user (loaded from MongoDB) when a
 * valid, non-banned bearer token is present; never rejects the request.
 */
export async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      const payload = await verifyTokenString(header.slice(7).trim());
      req.auth = payload;
      if (payload.sub && validId(payload.sub)) {
        const doc = await collection("user").findOne({ _id: toId(payload.sub) });
        if (doc && doc.isBanned !== true) {
          req.user = publicUser(doc);
          req.userDoc = doc;
        }
      }
    } catch {
      req.auth = undefined;
    }
  }
  next();
}

export function publicUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name || "",
    email: doc.email || "",
    image: doc.image || "",
    role: doc.role || "user",
    sellerStatus: doc.sellerStatus || null,
    businessName: doc.businessName || "",
    businessDescription: doc.businessDescription || "",
    phone: doc.phone || "",
    address: doc.address || "",
    isBanned: doc.isBanned === true,
    wishlist: Array.isArray(doc.wishlist) ? doc.wishlist.map(String) : [],
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

/**
 * Loads the trusted user record from MongoDB using the verified JWT subject.
 * Role, sellerStatus and ban state always come from the database.
 */
export async function requireAuth(req, res, next) {
  try {
    const sub = req.auth?.sub;
    if (!sub || !validId(sub)) {
      return res.status(401).json({ success: false, message: "Invalid authentication token" });
    }
    const doc = await collection("user").findOne({ _id: toId(sub) });
    if (!doc) {
      return res.status(401).json({ success: false, message: "Account no longer exists" });
    }
    if (doc.isBanned === true) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_BANNED",
        message: "Your account has been suspended by an administrator.",
      });
    }
    req.user = publicUser(doc);
    req.userDoc = doc;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Please sign in first" });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        code: "FORBIDDEN",
        message: "You do not have permission to access this resource",
      });
    }
    next();
  };
}

export const requireUser = requireRole("user");
export const requireAdmin = requireRole("admin");
export const requireSeller = requireRole("seller");

export function requireApprovedSeller(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "Please sign in first" });
  }
  if (req.user.role !== "seller" || req.user.sellerStatus !== "approved") {
    return res.status(403).json({
      success: false,
      code: "SELLER_NOT_APPROVED",
      message: "Your seller account is not approved yet",
    });
  }
  next();
}

/** Guards resources owned by a user id field; admins bypass the check. */
export function checkOwnership(getOwnerId, { allowAdmin = false } = {}) {
  return async (req, res, next) => {
    try {
      if (allowAdmin && req.user?.role === "admin") return next();
      const ownerId = await getOwnerId(req);
      if (!ownerId || String(ownerId) !== String(req.user?.id)) {
        return res.status(403).json({
          success: false,
          code: "FORBIDDEN",
          message: "You can only access your own resources",
        });
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
