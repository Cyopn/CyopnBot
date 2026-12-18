const { EmbedBuilder, ChannelType, PermissionFlagsBits } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const communitySettings = require("../database/communitySettings.js");

const MAX_REPORT_LENGTH = 1800;

module.exports.run = async (client, message, args) => {
    try {
        const report = args.join(" ").trim();
        if (!report || report.length > MAX_REPORT_LENGTH) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Reporte no valido",
                        `Describe el reporte en hasta ${MAX_REPORT_LENGTH} caracteres.`,
                    ),
                ],
            });
        }

        const channelId = communitySettings.getChannel(message.guild.id, "reports");
        if (!channelId) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Canal sin configurar",
                        "Un administrador debe configurar el destino privado con communityconfig reports #canal.",
                    ),
                ],
            });
        }

        const channel = await client.channels.fetch(channelId);
        if (
            !channel ||
            channel.guildId !== message.guild.id ||
            channel.type !== ChannelType.GuildText
        ) {
            throw new Error("El canal de reportes configurado ya no esta disponible.");
        }
        if (
            channel
                .permissionsFor(message.guild.roles.everyone)
                ?.has(PermissionFlagsBits.ViewChannel) !== false
        ) {
            throw new Error("El canal de reportes ya no es privado para @everyone.");
        }

        const sourceUrl = `https://discord.com/channels/${message.guild.id}/${message.channel.id}/${message.id}`;
        const embed = new EmbedBuilder()
            .setTitle("Nuevo reporte")
            .setDescription(report)
            .addFields(
                {
                    name: "Reportado por",
                    value: `${message.author} (${message.author.tag}, ID: ${message.author.id})`,
                    inline: true,
                },
                {
                    name: "Canal de origen",
                    value: `<#${message.channel.id}>`,
                    inline: true,
                },
                {
                    name: "Mensaje",
                    value: `[Abrir contexto](${sourceUrl})`,
                },
            )
            .setColor("Orange")
            .setTimestamp();
        await channel.send({
            embeds: [embed],
            allowedMentions: { parse: [] },
        });

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Reporte enviado",
                    "Gracias. El equipo de moderacion recibio tu reporte.",
                ),
            ],
        });
    } catch (error) {
        console.error("[CommunityReportError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo enviar el reporte: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "report",
    alias: ["reportar", "reporte"],
    type: "community",
    description: "Envia un reporte al canal privado del equipo.",
    fulldesc: "Uso: report <descripcion>. El reporte incluye tu identidad y el mensaje de origen.",
};
