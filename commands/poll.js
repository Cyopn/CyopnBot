const { EmbedBuilder } = require("discord.js");
const { createEmbed } = require("../lib/functions.js");

const POLL_EMOJIS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
const MAX_QUESTION_LENGTH = 240;
const MAX_OPTION_LENGTH = 80;

module.exports.run = async (client, message, args) => {
    try {
        const parts = args.join(" ").split("|").map((part) => part.trim());
        const question = parts.shift();
        const options = parts.filter(Boolean);
        if (
            !question ||
            question.length > MAX_QUESTION_LENGTH ||
            options.length < 2 ||
            options.length > POLL_EMOJIS.length ||
            options.some((option) => option.length > MAX_OPTION_LENGTH)
        ) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Formato de encuesta",
                        "Uso: poll <pregunta> | <opcion 1> | <opcion 2> (hasta 10 opciones; separalas con |).",
                    ),
                ],
            });
        }

        const description = options
            .map((option, index) => `${POLL_EMOJIS[index]} ${option}`)
            .join("\n");
        const embed = new EmbedBuilder()
            .setTitle(question)
            .setDescription(description)
            .setColor("Blue")
            .setFooter({ text: `Encuesta creada por ${message.author.tag} · Reacciona para votar` })
            .setTimestamp();
        const pollMessage = await message.channel.send({ embeds: [embed] });

        try {
            for (const emoji of POLL_EMOJIS.slice(0, options.length)) {
                await pollMessage.react(emoji);
            }
        } catch (error) {
            console.error("[PollReactionError]", error);
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Error",
                        "Encuesta creada sin votos",
                        `La encuesta esta publicada (${pollMessage.url}), pero no se pudieron agregar las reacciones.`,
                    ),
                ],
            });
        }

        return message.reply({
            embeds: [
                await createEmbed(
                    "Info",
                    "Encuesta publicada",
                    `Vota reaccionando a cada opcion: ${pollMessage.url}`,
                ),
            ],
        });
    } catch (error) {
        console.error("[PollError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo crear la encuesta: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "poll",
    alias: ["encuesta"],
    type: "community",
    description: "Crea una encuesta por reacciones.",
    fulldesc: "Uso: poll <pregunta> | <opcion 1> | <opcion 2>. Admite hasta 10 opciones.",
};
