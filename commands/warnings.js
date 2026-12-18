const { EmbedBuilder, PermissionFlagsBits } = require("discord.js");
const moderation = require("../database/moderation.js");
const { replyWithEmbed, getTargetMember } = require("../lib/moderationUtils.js");

module.exports.run = async (client, message) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
            return replyWithEmbed(message, "Advertencia", "Permiso insuficiente", "Necesitas el permiso Moderar miembros.");
        }

        const target = getTargetMember(message);
        if (!target) {
            return replyWithEmbed(message, "Advertencia", "Falta el miembro", "Uso: warnings @miembro.");
        }

        const warnings = moderation.listWarnings(message.guild.id, target.id, 10);
        if (warnings.length === 0) {
            return replyWithEmbed(message, "Info", "Advertencias", `${target} no tiene advertencias registradas.`);
        }

        const embed = new EmbedBuilder()
            .setTitle(`Advertencias de ${target.user.tag}`)
            .setDescription(
                warnings
                    .map(
                        (warning) =>
                            `**#${warning.id}** · <t:${Math.floor(warning.createdAt / 1000)}:R>\nModerador: <@${warning.actorId}>\n${warning.reason.slice(0, 200)}`,
                    )
                    .join("\n\n"),
            )
            .setFooter({ text: "Se muestran hasta 10 advertencias recientes." })
            .setColor("Orange")
            .setTimestamp();
        return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    } catch (error) {
        console.error("[WarningsCommandError]", error);
        return replyWithEmbed(
            message,
            "Error",
            "Error",
            `No se pudieron consultar las advertencias: ${error.message || error}`,
        );
    }
};

module.exports.config = {
    name: "warnings",
    alias: ["advertencias"],
    type: "moderation",
    description: "Consulta las advertencias registradas de un miembro.",
    fulldesc: "Requiere Moderar miembros. Uso: warnings @miembro.",
};
