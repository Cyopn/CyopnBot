const { db } = require("./connection.js");

const recordStatement = db.prepare(`
    INSERT INTO moderation_actions (
        guild_id, actor_id, target_id, action, reason, amount, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const listWarningsStatement = db.prepare(`
    SELECT id, actor_id AS actorId, reason, created_at AS createdAt
    FROM moderation_actions
    WHERE guild_id = ? AND target_id = ? AND action = 'warn'
    ORDER BY created_at DESC, id DESC
    LIMIT ?
`);
const countWarningsStatement = db.prepare(`
    SELECT COUNT(*) AS count
    FROM moderation_actions
    WHERE guild_id = ? AND target_id = ? AND action = 'warn'
`);
const listActionsStatement = db.prepare(`
    SELECT id, actor_id AS actorId, target_id AS targetId, action,
           reason, amount, created_at AS createdAt
    FROM moderation_actions
    WHERE guild_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ?
`);
const deleteWarningsStatement = db.prepare(`
    DELETE FROM moderation_actions
    WHERE guild_id = ? AND target_id = ? AND action = 'warn'
`);

const recordAction = (guildId, actorId, targetId, action, reason, amount = null) => {
    const result = recordStatement.run(
        String(guildId),
        String(actorId),
        targetId ? String(targetId) : null,
        String(action),
        String(reason || "Sin razon indicada").slice(0, 1000),
        Number.isInteger(amount) ? amount : null,
        Date.now(),
    );
    return Number(result.lastInsertRowid);
};

const clearWarningsTransaction = db.transaction((guildId, actorId, targetId) => {
    const { count } = countWarningsStatement.get(guildId, targetId);
    if (count === 0) return 0;

    deleteWarningsStatement.run(guildId, targetId);
    recordStatement.run(
        guildId,
        actorId,
        targetId,
        "clearwarnings",
        `Se eliminaron ${count} advertencias`,
        count,
        Date.now(),
    );
    return count;
});

const listWarnings = (guildId, targetId, limit = 10) =>
    listWarningsStatement.all(
        String(guildId),
        String(targetId),
        Math.max(1, Math.min(25, Number(limit) || 10)),
    );

const countWarnings = (guildId, targetId) =>
    countWarningsStatement.get(String(guildId), String(targetId)).count;

const listActions = (guildId, limit = 10) =>
    listActionsStatement.all(
        String(guildId),
        Math.max(1, Math.min(25, Number(limit) || 10)),
    );

const clearWarnings = (guildId, actorId, targetId) =>
    clearWarningsTransaction(String(guildId), String(actorId), String(targetId));

module.exports = {
    recordAction,
    listWarnings,
    countWarnings,
    listActions,
    clearWarnings,
};
