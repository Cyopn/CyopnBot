const { ChannelType, PermissionFlagsBits } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const communitySettings = require("../database/communitySettings.js");

const settingNames = {
    suggestions: "sugerencias",
    reports: "reportes privados",
};

const sendReply = async (message, type, title, description) =>
    message.reply({
        embeds: [await createEmbed(type, title, description)],
    });

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
            return sendReply(
                message,
                "Advertencia",
                "Permiso insuficiente",
                "Solo quienes pueden administrar el servidor pueden configurar estos canales.",
            );
        }

        const action = String(args[0] || "").toLowerCase();
        if (action === "show" && args.length === 1) {
            const channels = communitySettings.getChannels(message.guild.id);
            return sendReply(
                message,
                "Info",
                "Canales de comunidad",
                [
                    `Sugerencias: ${channels.suggestions ? `<#${channels.suggestions}>` : "sin configurar"}`,
                    `Reportes: ${channels.reports ? `<#${channels.reports}>` : "sin configurar"}`,
                    "Asegurate de limitar el acceso al canal de reportes al equipo moderador.",
                ].join("\n"),
            );
        }

        if (action === "clear" && args.length === 2) {
            const purpose = String(args[1]).toLowerCase();
            if (!Object.prototype.hasOwnProperty.call(settingNames, purpose)) {
                return sendReply(message, "Advertencia", "Uso", "Usa communityconfig clear suggestions|reports.");
            }
            const removed = communitySettings.clearChannel(message.guild.id, purpose);
            return sendReply(
                message,
                "Info",
                "Configuracion actualizada",
                removed
                    ? `Se quito el canal de ${settingNames[purpose]}.`
                    : `No habia un canal de ${settingNames[purpose]} configurado.`,
            );
        }

        const purpose = action === "suggestion" ? "suggestions" : action === "report" ? "reports" : action;
        if (
            !Object.prototype.hasOwnProperty.call(settingNames, purpose) ||
            args.length !== 2
        ) {
            return sendReply(
                message,
                "Advertencia",
                "Uso",
                "Usa communityconfig show, communityconfig suggestions #canal, communityconfig reports #canal o communityconfig clear suggestions|reports.",
            );
        }

        const channel = message.mentions.channels.first();
        if (!channel || channel.guildId !== message.guild.id) {
            return sendReply(message, "Advertencia", "Canal no valido", "Menciona un canal de texto de este servidor.");
        }
        const validChannelType =
            channel.type === ChannelType.GuildText ||
            (purpose === "suggestions" && channel.type === ChannelType.GuildAnnouncement);
        if (!validChannelType) {
            return sendReply(
                message,
                "Advertencia",
                "Tipo no compatible",
                purpose === "reports"
                    ? "El canal de reportes debe ser un canal de texto."
                    : "El canal de sugerencias debe ser un canal de texto o anuncios.",
            );
        }

        if (
            purpose === "reports" &&
            channel
                .permissionsFor(message.guild.roles.everyone)
                ?.has(PermissionFlagsBits.ViewChannel) !== false
        ) {
            return sendReply(
                message,
                "Advertencia",
                "Canal no privado",
                "Quita a @everyone el permiso Ver canal antes de configurar el canal de reportes.",
            );
        }

        const otherPurpose = purpose === "suggestions" ? "reports" : "suggestions";
        if (communitySettings.getChannel(message.guild.id, otherPurpose) === channel.id) {
            return sendReply(
                message,
                "Advertencia",
                "Canal ya asignado",
                "Usa canales distintos para sugerencias y reportes para evitar exponer reportes privados.",
            );
        }

        communitySettings.setChannel(message.guild.id, purpose, channel.id);
        const privacyNotice =
            purpose === "reports"
                ? " Verifica que solo el equipo moderador tenga acceso a ese canal."
                : "";
        return sendReply(
            message,
            "Info",
            "Canal configurado",
            `El canal de ${settingNames[purpose]} ahora es ${channel}.${privacyNotice}`,
        );
    } catch (error) {
        console.error("[CommunityConfigError]", error);
        return sendReply(
            message,
            "Error",
            "Error",
            `No se pudo actualizar la configuracion: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "communityconfig",
    alias: ["comunidadconfig"],
    type: "admin",
    description: "Configura canales de sugerencias y reportes.",
    fulldesc: "Requiere Administrar servidor. Usa communityconfig show|suggestions #canal|reports #canal|clear suggestions|reports.",
};
