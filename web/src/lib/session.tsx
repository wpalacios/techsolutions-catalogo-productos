'use client';

import { createContext, useContext } from 'react';
import { Me } from './api';

export const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('useMe debe usarse dentro de la zona autenticada');
  return me;
}
