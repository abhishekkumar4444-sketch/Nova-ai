import type {
  AssistantLanguage,
  CommandContext,
  CommandResult,
} from '../../types/nova';
import { cleanLabelText, pickReply } from './normalizer';
import { parseSpokenTime } from './timeParser';

interface KnownApp {
  id: string;
  name: string;
  aliases: string[];
  packageName: string;
  androidIntent: string;
  webUrl?: string;
}

const KNOWN_APPS: KnownApp[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    aliases: ['youtube', 'you tube', 'यूट्यूब'],
    packageName: 'com.google.android.youtube',
    androidIntent: 'AppLauncher.openPackage(context, "com.google.android.youtube", "https://www.youtube.com")',
    webUrl: 'https://www.youtube.com',
  },
  {
    id: 'chrome',
    name: 'Chrome',
    aliases: ['chrome', 'google chrome', 'browser', 'क्रोम', 'ब्राउज़र'],
    packageName: 'com.android.chrome',
    androidIntent: 'AppLauncher.openPackage(context, "com.android.chrome", "https://www.google.com")',
    webUrl: 'https://www.google.com',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    aliases: ['whatsapp', 'whats app', 'wattsapp', 'व्हाट्सएप'],
    packageName: 'com.whatsapp',
    androidIntent: 'AppLauncher.openPackage(context, "com.whatsapp", null)',
    webUrl: 'https://web.whatsapp.com',
  },
  {
    id: 'calculator',
    name: 'Calculator',
    aliases: ['calculator', 'calc', 'calclator', 'कैलकुलेटर'],
    packageName: 'com.google.android.calculator',
    androidIntent: 'AppLauncher.openCalculator(context)',
  },
  {
    id: 'settings',
    name: 'Settings',
    aliases: ['settings', 'phone settings', 'सेटिंग्स', 'सेटिंग'],
    packageName: 'com.android.settings',
    androidIntent: 'startActivity(Intent(Settings.ACTION_SETTINGS))',
  },
  {
    id: 'camera',
    name: 'Camera',
    aliases: ['camera', 'cam', 'कैमरा'],
    packageName: 'com.android.camera',
    androidIntent: 'startActivity(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA))',
  },
  {
    id: 'clock',
    name: 'Clock',
    aliases: ['clock', 'alarms', 'क्लॉक', 'घड़ी'],
    packageName: 'com.google.android.deskclock',
    androidIntent: 'startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS))',
  },
  {
    id: 'maps',
    name: 'Google Maps',
    aliases: ['maps', 'google maps', 'मैप्स', 'नक्शा'],
    packageName: 'com.google.android.apps.maps',
    androidIntent: 'AppLauncher.openPackage(context, "com.google.android.apps.maps", "https://maps.google.com")',
    webUrl: 'https://maps.google.com',
  },
];

const LOCALE_MAP: Record<AssistantLanguage, string> = {
  'en-IN': 'en-IN',
  'hi-IN': 'hi-IN',
  'en-US': 'en-US',
};

export function handleGreeting(
  normalized: string,
  language: AssistantLanguage,
): CommandResult | null {
  if (!/^(hi|hello|hey|namaste|namaskar|good morning|good evening|हेलो|नमस्ते|हाय)$/.test(normalized)) {
    return null;
  }
  return {
    kind: 'greeting',
    success: true,
    reply: pickReply(language, {
      hinglish:
        'Namaste! Main NOVA hoon. Part 7 mein background wake-word integration, AudioSessionController aur Android 12–15 compatibility ready hain (offline model abhi required hai).',
      hindi:
        'नमस्ते! मैं नोवा हूँ। पार्ट 7 में बैकग्राउंड वेक-वर्ड इंटीग्रेशन और एंड्रॉइड 12–15 सुरक्षा तैयार है (ऑफ़लाइन मॉडल आवश्यक है)।',
      english:
        'Hello! I am NOVA. Part 7 integrates background wake-word handling, single-owner audio sessions, and Android 12–15 compatibility (offline model files still required).',
    }),
  };
}

export function handleWakeWordNotice(
  normalized: string,
  language: AssistantLanguage,
): CommandResult | null {
  if (!/(wake word|background listen|always listen|sunna band|बैकग्राउंड)/i.test(normalized)) {
    return null;
  }
  return {
    kind: 'upcoming',
    success: false,
    roadmapPart: 'Part 6–7',
    reply: pickReply(language, {
      hinglish:
        'Background wake-word service ready hai, lekin offline "Hey NOVA" model file abhi bundled nahi hai. Screen lock par NOVA safe notification fallback dikhata hai.',
      hindi:
        'बैकग्राउंड वेक-वर्ड सर्विस तैयार है, लेकिन ऑफ़लाइन "Hey NOVA" मॉडल फ़ाइल अभी शामिल नहीं है।',
      english:
        'The background wake-word service integration is ready, but the offline “Hey NOVA” model files are not bundled yet. On locked or minimized devices, NOVA uses a safe tap-to-speak notification fallback.',
    }),
  };
}

/**
 * Sensitive actions ALWAYS require explicit user confirmation before executing.
 */
export function handleSensitiveAction(
  normalized: string,
  rawInput: string,
  language: AssistantLanguage,
  context: CommandContext,
): CommandResult | null {
  // Phone call
  const callMatch = normalized.match(
    /(?:call\s+(.+)|phone\s+(?:lagao|karo)\s+(.+)|(.+?)\s+ko\s+(?:call|phone)\s+(?:lagao|karo)|(.+?)\s+को\s+(?:कॉल|फोन)\s*(?:लगाओ|करो)?)/i,
  );
  if (callMatch) {
    const target = cleanLabelText(
      callMatch[1] ?? callMatch[2] ?? callMatch[3] ?? callMatch[4] ?? '',
    );
    if (!target) {
      return {
        kind: 'sensitive_confirm',
        success: false,
        reply: pickReply(language, {
          hinglish: 'Kisko call karna hai? Naam ya number dubara boliye.',
          hindi: 'किसे कॉल करना है? कृपया नाम या नंबर बताइए।',
          english: 'Who would you like to call? Please say a name or number.',
        }),
      };
    }
    const isNumber = /^\+?[\d\s-]{6,}$/.test(target);
    return {
      kind: 'sensitive_confirm',
      success: true,
      androidIntent: `Intent(Intent.ACTION_DIAL, Uri.parse("tel:${isNumber ? target.replace(/[\s-]/g, '') : ''}"))`,
      confirmation: {
        actionType: 'call',
        title: `Confirm call to ${target}`,
        description:
          'Calling is a sensitive action. On Android, NOVA uses ACTION_DIAL so you confirm inside the dialer before calling.',
        confirmLabel: 'Confirm dial',
        androidSnippet: `Intent(Intent.ACTION_DIAL, Uri.parse("tel:${isNumber ? target.replace(/[\s-]/g, '') : ''}"))`,
        actionUrl: isNumber ? `tel:${target.replace(/[\s-]/g, '')}` : undefined,
      },
      reply: pickReply(language, {
        hinglish: `${target} ko call karne se pehle aapki confirmation chahiye. Neeche Confirm ya Cancel chuniye.`,
        hindi: `${target} को कॉल करने से पहले आपकी पुष्टि ज़रूरी है। नीचे Confirm या Cancel चुनिए।`,
        english: `Please confirm before starting a call to ${target}.`,
      }),
    };
  }

  // Send message / WhatsApp / SMS
  const msgMatch = normalized.match(
    /(?:send\s+(?:a\s+)?(?:whatsapp\s+|sms\s+)?message\s+to\s+(.+)|(.+?)\s+ko\s+(?:whatsapp\s+)?(?:message|msg)\s+(?:bhejo|karo|send karo)|(.+?)\s+को\s+(?:मैसेज|व्हाट्सएप मैसेज)\s*(?:भेजो|करो)?)/i,
  );
  if (msgMatch) {
    const recipient = cleanLabelText(msgMatch[1] ?? msgMatch[2] ?? msgMatch[3] ?? rawInput);
    return {
      kind: 'sensitive_confirm',
      success: true,
      androidIntent: 'Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:"))',
      confirmation: {
        actionType: 'message',
        title: `Confirm message to ${recipient}`,
        description:
          'Sending messages always requires explicit confirmation. NOVA will never send a message automatically without your approval.',
        confirmLabel: 'Approve message draft',
        androidSnippet: 'Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:"))',
      },
      reply: pickReply(language, {
        hinglish: `${recipient} ko message bhejne se pehle confirmation zaroori hai. Confirm par tap kijiye.`,
        hindi: `${recipient} को मैसेज भेजने से पहले आपकी पुष्टि ज़रूरी है।`,
        english: `Please confirm before preparing a message to ${recipient}.`,
      }),
    };
  }

  // Clear all tasks
  if (
    /(clear|delete|remove|saaf|hatao|मिटाओ|डिलीट).*(all\s+|saare\s+|sabhi\s+|सभी\s+|सारे\s+)?(tasks|todos|task list|टास्क)/i.test(
      normalized,
    )
  ) {
    if (context.tasks.length === 0) {
      return {
        kind: 'task_list',
        success: false,
        reply: pickReply(language, {
          hinglish: 'Aapki task list pehle se khali hai.',
          hindi: 'आपकी टास्क लिस्ट पहले से खाली है।',
          english: 'Your task list is already empty.',
        }),
      };
    }
    return {
      kind: 'sensitive_confirm',
      success: true,
      confirmation: {
        actionType: 'clear_tasks',
        title: `Delete all ${context.tasks.length} tasks?`,
        description:
          'This removes every locally saved task. Confirm only if you want to clear the entire list.',
        confirmLabel: 'Delete all tasks',
        androidSnippet: 'taskStore.clearAll()',
      },
      reply: pickReply(language, {
        hinglish: `Saare ${context.tasks.length} tasks delete karne se pehle confirm kijiye.`,
        hindi: `सभी ${context.tasks.length} टास्क हटाने से पहले पुष्टि कीजिए।`,
        english: `Please confirm before deleting all ${context.tasks.length} tasks.`,
      }),
    };
  }

  // Clear all alarms/reminders
  if (
    /(clear|delete|cancel|remove|hatao|डिलीट).*(all\s+|saare\s+|sabhi\s+|सभी\s+)(alarms|reminders|अलार्म|रिमाइंडर)/i.test(
      normalized,
    )
  ) {
    if (context.alarms.length === 0) {
      return {
        kind: 'alarm',
        success: false,
        reply: pickReply(language, {
          hinglish: 'Abhi koi alarm ya reminder save nahi hai.',
          hindi: 'अभी कोई अलार्म या रिमाइंडर सेव नहीं है।',
          english: 'There are no saved alarms or reminders to clear.',
        }),
      };
    }
    return {
      kind: 'sensitive_confirm',
      success: true,
      confirmation: {
        actionType: 'clear_alarms',
        title: `Remove all ${context.alarms.length} alarms & reminders?`,
        description: 'This cancels every scheduled AlarmManager reminder in NOVA.',
        confirmLabel: 'Remove all',
        androidSnippet: 'NovaReminders.cancelReminder(id)',
      },
      reply: pickReply(language, {
        hinglish: `Saare ${context.alarms.length} alarms aur reminders hatane ke liye confirm kijiye.`,
        hindi: `सभी ${context.alarms.length} अलार्म और रिमाइंडर हटाने की पुष्टि कीजिए।`,
        english: `Please confirm before removing all ${context.alarms.length} alarms and reminders.`,
      }),
    };
  }

  return null;
}

export function handleAlarmAndReminder(
  normalized: string,
  language: AssistantLanguage,
  context: CommandContext,
): CommandResult | null {
  const now = context.now ?? new Date();

  // 1) List upcoming reminders
  const isListReminders =
    /(show|list|read|view|batao|dikhao|बताओ|दिखाओ).*(upcoming\s+|my\s+|mere\s+|aane\s+wale\s+)?(reminders|alarms|रिमाइंडर|अलार्म)/i.test(
      normalized,
    ) ||
    /(reminders|alarms|रिमाइंडर|अलार्म).*(batao|dikhao|kya\s+hai|list|बताओ|दिखाओ)/i.test(
      normalized,
    ) ||
    /^(reminders|my reminders|upcoming reminders|mere reminders|रिमाइंडर)$/.test(
      normalized,
    );

  if (isListReminders) {
    const pending = context.alarms
      .filter((a) => !a.completed)
      .sort((a, b) => a.triggerAt - b.triggerAt);

    if (pending.length === 0) {
      return {
        kind: 'reminder_list',
        success: true,
        androidIntent: 'NovaReminders.getReminders()',
        reply: pickReply(language, {
          hinglish:
            'Abhi koi upcoming reminder nahi hai. Boliye: "Remind me to study tomorrow at 6 PM".',
          hindi:
            'अभी कोई आने वाला रिमाइंडर नहीं है। बोलिए: "कल सुबह 7 बजे उठने की याद दिलाना"।',
          english:
            'You have no upcoming reminders. Say “Remind me to study tomorrow at 6 PM”.',
        }),
      };
    }

    const summary = pending
      .slice(0, 4)
      .map((r) => `${r.label} (${r.timeDisplay})`)
      .join(', ');

    return {
      kind: 'reminder_list',
      success: true,
      androidIntent: 'NovaReminders.getReminders()',
      reply: pickReply(language, {
        hinglish: `Aapke ${pending.length} upcoming reminders hain: ${summary}.`,
        hindi: `आपके ${pending.length} आने वाले रिमाइंडर हैं: ${summary}।`,
        english: `You have ${pending.length} upcoming ${pending.length === 1 ? 'reminder' : 'reminders'}: ${summary}.`,
      }),
    };
  }

  // 2) Cancel specific reminder (e.g., "Cancel my study reminder", "Study reminder cancel karo")
  const cancelMatch = normalized.match(
    /(?:cancel|delete|remove)\s+(?:my\s+|the\s+)?(.+?)\s+(?:reminder|alarm)\b|(.+?)\s+(?:reminder|alarm)\s+(?:cancel|delete|remove|hatao|band)\s*(?:karo|kar do)?|(?:cancel|delete|remove)\s+(?:reminder|alarm)\s+(?:for\s+)?(.+)|(.+?)\s+(?:रिमाइंडर|अलार्म)\s+(?:कैंसल|रद्द|हटाओ|डिलीट)/i,
  );
  if (cancelMatch) {
    const query = cleanLabelText(
      cancelMatch[1] ?? cancelMatch[2] ?? cancelMatch[3] ?? cancelMatch[4] ?? '',
    );
    const pending = context.alarms.filter((a) => !a.completed);
    const matched = query
      ? pending.find((r) => r.label.toLowerCase().includes(query.toLowerCase()))
      : undefined;

    if (!matched) {
      return {
        kind: 'reminder_cancel',
        success: false,
        reply: pickReply(language, {
          hinglish: query
            ? `"${query}" naam ka koi upcoming reminder nahi mila. "Show my upcoming reminders" bolkar list dekhein.`
            : 'Kaun sa reminder cancel karna hai? Jaise: "Cancel my study reminder".',
          hindi: query
            ? `"${query}" नाम का कोई रिमाइंडर नहीं मिला।`
            : 'कौन सा रिमाइंडर हटाना है? जैसे: "Cancel my study reminder"।',
          english: query
            ? `I could not find an upcoming reminder matching “${query}”.`
            : 'Which reminder should I cancel? For example: “Cancel my study reminder”.',
        }),
      };
    }

    return {
      kind: 'reminder_cancel',
      success: true,
      cancelReminderId: matched.id,
      androidIntent: `NovaReminders.cancelReminder({ id: "${matched.id}", alarmId: ${matched.alarmId ?? 0} })`,
      reply: pickReply(language, {
        hinglish: `"${matched.label}" (${matched.timeDisplay}) ka reminder cancel kar diya gaya hai.`,
        hindi: `"${matched.label}" (${matched.timeDisplay}) का रिमाइंडर रद्द कर दिया गया है।`,
        english: `Cancelled reminder “${matched.label}” scheduled for ${matched.timeDisplay}.`,
      }),
    };
  }

  // 3) Schedule alarm / reminder
  const isAlarm = /\b(alarm|jago|utha|अलार्म)\b/i.test(normalized);
  const isReminder = /\b(reminder|remind|yaad dila|yaad dilana|yaad rakh|ki yaad|रिमाइंडर|याद दिला|याद रखना)\b/i.test(
    normalized,
  );

  if (!isAlarm && !isReminder) return null;

  const parsed = parseSpokenTime(normalized, language, now);
  if (!parsed) {
    return {
      kind: isAlarm ? 'alarm' : 'reminder',
      success: false,
      reply: pickReply(language, {
        hinglish: isAlarm
          ? 'Alarm ka time samajh nahi aaya. Aise boliye: "Kal subah 7 baje alarm lagao".'
          : 'Reminder ka time bataiye. Aise boliye: "Remind me to study tomorrow at 6 PM".',
        hindi: isAlarm
          ? 'अलार्म का समय समझ नहीं आया। ऐसे बोलिए: "कल सुबह 7 बजे अलार्म लगाओ"। '
          : 'रिमाइंडर का समय बताइए। ऐसे बोलिए: "कल सुबह 7 बजे मुझे उठने की याद दिलाना"।',
        english: isAlarm
          ? 'Please include a valid time, for example: “Set an alarm for 7 am tomorrow”.'
          : 'Please include a valid time, for example: “Remind me to study tomorrow at 6 PM”.',
      }),
    };
  }

  if (parsed.error === 'past') {
    return {
      kind: isAlarm ? 'alarm' : 'reminder',
      success: false,
      reply: pickReply(language, {
        hinglish:
          'Yeh time nikal chuka hai. Kripya future date ya time bataiye.',
        hindi:
          'यह समय बीत चुका है। कृपया आने वाला समय बताइए।',
        english:
          'That time is in the past. Please choose a future date and time.',
      }),
    };
  }

  if (parsed.error === 'invalid') {
    return {
      kind: isAlarm ? 'alarm' : 'reminder',
      success: false,
      reply: pickReply(language, {
        hinglish:
          'Yeh time valid nahi hai. Sahi clock time boliye, jaise 7:30 AM ya shaam 6 baje.',
        hindi:
          'यह समय सही नहीं है। कृपया सही समय बोलिए, जैसे सुबह 7:30 बजे।',
        english:
          'That time is invalid. Please say a valid time such as 6 PM or 7:30 AM.',
      }),
    };
  }

  let label = parsed.remainingText
    .replace(
      /\b(set|an|a|for|to|me|my|mujhe|alarm|reminder|remind|lagao|laga do|set karo|karo|yaad|dilana|dila dena|dila|rakhna|batao|pe|par|ko|ki|ka|ke|on|the|please)\b/gi,
      ' ',
    )
    .replace(/अलार्म|लगाओ|रिमाइंडर|याद|दिलाना|दिला|को|का|की|के|मुझे/g, ' ');
  label = cleanLabelText(label);

  if (!label) {
    label = isAlarm ? 'NOVA Alarm' : 'Reminder';
  } else {
    label = label.charAt(0).toUpperCase() + label.slice(1);
  }

  const androidIntent = `NovaReminders.scheduleReminder({ title: "${label}", type: "${isAlarm ? 'alarm' : 'reminder'}", triggerAt: ${parsed.triggerAt} })`;

  return {
    kind: isAlarm ? 'alarm' : 'reminder',
    success: true,
    androidIntent,
    addAlarm: {
      type: isAlarm ? 'alarm' : 'reminder',
      label,
      timeDisplay: parsed.timeDisplay,
      triggerAt: parsed.triggerAt,
      completed: false,
      snoozedCount: 0,
    },
    reply: isAlarm
      ? pickReply(language, {
          hinglish: `Confirm: "${label}" alarm ${parsed.timeDisplay} ke liye schedule ho raha hai.`,
          hindi: `पुष्टि: "${label}" अलार्म ${parsed.timeDisplay} के लिए सेट हो रहा है।`,
          english: `Scheduled alarm “${label}” for ${parsed.timeDisplay}.`,
        })
      : pickReply(language, {
          hinglish: `Confirm: "${label}" reminder ${parsed.timeDisplay} ke liye set ho gaya hai.`,
          hindi: `पुष्टि: "${label}" रिमाइंडर ${parsed.timeDisplay} के लिए सेट हो गया है।`,
          english: `Confirmed reminder “${label}” for ${parsed.timeDisplay}.`,
        }),
  };
}

export function handleTasks(
  normalized: string,
  language: AssistantLanguage,
  context: CommandContext,
): CommandResult | null {
  // List tasks (supports English verb-first AND Hindi/Hinglish verb-last word order)
  const isList =
    /(show|list|read|batao|dikhao|kya hai|bataye|बताओ|दिखाओ|क्या हैं).*(tasks|todos|task|to do|टास्क)/i.test(
      normalized,
    ) ||
    /(tasks|todos|task list|टास्क).*(batao|dikhao|padho|kya hai|bataye|बताओ|दिखाओ|पढ़ो|क्या हैं)/i.test(
      normalized,
    ) ||
    /^(tasks|my tasks|aaj ke tasks|task list|मेरे टास्क|आज के टास्क)$/.test(normalized);

  if (isList) {
    const pending = context.tasks.filter((t) => !t.completed);
    if (pending.length === 0) {
      return {
        kind: 'task_list',
        success: true,
        androidIntent: 'taskStore.listPending()',
        reply: pickReply(language, {
          hinglish:
            context.tasks.length === 0
              ? 'Abhi koi task nahi hai. Boliye: "Add task buy milk" ya "Task add karo video edit".'
              : 'Badhiya! Aapke saare tasks complete ho chuke hain.',
          hindi:
            context.tasks.length === 0
              ? 'अभी कोई टास्क नहीं है। बोलिए: "टास्क जोड़ो दूध लाना"। '
              : 'बहुत अच्छे! आपके सभी टास्क पूरे हो चुके हैं।',
          english:
            context.tasks.length === 0
              ? 'You have no tasks yet. Say “Add task buy milk” to create one.'
              : 'All of your tasks are completed.',
        }),
      };
    }

    const summary = pending
      .slice(0, 5)
      .map((t, idx) => `${idx + 1}. ${t.title}`)
      .join(', ');

    return {
      kind: 'task_list',
      success: true,
      androidIntent: 'taskStore.listPending()',
      reply: pickReply(language, {
        hinglish: `Aapke ${pending.length} pending tasks hain: ${summary}.`,
        hindi: `आपके ${pending.length} बाकी टास्क हैं: ${summary}।`,
        english: `You have ${pending.length} pending ${pending.length === 1 ? 'task' : 'tasks'}: ${summary}.`,
      }),
    };
  }

  // Complete task
  const completeMatch = normalized.match(
    /(?:complete|finish|done|mark\s+(?:done|complete))\s+(?:task\s+)?(.+)|(?:task\s+)(.+?)\s+(?:complete|done|ho gaya|khatam|poora)\s*(?:karo|kar do|hai)?|(?:टास्क\s+)(.+?)\s+(?:पूरा|खत्म|कम्प्लीट)/i,
  );
  if (completeMatch) {
    const query = cleanLabelText(
      completeMatch[1] ?? completeMatch[2] ?? completeMatch[3] ?? '',
    );
    const pending = context.tasks.filter((t) => !t.completed);
    if (pending.length === 0) {
      return {
        kind: 'task_complete',
        success: false,
        reply: pickReply(language, {
          hinglish: 'Complete karne ke liye koi pending task nahi mila.',
          hindi: 'पूरा करने के लिए कोई बाकी टास्क नहीं मिला।',
          english: 'There are no pending tasks to complete.',
        }),
      };
    }

    const numberMatch = query.match(/^(\d+)$/);
    const matched = numberMatch
      ? pending[Number(numberMatch[1]) - 1]
      : pending.find((t) => t.title.toLowerCase().includes(query.toLowerCase()));

    if (!matched) {
      return {
        kind: 'task_complete',
        success: false,
        reply: pickReply(language, {
          hinglish: `"${query}" naam ka task list mein nahi mila. "Aaj ke tasks batao" bolkar list dekhein.`,
          hindi: `"${query}" नाम का टास्क नहीं मिला। पहले टास्क लिस्ट देखें।`,
          english: `I could not find a pending task matching “${query}”.`,
        }),
      };
    }

    return {
      kind: 'task_complete',
      success: true,
      completeTaskId: matched.id,
      androidIntent: `taskStore.markCompleted("${matched.id}")`,
      reply: pickReply(language, {
        hinglish: `Task "${matched.title}" complete mark kar diya gaya hai.`,
        hindi: `टास्क "${matched.title}" पूरा मार्क कर दिया गया है।`,
        english: `Marked “${matched.title}” as completed.`,
      }),
    };
  }

  // Add task
  const addMatch = normalized.match(
    /(?:add|create|new|make)\s+(?:a\s+)?(?:to[\s-]?do\s+)?task\s+(.+)|(?:task|todo|to-do)\s+(?:add|banao|create|likho|jodo)\s*(?:karo)?\s*(.+)|(?:naya\s+task\s+)(.+)|(?:टास्क\s+(?:जोड़ो|बनाओ|लिखो)\s+)(.+)/i,
  );
  if (addMatch) {
    const title = cleanLabelText(
      addMatch[1] ?? addMatch[2] ?? addMatch[3] ?? addMatch[4] ?? '',
    );
    if (!title) {
      return {
        kind: 'task_add',
        success: false,
        reply: pickReply(language, {
          hinglish: 'Task ka naam nahi mila. Aise boliye: "Add task buy milk".',
          hindi: 'टास्क का नाम नहीं मिला। ऐसे बोलिए: "टास्क जोड़ो दूध लाना"।',
          english: 'Please say a task title, for example: “Add task buy milk”.',
        }),
      };
    }

    const formatted = title.charAt(0).toUpperCase() + title.slice(1);
    return {
      kind: 'task_add',
      success: true,
      addTask: { title: formatted },
      androidIntent: `taskStore.addTask("${formatted}")`,
      reply: pickReply(language, {
        hinglish: `Task "${formatted}" aapki list mein add ho gaya hai.`,
        hindi: `टास्क "${formatted}" आपकी लिस्ट में जोड़ दिया गया है।`,
        english: `Added task “${formatted}”.`,
      }),
    };
  }

  return null;
}

export function handleAppLaunch(
  normalized: string,
  language: AssistantLanguage,
): CommandResult | null {
  const matchedApp = KNOWN_APPS.find((app) =>
    app.aliases.some((alias) => normalized.includes(alias)),
  );
  const hasOpenVerb =
    /\b(open|launch|start|kholo|khol|chalao|chala do)\b|खोलो|खोल|चलाओ/i.test(
      normalized,
    );

  if (!matchedApp) return null;
  if (!hasOpenVerb && normalized !== matchedApp.id && !matchedApp.aliases.includes(normalized)) {
    return null;
  }

  if (matchedApp.webUrl) {
    return {
      kind: matchedApp.id === 'youtube' ? 'open_url' : 'open_app',
      success: true,
      actionLabel: `Open ${matchedApp.name}`,
      actionUrl: matchedApp.webUrl,
      androidIntent: matchedApp.androidIntent,
      reply: pickReply(language, {
        hinglish: `${matchedApp.name} ready hai. Button par tap karke open kijiye.`,
        hindi: `${matchedApp.name} तैयार है। बटन दबाकर खोलिए।`,
        english: `${matchedApp.name} is ready. Tap the button below to open it.`,
      }),
    };
  }

  return {
    kind: 'open_app',
    success: true,
    androidIntent: matchedApp.androidIntent,
    roadmapPart: 'Native Android App',
    reply: pickReply(language, {
      hinglish: `${matchedApp.name} launch command tayar hai. Native Android app mein yeh PackageManager / permitted Intent se seedha open hoga.`,
      hindi: `${matchedApp.name} खोलने का कमांड तैयार है। नेटिव एंड्रॉइड ऐप में यह सीधे खुल जाएगा।`,
      english: `${matchedApp.name} launch intent is mapped. Browsers cannot open system apps directly, so this runs natively in Android.`,
    }),
  };
}

export function handleWebAndSearch(
  normalized: string,
  rawInput: string,
  language: AssistantLanguage,
): CommandResult | null {
  const trimmed = rawInput.trim();
  const patterns = [
    /(?:google\s+(?:par|pe)\s+)(.+?)(?:\s+(?:search|dhundho|khojo)\s*(?:karo|kijiye)?)$/i,
    /(?:internet\s+(?:par|pe)\s+)(.+?)(?:\s+(?:search|ke baare mein search)\s*(?:karo)?)$/i,
    /(?:search\s+(?:for\s+|on\s+google\s+)?)(.+)$/i,
    /^(?:गूगल पर\s+)(.+?)(?:\s+सर्च करो)?$/i,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    const q = cleanLabelText(match?.[1] ?? '');
    if (q) {
      const encoded = encodeURIComponent(q);
      return {
        kind: 'open_url',
        success: true,
        actionLabel: `Search "${q}"`,
        actionUrl: `https://www.google.com/search?q=${encoded}`,
        androidIntent: `AppLauncher.openUrl(context, "https://www.google.com/search?q=${encoded}")`,
        reply: pickReply(language, {
          hinglish: `"${q}" ke liye Google search ready hai.`,
          hindi: `"${q}" के लिए गूगल सर्च तैयार है।`,
          english: `Google search for “${q}” is ready.`,
        }),
      };
    }
  }

  if (normalized.includes('google') || normalized.includes('गूगल')) {
    return {
      kind: 'open_url',
      success: true,
      actionLabel: 'Open Google',
      actionUrl: 'https://www.google.com',
      androidIntent: 'AppLauncher.openUrl(context, "https://www.google.com")',
      reply: pickReply(language, {
        hinglish: 'Google ready hai. Button par tap karke browser mein kholiye.',
        hindi: 'गूगल तैयार है। बटन दबाकर खोलिए।',
        english: 'Google is ready. Tap the button below to open it.',
      }),
    };
  }

  return null;
}

export function handleTimeAndDate(
  normalized: string,
  language: AssistantLanguage,
  now: Date,
): CommandResult | null {
  if (
    /\b(time|samay|waqt|kitne baje|baje hai)\b/i.test(normalized) ||
    normalized.includes('टाइम') ||
    normalized.includes('समय') ||
    normalized.includes('वक्त') ||
    normalized.includes('कितने बजे')
  ) {
    const display = now.toLocaleTimeString(LOCALE_MAP[language], {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return {
      kind: 'time',
      success: true,
      androidIntent: 'SimpleDateFormat("hh:mm a", Locale("en", "IN")).format(Date())',
      reply: pickReply(language, {
        hinglish: `Abhi time ${display} hua hai.`,
        hindi: `अभी ${display} हुए हैं।`,
        english: `The current time is ${display}.`,
      }),
    };
  }

  if (
    /\b(date|tareekh|tarikh|din|day|aaj kya hai|today)\b/i.test(normalized) ||
    normalized.includes('तारीख') ||
    normalized.includes('दिनांक')
  ) {
    const display = now.toLocaleDateString(LOCALE_MAP[language], {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return {
      kind: 'date',
      success: true,
      androidIntent:
        'SimpleDateFormat("EEEE, d MMMM yyyy", Locale("en", "IN")).format(Date())',
      reply: pickReply(language, {
        hinglish: `Aaj ki date ${display} hai.`,
        hindi: `आज ${display} है।`,
        english: `Today is ${display}.`,
      }),
    };
  }

  return null;
}
