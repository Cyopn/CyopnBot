const { createEmbed } = require("../lib/functions.js");

const loopLabels = {
    off: "desactivada",
    track: "repetir cancion",
    queue: "repetir cola",
};

module.exports.run = async (client, message, args, player) => {
    try {
        const voiceChannel = message.member.voice.channel
            ? message.member.voice.channel
            : null;
        const queue = player.getQueue(message.guild.id);

        if (!voiceChannel) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "Debes estar en un canal de voz.")],
            });
        }
        if (!queue || (!queue.currentTrack && queue.tracks.length === 0)) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "No hay musica activa en este momento.")],
            });
        }
        if (queue.metadata.vc.id !== voiceChannel.id) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "Debes estar en el mismo canal de voz que el bot.")],
            });
        }

        const mode = String(args[0] || "").toLowerCase();
        if (!mode) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Info",
                        "Modo de repeticion",
                        `La repeticion esta ${loopLabels[queue.loopMode] || loopLabels.off}. Usa loop off, loop track o loop queue.`,
                    ),
                ],
            });
        }
        if (!Object.prototype.hasOwnProperty.call(loopLabels, mode) || args.length !== 1) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Usa loop off, loop track o loop queue.",
                    ),
                ],
            });
        }

        player.setLoopMode(queue, mode);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Modo de repeticion actualizado",
                    `La repeticion ahora esta ${loopLabels[mode]}.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[MusicCommandError: loop]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo cambiar el modo de repeticion: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "loop",
    alias: ["repetir"],
    type: "music",
    description: "Repite la cancion actual o la cola.",
    fulldesc: "Uso: loop off | track | queue",
};
