import React, { useState } from "react";
import {
  GraduationCap,
  Sparkles,
  BookOpen,
  CheckCircle2,
  Code2,
  Play,
  RotateCcw,
  Video,
  FileText,
  HelpCircle,
  Lightbulb,
  Calendar as CalendarIcon,
  AlertCircle,
  Layers,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Search,
  ArrowRight,
  ExternalLink,
  Plus,
  Trash2,
} from "lucide-react";
import confetti from "canvas-confetti";
import { CalendarView } from "./visual/CalendarView.tsx";
import { TimelineViewer } from "./visual/TimelineViewer.tsx";
import { TimelineEvent } from "./visual/types.ts";
import {
  STEM_CATEGORIES,
  STEM_FORMULA_LIBRARY,
  DEFAULT_FLASHCARDS,
  StemCategory,
  FlashcardItem,
  FlashcardMasteryStatus,
  filterFormulas,
  updateCardMastery,
  computeMasterySummary,
} from "../lib/studentLibrary.ts";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";

export const StudentCreatorModule: React.FC = () => {
  const [suiteMode, setSuiteMode] = useState<"student" | "creator">("student");

  // Student states
  const [studentTab, setStudentTab] = useState<"quiz" | "solver" | "flashcards" | "formulas" | "schedule">("quiz");
  const [quizTopic, setQuizTopic] = useState("Cellular Respiration and ATP Synthase");
  const [quizData, setQuizData] = useState<Array<{ question: string; options: string[]; answer: number; explanation: string }> | null>(null);
  const [quizSources, setQuizSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  // Math solver states
  const [mathProblem, setMathProblem] = useState("Find the derivative of f(x) = (3x^2 + 5x) * e^(2x) and evaluate f'(1).");
  const [mathSolution, setMathSolution] = useState<string | null>(null);
  const [mathSources, setMathSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [solvingMath, setSolvingMath] = useState(false);
  const [mathError, setMathError] = useState<string | null>(null);

  // Flashcards states
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_student_flashcards_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_FLASHCARDS;
  });
  const [masteryMap, setMasteryMap] = useState<Record<string, FlashcardMasteryStatus>>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_student_flashcard_mastery_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return {};
  });
  const [activeDeckFilter, setActiveDeckFilter] = useState<string>("All");
  const [activeCardIdx, setActiveCardIdx] = useState<number>(0);
  const [isCardFlipped, setIsCardFlipped] = useState<boolean>(false);
  const [showCardHint, setShowCardHint] = useState<boolean>(false);
  const [flashcardTopic, setFlashcardTopic] = useState<string>("");
  const [deckSources, setDeckSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [generatingDeck, setGeneratingDeck] = useState<boolean>(false);
  const [deckError, setDeckError] = useState<string | null>(null);

  // Formula Library states
  const [formulaCategory, setFormulaCategory] = useState<StemCategory>("All");
  const [formulaQuery, setFormulaQuery] = useState<string>("");
  const [formulaLiveBrief, setFormulaLiveBrief] = useState<{
    title: string;
    answer: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);
  const [verifyingFormulaId, setVerifyingFormulaId] = useState<string | null>(null);
  const [formulaVerifyError, setFormulaVerifyError] = useState<string | null>(null);

  const isoDateOffset = (days: number): string => {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const [studyEvents, setStudyEvents] = useState<Array<{
    id: string;
    title: string;
    date: string;
    time: string;
    category: "study";
    description: string;
  }>>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_study_schedule_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      { id: "s-1", title: "Organic Chemistry: Carbonyl Reaction Mechanisms", date: isoDateOffset(0), time: "09:30", category: "study", description: "Nucleophilic addition to aldehydes and ketones." },
      { id: "s-2", title: "Multivariable Calculus: Stokes' Theorem Exam", date: isoDateOffset(1), time: "11:00", category: "study", description: "Surface integrals and curl vector field analysis." },
      { id: "s-3", title: "Genomics Research Group Presentation", date: isoDateOffset(2), time: "15:00", category: "study", description: "Conformational folding and structure modeling review." },
      { id: "s-4", title: "Machine Learning: Attention Heads & KV Caching", date: isoDateOffset(4), time: "14:00", category: "study", description: "Scaling laws and inference optimization." },
    ];
  });
  const [newStudyTitle, setNewStudyTitle] = useState("");
  const [newStudyDate, setNewStudyDate] = useState(() => isoDateOffset(0));
  const [newStudyTime, setNewStudyTime] = useState("16:00");

  const handleAddStudyEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudyTitle.trim()) return;
    const item = {
      id: `s-${Date.now()}`,
      title: newStudyTitle.trim(),
      date: newStudyDate || isoDateOffset(0),
      time: newStudyTime || "16:00",
      category: "study" as const,
      description: "Custom scheduled study session",
    };
    const next = [item, ...studyEvents];
    setStudyEvents(next);
    setNewStudyTitle("");
    try {
      localStorage.setItem("sarvagya_study_schedule_v1", JSON.stringify(next));
    } catch {}
  };

  const DEFAULT_STUDENT_MILESTONES: TimelineEvent[] = [
    { id: "tl-1", timestamp: "Weeks 1 - 4", title: "Foundations & Linear Algebra", status: "completed", description: "Vector spaces, eigenvalues, and SVD decomposition." },
    { id: "tl-2", timestamp: "Weeks 5 - 8", title: "Differential Equations & Dynamics", status: "completed", description: "Phase portraits, Runge-Kutta numerical methods, and Laplace transforms." },
    { id: "tl-3", timestamp: "Weeks 9 - 12 (Active)", title: "Deep Generative Modeling & Multimodal Transformers", status: "current", description: "Cross-attention architectures, flow matching, and RLHF alignment." },
    { id: "tl-4", timestamp: "Weeks 13 - 16", title: "Capstone Synthesis & Autonomous Research Agents", status: "pending", description: "Publishable project defense and peer-reviewed code repository submission." },
  ];
  const [studentMilestones, setStudentMilestones] = useState<TimelineEvent[]>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_student_milestones_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_STUDENT_MILESTONES;
  });
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [newMilestoneWindow, setNewMilestoneWindow] = useState("Weeks 17 - 20");
  const [milestoneResearch, setMilestoneResearch] = useState<{
    title: string;
    answer: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);
  const [researchingMilestone, setResearchingMilestone] = useState(false);
  const [milestoneResearchError, setMilestoneResearchError] = useState<string | null>(null);

  const persistMilestones = (next: TimelineEvent[]) => {
    setStudentMilestones(next);
    try {
      localStorage.setItem("sarvagya_student_milestones_v1", JSON.stringify(next));
    } catch {}
  };

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim()) return;
    const created: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: newMilestoneWindow.trim() || "Upcoming",
      title: newMilestoneTitle.trim(),
      status: "pending",
      description: "Custom academic milestone added to syllabus tracker.",
    };
    persistMilestones([...studentMilestones, created]);
    setNewMilestoneTitle("");
  };

  const cycleStudentMilestone = (id: string) => {
    const order: TimelineEvent["status"][] = ["pending", "current", "completed"];
    persistMilestones(
      studentMilestones.map((m) => {
        if (m.id !== id) return m;
        const nextStatus = order[(order.indexOf(m.status) + 1) % order.length];
        return { ...m, status: nextStatus };
      })
    );
  };

  const handleDeleteStudentMilestone = (id: string) => {
    persistMilestones(studentMilestones.filter((m) => m.id !== id));
  };

  const handleResearchActiveMilestone = async () => {
    const target =
      studentMilestones.find((m) => m.status === "current") ||
      studentMilestones[0];
    if (!target || researchingMilestone) return;
    setResearchingMilestone(true);
    setMilestoneResearchError(null);
    try {
      const res = await fetch("/api/web/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Curate high-yield open-access lectures, papers, and interactive study references for syllabus milestone "${target.title}": ${target.description || ""}`,
          enableSearch: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Live research failed (HTTP ${res.status})`);
      }
      setMilestoneResearch({
        title: target.title,
        answer: data.synthesis || data.answer || data.reply || "Live study references retrieved.",
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err: any) {
      setMilestoneResearchError(err?.message || "Failed to fetch live syllabus study references.");
    } finally {
      setResearchingMilestone(false);
    }
  };

  // Creator states
  const [creatorTab, setCreatorTab] = useState<"script" | "studio">("script");
  const [scriptConcept, setScriptConcept] = useState("A 60-second viral breakdown of how CRISPR Cas9 gene editing works.");
  const [generatedScript, setGeneratedScript] = useState<string | null>(null);
  const [scriptSources, setScriptSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [generatingScript, setGeneratingScript] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);

  const DEFAULT_STUDIO_CODE = `<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .card { background: #1e293b; padding: 2rem; border-radius: 1rem; border: 1px solid #334155; text-align: center; }
    button { background: #06b6d4; color: white; border: none; padding: 0.5rem 1rem; border-radius: 0.5rem; font-weight: bold; cursor: pointer; }
    button:hover { background: #0891b2; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Interactive SARVAGYA Component</h2>
    <p>Live real-time execution engine active.</p>
    <button onclick="document.getElementById('status').innerText = 'Action verified at ' + new Date().toLocaleTimeString();">Click Action</button>
    <div id="status" style="margin-top: 10px; font-size: 12px; color: #38bdf8;"></div>
  </div>
</body>
</html>`;

  // Studio states
  const [studioCode, setStudioCode] = useState(DEFAULT_STUDIO_CODE);

  // Generate Interactive Quiz
  const handleGenerateQuiz = async () => {
    if (!quizTopic.trim() || generatingQuiz) return;
    setGeneratingQuiz(true);
    setSelectedAnswers({});
    setQuizSources([]);
    setQuizError(null);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Create a 3-question multiple-choice quiz about "${quizTopic}".
Respond ONLY with a valid JSON array of 3 objects with keys:
- "question" (string)
- "options" (array of 4 strings)
- "answer" (zero-indexed number: 0, 1, 2, or 3)
- "explanation" (string)
Do not include markdown blocks or other text.`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Quiz API failed (HTTP ${res.status})`);
      }
      const rawText = String(data.reply || "");
      const cleaned = rawText.replace(/```json/gi, "").replace(/```/g, "").trim();
      const jsonArrayMatch = cleaned.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(jsonArrayMatch ? jsonArrayMatch[0] : cleaned);
      if (Array.isArray(parsed) && parsed.length > 0) {
        setQuizData(parsed);
        setQuizSources(Array.isArray(data.sources) ? data.sources : []);
      } else {
        throw new Error("Quiz response did not return valid questions.");
      }
    } catch (e: any) {
      setQuizError(e?.message || "Failed to generate quiz. Please try again.");
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSelectOption = (qIdx: number, oIdx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }));
    if (quizData && quizData[qIdx]?.answer === oIdx) {
      try {
        confetti({ particleCount: 40, spread: 60, origin: { y: 0.7 } });
      } catch (e) {}
    }
  };

  // Solve Math / STEM
  const handleSolveMath = async () => {
    if (!mathProblem.trim() || solvingMath) return;
    setSolvingMath(true);
    setMathError(null);
    setMathSources([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Solve the following STEM / Math problem step-by-step with rigorous proof, explicit intermediate steps, and verified final answer:\n\n${mathProblem}`,
          model: "gemini-4-hydrogen",
          highThinking: true,
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || !data.reply) {
        throw new Error(data.error || `STEM Solver failed (HTTP ${res.status})`);
      }
      setMathSolution(data.reply);
      setMathSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (e: any) {
      setMathError(e?.message || "STEM Solver request failed.");
    } finally {
      setSolvingMath(false);
    }
  };

  const handleVerifyFormulaLive = async (formula: { id: string; title: string; expression: string; category: string }) => {
    if (verifyingFormulaId) return;
    setVerifyingFormulaId(formula.id);
    setFormulaVerifyError(null);
    setFormulaLiveBrief(null);
    try {
      const res = await fetch("/api/web/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Explain "${formula.title}" (${formula.expression}) in ${formula.category}: give its real-world scientific applications, derivation origin, and boundary conditions with live World Wide Web citations.`,
          mode: "academic",
          strictWebOnly: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || !data.answer) {
        throw new Error(data.error || `Live verification failed (HTTP ${res.status})`);
      }
      setFormulaLiveBrief({
        title: formula.title,
        answer: data.answer,
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err: any) {
      setFormulaVerifyError(err?.message || "Failed to fetch live WWW formula reference.");
    } finally {
      setVerifyingFormulaId(null);
    }
  };

  // Flashcard Helpers & AI Deck Generator
  const availableDecks = ["All", ...Array.from(new Set(flashcards.map((c) => c.deck)))];
  const visibleFlashcards =
    activeDeckFilter === "All"
      ? flashcards
      : flashcards.filter((c) => c.deck === activeDeckFilter);
  const safeCardIdx =
    visibleFlashcards.length > 0 ? Math.min(activeCardIdx, visibleFlashcards.length - 1) : 0;
  const activeCard = visibleFlashcards[safeCardIdx] || null;
  const masteryStats = computeMasterySummary(visibleFlashcards, masteryMap);
  const filteredFormulas = filterFormulas(STEM_FORMULA_LIBRARY, formulaQuery, formulaCategory);

  const handleMarkCard = (cardId: string, status: FlashcardMasteryStatus) => {
    const next = updateCardMastery(masteryMap, cardId, status);
    setMasteryMap(next);
    try {
      localStorage.setItem("sarvagya_student_flashcard_mastery_v1", JSON.stringify(next));
    } catch {}
    if (visibleFlashcards.length > 1) {
      setIsCardFlipped(false);
      setShowCardHint(false);
      setActiveCardIdx((idx) => (idx + 1) % visibleFlashcards.length);
    }
  };

  const handleGenerateFlashcardDeck = async () => {
    if (!flashcardTopic.trim() || generatingDeck) return;
    setGeneratingDeck(true);
    setDeckError(null);
    setDeckSources([]);
    const topicLabel = flashcardTopic.trim();
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Create 4 concise high-yield study flashcards about "${topicLabel}".
Respond ONLY with a valid JSON array of 4 objects with keys:
- "front" (string question/prompt)
- "back" (string crisp explanation)
- "hint" (short hint string)
Do not include markdown code fences or prose.`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Flashcard API failed (HTTP ${res.status})`);
      }
      const rawText = String(data.reply || "");
      const cleaned = rawText.replace(/```json/gi, "").replace(/```/g, "").trim();
      const jsonArrayMatch = cleaned.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(jsonArrayMatch ? jsonArrayMatch[0] : cleaned);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error("Response did not contain valid flashcards.");
      }
      const newItems: FlashcardItem[] = parsed.slice(0, 8).map((item: any, idx: number) => ({
        id: `fc-ai-${Date.now()}-${idx}`,
        deck: topicLabel,
        front: String(item.front || `Question ${idx + 1}`).trim(),
        back: String(item.back || "").trim(),
        hint: String(item.hint || "Recall core principle").trim(),
      }));
      const merged = [...newItems, ...flashcards];
      setFlashcards(merged);
      setActiveDeckFilter(topicLabel);
      setActiveCardIdx(0);
      setIsCardFlipped(false);
      setShowCardHint(false);
      setDeckSources(Array.isArray(data.sources) ? data.sources : []);
      setFlashcardTopic("");
      try {
        localStorage.setItem("sarvagya_student_flashcards_v1", JSON.stringify(merged));
      } catch {}
    } catch (e: any) {
      setDeckError(e?.message || "Failed to generate AI flashcard deck.");
    } finally {
      setGeneratingDeck(false);
    }
  };

  // Generate Creator Script
  const handleGenerateScript = async () => {
    if (!scriptConcept.trim() || generatingScript) return;
    setGeneratingScript(true);
    setScriptError(null);
    setScriptSources([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Write a compelling viral video production script for concept: "${scriptConcept}".
Include:
- Hook (0-5s) with visual direction
- Body pacing with b-roll camera cues
- Call to Action & punchline`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || !data.reply) {
        throw new Error(data.error || `Script generation failed (HTTP ${res.status})`);
      }
      setGeneratedScript(data.reply);
      setScriptSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (e: any) {
      setScriptError(e?.message || "Script generation request failed.");
    } finally {
      setGeneratingScript(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Suite Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
              <GraduationCap className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Student &amp; Creator Intelligence</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
              🇮🇳 Made in India • Aryan Sharma
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Created by Aryan Sharma. Personalized academic mastery, step-by-step STEM solver, viral content architect, and study timeline analytics.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-none">
          <button
            onClick={() => setSuiteMode("student")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              suiteMode === "student"
                ? "bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-500/30"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Student Tools</span>
          </button>
          <button
            onClick={() => setSuiteMode("creator")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              suiteMode === "creator"
                ? "bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-500/30"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Creator Suite</span>
          </button>
        </div>
      </div>

      {/* STUDENT TOOLS */}
      {suiteMode === "student" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            <button
              onClick={() => setStudentTab("quiz")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                studentTab === "quiz" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Flash Quiz &amp; Mastery
            </button>
            <button
              onClick={() => setStudentTab("solver")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                studentTab === "solver" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Step-by-Step STEM Solver
            </button>
            <button
              onClick={() => setStudentTab("flashcards")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                studentTab === "flashcards" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Flashcards &amp; Spaced Review
            </button>
            <button
              onClick={() => setStudentTab("formulas")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                studentTab === "formulas" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              Formula Library
            </button>
            <button
              onClick={() => setStudentTab("schedule")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                studentTab === "schedule" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Academic Agenda &amp; Milestones
            </button>
          </div>

          {studentTab === "quiz" && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={quizTopic}
                    onChange={(e) => setQuizTopic(e.target.value)}
                    placeholder="Enter study topic (e.g. Photosynthesis, Special Relativity, Discrete Math)..."
                    className="flex-1 px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    onClick={handleGenerateQuiz}
                    disabled={generatingQuiz || !quizTopic.trim()}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 shadow-sm dark:shadow-md dark:shadow-indigo-950/40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{generatingQuiz ? "Generating Quiz..." : "Create Interactive Quiz"}</span>
                  </button>
                </div>
              </div>

              {quizError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{quizError}</span>
                </div>
              )}

              {quizData && (
                <div className="space-y-4">
                  {quizData.map((item, qIdx) => {
                    const hasSelected = selectedAnswers[qIdx] !== undefined;
                    return (
                      <div key={qIdx} className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm dark:shadow-none">
                        <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {qIdx + 1}. {item.question}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {item.options.map((opt, oIdx) => {
                            const isChosen = selectedAnswers[qIdx] === oIdx;
                            const isCorrect = item.answer === oIdx;
                            let btnStyle = "bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700";

                            if (hasSelected) {
                              if (isCorrect) {
                                btnStyle = "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40";
                              } else if (isChosen && !isCorrect) {
                                btnStyle = "bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40";
                              }
                            }

                            return (
                              <button
                                key={oIdx}
                                onClick={() => handleSelectOption(qIdx, oIdx)}
                                disabled={hasSelected}
                                className={`p-3 rounded-xl text-xs font-medium text-left border transition-all ${btnStyle}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {hasSelected && (
                          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-700 dark:text-slate-300">
                            <span className="font-semibold text-indigo-700 dark:text-indigo-400">Explanation: </span>
                            {item.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {quizSources.length > 0 && (
                    <div className="p-4 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">Verified Quiz Sources:</span>
                      {quizSources.map((s, idx) => (
                        <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1">
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {studentTab === "solver" && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm dark:shadow-none">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  STEM Problem or Proof to Solve with Gemini Deep Reasoning Solver
                </label>
                <textarea
                  rows={3}
                  value={mathProblem}
                  onChange={(e) => setMathProblem(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleSolveMath}
                  disabled={solvingMath || !mathProblem.trim()}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{solvingMath ? "Computing Rigorous Proof..." : "Solve Step-by-Step"}</span>
                </button>
              </div>

              {mathError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{mathError}</span>
                </div>
              )}

              {mathSolution && (
                <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm dark:shadow-none">
                  <h3 className="font-bold text-sm text-indigo-700 dark:text-indigo-400 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Verified Mathematical &amp; STEM Solution:
                  </h3>
                  <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap font-mono">
                    {mathSolution}
                  </div>
                  {mathSources.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">Verified Sources:</span>
                      {mathSources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                        >
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {studentTab === "flashcards" && (
            <div className="space-y-4">
              {/* AI Deck Generator & Mastery Bar */}
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={flashcardTopic}
                    onChange={(e) => setFlashcardTopic(e.target.value)}
                    placeholder="Generate new flashcard deck (e.g. Thermodynamics, SQL Indexing, Organic Stereo)..."
                    className="flex-1 px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateFlashcardDeck}
                    disabled={generatingDeck || !flashcardTopic.trim()}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{generatingDeck ? "Generating Deck..." : "Generate AI Deck"}</span>
                  </button>
                </div>

                {deckError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{deckError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {availableDecks.map((deckName) => (
                      <button
                        key={deckName}
                        type="button"
                        onClick={() => {
                          setActiveDeckFilter(deckName);
                          setActiveCardIdx(0);
                          setIsCardFlipped(false);
                          setShowCardHint(false);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                          activeDeckFilter === deckName
                            ? "bg-indigo-50 dark:bg-indigo-500/20 border-indigo-300 dark:border-indigo-500/50 text-indigo-700 dark:text-indigo-200"
                            : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                      >
                        {deckName}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400">{masteryStats.known} Known</span>
                    <span className="text-amber-700 dark:text-amber-400">{masteryStats.review} Review</span>
                    <span className="text-slate-700 dark:text-slate-300 font-bold">{masteryStats.masteredPercent}% Mastery</span>
                  </div>
                </div>
                {deckSources.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300">Verified Deck Sources:</span>
                    {deckSources.map((s, idx) => (
                      <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1">
                        {s.title} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Interactive Flip Card */}
              {activeCard ? (
                <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm dark:shadow-none">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-semibold">
                      {activeCard.deck}
                    </span>
                    <span className="font-mono">
                      Card {safeCardIdx + 1} / {visibleFlashcards.length}
                      {masteryMap[activeCard.id] ? ` · ${masteryMap[activeCard.id].toUpperCase()}` : ""}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-testid="flashcard-surface"
                    onClick={() => setIsCardFlipped((f) => !f)}
                    className="w-full min-h-[180px] p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:border-indigo-500/60 transition text-left flex flex-col justify-between gap-4"
                  >
                    <div className="text-[11px] uppercase tracking-wider font-bold text-indigo-700 dark:text-indigo-400">
                      {isCardFlipped ? "Answer & Explanation (Click to flip front)" : "Prompt (Click card to reveal answer)"}
                    </div>
                    <div className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                      {isCardFlipped ? activeCard.back : activeCard.front}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isCardFlipped ? "Grade yourself below to update spaced mastery" : "Test recall before flipping"}
                    </div>
                  </button>

                  {showCardHint && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
                      <strong>Hint:</strong> {activeCard.hint}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCardFlipped(false);
                          setShowCardHint(false);
                          setActiveCardIdx((idx) => (idx - 1 + visibleFlashcards.length) % visibleFlashcards.length);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Prev
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCardFlipped((f) => !f)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                      >
                        {isCardFlipped ? "Show Front" : "Flip Card"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCardHint((h) => !h)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-semibold"
                      >
                        {showCardHint ? "Hide Hint" : "Show Hint"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCardFlipped(false);
                          setShowCardHint(false);
                          setActiveCardIdx((idx) => (idx + 1) % visibleFlashcards.length);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkCard(activeCard.id, "review")}
                        className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/20 hover:bg-amber-100 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                      >
                        Need Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkCard(activeCard.id, "known")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                      >
                        Mark Known
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-center text-xs text-slate-500 dark:text-slate-400">
                  No flashcards in this filter yet.
                </div>
              )}
            </div>
          )}

          {studentTab === "formulas" && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm dark:shadow-none">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 dark:text-slate-500" />
                    <input
                      type="text"
                      value={formulaQuery}
                      onChange={(e) => setFormulaQuery(e.target.value)}
                      placeholder="Search formulas across Physics, Math, Chemistry, CS (e.g. Schrödinger, Bayes, Gibbs, Attention)..."
                      className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STEM_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFormulaCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                          formulaCategory === cat
                            ? "bg-indigo-600 border-indigo-500 text-white"
                            : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {formulaVerifyError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formulaVerifyError}</span>
                </div>
              )}

              {formulaLiveBrief && (
                <div
                  id="formulaLiveBrief"
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-cyan-300 dark:border-cyan-500/40 space-y-3 text-xs shadow-sm dark:shadow-none"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span>Live Google &amp; WWW Verification: {formulaLiveBrief.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormulaLiveBrief(null)}
                      className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Dismiss
                    </button>
                  </div>
                  <SimpleMarkdownBlock text={formulaLiveBrief.answer} />
                  {formulaLiveBrief.sources.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-cyan-700 dark:text-cyan-300">Live Sources:</span>
                      {formulaLiveBrief.sources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                        >
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredFormulas.map((formula) => (
                  <div
                    key={formula.id}
                    className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-3 shadow-sm dark:shadow-none"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{formula.title}</h3>
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold shrink-0">
                          {formula.category}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-sm text-cyan-700 dark:text-cyan-300 overflow-x-auto">
                        {formula.expression}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <strong className="text-slate-700 dark:text-slate-300">Variables:</strong> {formula.variables}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <strong className="text-slate-700 dark:text-slate-300">Units:</strong> {formula.units}
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{formula.summary}</p>
                    </div>

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={Boolean(verifyingFormulaId)}
                        onClick={() => handleVerifyFormulaLive(formula)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                        <span>{verifyingFormulaId === formula.id ? "Fetching WWW..." : "Verify Live (Google/Wiki)"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMathProblem(formula.practicePrompt);
                          setMathSolution(null);
                          setMathError(null);
                          setStudentTab("solver");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <span>Explain &amp; Practice in Solver</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {filteredFormulas.length === 0 && (
                  <div className="md:col-span-2 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-center text-xs text-slate-500 dark:text-slate-400">
                    No formulas matched your search. Clear the filter to inspect all 16 STEM formulas.
                  </div>
                )}
              </div>
            </div>
          )}

          {studentTab === "schedule" && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddStudyEvent}
                className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-end gap-3 shadow-sm dark:shadow-none"
              >
                <div className="flex-1 min-w-[200px] space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Add Study Session or Exam</label>
                  <input
                    type="text"
                    value={newStudyTitle}
                    onChange={(e) => setNewStudyTitle(e.target.value)}
                    placeholder="e.g. Linear Algebra Eigenvalues Problem Set..."
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Date</label>
                  <input
                    type="date"
                    value={newStudyDate}
                    onChange={(e) => setNewStudyDate(e.target.value)}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Time</label>
                  <input
                    type="time"
                    value={newStudyTime}
                    onChange={(e) => setNewStudyTime(e.target.value)}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!newStudyTitle.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  Add Session
                </button>
              </form>

              <CalendarView
                title="Academic Assignment & Lecture Agenda"
                events={studyEvents}
              />

              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Syllabus Milestone Controls &amp; Live Research</h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Persisted in your browser. Add milestones, toggle progress, or pull live Google Search study references for the active milestone.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResearchActiveMilestone}
                      disabled={researchingMilestone || studentMilestones.length === 0}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{researchingMilestone ? "Researching..." : "Research Active Milestone Live"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => persistMilestones(DEFAULT_STUDENT_MILESTONES)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1 border border-slate-300 dark:border-slate-700"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>
                </div>

                <form onSubmit={handleAddMilestone} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <input
                    type="text"
                    value={newMilestoneTitle}
                    onChange={(e) => setNewMilestoneTitle(e.target.value)}
                    placeholder="New milestone topic (e.g. Reinforcement Learning Policy Gradients)"
                    aria-label="New syllabus milestone title"
                    className="sm:col-span-2 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={newMilestoneWindow}
                    onChange={(e) => setNewMilestoneWindow(e.target.value)}
                    placeholder="Window (e.g. Weeks 17 - 20)"
                    aria-label="New syllabus milestone timeline"
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!newMilestoneTitle.trim()}
                    className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Milestone
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  {studentMilestones.map((m) => (
                    <div
                      key={m.id}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => cycleStudentMilestone(m.id)}
                        className="font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                        title="Click to cycle milestone status"
                      >
                        {m.title} ({m.status})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteStudentMilestone(m.id)}
                        aria-label={`Remove milestone ${m.title}`}
                        className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>

                {milestoneResearchError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{milestoneResearchError}</span>
                  </div>
                )}

                {milestoneResearch && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-indigo-300 dark:border-indigo-500/30 space-y-2.5 text-xs">
                    <div className="font-bold text-indigo-700 dark:text-indigo-300">
                      Live Web Study Guide: {milestoneResearch.title}
                    </div>
                    <div className="max-h-64 overflow-y-auto pr-1">
                      <SimpleMarkdownBlock text={milestoneResearch.answer} />
                    </div>
                    {milestoneResearch.sources.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-indigo-700 dark:text-indigo-300">Verified Resources:</span>
                        {milestoneResearch.sources.map((s, idx) => (
                          <a
                            key={idx}
                            href={s.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                          >
                            {s.title} <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <TimelineViewer
                title="Semester Syllabus Milestone Tracker"
                description="Persistent progress towards academic mastery & research milestones"
                events={studentMilestones}
              />
            </div>
          )}
        </div>
      )}

      {/* CREATOR SUITE */}
      {suiteMode === "creator" && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            <button
              onClick={() => setCreatorTab("script")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                creatorTab === "script" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              Content Script Architect
            </button>
            <button
              onClick={() => setCreatorTab("studio")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                creatorTab === "studio" ? "bg-indigo-600 text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Interactive Code Studio
            </button>
          </div>

          {creatorTab === "script" && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm dark:shadow-none">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Video Concept, Channel Theme or Topic
                </label>
                <textarea
                  rows={3}
                  value={scriptConcept}
                  onChange={(e) => setScriptConcept(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleGenerateScript}
                  disabled={generatingScript || !scriptConcept.trim()}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{generatingScript ? "Architecting Script..." : "Generate Viral Script"}</span>
                </button>
              </div>

              {scriptError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{scriptError}</span>
                </div>
              )}

              {generatedScript && (
                <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm dark:shadow-none">
                  <h3 className="font-bold text-sm text-indigo-700 dark:text-indigo-400 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    Production-Ready Script Outline:
                  </h3>
                  <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {generatedScript}
                  </div>
                  {scriptSources.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">Verified Sources:</span>
                      {scriptSources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                        >
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {creatorTab === "studio" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-xs text-slate-700 dark:text-slate-300">HTML / CSS / JS Editor</h3>
                  <button
                    type="button"
                    onClick={() => setStudioCode(DEFAULT_STUDIO_CODE)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] flex items-center gap-1 border border-slate-300 dark:border-slate-700 transition"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Code
                  </button>
                </div>
                <textarea
                  rows={16}
                  value={studioCode}
                  onChange={(e) => setStudioCode(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-3">
                <h3 className="font-bold text-xs text-slate-700 dark:text-slate-300">Live Component Preview</h3>
                <iframe
                  title="Live Studio Preview"
                  srcDoc={studioCode}
                  sandbox="allow-scripts"
                  className="w-full h-[360px] bg-white rounded-xl border border-slate-300 dark:border-slate-800 shadow-inner"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
