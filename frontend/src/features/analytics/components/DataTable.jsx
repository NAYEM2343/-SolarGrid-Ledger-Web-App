export default function DataTable({ caption, columns, rows }) {
  return (
    <div className="sgl-table-wrap" role="region" aria-label={`${caption} (scrollable)`} tabIndex={0}>
      <table className="sgl-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.numeric ? 'sgl-num' : undefined}>
                {c.label}{c.unit ? ` (${c.unit})` : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={row.periodStart ?? row.zoneId ?? row.participantRef ?? row.status ?? ri}>
              {columns.map((c, ci) => {
                const text = c.format ? c.format(row[c.key], row) : row[c.key];
                return ci === 0 ? (
                  <th key={c.key} scope="row">{text}</th>
                ) : (
                  <td key={c.key} className={c.numeric ? 'sgl-num' : undefined}>{text}</td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
