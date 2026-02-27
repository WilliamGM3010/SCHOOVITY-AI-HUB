import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";

const db = new Database("school_ai_hub.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT,
    role TEXT,
    tokens INTEGER DEFAULT 0,
    competency_scores TEXT DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT,
    description TEXT,
    date TEXT,
    location TEXT,
    category TEXT,
    points INTEGER,
    benefits TEXT
  );

  CREATE TABLE IF NOT EXISTS participations (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    event_id TEXT,
    status TEXT, -- 'joined', 'pending', 'approved'
    checkin_image TEXT,
    checkin_time TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(event_id) REFERENCES events(id)
  );
`);

// Seed initial data if empty
const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
if (userCount.count === 0) {
  db.prepare("INSERT INTO users (id, name, role, tokens, competency_scores) VALUES (?, ?, ?, ?, ?)").run(
    "admin-1", "Quản trị viên Đoàn", "admin", 0, "{}"
  );
  db.prepare("INSERT INTO users (id, name, role, tokens, competency_scores) VALUES (?, ?, ?, ?, ?)").run(
    "student-1", "Nguyễn Văn A", "student", 150, JSON.stringify({ "Giao tiếp": 40, "Giải quyết vấn đề": 30, "Sáng tạo": 20, "Lãnh đạo": 10 })
  );
  
  db.prepare("INSERT INTO events (id, title, description, date, location, category, points, benefits) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    "event-1", "Chiến dịch Xuân Tình Nguyện 2026", "Hỗ trợ người dân khó khăn đón Tết", "2026-01-25", "Quận 1, TP.HCM", "Môi trường", 50, "Giấy chứng nhận, 50 Tokens"
  );
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/events", (req, res) => {
    const events = db.prepare("SELECT * FROM events").all();
    res.json(events);
  });

  app.post("/api/events", (req, res) => {
    const { title, description, date, location, category, points, benefits } = req.body;
    const id = Math.random().toString(36).substr(2, 9);
    db.prepare("INSERT INTO events (id, title, description, date, location, category, points, benefits) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      id, title, description, date, location, category, points, benefits
    );
    res.json({ success: true, id });
  });

  app.get("/api/user/:id", (req, res) => {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id);
    if (user) {
      // @ts-ignore
      user.competency_scores = JSON.parse(user.competency_scores);
      res.json(user);
    } else {
      res.status(404).json({ error: "User not found" });
    }
  });

  app.post("/api/checkin", (req, res) => {
    const { user_id, event_id, image_url } = req.body;
    const id = Math.random().toString(36).substr(2, 9);
    db.prepare("INSERT INTO participations (id, user_id, event_id, status, checkin_image, checkin_time) VALUES (?, ?, ?, ?, ?, ?)").run(
      id, user_id, event_id, "pending", image_url, new Date().toISOString()
    );
    res.json({ success: true, id });
  });

  app.post("/api/approve-checkin", async (req, res) => {
    const { participation_id } = req.body;
    const participation = db.prepare("SELECT * FROM participations WHERE id = ?").get(participation_id) as any;
    
    if (!participation) return res.status(404).json({ error: "Not found" });

    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(participation.event_id) as any;
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(participation.user_id) as any;

    // Update status
    db.prepare("UPDATE participations SET status = 'approved' WHERE id = ?").run(participation_id);

    // Update tokens and competency
    const scores = JSON.parse(user.competency_scores);
    const category = event.category || "Khác";
    scores[category] = (scores[category] || 0) + 10;
    
    db.prepare("UPDATE users SET tokens = tokens + ?, competency_scores = ? WHERE id = ?").run(
      event.points, JSON.stringify(scores), user.id
    );

    res.json({ success: true });
  });

  app.get("/api/participations/:userId", (req, res) => {
    const participations = db.prepare(`
      SELECT e.title, e.category, p.checkin_time 
      FROM participations p 
      JOIN events e ON p.event_id = e.id 
      WHERE p.user_id = ? AND p.status = 'approved'
    `).all(req.params.userId);
    res.json(participations);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
