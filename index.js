const {
	Client,
	GatewayIntentBits,
	Collection,
	ActivityType,
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	PermissionFlagsBits,
} = require("discord.js");
const { createEmbed } = require("./lib/functions.js");
const fs = require("fs");
const { MusicManager } = require("./lib/musicPlayer");
const ytdlp = require("yt-dlp-exec");
require("dotenv").config();
const { startReminderScheduler } = require("./lib/reminderScheduler.js");
const adminSettings = require("./database/adminSettings.js");
const { token, prefix, port } = process.env;
let command = new Collection();
let alias = new Collection();

const express = require("express");
const bodyParser = require("body-parser");
const app = express();

app.use(bodyParser.json());
app.use(
	bodyParser.urlencoded({
		extended: true,
	}),
);

app.get("/", (request, response) => {
	response.json({ info: "Servidor en linea" });
});

app.listen(port, () => {
	console.log(`Aplicacion oyendo el puerto ${port}.`);
});

const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent,
		GatewayIntentBits.GuildVoiceStates,
		GatewayIntentBits.GuildPresences,
		GatewayIntentBits.GuildMembers,
	],
});

fs.readdir("./commands/", (err, files) => {
	if (err) return console.error(err);
	let jsfile = files.filter((f) => f.split(".").pop() === "js");
	if (jsfile.length <= 0) return console.log("No se encontro ningun comando");
	jsfile.forEach((f) => {
		let pull = require(`./commands/${f}`);
		command.set(pull.config.name, pull);
		pull.config.alias.forEach((v) => {
			alias.set(v, pull.config.name);
		});
	});
});

const player = new MusicManager(client);

const musicControlRow = (queue) =>
	new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`music:${queue.guildId}:${queue.controlToken}:toggle`)
			.setLabel("Pausar / reanudar")
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`music:${queue.guildId}:${queue.controlToken}:skip`)
			.setLabel("Saltar")
			.setStyle(ButtonStyle.Primary),
		new ButtonBuilder()
			.setCustomId(`music:${queue.guildId}:${queue.controlToken}:volume_down`)
			.setLabel("-10%")
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`music:${queue.guildId}:${queue.controlToken}:volume_up`)
			.setLabel("+10%")
			.setStyle(ButtonStyle.Secondary),
	);

client.once("clientReady", () => {
	console.log("Cliente listo");
	startReminderScheduler(client);
	const guilds = client.guilds.cache.map((guild) => guild.name);
	client.user.setPresence({
		activities: [
			{
				name: `nose w - Presente en ${guilds.length} servidores`,
				type: ActivityType.Playing,
			},
		],
		status: "dnd",
	});
});

client.on("guildMemberAdd", async (member) => {
	const autoroleId = adminSettings.get(member.guild.id, "autorole_id");
	if (autoroleId) {
		const role = member.guild.roles.cache.get(autoroleId);
		const botMember = member.guild.members.me;
		if (!role || !botMember) {
			console.error(`[WelcomeAutoroleError:${member.guild.id}] El rol configurado ya no existe.`);
		} else if (
			!botMember.permissions.has(PermissionFlagsBits.ManageRoles) ||
			role.managed ||
			botMember.roles.highest.comparePositionTo(role) <= 0
		) {
			console.error(`[WelcomeAutoroleError:${member.guild.id}] El bot ya no puede asignar el rol configurado.`);
		} else {
			try {
				await member.roles.add(role, "Autorol configurado para nuevos miembros");
			} catch (error) {
				console.error(`[WelcomeAutoroleError:${member.guild.id}]`, error);
			}
		}
	}

	const welcomeChannelId = adminSettings.get(member.guild.id, "welcome_channel_id");
	if (!welcomeChannelId) return;

	try {
		const channel = await client.channels.fetch(welcomeChannelId);
		if (
			!channel ||
			channel.guildId !== member.guild.id ||
			![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)
		) {
			throw new Error("El canal de bienvenida configurado ya no esta disponible.");
		}

		const template =
			adminSettings.get(member.guild.id, "welcome_message") ||
			"Bienvenido {user} a {server}. Ahora somos {memberCount}.";
		const welcomeText = template
			.replace(/\{user\}/gi, `${member}`)
			.replace(/\{server\}/gi, member.guild.name)
			.replace(/\{memberCount\}/gi, String(member.guild.memberCount));
		await channel.send({
			content: welcomeText,
			allowedMentions: { parse: [], users: [member.id] },
		});
	} catch (error) {
		console.error(`[WelcomeMessageError:${member.guild.id}]`, error);
	}
});

client.on("messageCreate", (message) => {
	if (!message.guild || message.author.bot) return;
	const msg = message.content;
	if (msg.startsWith(prefix) && msg.length > 1) {
		const args = msg.slice(prefix.length).trim().split(" ");
		const cmd = args.shift().toLowerCase();
		const cm = command.get(cmd) || command.get(alias.get(cmd));
		if (!cm) return;
		try {
			cm.run(client, message, args, player);
		} catch (e) {
			console.error("Error al ejecutar comando", e);
		}
	}
});

client.on("voiceStateUpdate", async (oldState, newState) => {
	const queue = player.getQueue(newState.guild.id);
	if (!queue || !queue.metadata || !queue.metadata.vc) return;

	const queueChannelId = queue.metadata.vc.id;
	const changedQueueChannel = oldState.channelId === queueChannelId || newState.channelId === queueChannelId;
	if (!changedQueueChannel) return;

	if (oldState.id === client.user.id && oldState.channelId === queueChannelId && !newState.channelId) {
		player.destroyQueue(newState.guild.id);
		return;
	}

	if (!player.shouldLeaveBecauseAlone(queue)) return;

	player.leave(newState.guild.id);
	try {
		const embed = await createEmbed(
			"random",
			"Reproductor",
			"No quedaba nadie en el canal de voz, asi que sali automaticamente.",
		);
		await queue.metadata.channel.send({ embeds: [embed] });
	} catch {
	}
});

player.events.on("playerStart", async (queue, track) => {
	const controlToken = queue.controlToken;
	let { author, duration, source, views, title, requestedBy, url } = track;
	const requestedByText = requestedBy ? `<@${requestedBy}>` : "Desconocido";
	let embed = new EmbedBuilder()
		.setTitle(`Reproduciendo`)
		.setDescription(
			`Estas escuchando ${title} en el canal de voz ${queue.metadata.vc.name}.\nPedido por ${requestedByText}\nRepeticion: ${queue.loopMode}.`,
		)
		.addFields(
			{ name: "Autor", value: `${author}`, inline: true },
			{ name: "Duracion", value: `${duration}`, inline: true },
			{ name: "Fuente", value: `[${source}](${url})`, inline: true },
			{ name: "Vistas", value: `${views}`, inline: true },
		)
		.setThumbnail(track.thumbnail || null)
		.setColor(Math.floor(Math.random() * 16777214) + 1)
		.setFooter({ text: "CyopnBot" })
		.setTimestamp();

	try {
		const channel = queue.metadata.channel;
		if (queue.nowPlayingMessageId && queue.nowPlayingChannelId === channel.id) {
			const message = await channel.messages.fetch(queue.nowPlayingMessageId);
			await message.edit({ embeds: [embed], components: [musicControlRow(queue)] });
			return;
		}

		const sent = await channel.send({ embeds: [embed], components: [musicControlRow(queue)] });
		if (queue.currentTrack !== track || queue.controlToken !== controlToken) {
			await sent.delete();
			return;
		}
		queue.nowPlayingMessageId = sent.id;
		queue.nowPlayingChannelId = channel.id;
	} catch (error) {
		console.error("[MusicPlayerNowPlayingError]", error);
	}
});

player.events.on("queueEnd", async (queue) => {
	const channelId = queue.nowPlayingChannelId;
	const messageId = queue.nowPlayingMessageId;
	queue.nowPlayingMessageId = null;
	queue.nowPlayingChannelId = null;
	if (!channelId || !messageId) return;

	try {
		const channel = await client.channels.fetch(channelId);
		if (!channel || !channel.messages) {
			throw new Error(`El canal ${channelId} no esta disponible para borrar el mensaje del reproductor.`);
		}
		const message = await channel.messages.fetch(messageId);
		await message.delete();
	} catch (error) {
		console.error("[MusicPlayerNowPlayingDeleteError]", error);
	}
});

client.on("interactionCreate", async (interaction) => {
	if (!interaction.isButton() || !interaction.customId.startsWith("music:")) return;

	try {
		const [, guildId, controlToken, action] = interaction.customId.split(":");
		const queue = player.getQueue(interaction.guildId);
		if (!interaction.guild || guildId !== interaction.guildId || !queue || !queue.currentTrack) {
			return interaction.reply({
				content: "Estos controles ya no estan activos.",
				ephemeral: true,
			});
		}
		if (String(queue.controlToken) !== controlToken) {
			return interaction.reply({
				content: "Estos controles pertenecen a una cancion anterior.",
				ephemeral: true,
			});
		}
		const voiceState = interaction.guild.voiceStates.cache.get(interaction.user.id);
		if (voiceState?.channelId !== queue.metadata.vc.id) {
			return interaction.reply({
				content: "Debes estar en el mismo canal de voz que el bot para usar estos controles.",
				ephemeral: true,
			});
		}

		let response;
		switch (action) {
			case "toggle":
				response = player.isPaused(queue)
					? player.resume(queue) && "Reproduccion reanudada."
					: player.pause(queue) && "Reproduccion pausada.";
				break;
			case "skip":
				response = player.skip(queue) && "Cancion omitida.";
				break;
			case "volume_down":
				player.setVolume(queue, queue.volume - 10);
				response = `Volumen: ${queue.volume}%.`;
				break;
			case "volume_up":
				player.setVolume(queue, queue.volume + 10);
				response = `Volumen: ${queue.volume}%.`;
				break;
			default:
				response = null;
		}

		return interaction.reply({
			content: response || "No se pudo aplicar esa accion.",
			ephemeral: true,
		});
	} catch (error) {
		console.error("[MusicControlError]", error);
		const reply = {
			content: "Ocurrio un error al usar los controles de musica.",
			ephemeral: true,
		};
		if (interaction.replied || interaction.deferred) {
			return interaction.followUp(reply);
		}
		return interaction.reply(reply);
	}
});

player.events.on("audioTrackAdd", (queue, track) => {
	if (!queue.currentTrack) return;
	const requestedByText = track.requestedBy ? `<@${track.requestedBy}>` : "Desconocido";
	let embed = new EmbedBuilder()
		.setTitle(`Cola de reproduccion`)
		.setDescription(
			`Se agrego a la lista de reproduccion ${track.title} en el canal de voz ${queue.metadata.vc.name}.\nPedido por ${requestedByText}`,
		)
		.setThumbnail(track.thumbnail || null)
		.setColor(Math.floor(Math.random() * 16777214) + 1)
		.setFooter({ text: "CyopnBot" })
		.setTimestamp();
	queue.metadata.channel.send({ embeds: [embed] });
});

player.events.on("audioTracksAdd", (queue, tracks) => {
	const requestedByText = tracks[0]?.requestedBy ? `<@${tracks[0].requestedBy}>` : "Desconocido";
	let embed = new EmbedBuilder()
		.setTitle(`Cola de reproduccion`)
		.setDescription(
			`Se agregaron **${tracks.length}** canciones a la lista de reproduccion en el canal de voz ${queue.metadata.vc.name}.\nPedido por ${requestedByText}`,
		)
		.setThumbnail(tracks[0].thumbnail || null)
		.setColor(Math.floor(Math.random() * 16777214) + 1)
		.setFooter({ text: "CyopnBot" })
		.setTimestamp();
	queue.metadata.channel.send({ embeds: [embed] });
});

player.events.on("error", (queue, error) => {
	console.error("[MusicPlayerError]", error);
});

const startClient = async () => {
	try {
		const { stdout } = await ytdlp.exec(null, { update: true });
		if (stdout.trim()) console.log(`[yt-dlp] ${stdout.trim()}`);
	} catch (error) {
		console.error("[yt-dlp] No se pudo comprobar la actualización; se usará la versión instalada.", error);
	}

	await client.login(token);
};

startClient().catch((error) => {
	console.error("Error al iniciar el cliente de Discord", error);
});