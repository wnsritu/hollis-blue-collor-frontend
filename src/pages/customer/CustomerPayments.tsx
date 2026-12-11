import React, { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  CreditCard,
  Search,
  Loader2,
  DollarSign,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, StatCard, EmptyState } from "@/components/shared/primitives";
import PaginationController from "@/components/ui/PaginationController";
import { appointmentApi } from "@/services/booking";
import { normalizeBooking } from "@/utils/bookingAdapter";
import { useDebounce } from "@/hooks/useDebounce";
import toast from "react-hot-toast";

export const CustomerPayments: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const debouncedSearch = useDebounce(searchQuery, 350);

  const [currentPage, setCurrentPage] = useState(1);
  const [summary, setSummary] = useState({
    total_paid: 0,
    total_refunded: 0,
    net_paid: 0,
    paid_bookings_count: 0,
    pending_count: 0,
  });

  const fetchSummary = async () => {
    try {
      const res: any = await appointmentApi.getPaymentsSummary();
      const d = res?.data?.data ?? res?.data ?? res;
      if (d) {
        setSummary({
          total_paid: Number(d.total_paid || 0),
          total_refunded: Number(d.total_refunded || 0),
          net_paid: Number(d.net_paid || 0),
          paid_bookings_count: Number(d.paid_bookings_count || 0),
          pending_count: Number(d.pending_count || 0),
        });
      }
    } catch (_) {}
  };

  useEffect(() => {
    fetchSummary();
  }, []);
  const [totalPages, setTotalPages] = useState(1);

  const fetchPayments = async (page = currentPage, tab = activeTab, search = debouncedSearch) => {
    setLoading(true);
    try {
      const res: any = await appointmentApi.listMine({
        page,
        limit: 10,
        search,
        payment_status: tab !== "all" ? tab : undefined,
        payment_tab: tab !== "all" ? tab : undefined,
      });

      const dataObj = res?.data || res;
      if (dataObj?.items) {
        setBookings(Array.isArray(dataObj.items) ? dataObj.items : []);
        setTotalPages(dataObj.totalPages || 1);
      } else {
        const list = Array.isArray(dataObj) ? dataObj : [];
        setBookings(list);
        setTotalPages(1);
      }
      fetchSummary();
    } catch (err) {
      console.error("Failed to load payments data", err);
      toast.error("Failed to load payment transactions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    fetchPayments(1, activeTab, debouncedSearch);
  }, [activeTab, debouncedSearch]);

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    fetchPayments(newPage, activeTab, debouncedSearch);
  };

  const normalizedBookings = bookings.map((b) => normalizeBooking(b));

  const displayedBookings = normalizedBookings.filter((b) => {
    const pStat = (b.paymentStatus || "").toLowerCase();
    const isPaid =
      b.isPaid ||
      ["paid", "success", "succeeded", "completed"].includes(pStat) ||
      b.status === "Completed";

    if (activeTab === "completed") {
      return isPaid;
    }
    if (activeTab === "pending") {
      return !isPaid && !["cancelled", "rejected", "expired"].includes((b.status || "").toLowerCase());
    }
    return true;
  });

  // Compute metrics
  const totalPaid = normalizedBookings.reduce((sum, b) => {
    const pStat = (b.paymentStatus || "").toLowerCase();
    const isPartiallyPaid = b.isPartiallyPaid || pStat === "partially_paid";
    if (isPartiallyPaid) {
      return sum + (b.totalPaidAmount || b.initialPaymentAmount || 0);
    }
    const isPaid =
      b.isPaid ||
      ["paid", "success", "succeeded", "completed"].includes(pStat) ||
      b.status === "Completed";
    return isPaid ? sum + (b.totalAmount || 0) : sum;
  }, 0);

  const completedCount = normalizedBookings.filter(
    (b) =>
      b.isPaid ||
      ["paid", "success", "succeeded", "completed"].includes((b.paymentStatus || "").toLowerCase()) ||
      b.status === "Completed"
  ).length;

  const pendingCount = normalizedBookings.filter(
    (b) =>
      !b.isPaid &&
      !["paid", "success", "succeeded", "completed", "refunded", "partially_refunded"].includes((b.paymentStatus || "").toLowerCase()) &&
      !["cancelled", "rejected", "expired"].includes((b.status || "").toLowerCase())
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Invoices"
        subtitle="Track your payments, escrow transactions, and service receipts"
        action={
          <Button onClick={() => navigate("/search")}>
            Book a Service
          </Button>
        }
      />


      {/* Metrics Row */}
      <div className={`grid gap-4 ${summary.total_refunded > 0 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
        <StatCard
          label="Total Amount Paid"
          value={`$${summary.net_paid.toFixed(2)}`}
          hint="Net paid across all bookings"
          icon={DollarSign}
          tone="success"
        />
        {summary.total_refunded > 0 && (
          <StatCard
            label="Total Refunded"
            value={`$${summary.total_refunded.toFixed(2)}`}
            hint="Refunded to your card"
            icon={DollarSign}
            tone="default"
          />
        )}
        <StatCard
          label="Paid Bookings"
          value={summary.paid_bookings_count}
          hint="Cleared transactions"
          icon={CheckCircle2}
          tone="accent"
        />
        <StatCard
          label="Pending / Escrow"
          value={summary.pending_count}
          hint="Active or processing"
          icon={Clock}
          tone="warning"
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="grid gap-3 sm:flex sm:items-center sm:justify-between">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="all">All Transactions</TabsTrigger>
            <TabsTrigger value="completed">Completed</TabsTrigger>
            <TabsTrigger value="pending">Pending</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative sm:w-72">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search transactions..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Main Table / List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 size={36} className="animate-spin text-primary mb-3" />
          <p className="text-sm text-muted-foreground">Loading payment records...</p>
        </div>
      ) : displayedBookings.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No payment records found"
          description={
            searchQuery
              ? "No transactions match your search criteria."
              : "When you book and pay for services, your transactions and invoices will appear here."
          }
          action={
            <Button onClick={() => navigate("/search")}>
              Find a Professional
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-6 py-3.5">Booking / Reference</th>
                  <th className="px-6 py-3.5">Professional</th>
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5">Amount</th>
                  <th className="px-6 py-3.5">Payment Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {displayedBookings.map((b) => {

                  const pStat = (b.paymentStatus || "").toLowerCase();
                  const isPaid =
                    b.isPaid ||
                    ["paid", "success", "succeeded", "completed"].includes(pStat) ||
                    b.status === "Completed";
                  const price = b.totalAmount || 0;

                  return (
                    <tr
                      key={b.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-6 py-4 font-medium">
                        <div>
                          <p className="font-semibold text-foreground">{b.displayId}</p>
                          <p className="text-xs text-muted-foreground">{b.categoryName || "Home Service"}</p>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-medium text-foreground">
                          {b.providerName || "Professional"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">
                        {b.formattedDate}
                      </td>
                      <td className="px-6 py-4 font-semibold text-foreground">
                        ${price.toFixed(2)}
                        {(b.isPartiallyPaid || pStat === "partially_paid") && (b.remainingBalance > 0 || (b.initialPaymentAmount && b.initialPaymentAmount < price)) && (
                          <span className="block text-[11px] font-normal text-muted-foreground">
                            Paid: ${Number(b.totalPaidAmount || b.initialPaymentAmount || 0).toFixed(2)} • Due: ${Number(b.remainingBalance || 0).toFixed(2)}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {pStat === "refunded" ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-blue-500/10 text-blue-600 border border-blue-200">
                            <ShieldCheck size={12} /> Refunded
                          </span>
                        ) : pStat === "partially_refunded" ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-purple-500/10 text-purple-600 border border-purple-200">
                            <ShieldCheck size={12} /> Partially Refunded
                          </span>
                        ) : b.isPartiallyPaid || pStat === "partially_paid" ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-purple-500/10 text-purple-700 border border-purple-200">
                            <ShieldCheck size={12} /> Partially Paid
                          </span>
                        ) : (b.status || "").toLowerCase() === "cancelled" && !isPaid ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-rose-500/10 text-rose-600 border border-rose-200">
                            <ShieldCheck size={12} /> Cancelled
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isPaid
                                ? "bg-emerald-500/10 text-emerald-600 border border-emerald-200"
                                : "bg-amber-500/10 text-amber-600 border border-amber-200"
                            }`}
                          >
                            <ShieldCheck size={12} />
                            {isPaid ? "Paid" : "Pending"}
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4 text-right">
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="gap-1 text-xs"
                        >
                          <Link to={`/customer/bookings/${b.id}`}>
                            View Details <ArrowRight size={13} />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Server-side Pagination */}
      {normalizedBookings.length > 0 && (
        <div className="mt-4">
          <PaginationController
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </div>
  );
};


export default CustomerPayments;
