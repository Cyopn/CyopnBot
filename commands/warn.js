const PermissionFlagsBits = require("discord.js").PermissionFlagsBits;
const moderation = require("../database/moderation.js");
const {
    replyWithEmbed,
    getTargetMember,
    checkTargetHierarchy,
    sendModerationLog,
    getLogStatus,
} = require("../lib/moderationUtils.js");

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesitas el permiso Moderar miembros.");
        }

        const target = getTargetMember(message);
        const hierarchyError = checkTargetHierarchy(message, target);
        if (hierarchyError) {
            return replyWithEmbed(message, "Advertencia", "No se puede advertir", hierarchyError);
        }

        const reason = args.slice(1).join(" ").trim();
        if (!reason || reason.length > 1000) {
            return replyWithEmbed(
                message,
                "Advertencia",
                "Falta el motivo",
                "Uso: warn @miembro <motivo> (hasta 1000 caracteres).",
            );
        }

        const warningId = moderation.recordAction(
            message.guild.id,
            message.author.id,
            target.id,
            "warn",
            reason,
        );
        const logged = await sendModerationLog(client, message.guild, {
            action: "Advertencia",
            actorId: message.author.id,
            targetId: target.id,
            reason,
            createdAt: Date.now(),
        });
        const totalWarnings = moderation.countWarnings(message.guild.id, target.id);
        return replyWithEmbed(
            message,
            "Info",
            "Advertencia registrada",
            `${target} recibio la advertencia **#${warningId}**. Tiene ${totalWarnings} advertencia(s) registrada(s).${getLogStatus(logged)}`,
        );
    } catch (error) {
        console.error("[WarnCommandError]", error);
        return replyWithEmbed(
            message,
            "Error",
            "Error",
            `No se pudo registrar la advertencia: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "warn",
    alias: ["advertir"],
    type: "moderation",
    description: "Registra una advertencia para un miembro.",
    fulldesc: "Requiere Moderar miembros. Uso: warn @miembro <motivo>.",
};
