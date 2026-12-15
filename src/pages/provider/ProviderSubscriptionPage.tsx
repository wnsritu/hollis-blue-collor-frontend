import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { PageHeader, StatusPill } from "@/components/shared/primitives";
import { usd } from "@/components/shared/cards";
import { subscriptionApi } from "@/services/payment";
import StripeSubscriptionModal from "@/components/payment/StripeSubscriptionModal";
import SaveCardForAutoRenewModal from "@/components/payment/SaveCardForAutoRenewModal";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useProviderAccess } from "@/hooks/useProviderAccess";

export interface PlanData {
  id: number;
  name: string;
  slug?: string;
  description?: string;
  price: number | string;
  currency?: string;
  billing_interval?: string;
  duration_days?: number;
  proposal_limit?: number | null;
  featured_credits?: number;
  features?: string[] | string | null;
  sort_order?: number;
  popular?: boolean;
  is_free?: boolean;
  can_purchase?: boolean;
  blocked_reason?: string | null;
}

export interface SubscriptionData {
  id: number;
  provider_id: number;
  plan_id: number;
  status: string;
  start_date?: string;
  end_date?: string;
  createdAt?: string;
  plan?: PlanData;
}

export interface UsageData {
  proposals_used: number;
  proposal_limit: number | null;
  proposals_remaining?: number | null;
  featured_credits_remaining: number;
}

export default function ProviderSubscriptionPage() {
  const { refresh: refreshAccess } = useProviderAccess();
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null);
  const [currentPlan, setCurrentPlan] = useState<PlanData | null>(null);
  const [usage, setUsage] = useState<UsageData>({
    proposals_used: 0,
    proposal_limit: null,
    featured_credits_remaining: 0,
  });

  const [loading, setLoading] = useState(true);

  // Stripe Checkout Modal state
  const [selectedPlan, setSelectedPlan] = useState<PlanData | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const loadSubscriptionData = useCallback(async () => {
    try {
      setLoading(true);
      const [subRes, plansRes] = await Promise.all([
        subscriptionApi.getProviderSubscription().catch(() => null),
        subscriptionApi.getActivePublicPlans().catch(() => null),
      ]);

      // Set active plans
      const rawPlans = plansRes?.data?.data || plansRes?.data || [];
      const activePlansList: PlanData[] = Array.isArray(rawPlans) ? rawPlans : [];
      setPlans(activePlansList);

      // Set current subscription & usage
      const subPayload =
        subRes?.data?.subscription
          ? subRes.data
          : subRes?.data?.data?.subscription
            ? subRes.data.data
            : subRes?.subscription
              ? subRes
              : subRes?.data?.data || subRes?.data || subRes;

      if (subPayload) {
        setSubscription(subPayload.subscription || null);
        setCurrentPlan(subPayload.plan || subPayload.subscription?.plan || null);
        setQueue(Array.isArray(subPayload.queue) ? subPayload.queue : []);
        if (subPayload.usage) {
          setUsage(subPayload.usage);
        }
      }
    } catch (err) {
      console.error("Failed to load provider subscription:", err);
      toast.error("Failed to load subscription information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubscriptionData();
  }, [loadSubscriptionData]);

  // Auto-refresh at end_date + 1s, and poll every 5s in test mode
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (subscription?.end_date) {
      const msUntilEnd = new Date(subscription.end_date).getTime() - Date.now() + 1000;
      if (msUntilEnd > 0 && msUntilEnd < 24 * 60 * 60 * 1000) {
        timers.push(
          setTimeout(() => {
            loadSubscriptionData();
            refreshAccess();
            window.dispatchEvent(new Event("subscription:updated"));
          }, msUntilEnd)
        );
      }
    }
    const isTestMode =
      Boolean((currentPlan as any)?.test_duration_seconds) ||
      plans.some((p: any) => Boolean(p.test_duration_seconds));
    let intervalId: ReturnType<typeof setInterval> | null = null;
    if (isTestMode) {
      intervalId = setInterval(() => {
        loadSubscriptionData();
      }, 300000);
    }
    return () => {
      timers.forEach(clearTimeout);
      if (intervalId) clearInterval(intervalId);
    };
  }, [subscription?.end_date, currentPlan, plans, loadSubscriptionData, refreshAccess]);

  const [cancelling, setCancelling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [upgradePreview, setUpgradePreview] = useState<any>(null);
  const [confirmUpgradeOpen, setConfirmUpgradeOpen] = useState(false);
  const [saveCardModalOpen, setSaveCardModalOpen] = useState(false);
  const [confirmFreeOpen, setConfirmFreeOpen] = useState(false);
  const [activatingFree, setActivatingFree] = useState(false);

  const isTestMode = Boolean((currentPlan as any)?.test_duration_seconds > 0);
  const formatDateTime = (val?: string | Date | null) => {
    if (!val) return nextBillingFormatted;
    const d = new Date(val);
    return isTestMode
      ? d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "medium" })
      : d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
  };

  const handleCancelSubscription = async () => {
    if (!subscription?.id) return;
    try {
      setCancelling(true);
      const res: any = await subscriptionApi.setAutoRenew(false);
      const refundError = res?.data?.refund_error ?? res?.data?.data?.refund_error;
      if (refundError) {
        toast.error(refundError);
      } else {
        toast.success("Auto-renew turned off. Your plan remains active until the end of the current period.");
      }
      setConfirmCancelOpen(false);
      await refreshAccess();
      await loadSubscriptionData();
      window.dispatchEvent(new Event("subscription:updated"));
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to turn off auto-renew.");
    } finally {
      setCancelling(false);
    }
  };

  const handleTurnOnAutoRenew = async () => {
    if (!(usage as any)?.has_saved_payment_method) {
      setSaveCardModalOpen(true);
      return;
    }
    try {
      setCancelling(true);
      await subscriptionApi.setAutoRenew(true);
      toast.success("Auto-renew has been turned on.");
      await refreshAccess();
      await loadSubscriptionData();
      window.dispatchEvent(new Event("subscription:updated"));
    } catch (err: any) {
      const errCode = err?.response?.data?.code;
      if (errCode === "NO_SAVED_CARD") {
        toast.error("Buy a plan with Auto-renew checked to save a card.");
      } else {
        toast.error(err?.response?.data?.message || err?.message || "Failed to turn on auto-renew.");
      }
    } finally {
      setCancelling(false);
    }
  };

  const handlePaymentSuccess = async () => {
    toast.success("Subscription payment successful!");
    setIsModalOpen(false);
    await refreshAccess();
    await loadSubscriptionData();
    window.dispatchEvent(new Event("subscription:updated"));
  };

  // Open Checkout Modal for a target plan (supports upgrade/switch with lead carry-forward)
  const handleSelectPlan = async (plan: PlanData) => {
    setSelectedPlan(plan);
    const isFree = Boolean(plan.is_free || Number(plan.price) <= 0);
    if (isFree) {
      if (plan.can_purchase === false) {
        if (plan.blocked_reason === "FREE_PLAN_ALREADY_USED") {
          toast.error("You have already used this free plan.");
        } else if (plan.blocked_reason === "FREE_PLAN_REQUIRES_NO_ACTIVE_PLAN") {
          toast.error("Free plan is available only when you have no active plan.");
        } else {
          toast.error("This free plan is currently unavailable.");
        }
        return;
      }
      setConfirmFreeOpen(true);
      return;
    }
    if (hasActiveSubscription) {
      try {
        const res: any = await subscriptionApi.getUpgradePreview(plan.id);
        const preview = res?.data?.data ?? res?.data ?? res;
        setUpgradePreview(preview);
        setConfirmUpgradeOpen(true);
        return;
      } catch {
        // Fallback to direct modal if preview fails
      }
    }
    setIsModalOpen(true);
  };

  // Format date helper
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "N/A";
    try {
      return new Date(dateStr).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  const parseFeatures = (features: any): string[] => {
    if (!features) return [];
    if (Array.isArray(features)) return features;
    if (typeof features === "string") {
      try {
        const parsed = JSON.parse(features);
        return Array.isArray(parsed) ? parsed : [features];
      } catch {
        return [features];
      }
    }
    return [];
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-3">
        <Loader2 size={36} className="animate-spin text-primary" />
        <p className="text-sm font-medium text-muted-foreground">Loading subscription status...</p>
      </div>
    );
  }

  const startDateFormatted = formatDate(subscription?.start_date || subscription?.createdAt);
  const nextBillingFormatted = formatDate(subscription?.end_date);
  const hasActiveSubscription = subscription?.status === "active";
  const subStatus = subscription?.status
    ? subscription.status.charAt(0).toUpperCase() + subscription.status.slice(1)
    : "Inactive";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription"
        subtitle="Your plan controls proposal volume, visibility and support."
      />

      {/* Current Plan Card Section */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">
              Current plan
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-foreground">
              {currentPlan?.name ?? "No plan"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {Number(currentPlan?.price ?? 0) === 0
                ? "Free"
                : `${usd(Number(currentPlan?.price ?? 0))}/month`}{" "}
              · member since {startDateFormatted} ·{" "}
              {subscription?.end_date
                ? `ends ${new Date(subscription.end_date).toLocaleString()}`
                : `renews ${nextBillingFormatted}`}
            </p>
            {hasActiveSubscription && (
              Number(currentPlan?.price ?? 0) <= 0 ? (
                <div className="mt-2 text-xs font-medium text-foreground">
                  Free plan — ends on {formatDateTime(subscription?.end_date)}. It does not renew.
                </div>
              ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-foreground">
                  {(usage as any).renewal?.renewal_row_scheduled
                    ? `Renewal paid. Your next period starts on ${formatDateTime((usage as any).renewal?.period_starts_at)}.`
                    : (usage as any).auto_renew
                      ? (usage as any).renewal?.renews_after_queue
                        ? "Auto-renew: ON. It will apply after your queued plans."
                        : `Auto-renew: ON. ${currentPlan?.name || "Plan"} (${usd(Number(currentPlan?.price ?? 0))}) renews on ${formatDateTime(subscription?.end_date)}. Your card is charged from ${formatDateTime((usage as any).renewal?.first_charge_at)} so access never stops.`
                      : `Auto-renew: OFF. Your plan ends on ${formatDateTime(subscription?.end_date)}.`}
                </span>
              </div>
              )
            )}
            {(usage as any).renewal?.attempts > 0 && !(usage as any).renewal?.renewal_row_scheduled && (
              <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 space-y-1.5">
                <p>
                  We couldn&apos;t charge your card ({(usage as any).renewal?.last_error || "payment failed"}).
                  Your plan stays active until{" "}
                  {subscription?.end_date ? new Date(subscription.end_date).toLocaleString() : nextBillingFormatted}.
                  {(usage as any).renewal?.next_attempt_at &&
                    ` Next retry: ${new Date((usage as any).renewal.next_attempt_at).toLocaleString()}.`}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => {
                    const el = document.getElementById("available-plans-section");
                    el?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Buy a plan manually
                </Button>
              </div>
            )}
            {/* TEST MODE banner hidden for production
            {(currentPlan as any)?.test_duration_seconds > 0 && (
              <p className="mt-1.5 text-xs font-medium text-amber-600">
                TEST MODE: this plan expires after {(currentPlan as any).test_duration_seconds} seconds (testing only, will be removed).
              </p>
            )}
            */}
            {queue.length > 0 && (
              <p className="mt-1.5 text-xs font-medium text-primary">
                Next plan: {queue[0].plan_name} starts at{" "}
                {queue[0].expected_start_at
                  ? new Date(queue[0].expected_start_at).toLocaleString()
                  : "after current plan"}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusPill status={subStatus} />
            {hasActiveSubscription && (
              (usage as any).auto_renew ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-destructive hover:bg-destructive/10 hover:text-destructive h-7 px-2"
                  disabled={cancelling}
                  onClick={() => setConfirmCancelOpen(true)}
                >
                  {cancelling ? "Updating…" : "Turn off auto-renew"}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs h-7 px-2"
                  disabled={cancelling}
                  onClick={handleTurnOnAutoRenew}
                >
                  {cancelling ? "Updating…" : "Turn on auto-renew"}
                </Button>
              )
            )}
          </div>
        </div>

        <Separator className="my-5" />

        {/* 4 Stat Metrics */}
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-muted/50 px-4 py-3">
            <p className="text-xs text-muted-foreground">Received Leads</p>
            <p className="text-sm font-semibold text-foreground">
              {(usage as any).received_leads ?? (usage as any).leads_used ?? usage.proposals_used} of{" "}
              {usage.proposal_limit === null ? "Unlimited" : usage.proposal_limit}
              {usage.proposals_remaining !== null && usage.proposals_remaining !== undefined
                ? ` (${usage.proposals_remaining} left)`
                : ""}
            </p>
            {(usage as any).carried_leads > 0 && (
              <p className="text-[11px] text-emerald-600 mt-0.5">
                Includes {(usage as any).carried_leads} carried-over leads
              </p>
            )}
          </div>

          <div className="rounded-xl bg-muted/50 px-4 py-3">
            <p className="text-xs text-muted-foreground">Completed Leads</p>
            <p className="text-sm font-semibold text-foreground">
              {(usage as any).completed_leads ?? 0} of{" "}
              {(usage as any).received_leads ?? (usage as any).leads_used ?? usage.proposals_used} completed
            </p>
          </div>

          <div className="rounded-xl bg-muted/50 px-4 py-3">
            <p className="text-xs text-muted-foreground">Featured credits</p>
            <p className="text-sm font-semibold text-foreground">
              {usage.featured_credits_remaining} remaining
            </p>
          </div>

          <div className="rounded-xl bg-muted/50 px-4 py-3">
            <p className="text-xs text-muted-foreground">Next invoice</p>
            <p className="text-sm font-semibold text-foreground">
              {usd(Number(currentPlan?.price ?? 0))} on {nextBillingFormatted}
            </p>
          </div>
        </div>
      </section>

      {queue.length > 0 && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-card">
          <h3 className="font-display text-base font-bold text-foreground">Upcoming plans</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Starts automatically when your current plan ends or its leads finish. Unused leads are carried over.
            {(usage as any).auto_renew ? " Auto-renew will start after your queued plans." : ""}
          </p>
          <div className="mt-3 space-y-2">
            {queue.map((q) => (
              <div
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-sm"
              >
                <div>
                  <span className="font-semibold text-foreground">
                    {q.plan_name}
                    {q.purchase_type === "renewal" && (
                      <span className="ml-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Renewal (auto)
                      </span>
                    )}
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    · {q.leads === null ? "Unlimited leads" : `${q.leads} leads`} ·{" "}
                    {q.test_duration_seconds ? `${q.test_duration_seconds}s (TEST)` : `${q.duration_days} days`}
                  </span>
                </div>
                <span className="text-xs font-medium text-primary">
                  {q.expected_start_at
                    ? `Starts at ${new Date(q.expected_start_at).toLocaleString()}`
                    : "Starts automatically after current plan"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Available Plans Section */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-bold text-foreground">Available plans</h2>
        {hasActiveSubscription && (
          <p className="text-xs text-muted-foreground font-medium">
            Active plan is active until {nextBillingFormatted}. Cancel before switching to another plan.
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const isCurrent = currentPlan?.id === p.id || subscription?.plan_id === p.id;
          const isPopular = p.popular || p.sort_order === 2 || p.slug === "professional";
          const featuresList = parseFeatures(p.features);

          return (
            <div
              key={p.id}
              className={`relative flex flex-col rounded-2xl border bg-card p-6 shadow-card transition-all ${isPopular
                ? "border-primary shadow-elevated ring-1 ring-primary/20"
                : "border-border"
                }`}
            >
              {isPopular && (
                <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground shadow-sm">
                  Most popular
                </span>
              )}

              <h3 className="font-display text-lg font-bold text-foreground">{p.name}</h3>

              <p className="mt-2 font-display text-3xl font-extrabold text-primary">
                {Number(p.price) === 0 ? (
                  "Free"
                ) : (
                  <>
                    {usd(Number(p.price))}
                    <span className="text-sm font-medium text-muted-foreground">/mo</span>
                  </>
                )}
              </p>

              <p className="mt-2 text-sm text-muted-foreground">{p.description}</p>

              <ul className="mt-4 flex-1 space-y-2 text-sm text-foreground/90">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-500" />
                  <span>
                    {p.proposal_limit != null
                      ? `${p.proposal_limit} leads per month`
                      : "Unlimited leads"}
                  </span>
                </li>
              </ul>

              <Button
                className="mt-5 w-full font-semibold"
                variant={isCurrent ? "outline" : "secondary"}
                onClick={() => handleSelectPlan(p)}
              >
                {isCurrent
                  ? "Current plan (Top up)"
                  : hasActiveSubscription
                    ? "Upgrade / Switch"
                    : "Subscribe"}
              </Button>
            </div>
          );
        })}
      </div>

      {/* Stripe Checkout Modal */}
      {selectedPlan && (
        <StripeSubscriptionModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          plan={selectedPlan}
          defaultAutoRenew={Boolean(hasActiveSubscription && (usage as any)?.auto_renew)}
          onSuccess={() => {
            setIsModalOpen(false);
            loadSubscriptionData();
            toast.success(`You are now subscribed to the ${selectedPlan.name} plan!`, {
              // description: "Your new proposal benefits are active immediately.",
            });
          }}
        />
      )}

      {/* Upgrade / Switch Preview Confirm Dialog */}
      <ConfirmDialog
        open={confirmUpgradeOpen}
        onOpenChange={setConfirmUpgradeOpen}
        title={`Switch to ${selectedPlan?.name || "Plan"}`}
        description={
          upgradePreview
            ? upgradePreview.message ||
              `Your current plan stays active. The new plan starts automatically when the current plan ends or its leads finish.`
            : "Your remaining leads will be carried forward to the new plan."
        }
        confirmText="Continue to Payment"
        onConfirm={() => {
          setConfirmUpgradeOpen(false);
          setIsModalOpen(true);
        }}
      />

      {/* Free Plan Confirm Dialog */}
      <ConfirmDialog
        open={confirmFreeOpen}
        onOpenChange={setConfirmFreeOpen}
        title={`Activate ${selectedPlan?.name || "Free Plan"}?`}
        description="This free plan can be used only once, does not renew, and needs no card."
        confirmText="Activate free plan"
        loading={activatingFree}
        onConfirm={async () => {
          if (!selectedPlan) return;
          try {
            setActivatingFree(true);
            await subscriptionApi.activateFreePlan(selectedPlan.id);
            toast.success(`${selectedPlan.name} activated!`);
            setConfirmFreeOpen(false);
            await refreshAccess();
            await loadSubscriptionData();
            window.dispatchEvent(new Event("subscription:updated"));
          } catch (err: any) {
            const backendMsg = err?.response?.data?.message || err?.data?.message || err?.message;
            const code = err?.response?.data?.code || err?.data?.code || err?.code;
            if (backendMsg) {
              toast.error(backendMsg);
            } else if (code === "FREE_PLAN_ALREADY_USED") {
              toast.error("You have already used this free plan.");
            } else if (code === "FREE_PLAN_REQUIRES_NO_ACTIVE_PLAN") {
              toast.error("Free plan is available only when you have no active plan.");
            } else if (code === "FREE_PLAN_NO_AUTO_RENEW") {
              toast.error("Free plans do not support auto-renew.");
            } else {
              toast.error("Failed to activate free plan.");
            }
          } finally {
            setActivatingFree(false);
          }
        }}
      />

      {/* Save Card for Auto-Renew Modal */}
      <SaveCardForAutoRenewModal
        isOpen={saveCardModalOpen}
        onClose={() => setSaveCardModalOpen(false)}
        onSuccess={async () => {
          setSaveCardModalOpen(false);
          await refreshAccess();
          await loadSubscriptionData();
          window.dispatchEvent(new Event("subscription:updated"));
        }}
      />

      {/* Reusable Confirm Dialog for Turning Off Auto-Renew */}
      <ConfirmDialog
        open={confirmCancelOpen}
        onOpenChange={setConfirmCancelOpen}
        title="Turn off auto-renew"
        description={`Your plan stays active until ${formatDateTime(subscription?.end_date)}. If your renewal was already charged it will be refunded.`}
        confirmText="Turn off auto-renew"
        cancelText="Keep auto-renew"
        variant="destructive"
        loading={cancelling}
        onConfirm={handleCancelSubscription}
      />
    </div>
  );
}
