import { CITIES } from '../cities';
import { CitySelect } from './CitySelect';

export type PersonalInfoValues = {
  name: string;
  email: string;
  phone: string;
  city: string;
};

type Props = {
  value: PersonalInfoValues;
  onChange: (value: PersonalInfoValues) => void;
  emailEditable: boolean;
};

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';

export function PersonalInfoFields({ value, onChange, emailEditable }: Props) {
  return (
    <>
      <label className="block text-sm font-medium text-slate-700">
        Ad soyad
        <input className={inputClass} value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} maxLength={100} required />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        E-posta
        <input className={inputClass} type="email" value={value.email} onChange={(event) => onChange({ ...value, email: event.target.value })} maxLength={254} required readOnly={!emailEditable} />
        {!emailEditable && <span className="mt-1 block text-xs font-normal text-slate-500">E-posta adresinizi değiştirmek için yöneticiye başvurun.</span>}
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Telefon
        <input className={inputClass} type="tel" value={value.phone} onChange={(event) => onChange({ ...value, phone: event.target.value })} maxLength={50} />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Şehir
        <CitySelect className={inputClass} value={value.city} onChange={(city) => onChange({ ...value, city })} cities={CITIES} />
      </label>
    </>
  );
}
