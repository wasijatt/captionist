"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  FileAudio,
  Film,
  LoaderCircle,
  Lock,
  Merge,
  Palette,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  CaptionLineSettings,
  CaptionSegment,
  CaptionStyle,
  DEFAULT_CAPTION_LINE_SETTINGS,
  InputLanguage,
  OutputScript,
} from "@/lib/captions/types";
import { segmentCaptionLines } from "@/lib/captions/segmenter";
import {
  alignWordsToText,
  DroppedSegmentLog,
  mergeAdjacentSegments,
  mergeChunkSegments,
  resegment,
  resegmentByWordCount,
  splitSegment,
} from "@/lib/captions/merge";
import { toSrt, toTxt, toVtt } from "@/lib/captions/formats";
import {
  detectSpeechRegions,
  parseSilenceDetectLogs,
  planSilenceChunks,
  SpeechRegion,
} from "@/lib/captions/vad";
import {
  analyzeSpeechCoverage,
  annotateCoverageIssues,
  applyRecoverySegments,
} from "@/lib/captions/coverage";
import {
  BUILTIN_TEMPLATES,
  DEFAULT_TEMPLATE_ID,
  getTemplateById,
  loadCustomTemplates,
  loadFavoriteTemplateIds,
  loadFeaturedOverrideIds,
  saveCustomTemplates,
  saveFavoriteTemplateIds,
  saveFeaturedOverrideIds,
} from "@/lib/templates/registry";
import { CaptionTemplate, templateToCaptionStyle } from "@/lib/templates/schema";
import { renderTemplateToAss } from "@/lib/templates/renderer";
import {
  anySegmentExportsViaCanvas,
  findCompatibleFallbackTemplate,
  resolveEffectiveSegmentTemplate,
} from "@/lib/templates/perLine";
import LineTemplatePopover, {
  loadRecentTemplateIds,
  pushRecentTemplateId,
} from "@/components/LineTemplatePopover";
import {
  exportViaCanvasRecorder,
  VerificationResult,
  verifyExportedFrames,
} from "@/lib/templates/exportVideo";
import CaptionVideoPlayer from "@/components/CaptionVideoPlayer";
import CaptionDesignPanel from "@/components/CaptionDesignPanel";
import CaptionLinesPanel, {
  loadCaptionLineSettings,
  saveCaptionLineSettings,
} from "@/components/CaptionLinesPanel";
import Toggle from "@/components/Toggle";
import WraithSelect from "@/components/WraithSelect";
import CaptionTimeline from "@/components/CaptionTimeline";
import MyDictionaryModal, { loadUserDictionary, saveUserDictionary } from "@/components/MyDictionaryModal";
import {
  applyCanonicalLexicon,
  collectUnreviewedWords,
  getLexiconForScript,
  type UserDictionaryEntry,
} from "@/lib/captions/lexicon";
import { isHinglishMode, isRealEnglishWord } from "@/lib/captions/englishHighlight";
import { exportJsonlCorrections, loadCorrections, saveCorrection, type SavedCorrection } from "@/lib/learning";
import { takePendingUploadFile } from "@/lib/pendingUpload";
import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { getDefaultOutputScript, OUTPUT_FORMAT_CONFIG, OUTPUT_FORMAT_IDS, SOURCE_LANGUAGE_CONFIG, SOURCE_LANGUAGE_IDS } from "@/lib/languages";

const FONT_FILES = [
  { memfsPath: "/fonts/Poppins-Regular.ttf", url: "/fonts/Poppins-Regular.ttf" },
  { memfsPath: "/fonts/Poppins-Bold.ttf", url: "/fonts/Poppins-Bold.ttf" },
  { memfsPath: "/fonts/BebasNeue-Regular.ttf", url: "/fonts/BebasNeue-Regular.ttf" },
  { memfsPath: "/fonts/VT323-Regular.ttf", url: "/fonts/VT323-Regular.ttf" },
  { memfsPath: "/fonts/KaushanScript-Regular.ttf", url: "/fonts/KaushanScript-Regular.ttf" },
  { memfsPath: "/fonts/LuckiestGuy-Regular.ttf", url: "/fonts/LuckiestGuy-Regular.ttf" },
  { memfsPath: "/fonts/Bangers-Regular.ttf", url: "/fonts/Bangers-Regular.ttf" },
  { memfsPath: "/fonts/Caveat.ttf", url: "/fonts/Caveat.ttf" },
  { memfsPath: "/fonts/LibreBodoni-Bold.ttf", url: "/fonts/LibreBodoni-Bold.ttf" },
  { memfsPath: "/fonts/NotoSans-Regular.ttf", url: "/fonts/NotoSans-Regular.ttf" },
  { memfsPath: "/fonts/NotoSansDevanagari-Regular.ttf", url: "/fonts/NotoSansDevanagari-Regular.ttf" },
  { memfsPath: "/fonts/NotoSansArabic-Regular.ttf", url: "/fonts/NotoSansArabic-Regular.ttf" },
];

type ExportResolution = "original" | "1080p" | "720p";

export default function UploadPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const fetchFileRef = useRef<((file: File) => Promise<Uint8Array>) | null>(null);
  const ffmpegLogsRef = useRef<string[]>([]);
  const ffmpegErrorsRef = useRef<string[]>([]);
  const fontsLoadedRef = useRef(false);

  const [file, setFile] = useState<File | null>(null);
  const [inputLanguage, setInputLanguage] = useState<InputLanguage>("roman-urdu");
  const [outputScript, setOutputScript] = useState<OutputScript>("roman-urdu");
  const [glossary, setGlossary] = useState("");
  const [autoCompare, setAutoCompare] = useState(false);
  const [suggestEmojis, setSuggestEmojis] = useState(false);
  const [exportResolution, setExportResolution] = useState<ExportResolution>("original");
  const [saveLearningConsent, setSaveLearningConsent] = useState(false);
  const [savedCorrections, setSavedCorrections] = useState<SavedCorrection[]>([]);

  const [captions, setCaptions] = useState<CaptionSegment[]>([]);
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState("Waiting for a file");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [replace, setReplace] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [history, setHistory] = useState<CaptionSegment[][]>([]);
  const [undoIndex, setUndoIndex] = useState(-1);
  const [uncertainReviewIndex, setUncertainReviewIndex] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({
    width: 1080,
    height: 1920,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pcmSamples, setPcmSamples] = useState<Float32Array | undefined>(undefined);
  const [coverageSummary, setCoverageSummary] = useState("");
  const [transcriptionInfo, setTranscriptionInfo] = useState("");
  const [verification, setVerification] = useState<VerificationResult | null>(null);

  const [customTemplates, setCustomTemplates] = useState<CaptionTemplate[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [featuredIds, setFeaturedIds] = useState<string[]>([]);
  const [userDictionary, setUserDictionary] = useState<UserDictionaryEntry[]>([]);
  const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
  const [dictOpen, setDictOpen] = useState(false);
  const [dictSuggestion, setDictSuggestion] = useState<{ wrong: string; right: string } | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(() =>
    templateToCaptionStyle(BUILTIN_TEMPLATES[0])
  );
  const [lineSettings, setLineSettings] = useState<CaptionLineSettings>(() => ({
    ...DEFAULT_CAPTION_LINE_SETTINGS,
  }));
  const [openTemplatePopoverId, setOpenTemplatePopoverId] = useState<string | null>(null);
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
  const [recentTemplateIds, setRecentTemplateIds] = useState<string[]>([]);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(370);
  const [rightWidth, setRightWidth] = useState(360);
  const [timelineHeight, setTimelineHeight] = useState(192);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const lastSelectedIndexRef = useRef<number | null>(null);

  useEffect(() => {
    void takePendingUploadFile().then((pending) => {
      if (pending) {
        setFile(pending);
        setSeekRequest(null);
        setPcmSamples(undefined);
        setVerification(null);
      }
    });
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("captionist_panel_sizes_v1");
      if (!saved) return;
      const parsed = JSON.parse(saved) as { l?: number; r?: number; t?: number };
      if (typeof parsed.l === "number") setLeftWidth(Math.max(260, Math.min(620, parsed.l)));
      if (typeof parsed.r === "number") setRightWidth(Math.max(280, Math.min(560, parsed.r)));
      if (typeof parsed.t === "number") setTimelineHeight(Math.max(120, Math.min(360, parsed.t)));
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistPanelSizes = (l: number, r: number, t: number) => {
    try {
      window.localStorage.setItem("captionist_panel_sizes_v1", JSON.stringify({ l, r, t }));
    } catch {
      // ignore storage errors
    }
  };

  const startResize = (
    kind: "left" | "right" | "timeline",
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const initL = leftWidth;
    const initR = rightWidth;
    const initT = timelineHeight;

    const onMove = (moveEvent: PointerEvent) => {
      if (kind === "left") {
        const nextL = Math.max(260, Math.min(620, initL + (moveEvent.clientX - startX)));
        setLeftWidth(nextL);
        persistPanelSizes(nextL, initR, initT);
      } else if (kind === "right") {
        const nextR = Math.max(280, Math.min(560, initR - (moveEvent.clientX - startX)));
        setRightWidth(nextR);
        persistPanelSizes(initL, nextR, initT);
      } else {
        const nextT = Math.max(120, Math.min(360, initT - (moveEvent.clientY - startY)));
        setTimelineHeight(nextT);
        persistPanelSizes(initL, initR, nextT);
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (!exportMenuRef.current?.contains(e.target as Node)) setExportMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const allTemplates = useMemo(
    () => [...BUILTIN_TEMPLATES, ...customTemplates],
    [customTemplates]
  );

  const projectKey = file ? `${file.name}:${file.size}:${file.lastModified}` : "default";

  useEffect(() => {
    setLineSettings(loadCaptionLineSettings(projectKey));
  }, [projectKey]);

  useEffect(() => {
    setRecentTemplateIds(loadRecentTemplateIds());
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setCustomTemplates(loadCustomTemplates());
      setFavoriteIds(loadFavoriteTemplateIds());
      setFeaturedIds(loadFeaturedOverrideIds());
      setUserDictionary(loadUserDictionary());
      setSavedCorrections(loadCorrections());
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const unreviewedWordSet = useMemo(() => new Set<string>(), []);

  const activeTemplate = useMemo(
    () => getTemplateById(activeTemplateId, customTemplates),
    [activeTemplateId, customTemplates]
  );

  const effectiveStyle = useMemo<CaptionStyle>(() => {
    const outputConfig = OUTPUT_FORMAT_CONFIG[outputScript];
    const forceScriptFont = outputConfig.rtl || outputScript === "devanagari";
    return {
      ...captionStyle,
      fontFamily: forceScriptFont
        ? outputConfig.fontFamily
        : captionStyle.fontFamily || activeTemplate.fontFamily || outputConfig.fontFamily,
      rtl: outputConfig.rtl || activeTemplate.rtl,
    };
  }, [captionStyle, outputScript, activeTemplate.rtl, activeTemplate.fontFamily]);

  const handlePlayerTime = useCallback((t: number, d: number) => {
    setCurrentTime(t);
    if (d > 0) setDuration(d);
  }, []);

  const handleLanguageChange = (lang: InputLanguage) => {
    setInputLanguage(lang);
    setOutputScript(getDefaultOutputScript(lang));
  };

  const handleSelectTemplate = (tpl: CaptionTemplate) => {
    setActiveTemplateId(tpl.id);
    const nextStyle = templateToCaptionStyle(tpl);
    setCaptionStyle(nextStyle);
    if (typeof tpl.lockup?.wordsPerCaption === "number") {
      const nextSettings: CaptionLineSettings = {
        ...lineSettings,
        wordsPerLine: nextStyle.wordsPerCaption,
        maxCharsPerLine: Math.max(36, lineSettings.maxCharsPerLine),
      };
      setLineSettings(nextSettings);
      saveCaptionLineSettings(projectKey, nextSettings);
      if (captions.length) {
        const nextCaptions = segmentCaptionLines(captions, nextSettings);
        setCaptions(nextCaptions);
        pushHistory(nextCaptions);
      }
    }
  };

  const handleSaveCustomTemplate = (name: string) => {
    const nextTpl: CaptionTemplate = {
      ...activeTemplate,
      id: `custom-${Date.now()}`,
      name,
      fontFamily: captionStyle.fontFamily,
      fontWeight: captionStyle.bold ? 700 : 400,
      fontSize: captionStyle.fontSize,
      colors: {
        ...activeTemplate.colors,
        text: captionStyle.color,
        highlight: captionStyle.activeWordColor,
        background: captionStyle.backgroundColor,
      },
      backgroundEnabled: captionStyle.background,
      backgroundOpacity: captionStyle.backgroundOpacity,
      outlineWidth: captionStyle.outlineWidth,
      shadow: captionStyle.shadowDepth,
      position: {
        x: captionStyle.positionX,
        y: captionStyle.positionY,
        alignment: captionStyle.alignment,
      },
      maxWordsPerLine: captionStyle.maxWordsPerLine,
      uppercase: captionStyle.uppercase,
      italic: captionStyle.italic,
      rtl: captionStyle.rtl,
      ...(activeTemplate.kind === "lockup"
        ? {
            lockupTextStyles: {
              kicker: {
                fontFamily: captionStyle.kickerFontFamily,
                sizeScale: captionStyle.kickerSizeScale,
                color: captionStyle.kickerColor,
                x: captionStyle.kickerX,
                y: captionStyle.kickerY,
                alignment: captionStyle.kickerAlignment,
              },
              headline: {
                fontFamily: captionStyle.headlineFontFamily,
                sizeScale: captionStyle.headlineSizeScale,
                color: captionStyle.headlineColor,
                x: captionStyle.headlineX,
                y: captionStyle.headlineY,
                alignment: captionStyle.headlineAlignment,
              },
              tail: {
                fontFamily: captionStyle.tailFontFamily,
                sizeScale: captionStyle.tailSizeScale,
                color: captionStyle.tailColor,
                x: captionStyle.tailX,
                y: captionStyle.tailY,
                alignment: captionStyle.tailAlignment,
              },
            },
          }
        : {}),
      ...(activeTemplate.wordLayout === "bottom-scatter"
        ? {
            scatter: {
              horizontalSpread: captionStyle.scatterHorizontalSpread ?? 86,
              verticalSpread: captionStyle.scatterVerticalSpread ?? 28,
              sizeVariation: captionStyle.scatterSizeVariation ?? 18,
              minFontSize: captionStyle.scatterMinFontSize ?? 18,
              maxFontSize: captionStyle.scatterMaxFontSize ?? 55,
              groupSize: captionStyle.scatterGroupSize ?? 4,
              colorVariation: captionStyle.scatterColorVariation ?? 35,
              motionDistance: captionStyle.scatterMotionDistance ?? 32,
              motionDurationMs: captionStyle.scatterMotionDurationMs ?? 420,
            },
          }
        : {}),
      animation: {
        ...activeTemplate.animation,
        speed: captionStyle.animationSpeed,
        intensity: captionStyle.animationIntensity,
      },
    };
    const nextList = [nextTpl, ...customTemplates];
    setCustomTemplates(nextList);
    saveCustomTemplates(nextList);
    setActiveTemplateId(nextTpl.id);
  };

  const handleDuplicateTemplate = (tpl: CaptionTemplate) => {
    const copy: CaptionTemplate = {
      ...tpl,
      id: `custom-${Date.now()}`,
      name: `${tpl.name} Copy`,
      featured: false,
    };
    const nextList = [copy, ...customTemplates];
    setCustomTemplates(nextList);
    saveCustomTemplates(nextList);
    handleSelectTemplate(copy);
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const nextList = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(nextList);
    saveCustomTemplates(nextList);
    if (activeTemplateId === id) {
      handleSelectTemplate(BUILTIN_TEMPLATES[0]);
    }
  };

  const toggleFavorite = (id: string) => {
    const next = favoriteIds.includes(id)
      ? favoriteIds.filter((x) => x !== id)
      : [...favoriteIds, id];
    setFavoriteIds(next);
    saveFavoriteTemplateIds(next);
  };

  const toggleFeatured = (id: string) => {
    const next = featuredIds.includes(id)
      ? featuredIds.filter((x) => x !== id)
      : [...featuredIds, id];
    setFeaturedIds(next);
    saveFeaturedOverrideIds(next);
  };

  const loadFfmpeg = async () => {
    if (ffmpegRef.current) return ffmpegRef.current;
    const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([
      import("@ffmpeg/ffmpeg"),
      import("@ffmpeg/util"),
    ]);
    const ffmpeg = new FFmpeg();
    ffmpeg.on("log", ({ type, message }) => {
      ffmpegLogsRef.current.push(message);
      if (ffmpegLogsRef.current.length > 400) ffmpegLogsRef.current.shift();
      if (type === "fferr") {
        ffmpegErrorsRef.current.push(message);
        if (ffmpegErrorsRef.current.length > 40) ffmpegErrorsRef.current.shift();
      }
    });
    const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
    });
    fetchFileRef.current = fetchFile;
    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const execFfmpeg = async (ffmpeg: FFmpeg, args: string[], failureMessage: string) => {
    ffmpegLogsRef.current = [];
    ffmpegErrorsRef.current = [];
    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      const details = ffmpegErrorsRef.current.slice(-12).join("\n");
      console.error("[Captionist][ffmpeg] Command failed", { args, exitCode, details });
      throw new Error(
        details ? `${failureMessage}: ${details}` : `${failureMessage} (FFmpeg exit code ${exitCode})`
      );
    }
    return [...ffmpegLogsRef.current];
  };

  const ensureFontsInMemfs = async (ffmpeg: FFmpeg) => {
    if (fontsLoadedRef.current) return;
    try {
      await ffmpeg.createDir("/fonts");
    } catch {
      // Directory may already exist on subsequent exports.
    }
    for (const font of FONT_FILES) {
      const response = await fetch(font.url);
      if (!response.ok) {
        throw new Error(`Could not load caption font ${font.url} (${response.status})`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      await ffmpeg.writeFile(font.memfsPath, bytes);
    }
    fontsLoadedRef.current = true;
  };

  const pushHistory = (next: CaptionSegment[]) => {
    setHistory((old) => [...old.slice(0, undoIndex + 1), next]);
    setUndoIndex((old) => old + 1);
  };

  const updateCaption = (id: string, patch: Partial<CaptionSegment>) => {
    const existing = captions.find((c) => c.id === id);
    if (existing && typeof patch.text === "string") {
      const oldWords = existing.text.trim().split(/\s+/).filter(Boolean);
      const newWords = patch.text.trim().split(/\s+/).filter(Boolean);
      if (oldWords.length === newWords.length) {
        const diffs: Array<{ wrong: string; right: string }> = [];
        for (let i = 0; i < oldWords.length; i++) {
          const w = oldWords[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
          const r = newWords[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
          if (w && r && w.toLowerCase() !== r.toLowerCase() && w.length >= 2 && r.length >= 2) {
            diffs.push({ wrong: w.toLowerCase(), right: r });
          }
        }
        if (diffs.length === 1) {
          setDictSuggestion(diffs[0]);
          if (saveLearningConsent) {
            setSavedCorrections(saveCorrection({
              wrong: diffs[0].wrong,
              right: diffs[0].right,
              fullSentence: patch.text,
              timestamp: Date.now(),
            }));
          }
        }
      }
    }
    const next = captions.map((caption) => {
      if (caption.id !== id) return caption;
      const isManualEdit =
        typeof patch.text === "string" ||
        typeof patch.start === "number" ||
        typeof patch.end === "number";
      const merged: CaptionSegment = {
        ...caption,
        ...patch,
        locked:
          typeof patch.locked === "boolean"
            ? patch.locked
            : isManualEdit
              ? true
              : caption.locked,
      };
      if (isManualEdit) {
        merged.words = alignWordsToText(merged.text, merged.start, merged.end, caption.words);
      }
      return merged;
    });
    setCaptions(next);
    pushHistory(next);
  };

  const acceptDictSuggestion = () => {
    if (!dictSuggestion) return;
    const filtered = userDictionary.filter(
      (e) => e.wrong.toLowerCase() !== dictSuggestion.wrong.toLowerCase()
    );
    const nextDict: UserDictionaryEntry[] = [
      { id: `${Date.now()}`, wrong: dictSuggestion.wrong, right: dictSuggestion.right },
      ...filtered,
    ];
    setUserDictionary(nextDict);
    saveUserDictionary(nextDict);
    const lexicon = getLexiconForScript(outputScript);
    const updatedCaptions = captions.map((c) => {
      const pakistaniRoman = outputScript === "roman" || outputScript === "roman-urdu";
      const fixed = applyCanonicalLexicon(c.text, lexicon, nextDict, false, pakistaniRoman);
      return fixed === c.text
        ? c
        : { ...c, text: fixed, words: alignWordsToText(fixed, c.start, c.end, c.words) };
    });
    setCaptions(updatedCaptions);
    pushHistory(updatedCaptions);
    setDictSuggestion(null);
  };

  const undo = () => {
    if (undoIndex > 0) {
      const index = undoIndex - 1;
      setUndoIndex(index);
      setCaptions(history[index]);
    }
  };

  const redo = () => {
    if (undoIndex < history.length - 1) {
      const index = undoIndex + 1;
      setUndoIndex(index);
      setCaptions(history[index]);
    }
  };

  const seekToTime = (time: number) => {
    setSeekRequest((prev) => ({ time, seq: (prev?.seq ?? 0) + 1 }));
    setCurrentTime(time);
  };

  const handleAddLine = () => {
    const start = Number(currentTime.toFixed(2));
    const end = Number((start + 2.5).toFixed(2));
    const newSeg: CaptionSegment = {
      id: `manual-${Date.now()}`,
      start,
      end,
      text: "New caption line",
      words: alignWordsToText("New caption line", start, end),
      confidence: 1,
      locked: true,
    };
    const next = [...captions, newSeg].sort((a, b) => a.start - b.start);
    setCaptions(next);
    setSelectedId(newSeg.id);
    pushHistory(next);
  };

  const handleSplitById = (id: string) => {
    const index = captions.findIndex((c) => c.id === id);
    if (index < 0) return;
    const parts = splitSegment(captions[index]);
    if (!parts) return;
    const lockedParts: [CaptionSegment, CaptionSegment] = [
      { ...parts[0], locked: true },
      { ...parts[1], locked: true },
    ];
    const next = [...captions.slice(0, index), lockedParts[0], lockedParts[1], ...captions.slice(index + 1)];
    setCaptions(next);
    setSelectedId(lockedParts[0].id);
    pushHistory(next);
  };

  const handleMergeWithNext = (id: string) => {
    const index = captions.findIndex((c) => c.id === id);
    if (index < 0 || index >= captions.length - 1) return;
    const combined: CaptionSegment = {
      ...mergeAdjacentSegments(captions[index], captions[index + 1]),
      locked: true,
    };
    const next = [...captions.slice(0, index), combined, ...captions.slice(index + 2)];
    setCaptions(next);
    setSelectedId(combined.id);
    pushHistory(next);
  };

  const handleLineSettingsChange = (nextSettings: CaptionLineSettings) => {
    setLineSettings(nextSettings);
    saveCaptionLineSettings(projectKey, nextSettings);
    if (captions.length) {
      const nextCaptions = segmentCaptionLines(captions, nextSettings);
      setCaptions(nextCaptions);
      pushHistory(nextCaptions);
    }
  };

  const handleResplitCaptions = () => {
    if (!captions.length) return;
    const nextCaptions = segmentCaptionLines(captions, lineSettings);
    setCaptions(nextCaptions);
    pushHistory(nextCaptions);
  };

  const handleToggleLineSelect = (id: string, index: number, shiftKey: boolean) => {
    if (shiftKey && lastSelectedIndexRef.current !== null) {
      const start = Math.min(lastSelectedIndexRef.current, index);
      const end = Math.max(lastSelectedIndexRef.current, index);
      const rangeIds = captions.slice(start, end + 1).map((c) => c.id);
      setSelectedLineIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedLineIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
      lastSelectedIndexRef.current = index;
    }
  };

  const handleAssignLineTemplate = (id: string, templateId: string) => {
    setRecentTemplateIds(pushRecentTemplateId(templateId));
    const next = captions.map((c) =>
      c.id === id ? { ...c, templateId, locked: true } : c
    );
    setCaptions(next);
    pushHistory(next);
    setOpenTemplatePopoverId(null);
  };

  const handleResetLineTemplate = (id: string) => {
    const next = captions.map((c) =>
      c.id === id ? { ...c, templateId: null, styleOverrides: null } : c
    );
    setCaptions(next);
    pushHistory(next);
    setOpenTemplatePopoverId(null);
  };

  const handleApplyTemplateToAll = (templateId: string) => {
    setRecentTemplateIds(pushRecentTemplateId(templateId));
    const next = captions.map((c) => ({ ...c, templateId, locked: true }));
    setCaptions(next);
    pushHistory(next);
    setOpenTemplatePopoverId(null);
  };

  const handleApplyTemplateToSelected = (templateId: string) => {
    if (!selectedLineIds.length) return;
    setRecentTemplateIds(pushRecentTemplateId(templateId));
    const selectedSet = new Set(selectedLineIds);
    const next = captions.map((c) =>
      selectedSet.has(c.id) ? { ...c, templateId, locked: true } : c
    );
    setCaptions(next);
    pushHistory(next);
    setOpenTemplatePopoverId(null);
  };

  const transcribeWindow = async (
    ffmpeg: FFmpeg,
    start: number,
    end: number,
    chunkTag: string,
    opts: {
      previousText?: string;
      temperature?: number;
      model?: string;
      autoCompare?: boolean;
      languageOverride?: "ur" | "hi";
      compareLanguageLocked?: boolean;
    } = {}
  ): Promise<{
    segments: CaptionSegment[];
    winner?: "ur" | "hi";
    model?: string;
    whisperLanguage?: string;
    outputLabel?: string;
  }> => {
    const chunkDuration = Math.max(0.4, end - start);
    const outName = `${chunkTag}.flac`;
    await execFfmpeg(
      ffmpeg,
      ["-ss", String(start), "-t", String(chunkDuration), "-i", "master.flac", "-ac", "1", "-ar", "16000", "-c:a", "flac", outName],
      `Could not prepare audio chunk ${chunkTag}`
    );
    const chunkBytes = (await ffmpeg.readFile(outName)) as Uint8Array;
    try {
      await ffmpeg.deleteFile(outName);
    } catch {
      // Non-fatal cleanup.
    }

    const blob = new Blob([new Uint8Array(chunkBytes)], { type: "audio/flac" });
    const form = new FormData();
    form.set("audio", blob, `${chunkTag}.flac`);
    if (opts.previousText) form.set("previousText", opts.previousText);

    const params = new URLSearchParams({
      language: inputLanguage,
      outputScript,
      offset: String(start),
      glossary,
      temperature: String(opts.temperature ?? 0),
      autoCompare: opts.autoCompare ? "true" : "false",
    });
    if (opts.model) params.set("model", opts.model);
    if (opts.languageOverride) params.set("languageOverride", opts.languageOverride);
    if (opts.compareLanguageLocked) params.set("compareLanguageLocked", "true");

    const response = await fetch(`/api/transcribe?${params.toString()}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(payload.error ?? "Transcription request failed");
    }
    const data = (await response.json()) as {
      segments: CaptionSegment[];
      autoCompareWinner?: "ur" | "hi";
      model?: string;
      whisperLanguage?: string;
      outputLabel?: string;
    };
    return { segments: data.segments ?? [], winner: data.autoCompareWinner, model: data.model, whisperLanguage: data.whisperLanguage, outputLabel: data.outputLabel };
  };

  const runPipeline = async () => {
    if (!file) {
      setError("Choose a video or audio file first.");
      return;
    }
    setProcessing(true);
    setError("");
    setCaptions([]);
    setCoverageSummary("");
    setTranscriptionInfo("");
    setVerification(null);
    setProgress(2);
    setStep("Preparing speech-filtered & normalized audio");

    let postprocessWarnings: string[] = [];
    try {
      const ffmpeg = await loadFfmpeg();
      const fetchFile = fetchFileRef.current;
      if (!fetchFile) throw new Error("The audio file reader is unavailable.");

      await ffmpeg.writeFile("input", await fetchFile(file));
      try {
        await execFfmpeg(
          ffmpeg,
          [
            "-i",
            "input",
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-af",
            "highpass=f=80,lowpass=f=7800,loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a",
            "flac",
            "master.flac",
          ],
          "Could not extract normalized audio"
        );
      } catch {
        await execFfmpeg(
          ffmpeg,
          ["-i", "input", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "flac", "master.flac"],
          "Could not extract audio"
        );
      }

      setProgress(8);
      setStep("Detecting speech & silence boundaries");
      const masterBytes = (await ffmpeg.readFile("master.flac")) as Uint8Array;
      const silenceLogs = await execFfmpeg(
        ffmpeg,
        ["-i", "master.flac", "-af", "silencedetect=noise=-35dB:d=0.35", "-f", "null", "-"],
        "Silence detection failed"
      );

      let audioDuration = await getDuration(file);
      let decodedSamples: Float32Array | undefined;
      let sampleRate = 16000;
      let speechRegions: SpeechRegion[] = [];

      const decoded = await decodeFlacSamples(masterBytes);
      if (decoded) {
        audioDuration = decoded.duration;
        decodedSamples = decoded.samples;
        sampleRate = decoded.sampleRate;
        setPcmSamples(decodedSamples);
        setDuration(audioDuration);
        speechRegions = detectSpeechRegions(decodedSamples, sampleRate);
      }

      const silences = parseSilenceDetectLogs(silenceLogs, audioDuration);
      const chunkPlans = planSilenceChunks(audioDuration, silences, decodedSamples, sampleRate, {
        minDuration: 15,
        targetDuration: 20,
        maxDuration: 25,
        overlap: 2.5,
      });

      const chunks: Array<{ offset: number; segments: CaptionSegment[] }> = [];
      let previousSentence = "";
      let lockedCompareLang: "ur" | "hi" | undefined;
      let actualWhisperLanguage = "";
      let actualModel = "";

      for (let i = 0; i < chunkPlans.length; i++) {
        const plan = chunkPlans[i];
        setStep(
          i === 0 && autoCompare
            ? "Auto-comparing Urdu vs Hindi models..."
            : `Transcribing chunk ${i + 1} of ${chunkPlans.length}`
        );
        const res = await transcribeWindow(ffmpeg, plan.start, plan.end, `chunk-${i}`, {
          previousText: previousSentence,
          temperature: 0,
          autoCompare: i === 0 && autoCompare,
          languageOverride: lockedCompareLang,
          compareLanguageLocked: Boolean(lockedCompareLang),
        });
        if (i === 0 && res.winner) {
          lockedCompareLang = res.winner;
        }
        if (i === 0) {
          actualWhisperLanguage = res.whisperLanguage ?? lockedCompareLang ?? "unknown";
          actualModel = res.model ?? "unknown";
        }
        chunks.push({ offset: plan.start, segments: res.segments });
        const lastText = res.segments.at(-1)?.text?.trim() ?? "";
        if (lastText) previousSentence = lastText;
        setProgress(Math.round(12 + ((i + 1) / chunkPlans.length) * 53));
      }

      const dropLog: DroppedSegmentLog[] = [];
      let merged = mergeChunkSegments(chunks, 3.0, dropLog);

      if (speechRegions.length > 0) {
        setStep("Verifying speech coverage & quality");
        setProgress(70);
        let coverage = analyzeSpeechCoverage(speechRegions, merged);

        const retryTargets = coverage.flags.slice(0, 6);
        for (let t = 0; t < retryTargets.length; t++) {
          const target = retryTargets[t];
          const winStart = Math.max(0, target.start - 0.5);
          const winEnd = Math.min(audioDuration, target.end + 0.5);
          const contextSeg = [...merged].reverse().find((s) => s.end <= winStart + 0.5);

          for (let attempt = 1; attempt <= 2; attempt++) {
            setStep(`Re-checking uncertain region ${t + 1}/${retryTargets.length} (attempt ${attempt}/2)`);
            try {
              const recovered = await transcribeWindow(
                ffmpeg,
                winStart,
                winEnd,
                `recover-${t}-a${attempt}`,
                {
                  previousText: contextSeg?.text,
                  temperature: 0.2,
                  model: attempt === 2 ? "whisper-large-v3-turbo" : undefined,
                  languageOverride: lockedCompareLang,
                  compareLanguageLocked: Boolean(lockedCompareLang),
                }
              );
              const nextMerged = applyRecoverySegments(
                merged,
                recovered.segments,
                { start: target.start, end: target.end },
                target.segmentId
              );
              if (nextMerged !== merged) {
                merged = nextMerged;
                break;
              }
            } catch (recoverErr) {
              console.warn("[Captionist][recovery] Retry failed", { target, attempt, recoverErr });
            }
          }
        }

        coverage = analyzeSpeechCoverage(speechRegions, merged);
        merged = annotateCoverageIssues(merged, coverage);
        const reviewCount = merged.filter((s) => s.needsReview).length;
        setCoverageSummary(
          `Coverage ${Math.round(coverage.coverageRatio * 100)}%${reviewCount ? ` • ${reviewCount} review` : ""}`
        );
      }

      setProgress(82);
      setStep("Correcting language and script");

      if (merged.length > 0) {
        const post = await fetch("/api/postprocess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segments: merged,
            outputScript,
            inputLanguage,
            suggestEmojis,
            userDictionary,
            glossary: glossary
              .split(/[;,]/)
              .map((item) => item.trim())
              .filter(Boolean),
          }),
          signal: AbortSignal.timeout(60_000),
        });
        if (!post.ok) {
          const payload = (await post.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error ?? "Post-processing failed");
        }
        const processed = (await post.json()) as { segments: CaptionSegment[]; warnings?: string[] };
        merged = processed.segments;
        postprocessWarnings = processed.warnings ?? [];
      }

      const effectiveLineSettings: CaptionLineSettings =
        typeof activeTemplate.lockup?.wordsPerCaption === "number"
          ? {
              ...lineSettings,
              wordsPerLine: templateToCaptionStyle(activeTemplate).wordsPerCaption,
            }
          : lineSettings;
      const finalCaptions = segmentCaptionLines(merged, effectiveLineSettings);
      setCaptions(finalCaptions);
      const processingNote = postprocessWarnings.length ? ` • Review needed: ${postprocessWarnings.join("; ")}` : "";
      setTranscriptionInfo(`Transcribed as: ${actualWhisperLanguage} → ${OUTPUT_FORMAT_CONFIG[outputScript].label} (model: ${actualModel})${processingNote}`);
      setSelectedId(finalCaptions[0]?.id ?? null);
      setHistory([finalCaptions]);
      setUndoIndex(0);
      setProgress(100);
      setStep("Ready to review");
    } catch (caught) {
      setError(getErrorMessage(caught, "Processing failed. Please retry."));
    } finally {
      setProcessing(false);
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportVideo = async (transparentOnly = false) => {
    if (!captions.length) return;
    if (!transparentOnly && (!file || file.type.startsWith("audio/"))) {
      setError("Video export requires a video file. Use Transparent Captions or SRT/VTT/ASS for audio.");
      return;
    }
    if (file && file.size > 500 * 1024 * 1024) {
      setError("File exceeds 500 MB browser limit; use SRT, VTT, or ASS.");
      return;
    }

    setProcessing(true);
    setError("");
    setVerification(null);

    const targetHeight =
      exportResolution === "1080p" ? 1080 : exportResolution === "720p" ? 720 : undefined;

    const hasCanvasLine = anySegmentExportsViaCanvas(
      captions,
      activeTemplate,
      effectiveStyle,
      allTemplates
    );

    try {
      if (transparentOnly || hasCanvasLine) {
        setStep(
          transparentOnly
            ? "Rendering transparent captions overlay..."
            : "Rendering canvas-animated captions..."
        );
        const out = await exportViaCanvasRecorder({
          sourceFile: file,
          captions,
          template: activeTemplate,
          style: effectiveStyle,
          allTemplates,
          transparentOnly,
          targetHeight,
          durationSeconds: duration || undefined,
          onProgress: (p) => setProgress(p),
        });
        triggerBlobDownload(
          out.blob,
          transparentOnly ? `captionist-overlay.${out.extension}` : `captionist.${out.extension}`
        );
        if (!transparentOnly && file) {
          const check = await verifyExportedFrames(file, out.blob, captions);
          if (check) setVerification(check);
        }
        setStep(transparentOnly ? "Transparent overlay exported" : "Canvas video export complete");
        return;
      }

      setStep("Preparing fonts and burning ASS captions into MP4");
      const ffmpeg = await loadFfmpeg();
      const fetchFile = fetchFileRef.current;
      if (!fetchFile || !file) throw new Error("The video file reader is unavailable.");

      const assContent = renderTemplateToAss(captions, activeTemplate, effectiveStyle, allTemplates);
      if (!assContent.includes("Dialogue:")) {
        throw new Error("No non-empty captions available to burn into MP4.");
      }

      await ensureFontsInMemfs(ffmpeg);
      try {
        await ffmpeg.deleteFile("captionist.mp4");
      } catch {
        // Ignore if no previous output exists.
      }

      await ffmpeg.writeFile("source", await fetchFile(file));
      await ffmpeg.writeFile("captions.ass", assContent);

      const scaleExpr = targetHeight
        ? `scale=-2:'min(ih,${targetHeight})'`
        : "scale=trunc(iw/2)*2:trunc(ih/2)*2";

      try {
        await execFfmpeg(
          ffmpeg,
          [
            "-i",
            "source",
            "-vsync",
            "cfr",
            "-vf",
            `${scaleExpr},format=yuv420p,subtitles=captions.ass:fontsdir=/fonts,format=yuv420p`,
            "-c:v",
            "libx264",
            "-preset",
            "superfast",
            "-crf",
            "20",
            "-g",
            "30",
            "-keyint_min",
            "30",
            "-profile:v",
            "high",
            "-level",
            "4.1",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            "captionist.mp4",
          ],
          "MP4 caption burn-in failed"
        );

        const data = (await ffmpeg.readFile("captionist.mp4")) as Uint8Array;
        if (!data.byteLength) throw new Error("FFmpeg produced an empty MP4 file.");
        const mp4Blob = new Blob([new Uint8Array(data)], { type: "video/mp4" });
        triggerBlobDownload(mp4Blob, "captionist.mp4");
        const check = await verifyExportedFrames(file, mp4Blob, captions);
        if (check) setVerification(check);
        setStep("MP4 export verified & complete");
      } catch (ffmpegErr) {
        console.warn("[Captionist] FFmpeg MP4 burn-in failed, using Canvas + MediaRecorder fallback", ffmpegErr);
        setStep("Falling back to Canvas renderer...");
        const out = await exportViaCanvasRecorder({
          sourceFile: file,
          captions,
          template: activeTemplate,
          style: effectiveStyle,
          allTemplates,
          targetHeight,
          durationSeconds: duration || undefined,
          onProgress: (p) => setProgress(p),
        });
        triggerBlobDownload(out.blob, `captionist.${out.extension}`);
        const check = await verifyExportedFrames(file, out.blob, captions);
        if (check) setVerification(check);
        setStep("Fallback canvas export complete");
      }
    } catch (caught) {
      setError(getErrorMessage(caught, "Video export failed"));
    } finally {
      setProcessing(false);
    }
  };

  const download = (kind: "srt" | "vtt" | "txt" | "ass") => {
    const content =
      kind === "srt"
        ? toSrt(captions)
        : kind === "vtt"
          ? toVtt(captions)
          : kind === "txt"
            ? toTxt(captions)
            : renderTemplateToAss(captions, activeTemplate, effectiveStyle, allTemplates);
    triggerBlobDownload(new Blob([content], { type: "text/plain;charset=utf-8" }), `captionist.${kind}`);
  };

  const searchReplace = () => {
    if (!search) return;
    const next = captions.map((caption) => ({
      ...caption,
      text: caption.text.split(search).join(replace),
    }));
    setCaptions(next);
    pushHistory(next);
  };

  const exportTrainingData = () => {
    const jsonl = exportJsonlCorrections(savedCorrections);
    triggerBlobDownload(new Blob([jsonl], { type: "application/x-ndjson" }), "captionist-corrections.jsonl");
  };

  const saveGoldenSample = () => {
    if (!captions.length) return;
    const id = `golden-${Date.now()}`;
    const payload = {
      id,
      language: inputLanguage,
      audio: file?.name ?? null,
      text: captions.map((segment) => segment.text).join(" "),
      segments: captions.map(({ id: segmentId, start, end, text }) => ({ id: segmentId, start, end, text })),
      notes: "Human-corrected Captionist golden sample",
    };
    triggerBlobDownload(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `${id}.json`);
  };

  const reviewNextUncertain = () => {
    const uncertain = captions
      .map((caption, index) => ({ caption, index }))
      .filter(({ caption }) => caption.needsReview || (caption.confidence ?? 1) < 0.55);
    if (!uncertain.length) return;
    const next = uncertain[uncertainReviewIndex % uncertain.length];
    setUncertainReviewIndex((current) => current + 1);
    setSelectedId(next.caption.id);
    seekToTime(next.caption.start);
  };

  return (
    <main className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <header
        className="sticky top-0 z-30 h-[64px] shrink-0 border-b border-[var(--border)] px-4 backdrop-blur-xl"
        style={{ background: "rgba(247, 246, 246, 0.86)" }}
      >
        <div className="mx-auto flex h-full max-w-[1920px] items-center justify-between gap-3">
          {/* Left: Logo + File Picker */}
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" data-captionist-logo className="shrink-0 text-base font-black tracking-tight text-[var(--text)]">
              <span className="text-[var(--primary)]">Caption</span>ist
            </Link>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="wraith-secondary-btn inline-flex items-center gap-2 rounded-[12px] px-3 py-1.5 text-xs font-semibold"
            >
              <FileAudio size={14} className="shrink-0 text-[var(--primary)]" />
              <span className="max-w-[150px] truncate">{file?.name ?? "Choose file"}</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setSeekRequest(null);
                setPcmSamples(undefined);
                setVerification(null);
              }}
            />
          </div>

          {/* Center: Simple Language & Output Dropdowns + Generate */}
          <div className="flex items-center gap-2">
            <WraithSelect
              compact
              ariaLabel="Source language"
              className="w-[140px]"
              value={inputLanguage}
              onChange={(val) => handleLanguageChange(val as InputLanguage)}
              options={SOURCE_LANGUAGE_IDS.map((id) => ({
                value: id,
                label: SOURCE_LANGUAGE_CONFIG[id].label,
              }))}
            />
            <WraithSelect
              compact
              ariaLabel="Output script"
              className="w-[160px]"
              value={outputScript}
              onChange={(val) => setOutputScript(val as OutputScript)}
              options={OUTPUT_FORMAT_IDS.map((id) => ({
                value: id,
                label: OUTPUT_FORMAT_CONFIG[id].label,
              }))}
            />
            <button
              type="button"
              onClick={runPipeline}
              disabled={processing || !file}
              className="wraith-primary-btn inline-flex items-center gap-1.5 rounded-[12px] px-4 py-1.5 text-xs font-bold disabled:opacity-45"
            >
              {processing ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}
              {processing ? `${progress}%` : "Generate"}
            </button>
          </div>

          {/* Right: Dictionary + Export Menu */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDictOpen(true)}
              className="wraith-secondary-btn inline-flex items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 text-xs font-semibold"
              title="My dictionary"
              aria-label="Open My dictionary"
            >
              <BookOpen size={14} className="text-[var(--primary)]" />
              <span className="hidden xl:inline">Dictionary</span>
            </button>

            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                disabled={!captions.length || processing}
                onClick={() => setExportMenuOpen((prev) => !prev)}
                className="wraith-primary-btn inline-flex items-center gap-1.5 rounded-[12px] px-3.5 py-1.5 text-xs font-bold disabled:opacity-45"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
              >
                <Download size={14} />
                <span>Export</span>
                <ChevronDown
                  size={13}
                  style={{
                    transform: exportMenuOpen ? "rotate(180deg)" : "rotate(0deg)",
                    transition: "transform var(--dur-ui) var(--ease-premium)",
                  }}
                />
              </button>

              <div
                role="menu"
                aria-hidden={!exportMenuOpen}
                className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-1.5"
                style={{
                  boxShadow: "var(--shadow-soft)",
                  opacity: exportMenuOpen ? 1 : 0,
                  transform: exportMenuOpen ? "translateY(0) scale(1)" : "translateY(-6px) scale(0.98)",
                  pointerEvents: exportMenuOpen ? "auto" : "none",
                  transformOrigin: "top right",
                  transition:
                    "opacity var(--dur-ui) var(--ease-premium), transform var(--dur-ui) var(--ease-premium)",
                }}
              >
                <div className="mb-1 px-2 pt-1">
                  <WraithSelect
                    compact
                    label="Resolution"
                    ariaLabel="Export resolution"
                    value={exportResolution}
                    onChange={(v) => setExportResolution(v as ExportResolution)}
                    options={[
                      { value: "original", label: "Original" },
                      { value: "1080p", label: "1080p" },
                      { value: "720p", label: "720p" },
                    ]}
                  />
                </div>
                <div className="my-1 border-t border-[var(--border)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void exportVideo(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent-soft)] hover:text-[var(--primary)]"
                >
                  <Download size={13} className="text-[var(--primary)]" /> Export MP4
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void exportVideo(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"
                >
                  <Film size={13} className="text-[var(--olive)]" /> Transparent overlay
                </button>
                <div className="my-1 border-t border-[var(--border)]" />
                <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                  {(["srt", "vtt", "ass", "txt"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        download(fmt);
                      }}
                      className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[11px] font-semibold uppercase text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Studio Body: Upper 3 resizable columns + Full-width resizable bottom Timeline */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1920px] flex-1 flex-col gap-0 overflow-hidden p-3">
        <div
          className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-[var(--left-col)_8px_minmax(320px,1fr)_8px_var(--right-col)] lg:gap-0"
          style={
            {
              "--left-col": `${leftWidth}px`,
              "--right-col": `${rightWidth}px`,
            } as React.CSSProperties
          }
        >
          {/* Left-Top: Generated Caption Lines */}
          <div className="flex min-h-0 min-w-0 flex-col gap-2.5 overflow-hidden">
            {processing && (
              <div className="panel shrink-0 px-3 py-2">
                <div className="mb-1 flex justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                  <span>{step}</span>
                  <span className="font-mono text-[var(--primary)]">{progress}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg)]">
                  <div
                    className="h-full rounded-full bg-[var(--primary)]"
                    style={{
                      width: `${progress}%`,
                      transition: "width var(--dur-ui) var(--ease-premium)",
                    }}
                  />
                </div>
              </div>
            )}

            {outputScript === "english" && inputLanguage !== "english" && (
              <p className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                Output Script is &quot;English translation&quot;: captions will be translated to English.
              </p>
            )}

            {error && (
              <button
                type="button"
                onClick={runPipeline}
                className="w-full shrink-0 rounded-[12px] border border-[var(--danger)]/40 bg-[var(--surface)] p-2.5 text-left text-xs text-[var(--danger)]"
              >
                {error} <span className="ml-2 font-bold underline">Retry</span>
              </button>
            )}

            {verification && (
              <div className="panel flex shrink-0 items-center justify-between gap-3 p-2.5 text-xs">
                <div>
                  <p className="inline-flex items-center gap-1.5 font-bold text-[var(--primary)]">
                    <CheckCircle2 size={14} /> Export verified ({verification.diffPercent}% delta)
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    {verification.verified ? "Captions confirmed visible." : "Minimal difference detected."}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <img src={verification.beforeUrl} alt="Before captions" className="h-10 w-16 rounded-[6px] border border-[var(--border)] object-cover" />
                  <img src={verification.afterUrl} alt="After captions" className="h-10 w-16 rounded-[6px] border border-[var(--primary)] object-cover" />
                </div>
              </div>
            )}

            <div className="panel flex min-h-0 flex-1 flex-col p-3">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold">Captions</h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600  ">
                  {captions.length}
                </span>
                {anySegmentExportsViaCanvas(captions, activeTemplate, effectiveStyle, allTemplates) && (
                  <span
                    className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                    title="One or more lines use a canvas-only template (e.g. Red Lockup)"
                  >
                    exports via canvas
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDictOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:border-emerald-500 "
                >
                  <BookOpen size={13} /> My dictionary{userDictionary.length ? ` (${userDictionary.length})` : ""}
                </button>
                <button type="button" onClick={undo} aria-label="Undo" className="rounded-lg border border-slate-200 p-1.5 ">
                  <RotateCcw size={14} />
                </button>
                <button type="button" onClick={redo} aria-label="Redo" className="rounded-lg border border-slate-200 p-1.5 ">
                  <RotateCcw className="rotate-180" size={14} />
                </button>
                <button type="button" onClick={() => setShowSearch((s) => !s)} aria-label="Toggle search" className="rounded-lg border border-slate-200 p-1.5 ">
                  <Search size={14} />
                </button>
              </div>
            </div>

            {dictSuggestion && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs">
                <span>
                  Always write <strong>{dictSuggestion.right}</strong> instead of{" "}
                  <strong>{dictSuggestion.wrong}</strong>?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={acceptDictSuggestion}
                    className="rounded bg-emerald-500 px-2 py-0.5 font-bold text-slate-950"
                  >
                    Save rule
                  </button>
                  <button
                    type="button"
                    onClick={() => setDictSuggestion(null)}
                    className="rounded px-1.5 py-0.5 text-slate-500 hover:text-slate-800"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {showSearch && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs ">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find word..." className="min-w-[100px] flex-1 rounded border border-slate-200 bg-transparent px-2 py-1 " />
                <input value={replace} onChange={(e) => setReplace(e.target.value)} placeholder="Replace with..." className="min-w-[100px] flex-1 rounded border border-slate-200 bg-transparent px-2 py-1 " />
                <button type="button" onClick={searchReplace} className="rounded bg-emerald-500 px-2.5 py-1 font-bold text-slate-950">
                  Replace all
                </button>
              </div>
            )}

            <CaptionLinesPanel
              settings={lineSettings}
              lockedCount={captions.filter((c) => c.locked).length}
              hasCaptions={captions.length > 0}
              onChange={handleLineSettingsChange}
              onResplit={handleResplitCaptions}
            />

            <div className="max-h-[420px] flex-1 space-y-1.5 overflow-y-auto pr-1">
              {captions.length === 0 ? (
                <div className="grid h-48 place-items-center text-center text-xs text-slate-400">
                  Upload a video or audio file and click <strong>Generate</strong> to edit captions here.
                </div>
              ) : (
                captions.map((caption, index) => {
                  const isActive = currentTime >= caption.start && currentTime <= caption.end;
                  const isSelected = selectedId === caption.id;
                  const isMultiSelected = selectedLineIds.includes(caption.id);
                  const isLowConfidence =
                    typeof caption.confidence === "number" && caption.confidence < 0.55;
                  const needsAttention = Boolean(caption.needsReview || isLowConfidence);
                  const resolvedTpl = resolveEffectiveSegmentTemplate(
                    caption,
                    activeTemplate,
                    effectiveStyle,
                    allTemplates
                  );

                  return (
                    <div
                      key={caption.id}
                      onClick={() => {
                        setSelectedId(caption.id);
                        seekToTime(caption.start);
                      }}
                      className={`caption-row cursor-pointer rounded-xl border p-2 transition-colors ${
                        isActive || isSelected
                          ? "border-emerald-500 bg-emerald-500/10"
                          : needsAttention
                            ? "border-amber-400 bg-amber-50/50  "
                            : "border-slate-200 "
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleLineSelect(caption.id, index, e.shiftKey);
                          }}
                          aria-label={isMultiSelected ? "Deselect line" : "Select line"}
                          title="Select line (Shift-click for range)"
                          className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            isMultiSelected
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-300 bg-white text-transparent hover:border-emerald-600"
                          }`}
                        >
                          <Check size={10} />
                        </button>
                        <span
                          className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                            isActive || isSelected
                              ? "bg-emerald-500 text-slate-950"
                              : "bg-slate-200 text-slate-600  "
                          }`}
                        >
                          {index + 1}
                        </span>

                        <div className="min-w-0 flex-1">
                          <textarea
                            value={caption.text}
                            rows={1}
                            dir={outputScript === "urdu" ? "rtl" : "ltr"}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(caption.id);
                              seekToTime(caption.start);
                            }}
                            onChange={(e) =>
                              updateCaption(caption.id, { text: e.target.value, needsReview: false })
                            }
                            className="w-full resize-none rounded bg-transparent px-1 py-0.5 text-sm font-medium focus:outline-none"
                          />

                          {(() => {
                            const hinglishActive = isHinglishMode(
                              caption.sourceLanguage ?? inputLanguage,
                              caption.outputScript ?? outputScript
                            );
                            const tokens = caption.text.split(/\s+/);
                            const hasEnglish = hinglishActive && tokens.some((tok) => isRealEnglishWord(tok));
                            const hasUnreviewed = tokens.some((tok) =>
                              unreviewedWordSet.has(tok.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").toLowerCase())
                            );
                            if (!hasEnglish && !hasUnreviewed) return null;
                            return (
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 px-1 text-[11px] leading-relaxed text-slate-600">
                                {caption.text.split(/(\s+)/).map((part, pIdx) => {
                                  if (!part.trim()) return <span key={pIdx}>{part}</span>;
                                  const clean = part.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").toLowerCase();
                                  const isUnrev = Boolean(clean && unreviewedWordSet.has(clean));
                                  const isEng = hinglishActive && isRealEnglishWord(part);
                                  if (isEng) {
                                    return (
                                      <span
                                        key={pIdx}
                                        className={`inline-flex items-center rounded-md border border-emerald-500/35 bg-emerald-50 px-1.5 py-0 font-semibold text-emerald-900 ${
                                          isUnrev ? "underline decoration-dotted decoration-slate-500 underline-offset-4" : ""
                                        }`}
                                        title="English word (highlighted in Hinglish)"
                                      >
                                        {part}
                                      </span>
                                    );
                                  }
                                  if (isUnrev) {
                                    return (
                                      <span
                                        key={pIdx}
                                        className="underline decoration-dotted decoration-slate-400 underline-offset-4"
                                      >
                                        {part}
                                      </span>
                                    );
                                  }
                                  return <span key={pIdx}>{part}</span>;
                                })}
                              </p>
                            );
                          })()}

                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <input
                              type="number"
                              step="0.1"
                              value={caption.start.toFixed(2)}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateCaption(caption.id, { start: Math.max(0, Number(e.target.value)) })
                              }
                              className="w-14 rounded border border-slate-200 bg-transparent px-1 py-0.5 font-mono "
                            />
                            <span>→</span>
                            <input
                              type="number"
                              step="0.1"
                              value={caption.end.toFixed(2)}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateCaption(caption.id, {
                                  end: Math.max(caption.start + 0.1, Number(e.target.value)),
                                })
                              }
                              className="w-14 rounded border border-slate-200 bg-transparent px-1 py-0.5 font-mono "
                            />
                            {typeof caption.confidence === "number" && (
                              <span className={isLowConfidence ? "font-bold text-amber-600 " : ""}>
                                {Math.round(caption.confidence * 100)}%
                              </span>
                            )}
                            {caption.needsReview && (
                              <span title={caption.reviewReason} className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-1.5 py-0.5 font-semibold text-amber-900  ">
                                <AlertTriangle size={10} /> Review
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenTemplatePopoverId((prev) =>
                                  prev === caption.id ? null : caption.id
                                );
                              }}
                              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                resolvedTpl.isCustom
                                  ? "border border-emerald-500/60 bg-emerald-50 text-emerald-900"
                                  : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                              }`}
                              title="Assign template to this line"
                            >
                              <span
                                className="inline-block h-2 w-2 rounded-full border border-slate-300"
                                style={{ backgroundColor: resolvedTpl.template.colors.highlight }}
                              />
                              <Palette size={10} />
                              <span>{resolvedTpl.isCustom ? resolvedTpl.template.name : "Template"}</span>
                            </button>
                            {resolvedTpl.incompatible && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const compat = findCompatibleFallbackTemplate(
                                    resolvedTpl.detectedScript,
                                    allTemplates,
                                    activeTemplate
                                  );
                                  handleAssignLineTemplate(caption.id, compat.id);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                                title="Template does not support this line's script; click to switch to a compatible template"
                              >
                                <AlertTriangle size={10} /> Use compatible template
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            title={caption.locked ? "Locked (click to unlock for auto re-split)" : "Unlocked (click to lock against auto re-split)"}
                            onClick={(e) => {
                              e.stopPropagation();
                              updateCaption(caption.id, { locked: !caption.locked });
                            }}
                            className={`rounded p-1 ${
                              caption.locked
                                ? "text-amber-600 hover:text-amber-700"
                                : "text-slate-300 hover:text-slate-600"
                            }`}
                            aria-label={caption.locked ? "Unlock caption line" : "Lock caption line"}
                          >
                            {caption.locked ? <Lock size={12} /> : <Unlock size={12} />}
                          </button>
                          <button type="button" title="Split line" onClick={(e) => { e.stopPropagation(); handleSplitById(caption.id); }} className="rounded p-1 text-slate-400 hover:text-emerald-500" aria-label="Split caption">
                            <Scissors size={13} />
                          </button>
                          <button type="button" title="Merge with next" onClick={(e) => { e.stopPropagation(); handleMergeWithNext(caption.id); }} className="rounded p-1 text-slate-400 hover:text-emerald-500" aria-label="Merge caption">
                            <Merge size={13} />
                          </button>
                          <button type="button" title="Delete line" onClick={(e) => { e.stopPropagation(); const next = captions.filter((item) => item.id !== caption.id); setCaptions(next); pushHistory(next); }} className="rounded p-1 text-slate-400 hover:text-red-500" aria-label="Delete caption">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {openTemplatePopoverId === caption.id && (
                        <LineTemplatePopover
                          lineText={caption.text}
                          currentTemplateId={caption.templateId}
                          projectTemplateId={activeTemplate.id}
                          allTemplates={allTemplates}
                          favoriteIds={favoriteIds}
                          recentIds={recentTemplateIds}
                          selectedCount={selectedLineIds.length}
                          onUseForLine={(tplId) => handleAssignLineTemplate(caption.id, tplId)}
                          onResetLine={() => handleResetLineTemplate(caption.id)}
                          onApplyToAll={handleApplyTemplateToAll}
                          onApplyToSelected={handleApplyTemplateToSelected}
                          onClose={() => setOpenTemplatePopoverId(null)}
                        />
                      )}

                      {caption.alternatives?.length ? (
                        <div className="mt-1 flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                          {caption.alternatives.slice(0, 4).map((alternative) => (
                            <button
                              key={`${alternative.source}-${alternative.text}`}
                              type="button"
                              onClick={() => updateCaption(caption.id, { text: alternative.text, needsReview: false })}
                              className="rounded-full border border-amber-300 px-2 py-0.5 text-[10px] hover:bg-amber-50"
                              title={`${alternative.source} • ${Math.round(alternative.score * 100)}%`}
                            >
                              {alternative.text}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Drag handle: Left <-> Middle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize captions panel width"
          onPointerDown={(e) => startResize("left", e)}
          className="hidden cursor-col-resize items-center justify-center lg:flex"
        >
          <span className="h-12 w-1 rounded-full bg-[var(--border-strong)] hover:bg-[var(--primary)]" />
        </div>

        {/* Middle: Live Video Preview */}
        <div className="panel flex min-h-0 flex-col p-3" style={{ background: "var(--surface)" }}>
          <CaptionVideoPlayer
            key={file ? `${file.name}-${file.size}-${file.lastModified}` : "empty"}
            file={file}
            captions={captions}
            template={activeTemplate}
            captionStyle={effectiveStyle}
            allTemplates={allTemplates}
            seekRequest={seekRequest}
            onTimeUpdate={handlePlayerTime}
            onVideoDimensions={(w, h) => setVideoDims({ width: w, height: h })}
            onReplaceFile={() => fileRef.current?.click()}
            onCaptionStyleChange={setCaptionStyle}
          />
        </div>

        {/* Drag handle: Middle <-> Right */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize templates panel width"
          onPointerDown={(e) => startResize("right", e)}
          className="hidden cursor-col-resize items-center justify-center lg:flex"
        >
          <span className="h-12 w-1 rounded-full bg-[var(--border-strong)] hover:bg-[var(--primary)]" />
        </div>

        {/* Right: Templates & Customizer */}
        <CaptionDesignPanel
          activeTemplate={activeTemplate}
          outputScript={outputScript}
          customTemplates={customTemplates}
          favoriteIds={favoriteIds}
          featuredIds={featuredIds}
          style={captionStyle}
          onSelectTemplate={handleSelectTemplate}
          onResetToTemplate={() => setCaptionStyle(templateToCaptionStyle(activeTemplate))}
          onSaveCustomTemplate={handleSaveCustomTemplate}
          onDuplicateTemplate={handleDuplicateTemplate}
          onDeleteCustomTemplate={handleDeleteCustomTemplate}
          onToggleFavorite={toggleFavorite}
          onToggleFeatured={toggleFeatured}
          onResegmentByWordCount={(count) => {
            const nextSettings: CaptionLineSettings = { ...lineSettings, wordsPerLine: count };
            setLineSettings(nextSettings);
            saveCaptionLineSettings(projectKey, nextSettings);
            if (!captions.length) return;
            const next = segmentCaptionLines(captions, nextSettings);
            setCaptions(next);
            pushHistory(next);
          }}
          onChange={setCaptionStyle}
          videoWidth={videoDims.width}
          videoHeight={videoDims.height}
        />
        </div>

        {/* Drag handle: Upper studio <-> Bottom Timeline */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize timeline height"
          onPointerDown={(e) => startResize("timeline", e)}
          className="flex h-3 shrink-0 cursor-row-resize items-center justify-center"
        >
          <span className="h-1 w-16 rounded-full bg-[var(--border-strong)] hover:bg-[var(--primary)]" />
        </div>

        {/* Full-Width Bottom Timeline */}
        <div
          className="shrink-0 overflow-hidden"
          style={{ height: `${timelineHeight}px` }}
        >
          <CaptionTimeline
            captions={captions}
            currentTime={currentTime}
            duration={duration}
            selectedId={selectedId}
            pcmSamples={pcmSamples}
            onSeek={seekToTime}
            onSelectCaption={setSelectedId}
            onAddSegment={handleAddLine}
            onSplitSelected={() => selectedId && handleSplitById(selectedId)}
            onMergeSelected={() => selectedId && handleMergeWithNext(selectedId)}
          />
        </div>
      </div>
      <MyDictionaryModal
        open={dictOpen}
        entries={userDictionary}
        onClose={() => setDictOpen(false)}
        onChange={setUserDictionary}
      />
    </main>
  );
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

async function decodeFlacSamples(
  flacBytes: Uint8Array
): Promise<{ samples: Float32Array; sampleRate: number; duration: number } | null> {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx({ sampleRate: 16000 });
  try {
    const copy = new Uint8Array(flacBytes).buffer;
    const buffer = await ctx.decodeAudioData(copy);
    return {
      samples: buffer.getChannelData(0).slice(),
      sampleRate: buffer.sampleRate,
      duration: buffer.duration,
    };
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

async function getDuration(file: File) {
  return new Promise<number>((resolve) => {
    const video = document.createElement(file.type.startsWith("video") ? "video" : "audio");
    const url = URL.createObjectURL(file);
    video.src = url;
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(video.duration) ? video.duration : 60);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(60);
    };
  });
}