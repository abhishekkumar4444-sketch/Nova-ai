import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Play } from 'lucide-react';
import {
  ANDROID_PART1_FILES,
  ROADMAP_UPGRADES,
  SETUP_STEPS,
  buildMarkdownExport,
} from '../data/androidPart1Files';
import { PART2_TEST_CASES } from '../data/part2TestCases';
import { processNovaCommand } from '../lib/commandProcessor';
import type { AndroidFileChangeStatus, NovaTask } from '../types/nova';

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const STATUS_TEXT: Record<AndroidFileChangeStatus, string> = {
  new: 'New',
  replaced: 'Replaced',
  unchanged: 'Unchanged',
};

const STATUS_CLASS: Record<AndroidFileChangeStatus, string> = {
  new: 'text-emerald-600 dark:text-emerald-400',
  replaced: 'text-amber-600 dark:text-amber-400',
  unchanged: 'text-slate-500 dark:text-slate-400',
};

export function AndroidCodeView() {
  const [selectedId, setSelectedId] = useState(ANDROID_PART1_FILES[1].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testResultsRan, setTestResultsRan] = useState(false);

  const activeFile =
    ANDROID_PART1_FILES.find((f) => f.id === selectedId) ?? ANDROID_PART1_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopiedId(activeFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleDownloadGuide = () => {
    downloadTextFile(
      'NOVA_Android_Part2_Upgrade_Guide.md',
      buildMarkdownExport(),
      'text/markdown;charset=utf-8',
    );
  };

  const liveTestResults = useMemo(() => {
    const sampleTasks: NovaTask[] = [
      { id: 'sample-1', title: 'Buy milk', completed: false, createdAt: Date.now() },
    ];
    return PART2_TEST_CASES.map((tc) => {
      const result = processNovaCommand(tc.phrase, tc.language, {
        tasks: sampleTasks,
        alarms: [],
        now: new Date(2026, 11, 26, 10, 0, 0),
      });
      return {
        ...tc,
        actualKind: result.kind,
        passed: result.kind === tc.expectedKind,
        successFlag: result.success,
        reply: result.reply,
      };
    });
  }, []);

  const passedCount = liveTestResults.filter((r) => r.passed).length;

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Part 2 upgrade · Kotlin · API 24–34 · Zero paid SDKs
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Android project files (Part 2)
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            Every file is clearly marked New, Replaced, or Unchanged so you can
            upgrade your existing Part 1 project without rebuilding. Wake-word
            detection and background recording are intentionally not enabled yet.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadGuide}
          className="min-h-[44px] px-5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Download Part 2 guide</span>
        </button>
      </section>

      {/* Code Explorer */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4">
          <p className="px-2 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            Files ({ANDROID_PART1_FILES.length})
          </p>
          <nav
            className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0"
            aria-label="Android project files"
          >
            {ANDROID_PART1_FILES.map((file) => {
              const active = file.id === activeFile.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setSelectedId(file.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-sm transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileCode2 className="w-4 h-4 shrink-0 opacity-75" />
                    <span className="truncate">{file.label}</span>
                  </span>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${STATUS_CLASS[file.changeStatus]}`}
                  >
                    {STATUS_TEXT[file.changeStatus]}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="lg:col-span-9 flex flex-col min-w-0">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                <span className={`font-sans font-semibold mr-2 ${STATUS_CLASS[activeFile.changeStatus]}`}>
                  {STATUS_TEXT[activeFile.changeStatus]}
                </span>
                {activeFile.path}
              </p>
              <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {activeFile.summary}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {copiedId === activeFile.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy code</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile(activeFile.label, activeFile.code)}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[440px] overflow-y-auto">
            <pre className="p-5 text-xs sm:text-[13px] leading-relaxed font-mono">
              <code>{activeFile.code}</code>
            </pre>
          </div>

          <div className="p-5 sm:p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Beginner explanation (Hinglish)
            </h2>
            <ul className="mt-3 space-y-2.5">
              {activeFile.explanations.map((item) => (
                <li
                  key={item.symbol}
                  className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                >
                  <span className="font-mono text-xs text-sky-700 dark:text-sky-400 mr-2">
                    {item.symbol}
                  </span>
                  {item.detail}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Live Hindi / Hinglish / English Phrase Test Suite */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Command logic test suite
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Live check against {PART2_TEST_CASES.length} Hindi, Hinglish, and English phrases ·{' '}
              <span className="font-mono tabular-nums">
                {passedCount}/{PART2_TEST_CASES.length}
              </span>{' '}
              matched
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTestResultsRan((v) => !v)}
            className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>{testResultsRan ? 'Hide results' : 'Show test results'}</span>
          </button>
        </div>

        {testResultsRan && (
          <div className="mt-5 overflow-x-auto border-t border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4 font-medium">Phrase</th>
                  <th className="py-3 pr-4 font-medium">Matched</th>
                  <th className="py-3 pr-4 font-medium">Status</th>
                  <th className="py-3 font-medium">Spoken reply</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {liveTestResults.map((row) => (
                  <tr key={row.id}>
                    <td className="py-3 pr-4 text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap">
                      {row.phrase}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.actualKind}
                    </td>
                    <td
                      className={`py-3 pr-4 text-xs font-semibold whitespace-nowrap ${
                        row.passed
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {row.passed ? 'Pass' : 'Fail'}
                    </td>
                    <td className="py-3 text-xs text-slate-600 dark:text-slate-400 max-w-md">
                      {row.reply}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Upgrade Instructions */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          How to apply Part 2 in Android Studio
        </h2>
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {SETUP_STEPS.map((step) => (
            <div
              key={step.title}
              className="pt-4 border-t border-slate-200 dark:border-slate-800"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {step.title}
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {step.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Roadmap */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Roadmap status
        </h2>
        <div className="mt-5 divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          {ROADMAP_UPGRADES.map((item) => (
            <div
              key={item.part}
              className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4"
            >
              <div className="sm:col-span-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.part}
                </p>
                <p
                  className={`text-xs ${
                    item.layer === 'Completed'
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.layer}
                </p>
              </div>
              <div className="sm:col-span-9">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {item.title}
                </p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
