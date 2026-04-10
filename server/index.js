import postgres from 'postgres';
import { SignJWT, jwtVerify } from 'jose';

const sql = postgres({
  host: 'localhost', port: 5433, database: 'enterprise_db',
  username: 'postgres', password: 'P@dSgn5418',
});

// 2. SECURITY CONFIGURATION
const SECRET_KEY = new TextEncoder().encode(Bun.env.JWT_SECRET);

async function verifyToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  try {
    const { payload } = await jwtVerify(token, SECRET_KEY);
    return payload;
  } catch (err) {
    return null;
  }
}

console.log("🚀 Enterprise Core API is starting on port 8000...");

const ROLES = {
  USER: 'user',
  ADMIN: 'admin'
};

/**
 * Authorization guard for role-based access control.
 * @param {Object} user - Decoded JWT user payload.
 * @param {string} requiredRole - Role required for access.
 * @param {Object} headers - CORS headers.
 * @returns {Response|null}
 */
function enforceRole(user, requiredRole, headers) {
  if (!user) return Response.json({ message: "Unauthorized. Please log in." }, { status: 401, headers });
  if (user.role !== requiredRole) return Response.json({ message: "Forbidden. Admin only." }, { status: 403, headers });
  return null;
}

Bun.serve({
  port: 8000,
  hostname: "0.0.0.0",
  async fetch(req) {
    const headers = {
      "Access-Control-Allow-Origin": "http://localhost:5173",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Credentials": "true",
    };

    if (req.method === "OPTIONS") return new Response(null, { headers });

    const url = new URL(req.url);
    const cookieHeader = req.headers.get("Cookie");
    let token = null;
    if (cookieHeader) {
      const cookies = Object.fromEntries(cookieHeader.split('; ').map(c => c.split('=')));
      token = cookies['auth_token'];
    }
    const user = token ? await verifyToken(`Bearer ${token}`) : null;

    // --- AUTHENTICATION ROUTES ---
    if (url.pathname === "/api/register" && req.method === "POST") {
      try {
        const { username, password, role } = await req.json();
        const hashedPassword = await Bun.password.hash(password);
        const finalRole = (role === 'admin' || role === 'user') ? role : 'user';
        await sql`INSERT INTO users (username, password, role) VALUES (${username}, ${hashedPassword}, ${finalRole})`;
        return Response.json({ message: "Identity created" }, { headers });
      } catch (err) {
        return Response.json({ message: "Username already exists" }, { status: 400, headers });
      }
    }

    if (url.pathname === "/api/login" && req.method === "POST") {
      const { username, password } = await req.json();
      const users = await sql`SELECT * FROM users WHERE username = ${username}`;
      if (users.length > 0 && await Bun.password.verify(password, users[0].password)) {
        const token = await new SignJWT({ userId: users[0].id, username: users[0].username, role: users[0].role })
          .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('4h').sign(SECRET_KEY);
        const resHeaders = new Headers(headers);
        resHeaders.append("Set-Cookie", `auth_token=${token}; HttpOnly; Path=/; Max-Age=14400; SameSite=Lax`);
        return Response.json({ user: { username: users[0].username, role: users[0].role } }, { headers: resHeaders });
      }
      return Response.json({ message: "Invalid credentials" }, { status: 401, headers });
    }

    if (url.pathname === "/api/logout" && req.method === "POST") {
      const resHeaders = new Headers(headers);
      resHeaders.append("Set-Cookie", "auth_token=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
      return Response.json({ message: "Logged out" }, { headers: resHeaders });
    }

    // --- SOCIAL & DASHBOARD ROUTES ---
    if (url.pathname === "/api/ideas" && req.method === "POST") {
      if (!user) return Response.json({ message: "Unauthorized" }, { status: 401, headers });
      const { content, is_anonymous } = await req.json();
      await sql`INSERT INTO ideas (user_id, author_name, content, is_anonymous) 
                VALUES (${user.userId}, ${user.username}, ${content}, ${is_anonymous || false})`;
      return Response.json({ message: "Idea submitted" }, { headers });
    }

    if (url.pathname === "/api/ideas" && req.method === "GET") {
      if (!user) return Response.json({ message: "Unauthorized" }, { status: 401, headers });
      const feed = await sql`
        SELECT i.*, 
        (SELECT COUNT(*) FROM likes WHERE idea_id = i.id) as like_count,
        (SELECT COUNT(*) FROM dislikes WHERE idea_id = i.id) as dislike_count,
        EXISTS(SELECT 1 FROM likes WHERE idea_id = i.id AND user_id = ${user.userId}) as is_liked,
        EXISTS(SELECT 1 FROM dislikes WHERE idea_id = i.id AND user_id = ${user.userId}) as is_disliked
        FROM ideas i WHERE i.status = 'approved' ORDER BY i.created_at DESC
      `;
      const maskedFeed = feed.map(item => ({
        ...item, author_name: item.is_anonymous ? "Anonymous Staff" : item.author_name
      }));
      return Response.json(maskedFeed, { headers });
    }

    // --- INTERACTION ROUTES (LIKE/DISLIKE/COMMENT) ---
    if (url.pathname.startsWith("/api/ideas/like/") && req.method === "POST") {
      if (!user) return Response.json({ message: "Unauthorized" }, { status: 401, headers });
      const ideaId = url.pathname.split('/').pop();
      await sql`DELETE FROM dislikes WHERE idea_id = ${ideaId} AND user_id = ${user.userId}`;
      const existing = await sql`SELECT * FROM likes WHERE idea_id = ${ideaId} AND user_id = ${user.userId}`;
      if (existing.length > 0) await sql`DELETE FROM likes WHERE idea_id = ${ideaId} AND user_id = ${user.userId}`;
      else await sql`INSERT INTO likes (idea_id, user_id) VALUES (${ideaId}, ${user.userId})`;
      return Response.json({ success: true }, { headers });
    }

    if (url.pathname.startsWith("/api/ideas/dislike/") && req.method === "POST") {
      if (!user) return Response.json({ message: "Unauthorized" }, { status: 401, headers });
      const ideaId = url.pathname.split('/').pop();
      await sql`DELETE FROM likes WHERE idea_id = ${ideaId} AND user_id = ${user.userId}`;
      const existing = await sql`SELECT * FROM dislikes WHERE idea_id = ${ideaId} AND user_id = ${user.userId}`;
      if (existing.length > 0) await sql`DELETE FROM dislikes WHERE idea_id = ${ideaId} AND user_id = ${user.userId}`;
      else await sql`INSERT INTO dislikes (idea_id, user_id) VALUES (${ideaId}, ${user.userId})`;
      return Response.json({ success: true }, { headers });
    }

    if (url.pathname.startsWith("/api/comments/") && req.method === "GET") {
      const ideaId = url.pathname.split('/').pop();
      const comments = await sql`SELECT * FROM comments WHERE idea_id = ${ideaId} ORDER BY created_at ASC`;
      return Response.json(comments, { headers });
    }

    if (url.pathname.startsWith("/api/comments/") && req.method === "POST") {
      if (!user) return Response.json({ message: "Unauthorized" }, { status: 401, headers });
      const ideaId = url.pathname.split('/').pop();
      const { content } = await req.json();
      await sql`INSERT INTO comments (idea_id, user_id, author_name, content) VALUES (${ideaId}, ${user.userId}, ${user.username}, ${content})`;
      return Response.json({ success: true }, { headers });
    }

    // --- ADMIN ROUTES ---
    if (url.pathname === "/api/admin/pending" && req.method === "GET") {
      const authError = enforceRole(user, ROLES.ADMIN, headers);
      if (authError) return authError;
      const pending = await sql`SELECT * FROM ideas WHERE status = 'pending' ORDER BY created_at ASC`;
      return Response.json(pending, { headers });
    }

    if (url.pathname.startsWith("/api/admin/approve/") && req.method === "PATCH") {
      const authError = enforceRole(user, ROLES.ADMIN, headers);
      if (authError) return authError;
      const ideaId = url.pathname.split('/').pop();
      await sql`UPDATE ideas SET status = 'approved' WHERE id = ${ideaId}`;
      return Response.json({ message: "Idea approved" }, { headers });
    }

    return new Response("Enterprise Core API Online", { headers });
  },
});