import { useEffect } from 'react';
import { toast } from '@/features/toast/toast';
import { brand } from '@/config/brand';

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

/** ↑↑↓↓←→←→BA: aviso divertido e o logo dá uma girada (sem animação se a pessoa pediu menos movimento). */
export function useKonami() {
  useEffect(() => {
    let i = 0;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      i = k === KONAMI[i] ? i + 1 : k === KONAMI[0] ? 1 : 0;
      if (i === KONAMI.length) {
        i = 0;
        document.documentElement.classList.add('konami');
        setTimeout(() => document.documentElement.classList.remove('konami'), 2400);
        toast({ tone: 'info', title: '+30 vidas. Você é dos nossos.', detail: 'Dica: aperte Ctrl+K e digite "sudo".' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

let greeted = false;
/** Recado para quem abre o console do navegador. */
export function greetConsole() {
  if (greeted || import.meta.env.MODE === 'test') return;
  greeted = true;
  console.log(
    `%c</> ${brand.name}%c\nAbriu o console? Então você é exatamente o nosso público.\nAperte Ctrl+K na loja para abrir o terminal. E se achou um bug, conta pra gente no suporte.`,
    'font: 700 16px monospace',
    'font: 12px monospace',
  );
}
