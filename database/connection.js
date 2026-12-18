const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const databasePath = path.resolve(
    process.env.DATABASE_PATH || path.join(__dirname, "cyopnbot.sqlite"),
);
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

db.exec(`
    CREATE TABLE IF NOT EXISTS playlists (
        id INTEGER PRIMARY KEY,
        guild_id TEXT NOT NULL,
        name TEXT NOT NULL COLLATE NOCASE,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (guild_id, name)
    );

    CREATE TABLE IF NOT EXISTS playlist_tracks (
        playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK (position >= 1),
        title TEXT NOT NULL,
        author TEXT NOT NULL,
        duration TEXT NOT NULL,
        duration_seconds REAL NOT NULL,
        source TEXT NOT NULL,
        views TEXT NOT NULL,
        thumbnail TEXT,
        url TEXT NOT NULL,
        PRIMARY KEY (playlist_id, position)
    );

    CREATE TABLE IF NOT EXISTS community_channels (
        guild_id TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('suggestions', 'reports')),
        channel_id TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, purpose)
    );

    CREATE TABLE IF NOT EXISTS reminders (
        id INTEGER PRIMARY KEY,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        due_at INTEGER NOT NULL,
        message TEXT NOT NULL,
        retry_at INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS reminders_due_at_idx
        ON reminders (due_at, retry_at);
    CREATE INDEX IF NOT EXISTS reminders_user_idx
        ON reminders (guild_id, user_id, due_at);

    CREATE TABLE IF NOT EXISTS guild_settings (
        guild_id TEXT NOT NULL,
        setting TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, setting)
    );

    CREATE TABLE IF NOT EXISTS self_assignable_roles (
        guild_id TEXT NOT NULL,
        role_id TEXT NOT NULL,
        added_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, role_id)
    );

    CREATE TABLE IF NOT EXISTS moderation_actions (
        id INTEGER PRIMARY KEY,
        guild_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        target_id TEXT,
        action TEXT NOT NULL,
        reason TEXT NOT NULL,
        amount INTEGER,
        created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS moderation_actions_guild_idx
        ON moderation_actions (guild_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS moderation_warnings_idx
        ON moderation_actions (guild_id, target_id, action, created_at DESC);

`);

module.exports = { db, databasePath };
