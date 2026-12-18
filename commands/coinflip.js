const { createEmbed } = require("../lib/functions.js");

module.exports.run = async (client, message, args) => {
    try {
        if (args.length) {
            return message.reply({
                embeds: [await createEmbed("Advertencia", "Uso", "Usa coinflip sin argumentos.")],
            });
        }

        const result = Math.random() < 0.5 ? "Cara" : "Cruz";
        return message.reply({
            embeds: [await createEmbed("Info", "Lanzamiento de moneda", `Salio **${result}**.`)],
        });
    } catch (error) {
        console.error("[CoinflipError]", error);
        return message.reply({
            embeds: [
                await createEmbed(
                    "Error",
                    "Error",
                    `No se pudo lanzar la moneda: ${error.message || error}`,
                ),
            ],
        });
    }
};

module.exports.config = {
    name: "coinflip",
    alias: ["flip", "moneda"],
    type: "misc",
    description: "Lanza una moneda al azar.",
    fulldesc: "Lanza una moneda y devuelve cara o cruz.",
};
