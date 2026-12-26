import type {
  AssistantLanguage,
  CommandContext,
  CommandResult,
} from '../types/nova';
import {
  handleAlarmAndReminder,
  handleAppLaunch,
  handleGreeting,
  handleSensitiveAction,
  handleTasks,
  handleTimeAndDate,
  handleWakeWordNotice,
  handleWebAndSearch,
} from './commands/handlers';
import { normalizeCommand, pickReply } from './commands/normalizer';

/**
 * Modular Part 2 command router.
 * Preserves every Part 1 command (YouTube, Google, search, time, date) and adds
 * app launching, alarms/reminders, tasks, and confirmation for sensitive actions.
 */
export function processNovaCommand(
  rawInput: string,
  language: AssistantLanguage,
  context: CommandContext = { tasks: [], alarms: [] },
): CommandResult {
  const normalized = normalizeCommand(rawInput);
  const now = context.now ?? new Date();

  if (!normalized) {
    return {
      kind: 'help',
      success: false,
      reply: pickReply(language, {
        hinglish: 'Koi command sunai nahi di. Phir se boliye.',
        hindi: 'कोई कमांड सुनाई नहीं दी। कृपया फिर से बोलिए।',
        english: 'I did not hear a command. Please try again.',
      }),
    };
  }

  // Ordered priority pipeline (sensitive confirmations & wake-word honesty first)
  return (
    handleGreeting(normalized, language) ??
    handleWakeWordNotice(normalized, language) ??
    handleSensitiveAction(normalized, rawInput, language, context) ??
    handleTasks(normalized, language, context) ??
    handleAlarmAndReminder(normalized, language, { ...context, now }) ??
    handleWebAndSearch(normalized, rawInput, language) ??
    handleAppLaunch(normalized, language) ??
    handleTimeAndDate(normalized, language, now) ?? {
      kind: 'help',
      success: false,
      reply: pickReply(language, {
        hinglish:
          'Yeh command samajh nahi aayi. Try karein: "Remind me to study tomorrow at 6 PM", "Show my upcoming reminders", "Cancel my study reminder", ya "Calculator kholo".',
        hindi:
          'यह कमांड समझ नहीं आई। बोलिए: "कल सुबह 7 बजे मुझे उठने की याद दिलाना", "आने वाले रिमाइंडर बताओ", या "कैलकुलेटर खोलो"।',
        english:
          'I did not understand that command. Try “Remind me to study tomorrow at 6 PM”, “Show my upcoming reminders”, or “Cancel my study reminder”.',
      }),
    }
  );
}

export function shouldRouteToGemini(
  rawInput: string,
  localResult: CommandResult,
): boolean {
  return Boolean(rawInput.trim()) && localResult.kind === 'help' && !localResult.success;
}

export const QUICK_COMMANDS: Array<{ label: string; command: string }> = [
  { label: 'Study tomorrow 6 PM', command: 'Remind me to study tomorrow at 6 PM' },
  { label: 'Kal subah 7 baje uthna', command: 'Kal subah 7 baje mujhe uthne ki yaad dilana' },
  { label: 'Upcoming reminders', command: 'Show my upcoming reminders' },
  { label: 'Add task buy milk', command: 'Add task buy milk' },
  { label: 'YouTube kholo', command: 'YouTube kholo' },
  { label: 'Call Mummy', command: 'Mummy ko call lagao' },
  { label: 'Ask AI (Hinglish)', command: 'Photosynthesis simple Hinglish mein samjhao' },
  { label: 'Ask AI (Hindi)', command: 'भारत की राजधानी और दो खास बातें बताओ' },
];
