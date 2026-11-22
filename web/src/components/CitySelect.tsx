type Props = {
  value: string;
  onChange: (value: string) => void;
  cities: readonly string[];
  className?: string;
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
  showUnavailableValue?: boolean;
};

export function CitySelect({ value, onChange, cities, className, emptyLabel = 'Seçilmedi', required = false, disabled = false, showUnavailableValue = false }: Props) {
  return (
    <select className={className} value={value} required={required} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      <option value="">{emptyLabel}</option>
      {showUnavailableValue && value && !cities.includes(value) && (
        <option value={value} disabled>{value} (artık üye şehri değil)</option>
      )}
      {cities.map((city) => (
        <option key={city} value={city}>{city}</option>
      ))}
    </select>
  );
}
