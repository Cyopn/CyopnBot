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

        if (args.length !== 1) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Indica la posicion de la cancion que quieres quitar. Ejemplo: remove 2",
                    ),
                ],
            });
        }

        const position = Number(args[0]);
        const removedTrack = player.removeTrack(queue, position);
        if (!removedTrack) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Posicion no valida",
                        `Indica una posicion entre 1 y ${queue.tracks.length}. Usa el numero que aparece en la cola.`,
                    ),
                ],
            });
        }

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Cancion eliminada",
                    `Se quito **${removedTrack.title}** de la cola.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[MusicCommandError: remove]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo quitar la cancion: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "remove",
    alias: ["quitar"],
    type: "music",
    description: "Quita una cancion de la cola usando su posicion.",
    fulldesc: "Uso: remove <posicion>. La cancion que esta sonando no se puede quitar de la cola.",
};
