"use client";

import { Camera, CheckCircle2, FileAudio, ImageUp, Loader2, Mic, RotateCcw, Sparkles, Square, Type } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { analyzeExpensesAction } from "@/actions/intake";
import { FormError } from "@/components/forms/form-field";
import { prepareImage } from "@/components/shared/image-prep";
import { Money, NativeSelect, Pill } from "@/components/shared/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { CATEGORY_LABELS } from "@/lib/labels";
import { formatNumber, formatQty, toDecimal } from "@/lib/money";
import type { IntakeResultDTO } from "@/lib/services/receipt-intake";
import { cn } from "@/lib/utils";
import { AnomalyPills } from "./expense-badges";
import { MAX_RECORDING_SECONDS, WavRecorder } from "./wav-recorder";

type Mode = "image" | "audio" | "text";

interface Props {
  projects: { id: string; name: string; code: string }[];
  /** Pre-selects (and hides the picker for) a single project, e.g. inside the project page. */
  projectId?: string;
  aiReady: boolean;
  canApprove: boolean;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "brand";
  triggerSize?: "default" | "lg";
  triggerClassName?: string;
}

const MODES: { key: Mode; label: string; icon: typeof Camera }[] = [
  { key: "image", label: "Qaimə şəkli", icon: Camera },
  { key: "audio", label: "Səs yaz", icon: Mic },
  { key: "text", label: "Mətn", icon: Type },
];

/**
 * "AI Qaimə / Səs Yüklə" — receipt photo, voice note or text → AI extraction → pending expense batch.
 * Doubles as the live sales demo of the Telegram flow without leaving the browser.
 */
export function AiIntakeDialog({ projects, projectId, aiReady, canApprove, triggerLabel = "AI Qaimə / Səs Yüklə", triggerVariant = "outline", triggerSize = "default", triggerClassName }: Props) {
  const [open, setOpen] = useState(false);
  const [instance, setInstance] = useState(0);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setInstance((i) => i + 1);
      }}
    >
      <DialogTrigger
        render={
          <Button variant={triggerVariant} size={triggerSize} className={triggerClassName}>
            <Sparkles /> {triggerLabel}
          </Button>
        }
      />
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>AI ilə xərc daxil et</DialogTitle>
          <DialogDescription>Qaimənin şəklini çəkin, səsli mesaj yazın və ya mətn göndərin — AI sətirləri ayırıb təsdiqə göndərəcək.</DialogDescription>
        </DialogHeader>
        {aiReady ? (
          <IntakeBody key={instance} projects={projects} projectId={projectId} canApprove={canApprove} onClose={() => setOpen(false)} />
        ) : (
          <div className="rounded-2xl border border-warning/40 bg-warning/5 p-4 text-sm">
            <p className="font-medium">AI analiz hələ qurulmayıb</p>
            <p className="mt-1 text-muted-foreground">
              Serverdə <code className="font-mono text-xs">AI_PROVIDER</code> və müvafiq API açarı (<code className="font-mono text-xs">OPENAI_API_KEY</code> və ya{" "}
              <code className="font-mono text-xs">GEMINI_API_KEY</code>) təyin edildikdən sonra bu funksiya aktivləşəcək. O vaxta qədər xərcləri “Xərc əlavə et” ilə əl ilə daxil
              edin.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function IntakeBody({ projects, projectId, canApprove, onClose }: { projects: Props["projects"]; projectId?: string; canApprove: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("image");
  const [target, setTarget] = useState(projectId ?? (projects.length === 1 ? projects[0]!.id : ""));
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [audio, setAudio] = useState<{ blob: Blob; url: string } | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IntakeResultDTO | null>(null);
  const [pending, startTransition] = useTransition();

  // Object URLs are revoked when replaced or on unmount.
  useEffect(() => () => void (image && URL.revokeObjectURL(image.url)), [image]);
  useEffect(() => () => void (audio && URL.revokeObjectURL(audio.url)), [audio]);

  const ready = Boolean(target) && (mode === "image" ? image : mode === "audio" ? audio : text.trim().length >= 3);

  const submit = () => {
    setError(null);
    const fd = new FormData();
    fd.set("projectId", target);
    fd.set("mode", mode);
    if (mode === "image" && image) fd.set("file", image.blob, "receipt.jpg");
    if (mode === "audio" && audio) fd.set("file", audio.blob, "voice.wav");
    if (mode === "text") fd.set("text", text);
    startTransition(async () => {
      const r = await analyzeExpensesAction(fd);
      if (r.ok) {
        setResult(r.data);
        toast.success(r.message ?? "Təsdiqə göndərildi.");
      } else {
        setError(r.error);
      }
    });
  };

  if (result) {
    return (
      <IntakeResult
        result={result}
        canApprove={canApprove}
        onAgain={() => {
          setResult(null);
          setImage(null);
          setAudio(null);
          setText("");
        }}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="grid gap-4">
      {!projectId ? (
        <div className="grid gap-1.5">
          <Label htmlFor="intake-project">Obyekt</Label>
          <NativeSelect id="intake-project" value={target} onChange={(e) => setTarget(e.target.value)} disabled={pending}>
            <option value="">— Obyekt seçin —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Mənbə növü">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode === m.key}
            disabled={pending}
            onClick={() => {
              setMode(m.key);
              setError(null);
            }}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-full px-2 py-2 text-sm font-medium transition-colors",
              mode === m.key ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <m.icon className="size-4" /> {m.label}
          </button>
        ))}
      </div>

      {mode === "image" ? <ImagePicker image={image} onChange={setImage} disabled={pending} /> : null}
      {mode === "audio" ? <AudioCapture audio={audio} onChange={setAudio} disabled={pending} onError={setError} /> : null}
      {mode === "text" ? (
        <div className="grid gap-1.5">
          <Label htmlFor="intake-text">Prorabın mesajı</Label>
          <textarea
            id="intake-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            disabled={pending}
            placeholder="10 kisə sement 9 manatdan, 30 manat fəhlə, taksi 15 man"
            className="min-h-28 rounded-2xl border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
      ) : null}

      <FormError message={error} />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" size="lg" onClick={onClose} disabled={pending}>
          Ləğv et
        </Button>
        <Button size="lg" onClick={submit} disabled={!ready || pending}>
          {pending ? (
            <>
              <Loader2 className="animate-spin" /> AI analiz edir…
            </>
          ) : (
            <>
              <Sparkles /> Analiz et və təsdiqə göndər
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function ImagePicker({ image, onChange, disabled }: { image: { blob: Blob; url: string } | null; onChange: (v: { blob: Blob; url: string } | null) => void; disabled: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  return (
    <div className="grid gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        aria-label="Qaimə şəkli"
        disabled={disabled}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setPreparing(true);
          const blob = await prepareImage(file);
          setPreparing(false);
          onChange({ blob, url: URL.createObjectURL(blob) });
        }}
      />
      {image ? (
        <div className="relative overflow-hidden rounded-2xl border bg-muted/30">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
          <img src={image.url} alt="Seçilmiş qaimə" className="mx-auto max-h-80 object-contain" />
          <Button variant="secondary" size="sm" className="absolute top-2 right-2" onClick={() => inputRef.current?.click()} disabled={disabled}>
            <RotateCcw /> Dəyiş
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || preparing}
          className="grid place-items-center gap-2 rounded-2xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
        >
          {preparing ? <Loader2 className="size-7 animate-spin" /> : <ImageUp className="size-7" />}
          <span className="font-medium text-foreground">Qaimənin şəklini çəkin və ya seçin</span>
          <span className="text-xs">JPEG, PNG, WebP · əl yazısı da oxunur</span>
        </button>
      )}
    </div>
  );
}

function AudioCapture({
  audio,
  onChange,
  disabled,
  onError,
}: {
  audio: { blob: Blob; url: string } | null;
  onChange: (v: { blob: Blob; url: string } | null) => void;
  disabled: boolean;
  onError: (message: string | null) => void;
}) {
  const recorder = useRef<WavRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const stop = async () => {
    const r = recorder.current;
    recorder.current = null;
    setRecording(false);
    setLevel(0);
    const blob = await r?.stop();
    if (blob) onChange({ blob, url: URL.createObjectURL(blob) });
  };

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_RECORDING_SECONDS) void stop();
    }, 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stop` only reads refs
  }, [recording]);

  // Release the microphone if the dialog closes mid-recording.
  useEffect(() => () => void recorder.current?.release(), []);

  const start = async () => {
    onError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      onError("Bu brauzer səs yazmağı dəstəkləmir. Səs faylı seçin.");
      return;
    }
    try {
      const r = new WavRecorder();
      await r.start((peak) => setLevel(peak));
      recorder.current = r;
      onChange(null);
      setSeconds(0);
      setRecording(true);
    } catch {
      onError("Mikrofona icazə verilmədi. Brauzerin ünvan sətrindən mikrofon icazəsini aktivləşdirin.");
    }
  };

  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="grid gap-3 rounded-2xl border p-4">
      <div className="flex flex-wrap items-center gap-3">
        {recording ? (
          <Button variant="destructive" size="lg" onClick={() => void stop()}>
            <Square /> Dayandır · {mmss}
          </Button>
        ) : (
          <Button size="lg" onClick={() => void start()} disabled={disabled}>
            <Mic /> {audio ? "Yenidən yaz" : "Yazmağa başla"}
          </Button>
        )}
        <Button variant="outline" size="lg" onClick={() => fileRef.current?.click()} disabled={disabled || recording}>
          <FileAudio /> Fayl seç
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.ogg,.oga,.m4a,.mp3,.wav,.webm"
          className="sr-only"
          aria-label="Səs faylı"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onChange({ blob: file, url: URL.createObjectURL(file) });
          }}
        />
      </div>
      {recording ? (
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-danger transition-[width] duration-100" style={{ width: `${Math.min(100, level * 140)}%` }} />
        </div>
      ) : null}
      {audio && !recording ? <audio controls src={audio.url} className="w-full" /> : null}
      <p className="text-xs text-muted-foreground">
        Məs.: “Dərnəgüldən on kisə Norm sement aldım, doqquz manatdan, üstəlik otuz manat fəhlə pulu.” Maksimum {MAX_RECORDING_SECONDS / 60} dəqiqə.
      </p>
    </div>
  );
}

function IntakeResult({ result, canApprove, onAgain, onClose }: { result: IntakeResultDTO; canApprove: boolean; onAgain: () => void; onClose: () => void }) {
  const lowConfidence = toDecimal(result.overallConfidence).lt("0.75");
  const anomalyCount = result.lines.filter((l) => l.anomalies.length > 0).length;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border bg-success/5 p-3">
        <div className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 size-5 text-success" />
          <div>
            <p className="font-medium">
              {result.lines.length} sətir təsdiqə göndərildi · <Money value={result.total} />
            </p>
            <p className="text-sm text-muted-foreground">{result.vendorName ?? "Satıcı göstərilməyib"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          <Pill tone={lowConfidence ? "warning" : "neutral"}>AI: {formatNumber(toDecimal(result.overallConfidence).times(100), 0)}%</Pill>
          {anomalyCount > 0 ? <Pill tone="danger">{anomalyCount} anomaliya</Pill> : null}
        </div>
      </div>

      {result.sourceText ? (
        <blockquote className="rounded-2xl border-l-4 bg-muted/40 px-3 py-2 text-sm italic">“{result.sourceText}”</blockquote>
      ) : result.summary ? (
        <p className="text-sm text-muted-foreground">{result.summary}</p>
      ) : null}

      <ul className="divide-y rounded-2xl border">
        {result.lines.map((l) => (
          <li key={l.id} className="grid gap-1 p-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <span className="font-medium">{l.itemName}</span>
              <Money value={l.totalAmount} className="font-semibold" />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="tabular">
                {formatQty(l.quantity)} {l.unit} × {formatNumber(l.unitPrice)} ₼
              </span>
              <span>{CATEGORY_LABELS[l.category]}</span>
              <span className={l.estimateItemName ? undefined : "text-warning"}>{l.estimateItemName ? `Smeta: ${l.estimateItemName}` : "Smetadan kənar"}</span>
              {l.mathCorrected ? <span className="text-warning">qiymət cəmdən hesablandı</span> : null}
            </div>
            {l.anomalies.length > 0 ? <AnomalyPills reasons={l.anomalies} /> : null}
          </li>
        ))}
      </ul>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" size="lg" onClick={onAgain}>
          <RotateCcw /> Yenisini yüklə
        </Button>
        {canApprove ? (
          <Link href="/approvals" onClick={onClose} className={buttonVariants({ size: "lg" })}>
            Təsdiq mərkəzinə keç
          </Link>
        ) : (
          <Link href={`/projects/${result.projectId}?tab=expenses&status=pending`} onClick={onClose} className={buttonVariants({ size: "lg" })}>
            Göndərdiyim xərclər
          </Link>
        )}
      </div>
    </div>
  );
}
