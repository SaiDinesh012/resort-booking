const crypto = require("crypto");

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || "royalgrandin-secret-session-key-maredumilli-2026-secure";

function verifySessionToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return null;
  }
  try {
    const [data, sig] = token.split(".");
    const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(data).digest("base64url");

    const sigBuffer = Buffer.from(sig);
    const expectedBuffer = Buffer.from(expectedSig);

    if (
      sigBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
    ) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(data, "base64url").toString("utf-8"));
    const nowSec = Math.floor(Date.now() / 1000);
    // Support both seconds and ms timestamps for backward compatibility
    const expSeconds = decoded.exp > 1e12 ? Math.floor(decoded.exp / 1000) : decoded.exp;
    if (!expSeconds || nowSec > expSeconds) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(";").forEach((cookie) => {
    const parts = cookie.split("=");
    const name = parts.shift()?.trim();
    if (name) {
      list[name] = decodeURIComponent(parts.join("=").trim());
    }
  });
  return list;
}

function getAdminFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie);
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const token = cookies.admin_session || bearerToken;
  if (!token) return null;
  const session = verifySessionToken(token);
  if (!session || session.role !== "admin") return null;
  return session;
}

function requireAdmin(req, res, next) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return res.status(401).json({
      error: "Unauthorized. Administrator authentication is required.",
    });
  }
  req.adminUser = admin;
  next();
}

module.exports = {
  verifySessionToken,
  getAdminFromRequest,
  requireAdmin,
};
