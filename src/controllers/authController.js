const crypto = require("crypto");
const mongoose = require("mongoose");

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || "royalgrandin-secret-session-key-maredumilli-2026-secure";

function signSessionToken(payload) {
  const fullPayload = {
    email: payload.email,
    role: payload.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}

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
    if (!decoded.exp || Date.now() > decoded.exp) {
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

exports.login = async (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (!username || !password) {
      return res.status(400).json({ error: "Username/Email and password are required." });
    }

    let isValid = false;
    let userEmail = String(username).trim().toLowerCase();

    try {
      const adminAuthCollection = mongoose.connection.db?.collection("admin_auth");
      if (adminAuthCollection) {
        const found = await adminAuthCollection.findOne({
          $or: [{ username: String(username).trim() }, { email: userEmail }],
        });
        if (found && found.password === password) {
          isValid = true;
          userEmail = found.email || userEmail;
        }
      }
    } catch (dbErr) {
      console.warn("DB check for admin_auth failed, checking fallback:", dbErr.message);
    }

    if (!isValid) {
      if (
        (userEmail === "admingrandin12@gmail.com" || userEmail === "admin") &&
        password === "Grandin@123#"
      ) {
        isValid = true;
        userEmail = "admingrandin12@gmail.com";
      }
    }

    if (!isValid) {
      return res.status(401).json({ error: "Invalid username or password. Please try again." });
    }

    const token = signSessionToken({ email: userEmail, role: "admin" });

    res.cookie("admin_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: "/",
    });

    res.json({
      success: true,
      message: "Authentication successful.",
      token,
      user: { email: userEmail, role: "admin" },
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Authentication failed." });
  }
};

exports.verifySession = async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    const token = cookies.admin_session || bearerToken;

    if (!token) {
      return res.status(401).json({ authenticated: false });
    }

    const session = verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ authenticated: false });
    }

    res.json({
      authenticated: true,
      user: { email: session.email, role: session.role },
    });
  } catch {
    res.status(401).json({ authenticated: false });
  }
};

exports.logout = async (req, res) => {
  res.clearCookie("admin_session", { path: "/" });
  res.json({ success: true, message: "Logged out successfully." });
};
