const { PermissionFlagsBits } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const selfAssignableRoles = require("../database/selfAssignableRoles.js");
const { checkManageableRole } = require("../lib/roleUtils.js");

module.exports.run = async (client, message, args) => {
    try {
        if (!message.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Permiso insuficiente",
                        "Solo quienes pueden administrar el servidor pueden configurar roles autoasignables.",
                    ),
                ],
            });
        }

        const action = String(args[0] || "").toLowerCase();
        if (action === "list" && args.length === 1) {
            const roleIds = selfAssignableRoles.list(message.guild.id);
            const roleNames = roleIds
                .map((roleId) => message.guild.roles.cache.get(roleId))
                .filter(Boolean)
                .map((role) => `${role}`);
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Info",
                        "Roles autoasignables",
                        roleNames.length ? roleNames.join("\n") : "No hay roles configurados.",
                    ),
                ],
            });
        }

        if (!["add", "remove"].includes(action) || args.length !== 2) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Usa selfrole add @rol, selfrole remove @rol o selfrole list.",
                    ),
                ],
            });
        }

        const role = message.mentions.roles.first();
        if (!role || role.id === message.guild.id) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Rol no valido", "Menciona un rol valido que no sea @everyone.")],
            });
        }
        if (action === "add") {
            const roleError = checkManageableRole(message.guild, message.member, role);
            if (roleError) {
                return message.reply({
                    embeds: [await createEmbed("Advertencia", "Rol no valido", roleError)],
                });
            }
        }

        const changed =
            action === "add"
                ? selfAssignableRoles.add(message.guild.id, role.id, message.author.id)
                : selfAssignableRoles.remove(message.guild.id, role.id);
        return message.reply({
            embeds: [
                await createEmbed(
                    changed ? "Info" : "Advertencia",
                    changed ? "Configuracion actualizada" : "Sin cambios",
                    changed
                        ? action === "add"
                            ? `${role} ahora se puede obtener con role add ${role}.`
                            : `${role} ya no esta disponible para autoasignarse.`
                        : action === "add"
                          ? `${role} ya estaba configurado.`
                          : `${role} no estaba configurado.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[SelfRoleConfigError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo actualizar la lista de roles: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "selfrole",
    alias: ["rolesauto"],
    type: "admin",
    description: "Administra los roles que los miembros pueden autoasignarse.",
    fulldesc: "Requiere Administrar servidor. Usa selfrole add @rol|remove @rol|list.",
};
