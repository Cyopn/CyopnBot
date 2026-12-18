const { db } = require("./connection.js");

const MAX_PLAYLISTS_PER_GUILD = 25;
const MAX_TRACKS_PER_PLAYLIST = 100;

const normalizeGuildId = (guildId) => {
    const normalized = String(guildId || "").trim();
    if (!normalized) throw new Error("Se requiere el identificador del servidor.");
    return normalized;
};

const normalizeName = (name) => {
    const normalized = String(name || "").trim();
    if (!normalized || normalized.length > 32 || /[\r\n]/.test(normalized)) {
        throw new Error("El nombre debe tener entre 1 y 32 caracteres y no incluir saltos de linea.");
    }
    return normalized;
};

const normalizeTrack = (track) => {
    if (!track || typeof track.url !== "string" || !/^https?:\/\//i.test(track.url)) {
        throw new Error("No se puede guardar una cancion sin un enlace reproducible.");
    }

    const durationSeconds = Number(track.durationSeconds);
    return {
        title: String(track.title || "Desconocido"),
        author: String(track.author || "Desconocido"),
        duration: String(track.duration || "Live"),
        durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
        source: String(track.source || "unknown"),
        views: String(track.views || "N/A"),
        thumbnail: typeof track.thumbnail === "string" ? track.thumbnail : null,
        url: track.url,
    };
};

const listStatement = db.prepare(`
    SELECT playlists.name, COUNT(playlist_tracks.position) AS trackCount
    FROM playlists
    LEFT JOIN playlist_tracks ON playlist_tracks.playlist_id = playlists.id
    WHERE playlists.guild_id = ?
    GROUP BY playlists.id
    ORDER BY playlists.name COLLATE NOCASE
`);
const getPlaylistStatement = db.prepare(
    "SELECT id, name FROM playlists WHERE guild_id = ? AND name = ?",
);
const getTracksStatement = db.prepare(`
    SELECT title, author, duration, duration_seconds AS durationSeconds,
           source, views, thumbnail, url
    FROM playlist_tracks
    WHERE playlist_id = ?
    ORDER BY position
`);
const countPlaylistsStatement = db.prepare(
    "SELECT COUNT(*) AS count FROM playlists WHERE guild_id = ?",
);
const insertPlaylistStatement = db.prepare(
    "INSERT INTO playlists (guild_id, name) VALUES (?, ?)",
);
const deleteTracksStatement = db.prepare(
    "DELETE FROM playlist_tracks WHERE playlist_id = ?",
);
const insertTrackStatement = db.prepare(`
    INSERT INTO playlist_tracks (
        playlist_id, position, title, author, duration, duration_seconds,
        source, views, thumbnail, url
    ) VALUES (
        @playlistId, @position, @title, @author, @duration, @durationSeconds,
        @source, @views, @thumbnail, @url
    )
`);
const deletePlaylistStatement = db.prepare(
    "DELETE FROM playlists WHERE id = ?",
);

const saveTransaction = db.transaction((guildId, name, tracks) => {
    let playlist = getPlaylistStatement.get(guildId, name);
    if (!playlist) {
        const { count } = countPlaylistsStatement.get(guildId);
        if (count >= MAX_PLAYLISTS_PER_GUILD) {
            throw new Error(`Cada servidor puede guardar hasta ${MAX_PLAYLISTS_PER_GUILD} playlists.`);
        }
        insertPlaylistStatement.run(guildId, name);
        playlist = getPlaylistStatement.get(guildId, name);
    }

    deleteTracksStatement.run(playlist.id);
    tracks.forEach((track, index) => {
        insertTrackStatement.run({
            playlistId: playlist.id,
            position: index + 1,
            ...track,
            durationSeconds: track.durationSeconds,
        });
    });

    return { name: playlist.name, trackCount: tracks.length };
});

const deleteTransaction = db.transaction((guildId, name) => {
    const playlist = getPlaylistStatement.get(guildId, name);
    if (!playlist) return null;

    const { trackCount } = db
        .prepare("SELECT COUNT(*) AS trackCount FROM playlist_tracks WHERE playlist_id = ?")
        .get(playlist.id);
    deletePlaylistStatement.run(playlist.id);
    return { name: playlist.name, trackCount };
});

const list = (guildId) => listStatement.all(normalizeGuildId(guildId));

const get = (guildId, name) => {
    const playlist = getPlaylistStatement.get(
        normalizeGuildId(guildId),
        normalizeName(name),
    );
    if (!playlist) return null;

    return {
        name: playlist.name,
        tracks: getTracksStatement.all(playlist.id),
    };
};

const save = (guildId, name, tracks) => {
    const normalizedGuildId = normalizeGuildId(guildId);
    const normalizedName = normalizeName(name);
    if (!Array.isArray(tracks) || tracks.length < 1 || tracks.length > MAX_TRACKS_PER_PLAYLIST) {
        throw new Error(`Una playlist debe tener entre 1 y ${MAX_TRACKS_PER_PLAYLIST} canciones.`);
    }

    return saveTransaction(
        normalizedGuildId,
        normalizedName,
        tracks.map(normalizeTrack),
    );
};

const remove = (guildId, name) =>
    deleteTransaction(normalizeGuildId(guildId), normalizeName(name));

module.exports = { list, get, save, delete: remove };
