"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileImage, FileSpreadsheet, FileText, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AI_ACCEPT_ATTR, IMAGE_TYPES, MAX_UPLOAD_BYTES } from "@/config/ai";
import { holdingSchema } from "@/lib/holdings/schema";
import { importIntoPortfolio } from "@/lib/storage/browser";
import { refreshPrices } from "@/lib/storage/browser-refresh";
import { hasSubtype } from "@/config/subtypes";
import { fetchPricesAction } from "@/app/holdings/actions";
import { lookupSectorsWithClaude, lookupSubtypesWithClaude, readWithClaude, reviewWithClaude } from "@/lib/ai/client";
import { addClaudeSectors, marketExtras, marketLookupTickers, sectorsForClaude, stillBlank, withExtras, type ExtrasMap } from "@/lib/import/enrich";
import { matchColumns, missingRequired, type ColumnMap } from "@/lib/import/columns";
import { parseImportRows } from "@/lib/import/normalize";
import { ACCEPT_ATTR, ACCEPTED_EXTENSIONS, readSpreadsheet } from "@/lib/import/parse-file";
import type { Table } from "@/lib/import/table";
import { ColumnMapper } from "./column-mapper";
import type { HoldingClass } from "@/lib/portfolio/types";
import { classify, ImportPreview, lotKey, type ExistingLot, type Mode, type ReviewState } from "./import-preview";
import { cn } from "@/lib/utils";

export function ImportDialog({
  existing,
  buttonLabel = "Import",
  prominent = false,
  buttonClassName,
}: {
  /** Current holdings, used to flag repeated tickers, show the averaged result and warn before replacing. */
  existing: ExistingLot[];
  /** Text on the button that opens the dialog. */
  buttonLabel?: string;
  /** Filled amber button (for the empty dashboard) instead of the small outline one. */
  prominent?: boolean;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={prominent ? "default" : "outline"}
        size={prominent ? "default" : "sm"}
        className={buttonClassName}
        onClick={() => setOpen(true)}
      >
        <Upload /> {buttonLabel}
      </Button>
      <ImportFlowDialog existing={existing} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The import window itself, opened and closed by whoever uses it. `initial` hands it a file chosen elsewhere (the Upload page). */
export function ImportFlowDialog({
  existing,
  open,
  onOpenChange,
  initial,
  onImported,
}: {
  existing: ExistingLot[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: InitialFile;
  /** Called when the import has been saved. */
  onImported?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-4xl">
        {open && <ImportBody existing={existing} close={() => onOpenChange(false)} initial={initial} onImported={onImported} />}
      </DialogContent>
    </Dialog>
  );
}

/** A file already chosen: which kind of reader it goes to ("table" = CSV/Excel, "ai" = screenshot or PDF) and whether it adds or replaces. */
export interface InitialFile {
  kind: "table" | "ai";
  file: File;
  mode: Mode;
}

type Step = "mode" | "choose" | "map" | "preview";

function ImportBody({
  existing,
  close,
  initial,
  onImported,
}: {
  existing: ExistingLot[];
  close: () => void;
  initial?: InitialFile;
  onImported?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>(initial ? "choose" : "mode");
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<Table | null>(null);
  const [map, setMap] = useState<ColumnMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(initial?.mode ?? "add");
  // Repeated tickers the user unticked (kept out of the import).
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [defaultClass, setDefaultClass] = useState<HoldingClass>("Equities");
  const [done, setDone] = useState<string | null>(null);
  // Screenshot / PDF read by Claude
  const aiRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<string | null>(null); // name of the file Claude is reading
  const [readByClaude, setReadByClaude] = useState(false);
  const [aiIssues, setAiIssues] = useState<string[]>([]);
  const [review, setReview] = useState<ReviewState>({ status: "idle" });
  // The automatic Claude check runs once per loaded CSV/Excel file.
  const autoChecked = useRef(false);
  // What was looked up for rows the file left blank (sector, country, maturity / type), keyed "Asset Class:TICKER".
  // `looked` = rows already asked about, so each row is looked up once however often the preview changes.
  const looked = useRef<Set<string>>(new Set());
  const [extras, setExtras] = useState<ExtrasMap>({});
  const [lookingUp, setLookingUp] = useState(false);

  const existingMap = useMemo(() => new Map(existing.map((e) => [lotKey(e.assetClass, e.ticker), e])), [existing]);
  const parsed = useMemo(
    () => (table && map ? parseImportRows(table.rows, table.headers, { columns: map, headerRow: table.headerRow, defaultAssetClass: defaultClass }) : null),
    [table, map, defaultClass],
  );
  const view = parsed ? classify(parsed, existingMap, mode, excluded) : null;

  const reset = () => {
    setStep("choose");
    setExcluded(new Set());
    setTable(null);
    setMap(null);
    setError(null);
    setReadByClaude(false);
    setAiIssues([]);
    setReview({ status: "idle" });
    autoChecked.current = false;
    looked.current = new Set();
    setExtras({});
    setLookingUp(false);
    if (fileRef.current) fileRef.current.value = "";
    if (aiRef.current) aiRef.current.value = "";
  };

  const onAiFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const isImage = (IMAGE_TYPES as readonly string[]).includes(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isImage && !isPdf) {
      setError("Please choose a PNG, JPEG, WebP or GIF screenshot, or a PDF.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`That file is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB. Try a smaller screenshot or fewer pages.`);
      return;
    }
    setReading(file.name);
    try {
      const result = await readWithClaude(file);
      if (result.rows.length === 0) {
        setError(result.issues.length ? `Claude didn’t find any holdings: ${result.issues.join(" ")}` : "Claude didn’t find any holdings in that file.");
        return;
      }
      const m = matchColumns(result.headers);
      setFileName(file.name);
      setTable({ headers: result.headers, rows: result.rows, headerRow: 1 });
      setMap(m);
      setReadByClaude(true);
      setAiIssues(result.issues);
      setReview({ status: "idle" });
      setStep(missingRequired(m.columns).length ? "map" : "preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Claude couldn’t read that file.");
    } finally {
      setReading(null);
      if (aiRef.current) aiRef.current.value = "";
    }
  };

  const onReview = async () => {
    if (!parsed) return;
    const rows = parsed.rows.filter((r) => r.holding).map((r) => ({
      ticker: r.holding!.ticker,
      name: r.holding!.name,
      assetClass: r.holding!.assetClass,
      sector: r.holding!.sector,
      shares: r.holding!.shares,
      costBasisPerShare: r.holding!.costBasisPerShare,
      currentPrice: r.holding!.currentPrice,
    }));
    setReview({ status: "loading" });
    try {
      setReview({ status: "done", ...(await reviewWithClaude(rows)) });
    } catch (e) {
      setReview({ status: "error", message: e instanceof Error ? e.message : "The double-check failed." });
    }
  };

  // CSV/Excel get a quiet automatic Claude check as soon as the preview appears.
  useEffect(() => {
    if (step !== "preview" || readByClaude || autoChecked.current || !parsed?.rows.some((r) => r.holding)) return;
    autoChecked.current = true;
    void onReview();
  });

  // Fill what the file left blank before anything is saved: the market data provider first (stock sector and
  // country, ETFs as "Diversified"), then Claude for whatever it couldn't answer (sectors; maturity / type for
  // bond and alternatives funds, where the browser's fund library answers first). Quiet when something fails.
  const lookUpMissing = async () => {
    if (!parsed) return;
    const rows = parsed.rows.filter((r) => r.status !== "error" && r.holding).map((r) => r.holding!);
    const fresh = rows.filter((h) => !looked.current.has(lotKey(h.assetClass, h.ticker)));
    if (fresh.length === 0) return;
    for (const h of fresh) looked.current.add(lotKey(h.assetClass, h.ticker));
    setLookingUp(true);
    let next: ExtrasMap = {};
    try {
      const tickers = marketLookupTickers(fresh);
      if (tickers.length > 0) {
        try {
          const res = await fetchPricesAction(tickers);
          next = marketExtras(fresh, res.profiles);
        } catch {
          // Market data unavailable: Claude below fills what it can.
        }
      }
      const needSector = sectorsForClaude(
        fresh.filter((h) => mode === "replace" || !existingMap.get(lotKey(h.assetClass, h.ticker))?.sector),
        next,
      );
      for (let i = 0; i < needSector.length; i += 20) {
        try {
          next = addClaudeSectors(fresh, next, await lookupSectorsWithClaude(needSector.slice(i, i + 20)));
        } catch {
          // Quiet: those rows stay blank and can be set on the Holdings page.
        }
      }
      const items = fresh
        .filter((h) => hasSubtype(h.assetClass) && !h.subtype)
        .filter((h) => mode === "replace" || !existingMap.get(lotKey(h.assetClass, h.ticker))?.subtype)
        .map((h) => ({ ticker: h.ticker, name: h.name, assetClass: h.assetClass as "Fixed Income" | "Alternatives" }));
      for (let i = 0; i < items.length; i += 20) {
        try {
          const found = await lookupSubtypesWithClaude(items.slice(i, i + 20));
          for (const [key, subtype] of Object.entries(found)) next = { ...next, [key]: { ...next[key], subtype } };
        } catch {
          // Quiet: the Look up button on the Holdings page can fill these later.
        }
      }
    } finally {
      setExtras((prev) => ({ ...prev, ...next }));
      setLookingUp(false);
    }
  };

  useEffect(() => {
    if (step !== "preview" || lookingUp || !parsed) return;
    void lookUpMissing();
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!ACCEPTED_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))) {
      setError("Please choose a .csv, .xlsx or .xls file.");
      return;
    }
    try {
      const t = await readSpreadsheet(file);
      if (t.rows.length === 0) {
        setError("No rows were found in that file. The first sheet should have a header row followed by your holdings.");
        return;
      }
      const m = matchColumns(t.headers);
      setFileName(file.name);
      setTable(t);
      setMap(m);
      setStep(missingRequired(m.columns).length ? "map" : "preview");
    } catch {
      setError("That file couldn’t be read. Is it a valid CSV or Excel file?");
    }
  };

  // A file chosen on the Upload page is read once, as soon as the window opens.
  const started = useRef(false);
  useEffect(() => {
    if (!initial || started.current) return;
    started.current = true;
    const read = initial.kind === "table" ? onFile : onAiFile;
    // Runs once on purpose: the file is read when the window opens, and reading it fills in this window's own state.
    void read(initial.file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = () => {
    if (!view) return;
    const valid = [];
    for (const h of view.holdings) {
      const parsed = holdingSchema.safeParse(withExtras(h, extras[lotKey(h.assetClass, h.ticker)]));
      if (!parsed.success) {
        setError("Some rows are invalid — please re-check the file.");
        return;
      }
      valid.push(parsed.data);
    }
    const res = importIntoPortfolio(mode, valid, view.cashAmount, "merge");
    // Fill the new holdings' dividends, fund weights, betas and expense ratios now, not at the next timer refresh. Quiet on failure.
    void refreshPrices(true).catch(() => {});
    const parts = [
      `${res.added} added`,
      res.merged ? `${res.merged} averaged into existing` : "",
      view.counts.leftOut ? `${view.counts.leftOut} left out` : "",
    ].filter(Boolean);
    setDone(parts.join(", ") + ".");
    onImported?.();
  };

  if (done) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Import complete</DialogTitle>
          <DialogDescription>{done}</DialogDescription>
        </DialogHeader>
        <DialogFooter><Button onClick={close}>Close</Button></DialogFooter>
      </>
    );
  }

  const description =
    step === "mode" ? "What would you like to do?"
    : step === "choose" ? "Choose where your holdings are coming from."
    : step === "map" ? `Match the columns in ${fileName}.`
    : `Review ${fileName} before anything is saved.`;

  const nothingToImport = !view || (view.holdings.length === 0 && view.cashAmount === undefined);

  return (
    <>
      <DialogHeader className="shrink-0">
        <DialogTitle>Import holdings</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      {/* Only this middle part scrolls; the header and the buttons stay in view. */}
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
      {step === "mode" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              { value: "add", title: "Add additional holdings", text: "Keep what you have and add these holdings. Repeated tickers are flagged and averaged." },
              { value: "replace", title: "New portfolio", text: `Replace all ${existing.length} current holdings with this file.` },
            ] as const
          ).map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => { setMode(o.value); setStep("choose"); }}
              className={cn(
                "flex flex-col items-start gap-1.5 rounded-md border p-4 text-left transition-colors hover:bg-muted/50",
                o.value === "add" && "border-primary/60 bg-primary/5 hover:bg-primary/10",
              )}
            >
              <span className="font-medium">{o.title}</span>
              <span className="text-[12px] text-muted-foreground">{o.text}</span>
            </button>
          ))}
        </div>
      )}

      {step === "choose" && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <span className="label-caps text-primary">{mode === "add" ? "Adding to your portfolio" : "Replacing your portfolio"}</span>
            <Button variant="link" size="sm" onClick={() => setStep("mode")}>Back</Button>
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex flex-col items-start gap-1.5 rounded-md border border-primary/60 bg-primary/5 p-3 text-left transition-colors hover:bg-primary/10"
            >
              <FileSpreadsheet className="size-5 text-primary" />
              <span className="font-medium">CSV or Excel</span>
              <span className="text-[11px] text-muted-foreground">.csv, .xlsx, .xls — click to choose a file</span>
            </button>
            {[
              { icon: FileImage, label: "Screenshot", hint: "PNG, JPEG, WebP — a photo or screenshot of your positions" },
              { icon: FileText, label: "PDF", hint: "A brokerage statement or positions report" },
            ].map(({ icon: Icon, label, hint }) => (
              <button
                key={label}
                type="button"
                disabled={reading !== null}
                onClick={() => {
                  if (aiRef.current) {
                    aiRef.current.accept = label === "PDF" ? "application/pdf,.pdf" : "image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif";
                    aiRef.current.click();
                  }
                }}
                className="flex flex-col items-start gap-1.5 rounded-md border p-3 text-left transition-colors hover:bg-muted/50 disabled:opacity-50"
              >
                <Icon className="size-5 text-primary" />
                <span className="flex items-center gap-2 font-medium">
                  {label}
                </span>
                <span className="text-[11px] text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
          {reading && (
            <p className="flex items-center gap-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-[12px]">
              <Loader2 className="size-4 animate-spin text-primary" />
              Claude is reading {reading}… this usually takes 5–15 seconds.
            </p>
          )}
          <input ref={aiRef} type="file" accept={AI_ACCEPT_ATTR} className="hidden" onChange={(e) => onAiFile(e.target.files?.[0])} />
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <p className="text-[11px] text-muted-foreground">
            Your file needs a header row with at least a ticker, the number of shares, and a cost or price. Column
            names don’t have to match exactly; if we can’t tell, you’ll match them yourself.
          </p>
          {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">{error}</p>}
        </div>
      )}

      {step === "map" && table && map && (
        <ColumnMapper
          headers={table.headers}
          map={map}
          onChange={setMap}
          onContinue={() => setStep("preview")}
          onBack={reset}
        />
      )}

      {step === "preview" && parsed && view && (
        <ImportPreview
          parsed={parsed}
          existing={existingMap}
          mode={mode}
          onToggle={(key) => setExcluded((prev) => { const n = new Set(prev); if (!n.delete(key)) n.add(key); return n; })}
          view={view}
          onAdjustColumns={() => setStep("map")}
          onChooseAnother={reset}
          readByClaude={readByClaude}
          aiIssues={aiIssues}
          review={review}
          onReview={onReview}
          extras={extras}
          lookingUp={lookingUp}
          blankCount={stillBlank(view.holdings, extras)}
          error={error}
          defaultClass={defaultClass}
          setDefaultClass={setDefaultClass}
        />
      )}
      </div>

      <DialogFooter className="shrink-0">
        <Button variant="ghost" onClick={close}>Cancel</Button>
        {step === "preview" && view && (
          <Button
            onClick={save}
            disabled={nothingToImport || lookingUp}
            variant={mode === "replace" ? "destructive" : "default"}
          >
            {lookingUp ? "Getting latest prices and details…" : `${mode === "replace" ? "Replace with" : "Import"} ${view.holdings.length} ${view.holdings.length === 1 ? "holding" : "holdings"}`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
