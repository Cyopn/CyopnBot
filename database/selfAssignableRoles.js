const { db } = require("./connection.js");

const listStatement = db.prepare(`
    SELECT role_id AS roleId
    FROM self_assignable_roles
    WHERE guild_id = ?
    ORDER BY created_at, role_id
`);
const getStatement = db.prepare(
    "SELECT 1 FROM self_assignable_roles WHERE guild_id = ? AND role_id = ?",
);
const addStatement = db.prepare(`
    INSERT INTO self_assignable_roles (guild_id, role_id, added_by, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (guild_id, role_id) DO NOTHING
`);
const countStatement = db.prepare(
    "SELECT COUNT(*) AS count FROM self_assignable_roles WHERE guild_id = ?",
);
const removeStatement = db.prepare(
    "DELETE FROM self_assignable_roles WHERE guild_id = ? AND role_id = ?",
);

const addTransaction = db.transaction((guildId, roleId, actorId) => {
    if (getStatement.get(guildId, roleId)) return false;
    if (countStatement.get(guildId).count >= 20) {
        throw new Error("Cada servidor puede ofrecer hasta 20 roles autoasignables.");
    }
    return addStatement.run(guildId, roleId, actorId, Date.now()).changes > 0;
});

const list = (guildId) => listStatement.all(String(guildId)).map(({ roleId }) => roleId);

const has = (guildId, roleId) =>
    Boolean(getStatement.get(String(guildId), String(roleId)));

const add = (guildId, roleId, actorId) =>
    addTransaction(String(guildId), String(roleId), String(actorId));

const remove = (guildId, roleId) =>
    removeStatement.run(String(guildId), String(roleId)).changes > 0;

module.exports = { list, has, add, remove };
