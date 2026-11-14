import { useState } from 'react';
import { TextField } from '../TextField/TextField';
import { customTextMessage, type CustomTextError } from '@/lib/personalization';

export interface PersonalizeFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Limite por modelo/tamanho (texto ≥ 6 mm e traço ≥ 1 mm). */
  max: number;
  /** Erro já calculado por validateCustomText. */
  error?: CustomTextError | null;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  /** Força mostrar o erro mesmo sem o campo ter sido tocado (ex.: ao tentar adicionar). */
  showError?: boolean;
  id?: string;
}

/** Campo de texto da personalização: contador e erro embaixo. "obrigatório" só aparece depois de tocar. */
export function PersonalizeField({ label, value, onChange, max, error, hint, placeholder, required, showError, id }: PersonalizeFieldProps) {
  const [touched, setTouched] = useState(false);
  const length = value.trim().length;
  // Excesso de caracteres e caractere inválido aparecem na hora; "obrigatório" só depois de sair do campo.
  const visible = error && (error !== 'required' || touched || showError) ? customTextMessage(error, max) : undefined;
  return (
    <TextField
      id={id}
      label={label}
      value={value}
      placeholder={placeholder}
      required={required}
      mono
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => setTouched(true)}
      hint={hint ?? 'Letras, números e símbolos simples.'}
      error={visible}
      meta={
        <>
          <span aria-hidden="true">
            {length}/{max}
          </span>
          <span className="visually-hidden">{`${length} de ${max} caracteres`}</span>
        </>
      }
    />
  );
}
