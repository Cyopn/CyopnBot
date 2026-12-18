const { PermissionFlagsBits } = require("discord.js");
const moderation = require("../database/moderation.js");
const {
    replyWithEmbed,
    getTargetMember,
    checkTargetHierarchy,
    sendModerationLog,
    getLogStatus,
} = require("../lib/moderationUtils.js");

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

const parseDuration = (value) => {
    const match = /^(\d+)(m|h|d)$/i.exec(value || "");
    if (!match) return null;

    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multiplier = unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000;
    const duration = amount * multiplier;
    if (!Number.isSafeInteger(duration) || duration < 60_000 || duration > MAX_TIMEOUT_MS) {
        return null;
    }
    return duration;
};

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesitas el permiso Moderar miembros.");
        }

        const target = getTargetMember(message);
        const hierarchyError = checkTargetHierarchy(message, target, {
            botPermission: PermissionFlagsBits.ModerateMembers,
            checkBotHierarchy: true,
        });
        if (hierarchyError) {
            return replyWithEmbed(message, "Advertencia", "No se puede aplicar timeout", hierarchyError);
        }

        const durationArg = String(args[1] || "").toLowerCase();
        const removeTimeout = durationArg === "off" || durationArg === "quitar";
        const durationMs = removeTimeout ? null : parseDuration(durationArg);
        if (!removeTimeout && durationMs === null) {
            return replyWithEmbed(
                message,
                "Advertencia",
                "Duracion no valida",
                "Uso: timeout @miembro <10m|2h|1d|off>. El timeout debe durar de 1 minuto a 28 dias.",
            );
        }

        const reason = args.slice(2).join(" ").trim() || "Sin razon indicada";
        if (reason.length > 500) {
            return replyWithEmbed(
                message,
                "Advertencia",
                "Motivo demasiado largo",
                "El motivo del timeout no puede superar 500 caracteres.",
            );
        }
        await target.timeout(durationMs, reason);

        const action = removeTimeout ? "untimeout" : "timeout";
        const actionLabel = removeTimeout ? "Timeout retirado" : "Timeout aplicado";
        const createdAt = Date.now();
        let auditSaved = true;
        try {
            moderation.recordAction(
                message.guild.id,
                message.author.id,
                target.id,
                action,
                reason,
                durationMs === null ? null : Math.floor(durationMs / 1000),
            );
        } catch (error) {
            auditSaved = false;
            console.error("[TimeoutAuditError]", error);
        }

        const logged = auditSaved
            ? await sendModerationLog(client, message.guild, {
                  action: actionLabel,
                  actorId: message.author.id,
                  targetId: target.id,
                  reason,
                  amount: durationMs === null ? null : Math.floor(durationMs / 1000),
                  amountLabel: "Duracion (segundos)",
                  createdAt,
              })
            : false;
        const durationText = durationMs === null
            ? ""
            : ` hasta <t:${Math.floor((createdAt + durationMs) / 1000)}:R>`;
        const auditText = auditSaved
            ? getLogStatus(logged)
            : " No se pudo guardar la auditoria en SQLite; revisa los logs del bot.";
        return replyWithEmbed(
            message,
            auditSaved ? "Info" : "Advertencia",
            actionLabel,
            `${target}${durationText}. Motivo: ${reason}.${auditText}`,
        );
    } catch (error) {
        console.error("[TimeoutCommandError]", error);
        return replyWithEmbed(
            message,
            "Error",
            "Error",
            `No se pudo aplicar la accion: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "timeout",
    alias: ["mute", "silenciar"],
    type: "moderation",
    description: "Aplica o retira un timeout de un miembro.",
    fulldesc: "Requiere Moderar miembros. Uso: timeout @miembro <10m|2h|1d|off> [motivo].",
};
