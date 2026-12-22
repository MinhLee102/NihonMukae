"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, Flag, X } from "lucide-react";
import { FormattedText } from "@/components/jlpt/FormattedText";
import { SplitPane } from "@/components/jlpt/SplitPane";
import { ListeningAudio, type AudioMode } from "@/components/jlpt/ListeningAudio";
import { resolveMediaUrl } from "@/lib/media";
import { useStoredToggle } from "@/components/jlpt/useStoredToggle";
import { SECTION_LABELS, type GroupViewDto, type Section } from "@/lib/api/jlpt";

export interface PanelQuestion {
  position: number;
  total: number;
  section?: Section;
  typeName?: string;
  typeCode?: string;
  question: string;
  options: string[];
  audioUrl?: string;
  selected?: string;
  /** Set when the answer may be shown: after submit, or right after answering in instant mode. */
  correctAnswer?: string;
  explanation?: string;
  /** Listening script, shown once the answer is revealed. */
  transcript?: string;
  mondaiNo?: number;
  instructionJa?: string;
  instructionVi?: string;
}

const LETTERS = ["A", "B", "C", "D"];

/** "Xem transcript" button that opens a rounded box under the explanation. Without a script it invites a contribution. */
function TranscriptBlock({
  transcript,
  onContribute,
  defaultOpen,
}: {
  transcript?: string;
  onContribute?: () => void;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!transcript) {
    return onContribute ? (
      <div className="mt-4 flex items-center gap-3 text-xs text-neutral-400">
        <span>Câu nghe này chưa có transcript.</span>
        <button type="button" onClick={onContribute} className="underline underline-offset-2 hover:text-neutral-700">
          Đóng góp transcript
        </button>
      </div>
    ) : null;
  }
  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-full border border-black/10 bg-white px-4 py-1.5 text-xs text-neutral-600 transition hover:border-black/30"
      >
        {open ? "Ẩn transcript" : "Xem transcript"}
      </button>
      {open && (
        <div className="mt-3 rounded-2xl border border-black/10 bg-white px-5 py-4">
          <p className="text-[10px] font-semibold tracking-widest text-neutral-500">TRANSCRIPT</p>
          <div className="mt-1.5 text-[15px] leading-7 text-neutral-800">
            <FormattedText text={transcript} />
          </div>
        </div>
      )}
    </div>
  );
}

function AudioBlock({ url, isListening, mode }: { url?: string; isListening: boolean; mode: AudioMode }) {
  if (url) return <ListeningAudio url={url} mode={mode} />;
  if (isListening) {
    return (
      <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-700">
        Câu này chưa có audio. Phần văn bản bên dưới là bản thay thế.
      </p>
    );
  }
  return null;
}

/** Underscore runs in an instruction (＿＿＿) are drawn as blank lines, like the printed paper. */
function InstructionText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(＿+)/).map((part, i) =>
        part.startsWith("＿") ? (
          <span
            key={i}
            aria-hidden="true"
            className="inline-block border-b border-neutral-900 align-baseline"
            style={{ width: `${Math.max(part.length, 2) * 0.9}em`, height: "1em" }}
          />
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

const LISTEN_PLACEHOLDER = /^\s*質問を聞いてください[。.]?\s*$/;

/** Drops a line that only says 質問を聞いてください。 (listening questions carry it as a placeholder). */
function stripListenPlaceholder(text: string): string {
  return text
    .split("\n")
    .filter((line) => !LISTEN_PLACEHOLDER.test(line))
    .join("\n")
    .trim();
}

/**
 * "問題 N" with a rule under it, then the instruction shared by every question of the type.
 * It folds down to one line to give the question more room; the choice is remembered.
 */
function InstructionHeader({ no, ja, vi }: { no?: number; ja: string; vi?: string }) {
  const [open, toggle] = useStoredToggle("jlpt:instruction");
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <div className={`shrink-0 border-b border-black/5 px-4 sm:px-6 ${open ? "pb-3 pt-4" : "py-2"}`}>
      <div className="mx-auto max-w-5xl">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          title={open ? "Thu gọn hướng dẫn" : "Mở hướng dẫn"}
          className={`flex w-full items-center gap-2 text-left text-neutral-900 ${
            open && no !== undefined ? "border-b-2 border-neutral-900 pb-0.5" : ""
          }`}
        >
          <span className="shrink-0 text-lg font-medium">{no !== undefined ? `問題${no}` : "Hướng dẫn"}</span>
          {!open && (
            <span className="min-w-0 flex-1 truncate text-sm text-neutral-500">
              <InstructionText text={ja} />
            </span>
          )}
          <Icon size={16} className="ml-auto shrink-0 text-neutral-400" />
        </button>
        {open && (
          <>
            <p className="mt-2.5 text-base font-medium leading-7 text-neutral-900">
              <InstructionText text={ja} />
            </p>
            {vi && <p className="mt-1 text-xs text-neutral-500">{vi}</p>}
          </>
        )}
      </div>
    </div>
  );
}

function GroupContent({ group, audioMode }: { group: GroupViewDto; audioMode: AudioMode }) {
  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      {group.title && <p className="text-xs font-semibold tracking-wide text-neutral-400">{group.title}</p>}
      {group.audioUrl && <AudioBlock url={group.audioUrl} isListening mode={audioMode} />}
      {group.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolveMediaUrl(group.imageUrl)} alt="" className="max-h-80 w-full rounded-xl object-contain" />
      )}
      {group.passage && (
        <div className="rounded-2xl border border-black/5 bg-white p-5 text-[15px] leading-8 text-neutral-800">
          <FormattedText text={group.passage} />
        </div>
      )}
    </div>
  );
}

/**
 * One question with its options. A question that belongs to a group (reading passage, shared audio)
 * is shown in a draggable split: the passage on the left, the question on the right.
 */
export function QuestionPanel({
  question,
  group,
  splitKey,
  onSelect,
  disabled,
  flagged,
  onToggleFlag,
  onReport,
  onSaveToShelf,
  onContributeTranscript,
  footer,
  audioMode = "free",
  sectionAudio = false,
  transcriptOpen = false,
}: {
  question: PanelQuestion;
  group?: GroupViewDto;
  splitKey: string;
  onSelect?: (letter: string) => void;
  disabled?: boolean;
  flagged?: boolean;
  onToggleFlag?: () => void;
  /** Opens the feedback form for this question. */
  onReport?: () => void;
  /** Saves this question to My Shelf (result page only). */
  onSaveToShelf?: () => void;
  /** Lets a learner propose a transcript when the question has none (result page, listening only). */
  onContributeTranscript?: () => void;
  footer?: ReactNode;
  /** exam: audio plays once with no controls. free: normal player. */
  audioMode?: AudioMode;
  /** The whole listening section has one recording (player shown above), so no per-question audio is expected. */
  sectionAudio?: boolean;
  /** Shows the transcript together with the answer instead of behind the button (instant feedback mode). */
  transcriptOpen?: boolean;
}) {
  const revealed = question.correctAnswer !== undefined;
  const sectionLabel = question.section ? SECTION_LABELS[question.section].vi : "";
  const isListening = question.section === "chokai";
  // When every answer is a picture, lay them out as a 2 column grid like the printed paper
  // The instruction above already says "listen to the question first", so the placeholder line is dropped
  const promptText = isListening && question.instructionJa ? stripListenPlaceholder(question.question) : question.question;
  const imageOptions = question.options.length > 0 && question.options.every((o) => /^\s*\[\[img:[^\]]+\]\]\s*$/.test(o));

  // A new question starts at its top; the passage only rewinds when the passage itself changes
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current?.querySelectorAll<HTMLElement>('[data-scroll="right"]').forEach((el) => (el.scrollTop = 0));
  }, [question.position]);
  useEffect(() => {
    rootRef.current?.querySelectorAll<HTMLElement>('[data-scroll="left"]').forEach((el) => (el.scrollTop = 0));
  }, [group?.id]);

  const body = (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-4 py-4 sm:px-6 sm:py-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-2">
        <div className="mr-auto">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-400">
            {sectionLabel}
            {question.typeName ? ` · ${question.typeName}` : ""}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Câu {question.position} / {question.total}
          </p>
        </div>
        {onSaveToShelf && (
          <button
            type="button"
            onClick={onSaveToShelf}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-xs text-neutral-500 transition hover:border-black/30"
          >
            Lưu vào My Shelf
          </button>
        )}
        {onReport && (
          <button
            type="button"
            onClick={onReport}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-xs text-neutral-500 transition hover:border-black/30"
          >
            Báo lỗi
          </button>
        )}
        {onToggleFlag && (
          <button
            type="button"
            onClick={onToggleFlag}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs transition ${
              flagged
                ? "border-amber-300 bg-amber-50 text-amber-700"
                : "border-black/10 bg-white text-neutral-500 hover:border-black/30"
            }`}
          >
            <Flag size={12} />
            Đánh dấu
          </button>
        )}
      </div>

      {!group?.audioUrl && <AudioBlock url={question.audioUrl} isListening={isListening && !question.audioUrl && !sectionAudio} mode={audioMode} />}

      {promptText && (
        <div className="mb-6 text-lg font-semibold leading-8 text-neutral-900">
          <FormattedText text={promptText} />
        </div>
      )}

      <div
        className={imageOptions ? "" : "flex flex-col gap-3"}
        style={imageOptions ? { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 } : undefined}
      >
        {question.options.map((option, i) => {
          const letter = LETTERS[i];
          const isSelected = question.selected === letter;
          const isCorrect = revealed && question.correctAnswer === letter;
          const isWrong = revealed && isSelected && !isCorrect;
          let style = "border-black/5 bg-white hover:border-black/25";
          if (isCorrect) style = "border-emerald-400 bg-emerald-50";
          else if (isWrong) style = "border-red-300 bg-red-50";
          else if (isSelected) style = "border-neutral-900 bg-white shadow-sm";
          return (
            <button
              key={letter}
              type="button"
              disabled={disabled}
              onClick={() => onSelect?.(letter)}
              aria-pressed={isSelected}
              className={`flex items-center gap-4 rounded-2xl border px-5 py-4 text-left transition disabled:cursor-default ${style}`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
                  isSelected && !revealed ? "bg-neutral-900 text-white" : "bg-[#EFEBE2] text-neutral-500"
                }`}
              >
                {i + 1}
              </span>
              <span
                className={`min-w-0 flex-1 text-[15px] text-neutral-900 ${imageOptions ? "[&_img]:mx-auto [&_img]:max-h-44" : ""}`}
              >
                <FormattedText text={option} />
              </span>
              {isCorrect && <Check size={18} className="shrink-0 text-emerald-600" />}
              {isWrong && <X size={18} className="shrink-0 text-red-500" />}
            </button>
          );
        })}
      </div>

      {revealed && question.explanation && (
        <div className="mt-5 rounded-2xl border border-sky-100 bg-sky-50 px-5 py-4">
          <p className="text-[10px] font-semibold tracking-widest text-sky-600">GIẢI THÍCH</p>
          <p className="mt-1.5 text-sm leading-6 text-sky-900">
            <FormattedText text={question.explanation} />
          </p>
        </div>
      )}
      {revealed && isListening && (
        <TranscriptBlock
          key={question.position}
          transcript={question.transcript}
          onContribute={onContributeTranscript}
          defaultOpen={transcriptOpen}
        />
      )}
      {revealed && question.selected === undefined && (
        <p className="mt-4 text-xs text-neutral-400">Bạn chưa trả lời câu này.</p>
      )}

      {footer && <div className="mt-8">{footer}</div>}
    </div>
  );

  const hasGroup = group && (group.passage || group.imageUrl || group.audioUrl);
  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col">
      {question.instructionJa && (
        <InstructionHeader no={question.mondaiNo} ja={question.instructionJa} vi={question.instructionVi} />
      )}
      <div className="min-h-0 flex-1">
        {hasGroup && group ? (
          <SplitPane storageKey={splitKey} left={<GroupContent group={group} audioMode={audioMode} />} right={body} />
        ) : (
          <div data-scroll="right" className="h-full overflow-y-auto">{body}</div>
        )}
      </div>
    </div>
  );
}
