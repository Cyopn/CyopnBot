const { EventEmitter } = require("events");
const axios = require("axios");
const googleTTS = require("google-tts-api");
const { createEmbed } = require("./functions.js");
const ytdlp = require("yt-dlp-exec");
const {
    joinVoiceChannel,
    createAudioPlayer,
    createAudioResource,
    AudioPlayerStatus,
    VoiceConnectionStatus,
    entersState,
    StreamType,
} = require("@discordjs/voice");

const MAX_PLAYLIST_ITEMS = 100;
const INACTIVITY_LEAVE_MS = 3 * 60 * 1000;
const INACTIVITY_NOTICE_DELETE_MS = 15 * 1000;

const parseYtdlpOutput = (output) => {
    if (!output) return null;
    if (typeof output === "object") return output;
    if (typeof output === "string") {
        try {
            return JSON.parse(output);
        } catch {
            return output.trim();
        }
    }
    return null;
};

const formatDuration = (seconds) => {
    if (!seconds || !Number.isFinite(seconds)) return "Live";
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) {
        return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    }
    return `${m}:${String(sec).padStart(2, "0")}`;
};

const SPOTIFY_URL_REGEX = /spotify\.com\/.*?(track|playlist|album)\/([a-zA-Z0-9]+)/i;
const SPOTIFY_URI_REGEX = /spotify:(track|playlist|album):([a-zA-Z0-9]+)/i;

const isUrl = (value) => /^https?:\/\//i.test(value || "");
const isYoutubePlaylistUrl = (value) => {
    if (!value) return false;
    return /(?:youtube\.com\/(?:playlist\?list=|watch\?.*list=)|youtu\.be\/[^?]+\?list=)/i.test(value);
};

class MusicManager {
    constructor(client) {
        this.client = client;
        this.events = new EventEmitter();
        this.queues = new Map();
        this.spotify = {
            accessToken: null,
            tokenExpiresAt: 0,
        };
    }

    getQueue(guildId) {
        return this.queues.get(guildId);
    }

    ensureQueue(guild, metadata) {
        let queue = this.queues.get(guild.id);
        if (queue) {
            queue.metadata = metadata;
            return queue;
        }

        const player = createAudioPlayer();
        queue = {
            guildId: guild.id,
            guild,
            metadata,
            connection: null,
            player,
            currentProcess: null,
            tracks: [],
            currentTrack: null,
            volume: 100,
            startedAt: 0,
            pausedAt: 0,
            totalPausedMs: 0,
            inactivityTimer: null,
            loopMode: "off",
            skipVotes: new Set(),
            skipRequested: false,
            controlToken: 0,
            nowPlayingMessageId: null,
            nowPlayingChannelId: null,
            tts: {
                items: [],
                processing: false,
                currentPlayer: null,
                wasMusicPlaying: false,
            },
        };

        player.on(AudioPlayerStatus.Idle, async () => {
            this.cleanupCurrentProcess(queue);
            const finishedTrack = queue.currentTrack;
            if (finishedTrack && !queue.skipRequested) {
                if (queue.loopMode === "track") {
                    queue.tracks.unshift(finishedTrack);
                } else if (queue.loopMode === "queue") {
                    queue.tracks.push(finishedTrack);
                }
            }
            queue.skipRequested = false;
            await this.playNext(queue);
        });

        player.on("error", async (error) => {
            this.cleanupCurrentProcess(queue);
            this.events.emit("error", queue, error);
            await this.playNext(queue);
        });

        this.queues.set(guild.id, queue);
        return queue;
    }

    async connect(queue, voiceChannel) {
        if (!queue.connection) {
            queue.connection = joinVoiceChannel({
                channelId: voiceChannel.id,
                guildId: voiceChannel.guild.id,
                adapterCreator: voiceChannel.guild.voiceAdapterCreator,
                selfDeaf: true,
            });

            queue.connection.on("error", (error) => {
                this.events.emit("error", queue, error);
                this.destroyQueue(queue.guildId);
            });

            queue.connection.on(VoiceConnectionStatus.Disconnected, async () => {
                const botMember = queue.guild.members.me;
                if (!botMember || !botMember.voice.channelId) {
                    this.destroyQueue(queue.guildId);
                    return;
                }

                try {
                    await Promise.race([
                        entersState(queue.connection, VoiceConnectionStatus.Signalling, 5_000),
                        entersState(queue.connection, VoiceConnectionStatus.Connecting, 5_000),
                    ]);
                } catch {
                    this.destroyQueue(queue.guildId);
                }
            });
        }

        queue.connection.subscribe(queue.player);
        try {
            await entersState(queue.connection, VoiceConnectionStatus.Ready, 20_000);
        } catch (error) {
            this.events.emit("error", queue, error);
            this.destroyQueue(queue.guildId);
            throw new Error("No se pudo establecer conexion de voz. Revisa permisos/canal e intenta de nuevo.");
        }
    }

    async resolveTracks(query, requestedBy) {
        const rawQuery = String(query || "").trim();
        const cleanedQuery = rawQuery.replace(/[<>]/g, "");

        const spotifyReference = this.parseSpotifyUrl(cleanedQuery);
        if (spotifyReference) {
            return await this.resolveSpotify(spotifyReference, requestedBy);
        }

        if (cleanedQuery.toLowerCase().includes("spotify.com/") || cleanedQuery.toLowerCase().includes("spotify:")) {
            throw new Error("No se pudo interpretar el enlace de Spotify. Verifica que sea valido.");
        }

        if (isUrl(cleanedQuery)) {
            if (isYoutubePlaylistUrl(cleanedQuery)) {
                const ytPlaylistTracks = await this.resolveYoutubePlaylist(cleanedQuery, requestedBy);
                if (ytPlaylistTracks.length > 0) return ytPlaylistTracks;
            }

            const extracted = await this.extractEntries(cleanedQuery);
            if (extracted.length > 0) {
                return extracted
                    .slice(0, MAX_PLAYLIST_ITEMS)
                    .map((entry) => this.normalizeTrack(entry, requestedBy))
                    .filter((track) => !!track.url);
            }
        }

        const search = await this.extractSingle(`ytsearch1:${cleanedQuery}`);
        if (!search) return [];
        return [this.normalizeTrack(search, requestedBy)];
    }

    async resolveSpotify(input, requestedBy) {
        const parsed = typeof input === "string" ? this.parseSpotifyUrl(input) : input;
        if (!parsed) return [];
        const spotifyUrl = parsed.url || `https://open.spotify.com/${parsed.type}/${parsed.id}`;

        let items = [];
        try {
            items = await this.fetchSpotifyTracks(parsed);
        } catch (error) {
            if (parsed.type === "track") {
                const fallback = await this.fetchSpotifyOembedTrack(spotifyUrl);
                if (fallback) {
                    items = [fallback];
                } else {
                    throw error;
                }
            } else {
                throw error;
            }
        }
        if (items.length === 0) return [];

        const tracks = [];
        const batchSize = 5;
        const slice = items.slice(0, MAX_PLAYLIST_ITEMS);
        for (let i = 0; i < slice.length; i += batchSize) {
            const batch = slice.slice(i, i + batchSize);
            const resolved = await Promise.all(
                batch.map(async (item) => {
                    const artist = item.artist || "";
                    const title = item.title || "";
                    const query = `${title} ${artist}`.trim();
                    if (!query) return null;
                    const yt = await this.extractSingle(`ytsearch1:${query}`);
                    if (!yt) return null;
                    return this.normalizeTrack(yt, requestedBy);
                }),
            );

            for (const result of resolved) {
                if (result?.url) tracks.push(result);
            }
        }

        return tracks;
    }

    async resolveYoutubePlaylist(url, requestedBy) {
        const entries = await this.extractEntries(url, true);
        if (!entries.length) return [];

        const tracks = [];
        for (const item of entries.slice(0, MAX_PLAYLIST_ITEMS)) {
            const entryUrl = this.getEntryPlayableUrl(item);
            if (!entryUrl) continue;

            const full = await this.extractSingle(entryUrl);
            if (!full) continue;

            const normalized = this.normalizeTrack(full, requestedBy);
            if (normalized.url) tracks.push(normalized);
        }

        return tracks;
    }

    getEntryPlayableUrl(entry) {
        if (!entry || typeof entry !== "object") return null;

        if (typeof entry.webpage_url === "string" && /^https?:\/\//i.test(entry.webpage_url)) {
            return entry.webpage_url;
        }

        if (typeof entry.url === "string") {
            if (/^https?:\/\//i.test(entry.url)) return entry.url;
            if (/^[a-zA-Z0-9_-]{6,}$/.test(entry.url)) {
                return `https://www.youtube.com/watch?v=${entry.url}`;
            }
        }

        if (typeof entry.id === "string" && /^[a-zA-Z0-9_-]{6,}$/.test(entry.id)) {
            return `https://www.youtube.com/watch?v=${entry.id}`;
        }

        return null;
    }

    async extractSingle(urlOrQuery) {
        let raw;
        try {
            raw = await ytdlp(urlOrQuery, {
                dumpSingleJson: true,
                noWarnings: true,
                noCheckCertificates: true,
                ignoreErrors: true,
                defaultSearch: "ytsearch1",
                flatPlaylist: false,
            });
        } catch {
            return null;
        }
        const parsed = parseYtdlpOutput(raw);
        if (!parsed || typeof parsed !== "object") return null;
        if (parsed.entries && Array.isArray(parsed.entries) && parsed.entries.length > 0) {
            return parsed.entries[0];
        }
        return parsed;
    }

    async extractEntries(url, allowFlat = false) {
        let raw;
        try {
            raw = await ytdlp(url, {
                dumpSingleJson: true,
                noWarnings: true,
                noCheckCertificates: true,
                ignoreErrors: true,
                flatPlaylist: allowFlat,
                playlistEnd: MAX_PLAYLIST_ITEMS,
            });
        } catch {
            return [];
        }
        const parsed = parseYtdlpOutput(raw);
        if (!parsed) return [];
        if (Array.isArray(parsed.entries)) {
            return parsed.entries.filter(Boolean);
        }
        if (typeof parsed === "object") {
            return [parsed];
        }
        return [];
    }

    normalizeTrack(raw, requestedBy) {
        const source = raw.extractor_key || raw.extractor || "youtube";
        const url = raw.webpage_url || raw.url || raw.original_url || "";
        const seconds = Number(raw.duration) || 0;
        return {
            title: raw.title || "Desconocido",
            author: raw.artist || raw.uploader || raw.channel || "Desconocido",
            duration: formatDuration(seconds),
            durationSeconds: seconds,
            source,
            views: raw.view_count ? String(raw.view_count) : "N/A",
            thumbnail: raw.thumbnail || null,
            url,
            requestedBy,
        };
    }

    getSpotifyCredentials() {
        const clientId = process.env.SPOTIFY_CLIENT_ID;
        const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
        if (!clientId || !clientSecret) {
            throw new Error(
                "Para usar enlaces de Spotify necesitas SPOTIFY_CLIENT_ID y SPOTIFY_CLIENT_SECRET en .env.",
            );
        }
        return { clientId, clientSecret };
    }

    getSpotifyMarket() {
        return String(process.env.SPOTIFY_MARKET || "US").trim() || "US";
    }

    async getSpotifyAccessToken() {
        const now = Date.now();
        if (this.spotify.accessToken && this.spotify.tokenExpiresAt - 30_000 > now) {
            return this.spotify.accessToken;
        }

        const { clientId, clientSecret } = this.getSpotifyCredentials();
        const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
        const payload = new URLSearchParams({
            grant_type: "client_credentials",
        });

        const response = await axios.post("https://accounts.spotify.com/api/token", payload, {
            headers: {
                Authorization: `Basic ${auth}`,
                "Content-Type": "application/x-www-form-urlencoded",
            },
        });

        const accessToken = response?.data?.access_token;
        const expiresIn = Number(response?.data?.expires_in) || 0;
        if (!accessToken) {
            throw new Error("Spotify no devolvio un token valido.");
        }

        this.spotify.accessToken = accessToken;
        this.spotify.tokenExpiresAt = now + expiresIn * 1000;
        return accessToken;
    }

    parseSpotifyUrl(value) {
        const raw = String(value || "").trim();
        if (!raw) return null;
        const cleaned = raw.replace(/[<>]/g, "");

        const urlMatch = SPOTIFY_URL_REGEX.exec(cleaned);
        if (urlMatch) {
            return {
                type: urlMatch[1].toLowerCase(),
                id: urlMatch[2],
                url: `https://open.spotify.com/${urlMatch[1].toLowerCase()}/${urlMatch[2]}`,
            };
        }

        const uriMatch = SPOTIFY_URI_REGEX.exec(cleaned);
        if (uriMatch) {
            return {
                type: uriMatch[1].toLowerCase(),
                id: uriMatch[2],
                url: `https://open.spotify.com/${uriMatch[1].toLowerCase()}/${uriMatch[2]}`,
            };
        }

        const lower = cleaned.toLowerCase();
        if (!lower.includes("spotify.com")) return null;

        const startIndex = lower.indexOf("spotify.com/");
        if (startIndex === -1) return null;

        const afterDomain = cleaned.slice(startIndex + "spotify.com/".length);
        const pathPart = afterDomain.split(/[?#]/)[0].trim();
        const segments = pathPart.split("/").filter(Boolean);

        if (segments.length < 2) return null;

        let type = "";
        let id = "";

        if (segments[0].toLowerCase().startsWith("intl-")) {
            type = segments[1]?.toLowerCase() || "";
            id = segments[2] || "";
        } else {
            type = segments[0].toLowerCase();
            id = segments[1] || "";
        }

        if (!["track", "playlist", "album"].includes(type)) return null;
        if (!id) return null;

        return {
            type,
            id,
            url: `https://open.spotify.com/${type}/${id}`,
        };
    }

    normalizeSpotifyTrack(item) {
        if (!item) return null;
        const title = String(item.name || "").trim();
        if (!title) return null;
        const artist = Array.isArray(item.artists)
            ? item.artists.map((artistItem) => artistItem?.name).filter(Boolean).join(" ")
            : "";
        const durationSeconds = Math.floor((Number(item.duration_ms) || 0) / 1000);
        const spotifyUrl = item.external_urls?.spotify || "";

        return {
            title,
            artist,
            durationSeconds,
            spotifyUrl,
        };
    }

    parseSpotifyOembedTitle(rawTitle, rawAuthor) {
        const titleText = String(rawTitle || "").trim();
        if (!titleText) return null;
        const separator = " - ";
        const index = titleText.lastIndexOf(separator);
        let title = titleText;
        let artist = "";
        if (index > 0) {
            title = titleText.slice(0, index).trim();
            artist = titleText.slice(index + separator.length).trim();
        }

        if (!artist) {
            const fallbackAuthor = String(rawAuthor || "").trim();
            if (fallbackAuthor && fallbackAuthor.toLowerCase() !== "spotify") {
                artist = fallbackAuthor;
            }
        }

        return {
            title: title || titleText,
            artist,
        };
    }

    async fetchSpotifyOembedTrack(url) {
        try {
            const response = await axios.get("https://open.spotify.com/oembed", {
                params: { url },
            });
            const data = response?.data;
            const parsed = this.parseSpotifyOembedTitle(data?.title, data?.author_name);
            if (!parsed || !parsed.title) return null;
            return {
                title: parsed.title,
                artist: parsed.artist || "",
                durationSeconds: 0,
                spotifyUrl: String(url || ""),
            };
        } catch {
            return null;
        }
    }

    async spotifyApiGet(url, params = {}) {
        const token = await this.getSpotifyAccessToken();
        try {
            const response = await axios.get(url, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            const status = error?.response?.status;
            if (status === 401) {
                this.spotify.accessToken = null;
                this.spotify.tokenExpiresAt = 0;
                const refreshedToken = await this.getSpotifyAccessToken();
                const retry = await axios.get(url, {
                    params,
                    headers: {
                        Authorization: `Bearer ${refreshedToken}`,
                    },
                });
                return retry.data;
            }

            if (status === 404) return null;
            throw new Error(`No se pudo consultar Spotify (estado ${status || "desconocido"}).`);
        }
    }

    async fetchSpotifyTrack(trackId) {
        const market = this.getSpotifyMarket();
        const data = await this.spotifyApiGet(`https://api.spotify.com/v1/tracks/${trackId}`, {
            market,
        });
        const normalized = this.normalizeSpotifyTrack(data);
        return normalized ? [normalized] : [];
    }

    async fetchSpotifyPlaylistTracks(playlistId) {
        const market = this.getSpotifyMarket();
        let url = `https://api.spotify.com/v1/playlists/${playlistId}/tracks`;
        const tracks = [];

        while (url && tracks.length < MAX_PLAYLIST_ITEMS) {
            const params = url.includes("?")
                ? {}
                : {
                    market,
                    fields: "items(track(name,artists(name),duration_ms,external_urls)),next",
                    limit: 100,
                };
            const data = await this.spotifyApiGet(url, params);
            if (!data) break;
            const items = Array.isArray(data.items) ? data.items : [];
            for (const item of items) {
                const normalized = this.normalizeSpotifyTrack(item?.track);
                if (normalized) tracks.push(normalized);
                if (tracks.length >= MAX_PLAYLIST_ITEMS) break;
            }
            url = data.next;
        }

        return tracks;
    }

    async fetchSpotifyAlbumTracks(albumId) {
        const market = this.getSpotifyMarket();
        let url = `https://api.spotify.com/v1/albums/${albumId}/tracks`;
        const tracks = [];

        while (url && tracks.length < MAX_PLAYLIST_ITEMS) {
            const params = url.includes("?")
                ? {}
                : {
                    market,
                    limit: 50,
                };
            const data = await this.spotifyApiGet(url, params);
            if (!data) break;
            const items = Array.isArray(data.items) ? data.items : [];
            for (const item of items) {
                const normalized = this.normalizeSpotifyTrack(item);
                if (normalized) tracks.push(normalized);
                if (tracks.length >= MAX_PLAYLIST_ITEMS) break;
            }
            url = data.next;
        }

        return tracks;
    }

    async fetchSpotifyTracks(input) {
        const parsed = typeof input === "string" ? this.parseSpotifyUrl(input) : input;
        if (!parsed) return [];

        if (parsed.type === "track") {
            return await this.fetchSpotifyTrack(parsed.id);
        }

        if (parsed.type === "playlist") {
            return await this.fetchSpotifyPlaylistTracks(parsed.id);
        }

        if (parsed.type === "album") {
            return await this.fetchSpotifyAlbumTracks(parsed.id);
        }

        return [];
    }

    async createTtsResource(text, lang = "es") {
        const ttsUrl = googleTTS.getAudioUrl(text, {
            lang,
            slow: false,
            host: "https://translate.google.com",
        });

        const response = await axios.get(ttsUrl, {
            responseType: "stream",
            headers: {
                "User-Agent": "Mozilla/5.0",
            },
        });

        return createAudioResource(response.data, {
            inputType: StreamType.Arbitrary,
            inlineVolume: true,
        });
    }

    async getStreamUrl(trackUrl) {
        const raw = await ytdlp(trackUrl, {
            getUrl: true,
            format: "bestaudio[ext=webm]/bestaudio/best",
            noWarnings: true,
            noCheckCertificates: true,
            ignoreErrors: true,
        });
        if (typeof raw === "string") {
            const firstLine = raw.split("\n").find(Boolean);
            return (firstLine || "").trim();
        }
        return String(raw || "").trim();
    }

    createStreamProcess(trackUrl) {
        return ytdlp.exec(trackUrl, {
            output: "-",
            format: "bestaudio[ext=webm]/bestaudio/best",
            noWarnings: true,
            noCheckCertificates: true,
            ignoreErrors: true,
            noPlaylist: true,
            quiet: true,
        });
    }

    cleanupCurrentProcess(queue) {
        const proc = queue?.currentProcess;
        if (!proc) return;
        queue.currentProcess = null;

        try {
            if (proc.exitCode === null && !proc.killed) {
                if (typeof proc.cancel === "function") {
                    proc.cancel();
                } else {
                    proc.kill("SIGTERM");
                }
            }
        } catch {
        }
    }

    clearInactivityTimer(queue) {
        if (!queue || !queue.inactivityTimer) return;
        clearTimeout(queue.inactivityTimer);
        queue.inactivityTimer = null;
    }

    scheduleInactivityDisconnect(queue) {
        if (!queue || !queue.connection) return;
        this.clearInactivityTimer(queue);

        queue.inactivityTimer = setTimeout(async () => {
            const latestQueue = this.getQueue(queue.guildId);
            if (!latestQueue) return;

            if (latestQueue.currentTrack || latestQueue.tracks.length > 0) return;

            this.leave(queue.guildId);
            try {
                const embed = await createEmbed(
                    "random",
                    "Reproductor",
                    "No hubo actividad por 3 minutos, asi que sali del canal de voz.",
                );
                const message = await latestQueue.metadata.channel.send({ embeds: [embed] });
                setTimeout(() => {
                    message.delete().catch((error) => {
                        console.error("[MusicPlayerInactivityNoticeDeleteError]", error);
                    });
                }, INACTIVITY_NOTICE_DELETE_MS);
            } catch (error) {
                console.error("[MusicPlayerInactivityNoticeError]", error);
            }
        }, INACTIVITY_LEAVE_MS);
    }

    isPlaying(queue) {
        if (!queue || !queue.currentTrack) return false;
        return queue.player.state.status === AudioPlayerStatus.Playing;
    }

    isPaused(queue) {
        if (!queue || !queue.currentTrack) return false;
        return queue.player.state.status === AudioPlayerStatus.Paused;
    }

    getProgress(queue) {
        if (!queue || !queue.currentTrack) return null;
        const duration = queue.currentTrack.durationSeconds;
        if (!duration || !Number.isFinite(duration)) {
            return {
                percent: "Infinity",
                bar: "LIVE ◉",
            };
        }

        const now = Date.now();
        const pausedMs = queue.totalPausedMs + (queue.pausedAt ? now - queue.pausedAt : 0);
        const elapsedSec = Math.min(duration, Math.max(0, Math.floor((now - queue.startedAt - pausedMs) / 1000)));
        const percent = Math.floor((elapsedSec / duration) * 100);
        const blocks = 18;
        const filled = Math.max(0, Math.min(blocks, Math.round((elapsedSec / duration) * blocks)));
        const bar = `${"= ".repeat(Math.max(0, filled - 1))}◉${" -".repeat(Math.max(0, blocks - filled))}`.trim();
        return {
            percent: String(percent),
            bar: `${bar} ${formatDuration(elapsedSec)} / ${formatDuration(duration)}`,
        };
    }

    async enqueue(guild, metadata, voiceChannel, query, requestedBy) {
        const queue = this.ensureQueue(guild, metadata);
        this.clearInactivityTimer(queue);
        await this.connect(queue, voiceChannel);

        const tracks = await this.resolveTracks(query, requestedBy);
        if (tracks.length === 0) {
            return { queue, addedTracks: [], started: false };
        }

        return this.enqueueResolvedTracks(queue, voiceChannel, tracks, true);
    }

    async enqueueResolvedTracks(queue, voiceChannel, tracks, alreadyConnected = false) {
        this.clearInactivityTimer(queue);
        if (!alreadyConnected) {
            await this.connect(queue, voiceChannel);
        }

        for (const track of tracks) {
            queue.tracks.push(track);
        }

        if (tracks.length === 1) {
            this.events.emit("audioTrackAdd", queue, tracks[0]);
        } else {
            this.events.emit("audioTracksAdd", queue, tracks);
        }

        let started = false;
        if (!queue.currentTrack && queue.player.state.status !== AudioPlayerStatus.Playing) {
            started = await this.playNext(queue);
        }

        return { queue, addedTracks: tracks, started };
    }

    async playNext(queue) {
        const nextTrack = queue.tracks.shift();
        if (!nextTrack) {
            this.cleanupCurrentProcess(queue);
            queue.currentTrack = null;
            queue.startedAt = 0;
            queue.pausedAt = 0;
            queue.totalPausedMs = 0;
            this.events.emit("queueEnd", queue);
            this.scheduleInactivityDisconnect(queue);
            return false;
        }

        try {
            this.cleanupCurrentProcess(queue);
            const streamProcess = this.createStreamProcess(nextTrack.url);
            queue.currentProcess = streamProcess;

            let stderrBuffer = "";
            streamProcess.stderr?.on("data", (chunk) => {
                if (stderrBuffer.length > 800) return;
                stderrBuffer += String(chunk || "");
            });

            streamProcess.once("close", (code) => {
                if (code === 0) return;
                if (queue.currentTrack !== nextTrack) return;
                const details = stderrBuffer.trim();
                this.events.emit(
                    "error",
                    queue,
                    new Error(
                        details
                            ? `Fallo el stream de audio (codigo ${code}): ${details}`
                            : `Fallo el stream de audio (codigo ${code}).`,
                    ),
                );
            });

            if (!streamProcess.stdout) {
                throw new Error("No se pudo iniciar el stream de audio.");
            }

            const resource = createAudioResource(streamProcess.stdout, {
                inputType: StreamType.Arbitrary,
                inlineVolume: true,
            });
            resource.volume.setVolume(queue.volume / 100);

            queue.currentTrack = nextTrack;
            queue.startedAt = Date.now();
            queue.pausedAt = 0;
            queue.totalPausedMs = 0;
            queue.skipVotes.clear();
            queue.skipRequested = false;
            queue.controlToken += 1;
            this.clearInactivityTimer(queue);
            queue.player.play(resource);
            this.events.emit("playerStart", queue, nextTrack);
            return true;
        } catch (error) {
            this.cleanupCurrentProcess(queue);
            this.events.emit("error", queue, error);
            return this.playNext(queue);
        }
    }

    async processTtsQueue(queue) {
        if (!queue || !queue.tts || queue.tts.processing) return;

        queue.tts.processing = true;
        queue.tts.wasMusicPlaying = this.isPlaying(queue);
        if (queue.tts.wasMusicPlaying) {
            this.pause(queue);
        }

        while (queue.tts.items.length > 0) {
            const item = queue.tts.items.shift();
            if (!item) continue;

            const ttsPlayer = createAudioPlayer();
            queue.tts.currentPlayer = ttsPlayer;
            queue.connection.subscribe(ttsPlayer);

            try {
                const resource = await this.createTtsResource(item.spokenText, item.lang);
                if (resource.volume) {
                    resource.volume.setVolume(queue.volume / 100);
                }

                await new Promise((resolve, reject) => {
                    const timeout = setTimeout(() => {
                        reject(new Error("El audio TTS tardo demasiado en finalizar."));
                    }, 45_000);

                    const onIdle = () => {
                        clearTimeout(timeout);
                        resolve();
                    };

                    const onError = (error) => {
                        clearTimeout(timeout);
                        reject(error);
                    };

                    ttsPlayer.once(AudioPlayerStatus.Idle, onIdle);
                    ttsPlayer.once("error", onError);
                    ttsPlayer.play(resource);
                });

                item.resolve({
                    queue,
                    spokenText: item.spokenText,
                    resumed: queue.tts.wasMusicPlaying,
                    lang: item.lang,
                });
            } catch (error) {
                item.reject(error);
            } finally {
                try {
                    ttsPlayer.stop(true);
                } catch {
                }
                queue.tts.currentPlayer = null;
                queue.connection.subscribe(queue.player);
            }
        }

        if (queue.tts.wasMusicPlaying && this.isPaused(queue)) {
            this.resume(queue);
        }

        queue.tts.processing = false;
        queue.tts.wasMusicPlaying = false;

        if (!queue.currentTrack && queue.tracks.length === 0) {
            this.scheduleInactivityDisconnect(queue);
        }
    }

    async speak(guild, metadata, voiceChannel, text, options = {}) {
        const queue = this.ensureQueue(guild, metadata);
        this.clearInactivityTimer(queue);
        await this.connect(queue, voiceChannel);

        const includeSpeaker = options.includeSpeaker !== false;
        const speakerName = (options.speakerName || "Alguien").trim();
        const lang = (options.lang || "es").trim();
        const spokenText = includeSpeaker ? `${speakerName} dice ${text}`.trim() : String(text || "").trim();

        return await new Promise((resolve, reject) => {
            queue.tts.items.push({ spokenText, lang, resolve, reject });
            this.processTtsQueue(queue).catch((error) => {
                this.events.emit("error", queue, error);
            });
        });
    }

    skipTts(guildId) {
        const queue = this.queues.get(guildId);
        if (!queue || !queue.tts || !queue.tts.currentPlayer) return false;
        queue.tts.currentPlayer.stop(true);
        return true;
    }

    stopTts(guildId) {
        const queue = this.queues.get(guildId);
        if (!queue || !queue.tts) return false;

        const pending = queue.tts.items.splice(0, queue.tts.items.length);
        for (const item of pending) {
            item.reject(new Error("TTS cancelado por un moderador/usuario."));
        }

        if (queue.tts.currentPlayer) {
            queue.tts.currentPlayer.stop(true);
            return true;
        }

        return pending.length > 0;
    }

    pause(queue) {
        if (!queue || !queue.currentTrack) return false;
        const paused = queue.player.pause();
        if (paused && !queue.pausedAt) {
            queue.pausedAt = Date.now();
        }
        return paused;
    }

    resume(queue) {
        if (!queue || !queue.currentTrack) return false;
        const resumed = queue.player.unpause();
        if (resumed && queue.pausedAt) {
            queue.totalPausedMs += Date.now() - queue.pausedAt;
            queue.pausedAt = 0;
        }
        return resumed;
    }

    skip(queue) {
        if (!queue || !queue.currentTrack) return false;
        if (queue.skipRequested) return false;
        queue.skipRequested = true;
        this.cleanupCurrentProcess(queue);
        const stopped = queue.player.stop();
        if (!stopped) queue.skipRequested = false;
        return stopped;
    }

    setLoopMode(queue, mode) {
        if (!queue || !["off", "track", "queue"].includes(mode)) return false;
        queue.loopMode = mode;
        return true;
    }

    voteSkip(queue, userId, eligibleVoters) {
        if (!queue || !queue.currentTrack || !userId || !Number.isInteger(eligibleVoters) || eligibleVoters < 1) {
            return { accepted: false, votes: 0, required: 0, skipped: false };
        }

        const required = Math.ceil(eligibleVoters / 2);
        if (queue.skipRequested) {
            return {
                accepted: false,
                votes: queue.skipVotes.size,
                required,
                skipped: false,
            };
        }
        if (queue.skipVotes.has(userId)) {
            return {
                accepted: false,
                votes: queue.skipVotes.size,
                required,
                skipped: false,
            };
        }

        queue.skipVotes.add(userId);
        const votes = queue.skipVotes.size;
        if (votes >= required) {
            const skipped = this.skip(queue);
            if (skipped) queue.skipVotes.clear();
            return { accepted: true, votes, required, skipped };
        }

        return { accepted: true, votes, required, skipped: false };
    }

    shuffleQueue(queue) {
        if (!queue || queue.tracks.length < 2) return false;

        for (let index = queue.tracks.length - 1; index > 0; index -= 1) {
            const randomIndex = Math.floor(Math.random() * (index + 1));
            [queue.tracks[index], queue.tracks[randomIndex]] = [
                queue.tracks[randomIndex],
                queue.tracks[index],
            ];
        }

        return true;
    }

    removeTrack(queue, position) {
        if (
            !queue ||
            !Number.isInteger(position) ||
            position < 1 ||
            position > queue.tracks.length
        ) {
            return null;
        }

        return queue.tracks.splice(position - 1, 1)[0] || null;
    }

    moveTrack(queue, fromPosition, toPosition) {
        if (
            !queue ||
            !Number.isInteger(fromPosition) ||
            !Number.isInteger(toPosition) ||
            fromPosition < 1 ||
            fromPosition > queue.tracks.length ||
            toPosition < 1 ||
            toPosition > queue.tracks.length
        ) {
            return null;
        }

        const [track] = queue.tracks.splice(fromPosition - 1, 1);
        queue.tracks.splice(toPosition - 1, 0, track);
        return track;
    }

    setVolume(queue, volume) {
        if (!queue || !Number.isFinite(volume)) return false;
        queue.volume = Math.max(0, Math.min(100, volume));
        const resource = queue.player.state.resource;
        if (resource && resource.volume) {
            resource.volume.setVolume(queue.volume / 100);
        }
        return true;
    }

    clearQueue(queue) {
        if (!queue) return false;
        this.clearInactivityTimer(queue);
        this.events.emit("queueEnd", queue);
        queue.tracks = [];
        queue.currentTrack = null;
        queue.nowPlayingMessageId = null;
        queue.nowPlayingChannelId = null;
        queue.startedAt = 0;
        queue.pausedAt = 0;
        queue.totalPausedMs = 0;
        this.cleanupCurrentProcess(queue);
        queue.player.stop(true);
        if (queue.connection) {
            queue.connection.destroy();
            queue.connection = null;
        }
        this.queues.delete(queue.guildId);
        return true;
    }

    leave(guildId) {
        const queue = this.queues.get(guildId);
        if (!queue) return false;
        return this.clearQueue(queue);
    }

    shouldLeaveBecauseAlone(queue) {
        if (!queue || !queue.metadata || !queue.metadata.vc) return false;
        const channel = queue.metadata.vc;
        if (!channel || !channel.members) return false;
        const nonBotMembers = channel.members.filter((member) => !member.user.bot).size;
        return nonBotMembers === 0;
    }

    destroyQueue(guildId) {
        const queue = this.queues.get(guildId);
        if (!queue) return;
        this.clearInactivityTimer(queue);
        this.events.emit("queueEnd", queue);
        queue.tracks = [];
        queue.currentTrack = null;
        queue.nowPlayingMessageId = null;
        queue.nowPlayingChannelId = null;
        const pending = queue.tts?.items || [];
        for (const item of pending) {
            item.reject(new Error("La cola se destruyo antes de terminar el TTS."));
        }
        if (queue.tts?.currentPlayer) {
            try {
                queue.tts.currentPlayer.stop(true);
            } catch {
            }
            queue.tts.currentPlayer = null;
        }
        if (queue.tts) {
            queue.tts.items = [];
            queue.tts.processing = false;
            queue.tts.wasMusicPlaying = false;
        }
        this.cleanupCurrentProcess(queue);
        queue.player.stop(true);
        if (queue.connection) queue.connection.destroy();
        this.queues.delete(guildId);
    }
}

module.exports = { MusicManager };
