import apiClient from "@/services/axios";
import { http } from "@/lib/api/http";
import { ENDPOINTS } from "@/constants/endpoints";
import type { ApiSuccess } from "@/types/api/common";
import type { SubscriptionPlan } from "@/types/api/misc";

// 💳 Create payment intent
export const createPaymentIntent = (data: any) => {
  return apiClient.post("/payments/create-payment-intent", data);
};

// 💳 Confirm Payment
export const confirmPayment = (data: any) => {
  return apiClient.post("/payments/confirm-payment", data);
};

// 💳 Create Stripe Checkout Session
export const createCheckoutSessionApi = (data: {
  booking_id: number;
  amount: number;
}) => {
  return apiClient.post("/payment/create-checkout-session", data);
};

// 💳 Create subscription payment intent
export const createPaymentSubscription = (data: any) => {
  return apiClient.post("/subscriptions/create-intent", data);
};

// 💳 Confirm subscription payment
export const confirmPaymentSubscription = (data: any) => {
  return apiClient.post("/subscriptions/confirm", data);
};

export const subscriptionApi = {
  getPlans: () =>
    http.get<ApiSuccess<SubscriptionPlan[]>>(ENDPOINTS.subscription.plans),

  createCheckout: (payload: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.subscription.createCheckout, payload),

  createIntent: (payload: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.subscription.createIntent, payload),

  confirm: (payload: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.subscription.confirm, payload),

  getUpgradePreview: (planId: number | string) =>
    http.get<ApiSuccess>(`${ENDPOINTS.subscription.upgradePreview}?plan_id=${planId}`),

  setAutoRenew: (enabled: boolean, payment_method_id?: string) =>
    http.post<ApiSuccess>(ENDPOINTS.subscription.autoRenew, {
      enabled,
      ...(payment_method_id ? { payment_method_id } : {}),
    }),

  createAutoRenewSetupIntent: () =>
    http.post<ApiSuccess<{ client_secret: string }>>("/subscriptions/auto-renew/setup-intent", {}),

  activateFreePlan: (plan_id: number | string) =>
    http.post<ApiSuccess>("/provider/subscription/activate-free", { plan_id }),

  getActivePublicPlans: () =>
    http.get<ApiSuccess<SubscriptionPlan[]>>(ENDPOINTS.subscription.activePublicPlans),

  getProviderSubscription: () =>
    http.get<ApiSuccess>(ENDPOINTS.subscription.providerCurrentSubscription),

  getCurrent: () => http.get<ApiSuccess>(ENDPOINTS.subscription.current),

  cancel: (payload?: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.subscription.cancel, payload),

  getHistory: () => http.get<ApiSuccess>(ENDPOINTS.subscription.history),

  getStatus: () => http.get<ApiSuccess>(ENDPOINTS.subscription.status),

  listAllProviders: () =>
    http.get<ApiSuccess>(ENDPOINTS.subscription.allProviders),
};

export interface CommissionSettingsData {
  id?: number;
  admin_commission: number;
  platform_fee: number;
  tax_percentage?: number;
  currency: string;
}

// 💳 Admin & User Payments API
export const listPaymentsApi = (params?: Record<string, any>) => {
  return apiClient.get("/payments", { params });
};

// 💳 Payout Queue APIs
export const listEligiblePayoutsApi = (params?: Record<string, any>) => {
  return apiClient.get("/admin/payouts", { params });
};

export const listPayoutHistoryApi = (params?: Record<string, any>) => {
  return apiClient.get("/admin/payouts/history", { params });
};

export const processPayoutApi = (payoutId: number | string, data?: any) => {
  return apiClient.post(`/admin/payouts/${payoutId}/process`, data);
};

export const listOnHoldPayoutsApi = (params?: Record<string, any>) => {
  return apiClient.get("/admin/payouts/on-hold", { params });
};

export const markPayoutEligibleApi = (payoutId: number | string) => {
  return apiClient.post(`/admin/payouts/${payoutId}/eligible`);
};

export const markPayoutFailedApi = (payoutId: number | string, data?: any) => {
  return apiClient.post(`/admin/payouts/${payoutId}/fail`, data);
};

export const retryPayoutApi = (payoutId: number | string, data?: any) => {
  return apiClient.post(`/admin/payouts/${payoutId}/retry`, data);
};

export const releasePayoutApi = (payoutId: number | string, data?: any) => {
  return apiClient.post(`/admin/payouts/${payoutId}/release`, data);
};

export const overridePayoutHoldApi = (payoutId: number | string, data: { reason: string }) => {
  return apiClient.post(`/admin/payouts/${payoutId}/override`, data);
};

export const getPayoutSummaryApi = () => {
  return apiClient.get("/admin/payouts/summary");
};

export const listWeeklyPayoutQueueApi = (params?: Record<string, any>) => {
  return apiClient.get("/admin/payouts/weekly-queue", { params });
};

export const releaseWeeklyBatchApi = (data: { payout_ids: number[]; transfer_reference?: string; notes?: string }) => {
  return apiClient.post("/admin/payouts/weekly-release", data);
};

export const releaseAllWeeklyApi = (data?: { transfer_reference?: string; notes?: string }) => {
  return apiClient.post("/admin/payouts/release-all", data);
};

export const payoutApi = {
  getCommissionRates: () =>
    http.get<ApiSuccess<CommissionSettingsData>>(ENDPOINTS.payout.commissionRates),
  listEligible: listEligiblePayoutsApi,
  listWeeklyQueue: listWeeklyPayoutQueueApi,
  releaseWeeklyBatch: releaseWeeklyBatchApi,
  releaseAllWeekly: releaseAllWeeklyApi,
  listOnHold: listOnHoldPayoutsApi,
  listHistory: listPayoutHistoryApi,
  process: processPayoutApi,
  release: releasePayoutApi,
  overrideHold: overridePayoutHoldApi,
  getSummary: getPayoutSummaryApi,
  markEligible: markPayoutEligibleApi,
  markFailed: markPayoutFailedApi,
  retry: retryPayoutApi,
};

export default {
  createPaymentIntent,
  confirmPayment,
  createCheckoutSessionApi,
  createPaymentSubscription,
  confirmPaymentSubscription,
  listPaymentsApi,
  listEligiblePayoutsApi,
  listWeeklyPayoutQueueApi,
  releaseWeeklyBatchApi,
  releaseAllWeeklyApi,
  listOnHoldPayoutsApi,
  listPayoutHistoryApi,
  processPayoutApi,
  releasePayoutApi,
  overridePayoutHoldApi,
  getPayoutSummaryApi,
  markPayoutEligibleApi,
  markPayoutFailedApi,
  retryPayoutApi,
  subscriptionApi,
  payoutApi,
};
