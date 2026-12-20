export function ToastNotice({ toast }) {
  if (!toast?.text) return null;
  return (
    <div className={`toast-notice ${toast.kind || 'info'}`} role="status">
      {toast.text}
    </div>
  );
}
