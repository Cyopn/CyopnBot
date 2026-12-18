const { db } = require("./connection.js");

const MAX_REMINDERS_PER_USER = 10;

const createTransaction = db.transaction((guildId, userId, channelId, dueAt, message) => {
    const { count } = db
        .prepare("SELECT COUNT(*) AS count FROM reminders WHERE guild_id = ? AND user_id = ?")
        .get(guildId, userId);
    if (count >= MAX_REMINDERS_PER_USER) {
        throw new Error(`Puedes tener como maximo ${MAX_REMINDERS_PER_USER} recordatorios pendientes.`);
    }

    const result = db
        .prepare(`
            INSERT INTO reminders (guild_id, user_id, channel_id, due_at, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(guildId, userId, channelId, dueAt, message, Date.now());
    return Number(result.lastInsertRowid);
});

const listDueStatement = db.prepare(`
    SELECT id, guild_id AS guildId, user_id AS userId,
           channel_id AS channelId, due_at AS dueAt, message, attempts
    FROM reminders
    WHERE due_at <= ? AND retry_at <= ?
    ORDER BY due_at
    LIMIT ?
`);
const listForUserStatement = db.prepare(`
    SELECT id, due_at AS dueAt, message
    FROM reminders
    WHERE guild_id = ? AND user_id = ?
    ORDER BY due_at
    LIMIT 10
`);
const deleteStatement = db.prepare("DELETE FROM reminders WHERE id = ?");
const cancelStatement = db.prepare(
    "DELETE FROM reminders WHERE id = ? AND guild_id = ? AND user_id = ?",
);
const retryStatement = db.prepare(`
    UPDATE reminders
    SET attempts = attempts + 1, retry_at = ?
    WHERE id = ?
`);

const create = (guildId, userId, channelId, dueAt, message) =>
    createTransaction(
        String(guildId),
        String(userId),
        String(channelId),
        Number(dueAt),
        String(message),
    );

const listDue = (now = Date.now(), limit = 25) =>
    listDueStatement.all(now, now, limit);

const listForUser = (guildId, userId) =>
    listForUserStatement.all(String(guildId), String(userId));

const remove = (id) => deleteStatement.run(Number(id)).changes > 0;

const cancel = (id, guildId, userId) =>
    cancelStatement.run(Number(id), String(guildId), String(userId)).changes > 0;

const retry = (id, retryAt) => retryStatement.run(Number(retryAt), Number(id)).changes > 0;

module.exports = { create, listDue, listForUser, remove, cancel, retry };
