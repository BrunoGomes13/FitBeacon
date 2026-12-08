export function ReportDataFilters({
  origin,
  setOrigin,
}: {
  origin: '' | 'beacon' | 'manual';
  setOrigin: (value: '' | 'beacon' | 'manual') => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <label className="grid gap-1 text-sm" htmlFor="report-origin">
        Origem
        <select
          className="field min-w-36"
          id="report-origin"
          onChange={(event) => setOrigin(event.target.value as '' | 'beacon' | 'manual')}
          value={origin}
        >
          <option value="">Todas</option>
          <option value="beacon">Beacon</option>
          <option value="manual">Manual</option>
        </select>
      </label>
    </div>
  );
}
