// What the app says about the saved lists: the server can't be reached, another
// device changed them, a save failed, or this browser has a copy to restore.
const lists = (n: number) => `${n} list${n === 1 ? "" : "s"}`;

/** Shown instead of the app when the first load fails. Nothing can be edited, so nothing is saved. */
export function Unreachable({
  error,
  busy,
  localLists,
  onRetry,
}: {
  error?: string;
  busy: boolean;
  localLists: number;
  onRetry: () => void;
}) {
  return (
    <main className="loading-screen unreachable" role="alert">
      <h1>Can't reach your Market Screener</h1>
      <p>
        The computer that runs it may be asleep or off, or this device isn't connected to it. Nothing has been changed or
        saved.
      </p>
      {error && <p className="muted unreachable-detail">{error}</p>}
      <p className="unreachable-actions">
        <button className="active" onClick={onRetry} disabled={busy}>
          {busy ? "Trying…" : "Retry"}
        </button>
      </p>
      {localLists > 0 && (
        <p className="muted unreachable-restore">
          This browser also kept a copy of your lists ({lists(localLists)}). It stays here: if your Market Screener turns out to
          have lost them, you'll be offered to restore it once it answers.
        </p>
      )}
    </main>
  );
}

/** Under the header: a notice (until dismissed or the next change), a save error, or the restore offer. */
export function StoreNotices({
  notice,
  saveError,
  offerRestore,
  localLists,
  onDismissNotice,
  onRestore,
  onKeep,
}: {
  notice?: string;
  saveError?: string;
  offerRestore: boolean;
  localLists: number;
  onDismissNotice: () => void;
  onRestore: () => void;
  onKeep: () => void;
}) {
  return (
    <>
      {notice && (
        <p className="store-notice" role="status">
          <span>{notice}</span>
          <button className="icon" onClick={onDismissNotice} aria-label="Dismiss" title="Dismiss">
            ×
          </button>
        </p>
      )}
      {saveError && (
        <p className="neg" role="alert">
          Could not save to your Market Screener: {saveError}. The change is kept on this screen and saved when it can be.
        </p>
      )}
      {offerRestore && localLists > 0 && (
        <p className="store-notice" role="status">
          <span>
            Nothing is saved on your Market Screener yet, but this browser has a copy ({lists(localLists)}).
          </span>
          <button className="link" onClick={onRestore}>
            Restore this device's copy…
          </button>
          <button className="link" onClick={onKeep}>
            Start fresh
          </button>
        </p>
      )}
    </>
  );
}

/** The question asked before this browser's copy replaces what the server has. */
export const restoreQuestion = (n: number) =>
  `Replace the lists on your Market Screener with the copy saved in this browser (${lists(n)})? ` +
  "Your Market Screener keeps earlier versions in data/backups.";
