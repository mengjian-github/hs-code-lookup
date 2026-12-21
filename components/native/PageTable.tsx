import type { PageTable as PageTableContent } from "../../lib/content";

const statusLabels: Record<"working" | "expired" | "unconfirmed", { label: string; className: string }> = {
  working: { label: "Confirmed", className: "status-ok" },
  expired: { label: "Expired", className: "status-warn" },
  unconfirmed: { label: "Unconfirmed", className: "status-unconfirmed" },
};

// Renders a frozen-copy table exactly as the copy states it: one caption,
// the columns, one row per record, and the check date stated once beside it.
export function PageTable({ table }: { table: PageTableContent }) {
  return (
    <figure className="page-table">
      <table>
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>
            {table.columns.map((col) => (
              <th scope="col" key={col}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => {
            // The frozen copy stores the status both as the last cell and as
            // row.status; render it once, as a readable label.
            const hasStatusCell = row.status && row.cells[row.cells.length - 1] === row.status;
            const cells = hasStatusCell ? row.cells.slice(0, -1) : row.cells;
            return (
              <tr key={i}>
                {cells.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
                {row.status ? (
                  <td>
                    <span className={`status-chip ${statusLabels[row.status].className}`}>
                      {statusLabels[row.status].label}
                    </span>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
      {table.lastCheckedAt ? (
        <figcaption>
          Checked against the official USITC release on{" "}
          <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>.
        </figcaption>
      ) : null}
    </figure>
  );
}
