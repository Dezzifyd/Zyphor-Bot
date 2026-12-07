import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

// Re-running the previous command is handled in events/interactionCreate.js,
// which swaps this interaction for your last one. This only runs when there is
// nothing to redo.
export default {
    data: new SlashCommandBuilder()
        .setName('redo')
        .setDescription('Run your last command again with the same options')
        .setDMPermission(false),

    async execute(interaction) {
        await InteractionHelper.safeReply(interaction, {
            embeds: [createEmbed({
                title: 'Nothing to Redo',
                description: 'You have not run a command since the bot last started.',
                color: 'info',
            })],
            flags: MessageFlags.Ephemeral,
        });
    },
};
