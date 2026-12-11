import React, { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  CornerDownRight,
  CreditCard,
  DollarSign,
  FileText,
  Info,
  Loader2,
  MapPin,
  MessageSquare,
  Navigation,
  Search,
  ShieldCheck,
  Star,
  Tag,
  User,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { TruncatedText } from "@/components/ui/truncated-text";
import { Timeline } from "@/components/shared/Timeline";
import { EmptyState, PageHeader, StatusPill, VerifiedBadge } from "@/components/shared/primitives";
import { usd } from "@/components/shared/cards";
import { getOrderDetails } from "@/services/order";
import { appointmentApi } from "@/services/booking";
import { ratingApi } from "@/services/rating";
import { chatApi } from "@/services/chat";
import { BOOKING_FLOW, getBookingFlow, getBookingTimelineStepStates } from "@/constants";
import { normalizeBooking, getTimelineStep, getBookingStatusDisplay } from "@/utils/bookingAdapter";
import { formatDisplayDate } from "@/utils/format";
import StripeBookingModal from "@/components/payment/StripeBookingModal";
import toast from "react-hot-toast";
import { CARD_SECTION_SHADOW } from "@/styles";
import { useFormik } from "formik";
import {
  reviewValidationSchema,
  type ReviewFormValues,
  DEFAULT_REVIEW_VALUES,
} from "@/validations/review";


export const CustomerOrderDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [booking, setBooking] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewed, setReviewed] = useState(false);
  const [existingReview, setExistingReview] = useState<any | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  const reviewFormik = useFormik<ReviewFormValues>({
    initialValues: DEFAULT_REVIEW_VALUES,
    validationSchema: reviewValidationSchema,
    onSubmit: async (values, { setSubmitting, resetForm }) => {
      const norm = booking ? normalizeBooking(booking) : null;
      if (!norm?.isCompleted) {
        toast.error("Reviews can only be submitted after the service is marked Completed.");
        return;
      }
      if (!norm?.isPaid) {
        toast.error("Payment must be completed before leaving a review.");
        return;
      }

      setSubmitting(true);
      try {
        const payload = {
          booking_id: Number(booking?.id || id),
          provider_id: booking?.provider?.id || booking?.provider_id,
          rating: values.rating,
          comment: values.comment.trim(),
        };
        await ratingApi.add(payload);
        toast.success("Review submitted successfully!");
        setReviewed(true);
        setExistingReview({
          rating: values.rating,
          comment: values.comment.trim(),
          created_at: new Date().toISOString(),
        });
        resetForm();
        fetchBooking();
      } catch (err: any) {
        toast.error(err?.response?.data?.message || err?.message || "Failed to submit review.");
      } finally {
        setSubmitting(false);
      }
    },
  });

  const fetchBooking = async () => {
    if (!id) return;
    setLoading(true);
    const numericId = id.replace(/\D/g, "") || id;

    try {
      let rawRes: any = null;
      try {
        rawRes = await getOrderDetails(numericId);
      } catch (e) {
        rawRes = await appointmentApi.getById(numericId);
      }

      // Unwrap nested structures: res.data.booking, res.data.data.booking, res.data, res.booking, etc.
      const extracted =
        rawRes?.data?.booking ||
        rawRes?.data?.data?.booking ||
        rawRes?.data?.data ||
        rawRes?.data ||
        rawRes?.booking ||
        rawRes;

      if (extracted) {
        const itemData = extracted.booking || extracted;
        setBooking(itemData);
        if (itemData.review) {
          setReviewed(true);
          setExistingReview(itemData.review);
        } else if (itemData.rating) {
          setReviewed(true);
          setExistingReview({
            rating: itemData.rating,
            comment: itemData.review_comment || itemData.comment || "",
            created_at: itemData.reviewed_at || itemData.updated_at,
            provider_reply: itemData.provider_reply || itemData.review_reply || null,
            reply_date: itemData.reply_date || null,
          });
        } else if (
          itemData.reviewed ||
          itemData.status === "Reviewed" ||
          itemData.appointment_status === "Reviewed"
        ) {
          setReviewed(true);
        }
      }
    } catch (err) {
      console.error("Failed to load booking details:", err);
      toast.error("Failed to load booking details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBooking();
  }, [id]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-28">
        <Loader2 size={36} className="animate-spin text-primary mb-3" />
        <p className="text-sm text-muted-foreground">Loading booking details...</p>
      </div>
    );
  }

  if (!booking) {
    return (
      <div>
        <Link
          to="/customer/bookings"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft size={15} /> All bookings
        </Link>
        <EmptyState
          icon={CalendarDays}
          title="Booking not found"
          description="This booking may have been cancelled or removed."
          action={
            <Button asChild>
              <Link to="/customer/bookings">Back to bookings</Link>
            </Button>
          }
        />
      </div>
    );
  }

  // Normalize details
  const normalized = normalizeBooking(booking);

  const bkgDisplayId = booking.booking_number || (typeof id === "string" && id.startsWith("BKG-") ? id : normalized.displayId);
  const status = normalized.appointmentStatus || normalized.status;
  const isCancelled = normalized.isCancelled;
  const isCompleted = normalized.isCompleted;
  const isPriceUpdated = normalized.isPriceUpdated;
  const normStatus = (status || "").toLowerCase().trim();
  const isEnRoute = normStatus === "en route" || normStatus === "en_route";
  const isArrived = normStatus === "arrived" || normStatus === "arrived at site";
  const isInProgress = ["in progress", "in_progress", "in_process", "in process"].includes(normStatus);

  const isPaid = normalized.isPaid;
  const rawPaymentStatus = String(booking?.payment_status || booking?.payment?.payment_status || normalized.paymentStatus || "").toLowerCase();
  const isPartiallyRefunded = rawPaymentStatus === "partially_refunded" || rawPaymentStatus === "partially refunded" || Boolean(normalized.isPartiallyRefunded);
  const isRefunded = rawPaymentStatus === "refunded" || Boolean(normalized.isRefunded);
  const isPartiallyPaid =
    rawPaymentStatus === "partially_paid" ||
    rawPaymentStatus === "partially paid" ||
    Boolean(normalized.isPartiallyPaid);
  let finSnapshot: any = null;
  if (booking?.notes && String(booking.notes).trim().startsWith("{")) {
    try {
      finSnapshot = JSON.parse(booking.notes)?.financial_snapshot || JSON.parse(booking.notes);
    } catch (e) { }
  }

  const priceAdj = (booking as any)?.price_adjustment || (booking?.notes && String(booking.notes).trim().startsWith("{") ? (JSON.parse(booking.notes)?.price_adjustment || JSON.parse(booking.notes)) : null);
  const counterNote = priceAdj?.counter_note || priceAdj?.note_text || (booking?.notes && !String(booking.notes).trim().startsWith("{") ? booking.notes : null);

  // Pricing calculations
  const pricingData = (booking as any)?.pricing || finSnapshot || {};
  const totalAmountNum = Number(pricingData.customer_total ?? pricingData.total ?? normalized.totalAmount ?? 0);
  const subtotalNum = Number(pricingData.subtotal ?? pricingData.proposal_total ?? normalized.subtotal ?? 0);
  const serviceFeeNum = Number(pricingData.service_fee ?? normalized.serviceFee ?? 0);
  const platformFeeNum = Number(pricingData.platform_fee ?? normalized.platformFee ?? 0);
  const discountAmountNum = Number(pricingData.discount_amount ?? normalized.discountAmount ?? 0);
  const lineItemsSubtotalNum = Number(pricingData.line_items_subtotal ?? normalized.lineItemsSubtotal ?? (discountAmountNum > 0 ? subtotalNum + discountAmountNum : subtotalNum));
  const serviceFeeRateNum = Number(pricingData.service_fee_rate) || (subtotalNum > 0 && serviceFeeNum > 0 ? Math.round((serviceFeeNum / subtotalNum) * 100) : 0);

  const remainingBalanceNum = Number(
    booking?.remaining_balance ?? normalized.remainingBalance ?? 0
  );
  const initialPaymentAmountNum = Number(
    booking?.initial_payment_amount ?? normalized.initialPaymentAmount ?? 0
  );
  const totalPaidAmountNum = Number(
    booking?.total_paid_amount ??
      normalized.totalPaidAmount ??
      (isPaid
        ? totalAmountNum
        : isPartiallyPaid
        ? initialPaymentAmountNum
        : 0)
  );
  const hasRemainingBalance = remainingBalanceNum > 0.009;
  const isFullyCompletedAndPaid = (isCompleted || reviewed) && isPaid;
  const isCustomOrPartial = Boolean(normalized.isPartialPayment);
  const customerStatusLabel = getBookingStatusDisplay(status, "customer", {
    isPaid: isPaid || isCompleted,
    isReviewed: reviewed,
    isPartiallyPaid: isPartiallyPaid && !isCompleted,
    isFullyCompletedAndPaid,
  });
  const timelineSteps = getBookingFlow(isPartiallyPaid, isFullyCompletedAndPaid, isCustomOrPartial);
  const currentTimelineStep = getTimelineStep(status, isPaid, reviewed, isPartiallyPaid, isFullyCompletedAndPaid, isCustomOrPartial);

  const serviceName = normalized.serviceName;
  const categoryName = normalized.categoryName;
  const providerName = normalized.providerName;
  const providerAddress = booking.provider?.service_location_address || "";
  const providerCityState = [booking.provider?.city, booking.provider?.state].filter(Boolean).join(", ");
  const isCustom = normalized.isCustom;
  const serviceDescription = normalized.serviceDescription;

  const formattedDate = normalized.formattedDate !== "Date to be confirmed" ? normalized.formattedDate : (booking.schedule?.date || normalized.date || "Date Pending");
  const formattedTime = normalized.timeSlotName
    ? `${normalized.timeSlotName} ${normalized.time ? `(${normalized.time})` : ""}`
    : (normalized.formattedTime && !["TBD", "Time TBD", "Time to be confirmed"].includes(normalized.formattedTime) ? normalized.formattedTime : "Not Available");
  const formattedAddress = normalized.address;

  const paidTotalAmount = Number(
    booking?.payment?.amount ||
    finSnapshot?.customer_total ||
    priceAdj?.original_total_amount ||
    (isPaid ? totalAmountNum : 0)
  ) || totalAmountNum;

  const paidSubtotal = Number(
    finSnapshot?.line_items_subtotal ||
    finSnapshot?.proposal_total ||
    subtotalNum
  ) || subtotalNum;

  const paidFee = Math.max(0, Number((paidTotalAmount - paidSubtotal).toFixed(2)));

  // Format Payment Date
  let formattedPaymentDate = "";
  if (normalized.paymentDate) {
    try {
      const d = new Date(normalized.paymentDate);
      if (!isNaN(d.getTime())) {
        formattedPaymentDate = d.toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        });
      }
    } catch {
      formattedPaymentDate = String(normalized.paymentDate);
    }
  }

  const handleOpenChat = async () => {
    if (isCancelled) {
      toast.error("Chat is unavailable for cancelled bookings.");
      return;
    }
    try {
      const res = await chatApi.createChat({
        project_id: booking.project_id || undefined,
        booking_id: booking.id,
      });
      const raw = (res as any)?.data || res;
      const chat = raw?.data || raw;
      const chatId = chat?.id || chat?.chat_id || raw?.id || raw?.chat_id || booking.id;
      navigate("/messages", { state: { selectedChatId: chatId } });
    } catch (err) {
      navigate("/messages", { state: { selectedChatId: booking.id } });
    }
  };

  const canReportIssue =
    isPaid &&
    !isCancelled &&
    ["confirmed", "accepted", "job accepted", "en route", "en_route", "arrived", "arrived at site", "in progress", "in_progress", "completed", "finished", "delivered", "reviewed"].includes(normStatus) &&
    (!booking.dispute_deadline_at || new Date() <= new Date(booking.dispute_deadline_at));

  return (
    <div className="space-y-6">
      {/* Back Link */}
      <Link
        to="/customer/bookings"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft size={15} /> Back to My Bookings
      </Link>

      {/* Header Banner */}
      <div className={CARD_SECTION_SHADOW}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${isCustom
                  ? "bg-amber-500/10 text-amber-600 border border-amber-200"
                  : "bg-primary/10 text-primary border border-primary/20"
                  }`}
              >
                {isCustom ? <FileText size={12} /> : <Tag size={12} />}
                {isCustom ? "Custom Quote Request" : "Direct Service"}
              </span>
              <span className="text-xs font-mono font-bold text-muted-foreground">
                {bkgDisplayId}
              </span>
            </div>

            <h1 className="font-display text-2xl font-extrabold text-foreground mt-1">
              {serviceName}
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Category: <strong className="text-foreground">{categoryName}</strong> · Provider:{" "}
              <strong className="text-foreground">{providerName}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <StatusPill status={customerStatusLabel} />

            {(() => {
              const pStat = String(booking?.payment_status || booking?.payment?.payment_status || "").toLowerCase();
              if (pStat === "refunded") {
                return (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-blue-500/10 text-blue-600 border border-blue-200">
                    <DollarSign size={13} /> Payment: Refunded (100%)
                  </span>
                );
              }
              if (pStat === "partially_refunded") {
                return (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/10 text-purple-600 border border-purple-200">
                    <DollarSign size={13} /> Payment: Partially Refunded
                  </span>
                );
              }
              if (isPartiallyPaid && !isCompleted) {
                return (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/10 text-purple-700 border border-purple-200">
                    <DollarSign size={13} /> Payment: Partially Paid ({usd(totalPaidAmountNum)} paid · {usd(remainingBalanceNum)} due)
                  </span>
                );
              }
              const isDisplayPaid = isPaid || isCompleted;
              return (
                <span
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${isDisplayPaid
                    ? "bg-success-soft text-success border border-success/20"
                    : "bg-amber-500/10 text-amber-700 border border-amber-200"
                    }`}
                >
                  <DollarSign size={13} />
                  {isDisplayPaid
                    ? "Payment: Paid"
                    : normalized.isPartialPayment && initialPaymentAmountNum > 0 && initialPaymentAmountNum < totalAmountNum
                    ? `Payment: Deposit Pending (${usd(remainingBalanceNum)} due)`
                    : "Payment: Pending"}
                </span>
              );
            })()}

            {!isCancelled && (
              <Button variant="outline" size="sm" onClick={handleOpenChat} className="gap-1.5 text-xs">
                <MessageSquare size={14} /> Message Pro
              </Button>
            )}

            {!isPaid && !isCancelled && (
              <>
                {isPartiallyPaid && hasRemainingBalance ? (
                  isCompleted ? (
                    <Button
                      size="sm"
                      onClick={() => setShowPaymentModal(true)}
                      className="gap-1.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      <CreditCard size={14} /> Pay Remaining Balance ({usd(remainingBalanceNum)})
                    </Button>
                  ) : (
                    <span className="text-xs font-medium text-muted-foreground bg-muted/60 px-3 py-1.5 rounded-lg border border-border">
                      Remaining balance ({usd(remainingBalanceNum)}) due after completion
                    </span>
                  )
                ) : !isPartiallyPaid ? (
                  <Button
                    size="sm"
                    onClick={() => setShowPaymentModal(true)}
                    className="gap-1.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    <CreditCard size={14} />{" "}
                    {normalized.isPartialPayment && initialPaymentAmountNum > 0 && initialPaymentAmountNum < totalAmountNum
                      ? `Pay Deposit (${usd(initialPaymentAmountNum)})`
                      : `Pay Now (${usd(totalAmountNum)})`}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid: Details & Sidebar */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {/* Cancellation Reason & Refund Banner */}
          {isCancelled && (
            <section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 shadow-card space-y-3">
              <div className="flex items-start gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-destructive/10 text-destructive shrink-0">
                  <XCircle size={20} />
                </span>
                <div className="space-y-1">
                  <h3 className="font-bold text-destructive text-base">
                    Booking Cancelled
                  </h3>
                  {(normalized.cancellationReason || booking.cancellation_reason) && (
                    <p className="text-xs text-foreground font-medium">
                      <strong>Reason:</strong> {normalized.cancellationReason || booking.cancellation_reason}
                    </p>
                  )}
                  {(() => {
                    const pStat = String(booking?.payment_status || booking?.payment?.payment_status || "").toLowerCase();
                    const refundedAmt = booking?.payment?.refunded_amount ? Number(booking.payment.refunded_amount) : null;

                    if (pStat === "refunded") {
                      return (
                        <p className="text-xs text-muted-foreground pt-1">
                          💳 <strong>100% Full Refund Issued:</strong> A full refund of {usd(totalAmountNum)} was processed to your original payment method.
                        </p>
                      );
                    }
                    if (pStat === "partially_refunded") {
                      return (
                        <p className="text-xs text-muted-foreground pt-1">
                          💳 <strong>Partial Refund Issued:</strong> {refundedAmt ? `A refund of ${usd(refundedAmt)}` : "A partial refund"} was processed by Admin to your original payment method.
                        </p>
                      );
                    }
                    if (isPaid) {
                      return (
                        <p className="text-xs text-muted-foreground pt-1">
                          💳 <strong>Refund Status:</strong> Payment of {usd(totalAmountNum)} was received. A refund has been initiated to your original payment method.
                        </p>
                      );
                    }
                    if (isPartiallyPaid || (initialPaymentAmountNum > 0 && Number(booking?.initial_payment_amount || 0) > 0)) {
                      const depositPaid = Number(booking?.total_paid_amount || booking?.initial_payment_amount || initialPaymentAmountNum);
                      return (
                        <p className="text-xs text-muted-foreground pt-1">
                          💳 <strong>Refund Status:</strong> Upfront deposit of {usd(depositPaid)} was received. A refund has been initiated according to the cancellation policy.
                        </p>
                      );
                    }
                    return (
                      <p className="text-xs text-muted-foreground pt-1">
                        No payment was captured for this booking.
                      </p>
                    );
                  })()}
                </div>
              </div>
            </section>
          )}


          {/* Status Informational Banners */}
          {isEnRoute && (
            <section className="rounded-2xl border border-indigo-200 bg-indigo-500/10 p-4 text-xs text-indigo-900 flex items-center gap-3">
              <Navigation size={20} className="text-indigo-600 shrink-0" />
              <div>
                <p className="font-bold text-sm">Professional is En Route</p>
                <p className="text-muted-foreground mt-0.5">
                  Your provider is currently traveling to your location at {formattedAddress}.
                </p>
              </div>
            </section>
          )}

          {isArrived && (
            <section className="rounded-2xl border border-teal-200 bg-teal-500/10 p-4 text-xs text-teal-900 flex items-center gap-3">
              <MapPin size={20} className="text-teal-600 shrink-0" />
              <div>
                <p className="font-bold text-sm">Professional Arrived at Site</p>
                <p className="text-muted-foreground mt-0.5">
                  Your provider has arrived at the location and is ready to start service.
                </p>
              </div>
            </section>
          )}

          {isInProgress && (
            <section className="rounded-2xl border border-indigo-200 bg-indigo-500/10 p-4 text-xs text-indigo-900 flex items-center gap-3">
              <Clock size={20} className="text-indigo-600 shrink-0" />
              <div>
                <p className="font-bold text-sm">Service In Progress</p>
                <p className="text-muted-foreground mt-0.5">
                  Your professional is actively working on your service request.
                </p>
              </div>
            </section>
          )}

          {/* Price Adjustment Proposed Banner */}
          {isPriceUpdated && (
            <section className="rounded-2xl border border-amber-300 bg-amber-500/10 p-6 shadow-card space-y-3">
              <div className="flex items-start gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-amber-500/20 text-amber-800 shrink-0">
                  <Clock size={20} />
                </span>
                <div>
                  <h3 className="font-bold text-amber-900 text-base">
                    Provider Proposed Price Adjustment: {usd(totalAmountNum)}
                  </h3>
                  {priceAdj?.original_total_amount > 0 && priceAdj.original_total_amount !== totalAmountNum && (
                    <p className="text-xs text-amber-800 font-semibold mt-1">
                      Original Service Price: {usd(priceAdj.original_total_amount)}
                      {priceAdj.additional_amount_due > 0 && (
                        <span className="text-amber-900 font-extrabold ml-1">
                          (Additional Amount Due: +{usd(priceAdj.additional_amount_due)})
                        </span>
                      )}
                    </p>
                  )}
                  {counterNote && (
                    <p className="text-xs text-amber-800 mt-1 italic">"{counterNote}"</p>
                  )}
                  <p className="text-xs text-amber-700 mt-1">
                    Please review the updated price proposal and proceed to accept/pay the adjustment.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Service Details & Schedule Card */}
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-card space-y-5 overflow-hidden min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold flex items-center gap-2">
              <CalendarDays size={18} className="text-primary shrink-0" /> Service &amp; Schedule Details
            </h2>

            <dl className="grid gap-4 sm:grid-cols-2 min-w-0">
              <Detail icon={CalendarDays} label="Service Date" value={formattedDate} />
              <Detail icon={Clock} label="Time Slot" value={formattedTime} />
              <Detail icon={MapPin} label="Service Location" value={formattedAddress} />
              <Detail
                icon={User}
                label="Assigned Professional"
                value={
                  booking.provider?.verified === "verified"
                    ? `${providerName} (Verified)`
                    : providerName
                }
              />
            </dl>

            {providerAddress && (
              <div className="rounded-xl bg-muted/40 p-3.5 text-xs text-muted-foreground space-y-1 overflow-hidden min-w-0">
                <span className="font-bold text-foreground block">Professional Base Address:</span>
                <p className="break-words leading-relaxed">{providerAddress} {providerCityState ? `(${providerCityState})` : ""}</p>
              </div>
            )}

            {serviceDescription && serviceDescription !== "Service details and requirements." && (
              <div className="rounded-xl border border-border bg-muted/20 p-3.5 sm:p-4 text-xs space-y-1 overflow-hidden min-w-0">
                <span className="font-bold text-muted-foreground uppercase tracking-wider block text-[11px]">
                  Service Instructions &amp; Requirements
                </span>
                <p className="text-foreground leading-relaxed italic break-words">
                  "{serviceDescription}"
                </p>
              </div>
            )}
          </section>

          {/* Ordered Line Items Table */}
          <section className={`${CARD_SECTION_SHADOW} space-y-4 min-w-0`}>
            <h2 className="font-display text-base sm:text-lg font-bold flex items-center gap-2">
              <FileText size={18} className="text-primary shrink-0" /> Ordered Services &amp; Line Items ({normalized.servicesList.length})
            </h2>

            {normalized.servicesList.length > 0 ? (
              <div className="rounded-xl border border-border overflow-hidden divide-y divide-border text-xs min-w-0">
                {normalized.servicesList.map((svc: any, idx: number) => {
                  const depositPct = svc.partial_payment_percentage != null ? Number(svc.partial_payment_percentage) : null;
                  const itemDeposit = svc.initial_payment_amount != null
                    ? Number(svc.initial_payment_amount)
                    : (depositPct != null && depositPct < 100 ? Math.round(Number(svc.total) * (depositPct / 100) * 100) / 100 : Number(svc.total));
                  const itemRemaining = svc.remaining_balance != null
                    ? Number(svc.remaining_balance)
                    : Math.max(0, Math.round((Number(svc.total) - itemDeposit) * 100) / 100);

                  return (
                    <div key={svc.id || idx} className="p-3.5 sm:p-4 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-foreground text-sm break-words">{svc.name}</p>
                        <p className="text-muted-foreground mt-0.5">
                          Quantity: {svc.quantity} × {usd(svc.unit_price)}
                        </p>

                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-extrabold text-foreground text-sm">
                          {usd(svc.total)}
                        </span>
                        {depositPct != null && depositPct < 100 && (
                          <p className="text-[11px] text-muted-foreground">
                            {usd(itemDeposit)} upfront
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-border p-4 bg-muted/20 text-xs text-muted-foreground italic break-words">
                Direct service request — {serviceName}
              </div>
            )}
          </section>

          {/* Completed-Only & Paid-Only Rating & Reviews Section */}
          {isCompleted && isPaid && !reviewed && (
            <section className="rounded-2xl border border-border bg-card p-6 shadow-card space-y-4">
              <h2 className="font-display text-lg font-bold">Review this professional</h2>
              <p className="text-xs text-muted-foreground">
                Your service is marked <strong>Completed</strong>. Rate your experience to help the community.
              </p>
              <div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => reviewFormik.setFieldValue("rating", n)}
                      aria-label={`${n} stars`}
                      className="cursor-pointer transition-transform hover:scale-110"
                    >
                      <Star
                        size={26}
                        className={
                          n <= reviewFormik.values.rating
                            ? "fill-accent text-accent"
                            : "fill-muted text-muted-foreground/40"
                        }
                      />
                    </button>
                  ))}
                </div>
                {reviewFormik.touched.rating && reviewFormik.errors.rating && (
                  <p className="text-xs font-medium text-destructive mt-1.5">
                    {reviewFormik.errors.rating}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-medium">Your Feedback</span>
                  <span
                    className={`text-xs ${reviewFormik.values.comment.length > 950
                      ? "text-amber-500 font-semibold"
                      : "text-muted-foreground"
                      }`}
                  >
                    {reviewFormik.values.comment.length} / 1000
                  </span>
                </div>
                <Textarea
                  name="comment"
                  rows={4}
                  placeholder="How did the service go? Share details about quality, timeliness and communication (min 10 characters)..."
                  value={reviewFormik.values.comment}
                  onChange={reviewFormik.handleChange}
                  onBlur={reviewFormik.handleBlur}
                  className={
                    reviewFormik.touched.comment && reviewFormik.errors.comment
                      ? "border-destructive focus-visible:ring-destructive"
                      : ""
                  }
                />
                {reviewFormik.touched.comment && reviewFormik.errors.comment && (
                  <p className="text-xs font-medium text-destructive">
                    {reviewFormik.errors.comment}
                  </p>
                )}
                {reviewFormik.values.comment.length > 0 &&
                  reviewFormik.values.comment.length < 10 && (
                    <p className="text-xs text-amber-500 font-medium">
                      Please write at least {10 - reviewFormik.values.comment.length} more character(s).
                    </p>
                  )}
              </div>

              <Button
                onClick={() => reviewFormik.handleSubmit()}
                disabled={reviewFormik.isSubmitting}
                className="text-xs"
              >
                {reviewFormik.isSubmitting ? (
                  <Loader2 size={16} className="animate-spin mr-2" />
                ) : null}
                Submit Review
              </Button>
            </section>
          )}

          {/* Rating Locked Notice for Completed but Unpaid Jobs */}
          {isCompleted && !isPaid && !reviewed && (
            <section className="rounded-2xl border border-border bg-card p-4 shadow-card text-xs text-muted-foreground flex items-center gap-3 min-w-0 overflow-hidden">
              <Star size={18} className="text-muted-foreground shrink-0" />
              <p className="break-words leading-relaxed min-w-0 flex-1">
                <strong>Rating &amp; Review Locked:</strong> Payment must be marked as <strong>Paid</strong> before submitting a review.
              </p>
            </section>
          )}

          {/* Rating Locked Notice for Active/Upcoming Jobs */}
          {!isCompleted && !reviewed && !isCancelled && (
            <section className="rounded-2xl border border-border bg-card p-4 shadow-card text-xs text-muted-foreground flex items-center gap-3 min-w-0 overflow-hidden">
              <Star size={18} className="text-muted-foreground shrink-0" />
              <p className="break-words leading-relaxed min-w-0 flex-1">
                <strong>Rating &amp; Review Locked:</strong> Reviews can only be submitted once the provider marks the job as <strong>Completed</strong>.
              </p>
            </section>
          )}

          {reviewed && (
            <section className="rounded-2xl border border-border bg-card p-6 shadow-card space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-success" />
                  Your Submitted Review
                </h3>
                {(existingReview?.created_at || booking?.review?.created_at) && (
                  <span className="text-xs text-muted-foreground">
                    {formatDisplayDate(existingReview?.created_at || booking?.review?.created_at)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={18}
                    className={
                      n <= Number(existingReview?.rating || booking?.review?.rating || booking?.rating || 5)
                        ? "fill-accent text-accent"
                        : "fill-muted text-muted-foreground/30"
                    }
                  />
                ))}
                <span className="ml-2 text-xs font-bold text-foreground">
                  {existingReview?.rating || booking?.review?.rating || booking?.rating || 5} / 5 Stars
                </span>
              </div>

              {(existingReview?.comment || booking?.review?.comment || booking?.comment) && (
                <p className="text-sm text-foreground bg-muted/30 p-3.5 rounded-xl border border-border leading-relaxed italic">
                  "{existingReview?.comment || booking?.review?.comment || booking?.comment}"
                </p>
              )}

              {/* Provider Response Display */}
              {(() => {
                const providerReplyText =
                  existingReview?.provider_reply ||
                  existingReview?.reply ||
                  booking?.review?.provider_reply ||
                  booking?.review?.reply;
                const providerReplyDate =
                  existingReview?.reply_date ||
                  existingReview?.replied_at ||
                  booking?.review?.reply_date ||
                  booking?.review?.replied_at;

                if (!providerReplyText) return null;

                return (
                  <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-2 mt-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CornerDownRight size={15} className="text-primary shrink-0" />
                        <span className="text-xs font-bold text-foreground">
                          Response from {providerName}
                        </span>
                        <span className="text-[10px] bg-primary/10 text-primary font-bold px-2 py-0.5 rounded-full">
                          Provider
                        </span>
                      </div>
                      {providerReplyDate && (
                        <span className="text-[11px] text-muted-foreground">
                          {formatDisplayDate(providerReplyDate)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-foreground/90 pl-5 leading-relaxed">
                      {providerReplyText}
                    </p>
                  </div>
                );
              })()}
            </section>
          )}
        </div>

        {/* Sidebar: Timeline & Payment Summary */}
        <div className="space-y-6 min-w-0">
          {/* Order Lifecycle Timeline */}
          <section className={`${CARD_SECTION_SHADOW} space-y-4 overflow-hidden min-w-0`}>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-base sm:text-lg font-bold">Order Lifecycle Status</h2>
              {isCancelled && (
                <span className="rounded-full bg-destructive/10 text-destructive border border-destructive/20 font-bold text-xs px-2.5 py-0.5">
                  Cancelled
                </span>
              )}
            </div>
            {isCancelled ? (
              <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-lg bg-destructive/10 text-destructive shrink-0">
                  <XCircle size={18} />
                </span>
                <div>
                  <p className="font-bold text-destructive text-sm">Order Cancelled</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    This order has been cancelled and its lifecycle has ended.
                  </p>
                </div>
              </div>
            ) : (
              <Timeline
                steps={timelineSteps}
                current={currentTimelineStep}
                stepStates={getBookingTimelineStepStates(isPaid, currentTimelineStep, isPartiallyPaid, isFullyCompletedAndPaid, isCustomOrPartial)}
              />
            )}
          </section>

          {/* Payment Breakdown Card */}
          <section className={`${CARD_SECTION_SHADOW} space-y-4 overflow-hidden min-w-0`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold flex items-center gap-2">
                <CreditCard size={18} className="text-primary shrink-0" /> Payment Summary
              </h2>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                  isPartiallyRefunded || isRefunded
                    ? "bg-purple-500/10 text-purple-700 border border-purple-200"
                    : isPartiallyPaid && !isCompleted
                    ? "bg-purple-500/10 text-purple-700 border border-purple-200"
                    : isPaid || isCompleted
                    ? "bg-success-soft text-success border border-success/20"
                    : "bg-amber-500/10 text-amber-700 border border-amber-200"
                }`}
              >
                {isPartiallyRefunded
                  ? "Partially Refunded"
                  : isRefunded
                  ? "Refunded"
                  : isPartiallyPaid && !isCompleted
                  ? "Partially Paid"
                  : isPaid || isCompleted
                  ? "Paid"
                  : "Pending"}
              </span>
            </div>

            <dl className="space-y-2.5 text-xs min-w-0">
              {discountAmountNum > 0 && lineItemsSubtotalNum > subtotalNum && (
                <div className="flex justify-between items-center gap-2 text-muted-foreground min-w-0">
                  <span className="truncate">Gross Line Items Subtotal</span>
                  <span className="font-semibold text-foreground shrink-0">{usd(lineItemsSubtotalNum)}</span>
                </div>
              )}
              {discountAmountNum > 0 && (
                <div className="flex justify-between items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium min-w-0">
                  <span className="truncate">Discount Applied</span>
                  <span className="shrink-0">-{usd(discountAmountNum)}</span>
                </div>
              )}
              <div className="flex justify-between items-center gap-2 text-muted-foreground min-w-0">
                <span className="truncate">{discountAmountNum > 0 ? "Net Services Quote" : "Subtotal (Services)"}</span>
                <span className="font-semibold text-foreground shrink-0">{usd(isPaid && isPriceUpdated ? paidSubtotal : subtotalNum)}</span>
              </div>
              {/* Taxes (if applicable) */}
              {Number(pricingData.tax_amount || 0) > 0 && (
                <div className="flex justify-between items-center gap-2 text-muted-foreground min-w-0">
                  <span className="truncate">Taxes</span>
                  <span className="font-semibold text-foreground shrink-0">{usd(Number(pricingData.tax_amount))}</span>
                </div>
              )}
              <Separator />
              <div className="flex items-center justify-between gap-2 text-sm pt-1 min-w-0">
                <span className="font-bold text-foreground truncate">{isPaid && isPriceUpdated ? "Total Paid Amount" : "Total Amount"}</span>
                <span className="font-extrabold text-primary text-base shrink-0">
                  {usd(isPaid && isPriceUpdated ? paidTotalAmount : (totalAmountNum > 0 ? totalAmountNum : subtotalNum))}
                </span>
              </div>

              {(isPartiallyPaid || (normalized.isPartialPayment && remainingBalanceNum > 0)) && (
                <div className="rounded-lg bg-primary/5 border border-primary/20 p-2.5 space-y-1.5 mt-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground font-medium">
                      {normalized.partialPaymentPercentage && !normalized.hasMixedPartialPercentages && normalized.partialPaymentPercentage < 100 && (!normalized.servicesList || normalized.servicesList.length <= 1)
                        ? `Upfront Deposit (${normalized.partialPaymentPercentage}%):`
                        : "Upfront Deposit:"}
                    </span>
                    <span className="font-bold text-foreground">{usd(initialPaymentAmountNum)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground font-medium">Balance after deposit:</span>
                    <span className="font-bold text-primary">
                      {usd(
                        totalPaidAmountNum === 0
                          ? Math.max(0, Number(normalized.totalAmount || 0) - initialPaymentAmountNum)
                          : remainingBalanceNum
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs pt-1 border-t border-border/40">
                    <span className="text-muted-foreground font-medium">Total Paid to Date:</span>
                    <span className="font-bold text-foreground">{usd(totalPaidAmountNum)}</span>
                  </div>
                </div>
              )}
            </dl>

            {/* Payment Details Box */}
            <div className="rounded-xl border border-border p-3.5 sm:p-4 bg-muted/20 space-y-2 text-xs overflow-hidden min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
                <span className="text-muted-foreground font-medium">Payment Status:</span>
                <span
                  className={`font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    isPartiallyRefunded || isRefunded
                      ? "bg-purple-500/10 text-purple-700 border border-purple-200"
                      : isPartiallyPaid
                      ? "bg-purple-500/10 text-purple-700 border border-purple-200"
                      : isPaid
                      ? "bg-success-soft text-success"
                      : "bg-amber-500/10 text-amber-700"
                  }`}
                >
                  {isPartiallyRefunded
                    ? "Partially Refunded"
                    : isRefunded
                    ? "Refunded"
                    : isPartiallyPaid
                    ? "Partially Paid"
                    : isPaid
                    ? "Paid (Success)"
                    : "Pending Payment"}
                </span>
              </div>

              {isPartiallyPaid && (
                <>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border">
                    <span>Deposit Status:</span>
                    <span className="font-semibold text-success">Paid ({usd(initialPaymentAmountNum)})</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                    <span>Remaining Balance:</span>
                    <span className="font-bold text-primary">{usd(remainingBalanceNum)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                    <span>Final Payment Stage:</span>
                    <span className={`font-semibold ${isCompleted ? "text-success" : "text-amber-600"}`}>
                      {isCompleted ? "Unlocked (Completed)" : "Awaiting Completion"}
                    </span>
                  </div>
                </>
              )}

              {isPaid && booking.payment?.payment_method_type && (
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border">
                  <span>Payment Method:</span>
                  <span className="font-semibold text-foreground capitalize">
                    {booking.payment.payment_method_type}
                  </span>
                </div>
              )}

              {isPaid && booking.payment?.amount && Number(booking.payment.amount) !== totalAmountNum && (
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border">
                  <span>Total Charged Amount:</span>
                  <span className="font-bold text-foreground">{usd(Number(booking.payment.amount))}</span>
                </div>
              )}

              {formattedPaymentDate && (
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border">
                  <span>Payment Date:</span>
                  <span className="font-semibold text-foreground">{formattedPaymentDate}</span>
                </div>
              )}

              {normalized.finalPaymentDate && (
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border">
                  <span>Final Payment Date:</span>
                  <span className="font-semibold text-foreground">{formatDisplayDate(normalized.finalPaymentDate)}</span>
                </div>
              )}
            </div>

            {/* Pay Now Action Button if Payment Pending */}
            {!isPaid && !isCancelled && (
              <>
                {isPartiallyPaid && hasRemainingBalance ? (
                  isCompleted ? (
                    <Button
                      className="w-full gap-2 mt-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-sm"
                      onClick={() => setShowPaymentModal(true)}
                    >
                      <CreditCard size={15} /> Pay Remaining Balance ({usd(remainingBalanceNum)})
                    </Button>
                  ) : (
                    <div className="rounded-xl border border-blue-200 bg-blue-500/10 p-3 mt-2 text-xs text-blue-900 dark:text-blue-200">
                      <p className="font-semibold flex items-center gap-1.5">
                        <Info size={14} className="text-blue-600 shrink-0" /> Balance due after completion
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                        Your upfront deposit of {usd(initialPaymentAmountNum)} is confirmed. The remaining balance of {usd(remainingBalanceNum)} will be payable after the service is marked Completed.
                      </p>
                    </div>
                  )
                ) : !isPartiallyPaid ? (
                  <Button
                    className="w-full gap-2 mt-2"
                    onClick={() => setShowPaymentModal(true)}
                  >
                    <CreditCard size={15} />{" "}
                    {normalized.isPartialPayment && initialPaymentAmountNum > 0 && initialPaymentAmountNum < totalAmountNum
                      ? `Pay Deposit (${usd(initialPaymentAmountNum)})`
                      : `Complete Payment (${usd(totalAmountNum)})`}
                  </Button>
                ) : null}
              </>
            )}
          </section>
        </div>
      </div>

      {/* STRIPE PAYMENT MODAL */}
      {showPaymentModal && (
        <StripeBookingModal
          isOpen={showPaymentModal}
          onClose={() => setShowPaymentModal(false)}
          bookingData={booking}
          onSuccess={() => {
            setShowPaymentModal(false);
            toast.success("Payment completed successfully!");
            fetchBooking();
          }}
        />
      )}
    </div>
  );
};

function Detail({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 min-w-0">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
        <Icon size={16} />
      </span>
      <div className="min-w-0 flex-1 break-words">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-semibold text-foreground text-xs sm:text-sm break-words whitespace-normal leading-snug">
          {value}
        </dd>
      </div>
    </div>
  );
}

export default CustomerOrderDetail;
