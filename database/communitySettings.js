const { db } = require("./connection.js");

const VALID_PURPOSES = new Set(["suggestions", "reports"]);

const validatePurpose = (purpose) => {
    if (!VALID_PURPOSES.has(purpose)) {
        throw new Error("El destino debe ser suggestions o reports.");
    }
    return purpose;
};

const getChannelsStatement = db.prepare(
    "SELECT purpose, channel_id AS channelId FROM community_channels WHERE guild_id = ?",
);
const getChannelStatement = db.prepare(
    "SELECT channel_id AS channelId FROM community_channels WHERE guild_id = ? AND purpose = ?",
);
const setChannelStatement = db.prepare(`
    INSERT INTO community_channels (guild_id, purpose, channel_id, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (guild_id, purpose)
    DO UPDATE SET channel_id = excluded.channel_id, updated_at = excluded.updated_at
`);
const deleteChannelStatement = db.prepare(
    "DELETE FROM community_channels WHERE guild_id = ? AND purpose = ?",
);

const getChannels = (guildId) => {
    const channels = { suggestions: null, reports: null };
    for (const { purpose, channelId } of getChannelsStatement.all(String(guildId))) {
        channels[purpose] = channelId;
    }
    return channels;
};

const getChannel = (guildId, purpose) =>
    getChannelStatement.get(String(guildId), validatePurpose(purpose))?.channelId || null;

const setChannel = (guildId, purpose, channelId) =>
    setChannelStatement.run(
        String(guildId),
        validatePurpose(purpose),
        String(channelId),
        Date.now(),
    );

const clearChannel = (guildId, purpose) =>
    deleteChannelStatement.run(String(guildId), validatePurpose(purpose)).changes > 0;

module.exports = { getChannels, getChannel, setChannel, clearChannel };
