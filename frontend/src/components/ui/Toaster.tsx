import { useToasts } from '@/stores/toast';

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={t.kind === 'error' ? 'toast e' : 'toast'}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
