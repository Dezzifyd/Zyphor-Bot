import {
    SlashCommandBuilder,
    PermissionFlagsBits,
    ChannelType,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    MessageFlags,
} from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';


// Each theme: roles (name, color, admin?) and categories with text/voice channels.
// A channel starting with "!" is read-only for @everyone.
const THEMES = {
    gaming: {
        label: 'Gaming',
        roles: [
            { name: 'Guild Master', color: 0xe74c3c, admin: true },
            { name: 'Officer', color: 0xe67e22, mod: true },
            { name: 'Player', color: 0x2ecc71 },
        ],
        categories: [
            { name: 'Start Here', text: ['!rules', '!announcements', 'introductions'] },
            { name: 'Game Chat', text: ['general', 'looking-for-group', 'clips-and-highlights', 'bot-commands'] },
            { name: 'Voice', voice: ['Lobby', 'Squad 1', 'Squad 2', 'AFK'] },
        ],
    },
    community: {
        label: 'Community',
        roles: [
            { name: 'Owner', color: 0xf1c40f, admin: true },
            { name: 'Moderator', color: 0x3498db, mod: true },
            { name: 'Member', color: 0x95a5a6 },
        ],
        categories: [
            { name: 'Information', text: ['!rules', '!announcements', '!roles'] },
            { name: 'Chat', text: ['general', 'memes', 'media', 'bot-commands'] },
            { name: 'Voice', voice: ['Lounge', 'Hangout', 'AFK'] },
        ],
    },
    anime: {
        label: 'Anime',
        roles: [
            { name: 'Sensei', color: 0xe91e63, admin: true },
            { name: 'Senpai', color: 0x9b59b6, mod: true },
            { name: 'Otaku', color: 0x1abc9c },
        ],
        categories: [
            { name: 'Welcome', text: ['!rules', '!announcements', 'introductions'] },
            { name: 'Discussion', text: ['general', 'anime-talk', 'manga-talk', 'recommendations', 'fan-art'] },
            { name: 'Voice', voice: ['Watch Party', 'Chill', 'AFK'] },
        ],
    },
    study: {
        label: 'Study',
        roles: [
            { name: 'Head Teacher', color: 0x3498db, admin: true },
            { name: 'Tutor', color: 0x2ecc71, mod: true },
            { name: 'Student', color: 0xecf0f1 },
        ],
        categories: [
            { name: 'Info', text: ['!rules', '!announcements', '!resources'] },
            { name: 'Study Hall', text: ['general', 'homework-help', 'study-tips', 'bot-commands'] },
            { name: 'Study Rooms', voice: ['Quiet Room 1', 'Quiet Room 2', 'Group Study', 'Break Room'] },
        ],
    },
    business: {
        label: 'Business',
        roles: [
            { name: 'Founder', color: 0x2c3e50, admin: true },
            { name: 'Manager', color: 0x2980b9, mod: true },
            { name: 'Team', color: 0x7f8c8d },
        ],
        categories: [
            { name: 'Company', text: ['!announcements', '!policies', 'introductions'] },
            { name: 'Work', text: ['general', 'projects', 'support', 'bot-commands'] },
            { name: 'Meetings', voice: ['Standup', 'Meeting Room 1', 'Meeting Room 2'] },
        ],
    },
};

async function remakeGuild(guild, theme, botMember) {
    const failures = [];
    const oldChannels = [...guild.channels.cache.values()];
    const botTop = botMember.roles.highest.position;

    // Build the new layout first, so the server is never left with no channels.
    const roles = {};
    for (const def of theme.roles) {
        try {
            const permissions = def.admin
                ? [PermissionFlagsBits.Administrator]
                : def.mod
                  ? [
                        PermissionFlagsBits.ManageMessages,
                        PermissionFlagsBits.KickMembers,
                        PermissionFlagsBits.ModerateMembers,
                    ]
                  : [];
            roles[def.name] = await guild.roles.create({
                name: def.name,
                color: def.color,
                permissions,
                hoist: !!(def.admin || def.mod),
                reason: '/remake',
            });
        } catch (error) {
            failures.push(`role ${def.name}`);
            logger.error(`remake: role ${def.name} failed`, error);
        }
    }

    let firstText = null;
    for (const category of theme.categories) {
        try {
            const parent = await guild.channels.create({
                name: category.name,
                type: ChannelType.GuildCategory,
                reason: '/remake',
            });
            for (const raw of category.text ?? []) {
                const readOnly = raw.startsWith('!');
                const name = raw.replace(/^!/, '');
                const channel = await guild.channels.create({
                    name,
                    type: ChannelType.GuildText,
                    parent: parent.id,
                    permissionOverwrites: readOnly
                        ? [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages] }]
                        : [],
                    reason: '/remake',
                });
                if (!readOnly && !firstText) firstText = channel;
            }
            for (const name of category.voice ?? []) {
                await guild.channels.create({
                    name,
                    type: ChannelType.GuildVoice,
                    parent: parent.id,
                    reason: '/remake',
                });
            }
        } catch (error) {
            failures.push(`category ${category.name}`);
            logger.error(`remake: category ${category.name} failed`, error);
        }
    }

    for (const channel of oldChannels) {
        try {
            await channel.delete('/remake');
        } catch (error) {
            failures.push(`channel ${channel.name}`);
        }
    }

    const newRoleIds = new Set(Object.values(roles).map((r) => r.id));
    const oldRoles = [...guild.roles.cache.values()].filter(
        (r) => r.id !== guild.id && !r.managed && !newRoleIds.has(r.id) && r.position < botTop,
    );
    for (const role of oldRoles) {
        try {
            await role.delete('/remake');
        } catch (error) {
            failures.push(`role ${role.name}`);
        }
    }

    return { firstText, failures };
}

export default {
    data: new SlashCommandBuilder()
        .setName('remake')
        .setDescription('Delete all channels and roles and rebuild the server in a theme (owner only)')
        .setDMPermission(false)
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption((option) =>
            option
                .setName('theme')
                .setDescription('The theme to rebuild the server in')
                .setRequired(true)
                .addChoices(...Object.entries(THEMES).map(([value, t]) => ({ name: t.label, value }))),
        ),

    async execute(interaction) {
        if (interaction.user.id !== interaction.guild.ownerId) {
            return InteractionHelper.safeReply(interaction, {
                embeds: [createEmbed({
                    title: 'Owner Only',
                    description: 'Only the server owner can remake the server.',
                    color: 'error',
                })],
                flags: MessageFlags.Ephemeral,
            });
        }

        const themeKey = interaction.options.getString('theme', true);
        const theme = THEMES[themeKey];
        const botMember = interaction.guild.members.me;
        if (!botMember.permissions.has(PermissionFlagsBits.Administrator)) {
            return InteractionHelper.safeReply(interaction, {
                embeds: [createEmbed({
                    title: 'Missing Permission',
                    description: 'I need the Administrator permission to remake the server.',
                    color: 'error',
                })],
                flags: MessageFlags.Ephemeral,
            });
        }

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('remake_confirm').setLabel('Wipe and remake').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId('remake_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary),
        );

        await InteractionHelper.safeReply(interaction, {
            embeds: [createEmbed({
                title: `Remake server as ${theme.label}?`,
                description:
                    'This deletes **every channel and role** (including messages) and cannot be undone. ' +
                    'Members stay in the server but lose their roles.\n\nYou have 30 seconds to confirm.',
                color: 'warning',
            })],
            components: [row],
            flags: MessageFlags.Ephemeral,
        });

        const message = await interaction.fetchReply().catch(() => null);
        if (!message) return;

        let click;
        try {
            click = await message.awaitMessageComponent({
                componentType: ComponentType.Button,
                filter: (i) => i.user.id === interaction.user.id,
                time: 30_000,
            });
        } catch {
            await interaction.editReply({ content: 'Timed out. Nothing was changed.', embeds: [], components: [] }).catch(() => {});
            return;
        }

        if (click.customId !== 'remake_confirm') {
            await click.update({ content: 'Cancelled. Nothing was changed.', embeds: [], components: [] });
            return;
        }

        await click.update({ content: `Remaking the server as ${theme.label}...`, embeds: [], components: [] });
        logger.warn(`/remake ${themeKey} started in guild ${interaction.guild.id} by ${interaction.user.id}`);

        const { firstText, failures } = await remakeGuild(interaction.guild, theme, botMember);

        // The channel this command ran in is gone, so report in the new one.
        if (firstText) {
            const note = failures.length
                ? `\n\nCould not recreate or remove: ${failures.slice(0, 10).join(', ')}${failures.length > 10 ? ', ...' : ''}.`
                : '';
            await firstText.send({
                content: `<@${interaction.user.id}>`,
                embeds: [createEmbed({
                    title: 'Server remade',
                    description: `This server is now set up as **${theme.label}**.${note}`,
                    color: 'success',
                })],
            }).catch(() => {});
        }
    },
};
