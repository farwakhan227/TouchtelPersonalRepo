"use client";

import { useState, type ReactNode } from "react";
import { resolveStatsPeriod } from "@/lib/admin/stats-period";

type PeriodKey = "daily" | "weekly" | "monthly" | "custom";

const PERIODS: PeriodKey[] = ["daily", "weekly", "monthly", "custom"];

function asPeriod(value: string): PeriodKey {
  return PERIODS.includes(value as PeriodKey) ? (value as PeriodKey) : "daily";
}

export function StatsPeriodFilters({
  period,
  from,
  to,
  children,
}: {
  period: string;
  from: string;
  to: string;
  children?: ReactNode;
}) {
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodKey>(asPeriod(period));
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);

  function onPeriodChange(next: PeriodKey) {
    setSelectedPeriod(next);
    if (next === "custom") return;
    const range = resolveStatsPeriod({ period: next });
    setFromValue(range.from);
    setToValue(range.to);
  }

  function onDateChange(which: "from" | "to", value: string) {
    if (which === "from") setFromValue(value);
    else setToValue(value);
    setSelectedPeriod("custom");
  }

  return (
    <form className="admin-filters" method="get">
      <label>
        Period
        <select
          name="period"
          value={selectedPeriod}
          onChange={(event) => onPeriodChange(asPeriod(event.target.value))}
        >
          <option value="daily">Today</option>
          <option value="weekly">This week</option>
          <option value="monthly">This month</option>
          <option value="custom">Custom dates</option>
        </select>
      </label>
      <label>
        From
        <input
          type="date"
          name="from"
          value={fromValue}
          required
          onChange={(event) => onDateChange("from", event.target.value)}
        />
      </label>
      <label>
        To
        <input
          type="date"
          name="to"
          value={toValue}
          required
          onChange={(event) => onDateChange("to", event.target.value)}
        />
      </label>
      <button className="admin-primary" type="submit">Apply filters</button>
      {children}
    </form>
  );
}
