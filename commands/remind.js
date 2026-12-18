const { createEmbed } = require("../lib/functions.js");
const reminders = require("../database/reminders.js");

const MIN_DELAY_MS = 60 * 1000;
const MAX_DELAY_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_REMINDER_LENGTH = 1000;

const parseDelay = (value) => {
    const match = /^(\d+)(m|h|d)$/i.exec(value || "");
    if (!match) return null;

    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multiplier = unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000;
    const delay = amount * multiplier;
    if (!Number.isSafeInteger(delay) || delay < MIN_DELAY_MS || delay > MAX_DELAY_MS) {
        return null;
    }
    return delay;
};

module.exports.run = async (client, message, args) => {
    try {
        const action = String(args[0] || "").toLowerCase();
        if (action === "list" && args.length === 1) {
            const userReminders = reminders.listForUser(message.guild.id, message.author.id);
            const description = userReminders.length
                ? userReminders
                      .map(
                          (reminder) =>
                              `**#${reminder.id}** — <t:${Math.floor(reminder.dueAt / 1000)}:R>\n${reminder.message.slice(0, 120)}`,
                      )
                      .join("\n\n")
                : "No tienes recordatorios pendientes.";
            return message.reply({
                embeds: [await createEmbed("Info", "Tus recordatorios", description)],
            });
        }

        if (action === "cancel" && args.length === 2) {
            const id = Number(args[1]);
            if (!Number.isSafeInteger(id) || id < 1) {
                return message.reply({
                    embeds: [await createEmbed("Advertencia", "ID no valido", "Indica el numero del recordatorio.")],
                });
            }
            const cancelled = reminders.cancel(id, message.guild.id, message.author.id);
            return message.reply({
                embeds: [
                    await createEmbed(
                        cancelled ? "Info" : "Advertencia",
                        cancelled ? "Recordatorio cancelado" : "No encontrado",
                        cancelled
                            ? `Se cancelo el recordatorio **#${id}**.`
                            : "No existe un recordatorio pendiente con ese ID que te pertenezca.",
                    ),
                ],
            });
        }

        const delay = parseDelay(args[0]);
        const reminderMessage = args.slice(1).join(" ").trim();
        if (
            delay === null ||
            !reminderMessage ||
            reminderMessage.length > MAX_REMINDER_LENGTH
        ) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Formato de recordatorio",
                        `Usa remind <tiempo> <mensaje>, por ejemplo remind 30m revisar el evento. El tiempo puede ser de 1m a 30d y el mensaje de hasta ${MAX_REMINDER_LENGTH} caracteres. Tambien puedes usar remind list o remind cancel <id>.`,
                    ),
                ],
            });
        }

        const dueAt = Date.now() + delay;
        const id = reminders.create(
            message.guild.id,
            message.author.id,
            message.channel.id,
            dueAt,
            reminderMessage,
        );
        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Recordatorio creado",
                    `Te recordare <t:${Math.floor(dueAt / 1000)}:R> en este canal. ID: **#${id}**.`,
                ),
            ],
        });
    } catch (error) {
        console.error("[ReminderCommandError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo crear el recordatorio: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "remind",
    alias: ["remindme", "recordar"],
    type: "community",
    description: "Programa, consulta o cancela recordatorios.",
    fulldesc: "Uso: remind <tiempo> <mensaje> | list | cancel <id>. El tiempo va de 1m a 30d.",
};
