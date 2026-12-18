const { db } = require("./connection.js");

const VALID_SETTINGS = new Set([
    "modlog_channel_id",
    "welcome_channel_id",
    "welcome_message",
    "autorole_id",
]);

const validateSetting = (setting) => {
    if (!VALID_SETTINGS.has(setting)) {
        throw new Error("Configuracion administrativa no valida.");
    }
    return setting;
};

const getStatement = db.prepare(
    "SELECT value FROM guild_settings WHERE guild_id = ? AND setting = ?",
);
const setStatement = db.prepare(`
    INSERT INTO guild_settings (guild_id, setting, value, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (guild_id, setting)
    DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`);
const deleteStatement = db.prepare(
    "DELETE FROM guild_settings WHERE guild_id = ? AND setting = ?",
);

const get = (guildId, setting) =>
    getStatement.get(String(guildId), validateSetting(setting))?.value || null;

const set = (guildId, setting, value) =>
    setStatement.run(String(guildId), validateSetting(setting), String(value), Date.now());

const clear = (guildId, setting) =>
    deleteStatement.run(String(guildId), validateSetting(setting)).changes > 0;

module.exports = { get, set, clear };
