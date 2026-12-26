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
    handleAlarmAndReminder(normalized, language, now) ??
    handleWebAndSearch(normalized, rawInput, language) ??
    handleAppLaunch(normalized, language) ??
    handleTimeAndDate(normalized, language, now) ?? {
      kind: 'help',
      success: false,
      reply: pickReply(language, {
        hinglish:
          'Yeh command samajh nahi aayi. Try karein: "Calculator kholo", "Kal subah 7 baje alarm lagao", "Add task buy milk", "Aaj ke tasks batao", ya "Call mummy".',
        hindi:
          'यह कमांड समझ नहीं आई। बोलिए: "कैलकुलेटर खोलो", "कल सुबह 7 बजे अलार्म लगाओ", "टास्क जोड़ो दूध लाना", या "आज के टास्क बताओ"।',
        english:
          'I did not understand that command. Try “Open Calculator”, “Set alarm for 7 am”, “Add task buy milk”, “Show my tasks”, or “Call Mom”.',
      }),
    }
  );
}

export const QUICK_COMMANDS: Array<{ label: string; command: string }> = [
  { label: 'YouTube kholo', command: 'YouTube kholo' },
  { label: 'Calculator kholo', command: 'Calculator kholo' },
  { label: 'Kal subah 7 baje alarm', command: 'Kal subah 7 baje alarm lagao' },
  { label: 'Shaam 5 baje reminder', command: 'Shaam 5 baje video upload yaad dilana' },
  { label: 'Add task buy milk', command: 'Add task buy milk' },
  { label: 'Aaj ke tasks batao', command: 'Aaj ke tasks batao' },
  { label: 'Call Mummy', command: 'Mummy ko call lagao' },
];
