/**
 * snippets/order-status.liquid — Haravan's raw order statuses in Vietnamese.
 * An unknown value prints as-is rather than hiding information.
 */
const FINANCIAL: Record<string, string> = {
  pending: 'Chờ thanh toán',
  authorized: 'Đã ủy quyền',
  paid: 'Đã thanh toán',
  partially_paid: 'Thanh toán một phần',
  refunded: 'Đã hoàn tiền',
  partially_refunded: 'Hoàn tiền một phần',
  voided: 'Đã hủy',
  '': '—',
};

const FULFILLMENT: Record<string, string> = {
  fulfilled: 'Đã giao hàng',
  partial: 'Giao một phần',
  restocked: 'Đã hoàn kho',
  unfulfilled: 'Chưa giao hàng',
  '': 'Chưa giao hàng',
};

export function orderStatusLabel(kind: 'financial' | 'fulfillment', value: string | null | undefined): string {
  const raw = value ?? '';
  const table = kind === 'financial' ? FINANCIAL : FULFILLMENT;
  return table[raw.toLowerCase()] ?? raw;
}

export default async function OrderStatus({ kind, value }: { kind: 'financial' | 'fulfillment'; value: string | null | undefined }) {
  return <>{orderStatusLabel(kind, value)}</>;
}
