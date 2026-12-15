"use client";

import { useState } from "react";

export function SpecificationFields({ initial }: { initial: { key: string; value: string }[] }) {
  const [rows, setRows] = useState(initial.length > 0 ? initial : [{ key: "", value: "" }]);
  const specifications = Object.fromEntries(
    rows.filter((row) => row.key.trim()).map((row) => [row.key.trim(), row.value]),
  );

  return (
    <fieldset className="admin-specs">
      <legend>Specifications</legend>
      <input type="hidden" name="specifications" value={JSON.stringify(specifications)} />
      {rows.map((row, index) => (
        <div className="admin-spec-row" key={index}>
          <label>
            Specification
            <input
              value={row.key}
              onChange={(event) => {
                const next = [...rows];
                next[index] = { ...row, key: event.target.value };
                setRows(next);
              }}
            />
          </label>
          <label>
            Value
            <input
              value={row.value}
              onChange={(event) => {
                const next = [...rows];
                next[index] = { ...row, value: event.target.value };
                setRows(next);
              }}
            />
          </label>
          <button
            className="admin-quiet"
            type="button"
            onClick={() => setRows(rows.filter((_, rowIndex) => rowIndex !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <button className="admin-quiet" type="button" onClick={() => setRows([...rows, { key: "", value: "" }])}>
        Add specification
      </button>
    </fieldset>
  );
}
