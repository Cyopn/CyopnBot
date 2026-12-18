const { createEmbed } = require("../lib/functions.js");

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
        if (!queue || !queue.currentTrack) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "No hay ninguna cancion reproduciendose.")],
            });
        }
        if (queue.metadata.vc.id !== voiceChannel.id) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Advertencia", "Debes estar en el mismo canal de voz que el bot.")],
            });
        }

        const eligibleVoters = voiceChannel.members.filter((member) => !member.user.bot).size;
        const result = player.voteSkip(queue, message.author.id, eligibleVoters);
        if (!result.accepted) {
            const description = queue.skipRequested
                ? "Ya se aprobo el salto y la cancion esta cambiando."
                : "Tu voto ya se habia contado.";
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Voto no contado", description)],
            });
        }

        if (result.skipped) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Info",
                        "Salto aprobado",
                        `Se alcanzo el minimo de votos (${result.votes}/${result.required}) y la cancion se omitira.`,
                    ),
                ],
            });
        }

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Voto registrado",
                    `Votos para saltar: **${result.votes}/${result.required}**.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[MusicCommandError: voteskip]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo registrar el voto: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "voteskip",
    alias: ["vsk"],
    type: "music",
    description: "Vota para saltar la cancion actual.",
    fulldesc: "La cancion se omite cuando vota al menos la mitad de las personas no bot en el canal de voz.",
};
