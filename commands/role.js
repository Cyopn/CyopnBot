const { PermissionFlagsBits } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");
const selfAssignableRoles = require("../database/selfAssignableRoles.js");

module.exports.run = async (client, message, args) => {
    try {
        const action = String(args[0] || "").toLowerCase();
        const role = message.mentions.roles.first();
        if (!["add", "remove"].includes(action) || args.length !== 2 || !role) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Uso",
                        "Usa role add @rol o role remove @rol. Solo puedes usar roles habilitados por el servidor.",
                    ),
                ],
            });
        }

        if (!selfAssignableRoles.has(message.guild.id, role.id)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Rol no disponible",
                        "Ese rol no esta habilitado para autoasignarse.",
                    ),
                ],
            });
        }

        const botMember = message.guild.members.me;
        if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
            return message.reply({
                embeds: [await createEmbed("Error", "Permiso insuficiente", "No tengo el permiso Gestionar roles.")],
            });
        }
        if (role.managed || role.id === message.guild.id || botMember.roles.highest.comparePositionTo(role) <= 0) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Error",
                        "Rol no asignable",
                        "El rol ya no se puede administrar. Informa a un administrador del servidor.",
                    ),
                ],
            });
        }

        const memberHasRole = message.member.roles.cache.has(role.id);
        if ((action === "add" && memberHasRole) || (action === "remove" && !memberHasRole)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Sin cambios",
                        action === "add" ? `Ya tienes ${role}.` : `No tienes ${role}.`,
                    ),
                ],
            });
        }

        if (action === "add") {
            await message.member.roles.add(role, "Rol autoasignable solicitado por el miembro");
        } else {
            await message.member.roles.remove(role, "Rol autoasignable retirado por el miembro");
        }

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    action === "add" ? "Rol asignado" : "Rol retirado",
                    action === "add" ? `Se te asigno ${role}.` : `Se te retiro ${role}.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[SelfRoleCommandError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo cambiar el rol: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "role",
    alias: ["rol"],
    type: "community",
    description: "Te asigna o retira un rol habilitado por el servidor.",
    fulldesc: "Uso: role add @rol|remove @rol. El rol debe ser autoasignable.",
};
