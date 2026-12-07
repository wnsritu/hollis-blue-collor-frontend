import React, { useEffect, useState, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useFormik } from "formik";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  MapPin,
  FileQuestion,
  FileText,
  ImageIcon,
  Loader2,
  CheckCircle2,
  Tag,
  BadgeDollarSign,
  User,
  Mail,
  Phone,
  ExternalLink,
  Calculator,
  Info,
  MessageSquare,
  Lock,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Input } from "@/components/ui/input";
import { TruncatedText } from "@/components/ui/truncated-text";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Timeline } from "@/components/shared/Timeline";
import { EmptyState, PageHeader, StatusPill } from "@/components/shared/primitives";
import { usd } from "@/components/shared/cards";
import { projectApi, proposalApi } from "@/services/project";
import { bookingApi } from "@/services/booking";
import { chatApi } from "@/services/chat";
import { subscriptionApi } from "@/services/payment";
import { useProviderAccess } from "@/hooks/useProviderAccess";
import { proposalRules } from "@/rules/proposalRules";
import { formatDate, getTodayDateString, isPastDate, isSlotEarlierThanNow } from "@/utils/date";
import { cn } from "@/lib/utils";
import toast from "react-hot-toast";

import type { Project } from "@/types/api/project";
import type {
  CustomQuoteFormValues,
  CustomQuoteSubmitPayload,
} from "@/types";
import {
  DEFAULT_CUSTOM_QUOTE_VALUES,
  CUSTOM_QUOTE_FORM_STYLES,
  REQUEST_TIMELINE_STEPS,
  mapProjectStatusToTimelineStep,
  getProjectTimelineStepStates,
  PROPOSAL_TIME_SLOTS,
} from "@/constants";
import {
  customQuoteValidationSchema,
  calculateQuoteSplit,
  calculateQuoteTotal,
  calculateGrossQuoteAmount,
} from "@/validations";

const calculateExpiryDate = (val: string): Date => {
  const d = new Date();
  if (!val) {
    d.setDate(d.getDate() + 7);
    return d;
  }
  const clean = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const parts = clean.split("-").map(Number);
    const customD = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59);
    if (!isNaN(customD.getTime())) return customD;
  }
  const lower = clean.toLowerCase();
  if (lower.includes("24 hour") || lower.includes("1 day")) {
    d.setDate(d.getDate() + 1);
    return d;
  }
  if (lower.includes("3 day")) {
    d.setDate(d.getDate() + 3);
    return d;
  }
  if (lower.includes("7 day")) {
    d.setDate(d.getDate() + 7);
    return d;
  }
  if (lower.includes("14 day")) {
    d.setDate(d.getDate() + 14);
    return d;
  }
  if (lower.includes("30 day")) {
    d.setDate(d.getDate() + 30);
    return d;
  }
  const match = lower.match(/(\d+)/);
  if (match) {
    d.setDate(d.getDate() + parseInt(match[1], 10));
    return d;
  }
  d.setDate(d.getDate() + 7);
  return d;
};

export const ProviderCustomRequestDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const projectId = Number(id);

  const { can, limits, plan, isUnsubscribed, isLimitReached, isSuspended, suspendReason, refresh: refreshAccess } = useProviderAccess();

  const [project, setProject] = useState<Project | null>(null);
  const [existingProposal, setExistingProposal] = useState<any | null>(null);
  const [isEditingQuote, setIsEditingQuote] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [confirmWithdrawOpen, setConfirmWithdrawOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  interface PriceBreakdownState {
    service_fee_rate: number;
    service_fee: number;
    platform_fee: number;
    tax_rate: number;
    tax_amount: number;
    subtotal: number;
    total: number;
    is_partial_payment?: boolean;
    initial_payment_amount?: number;
    remaining_balance?: number;
    partial_payment_percentage?: number;
  }

  const [priceBreakdown, setPriceBreakdown] = useState<PriceBreakdownState | null>(null);
  const [calculatingPrice, setCalculatingPrice] = useState(false);

  const fetchProject = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const res = await projectApi.getById(projectId);
      const data = (res as any)?.data || res;
      setProject(data);

      try {
        const propRes = await proposalApi.listForProject(projectId);
        const propList = (propRes as any)?.data || propRes || [];
        const activeProp = Array.isArray(propList)
          ? propList.find((p: any) => p.status === "submitted" || p.status === "accepted" || p.status === "draft") ||
            propList.find((p: any) => p.status === "rejected") ||
            propList[0]
          : null;
        setExistingProposal(activeProp || null);
        if (activeProp?.status === "rejected") {
          setIsEditingQuote(false);
        }
      } catch (propErr) {
        console.log("No proposals or error fetching proposals for project", propErr);
      }
    } catch (err: any) {
      console.error("Failed to load project", err);
      toast.error("Failed to load request details.");
    } finally {
      setLoading(false);
    }
  };

  const formik = useFormik<CustomQuoteFormValues>({
    initialValues: DEFAULT_CUSTOM_QUOTE_VALUES,
    validationSchema: customQuoteValidationSchema,
    onSubmit: async (values, { setSubmitting }) => {
      const netQuoteAmount = calculateQuoteTotal(values);
      if (netQuoteAmount <= 0) {
        toast.error("Total quote amount must be greater than $0.");
        return;
      }

      if (values.proposedDate && isPastDate(values.proposedDate)) {
        toast.error("Proposed start date cannot be in the past.");
        return;
      }

      if (
        values.proposedDate &&
        values.proposedTimeSlot &&
        isSlotEarlierThanNow(values.proposedDate, values.proposedTimeSlot)
      ) {
        toast.error("Selected time slot has already passed for today. Please select an upcoming slot or a future date.");
        return;
      }

      if (values.proposedDate && !values.proposedTimeSlot) {
        toast.error("All time slots for today have already passed. Please select a future date.");
        return;
      }

      setSubmitting(true);
      try {
        const validUntilDate = calculateExpiryDate(values.expires);

        const lineItems = [
          {
            description: "Labor & Service",
            quantity: 1,
            unit_price: Number(values.labor) || 0,
          },
        ];

        if (Number(values.materials) > 0) {
          lineItems.push({
            description: "Materials & Supplies",
            quantity: 1,
            unit_price: Number(values.materials),
          });
        }
        if (Number(values.fees) > 0) {
          lineItems.push({
            description: "Additional Fees",
            quantity: 1,
            unit_price: Number(values.fees),
          });
        }
        if (Number(values.tax) > 0) {
          lineItems.push({
            description: "Taxes",
            quantity: 1,
            unit_price: Number(values.tax),
          });
        }
        const discountNum = Number(values.discount) || 0;
        const cleanWorkDescription = values.workDescription
          .replace(/(\r?\n)*Note: Includes applied discount of \$[\d\.]+\.?/gi, "")
          .trim();
        const noteWithDiscount = discountNum > 0
          ? `${cleanWorkDescription}\n\nNote: Includes applied discount of $${discountNum}.`
          : cleanWorkDescription;

        const slotInput = values.proposedTimeSlot || project?.preferred_time_slot_id || undefined;
        const numericSlotId = typeof slotInput === "number" || (slotInput !== undefined && !isNaN(Number(slotInput)) && String(slotInput).trim() !== "")
          ? Number(slotInput)
          : undefined;
        const stringSlotName = typeof slotInput === "string" && isNaN(Number(slotInput))
          ? slotInput
          : undefined;

        const depositPct =
          values.partialPaymentPercentage != null && String(values.partialPaymentPercentage).trim() !== ""
            ? Math.max(1, Math.min(100, Number(values.partialPaymentPercentage)))
            : 100;

        const payload: CustomQuoteSubmitPayload = {
          amount: netQuoteAmount,
          discount: discountNum,
          discount_amount: discountNum,
          currency: "usd",
          message: noteWithDiscount,
          proposed_date: values.proposedDate || project?.preferred_date || undefined,
          proposed_time_slot_id: numericSlotId,
          time_slot_name: stringSlotName,
          valid_until: validUntilDate.toISOString(),
          partial_payment_percentage: depositPct,
          line_items: lineItems,
        };

        if (existingProposal) {
          await proposalApi.update(existingProposal.id, payload as any);
          toast.success("Quote updated successfully!");
          setIsEditingQuote(false);
          await fetchProject();
        } else {
          await proposalApi.createForProject(projectId, payload as any);
          toast.success("Quote sent to customer successfully!");
          await fetchProject();
        }
      } catch (err: any) {
        const statusCode = err?.response?.status;
        const errorMsg = err?.response?.data?.message || err?.message || "Failed to submit quote.";
        toast.error(errorMsg);
        if (statusCode === 403) {
          refreshAccess();
        }
      } finally {
        setSubmitting(false);
      }
    },
  });

  const handleWithdrawQuote = async () => {
    if (!existingProposal) return;
    setWithdrawing(true);
    try {
      await proposalApi.remove(existingProposal.id);
      toast.success("Quote withdrawn successfully.");
      setConfirmWithdrawOpen(false);
      setExistingProposal(null);
      setIsEditingQuote(false);
      formik.resetForm();
      await fetchProject();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to withdraw quote.");
    } finally {
      setWithdrawing(false);
    }
  };

  const handleStartEditing = () => {
    if (!existingProposal || existingProposal.status === "rejected") return;
    const lineItems = Array.isArray(existingProposal.line_items) ? existingProposal.line_items : [];
    const laborItem = lineItems.find((l: any) => l.description?.toLowerCase().includes("labor")) || lineItems[0];
    const materialsItem = lineItems.find((l: any) => l.description?.toLowerCase().includes("material"));
    const feesItem = lineItems.find((l: any) => l.description?.toLowerCase().includes("fee"));
    const taxItem = lineItems.find((l: any) => l.description?.toLowerCase().includes("tax"));

    const laborVal = laborItem ? Number(laborItem.unit_price) : Number(existingProposal.amount || 0);
    const materialsVal = materialsItem ? Number(materialsItem.unit_price) : 0;
    const feesVal = feesItem ? Number(feesItem.unit_price) : 0;
    const discountVal = Number(existingProposal.discount || existingProposal.discount_amount || 0);
    const taxVal = taxItem ? Number(taxItem.unit_price) : 0;

    const cleanWorkDescription = (existingProposal.message || "")
      .replace(/(\r?\n)*Note: Includes applied discount of \$[\d\.]+\.?/gi, "")
      .trim();

    formik.setValues({
      workDescription: cleanWorkDescription,
      labor: laborVal || "",
      materials: materialsVal || "",
      fees: feesVal || "",
      discount: discountVal || "",
      tax: taxVal || "",
      completion: "1 business day",
      proposedDate: existingProposal.proposed_date || project?.preferred_date || "",
      proposedTimeSlot: existingProposal.proposed_time_slot?.slot_name || "Morning Slot",
      expires: (() => {
        if (!existingProposal.valid_until) return "7 days";
        const existingDate = new Date(existingProposal.valid_until);
        if (isNaN(existingDate.getTime())) return "7 days";
        const diffDays = Math.round((existingDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        if (diffDays <= 1 && diffDays > 0) return "24 hours";
        if (diffDays === 3) return "3 days";
        if (diffDays === 7) return "7 days";
        if (diffDays === 14) return "14 days";
        if (diffDays === 30) return "30 days";
        return String(existingProposal.valid_until).slice(0, 10);
      })(),
      terms: "Standard service terms apply.",
      partialPaymentPercentage:
        existingProposal.partial_payment_percentage != null
          ? Number(existingProposal.partial_payment_percentage)
          : 100,
    });

    setIsEditingQuote(true);
  };

  const handleOpenChat = async () => {
    if (!project) return;
    if (isSuspended) {
      toast.error("Your provider account has been suspended by administration. You cannot message customers.");
      return;
    }
    try {
      const res = await chatApi.createChat({ project_id: Number(project.id) });
      const chat = (res as any)?.data || res;
      navigate("/messages", { state: { selectedChatId: chat.id || chat.chat_id } });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not open chat room.");
    }
  };

  useEffect(() => {
    fetchProject();
  }, [projectId]);

  const laborNum = Number(formik.values.labor) || 0;
  const materialsNum = Number(formik.values.materials) || 0;
  const feesNum = Number(formik.values.fees) || 0;
  const discountNum = Number(formik.values.discount) || 0;
  const taxNum = Number(formik.values.tax) || 0;

  const grossQuoteAmount = calculateGrossQuoteAmount(formik.values);
  const netQuoteAmount = calculateQuoteTotal(formik.values);
  const subtotalBeforeTax = Math.max(0, laborNum + materialsNum + feesNum);

  useEffect(() => {
    let isMounted = true;

    const fetchPriceBreakdown = async () => {
      if (grossQuoteAmount <= 0) {
        if (isMounted) {
          setPriceBreakdown(null);
          setCalculatingPrice(false);
        }
        return;
      }
      setCalculatingPrice(true);
      try {
        const lineItems: Array<{ service_name: string; quantity: number; price: number }> = [
          { service_name: "Labor & Service", quantity: 1, price: laborNum },
        ];
        if (materialsNum > 0) {
          lineItems.push({ service_name: "Materials & Supplies", quantity: 1, price: materialsNum });
        }
        if (feesNum > 0) {
          lineItems.push({ service_name: "Additional Fees", quantity: 1, price: feesNum });
        }
        if (taxNum > 0) {
          lineItems.push({ service_name: "Taxes", quantity: 1, price: taxNum });
        }

        const depositPct =
          formik.values.partialPaymentPercentage != null && String(formik.values.partialPaymentPercentage).trim() !== ""
            ? Math.max(1, Math.min(100, Number(formik.values.partialPaymentPercentage)))
            : 100;

        const payload = {
          subtotal: grossQuoteAmount,
          total_amount: grossQuoteAmount,
          discount: discountNum,
          partial_payment_percentage: depositPct,
          items: lineItems,
        };

        const res: any = await bookingApi.calculatePrice(payload);
        const data = res?.data?.data || res?.data?.breakdown || res?.data;

        if (isMounted && data) {
          setPriceBreakdown({
            service_fee_rate: Number(data.service_fee_rate ?? data.commission_rate) || 0,
            service_fee: Number(data.service_fee ?? data.commission_amount) || 0,
            platform_fee: Number(data.platform_fee ?? data.platform_fee_amount) || 0,
            tax_rate: Number(data.tax_rate) || 0,
            tax_amount: Number(data.tax_amount) || 0,
            subtotal: Number(data.subtotal ?? data.proposal_total) || netQuoteAmount,
            total: Number(data.total ?? data.customer_total ?? data.customer_payment_amount) || netQuoteAmount,
            is_partial_payment: data.is_partial_payment ?? (depositPct < 100),
            initial_payment_amount: Number(data.initial_payment_amount) || (Number(data.total ?? netQuoteAmount) * depositPct) / 100,
            remaining_balance: Number(data.remaining_balance) || (Number(data.total ?? netQuoteAmount) - (Number(data.total ?? netQuoteAmount) * depositPct) / 100),
            partial_payment_percentage: depositPct,
          });
        } else if (isMounted) {
          // API returned no data — clear breakdown so UI shows error state
          setPriceBreakdown(null);
        }
      } catch (err) {
        console.error("Backend price calculation error:", err);
        // P-07: Do NOT set a fallback — show unavailable state instead
        if (isMounted) setPriceBreakdown(null);
      } finally {
        if (isMounted) {
          setCalculatingPrice(false);
        }
      }
    };

    const timer = setTimeout(() => {
      fetchPriceBreakdown();
    }, 300);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [laborNum, materialsNum, feesNum, discountNum, taxNum, grossQuoteAmount, netQuoteAmount, formik.values.partialPaymentPercentage]);

  const availableProposalSlots = useMemo(() => {
    if (!formik.values.proposedDate) {
      return PROPOSAL_TIME_SLOTS;
    }
    return PROPOSAL_TIME_SLOTS.filter(
      (slot) => !isSlotEarlierThanNow(formik.values.proposedDate, slot)
    );
  }, [formik.values.proposedDate]);

  useEffect(() => {
    if (!formik.values.proposedDate) return;

    const isCurrentSlotInvalidOrPast =
      !formik.values.proposedTimeSlot ||
      !availableProposalSlots.some((s) => s.value === formik.values.proposedTimeSlot);

    if (isCurrentSlotInvalidOrPast) {
      formik.setFieldValue("proposedTimeSlot", availableProposalSlots[0]?.value || "");
    }
  }, [formik.values.proposedDate, availableProposalSlots, formik.values.proposedTimeSlot, formik.setFieldValue]);

  const commissionRate = priceBreakdown?.service_fee_rate ?? 0;
  const flatPlatformFee = priceBreakdown?.platform_fee ?? 0;
  const split = calculateQuoteSplit(netQuoteAmount, commissionRate, flatPlatformFee);
  // calculationAvailable: true only when backend returned real data
  const calculationAvailable = priceBreakdown !== null && grossQuoteAmount > 0;

  const canCreateProposal = !isSuspended && proposalRules.canCreate({
    hasCapability: can("createProposal"),
    existingProposal,
    projectStatus: project?.status,
  });
  const isProposalBlocked = !existingProposal && (isSuspended || !canCreateProposal);
  const proposalLimit = limits.proposalLimit;
  const proposalsRemaining = limits.proposalsRemaining;

  if (loading) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center">
        <Loader2 size={36} className="animate-spin text-primary mb-3" />
        <p className="text-sm text-muted-foreground">Loading custom request...</p>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="py-12">
        <EmptyState
          icon={FileQuestion}
          title="Request not found"
          description="This custom request is no longer available or was not found."
          action={
            <Button asChild>
              <Link to="/provider/opportunities">Back to requests</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const customerName = project.customer?.full_name || "Customer";

  const location =
    [project.address_line, project.city, project.state, project.zip_code]
      .filter(Boolean)
      .join(", ") || "Location specified in request";

  const dateLabel = project.preferred_date
    ? formatDate(project.preferred_date)
    : "Flexible timing";

  const effectiveStatus =
    (project as any).booking?.appointment_status ||
    (project as any).booking?.status ||
    project.status;

  const timelineStep = mapProjectStatusToTimelineStep(effectiveStatus, 0);
  const timelineStepStates = getProjectTimelineStepStates(
    effectiveStatus,
    (project as any).payment_status || (project as any).booking?.payment_status
  );

  const attachments = Array.isArray(project.attachments) ? project.attachments : [];

  return (
    <div className="space-y-6 pb-12">
      {/* Top back navigation matching Image 3 */}
      <Link
        to="/provider/opportunities"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft size={15} /> All custom requests
      </Link>

      <PageHeader
        title={project.title}
        subtitle={`CSR-${project.id} · ${customerName} · submitted ${project.created_at ? formatDate(project.created_at) : "recently"
          }`}
        action={
          <div className="flex items-center gap-2">
            <StatusPill
              status={
                existingProposal
                  ? existingProposal.status === "submitted"
                    ? "Quote Sent"
                    : existingProposal.status === "rejected"
                      ? "Quote Rejected"
                      : existingProposal.status
                  : project.status === "rejected"
                    ? "Quote Rejected"
                    : project.status || "Quote Pending"
              }
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenChat}
              className="gap-2 border-primary/30 text-primary hover:bg-primary/10"
            >
              <MessageSquare size={16} /> Message Customer
            </Button>
          </div>
        }
      />

      {/* 2-Column Layout matching Image 3 & service-connect */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Left Column: Customer Requirement */}
        <section className="space-y-6">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-foreground">
                Customer requirement
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {project.category?.name && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                    <Tag size={12} /> {project.category.name}
                  </span>
                )}
                {project.service_type?.name && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary/20 px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                    {project.service_type.name}
                  </span>
                )}
                {project.request_type && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground capitalize">
                    {project.request_type.replace(/_/g, " ")}
                  </span>
                )}
              </div>
            </div>

            <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
              {project.description}
            </p>

            {project.customer_notes && (
              <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
                {project.customer_notes}
              </p>
            )}

            <Separator className="my-3" />

            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <CalendarDays size={15} className="shrink-0 text-primary" /> {dateLabel}
              </span>
              <span className="inline-flex items-center gap-2 text-muted-foreground capitalize">
                <Clock size={15} className="shrink-0 text-primary" />{" "}
                {project.urgency || "Flexible"}
              </span>
              {(project.budget_min || project.budget_max) && (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <BadgeDollarSign size={15} className="shrink-0 text-primary" />{" "}
                  <span>
                    Budget: {usd(Number(project.budget_min) || 0)} - {usd(Number(project.budget_max) || 0)}
                  </span>
                </span>
              )}
              <span className="inline-flex items-center gap-2 text-muted-foreground min-w-0">
                <MapPin size={15} className="shrink-0 text-primary" />{" "}
                <TruncatedText as="span" text={location} className="max-w-[320px]" />
              </span>
            </div>

            {project.customer && (
              <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1.5 text-xs text-muted-foreground">
                <div className="flex items-center gap-2 font-semibold text-foreground text-sm">
                  <User size={14} className="text-primary" />
                  {project.customer.full_name || "Customer"}
                </div>
                <div className="flex flex-wrap gap-4 pt-1">
                  {project.customer.email && (
                    <span className="inline-flex items-center gap-1.5">
                      <Mail size={12} className="text-muted-foreground" />
                      {project.customer.email}
                    </span>
                  )}
                  {project.customer.phone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone size={12} className="text-muted-foreground" />
                      {project.customer.phone}
                    </span>
                  )}
                </div>
              </div>
            )}

            {attachments.length > 0 && (
              <div className="pt-3 border-t border-border">
                <h4 className="text-xs font-semibold text-foreground mb-2">Attachments ({attachments.length})</h4>
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att: any, idx: number) => {
                    const name = att.original_name || att.filename || att.name || `attachment-${idx + 1}`;
                    const isImg = /\.(png|jpe?g|webp|gif)$/i.test(name) || (att.mime_type && att.mime_type.startsWith("image/"));
                    const fileUrl = att.file_key
                      ? (att.file_key.startsWith("http") ? att.file_key : `http://localhost:5000${att.file_key}`)
                      : null;

                    return (
                      <a
                        key={att.id || idx}
                        href={fileUrl || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-muted"
                      >
                        {isImg ? (
                          <ImageIcon size={13} className="text-primary" />
                        ) : (
                          <FileText size={13} className="text-primary" />
                        )}
                        <TruncatedText as="span" text={name} className="max-w-[180px]" />
                        {fileUrl && <ExternalLink size={11} className="text-muted-foreground ml-0.5" />}
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Timeline Card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
            <h2 className="font-display text-lg font-bold text-foreground">
              Request timeline
            </h2>
            <div className="mt-4">
              <Timeline
                steps={REQUEST_TIMELINE_STEPS as any}
                current={timelineStep}
                stepStates={timelineStepStates}
              />
            </div>
          </div>
        </section>

        {/* Right Column: Custom Quote Builder OR Submitted Quote Summary */}
        <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
          {existingProposal && !isEditingQuote ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    Your Submitted Quote
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Submitted on {existingProposal.createdAt ? formatDate(existingProposal.createdAt) : "recently"}
                  </p>
                </div>
                <StatusPill status={existingProposal.status === "submitted" ? "Quote Sent" : existingProposal.status === "rejected" ? "Quote Rejected" : existingProposal.status} />
              </div>

              {/* Rejection alert banner */}
              {existingProposal.status === "rejected" && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-center gap-2.5">
                  <AlertCircle size={16} className="shrink-0 text-rose-600" />
                  <span>This quotation has been rejected by the customer.</span>
                </div>
              )}

              {/* Quote summary banner */}
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-muted-foreground">Total Quote Amount</span>
                  <span className="font-display text-xl font-bold text-primary">
                    {usd(Number(existingProposal.amount) || 0)}
                  </span>
                </div>
                {Number(existingProposal.discount || existingProposal.discount_amount) > 0 && (
                  <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400">
                    <span>Includes Applied Discount</span>
                    <span className="font-medium">-{usd(Number(existingProposal.discount || existingProposal.discount_amount))}</span>
                  </div>
                )}
              </div>

              {/* Work Description */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Work Description</h4>
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                  {existingProposal.message
                    ? existingProposal.message.replace(/(\r?\n)*Note: Includes applied discount of \$[\d\.]+\.?/gi, "").trim() || "No description provided."
                    : "No description provided."}
                </div>
              </div>

              {/* Proposed Schedule & Expiry */}
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground flex items-center gap-1 font-medium">
                    <CalendarDays size={13} className="text-primary" /> Proposed Start
                  </span>
                  <p className="font-semibold text-foreground">
                    {existingProposal.proposed_date ? formatDate(existingProposal.proposed_date) : "Flexible timing"}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground flex items-center gap-1 font-medium">
                    <Clock size={13} className="text-primary" /> Valid Until
                  </span>
                  <p className="font-semibold text-foreground">
                    {existingProposal.valid_until ? formatDate(existingProposal.valid_until) : "7 days"}
                  </p>
                </div>
              </div>

              {/* Line Items Breakdown if present */}
              {Array.isArray(existingProposal.line_items) && existingProposal.line_items.length > 0 && (
                <div className="space-y-2 border-t border-border pt-4">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Itemized Breakdown</h4>
                  <div className="space-y-1.5 text-xs">
                    {existingProposal.line_items.map((item: any, idx: number) => (
                      <div key={item.id || idx} className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                        <span>{item.description || `Item #${idx + 1}`}</span>
                        <span className="font-medium text-foreground">{usd(Number(item.line_total || item.unit_price) || 0)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions */}
              {existingProposal.status !== "rejected" && (
                <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                  <Button
                    variant="outline"
                    onClick={handleStartEditing}
                    className="flex-1 gap-2 border-primary/30 text-primary hover:bg-primary/10"
                  >
                    <FileText size={15} /> Edit Quote
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setConfirmWithdrawOpen(true)}
                    disabled={withdrawing}
                    className="gap-2 border-destructive/30 text-destructive hover:bg-destructive/10"
                  >
                    {withdrawing && <Loader2 size={14} className="animate-spin" />}
                    Withdraw Quote
                  </Button>
                </div>
              )}
            </div>
          ) : isProposalBlocked && (isSuspended || project?.request_type !== "direct_quote") ? (
            <div className="space-y-6 py-8 px-4 text-center">
              {isSuspended ? (
                <>
                  <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-destructive/10 text-destructive border border-destructive/20 shadow-sm">
                    <Lock size={30} />
                  </div>

                  <div className="space-y-2 max-w-md mx-auto">
                    <h3 className="font-display text-xl font-bold text-foreground">
                      Account Suspended by Admin
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Your provider account has been suspended by administration. Access to submit quotes, send proposals, and message customers is currently restricted. Please contact customer support for assistance.
                    </p>
                  </div>

                  <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 max-w-sm mx-auto text-xs space-y-2 text-left">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Account Status:</span>
                      <span className="font-bold text-destructive uppercase">Suspended</span>
                    </div>
                    <div className="flex justify-between border-t border-destructive/10 pt-2">
                      <span className="text-muted-foreground">Proposal Creation:</span>
                      <span className="font-semibold text-destructive">Restricted</span>
                    </div>
                    <div className="border-t border-destructive/10 pt-2 space-y-1">
                      <span className="text-muted-foreground font-semibold">Suspension Reason:</span>
                      <p className="text-foreground text-[11px] leading-relaxed">
                        {suspendReason || "Account suspended by administration due to policy compliance review."}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-amber-500/10 text-amber-500 border border-amber-500/20 shadow-sm">
                    <Lock size={30} />
                  </div>

                  <div className="space-y-2 max-w-md mx-auto">
                    <h3 className="font-display text-xl font-bold text-foreground">
                      {isUnsubscribed ? "Subscription Required to Send Quotes" : "Monthly Proposal Limit Reached"}
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {isUnsubscribed
                        ? "An active subscription plan is required to send proposals to customers. Choose a plan to unlock quote submissions and grow your business."
                        : `You have used all ${proposalLimit} proposals included in your ${plan?.name || "Starter"} plan this month. Upgrade your plan to submit unlimited quotes.`}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/30 p-4 max-w-sm mx-auto text-xs space-y-2 text-left">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Current Plan:</span>
                      <span className="font-semibold text-foreground">{plan?.name || "No Active Plan"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Proposals Used:</span>
                      <span className="font-medium text-foreground">{limits.proposalsUsed || 0} / {proposalLimit ?? 0}</span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-border/50">
                      <span className="text-muted-foreground">Proposals Remaining:</span>
                      <span className="font-bold text-amber-500">{proposalsRemaining ?? 0}</span>
                    </div>
                  </div>

                  <div className="pt-2 max-w-sm mx-auto">
                    <Button asChild className="w-full gap-2 font-semibold shadow-md">
                      <Link to="/provider/subscription">
                        <Sparkles size={16} />
                        {isUnsubscribed ? "Explore Subscription Plans" : "Upgrade Subscription Plan"}
                      </Link>
                    </Button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-foreground">
                  {isEditingQuote ? "Edit custom quote" : "Custom quote builder"}
                </h2>
                {isEditingQuote && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsEditingQuote(false)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Cancel Editing
                  </Button>
                )}
              </div>

              <form onSubmit={formik.handleSubmit} className="mt-4 grid gap-4">
                <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                  <Label htmlFor="workDescription" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                    Work description <span className={CUSTOM_QUOTE_FORM_STYLES.requiredStar}>*</span>
                  </Label>
                  <Textarea
                    id="workDescription"
                    name="workDescription"
                    rows={4}
                    placeholder="Describe exactly what you'll do…"
                    value={formik.values.workDescription}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    className={cn(
                      formik.touched.workDescription &&
                      formik.errors.workDescription &&
                      CUSTOM_QUOTE_FORM_STYLES.inputError
                    )}
                  />
                  {formik.touched.workDescription && formik.errors.workDescription && (
                    <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>
                      {formik.errors.workDescription}
                    </p>
                  )}
                </div>

                <div className={CUSTOM_QUOTE_FORM_STYLES.fieldGroupGrid}>
                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="labor" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Labor cost ($) <span className={CUSTOM_QUOTE_FORM_STYLES.requiredStar}>*</span>
                    </Label>
                    <Input
                      id="labor"
                      name="labor"
                      type="number"
                      min={0}
                      step="any"
                      value={formik.values.labor}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      className={cn(
                        formik.touched.labor &&
                        formik.errors.labor &&
                        CUSTOM_QUOTE_FORM_STYLES.inputError
                      )}
                    />
                    {formik.touched.labor && formik.errors.labor && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>{formik.errors.labor}</p>
                    )}
                  </div>

                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="materials" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Materials cost ($)
                    </Label>
                    <Input
                      id="materials"
                      name="materials"
                      type="number"
                      min={0}
                      step="any"
                      value={formik.values.materials}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      className={cn(
                        formik.touched.materials &&
                        formik.errors.materials &&
                        CUSTOM_QUOTE_FORM_STYLES.inputError
                      )}
                    />
                    {formik.touched.materials && formik.errors.materials && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>
                        {formik.errors.materials}
                      </p>
                    )}
                  </div>

                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="fees" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Additional fees ($)
                    </Label>
                    <Input
                      id="fees"
                      name="fees"
                      type="number"
                      min={0}
                      step="any"
                      value={formik.values.fees}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      className={cn(
                        formik.touched.fees &&
                        formik.errors.fees &&
                        CUSTOM_QUOTE_FORM_STYLES.inputError
                      )}
                    />
                    {formik.touched.fees && formik.errors.fees && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>{formik.errors.fees}</p>
                    )}
                  </div>

                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="discount" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Discount ($)
                    </Label>
                    <Input
                      id="discount"
                      name="discount"
                      type="number"
                      min={0}
                      step="any"
                      value={formik.values.discount}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      className={cn(
                        formik.touched.discount &&
                        formik.errors.discount &&
                        CUSTOM_QUOTE_FORM_STYLES.inputError
                      )}
                    />
                    {formik.touched.discount && formik.errors.discount && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>
                        {formik.errors.discount}
                      </p>
                    )}
                  </div>

                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="tax" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Taxes ($)
                    </Label>
                    <Input
                      id="tax"
                      name="tax"
                      type="number"
                      min={0}
                      step="any"
                      value={formik.values.tax}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      className={cn(
                        formik.touched.tax &&
                        formik.errors.tax &&
                        CUSTOM_QUOTE_FORM_STYLES.inputError
                      )}
                    />
                    {formik.touched.tax && formik.errors.tax && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>{formik.errors.tax}</p>
                    )}
                  </div>

                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="completion" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Estimated completion <span className={CUSTOM_QUOTE_FORM_STYLES.requiredStar}>*</span>
                    </Label>
                    <Input
                      id="completion"
                      name="completion"
                      value={formik.values.completion}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      className={cn(
                        formik.touched.completion &&
                        formik.errors.completion &&
                        CUSTOM_QUOTE_FORM_STYLES.inputError
                      )}
                    />
                    {formik.touched.completion && formik.errors.completion && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>
                        {formik.errors.completion}
                      </p>
                    )}
                  </div>
                </div>

                {/* Advance Payment / Deposit % */}
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <Label htmlFor="partialPaymentPercentage" className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
                        <Sparkles size={14} className="text-primary" />
                        Advance Payment / Deposit (%)
                      </Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Set deposit % customer must pay upfront (100% = Full Payment).
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative w-28">
                        <Input
                          id="partialPaymentPercentage"
                          name="partialPaymentPercentage"
                          type="text"
                          inputMode="numeric"
                          placeholder="100"
                          value={formik.values.partialPaymentPercentage != null ? String(formik.values.partialPaymentPercentage) : "100"}
                          onChange={(e) => {
                            const cleanVal = e.target.value.replace(/\D/g, "");
                            if (cleanVal === "") {
                              formik.setFieldValue("partialPaymentPercentage", "");
                              return;
                            }
                            let num = parseInt(cleanVal, 10);
                            if (num > 100) num = 100;
                            formik.setFieldValue("partialPaymentPercentage", num);
                          }}
                          onBlur={() => {
                            const cleanVal = String(formik.values.partialPaymentPercentage || "").replace(/\D/g, "");
                            let num = parseInt(cleanVal, 10);
                            if (isNaN(num) || num < 1) num = 100;
                            if (num > 100) num = 100;
                            formik.setFieldValue("partialPaymentPercentage", num);
                          }}
                          className={cn(
                            "pr-7 h-9 text-xs font-semibold text-right",
                            formik.touched.partialPaymentPercentage && formik.errors.partialPaymentPercentage
                              ? CUSTOM_QUOTE_FORM_STYLES.inputError
                              : ""
                          )}
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground pointer-events-none">
                          %
                        </span>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-secondary text-secondary-foreground whitespace-nowrap">
                        {Number(formik.values.partialPaymentPercentage || 100) >= 100 ? "Full Pay (100%)" : `${formik.values.partialPaymentPercentage}% Deposit`}
                      </span>
                    </div>
                  </div>

                  {Number(formik.values.partialPaymentPercentage || 100) < 100 && netQuoteAmount > 0 && (
                    <div className="text-xs font-medium text-primary bg-primary/10 rounded-lg p-2.5 border border-primary/20 flex flex-wrap items-center justify-between gap-1">
                      <span>Upfront Deposit ({formik.values.partialPaymentPercentage}%): <strong>${((netQuoteAmount * Number(formik.values.partialPaymentPercentage)) / 100).toFixed(2)}</strong></span>
                      <span className="text-muted-foreground">•</span>
                      <span>Balance on Completion: <strong>${(netQuoteAmount - (netQuoteAmount * Number(formik.values.partialPaymentPercentage)) / 100).toFixed(2)}</strong></span>
                    </div>
                  )}

                  {formik.touched.partialPaymentPercentage && formik.errors.partialPaymentPercentage && (
                    <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>
                      {formik.errors.partialPaymentPercentage}
                    </p>
                  )}
                </div>

                <div className={CUSTOM_QUOTE_FORM_STYLES.fieldGroupGrid}>
                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="proposedDate" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Proposed Start Date
                    </Label>
                    <Input
                      id="proposedDate"
                      name="proposedDate"
                      type="date"
                      min={getTodayDateString()}
                      value={formik.values.proposedDate || ""}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                    />
                  </div>

                  <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                    <Label htmlFor="proposedTimeSlot" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                      Proposed Time Slot
                    </Label>
                    <select
                      id="proposedTimeSlot"
                      name="proposedTimeSlot"
                      value={formik.values.proposedTimeSlot || ""}
                      onChange={formik.handleChange}
                      onBlur={formik.handleBlur}
                      disabled={availableProposalSlots.length === 0}
                      className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {availableProposalSlots.length === 0 ? (
                        <option value="" disabled>
                          No slots available today
                        </option>
                      ) : (
                        availableProposalSlots.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))
                      )}
                    </select>
                    {formik.values.proposedDate && availableProposalSlots.length === 0 && (
                      <p className="text-xs text-amber-600 mt-1">
                        All time slots for today have passed. Please select a future start date.
                      </p>
                    )}
                    {formik.touched.proposedTimeSlot && formik.errors.proposedTimeSlot && (
                      <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>
                        {formik.errors.proposedTimeSlot}
                      </p>
                    )}
                  </div>
                </div>

                <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                  <Label htmlFor="expires-select" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                    Quote expiry <span className={CUSTOM_QUOTE_FORM_STYLES.requiredStar}>*</span>
                  </Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      id="expires-select"
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      value={
                        ["24 hours", "3 days", "7 days", "14 days", "30 days"].includes(formik.values.expires)
                          ? formik.values.expires
                          : "custom"
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "custom") {
                          const customDate = new Date();
                          customDate.setDate(customDate.getDate() + 7);
                          formik.setFieldValue("expires", customDate.toISOString().slice(0, 10));
                        } else {
                          formik.setFieldValue("expires", val);
                        }
                      }}
                    >
                      <option value="24 hours">24 hours (1 day)</option>
                      <option value="3 days">3 days</option>
                      <option value="7 days">7 days (1 week)</option>
                      <option value="14 days">14 days (2 weeks)</option>
                      <option value="30 days">30 days (1 month)</option>
                      <option value="custom">Custom expiration date...</option>
                    </select>

                    {!["24 hours", "3 days", "7 days", "14 days", "30 days"].includes(formik.values.expires) && (
                      <Input
                        type="date"
                        id="expires-date"
                        name="expires"
                        min={getTodayDateString()}
                        value={formik.values.expires}
                        onChange={formik.handleChange}
                        onBlur={formik.handleBlur}
                        className={cn(
                          formik.touched.expires &&
                          formik.errors.expires &&
                          CUSTOM_QUOTE_FORM_STYLES.inputError
                        )}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                    <Clock size={12} className="text-primary shrink-0" />
                    <span>
                      Valid until: <strong className="text-foreground">{formatDate(calculateExpiryDate(formik.values.expires), "EEEE, MMMM d, yyyy")}</strong>
                    </span>
                  </div>
                  {formik.touched.expires && formik.errors.expires && (
                    <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>{formik.errors.expires}</p>
                  )}
                </div>

                <div className={CUSTOM_QUOTE_FORM_STYLES.fieldWrapper}>
                  <Label htmlFor="terms" className={CUSTOM_QUOTE_FORM_STYLES.label}>
                    Terms & conditions
                  </Label>
                  <Textarea
                    id="terms"
                    name="terms"
                    rows={3}
                    value={formik.values.terms}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    className={cn(
                      formik.touched.terms &&
                      formik.errors.terms &&
                      CUSTOM_QUOTE_FORM_STYLES.inputError
                    )}
                  />
                  {formik.touched.terms && formik.errors.terms && (
                    <p className={CUSTOM_QUOTE_FORM_STYLES.errorText}>{formik.errors.terms}</p>
                  )}
                </div>

                <Separator className="my-3" />

                {/* Comprehensive Price Calculation Breakdown Card */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
                      <Calculator size={16} className="text-primary" />
                      Price & Earnings Breakdown
                    </div>
                    {calculatingPrice && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground animate-pulse">
                        <Loader2 size={13} className="animate-spin text-primary" /> Recalculating…
                      </span>
                    )}
                  </div>

                  {/* Line items & Customer Price */}
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Gross Quote Subtotal</span>
                      <span className="font-medium text-foreground">{usd(grossQuoteAmount)}</span>
                    </div>

                    {discountNum > 0 && (
                      <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                        <span>Discount Applied</span>
                        <span className="font-medium">-{usd(discountNum)}</span>
                      </div>
                    )}

                    {discountNum > 0 && (
                      <div className="flex justify-between text-muted-foreground font-medium">
                        <span>Net Service Quote</span>
                        <span className="text-foreground">{usd(netQuoteAmount)}</span>
                      </div>
                    )}

                    {calculationAvailable ? (
                      <>
                        <div className="flex justify-between text-muted-foreground">
                          <span>Platform Service Fee ({priceBreakdown!.service_fee_rate}%)</span>
                          <span className="font-medium text-foreground">+{usd(priceBreakdown!.service_fee)}</span>
                        </div>

                        {priceBreakdown!.platform_fee > 0 && (
                          <div className="flex justify-between text-muted-foreground">
                            <span>Platform Flat Fee</span>
                            <span className="font-medium text-foreground">+{usd(priceBreakdown!.platform_fee)}</span>
                          </div>
                        )}

                        <div className="flex justify-between font-semibold text-foreground text-sm pt-2 border-t border-border/60">
                          <span>Total Customer Payment</span>
                          <span className="font-display text-base text-primary">
                            {usd(priceBreakdown!.total)}
                          </span>
                        </div>

                        {Number(formik.values.partialPaymentPercentage || 100) < 100 && (
                          <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                            <div className="font-semibold flex items-center justify-between">
                              <span>⚡ Customer Upfront Deposit ({formik.values.partialPaymentPercentage}%):</span>
                              <span className="font-bold">{usd(priceBreakdown!.initial_payment_amount ?? (priceBreakdown!.total * Number(formik.values.partialPaymentPercentage)) / 100)}</span>
                            </div>
                            <div className="flex items-center justify-between text-muted-foreground">
                              <span>Due on Completion:</span>
                              <span className="font-medium text-foreground">{usd(priceBreakdown!.remaining_balance ?? (priceBreakdown!.total - (priceBreakdown!.total * Number(formik.values.partialPaymentPercentage)) / 100))}</span>
                            </div>
                          </div>
                        )}
                      </>
                    ) : grossQuoteAmount > 0 ? (
                      <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-3 py-2 text-xs text-destructive">
                        Unable to calculate current pricing. Please try again.
                      </div>
                    ) : null}
                  </div>

                  <Separator className="my-2" />

                  {/* Provider Net Earnings — shows actual payable from backend or split calc */}
                  <div className="rounded-lg bg-primary/5 p-3 space-y-2 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Quote Amount (Submitted)</span>
                      <span className="font-semibold text-foreground">{usd(netQuoteAmount)}</span>
                    </div>

                    {calculationAvailable && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Less: Platform Fees</span>
                        <span className="font-medium text-destructive">
                          -{usd(priceBreakdown!.service_fee + priceBreakdown!.platform_fee)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-center pt-2 border-t border-primary/20 font-bold text-sm text-foreground">
                      <span>Your Estimated Earnings</span>
                      <span className="font-display text-lg text-emerald-600 dark:text-emerald-400">
                        {calculationAvailable
                          ? usd(Math.max(0, priceBreakdown!.total - priceBreakdown!.service_fee - priceBreakdown!.platform_fee - (priceBreakdown!.tax_amount || 0)))
                          : grossQuoteAmount > 0 ? "—" : usd(0)}
                      </span>
                    </div>

                    {!calculationAvailable && grossQuoteAmount > 0 && (
                      <p className="text-xs text-muted-foreground italic">Actual earnings visible after pricing loads.</p>
                    )}
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={formik.isSubmitting || grossQuoteAmount <= 0}
                  className={CUSTOM_QUOTE_FORM_STYLES.submitButton}
                >
                  {formik.isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      {isEditingQuote ? "Updating quote…" : "Submitting quote…"}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      {isEditingQuote ? "Update quote" : "Send quote to customer"}
                    </>
                  )}
                </Button>
              </form>
            </div>
          )}
        </section>
      </div>
      {/* Reusable Confirm Dialog for Quote Withdrawal */}
      <ConfirmDialog
        open={confirmWithdrawOpen}
        onOpenChange={setConfirmWithdrawOpen}
        title="Withdraw Quote"
        description="Are you sure you want to withdraw this quote? The customer will no longer be able to accept it."
        confirmText="Withdraw Quote"
        cancelText="Cancel"
        variant="destructive"
        loading={withdrawing}
        onConfirm={handleWithdrawQuote}
      />
    </div>
  );
};

export default ProviderCustomRequestDetail;
