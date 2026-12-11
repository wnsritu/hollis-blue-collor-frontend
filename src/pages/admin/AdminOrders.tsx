import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Briefcase,
  CalendarDays,
  Clock,
  FileText,
  Search,
  Tag,
  Star,
  Quote,
  RotateCcw,
  Loader2,
  MapPin,
  User,
  Building2,
  CreditCard,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader, StatusPill, Stars } from "@/components/shared/primitives";
import { usd } from "@/components/shared/cards";
import PaginationController from "@/components/ui/PaginationController";
import { getOrderDetails, getOrderList } from "@/services/order.service";
import { appointmentApi } from "@/services/booking/booking.service";
import { formatDate } from "@/utils/date";
import { cn } from "@/lib/utils";
import { useDebounce } from "@/hooks/useDebounce";
import toast from "react-hot-toast";


const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending Acceptance" },
  { value: "accepted", label: "Confirmed" },
  { value: "in_process", label: "In Progress" },
  { value: "finished", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "rejected", label: "Rejected" },
];

export const AdminOrders: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalBookingsCount, setTotalBookingsCount] = useState(0);

  const timeline = [
    "pending",
    "accepted",
    "in_process",
    "finished",
    "delivered",
  ];
  const currentIdx = timeline.indexOf(selected?.status);

  const [orders, setOrders] = useState<any[]>([]);
  const [searchFilter, setSearchFilter] = useState("");
  const debouncedSearch = useDebounce(searchFilter, 350);
  const [statusFilter, setStatusFilter] = useState("all");

  // Partial Refund Custom Modal state
  const [partialRefundModalOpen, setPartialRefundModalOpen] = useState(false);
  const [refundBooking, setRefundBooking] = useState<any>(null);
  const [customRefundAmount, setCustomRefundAmount] = useState<string>("");
  const [refundNotes, setRefundNotes] = useState<string>("");
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);

  const handleOpenPartialRefundModal = (booking: any) => {
    setRefundBooking(booking);
    const paid = Number(booking.total_paid_amount || booking.amount || booking.total_amount || 0);
    setCustomRefundAmount(String(paid > 0 ? (paid / 2).toFixed(2) : "0"));
    setRefundNotes("");
    setPartialRefundModalOpen(true);
  };

  const handleSubmitPartialRefund = async () => {
    if (!refundBooking) return;
    const maxPaid = Number(refundBooking.total_paid_amount || refundBooking.amount || refundBooking.total_amount || 0);
    const numAmount = Number(customRefundAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error("Please enter a valid positive refund amount.");
      return;
    }
    if (numAmount > maxPaid) {
      toast.error(`Refund amount cannot exceed total paid amount (${usd(maxPaid)}).`);
      return;
    }

    try {
      setIsSubmittingRefund(true);
      await toast.promise(
        appointmentApi.resolveCancellation(refundBooking.id, {
          action: "approve_partial",
          custom_refund_amount: numAmount,
          notes: refundNotes.trim() || undefined,
        }),
        {
          loading: `Processing ${usd(numAmount)} partial refund...`,
          success: `Partial refund of ${usd(numAmount)} issued successfully!`,
          error: "Failed to resolve partial refund.",
        }
      );
      setPartialRefundModalOpen(false);
      setSelected(null);
      fetchOrderList();
    } catch (err: any) {
      console.error("Partial refund error:", err);
    } finally {
      setIsSubmittingRefund(false);
    }
  };

  // Fetch orders with server-side filters
  const fetchOrderList = async (
    page = currentPage,
    status = statusFilter,
    search = debouncedSearch
  ) => {
    try {
      setLoading(true);

      const reqData: any = {
        page: page,
        limit: 10,
        sortBy: "id",
        sortOrder: "desc",
      };

      if (status && status !== "all") {
        reqData.status = status;
      }
      if (search && search.trim()) {
        reqData.search = search.trim();
      }

      const response = await getOrderList(reqData);

      if (response?.data?.success) {
        const ordersData = response.data.bookings || [];
        const sortedOrders = [...ordersData].sort((a: any, b: any) => {
          const idA = Number(a.id || 0);
          const idB = Number(b.id || 0);
          if (idB !== idA) return idB - idA;
          const dateA = new Date(a.createdAt || a.created_at || 0).getTime();
          const dateB = new Date(b.createdAt || b.created_at || 0).getTime();
          return dateB - dateA;
        });
        setOrders(sortedOrders);
        const total = response.data.total ?? response.data.count ?? ordersData.length;
        const totalP = response.data.pagination?.totalPages || response.data.total_pages || Math.ceil(total / 10) || 1;
        setTotalPages(totalP);
        setCurrentPage(response.data.pagination?.page || response.data.current_page || page);
        setTotalBookingsCount(total);
      } else {
        setOrders([]);
        setTotalPages(1);
        setTotalBookingsCount(0);
      }
    } catch (error) {
      console.error("Error fetching orders:", error);
      setOrders([]);
      setTotalPages(1);
      setTotalBookingsCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!id) {
      setCurrentPage(1);
      fetchOrderList(1, statusFilter, debouncedSearch);
    }
  }, [id, statusFilter, debouncedSearch]);

  useEffect(() => {
    if (id) {
      handleOpen(id);
    }
  }, [id]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    fetchOrderList(page, statusFilter, debouncedSearch);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleResetFilters = () => {
    setSearchFilter("");
    setStatusFilter("all");
    setCurrentPage(1);
  };

  const isFiltered = Boolean(searchFilter.trim()) || statusFilter !== "all";

  const handleOpen = async (bookingId: any) => {
    try {
      setLoading(true);
      const orderRes = await getOrderDetails(bookingId);
      const orderData =
        orderRes?.data?.data?.booking ||
        orderRes?.data?.booking ||
        orderRes?.data?.data ||
        orderRes?.data;

      if (!orderData) throw new Error("No order data");
      setSelected(orderData);
    } catch (orderError) {
      console.error("Order fetch failed:", orderError);
      toast.error("Failed to fetch order details");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Page Header matching reference UI */}
      <PageHeader
        title="Service Bookings"
        subtitle={`${totalBookingsCount || orders.length} service bookings across the platform`}
      />

      {/* Filter Row matching reference UI */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1 min-w-[260px]">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search service name, customer or provider…"
            className="pl-9 h-10 text-xs sm:text-sm"
          />
        </div>

        <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val)}>
          <SelectTrigger className="w-56 h-10">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isFiltered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="h-10 px-3 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <RotateCcw size={14} /> Reset Filters
          </Button>
        )}
      </div>

      {/* Table Container Card matching reference UI */}
      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-card">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-2 text-muted-foreground text-sm">
            <Loader2 size={32} className="animate-spin text-primary" />
            <span>Loading service bookings...</span>
          </div>
        ) : orders.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Briefcase}
              title="No service bookings found"
              description={
                isFiltered
                  ? "No bookings match your current search or status filter."
                  : "There are currently no service bookings on the platform."
              }
              action={
                isFiltered ? (
                  <Button variant="outline" size="sm" onClick={handleResetFilters}>
                    Reset Filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service &amp; Booking ID</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Date &amp; Time</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order: any) => {
                const isFixed =
                  !order.project_id &&
                  order.order_type !== "custom_request" &&
                  order.booking_type !== "request_quote";

                const serviceName =
                  order.service_type?.name ||
                  order.service?.service_type?.name ||
                  order.service_category ||
                  order.service?.category_name ||
                  order.project?.title ||
                  "Service Details";

                const bookingDisplayId =
                  order.booking_number ||
                  (order.id ? `BKG-${String(order.id).padStart(5, "0")}` : "BKG-0");

                const customerName =
                  order.customer?.full_name ||
                  [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(" ") ||
                  order.customer_name ||
                  "Customer";

                const providerName =
                  order.provider?.business_name ||
                  order.provider?.user?.full_name ||
                  order.provider_name ||
                  "—";

                const formattedDateStr = order.booking_date
                  ? formatDate(order.booking_date)
                  : "Flexible";

                const timeSlot = order.time_slot || order.schedule?.time_slot;
                const formattedTimeStr =
                  timeSlot?.name ||
                  timeSlot?.slot_name ||
                  (timeSlot?.start_time ? `${timeSlot.start_time}` : order.time || "Scheduled");

                return (
                  <TableRow
                    key={order.id}
                    onClick={() => handleOpen(order.id)}
                    className="cursor-pointer hover:bg-muted/40 transition-colors"
                  >
                    <TableCell>
                      <p className="font-bold text-foreground max-w-xs truncate">{serviceName}</p>
                      <p className="text-xs text-muted-foreground font-mono">#{bookingDisplayId}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${
                          isFixed
                            ? "bg-primary-soft text-primary"
                            : "bg-accent-soft text-accent-soft-foreground font-bold"
                        }`}
                      >
                        {isFixed ? <Tag size={12} /> : <FileText size={12} />}
                        {isFixed ? "Fixed Service" : "Request a Quote"}
                      </span>
                    </TableCell>
                    <TableCell className="font-medium text-xs whitespace-nowrap">
                      {customerName}
                    </TableCell>
                    <TableCell className="font-medium text-xs whitespace-nowrap">
                      {providerName}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <CalendarDays size={13} /> {formattedDateStr}
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 text-[11px]">
                        <Clock size={12} /> {formattedTimeStr}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-bold text-sm whitespace-nowrap">
                      {usd(order.total_amount || 0)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusPill status={order.status || "pending"} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Booking Details Modal */}
      <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="pb-2 border-b border-border">
            <div className="flex items-center justify-between gap-3">
              <DialogTitle className="text-lg font-bold font-display flex items-center gap-2">
                Booking #{selected?.booking_number || selected?.id}
              </DialogTitle>
              {selected?.status && <StatusPill status={selected.status} />}
            </div>
          </DialogHeader>

          {selected && (
            <div className="space-y-4 pt-2">
              {/* Service & Schedule Overview */}
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-foreground text-sm">
                  <span>
                    {selected.service?.service_type?.name ||
                      selected.service_category ||
                      selected.service?.category_name ||
                      "Service Details"}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {selected.service?.category_name || "Home Services"}
                  </span>
                </div>

                {/* Line Items List */}
                {Array.isArray(selected.services) && selected.services.length > 0 && (
                  <div className="pt-2 border-t border-border/60 space-y-1.5">
                    {selected.services.map((svc: any, idx: number) => (
                      <div key={idx} className="flex justify-between items-center text-xs">
                        <span className="text-foreground font-medium">
                          {svc.name || svc.service_name || "Service Item"}{" "}
                          <span className="text-muted-foreground font-normal">(x{svc.quantity || 1})</span>
                        </span>
                        <span className="font-semibold text-foreground">
                          {usd(Number(svc.total) || (Number(svc.unit_price || svc.price || 0) * Number(svc.quantity || 1)))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2 pt-2 border-t border-border/60 text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <CalendarDays size={14} className="text-primary" />
                    <span>
                      {selected.schedule?.date
                        ? formatDate(selected.schedule.date)
                        : selected.booking_date
                        ? formatDate(selected.booking_date)
                        : "Date Pending"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock size={14} className="text-primary" />
                    <span>
                      {selected.schedule?.time_slot?.name ||
                        selected.time_slot?.name ||
                        "Scheduled Slot"}
                      {selected.schedule?.time_slot?.start_time
                        ? ` (${selected.schedule.time_slot.start_time} - ${selected.schedule.time_slot.end_time || ""})`
                        : ""}
                    </span>
                  </div>
                </div>

                {selected.service_address?.address && (
                  <div className="flex items-start gap-1.5 pt-1 border-t border-border/60 text-muted-foreground">
                    <MapPin size={14} className="text-primary shrink-0 mt-0.5" />
                    <span>{selected.service_address.address}</span>
                  </div>
                )}
              </div>

              {/* Customer & Provider Information */}
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                {/* Customer Box */}
                <div className="rounded-xl border border-border p-3.5 bg-card space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-foreground mb-1">
                    <User size={14} className="text-primary" /> Customer
                  </div>
                  <p className="font-semibold text-foreground">
                    {selected.customer?.full_name ||
                      [selected.customer?.first_name, selected.customer?.last_name]
                        .filter(Boolean)
                        .join(" ") ||
                      "Customer"}
                  </p>
                  {selected.customer?.email && (
                    <p className="text-muted-foreground truncate">{selected.customer.email}</p>
                  )}
                  {selected.customer?.phone && (
                    <p className="text-muted-foreground">{selected.customer.phone}</p>
                  )}
                </div>

                {/* Provider Box */}
                <div className="rounded-xl border border-border p-3.5 bg-card space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-foreground mb-1">
                    <Building2 size={14} className="text-primary" /> Provider
                  </div>
                  <p className="font-semibold text-foreground">
                    {selected.provider?.business_name || "Professional"}
                  </p>
                  {selected.provider?.service_location_address && (
                    <p className="text-muted-foreground text-[11px] line-clamp-2">
                      {selected.provider.service_location_address}
                    </p>
                  )}
                  {selected.provider?.rating !== undefined && selected.provider?.rating !== null && (
                    <div className="flex items-center gap-1 pt-0.5">
                      <Stars rating={Number(selected.provider.rating)} size={12} />
                      <span className="font-bold text-[11px] text-foreground">
                        {Number(selected.provider.rating).toFixed(1)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Pricing Breakdown Card */}
              <div className="rounded-xl border border-border bg-card p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-border font-bold text-foreground">
                  <span className="flex items-center gap-1.5">
                    <CreditCard size={15} className="text-primary" /> Pricing &amp; Payment Summary
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      selected.payment_status === "partially_refunded" || selected.payment?.payment_status === "partially_refunded"
                        ? "bg-purple-500/10 text-purple-700 border-purple-300 font-bold"
                        : selected.payment_status === "refunded" || selected.payment?.payment_status === "refunded"
                        ? "bg-rose-500/10 text-rose-700 border-rose-300 font-bold"
                        : selected.payment_status === "partially_paid" || selected.payment?.payment_status === "partially_paid"
                        ? "bg-purple-500/10 text-purple-700 border-purple-300 font-bold"
                        : selected.payment_status === "paid" || selected.payment_status === "success" || selected.payment_status === "succeeded" || selected.payment?.payment_status === "success" || selected.payment?.payment_status === "paid"
                        ? "bg-success-soft text-success border-success/20 font-bold"
                        : "bg-amber-500/10 text-amber-600 border-amber-500/20 font-bold"
                    }
                  >
                    {selected.payment_status === "partially_refunded" || selected.payment?.payment_status === "partially_refunded"
                      ? "Partially Refunded"
                      : selected.payment_status === "refunded" || selected.payment?.payment_status === "refunded"
                      ? "Refunded"
                      : selected.payment_status === "partially_paid" || selected.payment?.payment_status === "partially_paid"
                      ? "Partially Paid"
                      : selected.payment_status === "paid" || selected.payment_status === "success" || selected.payment_status === "succeeded" || selected.payment?.payment_status === "success" || selected.payment?.payment_status === "paid"
                      ? "Paid"
                      : "Pending Payment"}
                  </Badge>
                </div>

                <div className="space-y-1.5 pt-1 text-muted-foreground">
                  {/* Line Items Subtotal if discount exists */}
                  {Number(selected.pricing?.discount_amount) > 0 && (
                    <div className="flex justify-between">
                      <span>Gross Line Items Subtotal</span>
                      <span className="font-semibold text-foreground">
                        {usd(selected.pricing?.line_items_subtotal || selected.pricing?.subtotal || 0)}
                      </span>
                    </div>
                  )}

                  {/* Discount Applied */}
                  {Number(selected.pricing?.discount_amount) > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                      <span>Discount Applied</span>
                      <span>-{usd(selected.pricing.discount_amount)}</span>
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span>{Number(selected.pricing?.discount_amount) > 0 ? "Net Services Quote" : "Subtotal (Services)"}</span>
                    <span className="font-semibold text-foreground">
                      {usd(selected.pricing?.subtotal || selected.total_amount || 0)}
                    </span>
                  </div>

                  {Number(selected.pricing?.tax_amount) > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Taxes</span>
                      <span className="font-medium text-foreground">+{usd(selected.pricing.tax_amount)}</span>
                    </div>
                  )}

                  <Separator className="my-1.5" />
                  <div className="flex items-center justify-between text-sm font-bold text-foreground pt-0.5">
                    <span>Total Customer Amount</span>
                    <span className="text-primary font-extrabold text-base">
                      {usd(selected.pricing?.customer_total || selected.pricing?.total || selected.total_amount || 0)}
                    </span>
                  </div>

                  {/* Partial Payment Overview (if applicable) */}
                  {(selected.partial_payment_percentage || selected.payment_status === "partially_paid" || Number(selected.remaining_balance) > 0) && (
                    <div className="mt-2 rounded-lg border border-purple-200 bg-purple-500/5 p-2.5 space-y-1.5 text-xs">
                      <div className="font-semibold text-foreground text-xs flex justify-between items-center">
                        <span>Partial Payment Stage</span>
                        <span className="text-purple-700 font-bold">
                          {selected.partial_payment_percentage && !selected.has_mixed_partial_percentages ? `${selected.partial_payment_percentage}% Initial Deposit` : "Partial Payment"}
                        </span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Upfront Deposit Paid</span>
                        <span className="font-semibold text-foreground">{usd(Number(selected.initial_payment_amount || 0))}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Remaining Balance Due</span>
                        <span className="font-bold text-primary">{usd(Number(selected.remaining_balance || 0))}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground pt-1 border-t border-purple-100">
                        <span>Total Paid to Date</span>
                        <span className="font-semibold text-foreground">{usd(Number(selected.total_paid_amount || selected.initial_payment_amount || 0))}</span>
                      </div>
                    </div>
                  )}

                  {/* Admin Platform Revenue & Provider Distribution Section */}
                  {(() => {
                    const custTotal = Number(selected.pricing?.customer_total || selected.pricing?.total || selected.total_amount || 0);
                    const commRate = Number(selected.pricing?.commission_rate ?? selected.payment?.commission_rate ?? selected.pricing?.service_fee_rate ?? 0);
                    const platFee = Number(selected.pricing?.platform_fee_amount ?? selected.pricing?.platform_fee ?? selected.payment?.platform_fee_amount ?? 0);

                    const paymentsList: any[] = Array.isArray(selected.payments) && selected.payments.length > 0
                      ? selected.payments
                      : (selected.payment ? [selected.payment] : []);
                    const successfulPayments = paymentsList.filter(
                      (p: any) => p && (p.status === "success" || p.status === "succeeded")
                    );

                    const calculatedComm = Math.round(((custTotal * commRate) / 100) * 100) / 100;
                    const calculatedProv = Math.max(0, Math.round((custTotal - calculatedComm - platFee) * 100) / 100);

                    let commAmt = Number(selected.pricing?.commission_amount ?? calculatedComm);
                    let provAmt = Number(selected.pricing?.provider_amount ?? calculatedProv);

                    if (successfulPayments.length > 1) {
                      commAmt = Math.round(successfulPayments.reduce((s: number, p: any) => s + Number(p.commission_amount || 0), 0) * 100) / 100;
                      provAmt = Math.round(successfulPayments.reduce((s: number, p: any) => s + Number(p.provider_amount || 0), 0) * 100) / 100;
                    } else if (successfulPayments.length === 1 && Math.abs(Number(successfulPayments[0].amount || 0) - custTotal) < 0.01) {
                      commAmt = Number(successfulPayments[0].commission_amount ?? calculatedComm);
                      provAmt = Number(successfulPayments[0].provider_amount ?? calculatedProv);
                    }

                    return (
                      <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-2 text-xs">
                        <div className="font-bold text-foreground text-xs pb-1 border-b border-primary/20 flex items-center justify-between">
                          <span>Financial Distribution &amp; Payout</span>
                          <span className="text-[10px] text-primary font-bold uppercase tracking-wider">Admin Breakdown</span>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                          <span>Platform Commission ({commRate}%)</span>
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">+{usd(commAmt)}</span>
                        </div>
                        {platFee > 0 && (
                          <div className="flex justify-between text-muted-foreground">
                            <span>Platform Flat Fee</span>
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">+{usd(platFee)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-muted-foreground pt-1 border-t border-primary/10">
                          <span>Total Platform Revenue</span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">+{usd(commAmt + platFee)}</span>
                        </div>
                        <div className="flex justify-between items-center pt-1 border-t border-primary/20 font-bold text-sm text-foreground">
                          <span>Provider Payable Payout</span>
                          <span className="font-display text-base text-primary">{usd(provAmt)}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {selected.payment && (selected.payment.payment_date || selected.payment.payment_method_type) && (
                  <div className="pt-2 border-t border-border/80 space-y-1 text-[11px] text-muted-foreground">
                    {selected.payment.payment_method_type && (
                      <div className="flex items-center justify-between">
                        <span>Payment Method:</span>
                        <span className="font-semibold text-foreground capitalize">
                          {selected.payment.payment_method_type}
                        </span>
                      </div>
                    )}
                    {selected.payment.payment_date && (
                      <div className="flex items-center justify-between">
                        <span>Payment Date:</span>
                        <span className="font-semibold text-foreground">
                          {formatDate(selected.payment.payment_date, "MMM d, yyyy h:mm a")}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Order Timeline */}
              <div className="pt-2">
                <p className="text-xs text-muted-foreground mb-3 font-bold">
                  Order Lifecycle Progress
                </p>

                {selected?.status === "cancelled" || selected?.status === "rejected" ? (
                  <div className="flex flex-col items-center justify-center py-4 gap-2 rounded-xl bg-destructive/10 text-destructive text-xs p-4">
                    <p className="font-bold text-sm">
                      Booking {selected?.status === "cancelled" ? "Cancelled" : "Rejected"}
                    </p>
                    {(() => {
                      let notesObj: any = {};
                      if (selected?.notes && String(selected.notes).startsWith("{")) {
                        try { notesObj = JSON.parse(selected.notes); } catch (_) {}
                      }
                      const notice = notesObj.admin_approval_notice || notesObj.cancellation_reason;
                      const refundableAmt = Number(
                        selected?.refundable_amount ??
                        Math.max(0, Number(selected?.total_paid_amount || 0) - Number(selected?.refunded_amount || 0))
                      );
                      const requiresAdminApproval = Boolean(
                        selected?.requires_admin_approval ?? notesObj?.requires_admin_approval
                      );
                      const isPendingRefund = refundableAmt > 0 && requiresAdminApproval;
                      const refundedAmt = Number(selected?.refunded_amount || 0);

                      return (
                        <div className="w-full space-y-2 mt-1 border-t border-destructive/20 pt-2 text-foreground">
                          {notice && (
                            <p className="text-xs text-muted-foreground italic bg-background/50 p-2 rounded border border-border">
                              📌 {notice}
                            </p>
                          )}

                          {!isPendingRefund && refundedAmt > 0 && (
                            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-lg">
                              {selected?.refund_status === "full" || selected?.payment_status === "refunded"
                                ? `Refunded ${usd(refundedAmt)} (auto)`
                                : `Partial refund ${usd(refundedAmt)}`}
                            </p>
                          )}

                          {isPendingRefund && (
                            <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg space-y-2 text-xs">
                              <div className="flex justify-between items-center font-bold text-amber-700 dark:text-amber-400">
                                <span>⚠️ Refund Approval Required</span>
                                <span>Refundable: {usd(refundableAmt)}</span>
                              </div>
                              <p className="text-muted-foreground text-[11px]">
                                This cancellation was flagged for Admin review. Choose an action to process the payment refund and payout.
                              </p>
                              <div className="flex flex-wrap gap-2 pt-1">
                                <Button
                                  size="sm"
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
                                  onClick={async () => {
                                    try {
                                      await toast.promise(
                                        appointmentApi.resolveCancellation(selected.id, { action: "approve_full" }),
                                        {
                                          loading: "Processing 100% full refund...",
                                          success: "100% Full Refund issued successfully!",
                                          error: "Failed to resolve refund.",
                                        }
                                      );
                                      setSelected(null);
                                      fetchOrderList();
                                    } catch (_) {}
                                  }}
                                >
                                  Approve 100% Full Refund ({usd(selected.total_amount || 0)})
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-xs h-8 border-amber-500 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
                                  onClick={() => handleOpenPartialRefundModal(selected)}
                                >
                                  Partial Refund Custom
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="text-xs h-8"
                                  onClick={async () => {
                                    try {
                                      await toast.promise(
                                        appointmentApi.resolveCancellation(selected.id, { action: "decline" }),
                                        {
                                          loading: "Declining cancellation request...",
                                          success: "Cancellation declined. Job restored to active.",
                                          error: "Failed to decline cancellation.",
                                        }
                                      );
                                      setSelected(null);
                                      fetchOrderList();
                                    } catch (_) {}
                                  }}
                                >
                                  Decline Refund
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : (

                  <div className="flex items-center w-full px-2">
                    {timeline.map((step, i) => {
                      const done = i <= currentIdx;

                      return (
                        <React.Fragment key={step}>
                          <div className="flex flex-col items-center">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all
                              ${
                                done
                                  ? "bg-primary text-primary-foreground shadow-sm"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              ✓
                            </div>

                            <span className="text-[11px] mt-1 capitalize font-medium">
                              {step.replace("_", " ")}
                            </span>
                          </div>

                          {i < timeline.length - 1 && (
                            <div
                              className={`flex-1 h-1 mx-1 rounded-full ${
                                i < currentIdx ? "bg-primary" : "bg-muted"
                              }`}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Customer Rating & Review Card */}
              {selected.review && selected.review.rating > 0 && (
                <section className="pt-3 border-t border-border">
                  <p className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-success" /> Customer Submitted Review
                  </p>

                  <Card className="border border-border bg-card rounded-xl shadow-sm">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <Stars rating={Number(selected.review.rating)} size={14} />
                          <span className="font-bold text-xs text-foreground ml-1">
                            {selected.review.rating} / 5 Stars
                          </span>
                        </div>
                        {selected.review.created_at && (
                          <span className="text-[11px] text-muted-foreground">
                            {formatDate(selected.review.created_at)}
                          </span>
                        )}
                      </div>

                      {selected.review.comment && (
                        <div className="relative group">
                          <Quote
                            size={16}
                            className="absolute left-0 top-0 text-primary/20"
                          />
                          <p className="text-xs leading-relaxed text-muted-foreground pl-5 italic bg-muted/30 p-2.5 rounded-lg">
                            "{selected.review.comment}"
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </section>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Custom Partial Refund Settlement Modal */}
      <Dialog open={partialRefundModalOpen} onOpenChange={setPartialRefundModalOpen}>
        <DialogContent className="sm:max-w-[480px] p-0 overflow-hidden">
          <DialogHeader className="p-5 pb-3 border-b border-border bg-muted/20">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <RotateCcw className="size-4 text-amber-500" /> Issue Custom Partial Refund
            </DialogTitle>
            {refundBooking && (
              <p className="text-xs text-muted-foreground mt-1">
                Booking #{refundBooking.booking_reference || refundBooking.id} · {refundBooking.customer_name || refundBooking.customer?.full_name || "Customer"}
              </p>
            )}
          </DialogHeader>

          {refundBooking && (() => {
            const totalPaid = Number(refundBooking.total_paid_amount || refundBooking.amount || refundBooking.total_amount || 0);
            const numAmount = Number(customRefundAmount) || 0;
            const validAmount = Math.min(totalPaid, Math.max(0, numAmount));
            const retainedAmount = Math.max(0, totalPaid - validAmount);
            const commissionRate = Number(refundBooking.commission_rate ?? 10);
            const commissionOnRetained = Math.round(((retainedAmount * commissionRate) / 100) * 100) / 100;
            const providerPayable = Math.max(0, Math.round((retainedAmount - commissionOnRetained) * 100) / 100);

            return (
              <div className="p-5 space-y-4">
                {/* Paid Summary */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
                  <span className="text-muted-foreground font-medium">Customer Total Paid</span>
                  <span className="font-bold text-foreground text-sm">{usd(totalPaid)}</span>
                </div>

                {/* Quick Presets */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Select Preset Percentage</label>
                  <div className="grid grid-cols-4 gap-2">
                    {[25, 50, 75, 100].map((pct) => {
                      const val = Math.round((totalPaid * (pct / 100)) * 100) / 100;
                      const isSelected = Math.abs(numAmount - val) < 0.01;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setCustomRefundAmount(String(val))}
                          className={cn(
                            "py-1.5 px-2 rounded-lg text-xs font-semibold border transition-all text-center",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background hover:bg-muted text-foreground border-border"
                          )}
                        >
                          {pct}% ({usd(val)})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Refund Input */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <label className="font-semibold text-foreground">Refund to Customer ($)</label>
                    <span className="text-[11px] text-muted-foreground">Max: {usd(totalPaid)}</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-sm">$</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max={totalPaid}
                      value={customRefundAmount}
                      onChange={(e) => setCustomRefundAmount(e.target.value)}
                      placeholder="0.00"
                      className="pl-7 font-bold text-sm"
                    />
                  </div>
                </div>

                {/* Real-time Calculation Breakdown Card */}
                <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2 text-xs">
                  <p className="font-semibold text-foreground text-[11px] uppercase tracking-wider">Settlement Breakdown</p>
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>Customer Refund Amount:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">-{usd(validAmount)}</span>
                  </div>
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>Retained Amount (Cancellation Fee):</span>
                    <span className="font-medium text-foreground">{usd(retainedAmount)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>Platform Commission ({commissionRate}% on retained):</span>
                    <span className="font-medium text-foreground">{usd(commissionOnRetained)}</span>
                  </div>
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>Provider Net Payout (Compensation):</span>
                    <span className="font-bold text-foreground">{usd(providerPayable)}</span>
                  </div>
                </div>

                {/* Notes Input */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Admin Note / Reason (Optional)</label>
                  <Input
                    value={refundNotes}
                    onChange={(e) => setRefundNotes(e.target.value)}
                    placeholder="e.g. Approved partial refund based on policy"
                    className="text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSubmittingRefund}
                    onClick={() => setPartialRefundModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSubmittingRefund || validAmount <= 0}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                    onClick={handleSubmitPartialRefund}
                  >
                    {isSubmittingRefund ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                        Processing...
                      </>
                    ) : (
                      `Confirm & Refund ${usd(validAmount)}`
                    )}
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Server-side Pagination */}
      {orders?.length > 0 && (
        <div className="mt-4">
          <PaginationController
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </>
  );
};

export default AdminOrders;
