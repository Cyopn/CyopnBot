const { EmbedBuilder, ChannelType, PermissionFlagsBits } = require("discord.js");
const { createEmbed } = require("./functions.js");
const adminSettings = require("../database/adminSettings.js");

const replyWithEmbed = async (message, type, title, description) =>
    message.reply({
        embeds: [await createEmbed(type, title, description)],
    });

const getTargetMember = (message) => message.mentions.members.first() || null;

const checkTargetHierarchy = (
    message,
    target,
    { botPermission = null, checkBotHierarchy = false } = {},
) => {
    if (!target) return "Menciona a un miembro de este servidor.";
    if (target.user.bot) return "Este comando no se puede usar contra cuentas bot.";
    if (target.id === message.author.id) return "No puedes usar este comando contra ti.";
    if (target.id === message.guild.ownerId) return "No puedes usar este comando contra el propietario del servidor.";

    const actorIsOwner = message.author.id === message.guild.ownerId;
    if (
        !actorIsOwner &&
        message.member.roles.highest.comparePositionTo(target.roles.highest) <= 0
    ) {
        return "Tu rol debe estar por encima del miembro que intentas moderar.";
    }

    if (checkBotHierarchy || botPermission) {
        const botMember = message.guild.members.me;
        if (!botMember) return "No pude verificar mis permisos en este servidor.";
        if (botPermission && !botMember.permissions.has(botPermission)) {
            return "Me falta el permiso necesario para aplicar esta accion.";
        }
        if (
            checkBotHierarchy &&
            botMember.roles.highest.comparePositionTo(target.roles.highest) <= 0
        ) {
            return "Mi rol debe estar por encima del miembro para aplicar esta accion.";
        }
    }

    return null;
};

const sendModerationLog = async (client, guild, action) => {
    const channelId = adminSettings.get(guild.id, "modlog_channel_id");
    if (!channelId) return false;

    try {
        const channel = await client.channels.fetch(channelId);
        if (
            !channel ||
            channel.guildId !== guild.id ||
            ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)
        ) {
            throw new Error("El canal de logs configurado ya no esta disponible.");
        }
        if (
            channel
                .permissionsFor(guild.roles.everyone)
                ?.has(PermissionFlagsBits.ViewChannel) !== false
        ) {
            throw new Error("El canal de logs ya no es privado para @everyone.");
        }

        const fields = [
            { name: "Accion", value: action.action, inline: true },
            { name: "Moderador", value: `<@${action.actorId}>`, inline: true },
        ];
        if (action.targetId) fields.push({ name: "Miembro", value: `<@${action.targetId}>`, inline: true });
        if (action.amount !== null && action.amount !== undefined) {
            fields.push({
                name: action.amountLabel || "Cantidad",
                value: String(action.amount),
                inline: true,
            });
        }

        const embed = new EmbedBuilder()
            .setTitle("Registro de moderacion")
            .setDescription(action.reason)
            .addFields(fields)
            .setColor("Orange")
            .setTimestamp(action.createdAt ? new Date(action.createdAt) : new Date());
        await channel.send({
            embeds: [embed],
            allowedMentions: { parse: [] },
        });
        return true;
    } catch (error) {
        console.error("[ModerationLogError]", error);
        return false;
    }
};

const getLogStatus = (logged) =>
    logged
        ? " La accion tambien se envio al canal de logs."
        : " La accion quedo registrada en SQLite; configura adminconfig logs #canal para enviar logs al canal.";

module.exports = {
    replyWithEmbed,
    getTargetMember,
    checkTargetHierarchy,
    sendModerationLog,
    getLogStatus,
};
