'use client';

import { useSearchParams } from 'next/navigation';
import { RechargePanel } from './recharge-panel';

export default function RechargePage() {
  const payment = useSearchParams().get('payment');
  return <RechargePanel payment={payment} />;
}
