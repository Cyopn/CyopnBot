const { createEmbed } = require("../lib/functions.js");

const PAGE_SIZE = 10;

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

        if (args.length > 1) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Indica el numero de pagina. Ejemplo: queue 2",
                    ),
                ],
            });
        }

        const page = args.length === 0 ? 1 : Number(args[0]);
        const totalPages = Math.max(1, Math.ceil(queue.tracks.length / PAGE_SIZE));
        if (!Number.isInteger(page) || page < 1 || page > totalPages) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Pagina no valida",
                        `Indica una pagina entre 1 y ${totalPages}.`,
                    ),
                ],
            });
        }

        const pageStart = (page - 1) * PAGE_SIZE;
        const tracks = queue.tracks.slice(pageStart, pageStart + PAGE_SIZE);
        const description = tracks.length
            ? tracks
                  .map((track, index) => `${pageStart + index + 1}. [${track.title}](${track.url})`)
                  .join("\n")
            : "No hay canciones esperando en la cola.";
        const embed = await createEmbed(
            "Info",
            `Lista de reproduccion (${queue.tracks.length} en espera)`,
            description,
        );

        embed.addFields({
            name: "Reproduciendo ahora",
            value: queue.currentTrack ? queue.currentTrack.title : "Nada ahora",
        });
        embed.setFooter({ text: `Pagina ${page}/${totalPages} | CyopnBot` });
        return message.reply({ embeds: [embed] });
    } catch (error) {
        console.error("[MusicCommandError: queue]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo mostrar la cola: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "queue",
    alias: ["q", "cola"],
    type: "music",
    description: "Muestra la cola de reproduccion actual.",
    fulldesc: "Usa queue <pagina> para ver otras canciones. Muestra 10 canciones por pagina.",
};
