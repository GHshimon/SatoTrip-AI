interface StepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
}

export function Stepper({ label, value, min, max, unit, onChange }: StepperProps) {
  return (
    <div className="mg-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}を減らす`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}{unit}</output>
      <button type="button" aria-label={`${label}を増やす`} disabled={value >= max} onClick={() => onChange(value + 1)}>＋</button>
    </div>
  );
}
