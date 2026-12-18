const { EmbedBuilder, ChannelType } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const communitySettings = require("../database/communitySettings.js");

const MAX_SUGGESTION_LENGTH = 1800;

module.exports.run = async (client, message, args) => {
    try {
        const suggestion = args.join(" ").trim();
        if (!suggestion || suggestion.length > MAX_SUGGESTION_LENGTH) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Sugerencia no valida",
                        `Escribe una sugerencia de hasta ${MAX_SUGGESTION_LENGTH} caracteres.`,
                    ),
                ],
            });
        }

        const channelId = communitySettings.getChannel(message.guild.id, "suggestions");
        if (!channelId) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Canal sin configurar",
                        "Un administrador debe configurar el destino con communityconfig suggestions #canal.",
                    ),
                ],
            });
        }

        const channel = await client.channels.fetch(channelId);
        if (
            !channel ||
            channel.guildId !== message.guild.id ||
            ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)
        ) {
            throw new Error("El canal de sugerencias configurado ya no esta disponible.");
        }

        const embed = new EmbedBuilder()
            .setTitle("Nueva sugerencia")
            .setDescription(suggestion)
            .addFields({
                name: "Enviada por",
                value: `${message.author.tag} (${message.author.id})`,
            })
            .setColor("Blue")
            .setTimestamp();
        const sentMessage = await channel.send({
            embeds: [embed],
            allowedMentions: { parse: [] },
        });

        let votingEnabled = true;
        try {
            await sentMessage.react("👍");
            await sentMessage.react("👎");
        } catch (error) {
            votingEnabled = false;
            console.error("[SuggestionReactionError]", error);
        }

        const confirmation = votingEnabled
            ? `Tu sugerencia se envio al canal ${channel}.`
            : `Tu sugerencia se envio al canal ${channel}, pero no se pudieron agregar las reacciones de votacion.`;
        return message.reply({
            embeds: [await createEmbed("Info", "Sugerencia enviada", confirmation)],
        });
    } catch (error) {
        console.error("[SuggestionError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo enviar la sugerencia: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "suggest",
    alias: ["sugerir", "sugerencia"],
    type: "community",
    description: "Envia una sugerencia al canal comunitario configurado.",
    fulldesc: "Uso: suggest <idea>. Requiere que un administrador configure el canal de sugerencias.",
};
