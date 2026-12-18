const PermissionFlagsBits = require("discord.js").PermissionFlagsBits;
const moderation = require("../database/moderation.js");
const {
    replyWithEmbed,
    getTargetMember,
    checkTargetHierarchy,
    sendModerationLog,
    getLogStatus,
} = require("../lib/moderationUtils.js");

module.exports.run = async (client, message) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesitas el permiso Moderar miembros.");
        }

        const target = getTargetMember(message);
        const hierarchyError = checkTargetHierarchy(message, target);
        if (hierarchyError) {
            return replyWithEmbed(message, "Advertencia", "No se pueden limpiar", hierarchyError);
        }

        const cleared = moderation.clearWarnings(message.guild.id, message.author.id, target.id);
        if (cleared === 0) {
            return replyWithEmbed(message, "Info", "Sin cambios", `${target} no tenia advertencias registradas.`);
        }

        const logged = await sendModerationLog(client, message.guild, {
            action: "Limpieza de advertencias",
            actorId: message.author.id,
            targetId: target.id,
            reason: `Se eliminaron ${cleared} advertencias`,
            amount: cleared,
            amountLabel: "Advertencias eliminadas",
            createdAt: Date.now(),
        });
        return replyWithEmbed(
            message,
            "Info",
            "Advertencias eliminadas",
            `Se eliminaron ${cleared} advertencias de ${target}.${getLogStatus(logged)}`,
        );
    } catch (error) {
        console.error("[ClearWarningsError]", error);
        return replyWithEmbed(
            message,
            "Error",
            "Error",
            `No se pudieron limpiar las advertencias: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "clearwarnings",
    alias: ["limpiaradvertencias"],
    type: "moderation",
    description: "Elimina todas las advertencias de un miembro.",
    fulldesc: "Requiere Moderar miembros. Uso: clearwarnings @miembro.",
};
