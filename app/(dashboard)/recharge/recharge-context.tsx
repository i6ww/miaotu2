'use client';

import { createContext, useContext } from 'react';

export interface Checkout {
  outTradeNo: string;
  paymentTab?: { current: Window } | { unusedUrl: string };
  qrCode?: string;
  qrImage?: string;
  paymentUrl?: string;
  status: 'pending' | 'failed' | 'succeeded';
  points: number;
}

export interface PendingCounts {
  count: number;
  imageCount: number;
  videoCount: number;
  updatedAt: number;
}

interface RechargeContextValue {
  balance: number;
  pending?: PendingCounts;
  openRecharge: (required?: number) => void;
  checkBalance: (required: number) => boolean;
  refreshBalance: () => void;
  order: Checkout | null;
  creating: boolean;
  beginCheckout: () => boolean;
  endCheckout: () => void;
  setOrder: React.Dispatch<React.SetStateAction<Checkout | null>>;
}

export const RechargeContext = createContext<RechargeContextValue | null>(null);

export function useRecharge() {
  const context = useContext(RechargeContext);
  if (!context) throw new Error('Missing RechargeProvider');
  return context;
}
