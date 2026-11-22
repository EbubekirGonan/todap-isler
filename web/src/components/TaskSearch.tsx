import { useEffect, useId, useRef, useState } from 'react';

type Props = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  inputBelow?: boolean;
};

export function TaskSearch({ value, onChange, className = '', inputBelow = false }: Props) {
  const [open, setOpen] = useState(false);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function toggle() {
    if (open) onChange('');
    setOpen((current) => !current);
  }

  return (
    <div className={`${inputBelow ? 'contents' : 'flex min-w-0 items-center justify-end gap-2'} ${className}`}>
      {open && (
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="İş adı veya açıklamada ara"
          aria-label="İş ara"
          className={`min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 ${
            inputBelow ? 'col-span-2 col-start-1 row-start-2 w-full' : 'flex-1'
          }`}
        />
      )}
      <button
        type="button"
        aria-label={open ? 'Aramayı kapat' : 'İş ara'}
        aria-expanded={open}
        aria-controls={inputId}
        onClick={toggle}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100 ${
          inputBelow ? 'col-start-2 row-start-1' : ''
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2">
          <circle cx="10.8" cy="10.8" r="6.8" />
          <path strokeLinecap="round" d="m16 16 4.5 4.5" />
        </svg>
      </button>
    </div>
  );
}
