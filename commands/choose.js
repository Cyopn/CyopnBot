const { createEmbed } = require("../lib/functions.js");

module.exports.run = async (client, message, args) => {
    try {
        const options = args.join(" ").split("|").map((option) => option.trim()).filter(Boolean);
        if (options.length < 2 || options.length > 20 || options.some((option) => option.length > 150)) {
            return message.reply({
                embeds: [
                    await createEmbed(
                        "Advertencia",
                        "Formato",
                        "Uso: choose <opcion 1> | <opcion 2> (hasta 20 opciones).",
                    ),
                ],
            });
        }

        const choice = options[Math.floor(Math.random() * options.length)];
        return message.reply({
            embeds: [await createEmbed("Info", "Eleccion aleatoria", `La opcion elegida es: **${choice}**`)],
        });
    } catch (error) {
        console.error("[ChooseError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo elegir una opcion: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "choose",
    alias: ["elegir", "decidir"],
    type: "misc",
    description: "Elige al azar entre varias opciones.",
    fulldesc: "Uso: choose <opcion 1> | <opcion 2>.",
};
