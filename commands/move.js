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

        if (args.length !== 2) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Indica la posicion actual y la nueva posicion. Ejemplo: move 4 1",
                    ),
                ],
            });
        }

        const fromPosition = Number(args[0]);
        const toPosition = Number(args[1]);
        const movedTrack = player.moveTrack(queue, fromPosition, toPosition);
        if (!movedTrack) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Posicion no valida",
                        `Ambas posiciones deben estar entre 1 y ${queue.tracks.length}. Usa los numeros que aparecen en la cola.`,
                    ),
                ],
            });
        }

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Cancion movida",
                    `**${movedTrack.title}** ahora esta en la posicion ${toPosition}.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[MusicCommandError: move]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo mover la cancion: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "move",
    alias: ["mover"],
    type: "music",
    description: "Cambia una cancion de posicion en la cola.",
    fulldesc: "Uso: move <posicion actual> <nueva posicion>. Ejemplo: move 4 1",
};
