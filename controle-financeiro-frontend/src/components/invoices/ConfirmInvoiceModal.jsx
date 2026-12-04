import React from "react";
import { Undo2 } from "lucide-react";

// Confirmação para desfazer o pagamento de uma fatura
const ConfirmInvoiceModal = ({ isOpen, onClose, onConfirm, message, title = "Desfazer pagamento da fatura", confirmText = "Desfazer pagamento" }) => {
  if (!isOpen) return null;

  return (
    <div className="dlg-overlay" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="cim-title" aria-describedby="cim-text">
        <div className="dlg-icon" style={{ background: "var(--ambar-bg)" }}>
          <Undo2 size={20} color="var(--ambar)" />
        </div>
        <h2 id="cim-title" className="dlg-title">{title}</h2>
        <p id="cim-text" className="dlg-text">{message}</p>
        <div className="dlg-actions">
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmInvoiceModal;
