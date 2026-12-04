import React from "react";
import { Trash2 } from "lucide-react";

const ConfirmDeleteModal = ({
  isOpen,
  onClose,
  onCancel,
  onConfirm,
  title = "Excluir item",
  message = "Esta ação não pode ser desfeita.",
  confirmText = "Excluir",
}) => {
  if (!isOpen) return null;
  const handleClose = onClose || onCancel;

  return (
    <div className="dlg-overlay" onClick={(e) => e.target === e.currentTarget && handleClose?.()}>
      <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="cdm-title" aria-describedby="cdm-text">
        <div className="dlg-icon" style={{ background: "var(--vermelho-bg)" }}>
          <Trash2 size={20} color="var(--vermelho)" />
        </div>
        <h2 id="cdm-title" className="dlg-title">{title.replace(/\?$/, "")}</h2>
        <p id="cdm-text" className="dlg-text">{message}</p>
        <div className="dlg-actions">
          <button className="btn btn-ghost" onClick={handleClose}>Cancelar</button>
          <button className="btn btn-danger" onClick={onConfirm} autoFocus>{confirmText}</button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDeleteModal;
