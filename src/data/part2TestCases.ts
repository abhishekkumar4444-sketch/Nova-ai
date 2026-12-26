import type { AssistantLanguage, CommandKind } from '../types/nova';

export interface CommandTestCase {
  id: string;
  phrase: string;
  language: AssistantLanguage;
  expectedKind: CommandKind;
  note: string;
}

export const PART2_TEST_CASES: CommandTestCase[] = [
  {
    id: 't1',
    phrase: 'YouTube kholo',
    language: 'en-IN',
    expectedKind: 'open_url',
    note: 'Preserved Part 1 command',
  },
  {
    id: 't2',
    phrase: 'Calculator kholo',
    language: 'en-IN',
    expectedKind: 'open_app',
    note: 'Permitted app launch intent',
  },
  {
    id: 't3',
    phrase: 'यूट्यूब खोलो',
    language: 'hi-IN',
    expectedKind: 'open_url',
    note: 'Devanagari script matching',
  },
  {
    id: 't4',
    phrase: 'Google par Kotlin coroutines search karo',
    language: 'en-IN',
    expectedKind: 'open_url',
    note: 'Hinglish web search extraction',
  },
  {
    id: 't5',
    phrase: 'Kal subah 7 baje alarm lagao',
    language: 'en-IN',
    expectedKind: 'alarm',
    note: 'Hindi day + day-part time parser',
  },
  {
    id: 't6',
    phrase: 'Shaam 5 baje video upload yaad dilana',
    language: 'en-IN',
    expectedKind: 'reminder',
    note: 'Evening reminder + label extraction',
  },
  {
    id: 't7',
    phrase: 'Remind me in 15 minutes to drink water',
    language: 'en-US',
    expectedKind: 'reminder',
    note: 'Relative duration parser',
  },
  {
    id: 't8',
    phrase: 'Alarm lagao',
    language: 'en-IN',
    expectedKind: 'alarm',
    note: 'Failure reply when time is missing',
  },
  {
    id: 't9',
    phrase: 'Add task buy milk',
    language: 'en-US',
    expectedKind: 'task_add',
    note: 'Task creation',
  },
  {
    id: 't10',
    phrase: 'Aaj ke tasks batao',
    language: 'en-IN',
    expectedKind: 'task_list',
    note: 'Task listing',
  },
  {
    id: 't11',
    phrase: 'Complete task buy milk',
    language: 'en-US',
    expectedKind: 'task_complete',
    note: 'Task completion matching',
  },
  {
    id: 't12',
    phrase: 'Mummy ko call lagao',
    language: 'en-IN',
    expectedKind: 'sensitive_confirm',
    note: 'Requires user confirmation before dialing',
  },
  {
    id: 't13',
    phrase: 'Rahul ko whatsapp message bhejo',
    language: 'en-IN',
    expectedKind: 'sensitive_confirm',
    note: 'Requires user confirmation before message draft',
  },
  {
    id: 't14',
    phrase: 'Hey NOVA wake word chalu karo',
    language: 'en-IN',
    expectedKind: 'upcoming',
    note: 'Honest notice: wake word not active yet',
  },
];
