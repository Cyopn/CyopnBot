const { createEmbed } = require("../lib/functions.js");

module.exports.run = async (client, message, args, player) => {
    try {
        const voiceChannel = message.member.voice.channel
            ? message.member.voice.channel
            : null;
        const queue = player.getQueue(message.guild.id);

        if (voiceChannel == null) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Advertencia",
                        "Debes estar en un canal de voz.",
                    ),
                ],
            });
        }

        if (queue == undefined || (!queue.currentTrack && queue.tracks.length === 0)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Advertencia",
                        "No hay musica activa en este momento.",
                    ),
                ],
            });
        }

        if (queue.metadata.vc.id !== voiceChannel.id) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Advertencia",
                        "Debes estar en el mismo canal de voz que el bot.",
                    ),
                ],
            });
        }

        if (!player.shuffleQueue(queue)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Cola",
                        "Agrega al menos dos canciones para mezclar la cola.",
                    ),
                ],
            });
        }

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Cola mezclada",
                    "Se mezclaron las canciones que estaban esperando. La cancion actual no cambio.",
                ),
            ],
        });
    } catch (error) {
        console.error("[MusicCommandError: shuffle]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo mezclar la cola: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "shuffle",
    alias: ["mezclar"],
    type: "music",
    description: "Mezcla las canciones que esperan en la cola.",
    fulldesc: "Mezcla aleatoriamente las canciones pendientes sin cambiar la cancion que esta sonando.",
};
