import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { FilamentStyles } from '@/features/theme/FilamentStyles';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { createQueryClient } from './queryClient';
import '@/features/account/session';

export function Providers({ children, client }: { children: ReactNode; client?: QueryClient }) {
  const [qc] = useState(() => client ?? createQueryClient());
  return (
    <QueryClientProvider client={qc}>
      <FilamentStyles />
      <ThemeProvider>{children}</ThemeProvider>
    </QueryClientProvider>
  );
}
