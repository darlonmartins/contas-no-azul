import React from "react";

/**
 * Pergunta de escopo antes de salvar (ex: só esta parcela ou todas).
 * onConfirm = opção principal, onCancel = opção alternativa, onClose = voltar sem salvar.
 */
const ConfirmUpdateModal = ({
  isOpen, onClose, onConfirm, onCancel,
  title = "Aplicar a alteração", message,
  confirmLabel = "Sim", cancelLabel = "Não",
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cum-title"
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
      style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(6,18,35,.5)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
    >
      <div style={{ background: "var(--bg-card)", color: "var(--text-primary)", borderRadius: 16, width: "100%", maxWidth: 420, padding: 24, boxShadow: "var(--shadow-pop)" }}>
        <h2 id="cum-title" style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 650 }}>{title}</h2>
        <p style={{ margin: "0 0 20px", fontSize: 14, lineHeight: 1.55, color: "var(--text-secondary)" }}>{message}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            onClick={onConfirm}
            style={{ padding: "11px 16px", borderRadius: 10, border: "none", background: "var(--tinta)", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >
            {confirmLabel}
          </button>
          <button
            onClick={onCancel}
            style={{ padding: "11px 16px", borderRadius: 10, border: "1.5px solid var(--border)", background: "var(--bg-card)", color: "var(--text-primary)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >
            {cancelLabel}
          </button>
          {onClose && (
            <button
              onClick={onClose}
              style={{ padding: "8px 16px", border: "none", background: "transparent", color: "var(--text-secondary)", fontSize: 13, cursor: "pointer" }}
            >
              Voltar sem salvar
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ConfirmUpdateModal;
