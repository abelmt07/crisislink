export function ReadOnlyBanner() {
  if (import.meta.env.VITE_READ_ONLY !== "true") return null;

  return (
    <div
      role="note"
      className="mb-4 rounded-xl border border-high-line bg-high-soft px-4 py-3 text-sm text-fg"
    >
      This is a read-only public copy of CrisisLink. The data is a sample, and saving
      records or reading reports are disabled here. Run the project locally to use them.
    </div>
  );
}