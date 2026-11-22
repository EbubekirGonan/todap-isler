import { CITIES } from '../cities';

type Props = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  emptyLabel?: string;
};

export function CitySelect({ value, onChange, className, emptyLabel = 'Seçilmedi' }: Props) {
  return (
    <select className={className} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{emptyLabel}</option>
      {CITIES.map((city) => (
        <option key={city} value={city}>{city}</option>
      ))}
    </select>
  );
}
