import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: '\u56fe\u7247\u521b\u4f5c - \u79d2\u56feAI',
  description: '\u4f7f\u7528\u79d2\u56feAI\uff0c\u901a\u8fc7\u63d0\u793a\u8bcd\u4e0e\u53c2\u8003\u56fe\u521b\u4f5c\u56fe\u7247\u3002',
};

export default function ImageLayout({ children }: { children: ReactNode }) {
  return children;
}
