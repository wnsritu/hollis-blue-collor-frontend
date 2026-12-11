import apiClient from "@/services/axios";
import { http } from "@/lib/api/http";
import { ENDPOINTS } from "@/constants/endpoints";
import type { ApiListParams, ApiSuccess } from "@/types/api/common";
import type {
  Appointment,
  AppointmentListParams,
  RescheduleAppointmentPayload,
  UpdateAppointmentStatusPayload,
} from "@/types/api/appointment";

export interface Customer {
  id: number;
  first_name: string;
  last_name: string;
  phone?: string;
}

export interface Booking {
  id: number;
  status: string;
  total_amount: number;
  payment_status: string;
  booking_date: string;
  customer?: Customer;
  customer_phone?: string;
  items?: any[];
  service_type_id?: number;
  service_category?: string;
}

export interface BookingResponse {
  success: boolean;
  total: number;
  current_page: number;
  total_pages: number;
  per_page: number;
  bookings: Booking[];
}

export const getBookingsApi = (data?: {
  page?: number;
  limit?: number;
  service_category?: string;
}) => {
  return apiClient.post("/booking/list", data || {});
};

export const normalizeToAppointmentStatus = (status?: string): string => {
  if (!status) return "Requested";
  const s = String(status).trim().toLowerCase().replace(/[-_]/g, " ");
  if (["requested", "pending", "pending review", "pending acceptance", "price updated", "price_updated"].includes(s)) return "Requested";
  if (["confirmed", "accepted"].includes(s)) return "Confirmed";
  if (["en route", "enroute"].includes(s)) return "En Route";
  if (["arrived"].includes(s)) return "Arrived";
  if (["in progress", "inprocess", "progress", "in process"].includes(s)) return "In Progress";
  if (["rescheduled"].includes(s)) return "Rescheduled";
  if (["completed", "finished", "delivered"].includes(s)) return "Completed";
  if (["cancelled", "canceled", "rejected", "expired", "payment failed", "payment_failed"].includes(s)) return "Cancelled";
  if (["no show", "noshow"].includes(s)) return "No-show";
  return status;
};

export const updateBookingStatusApi = (id: number, status: string) => {
  const norm = normalizeToAppointmentStatus(status);
  return apiClient.patch(`/appointments/${id}/status`, {
    appointment_status: norm,
    status: norm,
  });
};

export const getDashboardApi = () => {
  return apiClient.post("/booking/dashboard");
};

export const getBookingById = (bookingId: number) => {
  return apiClient.get(`/booking/${bookingId}`);
};

export const fetchBookings = async (
  page = 1,
  limit = 10,
  service_category?: string,
): Promise<BookingResponse> => {
  const data: any = { page, limit };
  if (service_category && service_category !== "All") {
    data.service_category = service_category;
  }
  const res = await getBookingsApi(data);
  return res.data;
};

export const updateBookingStatus = async (id: number, status: string) => {
  const res = await updateBookingStatusApi(id, status);
  return res.data;
};

export const bookingApi = {
  add: (payload: Record<string, unknown> | FormData) =>
    http.post<ApiSuccess>(ENDPOINTS.booking.add, payload),

  calculatePrice: (payload: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.booking.calculatePrice, payload),

  list: (payload?: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.booking.list, payload),

  getById: (id: number | string) =>
    http.get<ApiSuccess>(ENDPOINTS.booking.details(id)),

  update: (id: number | string, payload: Record<string, unknown>) =>
    http.put<ApiSuccess>(ENDPOINTS.booking.edit(id), payload),

  updateStatus: (id: number | string, payload: Record<string, unknown>) => {
    const raw = (payload.appointment_status || payload.status) as string;
    return appointmentApi.updateStatus(id, { appointment_status: raw as any, status: raw as any });
  },

  remove: (id: number | string) =>
    http.delete<ApiSuccess>(ENDPOINTS.booking.delete(id)),

  updatePrice: (payload: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.booking.updatePrice, payload),

  dashboard: (payload?: Record<string, unknown>) =>
    http.post<ApiSuccess>(ENDPOINTS.booking.dashboard, payload),
};

export const appointmentApi = {
  listMine: (params?: AppointmentListParams) =>
    http.get<ApiSuccess<Appointment[]>>(ENDPOINTS.appointment.me, params),

  getPaymentsSummary: () =>
    http.get<
      ApiSuccess<{
        total_paid: number;
        total_refunded: number;
        net_paid: number;
        paid_bookings_count: number;
        pending_count: number;
      }>
    >("/appointments/payments-summary"),

  getById: (id: number | string) =>
    http.get<ApiSuccess<Appointment>>(ENDPOINTS.appointment.byId(id)),

  updateStatus: (id: number | string, payload: UpdateAppointmentStatusPayload) => {
    const raw = payload.appointment_status || payload.status;
    const norm = normalizeToAppointmentStatus(raw);
    const reason = payload.reason || payload.cancellation_reason || payload.notes;
    return http.patch<ApiSuccess<Appointment>>(ENDPOINTS.appointment.status(id), {
      appointment_status: norm as any,
      status: norm as any,
      ...(reason ? { reason, cancellation_reason: reason } : {}),
    });
  },

  reschedule: (id: number | string, payload: RescheduleAppointmentPayload) =>
    http.post<ApiSuccess<Appointment>>(ENDPOINTS.appointment.reschedule(id), payload),

  confirmReschedule: (id: number | string) =>
    http.post<ApiSuccess<Appointment>>(ENDPOINTS.appointment.confirmReschedule(id)),

  rejectReschedule: (id: number | string) =>
    http.post<ApiSuccess<Appointment>>(ENDPOINTS.appointment.rejectReschedule(id)),

  getHistory: (id: number | string) =>
    http.get<ApiSuccess<any[]>>(ENDPOINTS.appointment.history(id)),

  getCancelPreview: (id: number | string) =>
    http.get<ApiSuccess<{
      booking_id: number;
      total_amount: number;
      refund_amount: number;
      cancellation_fee: number;
      refund_percentage: number;
      requires_admin_approval?: boolean;
      policy_notice: string;
      payment_status: string;
    }>>(ENDPOINTS.appointment.cancelPreview(id)),

  resolveCancellation: (id: number | string, payload: { action: "approve_full" | "approve_partial" | "decline"; custom_refund_amount?: number; notes?: string }) =>
    http.post<ApiSuccess<Appointment>>(ENDPOINTS.appointment.resolveCancellation(id), payload),
};


