const { PermissionFlagsBits } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const moderation = require("../database/moderation.js");
const {
    replyWithEmbed,
    sendModerationLog,
    getLogStatus,
} = require("../lib/moderationUtils.js");

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesitas el permiso Gestionar mensajes.");
        }

        const amount = Number(args[0]);
        if (!Number.isInteger(amount) || amount < 1 || amount > 100) {
            return replyWithEmbed(
                message,
                "Advertencia",
                "Cantidad no valida",
                "Uso: purge <1-100> [motivo].",
            );
        }

        const botMember = message.guild.members.me;
        if (!botMember?.permissionsIn(message.channel).has(PermissionFlagsBits.ManageMessages)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesito Gestionar mensajes en este canal.");
        }

        const reason = args.slice(1).join(" ").trim() || "Limpieza solicitada por moderacion";
        const deletedMessages = await message.channel.bulkDelete(amount, true);
        const deletedCount = deletedMessages.size;
        const createdAt = Date.now();
        let auditSaved = true;
        try {
            moderation.recordAction(
                message.guild.id,
                message.author.id,
                null,
                "purge",
                reason,
                deletedCount,
            );
        } catch (error) {
            auditSaved = false;
            console.error("[PurgeAuditError]", error);
        }

        const logged = auditSaved
            ? await sendModerationLog(client, message.guild, {
                  action: "Limpieza de mensajes",
                  actorId: message.author.id,
                  targetId: null,
                  reason,
                  amount: deletedCount,
                  amountLabel: "Mensajes eliminados",
                  createdAt,
              })
            : false;
        const auditText = auditSaved
            ? getLogStatus(logged)
            : " No se pudo guardar la auditoria en SQLite; revisa los logs del bot.";

        return message.channel.send({
            embeds: [
                await createEmbed(
                    auditSaved ? "Info" : "Advertencia",
                    "Limpieza completada",
                    `Se eliminaron ${deletedCount} mensajes.${auditText}`,
                ),
            ],
        });
    } catch (error) {
        console.error("[PurgeCommandError]", error);
        return message.channel.send({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo limpiar el canal: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "purge",
    alias: ["clear", "limpiar"],
    type: "moderation",
    description: "Elimina entre 1 y 100 mensajes recientes.",
    fulldesc: "Requiere Gestionar mensajes. Uso: purge <1-100> [motivo].",
};
