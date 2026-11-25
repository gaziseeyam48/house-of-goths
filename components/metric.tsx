import type { ReactNode } from "react";

export function Metric({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="card metric-card">
      <div className="metric-top">
        <div className="label">{label}</div>
        {icon && <div className="metric-icon">{icon}</div>}
      </div>
      <div>
        <div className="value">{value}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
    </div>
  );
}
