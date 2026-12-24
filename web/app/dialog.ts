// Announce the heading on open. Tab still reaches the close button.
export function showDialog(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  dialog.querySelector<HTMLElement>("h2")?.focus();
}
