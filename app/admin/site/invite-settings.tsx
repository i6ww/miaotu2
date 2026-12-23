import type { InvitePolicy } from '@/lib/invite-policy';

const fields = [
  ['retentionDays', '\u94fe\u63a5\u5f52\u5c5e\u4fdd\u7559\u5929\u6570', 1, 365],
  ['dailyLimit', '\u6bcf\u65e5\u5956\u52b1\u4eba\u6570\u4e0a\u9650', 0, 1000000],
  ['monthlyLimit', '\u6bcf\u6708\u5956\u52b1\u4eba\u6570\u4e0a\u9650', 0, 1000000],
  ['firstPaymentPoints', '\u9996\u5145\u989d\u5916\u5956\u52b1\u79ef\u5206', 0, 1000000],
  ['rebatePercent', '\u5728\u7ebf\u5145\u503c\u8fd4\u79ef\u5206\u6bd4\u4f8b\uff08%\uff09', 0, 100],
] as const;

export function InviteSettings({ policy, change, email }: {
  policy: InvitePolicy; change: (policy: InvitePolicy) => void; email: boolean;
}) {
  const field = 'mt-2 w-full rounded-lg border border-border bg-card p-3 text-foreground';
  return <div id="invite-settings" className="scroll-mt-8 space-y-4 text-sm">
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <label>{'\u9080\u8bf7\u4eba\u5956\u52b1\u6761\u4ef6'}
        <select className={field} value={policy.trigger} onChange={event => change({ ...policy, trigger: event.target.value as InvitePolicy['trigger'] })}>
          <option value="creation">{'\u9996\u6b21\u6210\u529f\u521b\u4f5c'}</option>
          <option value="registration">{'\u6ce8\u518c\u6210\u529f'}</option>
          <option value="payment">{'\u9996\u6b21\u5728\u7ebf\u5145\u503c'}</option>
        </select>
      </label>
      {fields.map(([key, label, min, max]) => <label key={key}>{label}
        <input className={field} type="number" min={min} max={max} value={policy[key]}
          onChange={event => change({ ...policy, [key]: Math.min(max, Math.max(min, Math.floor(Number(event.target.value)))) })} />
      </label>)}
    </div>
    <p className="text-muted-foreground">{'\u4eba\u6570\u4e0a\u9650\u586b 0 \u8868\u793a\u4e0d\u9650\uff0c\u6309\u5317\u4eac\u65f6\u95f4\u8ba1\u7b97\uff0c\u4ec5\u9650\u5236\u9080\u8bf7\u4eba\u8fbe\u6807\u5956\u52b1\u3002\u9996\u5145\u548c\u8fd4\u79ef\u5206\u586b 0 \u8868\u793a\u5173\u95ed\uff0c\u8fd4\u79ef\u5206\u6309\u6bcf\u7b14\u5728\u7ebf\u5145\u503c\u5230\u8d26\u79ef\u5206\u8ba1\u7b97\u5e76\u5411\u4e0b\u53d6\u6574\u3002'}</p>
    <label className="flex items-center gap-2"><input type="checkbox" checked={policy.requireVerified}
      onChange={event => change({ ...policy, requireVerified: event.target.checked })} />{'\u4ec5\u5bf9\u6ce8\u518c\u65f6\u5b8c\u6210\u90ae\u7bb1\u9a8c\u8bc1\u7684\u597d\u53cb\u53d1\u653e\u53cc\u65b9\u5956\u52b1'}</label>
    {!email && policy.requireVerified && <p className="text-amber-700 dark:text-amber-400">{'\u6ce8\u518c\u90ae\u7bb1\u9a8c\u8bc1\u672a\u5f00\u542f\uff0c\u5f53\u524d\u65b0\u9080\u8bf7\u4ec5\u8bb0\u5f55\u5173\u7cfb\uff0c\u4e0d\u53d1\u653e\u79ef\u5206\u3002'}</p>}
    <label className="block">{'\u5206\u4eab\u6587\u6848\uff08\u81ea\u52a8\u8ffd\u52a0\u798f\u5229\u3001\u9080\u8bf7\u7801\u548c\u94fe\u63a5\uff09'}
      <textarea className={field} maxLength={300} rows={2} value={policy.shareText} placeholder={'\u7559\u7a7a\u4f7f\u7528\u9ed8\u8ba4\u6587\u6848'}
        onChange={event => change({ ...policy, shareText: event.target.value })} /></label>
  </div>;
}
