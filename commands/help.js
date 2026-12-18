const { EmbedBuilder } = require("discord.js");
require("dotenv").config();
const { prefix } = process.env;
const { getCommands } = require("../lib/functions.js");

const featuredCommands = [
	"play", "queue", "nowplaying", "pause", "skip", "poll", "help",
];

const typeLabels = {
	admin: "Administración",
	community: "Comunidad",
	help: "Ayuda",
	misc: "Misceláneos",
	moderation: "Moderación",
	music: "Música",
	utility: "Utilidades",
};

const formatCommandField = (cmd) => {
	const aliases = Array.isArray(cmd.alias) && cmd.alias.length
		? ` (${cmd.alias.map((alias) => `${prefix}${alias}`).join(", ")})`
		: "";
	const details = cmd.fulldesc && cmd.fulldesc.toLowerCase() !== "nose" &&
		/^(uso:|requiere )/i.test(cmd.fulldesc)
		? cmd.fulldesc
		: cmd.description;

	return {
		name: `${prefix}${cmd.name}${aliases}`,
		value: details || "Sin descripción disponible.",
		inline: true,
	};
};

module.exports.run = async (client, message, args) => {
	const commands = (await getCommands())
		.filter((cmd) => !["ign", "test"].includes(cmd.type))
		.sort((a, b) => a.name.localeCompare(b.name));
	const requestedType = args?.[0]?.toLowerCase();
	const selectedCommands = requestedType
		? commands.filter((cmd) => cmd.type?.toLowerCase() === requestedType)
		: featuredCommands
			.map((name) => commands.find((cmd) => cmd.name === name))
			.filter(Boolean);

	if (!selectedCommands.length) {
		const availableTypes = [...new Set(commands.map((cmd) => cmd.type).filter(Boolean))]
			.sort()
			.map((type) => `\`${type}\``)
			.join(", ");
		const unavailableEmbed = new EmbedBuilder()
			.setTitle(requestedType ? "Tipo de comando no encontrado" : "Sin comandos disponibles")
			.setDescription(
				requestedType
					? `No hay comandos para el tipo \`${requestedType}\`.\nTipos disponibles: ${availableTypes}.`
					: "No hay comandos disponibles para mostrar.",
			)
			.setFooter({ text: "CyopnBot" })
			.setColor("Random")
			.setTimestamp();
		return message.reply({ embeds: [unavailableEmbed] });
	}

	const typeLabel = typeLabels[requestedType] || requestedType;
	const description = requestedType
		? `Todos los comandos del tipo **${typeLabel}** (\`${requestedType}\`).`
		: `Estos son algunos de los comandos más usados. Para ver un grupo completo, usa **${prefix}help <type>**, por ejemplo **${prefix}help admin**. Tipos: ${[...new Set(commands.map((cmd) => cmd.type).filter(Boolean))].sort().join(", ")}.\n\`< >\` indica un dato obligatorio y \`[ ]\` uno opcional. No escribas los corchetes.\n `;
	const embed = new EmbedBuilder()
		.setTitle(requestedType ? `Comandos: ${typeLabel}` : "Comandos más usados")
		.setDescription(description)
		.addFields(selectedCommands.map(formatCommandField))
		.setFooter({ text: `CyopnBot` })
		.setColor("Random")
		.setTimestamp();

	await message.reply({ embeds: [embed] });
};

module.exports.config = {
	name: "help",
	alias: ["h", "ayuda"],
	type: "help",
	description: "Muestra los comandos más usados o filtra por tipo.",
	fulldesc: "Uso: help [type]. Ejemplo: help admin.",
};
