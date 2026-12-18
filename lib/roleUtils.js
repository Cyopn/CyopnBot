const { PermissionFlagsBits } = require("discord.js");

const checkManageableRole = (guild, actor, role) => {
    if (!role || role.id === guild.id) return "Menciona un rol valido que no sea @everyone.";
    if (role.managed) return "No se pueden asignar roles administrados por integraciones.";
    if (!actor.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return "Necesitas el permiso Gestionar roles para configurar roles.";
    }

    const botMember = guild.members.me;
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return "Me falta el permiso Gestionar roles.";
    }
    if (botMember.roles.highest.comparePositionTo(role) <= 0) {
        return "Mi rol mas alto debe estar por encima del rol que se asignara.";
    }
    if (
        actor.id !== guild.ownerId &&
        actor.roles.highest.comparePositionTo(role) <= 0
    ) {
        return "Tu rol mas alto debe estar por encima del rol que configuras.";
    }
    return null;
};

module.exports = { checkManageableRole };
