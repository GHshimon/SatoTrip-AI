/** 間違いを画面に出したあと、最初の間違った欄へ焦点を移す */
export function focusFirstError(form: HTMLElement | null): void {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
