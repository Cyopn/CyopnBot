const { EmbedBuilder, PermissionFlagsBits } = require("discord.js");
const moderation = require("../database/moderation.js");
const { replyWithEmbed } = require("../lib/moderationUtils.js");

const actionLabels = {
    warn: "Advertencia",
    timeout: "Timeout",
    untimeout: "Retiro de timeout",
    purge: "Limpieza de mensajes",
    clearwarnings: "Limpieza de advertencias",
};

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesitas el permiso Moderar miembros.");
        }

        if (args.length > 1 || (args.length === 1 && !/^\d+$/.test(args[0]))) {
            return replyWithEmbed(message, "Advertencia", "Uso", "Usa modlog [cantidad], entre 1 y 10.");
        }

        const limit = args.length ? Number(args[0]) : 10;
        if (limit < 1 || limit > 10) {
            return replyWithEmbed(message, "Advertencia", "Cantidad no valida", "Consulta entre 1 y 10 acciones.");
        }

        const actions = moderation.listActions(message.guild.id, limit);
        if (!actions.length) {
            return replyWithEmbed(message, "Info", "Registro de moderacion", "Todavia no hay acciones registradas.");
        }

        const embed = new EmbedBuilder()
            .setTitle("Registro de moderacion")
            .setDescription(
                actions
                    .map((action) => {
                        const target = action.targetId ? ` · Miembro: <@${action.targetId}>` : "";
                        const amount = action.amount === null ? "" : ` · Cantidad: ${action.amount}`;
                        return [
                            `**#${action.id} ${actionLabels[action.action] || action.action}** · <t:${Math.floor(action.createdAt / 1000)}:R>`,
                            `Moderador: <@${action.actorId}>${target}${amount}`,
                            action.reason.slice(0, 180),
                        ].join("\n");
                    })
                    .join("\n\n"),
            )
            .setColor("Orange")
            .setTimestamp();
        return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    } catch (error) {
        console.error("[ModerationLogCommandError]", error);
        return replyWithEmbed(
            message,
            "Error",
            "Error",
            `No se pudo consultar el registro: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "modlog",
    alias: ["modlogs"],
    type: "moderation",
    description: "Consulta las acciones de moderacion recientes.",
    fulldesc: "Requiere Moderar miembros. Uso: modlog [cantidad], hasta 10 acciones.",
};
