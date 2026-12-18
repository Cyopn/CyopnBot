const { createEmbed } = require("./functions.js");
const reminders = require("../database/reminders.js");

const CHECK_INTERVAL_MS = 15 * 1000;
const RETRY_DELAY_MS = 60 * 1000;
let interval = null;
let processing = false;

const deliverDueReminders = async (client) => {
    if (processing) return;
    processing = true;

    try {
        const dueReminders = reminders.listDue(Date.now());
        for (const reminder of dueReminders) {
            try {
                const channel = await client.channels.fetch(reminder.channelId);
                if (!channel || !channel.isTextBased() || typeof channel.send !== "function") {
                    throw new Error("El canal de destino ya no existe o no admite mensajes.");
                }

                const embed = await createEmbed(
                    "Info",
                    "Recordatorio",
                    `<@${reminder.userId}>, me pediste recordar:\n\n${reminder.message}`,
                );
                await channel.send({
                    embeds: [embed],
                    allowedMentions: { users: [reminder.userId] },
                });
                reminders.remove(reminder.id);
            } catch (error) {
                reminders.retry(reminder.id, Date.now() + RETRY_DELAY_MS);
                console.error(`[ReminderDeliveryError:${reminder.id}]`, error);
            }
        }
    } finally {
        processing = false;
    }
};

const startReminderScheduler = (client) => {
    if (interval) return;

    const run = () => {
        deliverDueReminders(client).catch((error) => {
            console.error("[ReminderSchedulerError]", error);
        });
    };
    interval = setInterval(run, CHECK_INTERVAL_MS);
    interval.unref();
    run();
};

module.exports = { startReminderScheduler };
