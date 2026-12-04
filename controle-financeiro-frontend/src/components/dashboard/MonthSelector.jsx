// src/components/dashboard/MonthSelector.jsx
import React from "react";

/**
 * Props:
 * - value: "YYYY-MM"
 * - onChange: (v) => void
 * - className: string (opcional)
 * - hideLabel: boolean (se true, não renderiza o label e usa aria-label)
 * - labelClassName / inputClassName: opcionais p/ ajustes finos
 */
const MonthSelector = ({
  value,
  onChange,
  className = "",
  hideLabel = false,
  labelClassName = "",
  inputClassName = ""
}) => {
  if (hideLabel) {
    return (
      <div className={`flex items-center ${className}`}>
        <input
          type="month"
          aria-label="Mês"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`field ${inputClassName}`}
        />
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${className}`}>
      <label className={`text-sm font-medium mb-1 ${labelClassName}`} style={{ color: "var(--text-secondary)" }}>
        Mês
      </label>
      <input
        type="month"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`field ${inputClassName}`}
      />
    </div>
  );
};

export default MonthSelector;
