import React, { useId } from 'react';

// @types/react が無いため、使う属性をここに書く
interface TextFieldProps {
  label: string;
  value: string;
  onChange: (event: { target: HTMLInputElement }) => void;
  type?: 'text' | 'email' | 'password';
  name?: string;
  inputMode?: 'email';
  autoComplete?: string;
  autoCapitalize?: 'none';
  spellCheck?: boolean;
  /** 欄の下に常に書く説明 */
  hint?: string;
  error?: string | null;
  /** ラベルの横の操作（パスワードを表示する、など） */
  action?: React.ReactNode;
}

/** ラベル、入力、説明、間違いをまとめて結ぶ */
export function TextField({ label, hint, error, action, ...input }: TextFieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="mg-field">
      <div className="mg-field-head">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <input {...input} id={id} className="mg-input" aria-invalid={error ? true : undefined} aria-describedby={described} />
      {hint && <p className="mg-note" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="mg-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
