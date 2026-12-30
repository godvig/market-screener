import { useEffect, useState } from "react";
import { countStore, toBackup, type Backup } from "../../shared/backup";
import type { UserStore } from "../../shared/types";
import { IS_DEMO } from "../api";
import { downloadJson } from "../download";

interface Props {
  fileName: string;
  backup: Backup;
  /** What is there now, and would be replaced. */
  current: UserStore;
  /** Resolves to an error message when nothing was restored; the dialog then stays open. */
  onRestore: () => Promise<string | undefined>;
  onClose: () => void;
}

const LABELS: [keyof ReturnType<typeof countStore>, string][] = [
  ["lists", "Lists"],
  ["groups", "Categories"],
  ["notes", "Stocks with a note"],
  ["assessed", "Stocks you have assessed"],
  ["scorecards", "Own scorecards"],
  ["imported", "Stocks with imported key figures"],
];

/** Shows what a backup replaces, and asks before it does. */
export function RestoreDialog({ fileName, backup, current, onRestore, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const now = countStore(current);
  const then = countStore(backup.store);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const restore = async () => {
    setBusy(true);
    setError(undefined);
    const problem = await onRestore();
    if (!problem) return; // closed
    setError(problem);
    setBusy(false);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal restore-dialog" role="dialog" aria-modal="true" aria-label="Restore from backup">
        <div className="modal-head">
          <div>
            <h2>Restore from backup?</h2>
            <div className="muted small">
              {fileName}
              {backup.savedAt && ` · saved ${new Date(backup.savedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`}
            </div>
          </div>
          <button className="icon" aria-label="Close (Esc)" title="Close (Esc)" onClick={onClose} disabled={busy}>
            ×
          </button>
        </div>
        <div className="modal-body">
          <p>
            <strong>Everything you have saved is replaced</strong>, not added to. Columns and settings are replaced too.
          </p>
          <table>
            <thead>
              <tr>
                <th>What</th>
                <th>Now</th>
                <th>In the backup</th>
              </tr>
            </thead>
            <tbody>
              {LABELS.filter(([k]) => now[k] || then[k]).map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  <td>{now[k]}</td>
                  <td>{then[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            The score history behind the score change column is not part of a backup. What is saved of it stays as it is.
          </p>
          {IS_DEMO ? (
            <p className="small">
              The demo keeps no copy of what you have now.{" "}
              <button className="link" onClick={() => downloadJson("market-screener-backup", toBackup(current))}>
                Download a backup of it first
              </button>
            </p>
          ) : (
            <p className="small">
              A copy of what you have now is saved first, on the computer that runs Market Screener (<code>data/backups/</code>). You
              can restore that file here too.
            </p>
          )}
          {error && (
            <p className="neg" role="alert">
              The backup was not restored: {error}.
            </p>
          )}
        </div>
        <div className="modal-foot">
          <span />
          <div className="foot-actions">
            <button autoFocus onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button className="danger" onClick={() => void restore()} disabled={busy}>
              {busy ? "Restoring…" : "Replace everything"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
