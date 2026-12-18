const { createEmbed } = require("../lib/functions.js");
const playlists = require("../database/musicPlaylists.js");

module.exports.run = async (client, message, args, player) => {
    try {
        const action = String(args[0] || "").toLowerCase();
        const name = args.slice(1).join(" ").trim();

        if (!["list", "save", "load", "delete"].includes(action)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Usa playlist list, playlist save <nombre>, playlist load <nombre> o playlist delete <nombre>.",
                    ),
                ],
            });
        }

        if (action === "list") {
            if (args.length !== 1) {
                return message.reply({
                    embeds: [await createEmbed("Advertencia", "Uso", "Usa playlist list.")],
                });
            }
            const savedPlaylists = await playlists.list(message.guild.id);
            const description = savedPlaylists.length
                ? savedPlaylists.map((playlist) => `**${playlist.name}** — ${playlist.trackCount} canciones`).join("\n")
                : "Este servidor aun no tiene playlists guardadas.";
            return message.reply({
                embeds: [await createEmbed("Info", "Playlists guardadas", description)],
            });
        }

        if (!name) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Falta el nombre",
                        `Indica el nombre de la playlist que quieres ${action === "delete" ? "eliminar" : action === "save" ? "guardar" : "cargar"}.`,
                    ),
                ],
            });
        }

        if (action === "delete") {
            const removed = await playlists.delete(message.guild.id, name);
            if (!removed) {
                return message.reply({
                    embeds: [await createEmbed("Advertencia", "No encontrada", `No existe la playlist **${name}**.`)],
                });
            }
            return message.reply({
                embeds: [await createEmbed("Info", "Playlist eliminada", `Se elimino **${removed.name}**.`)],
            });
        }

        const voiceChannel = message.member.voice.channel
            ? message.member.voice.channel
            : null;
        if (!voiceChannel) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "Debes estar en un canal de voz.")],
            });
        }

        const queue = player.getQueue(message.guild.id);
        if (queue && queue.metadata.vc.id !== voiceChannel.id) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "Debes estar en el mismo canal de voz que el bot.")],
            });
        }

        if (action === "save") {
            if (!queue || (!queue.currentTrack && queue.tracks.length === 0)) {
                return message.reply({
                    embeds: [await createEmbed("Advertencia", "Cola vacia", "Agrega musica antes de guardar una playlist.")],
                });
            }

            const tracks = [
                ...(queue.currentTrack ? [queue.currentTrack] : []),
                ...queue.tracks,
            ];
            const saved = await playlists.save(message.guild.id, name, tracks);
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Info",
                        "Playlist guardada",
                        `Se guardo **${saved.name}** con ${saved.trackCount} canciones.`,
                    ),
                ],
            });
        }

        const playlist = await playlists.get(message.guild.id, name);
        if (!playlist) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "No encontrada", `No existe la playlist **${name}**.`)],
            });
        }

        const playbackQueue = player.ensureQueue(message.guild, {
            channel: message.channel,
            vc: voiceChannel,
        });
        const tracks = playlist.tracks.map((track) => ({
            ...track,
            requestedBy: message.author.id,
        }));
        await player.enqueueResolvedTracks(playbackQueue, voiceChannel, tracks);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Playlist cargada",
                    `Se agregaron **${tracks.length}** canciones de **${playlist.name}** a la cola.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[MusicCommandError: playlist]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo completar la operacion de playlist: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "playlist",
    alias: ["pl"],
    type: "music",
    description: "Guarda y administra playlists por servidor.",
    fulldesc: "Uso: playlist list | save <nombre> | load <nombre> | delete <nombre>",
};
