import { AlertCircle, RefreshCw, X } from "lucide-react";
import type { ReactNode } from "react";
import { LogActions } from "../modules/diagnostics/Diagnostics";
import { journal } from "../modules/diagnostics/journal";
import "./recovery.css";

export function Recovery({
  title,
  message,
  retry,
  dismiss,
  children,
  retryLabel = "重试",
}: {
  title: string;
  message: string;
  retry?: () => void;
  dismiss?: () => void;
  children?: ReactNode;
  retryLabel?: string;
}) {
  return (
    <div className="recovery" role="alert">
      <div className="recovery-copy">
        <AlertCircle size={16} aria-hidden="true" />
        <div>
          <strong>{title}</strong>
          <p>{message}</p>
        </div>
        {dismiss && (
          <button type="button" className="recovery-close" onClick={dismiss} aria-label="关闭错误提示">
            <X size={16} />
          </button>
        )}
      </div>
      <div className="recovery-actions">
        {retry && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              journal.record("recovery.retry");
              retry();
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {retryLabel}
          </button>
        )}
        {children}
        <LogActions compact />
      </div>
    </div>
  );
}
