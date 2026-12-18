const {
    ChannelType,
    PermissionFlagsBits,
} = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const adminSettings = require("../database/adminSettings.js");
const { checkManageableRole } = require("../lib/roleUtils.js");

const sendReply = async (message, type, title, description) =>
    message.reply({
        embeds: [await createEmbed(type, title, description)],
    });

const getChannelMention = (channelId) => channelId ? `<#${channelId}>` : "sin configurar";

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
            return sendReply(
                message,
                "Advertencia",
                "Permiso insuficiente",
                "Solo quienes pueden administrar el servidor pueden usar este comando.",
            );
        }

        const action = String(args[0] || "").toLowerCase();
        if (action === "show" && args.length === 1) {
            return sendReply(
                message,
                "Info",
                "Configuracion administrativa",
                [
                    `Logs: ${getChannelMention(adminSettings.get(message.guild.id, "modlog_channel_id"))}`,
                    `Bienvenida: ${getChannelMention(adminSettings.get(message.guild.id, "welcome_channel_id"))}`,
                    `Autorol: ${adminSettings.get(message.guild.id, "autorole_id") ? `<@&${adminSettings.get(message.guild.id, "autorole_id")}>` : "desactivado"}`,
                    `Mensaje: ${adminSettings.get(message.guild.id, "welcome_message") || "mensaje predeterminado"}`,
                ].join("\n"),
            );
        }

        if (action === "logs" || action === "welcome") {
            const setting =
                action === "logs" ? "modlog_channel_id" : "welcome_channel_id";
            const channel = message.mentions.channels.first();
            if (
                args.length !== 2 ||
                !channel ||
                channel.guildId !== message.guild.id ||
                ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)
            ) {
                return sendReply(
                    message,
                    "Advertencia",
                    "Canal no valido",
                    `Uso: adminconfig ${action} #canal.`,
                );
            }

            if (action === "logs") {
                const everyoneCanView = channel
                    .permissionsFor(message.guild.roles.everyone)
                    ?.has(PermissionFlagsBits.ViewChannel);
                if (everyoneCanView !== false) {
                    return sendReply(
                        message,
                        "Advertencia",
                        "Canal no privado",
                        "Quita a @everyone el permiso Ver canal antes de configurar los logs.",
                    );
                }
            }

            adminSettings.set(message.guild.id, setting, channel.id);
            return sendReply(
                message,
                "Info",
                "Configuracion guardada",
                action === "logs"
                    ? `Los registros de moderacion se enviaran a ${channel}.`
                    : `Los mensajes de bienvenida se enviaran a ${channel}.`,
            );
        }

        if (action === "autorole") {
            if (args.length === 2 && ["off", "clear", "quitar"].includes(args[1].toLowerCase())) {
                adminSettings.clear(message.guild.id, "autorole_id");
                return sendReply(message, "Info", "Autorol desactivado", "No se asignara un rol automaticamente al entrar.");
            }

            const role = message.mentions.roles.first();
            if (args.length !== 2 || !role) {
                return sendReply(message, "Advertencia", "Uso", "Usa adminconfig autorole @rol o adminconfig autorole off.");
            }
            const roleError = checkManageableRole(message.guild, message.member, role);
            if (roleError) {
                return sendReply(message, "Advertencia", "Rol no valido", roleError);
            }

            adminSettings.set(message.guild.id, "autorole_id", role.id);
            return sendReply(message, "Info", "Autorol configurado", `Los nuevos miembros recibiran ${role}.`);
        }

        if (action === "welcomemessage") {
            const template = args.slice(1).join(" ").trim();
            if (!template || template.length > 500) {
                return sendReply(
                    message,
                    "Advertencia",
                    "Mensaje no valido",
                    "Uso: adminconfig welcomemessage <texto de hasta 500 caracteres>. Variables: {user}, {server}, {memberCount}. Usa off para restablecerlo.",
                );
            }
            if (template.toLowerCase() === "off") {
                adminSettings.clear(message.guild.id, "welcome_message");
                return sendReply(message, "Info", "Mensaje restablecido", "Se usara el mensaje de bienvenida predeterminado.");
            }

            adminSettings.set(message.guild.id, "welcome_message", template);
            return sendReply(message, "Info", "Mensaje guardado", "El mensaje de bienvenida se actualizo.");
        }

        return sendReply(
            message,
            "Advertencia",
            "Uso",
            "Usa adminconfig show|logs #canal|welcome #canal|autorole @rol|autorole off|welcomemessage <texto|off>.",
        );
    } catch (error) {
        console.error("[AdminConfigError]", error);
        return sendReply(
            message,
            "Error",
            "Error",
            `No se pudo actualizar la configuracion: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "adminconfig",
    alias: ["configadmin"],
    type: "admin",
    description: "Configura logs, bienvenida y autorol.",
    fulldesc: "Requiere Administrar servidor. Usa adminconfig show para ver la configuracion.",
};
