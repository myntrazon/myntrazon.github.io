import { Order, Product } from '../types';

export interface ProductPolicySnapshot {
  returnAvailable: boolean;
  returnDays: number;
  replacementAvailable: boolean;
  replacementDays: number;
  policyConditions: string;
}

export interface PolicyWindowEvaluation {
  eligible: boolean;
  expired: boolean;
  remainingDays: number;
  deadlineLabel: string;
  reason: string;
}

export function resolveProductPolicy(
  source?: Partial<Pick<Product | Order, 'returnAvailable' | 'returnDays' | 'replacementAvailable' | 'replacementDays' | 'policyConditions'>> | null
): ProductPolicySnapshot {
  const returnDays =
    typeof source?.returnDays === 'number' && Number.isFinite(source.returnDays)
      ? Math.max(0, Math.min(90, Math.floor(source.returnDays)))
      : 0;
  const replacementDays =
    typeof source?.replacementDays === 'number' && Number.isFinite(source.replacementDays)
      ? Math.max(0, Math.min(90, Math.floor(source.replacementDays)))
      : 0;
  const returnAvailable = Boolean(source?.returnAvailable) && returnDays > 0;
  const replacementAvailable = Boolean(source?.replacementAvailable) && replacementDays > 0;
  const policyConditions = typeof source?.policyConditions === 'string'
    ? source.policyConditions.trim().slice(0, 400)
    : '';

  return {
    returnAvailable,
    returnDays: returnAvailable ? returnDays : 0,
    replacementAvailable,
    replacementDays: replacementAvailable ? replacementDays : 0,
    policyConditions,
  };
}

export function resolveOrderPolicy(
  order: Order,
  product?: Product | null
): ProductPolicySnapshot {
  // Prefer policy snapshot saved on the order at purchase time; fall back to current product policy for legacy orders
  const hasOrderSnapshot =
    typeof order.returnAvailable === 'boolean' ||
    typeof order.replacementAvailable === 'boolean' ||
    typeof order.returnDays === 'number' ||
    typeof order.replacementDays === 'number';
  return resolveProductPolicy(hasOrderSnapshot ? order : product || null);
}

export function getDeliveredTimestampMs(order: Order): number | null {
  try {
    const deliveredMs = order.deliveredAt?.toMillis?.();
    if (typeof deliveredMs === 'number' && Number.isFinite(deliveredMs) && deliveredMs > 0) {
      return deliveredMs;
    }
    if (order.status === 'Delivered') {
      const updatedMs = order.updatedAt?.toMillis?.();
      if (typeof updatedMs === 'number' && Number.isFinite(updatedMs) && updatedMs > 0) {
        return updatedMs;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function evaluatePolicyWindow(
  order: Order,
  available: boolean,
  days: number,
  kind: 'return' | 'replacement'
): PolicyWindowEvaluation {
  const label = kind === 'return' ? 'Return' : 'Replacement';

  if (!available || days <= 0) {
    return {
      eligible: false,
      expired: false,
      remainingDays: 0,
      deadlineLabel: '',
      reason: `${label} Not Available`,
    };
  }

  if (order.status !== 'Delivered') {
    return {
      eligible: false,
      expired: false,
      remainingDays: days,
      deadlineLabel: '',
      reason: `Available after delivery (${days} days)`,
    };
  }

  const deliveredMs = getDeliveredTimestampMs(order);
  if (!deliveredMs) {
    return {
      eligible: false,
      expired: false,
      remainingDays: 0,
      deadlineLabel: '',
      reason: 'Delivery date unavailable',
    };
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const deadlineMs = deliveredMs + days * dayMs;
  const deadlineLabel = new Date(deadlineMs).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const now = Date.now();

  if (now > deadlineMs) {
    return {
      eligible: false,
      expired: true,
      remainingDays: 0,
      deadlineLabel,
      reason: `${days}-day ${label.toLowerCase()} window expired (${deadlineLabel})`,
    };
  }

  const remainingDays = Math.max(1, Math.ceil((deadlineMs - now) / dayMs));
  return {
    eligible: true,
    expired: false,
    remainingDays,
    deadlineLabel,
    reason: `Valid until ${deadlineLabel} (${remainingDays} ${remainingDays === 1 ? 'day' : 'days'} left)`,
  };
}
